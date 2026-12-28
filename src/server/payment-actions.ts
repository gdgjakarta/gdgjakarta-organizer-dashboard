"use server";

import { cookies } from "next/headers";

import { z } from "zod";

import {
  type CancelOrderDispatchResult,
  DEFAULT_PAYMENT_HEADER_EMAIL_URL,
  type DokuCheckStatusResponse,
  type DokuStatusCheckResult,
  type PaymentDispatchResult,
  resolveDokuNotificationWebhookUrl,
} from "@/lib/events/doku-payment";
import { calculatePaymentGatewayFee } from "@/lib/events/payment-fee";
import {
  calculateVoucherDiscount,
  isBundleEligibleForVoucher,
  isMerchandiseEligibleForVoucher,
  isTicketEligibleForVoucher,
  validateVoucherForCart,
} from "@/lib/events/voucher-utils";
import type {
  EventVoucher,
  FirestoreEvent,
  FirestoreRegistration,
  PaymentTransactionRecord,
  RegistrationStatusLog,
} from "@/lib/firestore/types";
import { verifyFirebaseIdToken } from "@/server/auth-actions";
import { getAuthenticatedSessionUser, isAuthorizedOrganizerSession } from "@/server/auth-guard";
import {
  type CheckPaymentStatusInput,
  cancelPaymentLinkInternal,
  checkDokuPaymentStatusInternal,
  type DokuCancelOrderRequestInput,
  type DokuPaymentRequestInput,
  dokuCancelOrderRequestSchema,
  dokuPaymentRequestSchema,
  generatePaymentLinkInternal,
} from "@/server/doku-internal";
import { buildDokuNotificationHeaders, buildNotificationPayloadFromCheckStatus } from "@/server/doku-service";
import { validateReferralCodeServerAction } from "@/server/event-registration-actions";
import {
  findRegistrationDoc,
  getFirestoreDoc,
  getFirestoreDocDetailed,
  getFirestoreServiceToken,
  getPaymentTransactionsServer,
  incrementFirestoreField,
  patchFirestoreDoc,
  queryFirestoreDocs,
  queryFirestoreDocsDetailed,
  recordPaymentTransaction,
  updateRegistrationFromPayment,
} from "@/server/firestore-admin";
import { revalidateDashboardPath } from "@/server/server-actions";

export type { CheckPaymentStatusInput, DokuCancelOrderRequestInput, DokuPaymentRequestInput };

const isSafeDocId = (id: string) =>
  Boolean(id) && id.length <= 128 && id !== "." && !id.includes("/") && !id.includes("..");

const MAX_MEMBER_INVOICES_PER_WINDOW = 5;
const MEMBER_INVOICE_WINDOW_MS = 15 * 60_000;

/**
 * Server Action: Generates a DOKU payment link via the GDG Jakarta n8n Webhook API.
 * Organizers can generate links freely; members must hold a verified Google session and are
 * bound to open public events, catalog-validated items/prices, authoritative fees, and rate limits.
 */
export async function generatePaymentLinkAction(input: DokuPaymentRequestInput): Promise<PaymentDispatchResult> {
  const parsed = dokuPaymentRequestSchema.safeParse(input);
  if (!parsed.success) {
    const errorMsg = parsed.error.issues.map((i) => i.message).join(", ");
    return { success: false, error: errorMsg };
  }

  const isOrganizer = await isAuthorizedOrganizerSession();
  if (isOrganizer) {
    const sessionUser = await getAuthenticatedSessionUser();
    return await generatePaymentLinkInternal(parsed.data, {
      purpose: "registration",
      creatorUid: sessionUser?.id ?? null,
      creatorEmail: parsed.data.customer.email.toLowerCase().trim(),
    });
  }

  let cookieToken = "";
  let verified: { valid: boolean; email?: string; uid?: string; emailVerified?: boolean } = { valid: false };
  try {
    const cookieStore = await cookies();
    cookieToken = cookieStore.get("auth_token")?.value?.trim() ?? "";
    if (cookieToken) {
      verified = await verifyFirebaseIdToken(cookieToken);
    }
  } catch {
    verified = { valid: false };
  }
  if (!verified.valid || !verified.emailVerified || !verified.uid || !verified.email) {
    return { success: false, error: "Authentication required to generate a payment link." };
  }

  const eventId = parsed.data.event?.id ? String(parsed.data.event.id).trim() : "";
  if (!eventId || !isSafeDocId(eventId)) {
    return { success: false, error: "A valid event ID is required to generate a payment link." };
  }

  const serviceToken = await getFirestoreServiceToken();
  const eventDocRaw = await getFirestoreDoc("events", eventId, serviceToken);
  if (!eventDocRaw) {
    return { success: false, error: "Event not found." };
  }
  const eventDoc = eventDocRaw as unknown as Partial<FirestoreEvent> & Record<string, unknown>;
  const eventStatus = String(eventDoc.status ?? "")
    .toLowerCase()
    .trim();
  const registrationStatus = String(eventDoc.registration_status ?? "")
    .toLowerCase()
    .trim();
  if (
    eventStatus === "draft" ||
    eventStatus === "cancelled" ||
    eventStatus === "canceled" ||
    registrationStatus === "draft" ||
    registrationStatus === "closed" ||
    eventDoc.is_hidden === true ||
    eventDoc.hidden === true ||
    eventDoc.is_test === true ||
    eventDoc.registration_enabled === false
  ) {
    return { success: false, error: "Event is not open for payment." };
  }

  // Per-user, per-event invoice rate limit (max 5 in 15 min; fail closed on query errors or lifetime cap).
  // Pure 2-field EQUAL query (without selectFields/orderBy/range) uses single-field index merging with no custom composite index.
  const MAX_MEMBER_INVOICES_PER_EVENT_LIFETIME = 100;
  const rlRes = await queryFirestoreDocsDetailed<Record<string, unknown>>(
    "payment_invoices",
    [
      { fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: eventId } } },
      { fieldFilter: { field: { fieldPath: "creator_uid" }, op: "EQUAL", value: { stringValue: verified.uid } } },
    ],
    MAX_MEMBER_INVOICES_PER_EVENT_LIFETIME,
    serviceToken,
  );
  if (!rlRes.ok) {
    console.error("[generatePaymentLinkAction] Rate-limit query failed:", rlRes.status, rlRes.error);
    return { success: false, error: "Unable to process payment request right now. Please try again." };
  }
  if (rlRes.docs.length >= MAX_MEMBER_INVOICES_PER_EVENT_LIFETIME) {
    return {
      success: false,
      error: "Too many payment requests generated for this event. Please contact the organizers.",
    };
  }
  const nowMs = Date.now();
  const recentCount = rlRes.docs.filter((inv) => {
    const createdMs = Date.parse(String(inv.created_at ?? ""));
    return Number.isFinite(createdMs) && nowMs - createdMs < MEMBER_INVOICE_WINDOW_MS;
  }).length;
  if (recentCount >= MAX_MEMBER_INVOICES_PER_WINDOW) {
    return {
      success: false,
      error: "Too many payment requests generated recently. Please wait a few minutes and try again.",
    };
  }

  // Validate every item strictly against the Firestore event catalog using exact authoritative prices
  const tickets = Array.isArray(eventDoc.tickets) ? eventDoc.tickets : [];
  const bundles = Array.isArray(eventDoc.bundles) ? eventDoc.bundles : [];
  const merchandise = Array.isArray(eventDoc.merchandise) ? eventDoc.merchandise : [];
  const ticketById = new Map(tickets.map((t) => [String(t.id), t]));
  const bundleById = new Map(bundles.map((b) => [String(b.id), b]));
  const merchById = new Map(merchandise.map((m) => [String(m.id), m]));
  const fallbackPaidTickets = tickets.filter(
    (t) => t.status !== "hidden" && t.status !== "sold_out" && (Number(t.price) || 0) > 0,
  );

  const sanitizedItems: DokuPaymentRequestInput["items"] = [];
  let selectedTicket: NonNullable<FirestoreEvent["tickets"]>[number] | undefined;
  let selectedBundle: NonNullable<FirestoreEvent["bundles"]>[number] | undefined;
  let totalTicketQty = 0;
  let totalBundleQty = 0;
  let totalMerchQty = 0;
  const merchQtyById = new Map<string, number>();
  const validatedMerchEntries: Array<{ id: string; price: number; quantity: number }> = [];
  let ticketPrice = 0;
  let bundlePrice = 0;

  for (const item of parsed.data.items) {
    const itemId = item.id?.trim() ?? "";
    if (!itemId) {
      return { success: false, error: "Each payment item must reference a valid event catalog item." };
    }
    const matchedTicket =
      ticketById.get(itemId) ??
      (itemId === "ticket" && fallbackPaidTickets.length === 1 ? fallbackPaidTickets[0] : undefined);
    const matchedBundle = !matchedTicket ? bundleById.get(itemId) : undefined;
    const matchedMerch = !matchedTicket && !matchedBundle ? merchById.get(itemId) : undefined;

    if (!matchedTicket && !matchedBundle && !matchedMerch) {
      return { success: false, error: "Selected payment item does not match this event catalog." };
    }

    let exactPrice = 0;
    let authoritativeName = "";
    let authoritativeType = "Merchandise";
    let imageUrl: string | undefined;

    if (matchedTicket) {
      if (matchedTicket.status === "hidden" || matchedTicket.status === "sold_out") {
        return { success: false, error: "Selected ticket tier is not available for payment." };
      }
      const perTicketLimit =
        typeof matchedTicket.max_per_person === "number" && matchedTicket.max_per_person > 0
          ? matchedTicket.max_per_person
          : typeof eventDoc.max_tickets_per_person === "number" && eventDoc.max_tickets_per_person > 0
            ? eventDoc.max_tickets_per_person
            : 1;
      totalTicketQty += item.quantity;
      if (item.quantity > perTicketLimit || totalTicketQty > perTicketLimit) {
        return { success: false, error: `You can purchase at most ${perTicketLimit} ticket(s) per registration.` };
      }
      if (
        typeof eventDoc.max_tickets_per_person === "number" &&
        eventDoc.max_tickets_per_person > 0 &&
        totalTicketQty > eventDoc.max_tickets_per_person
      ) {
        return {
          success: false,
          error: `You can purchase at most ${eventDoc.max_tickets_per_person} ticket(s) per registration.`,
        };
      }
      exactPrice = Math.max(0, Number(matchedTicket.price) || 0);
      if (!Number.isFinite(exactPrice)) {
        return { success: false, error: "Invalid ticket price configuration." };
      }
      selectedTicket = matchedTicket;
      ticketPrice = exactPrice;
      authoritativeName = String(matchedTicket.name || "Event Ticket").slice(0, 200);
      authoritativeType = "Ticket";
    } else if (matchedBundle) {
      if (
        matchedBundle.status === "hidden" ||
        matchedBundle.status === "sold_out" ||
        matchedBundle.is_ots_only === true
      ) {
        return { success: false, error: "Selected bundle package is not available for payment." };
      }
      totalBundleQty += item.quantity;
      if (item.quantity > 1 || totalBundleQty > 1) {
        return { success: false, error: "Only one bundle package may be purchased per registration." };
      }
      exactPrice = Math.max(0, Number(matchedBundle.price) || 0);
      if (!Number.isFinite(exactPrice)) {
        return { success: false, error: "Invalid bundle package price configuration." };
      }
      selectedBundle = matchedBundle;
      bundlePrice = exactPrice;
      const linkedTicket =
        matchedBundle.ticket_id && matchedBundle.ticket_id !== "none"
          ? ticketById.get(String(matchedBundle.ticket_id))
          : undefined;
      authoritativeName = (
        linkedTicket ? `${matchedBundle.name} (${linkedTicket.name})` : String(matchedBundle.name || "Bundling Package")
      ).slice(0, 200);
      authoritativeType = linkedTicket ? "Ticket" : "Merchandise";
    } else if (matchedMerch) {
      if (
        matchedMerch.status === "hidden" ||
        matchedMerch.status === "draft" ||
        matchedMerch.status === "out_of_stock" ||
        matchedMerch.is_ots_only === true
      ) {
        return { success: false, error: "Selected merchandise item is not available for payment." };
      }
      const allowedMerchPrices = new Set<number>();
      if (matchedMerch.is_free) {
        allowedMerchPrices.add(0);
      } else {
        const baseMerchPrice = Number(matchedMerch.price) || 0;
        if (Number.isFinite(baseMerchPrice) && baseMerchPrice >= 0) {
          allowedMerchPrices.add(baseMerchPrice);
        }
        if (Array.isArray(matchedMerch.variations)) {
          for (const v of matchedMerch.variations) {
            if (!v.option_details) continue;
            for (const optDetail of Object.values(v.option_details)) {
              const p = Number(
                (optDetail as { price?: unknown; price_override?: unknown })?.price_override ?? optDetail?.price,
              );
              if (Number.isFinite(p) && p >= 0) {
                allowedMerchPrices.add(p);
              }
            }
          }
        }
      }
      const candidatePrice = item.catalogPrice ?? item.price;
      if (!Number.isFinite(candidatePrice) || !allowedMerchPrices.has(candidatePrice)) {
        return { success: false, error: "Payment item price does not match the event catalog." };
      }
      const nextMerchQty = (merchQtyById.get(matchedMerch.id) ?? 0) + item.quantity;
      if (
        typeof matchedMerch.max_per_person === "number" &&
        matchedMerch.max_per_person > 0 &&
        nextMerchQty > matchedMerch.max_per_person
      ) {
        return {
          success: false,
          error: `You can order at most ${matchedMerch.max_per_person} unit(s) of ${matchedMerch.name}.`,
        };
      }
      merchQtyById.set(matchedMerch.id, nextMerchQty);
      totalMerchQty += item.quantity;
      if (
        typeof eventDoc.max_merchandise_per_person === "number" &&
        eventDoc.max_merchandise_per_person > 0 &&
        totalMerchQty > eventDoc.max_merchandise_per_person
      ) {
        return {
          success: false,
          error: `You can order at most ${eventDoc.max_merchandise_per_person} merchandise item(s) per registration.`,
        };
      }
      exactPrice = candidatePrice;
      validatedMerchEntries.push({ id: matchedMerch.id, price: exactPrice, quantity: item.quantity });
      authoritativeName = String(matchedMerch.name || "Merchandise").slice(0, 200);
      authoritativeType = "Merchandise";
      imageUrl = typeof matchedMerch.image_url === "string" ? matchedMerch.image_url.slice(0, 3000) : undefined;
    }

    sanitizedItems.push({
      id: itemId,
      name: authoritativeName,
      quantity: item.quantity,
      price: exactPrice,
      type: authoritativeType,
      ...(imageUrl ? { imageUrl } : {}),
    });
  }

  if (selectedBundle && selectedBundle.ticket_id && selectedBundle.ticket_id !== "none" && selectedTicket) {
    return { success: false, error: "Cannot combine a standalone ticket with a ticket-bearing bundle package." };
  }

  const verifiedEmail = verified.email.toLowerCase().trim();
  const normalizedVoucherCode = parsed.data.voucherCode?.trim().toUpperCase() || "";
  const normalizedReferralCode = parsed.data.referralCode?.trim().toUpperCase() || "";
  const merchandiseTotal = validatedMerchEntries.reduce((sum, m) => sum + m.price * m.quantity, 0);

  let voucherDiscountTotal = 0;
  if (normalizedVoucherCode) {
    const voucherDocId = `${eventId}_${normalizedVoucherCode}`;
    if (!isSafeDocId(voucherDocId)) {
      return { success: false, error: "Invalid voucher code." };
    }
    const vRes = await getFirestoreDocDetailed("event_vouchers", voucherDocId, serviceToken);
    if (!vRes.ok) {
      console.error(`[generatePaymentLinkAction] Failed to read voucher ${voucherDocId}:`, vRes.error);
      return { success: false, error: "Unable to validate voucher right now. Please try again." };
    }
    if (!vRes.data) {
      return { success: false, error: `Voucher "${normalizedVoucherCode}" is invalid or does not exist.` };
    }
    const voucherData = vRes.data as unknown as EventVoucher;
    if (voucherData.status !== "active") {
      return {
        success: false,
        error: voucherData.status === "expired" ? "This voucher has expired." : "This voucher is inactive.",
      };
    }
    const isBundleFriendVoucher = Boolean(voucherData.source_bundle_id);
    if (!isBundleFriendVoucher) {
      if (voucherData.start_date && nowMs < new Date(voucherData.start_date).getTime()) {
        return { success: false, error: "This voucher is not active yet." };
      }
      if (voucherData.end_date && nowMs > new Date(voucherData.end_date).getTime()) {
        return { success: false, error: "This voucher has expired." };
      }
    }
    if (
      voucherData.usage_limit !== null &&
      voucherData.usage_limit !== undefined &&
      (voucherData.times_used ?? 0) >= voucherData.usage_limit
    ) {
      return { success: false, error: "This voucher has reached its maximum redemption limit." };
    }
    if (voucherData.source_registration_id) {
      if (!isSafeDocId(voucherData.source_registration_id)) {
        return { success: false, error: "This voucher is inactive." };
      }
      const pRes = await getFirestoreDocDetailed(
        "event_registrations",
        voucherData.source_registration_id,
        serviceToken,
      );
      if (!pRes.ok || !pRes.data) {
        return {
          success: false,
          error: "This voucher is inactive because the original bundle package registration could not be verified.",
        };
      }
      const pStatus = String(pRes.data.status ?? "")
        .toLowerCase()
        .trim();
      if (pStatus !== "paid_and_registered" && pStatus !== "approved" && pStatus !== "registered") {
        return {
          success: false,
          error: "This voucher is inactive because the original bundle package payment has not been completed.",
        };
      }
    }
    if (selectedBundle && !isBundleEligibleForVoucher(voucherData, selectedBundle.id)) {
      return { success: false, error: "This voucher is not eligible for the selected bundle package." };
    }
    if (!selectedBundle && selectedTicket && !isTicketEligibleForVoucher(voucherData, selectedTicket.id, bundles)) {
      return { success: false, error: "This voucher is not eligible for the selected ticket tier." };
    }
    if (
      voucherData.applies_to === "merchandise" &&
      !validatedMerchEntries.some((m) => isMerchandiseEligibleForVoucher(voucherData, m.id))
    ) {
      return { success: false, error: "This voucher is not eligible for the selected merchandise." };
    }
    const eligibleMerchandiseTotal =
      voucherData.applies_to === "merchandise"
        ? validatedMerchEntries
            .filter((m) => isMerchandiseEligibleForVoucher(voucherData, m.id))
            .reduce((sum, m) => sum + m.price * m.quantity, 0)
        : merchandiseTotal;

    const vCheck = validateVoucherForCart(voucherData, {
      ticketPrice: selectedBundle ? 0 : ticketPrice,
      bundlePrice: selectedBundle ? bundlePrice : 0,
      merchandiseTotal: eligibleMerchandiseTotal,
      userEmail: verifiedEmail,
    });
    if (!vCheck.isValid) {
      return { success: false, error: vCheck.error ?? "This voucher cannot be applied." };
    }
    const calc = calculateVoucherDiscount(voucherData, {
      ticketPrice: selectedBundle ? 0 : ticketPrice,
      bundlePrice: selectedBundle ? bundlePrice : 0,
      merchandiseTotal: eligibleMerchandiseTotal,
    });
    voucherDiscountTotal = calc.totalDiscount;
  }

  let referralDiscountTotal = 0;
  if (normalizedReferralCode) {
    const effectiveBasePrice = bundlePrice > 0 ? bundlePrice : ticketPrice;
    const refCheck = await validateReferralCodeServerAction({
      code: normalizedReferralCode,
      eventId,
      ticketPrice: effectiveBasePrice,
      idToken: cookieToken,
    });
    if (!refCheck.valid) {
      return { success: false, error: refCheck.error ?? "Invalid referral code." };
    }
    if (effectiveBasePrice > 0) {
      referralDiscountTotal =
        refCheck.discountType === "fixed"
          ? Math.min(effectiveBasePrice, Math.max(0, refCheck.discountAmount ?? 0))
          : Math.round((effectiveBasePrice * Math.max(0, refCheck.discountPercentage ?? 0)) / 100);
    }
  }

  const totalDiscount = voucherDiscountTotal + referralDiscountTotal;
  if (totalDiscount > 0 && sanitizedItems.length > 0) {
    let remainingDiscount = totalDiscount;
    for (const item of sanitizedItems) {
      if (remainingDiscount <= 0) break;
      const itemSubtotal = item.price * item.quantity;
      const discountToApply = Math.min(itemSubtotal, remainingDiscount);
      const newSubtotal = Math.max(0, itemSubtotal - discountToApply);
      item.price = Math.round(newSubtotal / item.quantity);
      if (normalizedVoucherCode) {
        item.name = `${item.name} (${normalizedVoucherCode})`.slice(0, 200);
      } else if (normalizedReferralCode) {
        item.name = `${item.name} (Ref: ${normalizedReferralCode})`.slice(0, 200);
      }
      remainingDiscount -= discountToApply;
    }
  }

  const authoritativeSubtotal = sanitizedItems.reduce((sum, it) => sum + it.price * it.quantity, 0);
  if (authoritativeSubtotal <= 0) {
    return { success: false, error: "Payment link cannot be generated for zero or free total amount." };
  }

  const feeCalc = calculatePaymentGatewayFee(authoritativeSubtotal, eventDoc);
  const clientRequestedFees = Array.isArray(parsed.data.fees) && parsed.data.fees.length > 0;
  const authoritativeFees: DokuPaymentRequestInput["fees"] =
    feeCalc.isEnabled && feeCalc.feeAmount > 0 && (feeCalc.isPassedToAttendee || clientRequestedFees)
      ? [{ label: feeCalc.feeLabel || "Payment Gateway Fee", type: "fixed", value: feeCalc.feeAmount }]
      : [];

  const isProductionOverride =
    eventDoc.payment_environment === "production"
      ? true
      : eventDoc.payment_environment === "sandbox"
        ? false
        : !eventDoc.is_test;
  const authoritativeTitle =
    typeof eventDoc.title === "string" && eventDoc.title.trim()
      ? eventDoc.title.trim().slice(0, 200)
      : "GDG Jakarta Event";
  const authoritativeHeaderEmailUrl =
    (typeof eventDoc.header_email_url === "string" && eventDoc.header_email_url.trim()) ||
    (typeof eventDoc.headerEmailUrl === "string" && eventDoc.headerEmailUrl.trim()) ||
    DEFAULT_PAYMENT_HEADER_EMAIL_URL;
  const rawDeadline = Number(
    eventDoc.paymentDeadlinesInMinutes ?? eventDoc.paymentDeadlineMinutes ?? eventDoc.payment_deadline_minutes ?? 1440,
  );
  const authoritativeDeadlineMinutes = Math.min(
    43200,
    Math.max(15, Number.isFinite(rawDeadline) ? Math.floor(rawDeadline) : 1440),
  );
  const authoritativeEmailTemplate =
    typeof eventDoc.payment_email_template === "string" && eventDoc.payment_email_template.trim()
      ? eventDoc.payment_email_template.trim().slice(0, 100)
      : typeof eventDoc.paymentEmailTemplate === "string" && eventDoc.paymentEmailTemplate.trim()
        ? eventDoc.paymentEmailTemplate.trim().slice(0, 100)
        : "Ticketing";

  const sanitizedInput: DokuPaymentRequestInput = {
    customer: {
      name: parsed.data.customer.name.trim(),
      email: verifiedEmail,
      phone: parsed.data.customer.phone.trim(),
    },
    event: {
      id: eventId,
      title: authoritativeTitle,
      headerEmailUrl: authoritativeHeaderEmailUrl,
      paymentDeadlineMinutes: authoritativeDeadlineMinutes,
    },
    items: sanitizedItems,
    fees: authoritativeFees,
    payment: {
      paymentMethodTypes: ["QRIS"],
      sendEmail: true,
      emailTemplate: authoritativeEmailTemplate,
    },
    referenceId: undefined,
    requestId: undefined,
    isProduction: isProductionOverride,
  };

  return await generatePaymentLinkInternal(sanitizedInput, {
    purpose: "registration",
    creatorUid: verified.uid,
    creatorEmail: verifiedEmail,
    serviceToken,
    isProductionOverride,
  });
}

/**
 * Server Action: Cancels an active DOKU checkout order via the GDG Jakarta n8n Webhook API.
 * Organizers can cancel any order; members can cancel only their own non-merchandise orders.
 */
export async function cancelPaymentLinkAction(input: DokuCancelOrderRequestInput): Promise<CancelOrderDispatchResult> {
  const parsed = dokuCancelOrderRequestSchema.safeParse(input);
  if (!parsed.success) {
    const errorMsg = parsed.error.issues.map((i) => i.message).join(", ");
    return { success: false, error: errorMsg };
  }

  const isOrganizer = await isAuthorizedOrganizerSession();
  if (isOrganizer) {
    return await cancelPaymentLinkInternal(parsed.data);
  }

  let verified: { valid: boolean; email?: string; uid?: string; emailVerified?: boolean } = { valid: false };
  try {
    const cookieStore = await cookies();
    const cookieToken = cookieStore.get("auth_token")?.value?.trim();
    if (cookieToken) {
      verified = await verifyFirebaseIdToken(cookieToken);
    }
  } catch {
    verified = { valid: false };
  }
  if (!verified.valid || !verified.emailVerified || !verified.uid || !verified.email) {
    return { success: false, error: "Authentication required to cancel a payment order." };
  }

  const invoiceNumber = parsed.data.invoiceNumber.trim();
  if (!isSafeDocId(invoiceNumber)) {
    return { success: false, error: "Invalid invoice number." };
  }

  const verifiedEmail = verified.email.toLowerCase().trim();
  const serviceToken = await getFirestoreServiceToken();
  const invRes = await getFirestoreDocDetailed("payment_invoices", invoiceNumber, serviceToken);
  if (!invRes.ok) {
    return { success: false, error: "Unable to verify payment invoice right now. Please try again." };
  }
  const inv = invRes.data;
  let isProductionOverride = true;
  let pinnedCancelPayload: DokuCancelOrderRequestInput;

  if (inv) {
    const invPurpose = typeof inv.purpose === "string" ? inv.purpose.trim() : "";
    if (invPurpose === "merchandise_order") {
      return { success: false, error: "On-the-spot merchandise orders must be cancelled by an organizer." };
    }
    const invCreatorUid = typeof inv.creator_uid === "string" ? inv.creator_uid.trim() : "";
    const invCreatorEmail = typeof inv.creator_email === "string" ? inv.creator_email.toLowerCase().trim() : "";
    const ownerMatches =
      (Boolean(invCreatorUid) && invCreatorUid === verified.uid) ||
      (Boolean(invCreatorEmail) && invCreatorEmail === verifiedEmail);
    if (!ownerMatches) {
      return { success: false, error: "Unauthorized: You can only cancel your own payment order." };
    }
    if (typeof inv.registration_id === "string" && isSafeDocId(inv.registration_id)) {
      const reg = await getFirestoreDoc("event_registrations", inv.registration_id, serviceToken);
      if (reg) {
        const regUid = typeof reg.member_id === "string" ? reg.member_id.trim() : "";
        const regEmail = typeof reg.member_email === "string" ? reg.member_email.toLowerCase().trim() : "";
        if (regUid !== verified.uid && regEmail !== verifiedEmail) {
          return { success: false, error: "Unauthorized: You can only cancel your own payment order." };
        }
      }
    }
    isProductionOverride = inv.payment_environment !== "sandbox";
    pinnedCancelPayload = {
      invoiceNumber,
      originalRequestId:
        typeof inv.request_id === "string" && inv.request_id.trim() ? inv.request_id.trim() : undefined,
      requestId: undefined,
      reason: (parsed.data.reason ?? "Attendee cancelled order").trim().slice(0, 200),
      customer: { email: verifiedEmail },
      event: inv.event_id ? { id: String(inv.event_id) } : undefined,
      referenceId: typeof inv.registration_id === "string" ? inv.registration_id : undefined,
      isProduction: isProductionOverride,
    };
  } else {
    // Legacy pre-payment_invoices fallback (only on genuine HTTP 404): require matching registration ownership
    let reg: Record<string, unknown> | null = null;
    const match = await findRegistrationDoc(invoiceNumber, serviceToken);
    if (match?.data) {
      reg = match.data as unknown as Record<string, unknown>;
    } else if (parsed.data.referenceId && isSafeDocId(parsed.data.referenceId)) {
      const candidate = await getFirestoreDoc("event_registrations", parsed.data.referenceId, serviceToken);
      if (candidate && String(candidate.payment_invoice_number ?? "").trim() === invoiceNumber) {
        reg = candidate;
      }
    }
    if (!reg) {
      return { success: false, error: "Unauthorized: You can only cancel your own payment order." };
    }
    const regUid = typeof reg.member_id === "string" ? reg.member_id.trim() : "";
    const regEmail = typeof reg.member_email === "string" ? reg.member_email.toLowerCase().trim() : "";
    if (regUid !== verified.uid && regEmail !== verifiedEmail) {
      return { success: false, error: "Unauthorized: You can only cancel your own payment order." };
    }
    if (reg.payment_environment === "sandbox") {
      isProductionOverride = false;
    } else if (reg.payment_environment === "production") {
      isProductionOverride = true;
    } else if (typeof reg.event_id === "string" && isSafeDocId(reg.event_id)) {
      const ev = await getFirestoreDoc("events", reg.event_id, serviceToken);
      if (ev?.payment_environment === "sandbox" || (ev?.payment_environment !== "production" && ev?.is_test)) {
        isProductionOverride = false;
      }
    }
    pinnedCancelPayload = {
      invoiceNumber,
      originalRequestId:
        typeof reg.payment_request_id === "string" && reg.payment_request_id.trim()
          ? reg.payment_request_id.trim()
          : undefined,
      requestId: undefined,
      reason: (parsed.data.reason ?? "Attendee cancelled order").trim().slice(0, 200),
      customer: { email: verifiedEmail },
      event: reg.event_id ? { id: String(reg.event_id) } : undefined,
      referenceId: typeof reg.id === "string" ? reg.id : undefined,
      isProduction: isProductionOverride,
    };
  }

  return await cancelPaymentLinkInternal(pinnedCancelPayload, { isProductionOverride, serviceToken });
}

/**
 * Server Action: Queries DOKU's Check Status API (GET /orders/v1/status/{invoiceNumber}).
 * Restricted strictly to authorized organizers.
 */
export async function checkDokuPaymentStatusAction(input: CheckPaymentStatusInput): Promise<DokuStatusCheckResult> {
  if (!(await isAuthorizedOrganizerSession())) {
    return {
      success: false,
      isPaid: false,
      invoiceNumber: input.invoiceNumber || "",
      dokuStatus: "UNAUTHORIZED",
      message: "Unauthorized: Organizer session required for direct status check.",
      error: "Unauthorized",
    };
  }

  const serviceToken = await getFirestoreServiceToken();
  return await checkDokuPaymentStatusInternal(input, true, serviceToken);
}

export interface CheckMemberPaymentStatusInput {
  eventId: string;
  registrationId: string;
  idToken?: string;
}

export interface CheckMemberPaymentStatusResult {
  success: boolean;
  message: string;
  isPaid: boolean;
  dokuStatus?: string;
  checksRemaining: number;
  checkCount: number;
  limit: number;
  paymentChannel?: string;
  approvalCode?: string;
  paidAt?: string;
  statusLogs?: RegistrationStatusLog[];
  logEntry?: RegistrationStatusLog;
}

/**
 * Member Self-Service Payment Status Check (with configurable quota limit per event).
 * Enforces member_payment_check_limit (default: 3) from the Firestore event document.
 */
export async function checkMemberEventPaymentStatusAction(
  input: CheckMemberPaymentStatusInput,
): Promise<CheckMemberPaymentStatusResult> {
  const { eventId, registrationId, idToken } = input;
  if (
    !eventId ||
    !registrationId ||
    !isSafeDocId(String(eventId).trim()) ||
    !isSafeDocId(String(registrationId).trim())
  ) {
    return {
      success: false,
      message: "Valid Event ID and Registration ID are required.",
      isPaid: false,
      checksRemaining: 0,
      checkCount: 0,
      limit: 3,
    };
  }

  // Resolve caller auth token from explicit input or session cookie
  let authToken = idToken?.trim();
  if (!authToken) {
    try {
      const { cookies } = await import("next/headers");
      const cookieStore = await cookies();
      const cookieToken = cookieStore.get("auth_token")?.value;
      if (cookieToken?.trim()) {
        authToken = cookieToken.trim();
      }
    } catch {
      // Ignore in non-request contexts
    }
  }

  if (!authToken) {
    return {
      success: false,
      message: "Authentication required to check payment status.",
      isPaid: false,
      checksRemaining: 0,
      checkCount: 0,
      limit: 3,
    };
  }

  const tokenVerification = await verifyFirebaseIdToken(authToken);
  if (
    !tokenVerification.valid ||
    !tokenVerification.uid ||
    !tokenVerification.email ||
    !tokenVerification.emailVerified
  ) {
    return {
      success: false,
      message: "Invalid, expired, or unverified session. Please log in again.",
      isPaid: false,
      checksRemaining: 0,
      checkCount: 0,
      limit: 3,
    };
  }

  const callerUid = tokenVerification.uid;
  const callerEmail = tokenVerification.email.toLowerCase().trim();
  const isOrganizer = await isAuthorizedOrganizerSession();
  const serviceToken = await getFirestoreServiceToken();

  // 1. Fetch event doc via service token to get member check limit (default 3)
  let limit = 3;
  let isEventProduction: boolean | undefined;
  try {
    const eventDoc = await getFirestoreDoc("events", String(eventId), serviceToken);
    if (eventDoc) {
      if (typeof eventDoc.member_payment_check_limit === "number") {
        limit = Math.max(1, eventDoc.member_payment_check_limit);
      }
      if (eventDoc.payment_environment === "production") {
        isEventProduction = true;
      } else if (eventDoc.payment_environment === "sandbox") {
        isEventProduction = false;
      } else if (eventDoc.is_test) {
        isEventProduction = false;
      }
    }
  } catch (err) {
    console.warn(`[checkMemberEventPaymentStatusAction] Could not load event ${eventId}:`, err);
  }

  // 2. Fetch registration doc via service token
  let regData: Record<string, unknown> | null = null;
  let resolvedDocId = registrationId;

  try {
    regData = await getFirestoreDoc("event_registrations", registrationId, serviceToken);
    if (!regData) {
      const match = await findRegistrationDoc(registrationId, serviceToken);
      if (match?.data) {
        regData = match.data as unknown as Record<string, unknown>;
        resolvedDocId = match.id;
      }
    }
  } catch (err) {
    console.warn(`[checkMemberEventPaymentStatusAction] Error fetching registration ${registrationId}:`, err);
  }

  if (!regData) {
    return {
      success: false,
      message: "Registration record could not be found.",
      isPaid: false,
      checksRemaining: 0,
      checkCount: 0,
      limit,
    };
  }

  if (String(regData.event_id ?? "") !== String(eventId)) {
    return {
      success: false,
      message: "Registration does not belong to this event.",
      isPaid: false,
      checksRemaining: 0,
      checkCount: 0,
      limit,
    };
  }

  // Ownership verification: Caller must own the registration or be an authorized organizer
  if (!isOrganizer) {
    const regMemberId = String(regData.member_id || "");
    const regMemberEmail = String(regData.member_email || "")
      .toLowerCase()
      .trim();
    if (regMemberId !== callerUid && regMemberEmail !== callerEmail) {
      console.warn(
        `[Security] Blocked unauthorized check payment status: caller UID ${callerUid} does not match registration member_id ${regMemberId}`,
      );
      return {
        success: false,
        message: "Unauthorized: You can only check payment status for your own registration.",
        isPaid: false,
        checksRemaining: 0,
        checkCount: 0,
        limit,
      };
    }
  }

  // Check terminal state
  const currentRegStatus = String(regData.status || "")
    .toLowerCase()
    .trim();
  if (["cancelled", "canceled", "rejected", "refunded"].includes(currentRegStatus)) {
    return {
      success: false,
      message: "This registration has been cancelled or closed.",
      isPaid: false,
      checksRemaining: 0,
      checkCount: 0,
      limit,
    };
  }
  if (regData.status === "paid_and_registered" || regData.payment_status === "paid") {
    const existingLogs = Array.isArray(regData.status_logs) ? regData.status_logs : [];
    const hasPaidLog = existingLogs.some((l) => l.status === "paid_and_registered");
    const hasBundle = Boolean(regData.bundle_id || regData.bundle_name);
    const hasVouchers = Array.isArray(regData.bundle_vouchers) && regData.bundle_vouchers.length > 0;
    if (!hasPaidLog || (hasBundle && !hasVouchers)) {
      try {
        await updateRegistrationFromPayment(
          {
            registrationId: resolvedDocId,
            status: "paid_and_registered",
            paymentChannel: (regData.payment_channel as string) || "QRIS",
            paidAt: (regData.paid_at as string) || undefined,
            isTeamAccess: false,
          },
          serviceToken,
        );
      } catch (healErr) {
        console.warn("[checkMemberEventPaymentStatusAction] Background status log repair failed:", healErr);
      }
    }

    return {
      success: true,
      message: "Payment is already verified and your spot is confirmed!",
      isPaid: true,
      dokuStatus: "SUCCESS",
      checksRemaining: limit,
      checkCount: typeof regData.payment_check_count === "number" ? regData.payment_check_count : 0,
      limit,
      paymentChannel: (regData.payment_channel as string) || "QRIS",
      paidAt: (regData.paid_at as string) || undefined,
    };
  }

  const currentCount = typeof regData.payment_check_count === "number" ? regData.payment_check_count : 0;

  // 3. Enforce threshold
  if (currentCount >= limit) {
    return {
      success: false,
      message: `You have reached the maximum of ${limit} payment status checks. If you have already completed payment, please contact the GDG Jakarta organizers.`,
      isPaid: false,
      checksRemaining: 0,
      checkCount: currentCount,
      limit,
    };
  }

  // 4. Resolve Invoice Number strictly from top-level payment_invoice_number
  const invoiceNumber = (
    typeof regData.payment_invoice_number === "string" ? regData.payment_invoice_number : ""
  ).trim();

  if (!invoiceNumber || !isSafeDocId(invoiceNumber)) {
    return {
      success: false,
      message: "No payment invoice found yet. Please click 'Pay Now' to generate your QRIS payment code first.",
      isPaid: false,
      checksRemaining: limit - currentCount,
      checkCount: currentCount,
      limit,
    };
  }

  // Verify server-side payment_invoices binding when present and prevent invoice reuse across registrations or purposes
  const invRes = await getFirestoreDocDetailed("payment_invoices", invoiceNumber, serviceToken);
  if (!invRes.ok) {
    console.error(
      `[checkMemberEventPaymentStatusAction] Failed to verify payment_invoices/${invoiceNumber}:`,
      invRes.error,
    );
    return {
      success: false,
      isPaid: false,
      dokuStatus: "ERROR",
      message: "Unable to verify payment invoice right now. Please try again.",
      checksRemaining: limit - currentCount,
      checkCount: currentCount,
      limit,
    };
  }
  const invoiceBinding = invRes.data;
  if (invoiceBinding) {
    const boundEventId = typeof invoiceBinding.event_id === "string" ? invoiceBinding.event_id : "";
    const boundRegId = typeof invoiceBinding.registration_id === "string" ? invoiceBinding.registration_id : "";
    const boundPurpose = typeof invoiceBinding.purpose === "string" ? invoiceBinding.purpose.trim() : "";
    if (boundEventId !== String(eventId)) {
      console.error(
        `[Security Alert] Invoice event mismatch for ${invoiceNumber}: bound to ${boundEventId}, requested ${eventId}`,
      );
      return {
        success: false,
        isPaid: false,
        dokuStatus: "INVOICE_MISMATCH",
        message: "Payment invoice does not match this event. Please contact the organizers.",
        checksRemaining: limit - currentCount,
        checkCount: currentCount,
        limit,
      };
    }
    if (boundPurpose && boundPurpose !== "registration") {
      console.error(
        `[Security Alert] Invoice purpose mismatch for ${invoiceNumber}: bound to ${boundPurpose}, expected registration`,
      );
      return {
        success: false,
        isPaid: false,
        dokuStatus: "INVOICE_MISMATCH",
        message: "Payment invoice cannot be applied to an event registration. Please contact the organizers.",
        checksRemaining: limit - currentCount,
        checkCount: currentCount,
        limit,
      };
    }
    if (boundRegId && boundRegId !== resolvedDocId) {
      console.error(
        `[Security Alert] Invoice registration mismatch for ${invoiceNumber}: bound to ${boundRegId}, requested ${resolvedDocId}`,
      );
      return {
        success: false,
        isPaid: false,
        dokuStatus: "INVOICE_MISMATCH",
        message: "Payment invoice is already bound to another registration. Please contact the organizers.",
        checksRemaining: limit - currentCount,
        checkCount: currentCount,
        limit,
      };
    }
  }

  const matchingRegs = await queryFirestoreDocs<Record<string, unknown>>(
    "event_registrations",
    [
      {
        fieldFilter: {
          field: { fieldPath: "payment_invoice_number" },
          op: "EQUAL",
          value: { stringValue: invoiceNumber },
        },
      },
    ],
    20,
    serviceToken,
  );
  const otherPaidReg = matchingRegs.find(
    (doc) =>
      String(doc.id ?? "") !== resolvedDocId && (doc.status === "paid_and_registered" || doc.payment_status === "paid"),
  );
  if (otherPaidReg) {
    console.error(
      `[Security Alert] Blocked invoice reuse for ${invoiceNumber}: already paid on registration ${String(otherPaidReg.id)}`,
    );
    return {
      success: false,
      isPaid: false,
      dokuStatus: "INVOICE_REUSED",
      message: "This payment invoice has already been applied to another registration. Please contact the organizers.",
      checksRemaining: limit - currentCount,
      checkCount: currentCount,
      limit,
    };
  }

  // 5. Increment check count atomically via service token
  const nextCount = currentCount + 1;
  const checksRemaining = Math.max(0, limit - nextCount);

  try {
    await incrementFirestoreField("event_registrations", resolvedDocId, "payment_check_count", 1, serviceToken);
    await patchFirestoreDoc(
      "event_registrations",
      resolvedDocId,
      {
        last_payment_checked_at: new Date().toISOString(),
      },
      true,
      serviceToken,
    );
  } catch (err) {
    console.warn(`[checkMemberEventPaymentStatusAction] Failed to update payment_check_count:`, err);
  }

  // 6. Query DOKU internally (defer Firestore persistence until amount mismatch check passes)
  const dokuResult = await checkDokuPaymentStatusInternal(
    {
      invoiceNumber,
      eventId: String(eventId),
      registrationId: resolvedDocId,
      isProduction: isEventProduction,
      idToken: authToken,
    },
    isOrganizer,
    serviceToken,
    { skipFirestoreWrites: true, expectedPurpose: "registration" },
  );

  if (dokuResult.isPaid) {
    // Cross-check payment amount against registration total before persisting paid status
    const rawExpected = regData.payment_amount;
    const expectedAmount = rawExpected == null || rawExpected === "" ? 0 : Number(rawExpected);
    const paidAmount =
      typeof dokuResult.amount === "number" && Number.isFinite(dokuResult.amount) ? dokuResult.amount : undefined;

    if (
      !Number.isFinite(expectedAmount) ||
      expectedAmount < 0 ||
      paidAmount === undefined ||
      (expectedAmount > 0 && paidAmount < expectedAmount)
    ) {
      console.error(
        `[Security Alert] Payment amount missing or underpayment mismatch for registration ${resolvedDocId}: expected ${String(expectedAmount)}, received ${String(paidAmount)}`,
      );
      return {
        success: false,
        isPaid: false,
        dokuStatus: "AMOUNT_MISMATCH",
        message: "Payment amount does not match the registration total. Please contact the organizers.",
        checksRemaining,
        checkCount: nextCount,
        limit,
      };
    }

    const paidAt = dokuResult.paidAt ?? new Date().toISOString();
    const paymentChannel = dokuResult.paymentChannel ?? "QRIS";
    let updatedStatusLogs: RegistrationStatusLog[] | undefined;
    let newLogEntry: RegistrationStatusLog | undefined;

    try {
      const rawSanitized = (
        dokuResult.dokuResponse && typeof dokuResult.dokuResponse === "object" ? dokuResult.dokuResponse : {}
      ) as DokuCheckStatusResponse;
      const notificationPayload = buildNotificationPayloadFromCheckStatus(
        {
          ...rawSanitized,
          customer: {
            ...(rawSanitized.customer ?? {}),
            name: rawSanitized.customer?.name || String(regData.member_name || "Attendee"),
            email: String(regData.member_email || callerEmail),
            phone: typeof regData.member_phone === "string" ? regData.member_phone : "",
          },
        },
        invoiceNumber,
        { id: resolvedDocId, ...regData } as Partial<FirestoreRegistration>,
      );

      const n8nWebhookUrl = resolveDokuNotificationWebhookUrl();
      const { headers: n8nHeaders, rawBody } = buildDokuNotificationHeaders(notificationPayload, {
        isProduction: isEventProduction ?? true,
      });
      const apiKey = process.env.PAYMENT_WEBHOOK_SECRET ?? process.env.N8N_WEBHOOK_API_KEY ?? "";
      if (apiKey) {
        n8nHeaders["x-api-key"] = apiKey;
      }

      await fetch(n8nWebhookUrl, {
        method: "POST",
        headers: n8nHeaders,
        body: rawBody,
        signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(15_000) : undefined,
      }).catch((n8nErr) => {
        console.warn("[checkMemberEventPaymentStatusAction] Failed forwarding verified payment to n8n:", n8nErr);
      });
    } catch (n8nPrepErr) {
      console.warn("[checkMemberEventPaymentStatusAction] Failed preparing n8n notification:", n8nPrepErr);
    }

    try {
      const updateResult = await updateRegistrationFromPayment(
        {
          invoiceNumber,
          registrationId: resolvedDocId,
          status: "paid_and_registered",
          amount: paidAmount ?? expectedAmount,
          paymentChannel,
          paidAt,
          isTeamAccess: isOrganizer,
        },
        serviceToken,
      );
      if (updateResult.success) {
        updatedStatusLogs = updateResult.statusLogs;
        newLogEntry = updateResult.logEntry;
      }
    } catch (dbErr) {
      console.error("[checkMemberEventPaymentStatusAction] Failed updating registration from payment:", dbErr);
    }

    try {
      const dokuObj = (
        dokuResult.dokuResponse && typeof dokuResult.dokuResponse === "object" ? dokuResult.dokuResponse : {}
      ) as Record<string, unknown>;
      const issuerObj = dokuObj.issuer as { name?: string } | undefined;
      await recordPaymentTransaction(
        {
          invoice_number: invoiceNumber,
          customer_name: String(regData.member_name || "Customer").trim(),
          customer_email: String(regData.member_email || callerEmail),
          customer_phone: (regData.member_phone as string | null) || null,
          amount: paidAmount ?? expectedAmount ?? 0,
          issuer: issuerObj?.name || paymentChannel,
          payment_channel: paymentChannel,
          payment_status: "paid",
          transaction_date: paidAt,
          event_id: String(eventId),
          registration_id: resolvedDocId,
          raw_payload: dokuObj,
        },
        serviceToken,
      );
    } catch (txErr) {
      console.warn("[checkMemberEventPaymentStatusAction] Failed recording paid transaction:", txErr);
    }

    try {
      await revalidateDashboardPath("/dashboard/payments");
      await revalidateDashboardPath("/dashboard/events");
      await revalidateDashboardPath(`/dashboard/events/${eventId}`);
    } catch {
      // Ignore revalidation in edge contexts
    }

    return {
      success: true,
      isPaid: true,
      dokuStatus: "SUCCESS",
      message: "Payment confirmed! Your registration has been updated to Paid & Registered.",
      checksRemaining,
      checkCount: nextCount,
      limit,
      paymentChannel,
      approvalCode: dokuResult.approvalCode,
      paidAt,
      statusLogs: updatedStatusLogs,
      logEntry: newLogEntry,
    };
  }

  // Persist pending / expired / failed status via service token
  if (dokuResult.success) {
    try {
      const s = (dokuResult.dokuStatus ?? "").toLowerCase();
      let resolvedStatus = "pending";
      if (s === "order_expired" || s === "expired") resolvedStatus = "expired";
      else if (s === "failed") resolvedStatus = "failed";
      const dokuObj = (
        dokuResult.dokuResponse && typeof dokuResult.dokuResponse === "object" ? dokuResult.dokuResponse : {}
      ) as Record<string, unknown>;
      const issuerObj = dokuObj.issuer as { name?: string } | undefined;
      await recordPaymentTransaction(
        {
          invoice_number: invoiceNumber,
          customer_name: String(regData.member_name || "Customer").trim(),
          customer_email: String(regData.member_email || callerEmail),
          customer_phone: (regData.member_phone as string | null) || null,
          amount: dokuResult.amount ?? 0,
          issuer: issuerObj?.name || dokuResult.paymentChannel || "QRIS",
          payment_channel: dokuResult.paymentChannel ?? "QRIS",
          payment_status: resolvedStatus,
          transaction_date: new Date().toISOString(),
          event_id: String(eventId),
          registration_id: resolvedDocId,
          raw_payload: dokuObj,
        },
        serviceToken,
      );
      await revalidateDashboardPath("/dashboard/payments");
    } catch (txErr) {
      console.warn("[checkMemberEventPaymentStatusAction] Failed recording non-paid transaction:", txErr);
    }
  }

  let userFriendlyMsg = dokuResult.message;
  if (dokuResult.dokuStatus === "PENDING" || dokuResult.dokuStatus === "ORDER_GENERATED") {
    userFriendlyMsg = `Payment is still pending in DOKU. You have ${checksRemaining} check${checksRemaining === 1 ? "" : "s"} remaining.`;
  } else if (dokuResult.dokuStatus === "ORDER_EXPIRED" || dokuResult.dokuStatus === "EXPIRED") {
    userFriendlyMsg = "Payment has expired in DOKU. Please contact the organizers or request a payment link renewal.";
  }

  return {
    success: true,
    isPaid: false,
    dokuStatus: dokuResult.dokuStatus,
    message: userFriendlyMsg,
    checksRemaining,
    checkCount: nextCount,
    limit,
    paymentChannel: dokuResult.paymentChannel,
  };
}

/**
 * Server Action: Fetches all payment transactions for the organizer dashboard.
 * Requires authorized organizer session.
 */
export async function getPaymentTransactionsAction(): Promise<{
  success: boolean;
  transactions?: PaymentTransactionRecord[];
  error?: string;
}> {
  try {
    const isAuthorized = await isAuthorizedOrganizerSession();
    if (!isAuthorized) {
      return { success: false, error: "Unauthorized: Organizer access required." };
    }

    const serviceToken = await getFirestoreServiceToken();
    const transactions = await getPaymentTransactionsServer(serviceToken);
    return { success: true, transactions };
  } catch (err) {
    console.error("[getPaymentTransactionsAction] Error:", err);
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

const bulkCheckPaymentStatusSchema = z.object({
  invoiceNumbers: z.array(z.string().min(1)).min(1, "At least one invoice number is required"),
  isProduction: z.boolean().optional(),
});

export type BulkCheckPaymentStatusInput = z.infer<typeof bulkCheckPaymentStatusSchema>;

export interface BulkCheckPaymentStatusResult {
  success: boolean;
  error?: string;
  results: DokuStatusCheckResult[];
  summary: {
    total: number;
    paid: number;
    pending: number;
    failed: number;
    errors: number;
  };
}

/**
 * Server Action: Bulk queries DOKU Check Status API for a list of invoice numbers.
 * Reconciles payments and updates Firestore 'payment_transactions' and 'event_registrations'.
 */
export async function bulkCheckDokuPaymentStatusAction(
  input: BulkCheckPaymentStatusInput,
): Promise<BulkCheckPaymentStatusResult> {
  const isAuthorized = await isAuthorizedOrganizerSession();
  if (!isAuthorized) {
    return {
      success: false,
      error: "Unauthorized: Organizer session required for bulk status check.",
      results: [],
      summary: { total: 0, paid: 0, pending: 0, failed: 0, errors: 0 },
    };
  }

  const parsed = bulkCheckPaymentStatusSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues.map((i) => i.message).join(", "),
      results: [],
      summary: { total: 0, paid: 0, pending: 0, failed: 0, errors: 0 },
    };
  }

  const serviceToken = await getFirestoreServiceToken();
  const uniqueInvoices = Array.from(new Set(parsed.data.invoiceNumbers.map((s) => s.trim()).filter(Boolean)));
  const results: DokuStatusCheckResult[] = [];
  const summary = { total: uniqueInvoices.length, paid: 0, pending: 0, failed: 0, errors: 0 };

  const CHUNK_SIZE = 3;
  for (let i = 0; i < uniqueInvoices.length; i += CHUNK_SIZE) {
    const chunk = uniqueInvoices.slice(i, i + CHUNK_SIZE);
    const chunkResults = await Promise.all(
      chunk.map((invoiceNumber) =>
        checkDokuPaymentStatusInternal({ invoiceNumber, isProduction: parsed.data.isProduction }, true, serviceToken),
      ),
    );

    for (const res of chunkResults) {
      results.push(res);
      if (res.isPaid || res.dokuStatus === "SUCCESS") {
        summary.paid += 1;
      } else if (res.dokuStatus === "PENDING" || res.dokuStatus === "ORDER_GENERATED") {
        summary.pending += 1;
      } else if (res.dokuStatus === "ERROR" || !res.success) {
        summary.errors += 1;
      } else {
        summary.failed += 1;
      }
    }
  }

  try {
    await revalidateDashboardPath("/dashboard/payments");
    await revalidateDashboardPath("/dashboard/events");
    await revalidateDashboardPath("/dashboard/organizer");
  } catch {
    // Ignore in edge contexts
  }

  return {
    success: true,
    results,
    summary,
  };
}
