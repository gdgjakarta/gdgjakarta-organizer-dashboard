"use server";

import { z } from "zod";

import { calculatePaymentGatewayFee } from "@/lib/events/payment-fee";
import { normalizeMerchandiseOrder } from "@/lib/firestore/normalization";
import type { EventMerchandiseOrder, FirestoreEvent, MerchandiseOrderStatusLog } from "@/lib/firestore/types";
import { isServiceAccountConfigured } from "@/lib/google-service-account";
import {
  getAuthenticatedSessionUser,
  isAuthorizedOrganizerSession,
  isAuthorizedTeamSession,
} from "@/server/auth-guard";
import {
  cancelPaymentLinkInternal,
  checkDokuPaymentStatusInternal,
  generatePaymentLinkInternal,
} from "@/server/doku-internal";
import {
  deleteFirestoreDoc,
  findMerchandiseOrderDoc,
  getFirestoreDoc,
  getFirestoreServiceToken,
  patchFirestoreDoc,
  updateMerchandiseOrderFromPayment,
} from "@/server/firestore-admin";
import { revalidateDashboardPath } from "@/server/server-actions";

const isSafeDocId = (id: string) =>
  Boolean(id) && id.length <= 128 && id !== "." && !id.includes("/") && !id.includes("..");

const UNSAFE_OBJECT_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function sanitizeSelectedVariations(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const cleaned: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (UNSAFE_OBJECT_KEYS.has(k)) continue;
    if (typeof v === "string") cleaned[k] = v;
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function areVariationRecordsEqual(
  a: Record<string, string> | undefined,
  b: Record<string, string> | undefined,
): boolean {
  const entriesA = Object.entries(a ?? {}).sort(([ka], [kb]) => ka.localeCompare(kb));
  const entriesB = Object.entries(b ?? {}).sort(([ka], [kb]) => ka.localeCompare(kb));
  if (entriesA.length !== entriesB.length) return false;
  return entriesA.every(([k, v], i) => entriesB[i]?.[0] === k && entriesB[i]?.[1] === v);
}

const orderItemSchema = z.object({
  merchandise_id: z.string().min(1),
  name: z.string().min(1),
  price: z.number().min(0),
  quantity: z.number().int().min(1).max(50),
  selected_variations: z.record(z.string(), z.string()).optional(),
  image_url: z.string().optional(),
  bundle_id: z.string().optional(),
  bundle_name: z.string().optional(),
});

const createOrderSchema = z.object({
  eventId: z.string().min(1),
  eventTitle: z.string().min(1),
  customer: z.object({
    name: z.string().min(1, "Customer name is required"),
    email: z.string().email("Valid customer email is required"),
    phone: z.string().min(1, "Customer phone is required"),
    registration_id: z.string().nullable().optional(),
    attendee_code: z.string().nullable().optional(),
    bevy_attendee_id: z.number().nullable().optional(),
    is_imported_attendee: z.boolean().default(false),
  }),
  saleType: z.enum(["item", "bundle"]).default("item"),
  bundleId: z.string().nullable().optional(),
  bundleName: z.string().nullable().optional(),
  items: z.array(orderItemSchema).min(1, "At least one item is required"),
  subtotal: z.number().min(0),
  feeAmount: z.number().min(0).default(0),
  feeLabel: z.string().optional(),
  totalAmount: z.number().min(0),
  paymentMethod: z.enum(["qris", "cash_manual"]).default("qris"),
  markCollectedNow: z.boolean().default(false),
  notes: z.string().optional(),
  headerEmailUrl: z.string().optional(),
  paymentDeadlineMinutes: z.number().int().positive().optional().default(60),
  sendEmail: z.boolean().default(true),
  isProduction: z.boolean().optional(),
  actorName: z.string().optional(),
  actorId: z.string().optional(),
  authToken: z.string().optional(),
});

export type CreateOnTheSpotOrderInput = z.input<typeof createOrderSchema>;

/**
 * Server Action: Creates a new on-the-spot merchandise order.
 * Either generates a DOKU QRIS link or marks directly as paid via cash/manual handover.
 */
export async function createOnTheSpotMerchandiseOrderAction(input: CreateOnTheSpotOrderInput) {
  const isOrganizer = await isAuthorizedOrganizerSession();
  if (!isOrganizer) {
    return { success: false, error: "Unauthorized: Organizer access required to sell merchandise on the spot." };
  }

  const parsed = createOrderSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues.map((i) => i.message).join(", ") };
  }

  const data = parsed.data;
  const cleanEventId = data.eventId.trim();
  if (!isSafeDocId(cleanEventId)) {
    return { success: false, error: "Invalid event ID." };
  }

  const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
  const writeToken = serviceToken;

  const eventDocRaw = await getFirestoreDoc("events", cleanEventId, serviceToken);
  if (!eventDocRaw) {
    return { success: false, error: "Event not found." };
  }
  const eventDoc = eventDocRaw as unknown as Partial<FirestoreEvent>;
  const authoritativeEventTitle = eventDoc.title || data.eventTitle;

  const eventMerchandise = Array.isArray(eventDoc.merchandise) ? eventDoc.merchandise : [];
  const eventBundles = Array.isArray(eventDoc.bundles) ? eventDoc.bundles : [];
  const eventTickets = Array.isArray(eventDoc.tickets) ? eventDoc.tickets : [];

  let authoritativeItems: z.infer<typeof orderItemSchema>[] = [];
  let authoritativeSubtotal = 0;
  let authoritativeBundleId: string | null = null;
  let authoritativeBundleName: string | null = null;

  if (data.saleType === "bundle") {
    const cleanBundleId = data.bundleId?.trim() || "";
    const bundle = eventBundles.find((b) => b.id === cleanBundleId);
    if (!bundle) {
      return { success: false, error: "Selected bundle package not found on this event." };
    }
    authoritativeBundleId = bundle.id;
    authoritativeBundleName = bundle.name;
    const totalBundlePrice = Math.max(0, Number(bundle.price) || 0);
    const merchItems = Array.isArray(bundle.merchandise_items) ? bundle.merchandise_items : [];

    if (merchItems.length > 0) {
      const weights = merchItems.map((bi) => {
        const matchingMerch = eventMerchandise.find((m) => m.id === bi.merchandise_id);
        const basePrice = matchingMerch?.price && matchingMerch.price > 0 ? matchingMerch.price : 1;
        const qty = bi.quantity && bi.quantity > 0 ? bi.quantity : 1;
        return { bi, matchingMerch, qty, weight: basePrice * qty };
      });
      const totalWeight = weights.reduce((acc, w) => acc + w.weight, 0);
      const usedClientIndices = new Set<number>();
      let allocatedSum = 0;

      authoritativeItems = weights.map((w, index) => {
        let lineTotal: number;
        if (index === weights.length - 1) {
          lineTotal = Math.max(0, totalBundlePrice - allocatedSum);
        } else {
          lineTotal = totalWeight > 0 ? Math.round((totalBundlePrice * w.weight) / totalWeight) : 0;
          allocatedSum += lineTotal;
        }
        const unitPrice = w.qty > 0 ? Math.round(lineTotal / w.qty) : lineTotal;
        const clientIdx = data.items.findIndex(
          (it, idx) => !usedClientIndices.has(idx) && it.merchandise_id === w.bi.merchandise_id,
        );
        if (clientIdx >= 0) usedClientIndices.add(clientIdx);
        const chosenVariations =
          sanitizeSelectedVariations(clientIdx >= 0 ? data.items[clientIdx].selected_variations : undefined) ??
          sanitizeSelectedVariations(w.bi.default_variations);

        return {
          merchandise_id: w.bi.merchandise_id,
          name: w.matchingMerch?.name || "Merchandise Item",
          price: unitPrice,
          quantity: w.qty,
          ...(chosenVariations ? { selected_variations: chosenVariations } : {}),
          ...(w.matchingMerch?.image_url ? { image_url: w.matchingMerch.image_url } : {}),
          bundle_id: bundle.id,
          bundle_name: bundle.name,
        };
      });
    } else {
      const linkedTicket = bundle.ticket_id ? eventTickets.find((t) => t.id === bundle.ticket_id) : null;
      const ticketInfo = linkedTicket ? ` (${bundle.ticket_quantity || 1}x ${linkedTicket.name})` : "";
      authoritativeItems = [
        {
          merchandise_id: bundle.id,
          name: `${bundle.name}${ticketInfo}`,
          price: totalBundlePrice,
          quantity: 1,
          bundle_id: bundle.id,
          bundle_name: bundle.name,
        },
      ];
    }
    authoritativeSubtotal = totalBundlePrice;
  } else {
    for (const it of data.items) {
      const merch = eventMerchandise.find((m) => m.id === it.merchandise_id);
      if (!merch) {
        return { success: false, error: `Merchandise item "${it.merchandise_id}" not found on this event.` };
      }
      const chosenVariations = sanitizeSelectedVariations(it.selected_variations);
      let unitPrice = merch.is_free ? 0 : Math.max(0, Number(merch.price) || 0);
      if (!merch.is_free && Array.isArray(merch.variations) && chosenVariations) {
        for (const v of merch.variations) {
          const selectedOpt = chosenVariations[v.name];
          const overridePrice = selectedOpt ? v.option_details?.[selectedOpt]?.price : undefined;
          if (typeof overridePrice === "number" && Number.isFinite(overridePrice) && overridePrice >= 0) {
            unitPrice = overridePrice;
          }
        }
      }
      authoritativeItems.push({
        merchandise_id: merch.id,
        name: merch.name,
        price: unitPrice,
        quantity: it.quantity,
        ...(chosenVariations ? { selected_variations: chosenVariations } : {}),
        ...(merch.image_url ? { image_url: merch.image_url } : {}),
      });
    }
    authoritativeSubtotal = authoritativeItems.reduce((sum, it) => sum + it.price * it.quantity, 0);
  }

  const feeCalc =
    data.paymentMethod === "cash_manual"
      ? { isEnabled: false, isPassedToAttendee: false, feeAmount: 0, feeLabel: "" }
      : calculatePaymentGatewayFee(authoritativeSubtotal, eventDoc);
  const authoritativeFeeAmount = feeCalc.isEnabled && feeCalc.isPassedToAttendee ? Math.max(0, feeCalc.feeAmount) : 0;
  const authoritativeFeeLabel = authoritativeFeeAmount > 0 ? feeCalc.feeLabel : undefined;
  const authoritativeTotalAmount = authoritativeSubtotal + authoritativeFeeAmount;

  const sessionUser = await getAuthenticatedSessionUser();
  const actorName = sessionUser?.name || "Event Organizer";
  const actorId = sessionUser?.id || "organizer";

  const now = new Date().toISOString();
  const orderId = `OTS-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const shortDate = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  const orderNumber = `OTS-${shortDate}-${randomSuffix}`;

  const cleanEmail = data.customer.email.toLowerCase().trim();
  let formattedPhone = data.customer.phone.trim().replace(/[\s-]/g, "");
  if (formattedPhone.startsWith("+")) formattedPhone = formattedPhone.slice(1);
  if (formattedPhone.startsWith("0")) formattedPhone = `62${formattedPhone.slice(1)}`;

  const initialLog: MerchandiseOrderStatusLog = {
    id: `log_${Date.now()}_created`,
    action: "order_created",
    timestamp: now,
    actor_id: actorId,
    actor_name: actorName,
    notes:
      data.paymentMethod === "cash_manual"
        ? "Order created and paid via Cash / Direct Handover."
        : "Order created. DOKU QRIS checkout initiated.",
  };

  const statusLogs: MerchandiseOrderStatusLog[] = [initialLog];

  if (data.markCollectedNow) {
    statusLogs.push({
      id: `log_${Date.now()}_collected`,
      action: "merchandise_collected",
      timestamp: now,
      actor_id: actorId,
      actor_name: actorName,
      notes: "Merchandise handed over and marked as collected on the spot.",
    });
  }

  if (data.paymentMethod === "cash_manual") {
    // Immediate paid status
    const orderDocPayload: Record<string, unknown> = {
      id: orderId,
      order_number: orderNumber,
      event_id: cleanEventId,
      event_title: authoritativeEventTitle,
      order_type: "on_the_spot",
      sale_type: data.saleType,
      bundle_id: authoritativeBundleId,
      bundle_name: authoritativeBundleName,
      customer: {
        ...data.customer,
        email: cleanEmail,
        phone: formattedPhone,
      },
      items: authoritativeItems,
      subtotal: authoritativeSubtotal,
      fee_amount: authoritativeFeeAmount,
      fee_label: authoritativeFeeLabel,
      total_amount: authoritativeTotalAmount,
      payment_method: "cash_manual",
      payment_status: "paid",
      collection_status: data.markCollectedNow ? "collected" : "uncollected",
      collected_at: data.markCollectedNow ? now : null,
      collected_by_name: data.markCollectedNow ? actorName : null,
      collected_by_id: data.markCollectedNow ? actorId : null,
      payment_channel: "Cash / Manual",
      paid_at: now,
      status_logs: statusLogs,
      created_at: now,
      updated_at: now,
      created_by_id: actorId,
      created_by_name: actorName,
      notes: data.notes || null,
    };

    const saved = await patchFirestoreDoc("event_merchandise_orders", orderId, orderDocPayload, true, writeToken);
    if (!saved) {
      return { success: false, error: "Failed to save merchandise order to Firestore." };
    }

    void revalidateDashboardPath(`/dashboard/events/${cleanEventId}`).catch(() => undefined);
    void revalidateDashboardPath("/dashboard/member/purchases").catch(() => undefined);

    return {
      success: true,
      orderId,
      orderNumber,
      isPaid: true,
      collectionStatus: data.markCollectedNow ? "collected" : "uncollected",
    };
  }

  // QRIS Flow via n8n and DOKU
  // Resolve payment environment
  let isProduction = data.isProduction;
  if (isProduction === undefined) {
    if (eventDoc.payment_environment === "production") isProduction = true;
    else if (eventDoc.payment_environment === "sandbox") isProduction = false;
    else if (eventDoc.is_test !== undefined) isProduction = !eventDoc.is_test;
  }
  if (isProduction === undefined) isProduction = true;

  // Format DOKU line items
  const dokuItems = authoritativeItems.map((it) => {
    const varText = it.selected_variations ? Object.values(it.selected_variations).filter(Boolean).join(", ") : "";
    const name = varText ? `${it.name} (${varText})` : it.name;
    return {
      id: it.merchandise_id,
      name,
      quantity: it.quantity,
      price: it.price,
      imageUrl: it.image_url,
      type: "Merchandise",
    };
  });

  const fees =
    authoritativeFeeAmount > 0
      ? [
          {
            label: authoritativeFeeLabel || "Payment Gateway Fee",
            type: "fixed" as const,
            value: authoritativeFeeAmount,
          },
        ]
      : [];

  const paymentLinkRes = await generatePaymentLinkInternal(
    {
      customer: {
        name: data.customer.name,
        email: cleanEmail,
        phone: formattedPhone,
      },
      event: {
        id: cleanEventId,
        title: authoritativeEventTitle,
        headerEmailUrl: data.headerEmailUrl,
        paymentDeadlineMinutes: data.paymentDeadlineMinutes || 60,
      },
      items: dokuItems,
      fees,
      payment: {
        paymentMethodTypes: ["QRIS"],
        sendEmail: data.sendEmail,
        emailTemplate: "Merchandise On The Spot",
      },
      referenceId: orderId,
      isProduction,
    },
    {
      purpose: "merchandise_order",
      creatorUid: sessionUser?.id || null,
      creatorEmail: cleanEmail,
    },
  );

  if (!paymentLinkRes.success || !paymentLinkRes.paymentUrl || !paymentLinkRes.invoiceNumber) {
    return {
      success: false,
      error: paymentLinkRes.error || "Failed to generate DOKU QRIS payment link via n8n.",
    };
  }

  const orderDocPayload: Record<string, unknown> = {
    id: orderId,
    order_number: orderNumber,
    event_id: cleanEventId,
    event_title: authoritativeEventTitle,
    order_type: "on_the_spot",
    sale_type: data.saleType,
    bundle_id: authoritativeBundleId,
    bundle_name: authoritativeBundleName,
    customer: {
      ...data.customer,
      email: cleanEmail,
      phone: formattedPhone,
    },
    items: authoritativeItems,
    subtotal: authoritativeSubtotal,
    fee_amount: authoritativeFeeAmount,
    fee_label: authoritativeFeeLabel,
    total_amount: authoritativeTotalAmount,
    payment_method: "qris",
    payment_status: "waiting_for_payment",
    collection_status: data.markCollectedNow ? "collected" : "uncollected",
    collected_at: data.markCollectedNow ? now : null,
    collected_by_name: data.markCollectedNow ? actorName : null,
    collected_by_id: data.markCollectedNow ? actorId : null,
    payment_url: paymentLinkRes.paymentUrl,
    payment_invoice_number: paymentLinkRes.invoiceNumber,
    payment_channel: "QRIS",
    status_logs: statusLogs,
    created_at: now,
    updated_at: now,
    created_by_id: actorId,
    created_by_name: actorName,
    notes: data.notes || null,
  };

  const saved = await patchFirestoreDoc("event_merchandise_orders", orderId, orderDocPayload, true, writeToken);
  if (!saved) {
    return { success: false, error: "Payment link generated but failed to save order to Firestore." };
  }

  void revalidateDashboardPath(`/dashboard/events/${cleanEventId}`).catch(() => undefined);
  void revalidateDashboardPath("/dashboard/member/purchases").catch(() => undefined);

  return {
    success: true,
    orderId,
    orderNumber,
    paymentUrl: paymentLinkRes.paymentUrl,
    invoiceNumber: paymentLinkRes.invoiceNumber || orderNumber,
    amount: paymentLinkRes.amount ?? authoritativeTotalAmount,
    expiredDatetime: paymentLinkRes.expiredDatetime,
  };
}

/**
 * Server Action: Checks payment status for an on-the-spot merchandise order.
 * Queries DOKU Status API directly and reconciles Firestore order if paid.
 */
export async function checkOnTheSpotPaymentStatusAction(orderId: string, invoiceNumber?: string, token?: string) {
  const isOrganizer = await isAuthorizedOrganizerSession();
  if (!isOrganizer) {
    return { success: false, error: "Unauthorized: Organizer access required to check payment status." };
  }

  const cleanOrderId = (orderId || "").trim();
  const cleanInvoice = (invoiceNumber || "").trim();
  if (!cleanOrderId && !cleanInvoice) {
    return { success: false, error: "Order ID or invoice number is required." };
  }

  const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
  const resolvedToken = serviceToken ?? token;

  let orderDoc = await findMerchandiseOrderDoc(cleanOrderId || cleanInvoice, resolvedToken);
  if (!orderDoc && cleanInvoice) {
    orderDoc = await findMerchandiseOrderDoc(cleanInvoice, resolvedToken);
  }

  if (!orderDoc) {
    return { success: false, error: "Merchandise order not found." };
  }

  const order = orderDoc.data;
  if (order.payment_status === "paid") {
    return {
      success: true,
      isPaid: true,
      order,
      message: "Order has already been confirmed as paid.",
    };
  }

  const targetInvoice = (order.payment_invoice_number || cleanInvoice || order.order_number || "").trim();
  if (!targetInvoice || !isSafeDocId(targetInvoice)) {
    return { success: false, error: "No valid invoice number associated with this order." };
  }

  const { getFirestoreDocDetailed } = await import("@/server/firestore-admin");
  const invRes = await getFirestoreDocDetailed("payment_invoices", targetInvoice, resolvedToken);
  if (!invRes.ok) {
    return {
      success: false,
      isPaid: false,
      error: "Unable to verify payment invoice record right now. Please try again.",
    };
  }
  if (invRes.data) {
    const invEventId = String(invRes.data.event_id ?? "").trim();
    const invPurpose = typeof invRes.data.purpose === "string" ? invRes.data.purpose.trim() : "";
    if (invEventId !== String(order.event_id) || (invPurpose && invPurpose !== "merchandise_order")) {
      return {
        success: false,
        isPaid: false,
        dokuStatus: "INVOICE_MISMATCH",
        error: "Payment invoice does not match this merchandise order.",
      };
    }
  }

  // Check with DOKU Status internal using service-account token after organizer auth verification
  const statusRes = await checkDokuPaymentStatusInternal(
    {
      invoiceNumber: targetInvoice,
      eventId: order.event_id,
    },
    true,
    resolvedToken,
    { skipFirestoreWrites: true, expectedPurpose: "merchandise_order" },
  );

  if (!statusRes.success) {
    return {
      success: false,
      isPaid: false,
      error: statusRes.error || "Failed to query DOKU payment status.",
      dokuStatus: statusRes.dokuStatus,
    };
  }

  if (statusRes.isPaid) {
    const expectedTotal = Number(order.total_amount);
    const paidAmount =
      typeof statusRes.amount === "number" && Number.isFinite(statusRes.amount) ? statusRes.amount : Number.NaN;
    if (
      !Number.isFinite(expectedTotal) ||
      expectedTotal < 0 ||
      !Number.isFinite(paidAmount) ||
      paidAmount < expectedTotal
    ) {
      return {
        success: false,
        isPaid: false,
        dokuStatus: statusRes.dokuStatus,
        error: "Verified payment amount does not meet the order total.",
      };
    }

    const reconcileRes = await updateMerchandiseOrderFromPayment(
      {
        invoiceNumber: targetInvoice,
        orderId: order.id,
        amount: paidAmount,
        paymentChannel: statusRes.paymentChannel || "QRIS",
        paidAt: statusRes.paidAt,
        isTeamAccess: true,
      },
      resolvedToken,
    );

    try {
      await revalidateDashboardPath(`/dashboard/events/${order.event_id}`);
      await revalidateDashboardPath("/dashboard/member/purchases");
    } catch {
      // Ignore
    }

    return {
      success: true,
      isPaid: true,
      order: reconcileRes.order ?? { ...order, payment_status: "paid" },
      message: "Payment successfully verified! Marked as paid.",
    };
  }

  return {
    success: true,
    isPaid: false,
    dokuStatus: statusRes.dokuStatus,
    message: statusRes.message || "Payment is still pending on DOKU QRIS.",
  };
}

/**
 * Server Action: Manually marks an on-the-spot merchandise order as collected or uncollected.
 */
export async function updateMerchandiseOrderCollectionStatusAction(
  orderId: string,
  isCollected: boolean,
  notes?: string,
  _actor?: { id?: string; name?: string },
  token?: string,
  updatedItems?: EventMerchandiseOrder["items"],
) {
  const isTeam = await isAuthorizedTeamSession();
  if (!isTeam) {
    return { success: false, error: "Unauthorized: Team access required to update collection status." };
  }

  const cleanOrderId = (orderId || "").trim();
  if (!isSafeDocId(cleanOrderId)) {
    return { success: false, error: "Invalid order ID." };
  }

  const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
  const resolvedToken = serviceToken ?? token;
  const sessionUser = await getAuthenticatedSessionUser();
  const actorName = sessionUser?.name || "Event Organizer";
  const actorId = sessionUser?.id || "organizer";

  const orderDoc = await getFirestoreDoc("event_merchandise_orders", cleanOrderId, resolvedToken);
  if (!orderDoc) {
    return { success: false, error: `Order ${cleanOrderId} not found.` };
  }

  const existing = normalizeMerchandiseOrder(orderDoc, cleanOrderId);
  const now = new Date().toISOString();
  const nextStatus = isCollected ? "collected" : "uncollected";

  const existingLogs = Array.isArray(existing.status_logs) ? existing.status_logs : [];
  const nextLogs = [...existingLogs];

  if (isCollected) {
    nextLogs.push({
      id: `log_${Date.now()}_collection`,
      action: "merchandise_collected",
      timestamp: now,
      actor_id: actorId,
      actor_name: actorName,
      notes: notes || "Merchandise handed over and marked as collected on the spot.",
    });
  } else {
    nextLogs.push({
      id: `log_${Date.now()}_uncollected`,
      action: "merchandise_uncollected",
      timestamp: now,
      actor_id: actorId,
      actor_name: actorName,
      notes: notes || "Merchandise marked as uncollected.",
    });
  }

  const patchPayload: Record<string, unknown> = {
    collection_status: nextStatus,
    collected_at: isCollected ? now : null,
    collected_by_name: isCollected ? actorName : null,
    collected_by_id: isCollected ? actorId : null,
    status_logs: nextLogs,
    updated_at: now,
  };

  if (updatedItems && Array.isArray(updatedItems)) {
    const existingItems = Array.isArray(existing.items) ? existing.items : [];
    if (updatedItems.length !== existingItems.length) {
      return { success: false, error: "Invalid item variation update." };
    }
    const changedIndices: number[] = [];
    for (let idx = 0; idx < existingItems.length; idx++) {
      const existingItem = existingItems[idx];
      const candidate = updatedItems[idx];
      if (!candidate || candidate.merchandise_id !== existingItem.merchandise_id) {
        return { success: false, error: "Invalid item variation update." };
      }
      const nextVariations = sanitizeSelectedVariations(candidate.selected_variations);
      const prevVariations = sanitizeSelectedVariations(existingItem.selected_variations);
      if (!areVariationRecordsEqual(prevVariations, nextVariations)) {
        changedIndices.push(idx);
      }
    }
    if (changedIndices.length > 0) {
      const eventDocRaw = await getFirestoreDoc("events", existing.event_id, resolvedToken);
      if (!eventDocRaw) {
        return { success: false, error: "Event not found for variation validation." };
      }
      const eventDoc = eventDocRaw as unknown as Partial<FirestoreEvent>;
      const eventMerchandise = Array.isArray(eventDoc.merchandise) ? eventDoc.merchandise : [];
      const mergedItems = [...existingItems];
      for (const idx of changedIndices) {
        const existingItem = existingItems[idx];
        const rawVars = updatedItems[idx].selected_variations;
        if (rawVars !== undefined && rawVars !== null && (typeof rawVars !== "object" || Array.isArray(rawVars))) {
          return { success: false, error: "Invalid item variation update." };
        }
        const entries = rawVars ? Object.entries(rawVars as Record<string, unknown>) : [];
        if (entries.length > 10) {
          return { success: false, error: "Too many variation keys provided." };
        }
        const merch = eventMerchandise.find((m) => m.id === existingItem.merchandise_id);
        if (!merch) {
          return { success: false, error: `Merchandise item "${existingItem.name}" not found on event.` };
        }
        const normalized: Record<string, string> = {};
        if (entries.length > 0 && (!Array.isArray(merch.variations) || merch.variations.length === 0)) {
          return { success: false, error: `Merchandise item "${existingItem.name}" has no configurable variations.` };
        }
        for (const [rawKey, rawVal] of entries) {
          if (UNSAFE_OBJECT_KEYS.has(rawKey)) continue;
          const key = rawKey.trim();
          if (!key || key.length > 100 || typeof rawVal !== "string") {
            return { success: false, error: "Invalid item variation update." };
          }
          const val = rawVal.trim();
          if (!val || val.length > 100) {
            return { success: false, error: "Invalid item variation update." };
          }
          const matchingVar = merch.variations.find((v) => v.name.toLowerCase().trim() === key.toLowerCase());
          if (!matchingVar) {
            return { success: false, error: `Unknown variation "${key}" for "${existingItem.name}".` };
          }
          const matchedOpt = Array.isArray(matchingVar.options)
            ? matchingVar.options.find((opt) => opt === val || opt.toLowerCase().trim() === val.toLowerCase())
            : undefined;
          if (!matchedOpt) {
            return { success: false, error: `Invalid option "${val}" for ${matchingVar.name} (${existingItem.name}).` };
          }
          const detail = matchingVar.option_details?.[matchedOpt] as
            | { price?: number | null; price_override?: number | null }
            | undefined;
          const optPrice =
            typeof detail?.price_override === "number" && Number.isFinite(detail.price_override)
              ? detail.price_override
              : typeof detail?.price === "number" && Number.isFinite(detail.price)
                ? detail.price
                : undefined;
          if (optPrice !== undefined && optPrice > Number(existingItem.price ?? 0)) {
            return {
              success: false,
              error: `Cannot swap "${existingItem.name}" to ${matchingVar.name} "${matchedOpt}" because its price exceeds the original item price.`,
            };
          }
          normalized[matchingVar.name] = matchedOpt;
        }
        mergedItems[idx] = {
          ...existingItem,
          selected_variations: Object.keys(normalized).length > 0 ? normalized : undefined,
        };
      }
      patchPayload.items = mergedItems;
    }
  }

  const success = await patchFirestoreDoc("event_merchandise_orders", cleanOrderId, patchPayload, true, resolvedToken);
  if (!success) {
    return { success: false, error: "Failed to update collection status." };
  }

  try {
    await revalidateDashboardPath(`/dashboard/events/${existing.event_id}`);
    await revalidateDashboardPath("/dashboard/member/purchases");
  } catch {
    // Ignore
  }

  return { success: true };
}

/**
 * Server Action: Cancels an on-the-spot order (pending or paid).
 * If the order was paid, setting status to 'cancelled' automatically removes it
 * from the sold metrics and restores merchandise inventory stock.
 */
export async function cancelOnTheSpotOrderAction(
  orderId: string,
  reason?: string,
  _actor?: { id?: string; name?: string },
  token?: string,
) {
  const isOrganizer = await isAuthorizedOrganizerSession();
  if (!isOrganizer) {
    return { success: false, error: "Unauthorized: Organizer access required to cancel order." };
  }

  const cleanOrderId = (orderId || "").trim();
  if (!isSafeDocId(cleanOrderId)) {
    return { success: false, error: "Invalid order ID." };
  }

  const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
  const resolvedToken = serviceToken ?? token;
  const sessionUser = await getAuthenticatedSessionUser();
  const actorName = sessionUser?.name || "Event Organizer";
  const actorId = sessionUser?.id || "organizer";

  const orderDoc = await getFirestoreDoc("event_merchandise_orders", cleanOrderId, resolvedToken);
  if (!orderDoc) {
    return { success: false, error: `Order ${cleanOrderId} not found.` };
  }

  const existing = normalizeMerchandiseOrder(orderDoc, cleanOrderId);
  const isPaid = existing.payment_status === "paid";

  const now = new Date().toISOString();
  const existingLogs = Array.isArray(existing.status_logs) ? existing.status_logs : [];
  const logEntry: MerchandiseOrderStatusLog = {
    id: `log_${Date.now()}_cancelled`,
    action: "order_cancelled",
    timestamp: now,
    actor_id: actorId,
    actor_name: actorName,
    notes:
      reason ||
      (isPaid
        ? "Order cancelled by organizer at venue (items returned / refunded). Stock restored."
        : "Order cancelled by organizer."),
  };

  // If the order was awaiting payment on DOKU QRIS, cancel the active payment link
  if (
    !isPaid &&
    existing.payment_status !== "cancelled" &&
    (existing.payment_url || existing.payment_method === "qris" || existing.payment_invoice_number)
  ) {
    const targetInvoice = existing.payment_invoice_number || existing.order_number;
    if (targetInvoice) {
      try {
        console.log(
          `[cancelOnTheSpotOrderAction] Cancelling active DOKU payment link for order ${cleanOrderId} (Invoice: ${targetInvoice})...`,
        );
        await cancelPaymentLinkInternal({
          invoiceNumber: targetInvoice,
          reason: reason || "On-the-spot merchandise order cancelled by organizer",
          customer: {
            name: existing.customer.name,
            email: existing.customer.email,
            phone: existing.customer.phone,
          },
          event: {
            id: existing.event_id,
            title: existing.event_title,
          },
          referenceId: cleanOrderId,
        }).catch((err) => {
          console.warn("[cancelOnTheSpotOrderAction] Error cancelling DOKU payment link:", err);
        });
      } catch (cancelErr) {
        console.warn("[cancelOnTheSpotOrderAction] Failed to trigger cancelPaymentLinkInternal:", cancelErr);
      }
    }
  }

  const patchPayload = {
    payment_status: "cancelled",
    status_logs: [...existingLogs, logEntry],
    updated_at: now,
  };

  const success = await patchFirestoreDoc("event_merchandise_orders", cleanOrderId, patchPayload, true, resolvedToken);
  if (!success) {
    return { success: false, error: "Failed to cancel order." };
  }

  void revalidateDashboardPath(`/dashboard/events/${existing.event_id}`).catch(() => undefined);
  void revalidateDashboardPath("/dashboard/member/purchases").catch(() => undefined);

  return { success: true };
}

/**
 * Server Action: Permanently removes a customer's on-the-spot merchandise order from the list.
 * If the order was in 'paid' status, removing it decreases the units sold and restores inventory stock.
 * If the order has an active DOKU payment link (unpaid), calls cancelPaymentLinkInternal to invalidate the payment link.
 */
export async function deleteOnTheSpotOrderAction(orderId: string, eventId?: string) {
  const isOrganizer = await isAuthorizedOrganizerSession();
  if (!isOrganizer) {
    return { success: false, error: "Unauthorized: Organizer access required to remove customer order." };
  }

  const cleanOrderId = (orderId || "").trim();
  if (!isSafeDocId(cleanOrderId)) {
    return { success: false, error: "Invalid order ID." };
  }

  const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
  const orderDoc = await getFirestoreDoc("event_merchandise_orders", cleanOrderId, serviceToken);
  const existing = orderDoc ? normalizeMerchandiseOrder(orderDoc, cleanOrderId) : null;
  const targetEventId = eventId || existing?.event_id;

  // If the order has an active DOKU payment link (not yet paid / cancelled), cancel it on DOKU/n8n
  let cancelledPaymentLink = false;
  if (
    existing &&
    existing.payment_status !== "paid" &&
    existing.payment_status !== "cancelled" &&
    (existing.payment_url || existing.payment_method === "qris" || existing.payment_invoice_number)
  ) {
    const targetInvoice = existing.payment_invoice_number || existing.order_number;
    if (targetInvoice) {
      try {
        console.log(
          `[deleteOnTheSpotOrderAction] Cancelling active DOKU payment link for order ${cleanOrderId} (Invoice: ${targetInvoice})...`,
        );
        const cancelRes = await cancelPaymentLinkInternal({
          invoiceNumber: targetInvoice,
          reason: "Customer order removed from on-the-spot list by organizer",
          customer: {
            name: existing.customer.name,
            email: existing.customer.email,
            phone: existing.customer.phone,
          },
          event: {
            id: targetEventId,
            title: existing.event_title,
          },
          referenceId: cleanOrderId,
        });

        if (cancelRes.success) {
          cancelledPaymentLink = true;
          console.log(
            "[deleteOnTheSpotOrderAction] Successfully cancelled DOKU payment link:",
            cancelRes.invoiceNumber,
          );
        } else {
          console.warn("[deleteOnTheSpotOrderAction] DOKU cancellation warning:", cancelRes.error);
        }
      } catch (cancelErr) {
        console.warn("[deleteOnTheSpotOrderAction] Failed to trigger cancelPaymentLinkInternal:", cancelErr);
      }
    }
  }

  const deleted = await deleteFirestoreDoc("event_merchandise_orders", cleanOrderId, serviceToken);
  if (!deleted) {
    return { success: false, error: "Failed to delete merchandise order from Firestore." };
  }

  if (targetEventId) {
    void revalidateDashboardPath(`/dashboard/events/${targetEventId}`).catch(() => undefined);
  }
  void revalidateDashboardPath("/dashboard/member/purchases").catch(() => undefined);

  return {
    success: true,
    orderId: cleanOrderId,
    deletedOrder: existing,
    cancelledPaymentLink,
  };
}
