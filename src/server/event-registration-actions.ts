"use server";

import {
  ACCESSIBILITY_NEED_OPTIONS,
  ACCESSIBILITY_NOTES_MAX_LENGTH,
  ACCESSIBILITY_STATUSES,
  type AccessibilityNeedOption,
  type AccessibilityStatus,
} from "@/lib/accessibility/schema";
import { registrationInviteScope, verifyInviteTokenHash } from "@/lib/cfp/token-crypto";
import { getBundleSalesStatus } from "@/lib/events/bundle-templates";
import { generateBundleFriendVouchers } from "@/lib/events/bundle-voucher-generator";
import { isRegistrationInSession } from "@/lib/events/capacity-validator";
import { DEFAULT_PAYMENT_HEADER_EMAIL_URL } from "@/lib/events/doku-payment";
import { getMerchandiseSalesStatus } from "@/lib/events/merchandise-templates";
import {
  getEventRefundCutoff,
  getRegistrationMerchandiseRefundAmount,
  getRegistrationRefundAmount,
  hasUncollectedMerchandise,
} from "@/lib/events/refund-utils";
import {
  DEFAULT_REGULAR_TICKET_ID,
  DEFAULT_REGULAR_TICKET_NAME,
  ensureEventTickets,
  getTicketSalesStatus,
} from "@/lib/events/ticket-templates";
import {
  calculateVoucherDiscount,
  isBundleEligibleForVoucher,
  isMerchandiseEligibleForVoucher,
  isTicketEligibleForVoucher,
  validateVoucherForCart,
} from "@/lib/events/voucher-utils";
import { sanitizePublicEventForClient } from "@/lib/firestore/event-sanitizer";
import { normalizeEventDoc, normalizeRegistrationDoc } from "@/lib/firestore/normalization";
import type {
  BundleIssuedVoucher,
  EventBundlePackage,
  EventMerchandiseItem,
  EventSession,
  EventTicketTier,
  EventVoucher,
  FirestoreEvent,
  FirestoreMember,
  FirestoreRegistration,
  MerchandiseDeliveryRequest,
  ReferralEnabledCondition,
  ReferralOwnerInfo,
  ReferralProgramSettings,
  ReferralRedemption,
  RefundRequest,
  RefundType,
  RegistrationStatus,
  RegistrationStatusLog,
  SelectedMerchandiseOrder,
} from "@/lib/firestore/types";
import { isServiceAccountConfigured } from "@/lib/google-service-account";
import { verifyFirebaseIdToken } from "@/server/auth-actions";
import {
  isAuthorizedExecutiveOrganizerSession,
  isAuthorizedOrganizerSession,
  isAuthorizedTeamSession,
} from "@/server/auth-guard";
import { checkDokuPaymentStatusInternal, generatePaymentLinkInternal } from "@/server/doku-internal";
import {
  commitFirestoreDocIfMatch,
  deleteFirestoreDoc,
  getFirestoreDoc,
  getFirestoreDocWithMeta,
  getFirestoreEventByIdServer,
  getFirestoreServiceToken,
  getVouchersByRegistrationIdServer,
  incrementFirestoreField,
  patchFirestoreDoc,
  queryFirestoreDocs,
} from "@/server/firestore-admin";
import { revalidateDashboardPath } from "@/server/server-actions";

export interface ServerTimeResult {
  serverTimeIso: string;
  serverTimeMillis: number;
}

export interface RegistrationEligibilityResult {
  valid: boolean;
  serverTimeIso: string;
  serverTimeMillis: number;
  error?: string;
}

export interface PublicReferralConfig {
  is_active: boolean;
  default_discount_type: "percentage" | "fixed";
  default_discount_percentage: number;
  default_discount_amount: number;
  points_per_referral: number;
  enabled_condition: ReferralEnabledCondition;
  merch_prize_description: string;
  excluded_event_ids: string[];
}

export interface ValidateReferralCodeServerInput {
  code: string;
  eventId?: string;
  ticketPrice?: number;
  idToken?: string;
}

export interface ValidateReferralCodeServerResult {
  valid: boolean;
  discountType?: "percentage" | "fixed";
  discountPercentage?: number;
  discountAmount?: number;
  referrerId?: string;
  referrerName?: string;
  error?: string;
}

export interface GetReferralOwnerServerInput {
  referralCode?: string;
  referrerMemberId?: string;
  idToken?: string;
}

export interface SubmitMemberRegistrationInput {
  registration: Omit<FirestoreRegistration, "id">;
  idToken: string;
  lateInviteToken?: string | null;
}

export interface SubmitMemberRegistrationResult {
  success: boolean;
  registrationId?: string;
  status?: RegistrationStatus;
  bundleVouchers?: BundleIssuedVoucher[];
  error?: string;
}

export interface CancelMemberRegistrationInput {
  registrationId: string;
  eventId: string;
  idToken: string;
  reason?: string;
}

export interface RecalculateEventCapacityResult {
  success: boolean;
  sessions?: EventSession[];
  tickets?: EventTicketTier[];
  bundles?: EventBundlePackage[];
  merchandise?: EventMerchandiseItem[];
  error?: string;
}

type ReferralExcludedRole = "googler" | "organizer" | "team_member";

const DEFAULT_REFERRAL_SETTINGS: ReferralProgramSettings = {
  default_discount_type: "percentage",
  default_discount_percentage: 10,
  default_discount_amount: 25000,
  points_per_referral: 10,
  is_active: true,
  enabled_condition: "paid_events_only",
  merch_prize_description: "Exclusive GDG Jakarta merchandise bundle",
  excluded_member_ids: [],
  excluded_event_ids: [],
  auto_exclude_roles: [],
  auto_exclude_organizers: false,
  blocked_redemption_roles: [],
  updated_at: new Date().toISOString(),
};

function sanitizeForFirestore<T>(data: T): T {
  if (data === null || data === undefined) return data;
  if (Array.isArray(data)) {
    return data.filter((item) => item !== undefined).map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  if (typeof data === "object" && !(data instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = sanitizeForFirestore(v);
      }
    }
    return out as T;
  }
  return data;
}

async function resolveOptionalCookieToken(explicitToken?: string): Promise<string | undefined> {
  if (explicitToken?.trim()) return explicitToken.trim();
  try {
    const { cookies } = await import("next/headers");
    const cookieStore = await cookies();
    return cookieStore.get("auth_token")?.value?.trim() || undefined;
  } catch {
    return undefined;
  }
}

function getMemberRoleCategory(member?: Partial<FirestoreMember> | null): ReferralExcludedRole | null {
  if (!member) return null;
  const role = (member.role ?? "").toLowerCase().trim();
  const chapterRole = (member.chapter_role ?? "").toLowerCase().trim();
  const str = `${role} ${chapterRole}`.trim();

  if (str.includes("googler") || str.includes("google")) return "googler";
  if (str.includes("organizer") || str.includes("lead")) return "organizer";
  if (
    member.team === "Core Team" ||
    str.includes("core") ||
    str.includes("team") ||
    str.includes("staff") ||
    str.includes("check-in") ||
    str.includes("checkin") ||
    str.includes("volunteer")
  ) {
    return "team_member";
  }
  return null;
}

function normalizeReferralSettings(data: Record<string, unknown> | null): ReferralProgramSettings {
  if (!data) return { ...DEFAULT_REFERRAL_SETTINGS, updated_at: new Date().toISOString() };
  const rawRoles = data.auto_exclude_roles;
  let autoExcludeRoles: string[] = [];
  if (Array.isArray(rawRoles)) {
    autoExcludeRoles = rawRoles.map((r: unknown) => String(r).toLowerCase().trim());
  } else if (data.auto_exclude_organizers) {
    autoExcludeRoles = ["googler", "organizer", "team_member"];
  }

  const rawBlocked = data.blocked_redemption_roles;
  const blockedRedemptionRoles = Array.isArray(rawBlocked)
    ? rawBlocked.map((r: unknown) => String(r).toLowerCase().trim())
    : [];

  const cond = data.enabled_condition;
  const enabledCondition: ReferralEnabledCondition =
    cond === "all" || cond === "paid_events_only" || cond === "paid_tickets_only" ? cond : "paid_events_only";

  return {
    default_discount_type: data.default_discount_type === "fixed" ? "fixed" : "percentage",
    default_discount_percentage:
      typeof data.default_discount_percentage === "number" ? data.default_discount_percentage : 10,
    default_discount_amount: typeof data.default_discount_amount === "number" ? data.default_discount_amount : 25000,
    points_per_referral: typeof data.points_per_referral === "number" ? data.points_per_referral : 10,
    is_active: data.is_active !== false,
    enabled_condition: enabledCondition,
    merch_prize_description:
      typeof data.merch_prize_description === "string"
        ? data.merch_prize_description
        : "Exclusive GDG Jakarta merchandise bundle",
    excluded_member_ids: Array.isArray(data.excluded_member_ids) ? (data.excluded_member_ids as string[]) : [],
    excluded_event_ids: Array.isArray(data.excluded_event_ids) ? (data.excluded_event_ids as string[]) : [],
    auto_exclude_roles: autoExcludeRoles,
    auto_exclude_organizers: Boolean(data.auto_exclude_organizers) || autoExcludeRoles.includes("organizer"),
    blocked_redemption_roles: blockedRedemptionRoles,
    updated_at: typeof data.updated_at === "string" ? data.updated_at : new Date().toISOString(),
    updated_by_name: typeof data.updated_by_name === "string" ? data.updated_by_name : undefined,
  };
}

function isReferralEligibleForEvent(
  settings: ReferralProgramSettings,
  event: FirestoreEvent | null | undefined,
  selectedTicketPrice?: number,
): { eligible: boolean; reason?: string } {
  if (!settings.is_active) {
    return { eligible: false, reason: "Referral program is currently not active." };
  }
  if (event?.referral_enabled === false) {
    return { eligible: false, reason: "Referral discounts are not enabled for this event." };
  }
  if (event?.id && settings.excluded_event_ids?.includes(String(event.id))) {
    return { eligible: false, reason: "Referral code redemption is not eligible for this event." };
  }

  const condition = settings.enabled_condition ?? "paid_events_only";
  if (condition === "all") return { eligible: true };

  const rawEvent = event as { tickets?: EventTicketTier[]; ticket_types?: EventTicketTier[] } | null | undefined;
  const eventTickets = ensureEventTickets(rawEvent?.tickets ?? rawEvent?.ticket_types);
  const hasPaidPass =
    eventTickets.some(
      (t) => t.type === "paid" || t.type === "commitment_fee" || (typeof t.price === "number" && t.price > 0),
    ) ||
    (Array.isArray(event?.bundles) && event.bundles.some((b) => typeof b.price === "number" && b.price > 0));

  if (condition === "paid_events_only") {
    return hasPaidPass
      ? { eligible: true }
      : { eligible: false, reason: "Referral codes are only eligible for events with paid passes." };
  }

  if (condition === "paid_tickets_only") {
    if (typeof selectedTicketPrice === "number") {
      return selectedTicketPrice > 0
        ? { eligible: true }
        : { eligible: false, reason: "Referral codes are only eligible when purchasing a paid ticket pass." };
    }
    return hasPaidPass
      ? { eligible: true }
      : { eligible: false, reason: "Referral codes are only eligible for events with paid passes." };
  }

  return { eligible: true };
}

function resolveReferralDiscountForEvent(
  settings: ReferralProgramSettings,
  event: FirestoreEvent | null,
): { discountType: "percentage" | "fixed"; discountPercentage: number; discountAmount: number } {
  let discountType: "percentage" | "fixed" = settings.default_discount_type ?? "percentage";
  let discountPercentage = settings.default_discount_percentage;
  let discountAmount = settings.default_discount_amount ?? 25000;

  if (event) {
    if (event.referral_discount_type === "fixed") {
      discountType = "fixed";
      if (typeof event.referral_discount_amount === "number" && event.referral_discount_amount >= 0) {
        discountAmount = event.referral_discount_amount;
      }
    } else if (event.referral_discount_type === "percentage") {
      discountType = "percentage";
      if (typeof event.referral_discount_percentage === "number" && event.referral_discount_percentage >= 0) {
        discountPercentage = event.referral_discount_percentage;
      }
    } else if (typeof event.referral_discount_percentage === "number" && event.referral_discount_percentage >= 0) {
      discountType = "percentage";
      discountPercentage = event.referral_discount_percentage;
    }
  }

  return { discountType, discountPercentage, discountAmount };
}

function evaluateEventEligibility(
  event: FirestoreEvent,
  params: {
    ticketId?: string | null;
    bundleId?: string | null;
    selectedMerchandise?: Array<{ id: string; quantity?: number }> | null;
  },
  now: number,
  options?: { hasValidLateInvite?: boolean; isUsingBundleVoucher?: boolean },
): { valid: boolean; error?: string } {
  const hasValidLateInvite = Boolean(options?.hasValidLateInvite);
  const isUsingBundleVoucher = Boolean(options?.isUsingBundleVoucher);

  // 1. Overall event status & registration status
  if (!hasValidLateInvite && event.registration_status === "Closed") {
    return { valid: false, error: "Registration for this event is closed." };
  }
  if (event.registration_status === "Draft") {
    return { valid: false, error: "This event registration is in draft mode and not open yet." };
  }

  const eventStatus = (event.status || "").toLowerCase();
  if (eventStatus === "draft") {
    return { valid: false, error: "This event is in draft mode and not open for registration." };
  }
  if (eventStatus === "canceled" || eventStatus === "cancelled") {
    return { valid: false, error: "This event has been canceled." };
  }
  if (eventStatus === "completed" || eventStatus === "past") {
    return { valid: false, error: "This event has already ended." };
  }

  // 2. Event-level registration window
  if (event.registration_start_date && event.registration_start_date.trim() !== "") {
    const regStart = new Date(event.registration_start_date).getTime();
    if (!Number.isNaN(regStart) && now < regStart) {
      const formatted = new Date(regStart).toLocaleString("id-ID", {
        timeZone: "Asia/Jakarta",
        dateStyle: "medium",
        timeStyle: "short",
      });
      return { valid: false, error: `Registration has not opened yet. It will open on ${formatted} WIB.` };
    }
  }

  if (!hasValidLateInvite && event.registration_end_date && event.registration_end_date.trim() !== "") {
    const regEnd = new Date(event.registration_end_date).getTime();
    if (!Number.isNaN(regEnd) && now > regEnd) {
      const formatted = new Date(regEnd).toLocaleString("id-ID", {
        timeZone: "Asia/Jakarta",
        dateStyle: "medium",
        timeStyle: "short",
      });
      return { valid: false, error: `Registration for this event closed on ${formatted} WIB.` };
    }
  }

  // 3. Ticket sales status check
  if (params.ticketId && Array.isArray(event.tickets) && event.tickets.length > 0) {
    const ticket = event.tickets.find((t) => t.id === params.ticketId);
    if (!ticket) {
      return { valid: false, error: "The selected ticket tier was not found." };
    }
    if (!isUsingBundleVoucher) {
      const salesStatus = getTicketSalesStatus(ticket, now);
      if (!salesStatus.isOpen) {
        return {
          valid: false,
          error: salesStatus.message ?? `Sales for ticket "${ticket.name}" are currently not open.`,
        };
      }
    } else if (ticket.status === "hidden" || ticket.status === "sold_out") {
      return {
        valid: false,
        error: `The ticket tier "${ticket.name}" is currently unavailable.`,
      };
    }
  }

  // 4. Bundle sales status check
  if (params.bundleId && Array.isArray(event.bundles) && event.bundles.length > 0) {
    const bundle = event.bundles.find((b) => b.id === params.bundleId);
    if (!bundle) {
      return { valid: false, error: "The selected bundle package was not found." };
    }
    const bundleStatus = getBundleSalesStatus(bundle, now);
    if (!bundleStatus.isAvailable) {
      return {
        valid: false,
        error: `Sales for package "${bundle.name}" are currently not open (${bundleStatus.badgeLabel}).`,
      };
    }
  }

  // 5. Merchandise sales status check
  if (
    Array.isArray(params.selectedMerchandise) &&
    params.selectedMerchandise.length > 0 &&
    Array.isArray(event.merchandise) &&
    event.merchandise.length > 0
  ) {
    for (const order of params.selectedMerchandise) {
      const merch = event.merchandise.find((m) => m.id === order.id);
      if (!merch) {
        return { valid: false, error: `Merchandise item (${order.id}) was not found.` };
      }
      const merchStatus = getMerchandiseSalesStatus(merch, now);
      if (!merchStatus.isOpen) {
        return {
          valid: false,
          error: merchStatus.message ?? `Sales for merchandise "${merch.name}" are currently not open.`,
        };
      }
    }
  }

  return { valid: true };
}

function evaluateRegistrationCapacityAndStockServer(
  eventData: FirestoreEvent,
  registration: {
    session_id?: string | null;
    ticket_id?: string | null;
    bundle_id?: string | null;
    voucher_code?: string;
    selected_merchandise?: SelectedMerchandiseOrder[];
  },
  authoritativeTimeMillis: number,
  options: { allowAutoWaitlist: boolean; hasVerifiedBundleVoucher?: boolean },
): { isWaitlisted: boolean } {
  let isWaitlisted = false;
  const allowWaitlist = options.allowAutoWaitlist && eventData.allow_waitlist !== false;

  // 1. Venue capacity check
  let venueCapacity: number | null = null;
  if (typeof eventData.max_attendees === "number" && eventData.max_attendees > 0) {
    venueCapacity = eventData.max_attendees;
  } else if (Array.isArray(eventData.sessions) && eventData.sessions.length > 0) {
    const preEventSessions = eventData.sessions.filter((s) => s.include_in_registration !== false);
    if (preEventSessions.length > 0) {
      venueCapacity = preEventSessions.reduce((acc, s) => acc + (Number(s.capacity) || 0), 0);
    }
  }

  if (venueCapacity !== null && venueCapacity > 0) {
    const isCurated = Boolean(eventData.requires_approval || eventData.curation_mode);
    const currentOccupied = isCurated
      ? Number(eventData.total_approved || 0)
      : Number(eventData.total_registrations || 0);
    if (currentOccupied >= venueCapacity) {
      if (allowWaitlist) {
        isWaitlisted = true;
      } else {
        throw new Error(
          isCurated
            ? `Registration is already full. The venue capacity (${venueCapacity} approved attendees) has been reached.`
            : `Registration is already full. The maximum capacity of ${venueCapacity} attendees has been reached.`,
        );
      }
    }
  }

  // 2. Session capacity check
  if (!isWaitlisted && registration.session_id) {
    const matchingSession = eventData.sessions?.find((s) => s.id === registration.session_id);
    if (matchingSession && matchingSession.capacity > 0) {
      if ((matchingSession.total_registered || 0) >= matchingSession.capacity) {
        if (allowWaitlist) {
          isWaitlisted = true;
        } else {
          throw new Error(
            `The session "${matchingSession.title}" has reached its maximum capacity (${matchingSession.capacity} attendees). Please select an alternate session.`,
          );
        }
      }
    }
  }

  const isUsingBundleVoucher = Boolean(options.hasVerifiedBundleVoucher);

  // 3. Ticket sales window & capacity
  if (!isWaitlisted && registration.ticket_id && eventData.tickets) {
    const matchingTicket = eventData.tickets.find((t) => t.id === registration.ticket_id);
    if (matchingTicket) {
      if (matchingTicket.status === "hidden") {
        throw new Error(`The ticket tier "${matchingTicket.name}" is not open for registration.`);
      }
      if (matchingTicket.status === "sold_out") {
        throw new Error(`The ticket tier "${matchingTicket.name}" is sold out.`);
      }
      if (!isUsingBundleVoucher && matchingTicket.sales_start_date?.trim()) {
        const startTime = new Date(matchingTicket.sales_start_date).getTime();
        if (!Number.isNaN(startTime) && authoritativeTimeMillis < startTime) {
          throw new Error(`Sales for ticket "${matchingTicket.name}" have not started yet.`);
        }
      }
      if (!isUsingBundleVoucher && matchingTicket.sales_end_date?.trim()) {
        const endTime = new Date(matchingTicket.sales_end_date).getTime();
        if (!Number.isNaN(endTime) && authoritativeTimeMillis > endTime) {
          throw new Error(`Sales for ticket "${matchingTicket.name}" have ended.`);
        }
      }
      if (typeof matchingTicket.capacity === "number" && matchingTicket.capacity > 0) {
        if ((matchingTicket.total_registered || 0) >= matchingTicket.capacity) {
          if (allowWaitlist) {
            isWaitlisted = true;
          } else {
            throw new Error(
              `The ticket tier "${matchingTicket.name}" is sold out (${matchingTicket.capacity} tickets).`,
            );
          }
        }
      }
    }
  }

  // 4. Bundle sales window & capacity
  if (!isWaitlisted && registration.bundle_id && eventData.bundles) {
    const matchingBundle = eventData.bundles.find((b) => b.id === registration.bundle_id);
    if (matchingBundle) {
      if (matchingBundle.status === "hidden") {
        throw new Error(`The bundling package "${matchingBundle.name}" is not open for registration.`);
      }
      if (matchingBundle.status === "sold_out") {
        throw new Error(`The bundling package "${matchingBundle.name}" is sold out.`);
      }
      if (matchingBundle.sales_start_date?.trim()) {
        const startTime = new Date(matchingBundle.sales_start_date).getTime();
        if (!Number.isNaN(startTime) && authoritativeTimeMillis < startTime) {
          throw new Error(`Sales for package "${matchingBundle.name}" have not started yet.`);
        }
      }
      if (matchingBundle.sales_end_date?.trim()) {
        const endTime = new Date(matchingBundle.sales_end_date).getTime();
        if (!Number.isNaN(endTime) && authoritativeTimeMillis > endTime) {
          throw new Error(`Sales for package "${matchingBundle.name}" have ended.`);
        }
      }
      if (typeof matchingBundle.capacity === "number" && matchingBundle.capacity > 0) {
        if ((matchingBundle.total_registered || 0) >= matchingBundle.capacity) {
          if (allowWaitlist) {
            isWaitlisted = true;
          } else {
            throw new Error(`The package "${matchingBundle.name}" is sold out (${matchingBundle.capacity} packages).`);
          }
        }
      }
    }
  }

  // 5. Merchandise sales window & stock
  if (registration.selected_merchandise?.length && eventData.merchandise) {
    const itemQtyById = new Map<string, number>();
    const optionQtyByKey = new Map<string, number>();

    for (const order of registration.selected_merchandise) {
      const lookupId = order.id || order.merchandise_id;
      const matchingMerch = eventData.merchandise.find((m) => m.id === lookupId);
      if (!matchingMerch) continue;
      if (matchingMerch.status === "out_of_stock") {
        throw new Error(`The merchandise item "${matchingMerch.name}" is out of stock.`);
      }
      if (matchingMerch.status === "draft" || matchingMerch.status === "hidden") {
        throw new Error(`The merchandise item "${matchingMerch.name}" is currently not available.`);
      }
      if (matchingMerch.sales_start_date?.trim()) {
        const startTime = new Date(matchingMerch.sales_start_date).getTime();
        if (!Number.isNaN(startTime) && authoritativeTimeMillis < startTime) {
          throw new Error(`Sales for merchandise "${matchingMerch.name}" have not started yet.`);
        }
      }
      if (matchingMerch.sales_end_date?.trim()) {
        const endTime = new Date(matchingMerch.sales_end_date).getTime();
        if (!Number.isNaN(endTime) && authoritativeTimeMillis > endTime) {
          throw new Error(`Sales for merchandise "${matchingMerch.name}" have ended.`);
        }
      }

      const orderQty = Math.max(1, Math.floor(Number(order.quantity) || 1));
      const cumulativeItemQty = (itemQtyById.get(matchingMerch.id) ?? 0) + orderQty;
      itemQtyById.set(matchingMerch.id, cumulativeItemQty);

      if (matchingMerch.stock !== null && matchingMerch.stock !== undefined) {
        const currentSold = matchingMerch.total_sold ?? 0;
        if (currentSold + cumulativeItemQty > matchingMerch.stock) {
          const remaining = Math.max(0, matchingMerch.stock - currentSold);
          throw new Error(
            remaining > 0
              ? `Only ${remaining} item(s) left in stock for "${matchingMerch.name}".`
              : `The merchandise item "${matchingMerch.name}" is sold out.`,
          );
        }
      }

      if (order.selected_variations && matchingMerch.variations) {
        for (const [varName, chosenOpt] of Object.entries(order.selected_variations)) {
          const matchingVar = matchingMerch.variations.find((v) => v.name.toLowerCase() === varName.toLowerCase());
          const detail = matchingVar?.option_details?.[chosenOpt];
          const optKey = `${matchingMerch.id}::${varName.toLowerCase().trim()}::${String(chosenOpt).trim()}`;
          const cumulativeOptQty = (optionQtyByKey.get(optKey) ?? 0) + orderQty;
          optionQtyByKey.set(optKey, cumulativeOptQty);

          if (detail?.stock !== null && detail?.stock !== undefined) {
            const optSold = detail.total_sold ?? 0;
            if (optSold + cumulativeOptQty > detail.stock) {
              const remaining = Math.max(0, detail.stock - optSold);
              throw new Error(
                remaining > 0
                  ? `Only ${remaining} unit(s) left in stock for ${varName} "${chosenOpt}" (${matchingMerch.name}).`
                  : `The option ${varName} "${chosenOpt}" for "${matchingMerch.name}" is sold out.`,
              );
            }
          }
        }
      }
    }
  }

  return { isWaitlisted };
}

function isRegistrationSeatOccupied(reg: FirestoreRegistration, isCurated: boolean): boolean {
  const status = (reg.status ?? "").toLowerCase().trim();
  if (
    status === "rejected" ||
    status === "waitlisted" ||
    status === "expired" ||
    status === "failed" ||
    status === "canceled" ||
    status === "cancelled"
  ) {
    return false;
  }
  if (isCurated) {
    return (
      status === "approved" ||
      status === "attended" ||
      status === "paid_and_registered" ||
      status === "registered" ||
      status === "waiting_for_payment"
    );
  }
  return true;
}

async function recalculateEventCapacityInternal(
  eventIdStr: string,
  serviceToken: string,
): Promise<{
  sessions?: EventSession[];
  tickets?: EventTicketTier[];
  bundles?: EventBundlePackage[];
  merchandise?: EventMerchandiseItem[];
} | null> {
  const rawEvent = await getFirestoreDoc("events", eventIdStr, serviceToken);
  if (!rawEvent) return null;
  const eventData = normalizeEventDoc(rawEvent, eventIdStr);

  const rawRegs = await queryFirestoreDocs<Record<string, unknown>>(
    "event_registrations",
    [
      {
        fieldFilter: {
          field: { fieldPath: "event_id" },
          op: "EQUAL",
          value: { stringValue: eventIdStr },
        },
      },
    ],
    5000,
    serviceToken,
  );
  const registrations = rawRegs.map((doc) => normalizeRegistrationDoc(doc, String(doc.id ?? "")));
  const isCurated = Boolean(eventData.curation_mode ?? eventData.requires_approval);

  const totalRegistrations = registrations.length;
  const totalApproved = registrations.filter(
    (r) =>
      r.status === "approved" ||
      r.status === "attended" ||
      r.status === "paid_and_registered" ||
      r.status === "registered",
  ).length;
  const totalWaitlisted = registrations.filter((r) => r.status === "waitlisted").length;
  const totalCheckedIn = registrations.filter((r) => Boolean(r.is_checked_in) || r.status === "attended").length;
  const occupiedRegs = registrations.filter((r) => isRegistrationSeatOccupied(r, isCurated));

  const updatePayload: Record<string, unknown> = {
    total_registrations: totalRegistrations,
    total_approved: totalApproved,
    total_waitlisted: totalWaitlisted,
    total_checked_in: totalCheckedIn,
    updated_at: new Date().toISOString(),
  };

  let updatedSessions: EventSession[] | undefined;
  if (Array.isArray(eventData.sessions) && eventData.sessions.length > 0) {
    updatedSessions = eventData.sessions.map((sess) => {
      const count = occupiedRegs.filter((reg) =>
        isRegistrationInSession(reg, { sessionId: sess.id, sessionTitle: sess.title }),
      ).length;
      const checkedInCount = registrations.filter((reg) => {
        const sessionCheckIn = reg.session_check_ins?.[sess.id];
        if (sessionCheckIn?.is_checked_in) return true;
        if (sess.separate_check_in === false) {
          return (
            Boolean(reg.is_checked_in) && isRegistrationInSession(reg, { sessionId: sess.id, sessionTitle: sess.title })
          );
        }
        return false;
      }).length;
      return { ...sess, total_registered: count, total_checked_in: checkedInCount };
    });
    updatePayload.sessions = updatedSessions;
  }

  let updatedTickets: EventTicketTier[] | undefined;
  if (Array.isArray(eventData.tickets) && eventData.tickets.length > 0) {
    updatedTickets = eventData.tickets.map((t) => {
      const count = occupiedRegs.filter((reg) => {
        if (reg.ticket_id && reg.ticket_id === t.id) return true;
        const regTicket =
          reg.ticket_name ??
          reg.ticket_tier ??
          (reg.answers?.Ticket as string | undefined) ??
          (reg.answers?.ticket as string | undefined) ??
          "";
        if (!regTicket) return false;
        const regClean = regTicket.toLowerCase().split(",")[0].trim();
        const targetClean = t.name.toLowerCase().trim();
        return regClean === targetClean || regClean.includes(targetClean) || targetClean.includes(regClean);
      }).length;
      return { ...t, total_registered: count };
    });
    updatePayload.tickets = updatedTickets;
  }

  let updatedBundles: EventBundlePackage[] | undefined;
  if (Array.isArray(eventData.bundles) && eventData.bundles.length > 0) {
    updatedBundles = eventData.bundles.map((b) => {
      const count = occupiedRegs.filter((reg) => {
        if (reg.bundle_id && reg.bundle_id === b.id) return true;
        const regBundle = reg.bundle_name ?? (reg.answers?.Bundle as string | undefined) ?? "";
        if (!regBundle) return false;
        return regBundle.toLowerCase().trim() === b.name.toLowerCase().trim();
      }).length;
      return { ...b, total_registered: count };
    });
    updatePayload.bundles = updatedBundles;
  }

  let updatedMerchandise: EventMerchandiseItem[] | undefined;
  if (Array.isArray(eventData.merchandise) && eventData.merchandise.length > 0) {
    updatedMerchandise = eventData.merchandise.map((item) => {
      let itemSold = 0;
      const optionSoldMap: Record<string, Record<string, number>> = {};

      for (const reg of occupiedRegs) {
        const orders = reg.selected_merchandise || [];
        for (const order of orders) {
          if (
            order.id === item.id ||
            (order.name && order.name.toLowerCase().trim() === item.name.toLowerCase().trim())
          ) {
            const qty = Math.max(1, Number(order.quantity) || 1);
            itemSold += qty;
            if (order.selected_variations) {
              for (const [vName, optVal] of Object.entries(order.selected_variations)) {
                if (!optionSoldMap[vName]) optionSoldMap[vName] = {};
                optionSoldMap[vName][optVal] = (optionSoldMap[vName][optVal] || 0) + qty;
              }
            }
          }
        }
      }

      const updatedVariations = (item.variations || []).map((v) => {
        const vMap = optionSoldMap[v.name] || {};
        const details = { ...(v.option_details || {}) };
        for (const opt of v.options) {
          const currentDetail = details[opt] || {};
          details[opt] = { ...currentDetail, total_sold: vMap[opt] || 0 };
        }
        return { ...v, option_details: details };
      });

      return { ...item, total_sold: itemSold, variations: updatedVariations };
    });
    updatePayload.merchandise = updatedMerchandise;
  }

  await patchFirestoreDoc("events", eventIdStr, sanitizeForFirestore(updatePayload), true, serviceToken);
  return {
    sessions: updatedSessions,
    tickets: updatedTickets,
    bundles: updatedBundles,
    merchandise: updatedMerchandise,
  };
}

const FORBIDDEN_ANSWER_PAYMENT_KEYS = [
  "payment_status",
  "payment_invoice_number",
  "payment_request_id",
  "payment_channel",
  "invoice_number",
  "paid_at",
  "payment_amount",
] as const;

const isSafeDocId = (id: string): boolean =>
  Boolean(id) && id.length <= 128 && id !== "." && !id.includes("/") && !id.includes("..");

const VALID_ACCESSIBILITY_STATUS_SET = new Set<string>(ACCESSIBILITY_STATUSES);
const VALID_ACCESSIBILITY_NEED_SET = new Set<string>(ACCESSIBILITY_NEED_OPTIONS.map((opt) => opt.value));

function sanitizeMemberAnswers(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const proto = Object.getPrototypeOf(raw);
  if (proto !== Object.prototype && proto !== null) return {};
  const out: Record<string, unknown> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 100) break;
    if (
      k === "__proto__" ||
      k === "constructor" ||
      k === "prototype" ||
      (FORBIDDEN_ANSWER_PAYMENT_KEYS as readonly string[]).includes(k)
    ) {
      continue;
    }
    const cleanKey = k.slice(0, 128);
    if (typeof v === "string") {
      out[cleanKey] = v.slice(0, 5000);
    } else if (Array.isArray(v)) {
      out[cleanKey] = v
        .slice(0, 50)
        .filter(
          (item): item is string | number | boolean =>
            typeof item === "string" ||
            (typeof item === "number" && Number.isFinite(item)) ||
            typeof item === "boolean",
        )
        .map((item) => (typeof item === "string" ? item.slice(0, 5000) : item));
    } else if (typeof v === "number" || typeof v === "boolean" || v === null) {
      out[cleanKey] = v;
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      const nestedProto = Object.getPrototypeOf(v);
      if (nestedProto !== Object.prototype && nestedProto !== null) continue;
      const nested: Record<string, string | number | boolean | null> = {};
      let nestedCount = 0;
      for (const [nk, nv] of Object.entries(v as Record<string, unknown>)) {
        if (nestedCount >= 50) break;
        if (nk === "__proto__" || nk === "constructor" || nk === "prototype") continue;
        if (typeof nv === "string") nested[nk.slice(0, 128)] = nv.slice(0, 5000);
        else if (typeof nv === "number" || typeof nv === "boolean" || nv === null) nested[nk.slice(0, 128)] = nv;
        nestedCount++;
      }
      out[cleanKey] = nested;
    } else {
      continue;
    }
    count++;
  }
  return out;
}

function sanitizeMemberAccessibility(raw: {
  accessibility_status?: unknown;
  accessibility_needs?: unknown;
  accessibility_notes?: unknown;
}): {
  accessibility_status?: AccessibilityStatus;
  accessibility_needs?: AccessibilityNeedOption[];
  accessibility_notes?: string;
} {
  if (typeof raw.accessibility_status !== "string" || !VALID_ACCESSIBILITY_STATUS_SET.has(raw.accessibility_status)) {
    return {};
  }
  const status = raw.accessibility_status as AccessibilityStatus;
  if (status !== "yes") {
    return {
      accessibility_status: status,
      accessibility_needs: [],
      accessibility_notes: "",
    };
  }
  const needs = Array.isArray(raw.accessibility_needs)
    ? Array.from(
        new Set(
          raw.accessibility_needs.filter(
            (n): n is AccessibilityNeedOption => typeof n === "string" && VALID_ACCESSIBILITY_NEED_SET.has(n),
          ),
        ),
      )
    : [];
  const notes =
    typeof raw.accessibility_notes === "string"
      ? raw.accessibility_notes.trim().slice(0, ACCESSIBILITY_NOTES_MAX_LENGTH)
      : "";
  return {
    accessibility_status: status,
    accessibility_needs: needs,
    accessibility_notes: notes,
  };
}

function isSafeHttpUrl(val: unknown, maxLen = 3000): string | undefined {
  if (typeof val !== "string") return undefined;
  const trimmed = val.trim();
  if (trimmed.length === 0 || trimmed.length > maxLen) return undefined;
  return /^https?:\/\/\S+$/i.test(trimmed) ? trimmed : undefined;
}

function buildMerchVariationKey(selectedVariations?: Record<string, string>): string {
  if (!selectedVariations || typeof selectedVariations !== "object") return "";
  return Object.entries(selectedVariations)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k.toLowerCase().trim()}=${String(v).trim()}`)
    .join("|");
}

function buildAuthoritativeMerchandiseSelection(
  eventData: FirestoreEvent,
  orders: SelectedMerchandiseOrder[] | undefined,
): { items: SelectedMerchandiseOrder[]; total: number } {
  if (!Array.isArray(orders) || orders.length === 0) {
    return { items: [], total: 0 };
  }
  const aggregatedByKey = new Map<string, SelectedMerchandiseOrder>();
  let total = 0;
  let totalQty = 0;

  for (const order of orders) {
    const rawQty = order.quantity === undefined || order.quantity === null ? 1 : Number(order.quantity);
    if (!Number.isFinite(rawQty) || rawQty < 0) {
      throw new Error("Invalid merchandise quantity.");
    }
    const qty = Math.floor(rawQty);
    if (qty <= 0) {
      throw new Error("Merchandise quantity must be at least 1.");
    }
    totalQty += qty;

    const lookupId = order.id || order.merchandise_id;
    const merch = eventData.merchandise?.find((m) => m.id === lookupId);
    if (!merch) {
      throw new Error(`Merchandise item (${lookupId}) was not found.`);
    }

    let unitPrice = merch.is_free ? 0 : Math.max(0, Number(merch.price) || 0);
    let normalizedVariations: Record<string, string> | undefined;
    if (
      order.selected_variations &&
      typeof order.selected_variations === "object" &&
      !Array.isArray(order.selected_variations)
    ) {
      const cleaned: Record<string, string> = {};
      for (const [varName, rawChosenOpt] of Object.entries(order.selected_variations)) {
        if (varName === "__proto__" || varName === "constructor" || varName === "prototype") continue;
        if (typeof rawChosenOpt !== "string") continue;
        const matchingVar = Array.isArray(merch.variations)
          ? merch.variations.find((v) => v.name.toLowerCase().trim() === varName.toLowerCase().trim())
          : undefined;
        if (!matchingVar) continue;
        const matchedOpt =
          Array.isArray(matchingVar.options) && matchingVar.options.length > 0
            ? matchingVar.options.find((opt) => opt.toLowerCase().trim() === rawChosenOpt.toLowerCase().trim())
            : rawChosenOpt.trim();
        if (!matchedOpt) {
          throw new Error(`Invalid option "${rawChosenOpt}" for ${matchingVar.name} (${merch.name}).`);
        }
        cleaned[matchingVar.name] = matchedOpt;
        if (!merch.is_free) {
          const detail = matchingVar.option_details?.[matchedOpt];
          if (typeof detail?.price === "number" && Number.isFinite(detail.price) && detail.price >= 0) {
            unitPrice = detail.price;
          }
        }
      }
      if (Object.keys(cleaned).length > 0) {
        normalizedVariations = cleaned;
      }
    }

    total += unitPrice * qty;
    const key = `${merch.id}::${buildMerchVariationKey(normalizedVariations)}`;
    const existing = aggregatedByKey.get(key);
    if (existing) {
      existing.quantity = (existing.quantity || 0) + qty;
    } else {
      aggregatedByKey.set(key, {
        id: merch.id,
        merchandise_id: merch.id,
        name: merch.name,
        quantity: qty,
        price: unitPrice,
        ...(normalizedVariations ? { selected_variations: normalizedVariations } : {}),
      });
    }
  }

  if (
    typeof eventData.max_merchandise_per_person === "number" &&
    eventData.max_merchandise_per_person > 0 &&
    totalQty > eventData.max_merchandise_per_person
  ) {
    throw new Error(
      `You can order at most ${eventData.max_merchandise_per_person} merchandise item(s) per registration.`,
    );
  }

  return { items: Array.from(aggregatedByKey.values()), total };
}

/**
 * Returns the authoritative server time synchronized via NTP.
 * Used to detect client device clock spoofing or drift.
 */
export async function getServerTimeAction(): Promise<ServerTimeResult> {
  const now = Date.now();
  return {
    serverTimeMillis: now,
    serverTimeIso: new Date(now).toISOString(),
  };
}

/**
 * Validates whether the event, selected ticket tier, bundle package, and merchandise
 * are currently open for registration according to the server's authoritative clock.
 * Returns authoritative server timestamps to stamp the registration document securely.
 */
export async function validateRegistrationEligibilityAction(params: {
  eventId: string;
  ticketId?: string | null;
  bundleId?: string | null;
  selectedMerchandise?: Array<{ id: string; quantity?: number }> | null;
}): Promise<RegistrationEligibilityResult> {
  const now = Date.now();
  const serverTimeIso = new Date(now).toISOString();

  const fallbackResult: RegistrationEligibilityResult = {
    valid: false,
    serverTimeIso,
    serverTimeMillis: now,
  };

  if (!params.eventId) {
    return { ...fallbackResult, error: "Event ID is required." };
  }

  const event = await getFirestoreEventByIdServer(params.eventId);
  if (!event) {
    return { ...fallbackResult, error: "Event was not found or is no longer available." };
  }

  const check = evaluateEventEligibility(event, params, now);
  if (!check.valid) {
    return { ...fallbackResult, error: check.error };
  }

  return {
    valid: true,
    serverTimeIso,
    serverTimeMillis: now,
  };
}

/**
 * Returns ONLY public referral program configuration fields from `system_settings/referral`.
 * Strips excluded_member_ids, blocked_redemption_roles, and auto_exclude_roles.
 */
export async function getPublicReferralConfigAction(): Promise<PublicReferralConfig> {
  const serviceToken = await getFirestoreServiceToken();
  const raw = await getFirestoreDoc("system_settings", "referral", serviceToken);
  const settings = normalizeReferralSettings(raw);

  return {
    is_active: settings.is_active,
    default_discount_type: settings.default_discount_type === "fixed" ? "fixed" : "percentage",
    default_discount_percentage: settings.default_discount_percentage,
    default_discount_amount: settings.default_discount_amount ?? 25000,
    points_per_referral: settings.points_per_referral,
    enabled_condition: settings.enabled_condition ?? "paid_events_only",
    merch_prize_description: settings.merch_prize_description ?? "Exclusive GDG Jakarta merchandise bundle",
    excluded_event_ids: settings.excluded_event_ids ?? [],
  };
}

/**
 * Validates a referral code server-side via service token with zero referrer PII exposed.
 */
export async function validateReferralCodeServerAction(
  params: ValidateReferralCodeServerInput,
): Promise<ValidateReferralCodeServerResult> {
  const cleanCode = (params.code || "").trim().toUpperCase();
  if (!cleanCode) {
    return { valid: false, error: "Please enter a referral code." };
  }

  const serviceToken = await getFirestoreServiceToken();
  const [rawSettings, rawEvent, matchedMembers] = await Promise.all([
    getFirestoreDoc("system_settings", "referral", serviceToken),
    params.eventId ? getFirestoreDoc("events", String(params.eventId), serviceToken) : Promise.resolve(null),
    queryFirestoreDocs<Record<string, unknown>>(
      "members",
      [
        {
          fieldFilter: {
            field: { fieldPath: "referral_code" },
            op: "EQUAL",
            value: { stringValue: cleanCode },
          },
        },
      ],
      1,
      serviceToken,
    ),
  ]);

  const settings = normalizeReferralSettings(rawSettings);
  if (!settings.is_active) {
    return { valid: false, error: "Referral program is currently not active." };
  }

  if (params.eventId && settings.excluded_event_ids?.includes(String(params.eventId))) {
    return { valid: false, error: "Referral code redemption is not eligible for this event." };
  }

  const referrerDoc = matchedMembers[0];
  if (!referrerDoc) {
    return { valid: false, error: `Referral code "${cleanCode}" does not exist. Please check and try again.` };
  }

  const referrerId = String(referrerDoc.id ?? "");
  const referrerData = referrerDoc as unknown as Partial<FirestoreMember>;
  const referrerEmailNorm = (referrerData.email || "").trim().toLowerCase();

  // Optional verified caller checks: self-referral & one-per-account rule
  if (params.idToken?.trim()) {
    const verified = await verifyFirebaseIdToken(params.idToken.trim());
    if (verified.valid && verified.uid && verified.email && verified.emailVerified) {
      const callerEmailNorm = verified.email.toLowerCase().trim();
      if (referrerId === verified.uid || (referrerEmailNorm && callerEmailNorm === referrerEmailNorm)) {
        return { valid: false, error: "You cannot use your own referral code." };
      }

      const currentMemberDoc = await getFirestoreDoc("members", verified.uid, serviceToken);
      if (currentMemberDoc?.has_used_referral === true) {
        return { valid: false, error: "Referral code can only be applied once per account." };
      }
    }
  }

  const blockedRoles = settings.blocked_redemption_roles ?? [];
  if (blockedRoles.length > 0) {
    const roleCategory = getMemberRoleCategory(referrerData);
    if (roleCategory && blockedRoles.includes(roleCategory)) {
      const roleLabel =
        roleCategory === "googler"
          ? "Google staff and advisors"
          : roleCategory === "organizer"
            ? "chapter organizers"
            : "core team members";
      return {
        valid: false,
        error: `Referral codes from ${roleLabel} cannot be redeemed for ticket discounts.`,
      };
    }
  }

  const eventData = rawEvent && params.eventId ? normalizeEventDoc(rawEvent, String(params.eventId)) : null;
  if (eventData) {
    const eligibility = isReferralEligibleForEvent(settings, eventData, params.ticketPrice);
    if (!eligibility.eligible) {
      return { valid: false, error: eligibility.reason ?? "Referral code is not eligible for this event." };
    }
  }

  const { discountType, discountPercentage, discountAmount } = resolveReferralDiscountForEvent(settings, eventData);

  return {
    valid: true,
    discountType,
    discountPercentage: discountType === "percentage" ? discountPercentage : undefined,
    discountAmount: discountType === "fixed" ? discountAmount : undefined,
    referrerId,
    referrerName: (referrerData.name || "Community Member").trim(),
  };
}

/**
 * Looks up a referral code owner server-side.
 * Organizers receive full `ReferralOwnerInfo`; verified members with a matching registration/referral
 * receive ONLY `{ id, name, referral_code }`.
 */
export async function getReferralOwnerServerAction(
  params: GetReferralOwnerServerInput,
): Promise<ReferralOwnerInfo | { id: string; name: string; referral_code?: string } | null> {
  const cleanCode = (params.referralCode || "").trim().toUpperCase();
  const targetMemberId = (params.referrerMemberId || "").trim();
  if (!cleanCode && !targetMemberId) return null;

  const isOrganizer = await isAuthorizedOrganizerSession();
  const serviceToken = await getFirestoreServiceToken();

  if (!isOrganizer) {
    const authToken = await resolveOptionalCookieToken(params.idToken);
    if (!authToken) return null;
    const verified = await verifyFirebaseIdToken(authToken);
    if (!verified.valid || !verified.uid || !verified.email || !verified.emailVerified) {
      return null;
    }

    // Confirm the caller owns a registration or referral tied to this referrer
    let hasMatch = false;
    if (targetMemberId && targetMemberId === verified.uid) {
      hasMatch = true;
    }
    if (!hasMatch) {
      const callerMember = await getFirestoreDoc("members", verified.uid, serviceToken);
      if (
        cleanCode &&
        (String(callerMember?.referral_code || "").toUpperCase() === cleanCode ||
          String(callerMember?.referred_by_code || "").toUpperCase() === cleanCode)
      ) {
        hasMatch = true;
      }
    }
    if (!hasMatch) {
      const regs = await queryFirestoreDocs<Record<string, unknown>>(
        "event_registrations",
        [{ fieldFilter: { field: { fieldPath: "member_id" }, op: "EQUAL", value: { stringValue: verified.uid } } }],
        50,
        serviceToken,
      );
      hasMatch = regs.some(
        (r) =>
          (cleanCode && String(r.referral_code || "").toUpperCase() === cleanCode) ||
          (targetMemberId && String(r.referrer_member_id || "") === targetMemberId),
      );
    }
    if (!hasMatch) {
      const redemptions = await queryFirestoreDocs<Record<string, unknown>>(
        "referral_redemptions",
        [{ fieldFilter: { field: { fieldPath: "referee_id" }, op: "EQUAL", value: { stringValue: verified.uid } } }],
        20,
        serviceToken,
      );
      hasMatch = redemptions.some(
        (r) =>
          (cleanCode && String(r.referrer_code || "").toUpperCase() === cleanCode) ||
          (targetMemberId && String(r.referrer_id || "") === targetMemberId),
      );
    }
    if (!hasMatch) return null;
  }

  let ownerDoc: Record<string, unknown> | null = null;
  let ownerId = "";

  if (targetMemberId) {
    ownerDoc = await getFirestoreDoc("members", targetMemberId, serviceToken);
    if (ownerDoc) ownerId = targetMemberId;
  }
  if (!ownerDoc && cleanCode) {
    const matched = await queryFirestoreDocs<Record<string, unknown>>(
      "members",
      [{ fieldFilter: { field: { fieldPath: "referral_code" }, op: "EQUAL", value: { stringValue: cleanCode } } }],
      1,
      serviceToken,
    );
    if (matched[0]) {
      ownerDoc = matched[0];
      ownerId = String(matched[0].id ?? "");
    }
  }

  if (!ownerDoc || !ownerId) return null;

  const ownerName = typeof ownerDoc.name === "string" && ownerDoc.name.trim() ? ownerDoc.name : "Community Member";
  const ownerCode = typeof ownerDoc.referral_code === "string" ? ownerDoc.referral_code : cleanCode || undefined;

  if (!isOrganizer) {
    return {
      id: ownerId,
      name: ownerName,
      referral_code: ownerCode,
    };
  }

  return {
    id: ownerId,
    name: ownerName,
    email: typeof ownerDoc.email === "string" ? ownerDoc.email : "",
    role: typeof ownerDoc.role === "string" ? ownerDoc.role : undefined,
    avatar_url: (ownerDoc.avatar_url as string | null) ?? undefined,
    referral_code: ownerCode,
  };
}

/**
 * Authoritatively creates/re-registers a member event registration server-side.
 * Verifies ID token (`emailVerified === true`), registration window / late invite HMAC hash,
 * strips privileged client fields, computes authoritative status/discounts/totals, enforces
 * capacity & voucher quotas via optimistic concurrency (`commitFirestoreDocIfMatch`), saves
 * free-bundle friend vouchers, and processes referral rewards.
 */
export async function submitMemberRegistrationServerAction(
  params: SubmitMemberRegistrationInput,
): Promise<SubmitMemberRegistrationResult> {
  const { registration, idToken, lateInviteToken } = params;
  if (!idToken?.trim()) {
    return { success: false, error: "You must join the community by signing in with Google before registering." };
  }

  const verified = await verifyFirebaseIdToken(idToken.trim());
  if (!verified.valid || !verified.uid || !verified.email || !verified.emailVerified) {
    return { success: false, error: "Invalid, expired, or unverified authentication session. Please sign in again." };
  }

  const effectiveMemberId = verified.uid;
  const normalizedEmail = verified.email.toLowerCase().trim();
  const eventIdStr = String(registration?.event_id ?? "").trim();
  if (!isSafeDocId(eventIdStr)) {
    return { success: false, error: "Invalid event ID." };
  }

  const nowMillis = Date.now();
  const nowIso = new Date(nowMillis).toISOString();
  const regId = `${eventIdStr}_${effectiveMemberId}`;

  const serviceToken = await getFirestoreServiceToken();

  // 1. Read event metadata & check duplicate registration
  const [initialEventMeta, initialRegMeta, emailMatches, rawRefSettings] = await Promise.all([
    getFirestoreDocWithMeta("events", eventIdStr, serviceToken),
    getFirestoreDocWithMeta("event_registrations", regId, serviceToken),
    queryFirestoreDocs<Record<string, unknown>>(
      "event_registrations",
      [
        { fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: eventIdStr } } },
        { fieldFilter: { field: { fieldPath: "member_email" }, op: "EQUAL", value: { stringValue: normalizedEmail } } },
      ],
      5,
      serviceToken,
    ),
    getFirestoreDoc("system_settings", "referral", serviceToken),
  ]);

  if (!initialEventMeta.data) {
    return { success: false, error: "Event was not found or is no longer available." };
  }
  const initialEvent = normalizeEventDoc(initialEventMeta.data, eventIdStr);

  const directExisting = initialRegMeta.data ? normalizeRegistrationDoc(initialRegMeta.data, regId) : null;
  const activeEmailMatch = emailMatches
    .map((d) => normalizeRegistrationDoc(d, String(d.id ?? "")))
    .find(
      (r) => r.status !== "canceled" && r.status !== "cancelled" && r.refund_request?.status !== "refund_completed",
    );

  if (
    (directExisting &&
      directExisting.status !== "canceled" &&
      directExisting.status !== "cancelled" &&
      directExisting.refund_request?.status !== "refund_completed") ||
    activeEmailMatch
  ) {
    return { success: false, error: `Email ${normalizedEmail} is already registered for this event.` };
  }

  const isReRegistration = Boolean(directExisting);
  const existingRegUpdateTime = isReRegistration ? initialRegMeta.updateTime : null;

  // 2. Verify late invite token HMAC hash and validate event/item eligibility window
  const normalizedVoucherCode =
    typeof registration.voucher_code === "string"
      ? registration.voucher_code.trim().toUpperCase() || undefined
      : undefined;
  const hasValidLateInvite = Boolean(
    lateInviteToken?.trim() &&
      verifyInviteTokenHash(
        registrationInviteScope(eventIdStr),
        lateInviteToken.trim(),
        initialEvent.registration_late_invite_token_hash,
      ),
  );
  let isUsingBundleVoucher = false;
  if (normalizedVoucherCode) {
    const precheckVoucherId = `${eventIdStr}_${normalizedVoucherCode}`;
    if (!isSafeDocId(precheckVoucherId)) {
      return { success: false, error: "Invalid voucher code." };
    }
    const precheckVoucher = (await getFirestoreDoc(
      "event_vouchers",
      precheckVoucherId,
      serviceToken,
    )) as unknown as EventVoucher | null;
    isUsingBundleVoucher = Boolean(precheckVoucher?.source_bundle_id);
  }

  const eligibility = evaluateEventEligibility(
    initialEvent,
    {
      ticketId: registration.ticket_id,
      bundleId: registration.bundle_id,
      selectedMerchandise: registration.selected_merchandise,
    },
    nowMillis,
    { hasValidLateInvite, isUsingBundleVoucher },
  );
  if (!eligibility.valid) {
    return { success: false, error: eligibility.error || "Event registration is currently not open." };
  }

  // 3. Resolve authoritative ticket/bundle/merchandise pricing from event doc
  let selectedBundle: EventBundlePackage | undefined;
  if (registration.bundle_id) {
    selectedBundle = initialEvent.bundles?.find((b) => b.id === String(registration.bundle_id));
    if (!selectedBundle) {
      return { success: false, error: "The selected bundle package was not found." };
    }
    const rawBundlePrice = Number(selectedBundle.price ?? 0);
    if (!Number.isFinite(rawBundlePrice) || rawBundlePrice < 0) {
      return { success: false, error: "Invalid bundle package price configuration." };
    }
  }

  let selectedTicket: EventTicketTier | undefined;
  const hasEventTickets = Array.isArray(initialEvent.tickets) && initialEvent.tickets.length > 0;
  const rawTicketId = registration.ticket_id != null ? String(registration.ticket_id).trim() : "";

  if (!selectedBundle && hasEventTickets) {
    if (!rawTicketId) {
      return { success: false, error: "Please select a valid ticket tier." };
    }
    selectedTicket = initialEvent.tickets?.find((t) => t.id === rawTicketId);
    if (!selectedTicket) {
      return { success: false, error: "The selected ticket tier was not found." };
    }
  } else if (rawTicketId) {
    selectedTicket = initialEvent.tickets?.find((t) => t.id === rawTicketId);
    if (!selectedTicket && hasEventTickets) {
      return { success: false, error: "The selected ticket tier was not found." };
    }
  } else if (selectedBundle?.ticket_id && selectedBundle.ticket_id !== "none") {
    selectedTicket = initialEvent.tickets?.find((t) => t.id === selectedBundle!.ticket_id);
    if (!selectedTicket) {
      return { success: false, error: "The bundle's linked ticket tier was not found." };
    }
  }

  if (selectedTicket) {
    const rawTicketPrice = Number(selectedTicket.price ?? 0);
    if (!Number.isFinite(rawTicketPrice) || rawTicketPrice < 0) {
      return { success: false, error: "Invalid ticket tier price configuration." };
    }
  }

  let authoritativeMerch: { items: SelectedMerchandiseOrder[]; total: number };
  try {
    authoritativeMerch = buildAuthoritativeMerchandiseSelection(initialEvent, registration.selected_merchandise);
  } catch (merchErr) {
    return { success: false, error: merchErr instanceof Error ? merchErr.message : "Invalid merchandise selection." };
  }

  const effectiveBasePrice = selectedBundle
    ? Math.max(0, Number(selectedBundle.price) || 0)
    : Math.max(0, Number(selectedTicket?.price) || 0);
  const merchandiseTotal = authoritativeMerch.total;
  const rawSubtotal = effectiveBasePrice + merchandiseTotal;

  // 4. Validate referral code (if provided) server-side
  const refSettings = normalizeReferralSettings(rawRefSettings);
  const referralEligibility = isReferralEligibleForEvent(
    refSettings,
    initialEvent,
    selectedBundle ? selectedBundle.price : selectedTicket?.price,
  );

  let verifiedReferrer: {
    id: string;
    name: string;
    email: string;
    code: string;
    discountType: "percentage" | "fixed";
    discountPercent?: number;
    discountAmount: number;
  } | null = null;

  if (registration.referral_code?.trim() && referralEligibility.eligible) {
    const refCode = registration.referral_code.trim().toUpperCase();
    const [matchedReferrers, refereeMemberDoc] = await Promise.all([
      queryFirestoreDocs<Record<string, unknown>>(
        "members",
        [{ fieldFilter: { field: { fieldPath: "referral_code" }, op: "EQUAL", value: { stringValue: refCode } } }],
        1,
        serviceToken,
      ),
      getFirestoreDoc("members", effectiveMemberId, serviceToken),
    ]);

    const refDoc = matchedReferrers[0];
    if (refDoc) {
      const refId = String(refDoc.id ?? "");
      const refData = refDoc as unknown as Partial<FirestoreMember>;
      const refEmail = (refData.email || "").trim().toLowerCase();
      const blockedRoles = refSettings.blocked_redemption_roles ?? [];
      const roleCat = getMemberRoleCategory(refData);
      const isBlockedRole = Boolean(roleCat && blockedRoles.includes(roleCat));
      const isSelf = refId === effectiveMemberId || (refEmail && refEmail === normalizedEmail);
      const alreadyUsed = refereeMemberDoc?.has_used_referral === true;

      if (!isSelf && !isBlockedRole && !alreadyUsed) {
        const disc = resolveReferralDiscountForEvent(refSettings, initialEvent);
        const computedRefDiscount =
          effectiveBasePrice <= 0
            ? 0
            : disc.discountType === "fixed"
              ? Math.min(effectiveBasePrice, Math.max(0, disc.discountAmount))
              : Math.round((effectiveBasePrice * Math.max(0, disc.discountPercentage)) / 100);
        verifiedReferrer = {
          id: refId,
          name: (refData.name || "GDG Member").trim(),
          email: refEmail,
          code: refCode,
          discountType: disc.discountType,
          discountPercent: disc.discountType === "percentage" ? disc.discountPercentage : undefined,
          discountAmount: computedRefDiscount,
        };
      }
    }
  }

  // 5. Preserve refund history when re-registering over a canceled/refunded registration
  const combinedRefundHistory = [
    ...(isReRegistration ? (directExisting?.refund_history ?? []) : []),
    ...(isReRegistration && directExisting?.refund_request ? [directExisting.refund_request] : []),
  ];
  const seenRefundKeys = new Set<string>();
  const refundHistory = combinedRefundHistory.filter((r) => {
    const key = `${r.requested_at}_${r.status}_${r.refund_amount}`;
    if (seenRefundKeys.has(key)) return false;
    seenRefundKeys.add(key);
    return true;
  });

  const safePictureUrl = isSafeHttpUrl(registration.event_picture_url, 3000);
  const safeBannerUrl = isSafeHttpUrl(registration.event_banner_url, 3000);
  const safeAvatar = isSafeHttpUrl(registration.member_avatar, 3000);
  const safeMemberName =
    typeof registration.member_name === "string" && registration.member_name.trim()
      ? registration.member_name.trim().slice(0, 200)
      : "Applicant";
  const safeMemberPhone =
    typeof registration.member_phone === "string" && registration.member_phone.trim()
      ? registration.member_phone.trim().slice(0, 50)
      : undefined;
  const safeSessionId =
    typeof registration.session_id === "string" && registration.session_id.trim()
      ? registration.session_id.trim().slice(0, 200)
      : undefined;
  const safeSessionTitle =
    typeof registration.session_title === "string" && registration.session_title.trim()
      ? registration.session_title.trim().slice(0, 300)
      : undefined;
  const safeAccessibility = sanitizeMemberAccessibility({
    accessibility_status: registration.accessibility_status,
    accessibility_needs: registration.accessibility_needs,
    accessibility_notes: registration.accessibility_notes,
  });
  const requestedInvoiceNumber =
    typeof registration.payment_invoice_number === "string" ? registration.payment_invoice_number.trim() : "";

  // 6. Optimistic concurrency loop (up to 3 attempts on conflict)
  const MAX_ATTEMPTS = 3;
  let lastError = "High registration traffic right now. Please tap Register again in a moment.";

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const eventMeta =
      attempt === 1 ? initialEventMeta : await getFirestoreDocWithMeta("events", eventIdStr, serviceToken);
    if (!eventMeta.data || !eventMeta.updateTime) {
      return { success: false, error: "Event was not found or is no longer available." };
    }
    const currentEventData = normalizeEventDoc(eventMeta.data, eventIdStr);

    // Voucher read & validation (if voucher code supplied)
    let voucherDocId: string | null = null;
    let voucherData: EventVoucher | null = null;
    let voucherUpdateTime: string | null = null;
    let voucherDiscountTotal = 0;
    let isBundleFriendVoucher = false;
    let purchaserRegMeta: { id: string; data: FirestoreRegistration; updateTime: string | null } | null = null;

    if (normalizedVoucherCode) {
      voucherDocId = `${eventIdStr}_${normalizedVoucherCode}`;
      if (!isSafeDocId(voucherDocId)) {
        return { success: false, error: "Invalid voucher code." };
      }
      const vMeta = await getFirestoreDocWithMeta("event_vouchers", voucherDocId, serviceToken);
      if (!vMeta.data) {
        return { success: false, error: `Voucher "${normalizedVoucherCode}" is invalid or does not exist.` };
      }
      voucherData = vMeta.data as unknown as EventVoucher;
      voucherUpdateTime = vMeta.updateTime;

      if (voucherData.status !== "active") {
        return {
          success: false,
          error: voucherData.status === "expired" ? "This voucher has expired." : "This voucher is inactive.",
        };
      }

      isBundleFriendVoucher = Boolean(voucherData.source_bundle_id);
      if (!isBundleFriendVoucher) {
        if (voucherData.start_date && nowMillis < new Date(voucherData.start_date).getTime()) {
          return { success: false, error: "This voucher is not active yet." };
        }
        if (voucherData.end_date && nowMillis > new Date(voucherData.end_date).getTime()) {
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
        const pMeta = await getFirestoreDocWithMeta(
          "event_registrations",
          voucherData.source_registration_id,
          serviceToken,
        );
        if (!pMeta.data) {
          return {
            success: false,
            error: "This voucher is inactive because the original bundle package registration could not be found.",
          };
        }
        const pData = normalizeRegistrationDoc(pMeta.data, voucherData.source_registration_id);
        const pStatus = (pData.status || "").toLowerCase();
        const isParentConfirmed =
          pStatus === "paid_and_registered" || pStatus === "approved" || pStatus === "registered";
        if (!isParentConfirmed) {
          return {
            success: false,
            error: "This voucher is inactive because the original bundle package payment has not been completed.",
          };
        }
        purchaserRegMeta = { id: voucherData.source_registration_id, data: pData, updateTime: pMeta.updateTime };
      }

      // Check item eligibility against ticket/bundle/merchandise
      if (selectedBundle && !isBundleEligibleForVoucher(voucherData, selectedBundle.id)) {
        return { success: false, error: "This voucher is not eligible for the selected bundle package." };
      }
      if (
        !selectedBundle &&
        selectedTicket &&
        !isTicketEligibleForVoucher(voucherData, selectedTicket.id, currentEventData.bundles)
      ) {
        return { success: false, error: "This voucher is not eligible for the selected ticket tier." };
      }
      const eligibleMerchandiseTotal =
        voucherData.applies_to === "merchandise"
          ? authoritativeMerch.items
              .filter((m) => isMerchandiseEligibleForVoucher(voucherData!, m.id))
              .reduce((sum, m) => sum + (Number(m.price) || 0) * Math.max(1, Number(m.quantity) || 1), 0)
          : merchandiseTotal;

      if (
        voucherData.applies_to === "merchandise" &&
        !authoritativeMerch.items.some((m) => isMerchandiseEligibleForVoucher(voucherData, m.id))
      ) {
        return { success: false, error: "This voucher is not eligible for the selected merchandise." };
      }

      const vCheck = validateVoucherForCart(voucherData, {
        ticketPrice: selectedBundle ? 0 : (selectedTicket?.price ?? 0),
        bundlePrice: selectedBundle ? selectedBundle.price : 0,
        merchandiseTotal: eligibleMerchandiseTotal,
        userEmail: normalizedEmail,
      });
      if (!vCheck.isValid) {
        return { success: false, error: vCheck.error ?? "This voucher cannot be applied." };
      }

      const calc = calculateVoucherDiscount(voucherData, {
        ticketPrice: selectedBundle ? 0 : (selectedTicket?.price ?? 0),
        bundlePrice: selectedBundle ? selectedBundle.price : 0,
        merchandiseTotal: eligibleMerchandiseTotal,
      });
      voucherDiscountTotal = calc.totalDiscount;
    }

    const referralDiscountAmount = verifiedReferrer?.discountAmount ?? 0;
    const netSubtotal = Math.max(0, rawSubtotal - voucherDiscountTotal - referralDiscountAmount);
    const requiresPayment = netSubtotal > 0;
    const expectedPaymentAmount = netSubtotal;

    // Bind payment fields strictly from server-issued payment_invoices/{invoiceNumber}
    let boundInvoice: {
      docId: string;
      updateTime: string;
      invoiceNumber: string;
      paymentUrl: string;
      requestId?: string;
      expectedAmount: number;
      feeAmount?: number;
      expiredDatetime?: string;
      paymentEnvironment: "production" | "sandbox";
    } | null = null;
    const authoritativePaymentEnvironment: "production" | "sandbox" =
      currentEventData.payment_environment ?? (currentEventData.is_test ? "sandbox" : "production");

    if (requiresPayment && requestedInvoiceNumber && isSafeDocId(requestedInvoiceNumber)) {
      const invMeta = await getFirestoreDocWithMeta("payment_invoices", requestedInvoiceNumber, serviceToken);
      const inv = invMeta.data;
      if (inv && invMeta.updateTime) {
        const invEventId = String(inv.event_id ?? "").trim();
        const invCreatorUid = typeof inv.creator_uid === "string" ? inv.creator_uid.trim() : "";
        const invCreatorEmail = typeof inv.creator_email === "string" ? inv.creator_email.toLowerCase().trim() : "";
        const invExpectedAmount = Number(inv.expected_amount);
        const invPaymentUrl = isSafeHttpUrl(inv.payment_url, 3000);
        const ownerMatches =
          (Boolean(invCreatorUid) && invCreatorUid === effectiveMemberId) ||
          (Boolean(invCreatorEmail) && invCreatorEmail === normalizedEmail);
        const isUnclaimed = !inv.registration_id;
        const invPurpose = typeof inv.purpose === "string" ? inv.purpose.trim() : "";
        const isRegistrationPurpose = !invPurpose || invPurpose === "registration";
        if (
          invEventId === eventIdStr &&
          isUnclaimed &&
          isRegistrationPurpose &&
          ownerMatches &&
          Number.isFinite(invExpectedAmount) &&
          invExpectedAmount >= expectedPaymentAmount &&
          invPaymentUrl
        ) {
          const invFee = Number(inv.payment_fee_amount);
          const invEnv =
            inv.payment_environment === "sandbox" || inv.payment_environment === "production"
              ? inv.payment_environment
              : authoritativePaymentEnvironment;
          boundInvoice = {
            docId: requestedInvoiceNumber,
            updateTime: invMeta.updateTime,
            invoiceNumber:
              typeof inv.invoice_number === "string" && inv.invoice_number.trim()
                ? inv.invoice_number.trim()
                : requestedInvoiceNumber,
            paymentUrl: invPaymentUrl,
            requestId: typeof inv.request_id === "string" && inv.request_id.trim() ? inv.request_id.trim() : undefined,
            expectedAmount: invExpectedAmount,
            feeAmount: Number.isFinite(invFee) && invFee >= 0 ? invFee : undefined,
            expiredDatetime:
              inv.expired_datetime != null && String(inv.expired_datetime).trim()
                ? String(inv.expired_datetime).trim()
                : undefined,
            paymentEnvironment: invEnv,
          };
        }
      }
    }

    // Re-evaluate capacity & stock atomically against fresh event snapshot
    let isWaitlisted = false;
    try {
      const capCheck = evaluateRegistrationCapacityAndStockServer(
        currentEventData,
        {
          session_id: safeSessionId,
          ticket_id: selectedTicket?.id ?? registration.ticket_id,
          bundle_id: selectedBundle?.id ?? registration.bundle_id,
          voucher_code: normalizedVoucherCode,
          selected_merchandise: authoritativeMerch.items,
        },
        nowMillis,
        {
          allowAutoWaitlist: !(requiresPayment && Boolean(boundInvoice)),
          hasVerifiedBundleVoucher: isBundleFriendVoucher,
        },
      );
      isWaitlisted = capCheck.isWaitlisted;
    } catch (capErr) {
      return { success: false, error: capErr instanceof Error ? capErr.message : "Capacity limit reached." };
    }

    // Authoritative status determination
    const isCurated = Boolean(currentEventData.requires_approval || currentEventData.curation_mode);
    let resolvedStatus: RegistrationStatus;
    if (isWaitlisted) {
      resolvedStatus = "waitlisted";
    } else if (requiresPayment) {
      resolvedStatus = "waiting_for_payment";
    } else if (isCurated) {
      resolvedStatus = "pending";
    } else {
      resolvedStatus = "approved";
    }

    const isImmediatelyConfirmed = resolvedStatus === "approved";

    let issuedBundleVouchers: BundleIssuedVoucher[] | undefined;
    let newFriendVouchers: EventVoucher[] = [];
    if (
      isImmediatelyConfirmed &&
      selectedBundle &&
      (selectedBundle.ticket_quantity ?? 1) > 1 &&
      selectedBundle.generate_vouchers !== false
    ) {
      const matchingTicketTier = currentEventData.tickets?.find((t) => t.id === selectedBundle!.ticket_id);
      const generated = generateBundleFriendVouchers({
        bundle: selectedBundle,
        buyerRegistrationId: regId,
        buyerMemberId: effectiveMemberId,
        buyerName: safeMemberName || "Bundle Purchaser",
        buyerEmail: normalizedEmail,
        ticketTier: matchingTicketTier,
        eventStartDate: currentEventData.start_date,
      });
      issuedBundleVouchers = generated.registrationVouchers;
      newFriendVouchers = generated.newEventVouchers;
    }

    const preEventSessionsForDefault = (currentEventData.sessions ?? []).filter(
      (s) => s.include_in_registration !== false,
    );
    const resolvedSessionTitle =
      safeSessionTitle ??
      (preEventSessionsForDefault.length > 0
        ? preEventSessionsForDefault[0].title
        : currentEventData.default_session_name?.trim() || "Main Event");

    const rawAnswers = sanitizeMemberAnswers(registration.answers);
    const updatedAnswers: Record<string, unknown> = {
      ...rawAnswers,
      ...(safeSessionId ? { session_id: safeSessionId } : {}),
      session_title: resolvedSessionTitle,
      Session: rawAnswers.Session ?? resolvedSessionTitle,
    };

    const initialStatusLog: RegistrationStatusLog = {
      id: `log_${nowMillis}_initial`,
      status: resolvedStatus,
      changed_at: nowIso,
      changed_by_id: effectiveMemberId,
      changed_by_name: safeMemberName,
      notes: isWaitlisted ? "Registered on waitlist as event capacity was reached." : "Initial registration submitted.",
    };

    const buildTxPayload = (activeInvoice: typeof boundInvoice) =>
      sanitizeForFirestore<Record<string, unknown>>({
        id: regId,
        event_id: eventIdStr,
        event_title: currentEventData.title || registration.event_title,
        event_picture_url: safePictureUrl,
        event_banner_url: safeBannerUrl,
        member_id: effectiveMemberId,
        member_name: safeMemberName,
        member_email: normalizedEmail,
        member_phone: safeMemberPhone,
        member_avatar: safeAvatar,
        ...safeAccessibility,
        ticket_id:
          selectedTicket?.id ??
          (registration.ticket_id != null ? String(registration.ticket_id) : DEFAULT_REGULAR_TICKET_ID),
        ticket_name: selectedTicket?.name ?? DEFAULT_REGULAR_TICKET_NAME,
        ticket_type: selectedTicket?.type ?? "free",
        ticket_price: selectedBundle ? 0 : (selectedTicket?.price ?? 0),
        bundle_id: selectedBundle?.id ?? undefined,
        bundle_name: selectedBundle?.name ?? undefined,
        bundle_price: selectedBundle ? selectedBundle.price : undefined,
        selected_merchandise: authoritativeMerch.items.length > 0 ? authoritativeMerch.items : undefined,
        session_id: safeSessionId,
        session_title: resolvedSessionTitle,
        voucher_id: voucherData?.id ?? undefined,
        voucher_code: normalizedVoucherCode,
        voucher_discount_amount: voucherDiscountTotal > 0 ? voucherDiscountTotal : undefined,
        voucher_discount_type: voucherData?.discount_type ?? undefined,
        voucher_discount_value: voucherData?.discount_value ?? undefined,
        voucher_applies_to: voucherData?.applies_to ?? undefined,
        referral_code: verifiedReferrer?.code ?? undefined,
        referrer_member_id: verifiedReferrer?.id ?? undefined,
        referrer_name: verifiedReferrer?.name ?? undefined,
        referral_discount_type: verifiedReferrer?.discountType ?? undefined,
        referral_discount_percent: verifiedReferrer?.discountPercent ?? undefined,
        referral_discount_amount:
          verifiedReferrer && verifiedReferrer.discountAmount > 0 ? verifiedReferrer.discountAmount : undefined,
        payment_status: !isWaitlisted && requiresPayment ? "unpaid" : undefined,
        payment_url: !isWaitlisted && requiresPayment && activeInvoice ? activeInvoice.paymentUrl : undefined,
        payment_invoice_number:
          !isWaitlisted && requiresPayment && activeInvoice ? activeInvoice.invoiceNumber : undefined,
        payment_request_id: !isWaitlisted && requiresPayment && activeInvoice ? activeInvoice.requestId : undefined,
        payment_amount:
          !isWaitlisted && requiresPayment ? (activeInvoice ? activeInvoice.expectedAmount : expectedPaymentAmount) : 0,
        payment_expired_datetime:
          !isWaitlisted && requiresPayment && activeInvoice ? activeInvoice.expiredDatetime : undefined,
        payment_fee_amount: !isWaitlisted && requiresPayment && activeInvoice ? activeInvoice.feeAmount : undefined,
        payment_environment:
          !isWaitlisted && requiresPayment
            ? activeInvoice
              ? activeInvoice.paymentEnvironment
              : authoritativePaymentEnvironment
            : undefined,
        payment_subtotal_amount: !isWaitlisted && requiresPayment ? netSubtotal : undefined,
        late_invite_used: hasValidLateInvite ? true : undefined,
        bundle_vouchers: issuedBundleVouchers,
        status: resolvedStatus,
        answers: updatedAnswers,
        registered_at: nowIso,
        registered_at_millis: nowMillis,
        status_logs: [initialStatusLog],
        ...(refundHistory.length > 0 ? { refund_history: refundHistory } : {}),
        updated_at: nowIso,
      });

    // Step A: Atomic voucher update with optimistic concurrency
    let voucherCommitted = false;
    const prevVoucherState = voucherData
      ? {
          times_used: voucherData.times_used ?? 0,
          redeemed_by_member_id: voucherData.redeemed_by_member_id ?? null,
          redeemed_by_name: voucherData.redeemed_by_name ?? null,
          redeemed_by_email: voucherData.redeemed_by_email ?? null,
          redeemed_at: voucherData.redeemed_at ?? null,
          updated_at: voucherData.updated_at ?? nowIso,
        }
      : null;

    if (voucherDocId && voucherData) {
      const vCommit = await commitFirestoreDocIfMatch(
        "event_vouchers",
        voucherDocId,
        sanitizeForFirestore({
          times_used: (voucherData.times_used ?? 0) + 1,
          redeemed_by_member_id: effectiveMemberId,
          redeemed_by_name: safeMemberName,
          redeemed_by_email: normalizedEmail,
          redeemed_at: nowIso,
          updated_at: nowIso,
        }),
        voucherUpdateTime,
        true,
        serviceToken,
      );
      if (!vCommit.ok) {
        if (vCommit.conflict && attempt < MAX_ATTEMPTS) continue;
        return { success: false, error: lastError };
      }
      voucherCommitted = true;
    }

    // Step B: Atomic event counter/stock update with optimistic concurrency
    const isSeatConsumingRegistration =
      resolvedStatus === "approved" || (!isCurated && resolvedStatus !== "waitlisted");

    const eventUpdateData: Record<string, unknown> = {
      total_registrations: (Number(currentEventData.total_registrations) || 0) + 1,
      ...(resolvedStatus === "approved" ? { total_approved: (Number(currentEventData.total_approved) || 0) + 1 } : {}),
      ...(isWaitlisted ? { total_waitlisted: (Number(currentEventData.total_waitlisted) || 0) + 1 } : {}),
      updated_at: nowIso,
    };

    if (safeSessionId && Array.isArray(currentEventData.sessions)) {
      eventUpdateData.sessions = currentEventData.sessions.map((sess) =>
        sess.id === safeSessionId
          ? { ...sess, total_registered: (sess.total_registered ?? 0) + (isSeatConsumingRegistration ? 1 : 0) }
          : sess,
      );
    }
    const targetTicketId = selectedTicket?.id ?? registration.ticket_id;
    if (targetTicketId && Array.isArray(currentEventData.tickets)) {
      eventUpdateData.tickets = currentEventData.tickets.map((t) =>
        t.id === targetTicketId
          ? { ...t, total_registered: (t.total_registered ?? 0) + (isSeatConsumingRegistration ? 1 : 0) }
          : t,
      );
    }
    if (selectedBundle?.id && Array.isArray(currentEventData.bundles)) {
      eventUpdateData.bundles = currentEventData.bundles.map((b) =>
        b.id === selectedBundle!.id
          ? { ...b, total_registered: (b.total_registered ?? 0) + (isSeatConsumingRegistration ? 1 : 0) }
          : b,
      );
    }
    if (
      isSeatConsumingRegistration &&
      authoritativeMerch.items.length > 0 &&
      Array.isArray(currentEventData.merchandise)
    ) {
      const ordersByItemId = new Map<string, SelectedMerchandiseOrder[]>();
      for (const order of authoritativeMerch.items) {
        const list = ordersByItemId.get(order.id) ?? [];
        list.push(order);
        ordersByItemId.set(order.id, list);
      }
      eventUpdateData.merchandise = currentEventData.merchandise.map((item) => {
        const matchingOrders = ordersByItemId.get(item.id);
        if (!matchingOrders || matchingOrders.length === 0) return item;
        let addedTotal = 0;
        let updatedVariations = item.variations;
        for (const order of matchingOrders) {
          const addedQty = Math.max(1, Number(order.quantity) || 1);
          addedTotal += addedQty;
          if (order.selected_variations && Array.isArray(updatedVariations)) {
            updatedVariations = updatedVariations.map((v) => {
              const selectedOpt = order.selected_variations?.[v.name];
              if (!selectedOpt) return v;
              const details = { ...(v.option_details || {}) };
              const currentDetail = details[selectedOpt] || {};
              details[selectedOpt] = { ...currentDetail, total_sold: (currentDetail.total_sold ?? 0) + addedQty };
              return { ...v, option_details: details };
            });
          }
        }
        return { ...item, total_sold: (item.total_sold ?? 0) + addedTotal, variations: updatedVariations };
      });
    }

    const eventCommit = await commitFirestoreDocIfMatch(
      "events",
      eventIdStr,
      sanitizeForFirestore(eventUpdateData),
      eventMeta.updateTime,
      true,
      serviceToken,
    );
    if (!eventCommit.ok) {
      if (voucherCommitted && voucherDocId && prevVoucherState) {
        await patchFirestoreDoc("event_vouchers", voucherDocId, prevVoucherState, true, serviceToken);
      }
      if (eventCommit.conflict && attempt < MAX_ATTEMPTS) continue;
      lastError = eventCommit.error || lastError;
      return { success: false, error: lastError };
    }

    // Step B2: Atomically claim payment_invoices/{invoiceNumber} if verified invoice is bound
    let claimedInvoice: typeof boundInvoice = null;
    if (!isWaitlisted && requiresPayment && boundInvoice) {
      const invClaim = await commitFirestoreDocIfMatch(
        "payment_invoices",
        boundInvoice.docId,
        { registration_id: regId, updated_at: nowIso },
        boundInvoice.updateTime,
        true,
        serviceToken,
      );
      if (invClaim.ok) {
        claimedInvoice = boundInvoice;
      } else {
        console.warn("[submitMemberRegistrationServerAction] payment_invoices CAS failed; stripping payment fields.");
      }
    }

    // Step C: Atomic registration create / overwrite
    const txWritePayload = buildTxPayload(claimedInvoice);
    const regCommit = await commitFirestoreDocIfMatch(
      "event_registrations",
      regId,
      txWritePayload,
      existingRegUpdateTime,
      false,
      serviceToken,
    );
    if (!regCommit.ok) {
      if (claimedInvoice) {
        await patchFirestoreDoc(
          "payment_invoices",
          claimedInvoice.docId,
          { registration_id: null, updated_at: nowIso },
          true,
          serviceToken,
        );
      }
      if (voucherCommitted && voucherDocId && prevVoucherState) {
        await patchFirestoreDoc("event_vouchers", voucherDocId, prevVoucherState, true, serviceToken);
      }
      await recalculateEventCapacityInternal(eventIdStr, serviceToken);
      if (regCommit.conflict) {
        return { success: false, error: `Email ${normalizedEmail} is already registered for this event.` };
      }
      return { success: false, error: regCommit.error || "Failed to save registration." };
    }

    // Post-commit Step 1: Update purchaser's bundle_vouchers if a bundle friend voucher was redeemed
    if (purchaserRegMeta && normalizedVoucherCode && Array.isArray(purchaserRegMeta.data.bundle_vouchers)) {
      try {
        const updatedBuyerVouchers = purchaserRegMeta.data.bundle_vouchers.map((bv) =>
          bv.code.toUpperCase() === normalizedVoucherCode
            ? {
                ...bv,
                status: "redeemed" as const,
                redeemed_by_member_id: effectiveMemberId,
                redeemed_by_name: safeMemberName || "Friend",
                redeemed_by_email: normalizedEmail,
                redeemed_at: nowIso,
              }
            : bv,
        );
        await patchFirestoreDoc(
          "event_registrations",
          purchaserRegMeta.id,
          { bundle_vouchers: updatedBuyerVouchers, updated_at: nowIso },
          true,
          serviceToken,
        );
      } catch (buyerErr) {
        console.warn("[submitMemberRegistrationServerAction] Failed updating purchaser bundle_vouchers:", buyerErr);
      }
    }

    // Post-commit Step 2: Save newly generated free-bundle friend vouchers
    if (newFriendVouchers.length > 0) {
      for (const fv of newFriendVouchers) {
        const cleanCode = fv.code.trim().toUpperCase();
        await patchFirestoreDoc(
          "event_vouchers",
          `${eventIdStr}_${cleanCode}`,
          sanitizeForFirestore({ ...fv, event_id: eventIdStr, created_at: nowIso, updated_at: nowIso }),
          true,
          serviceToken,
        );
      }
    }

    // Post-commit Step 3: Process referral redemption & award points (deferred until payment settles when requiresPayment)
    if (verifiedReferrer && !requiresPayment) {
      try {
        const pointsAwarded =
          typeof refSettings.points_per_referral === "number" ? refSettings.points_per_referral : 10;
        const refereeMeta = await getFirestoreDocWithMeta("members", effectiveMemberId, serviceToken);
        if (refereeMeta.data && refereeMeta.data.has_used_referral !== true && refereeMeta.updateTime) {
          const memberClaim = await commitFirestoreDocIfMatch(
            "members",
            effectiveMemberId,
            { has_used_referral: true, referred_by_code: verifiedReferrer.code, updated_at: nowIso },
            refereeMeta.updateTime,
            true,
            serviceToken,
          );
          if (memberClaim.ok) {
            const redemptionId = `${effectiveMemberId}_${regId}`;
            const redemptionDoc = sanitizeForFirestore<Omit<ReferralRedemption, "referrer_email" | "referee_email">>({
              id: redemptionId,
              referrer_id: verifiedReferrer.id,
              referrer_name: verifiedReferrer.name,
              referrer_code: verifiedReferrer.code,
              referee_id: effectiveMemberId,
              referee_name: safeMemberName,
              event_id: eventIdStr,
              event_title: currentEventData.title ?? registration.event_title ?? "GDG Event",
              ticket_id: selectedTicket?.id ?? registration.ticket_id,
              ticket_name: selectedTicket?.name ?? DEFAULT_REGULAR_TICKET_NAME,
              ticket_type: selectedTicket?.type ?? "free",
              ticket_price: selectedBundle ? 0 : (selectedTicket?.price ?? 0),
              discount_type: verifiedReferrer.discountType,
              discount_percentage: verifiedReferrer.discountPercent ?? 0,
              discount_amount: verifiedReferrer.discountAmount,
              points_awarded: pointsAwarded,
              created_at: nowIso,
            }) as unknown as Record<string, unknown>;

            const redemptionClaim = await commitFirestoreDocIfMatch(
              "referral_redemptions",
              redemptionId,
              redemptionDoc,
              null,
              false,
              serviceToken,
            );
            if (redemptionClaim.ok) {
              await Promise.all([
                incrementFirestoreField("members", verifiedReferrer.id, "referral_points", pointsAwarded, serviceToken),
                incrementFirestoreField("members", verifiedReferrer.id, "referrals_count", 1, serviceToken),
                patchFirestoreDoc("members", verifiedReferrer.id, { updated_at: nowIso }, true, serviceToken),
              ]);
            }
          }
        }
      } catch (refErr) {
        console.warn("[submitMemberRegistrationServerAction] Failed processing referral redemption:", refErr);
      }
    }

    try {
      await Promise.all([
        revalidateDashboardPath("/dashboard/events"),
        revalidateDashboardPath(`/dashboard/events/${eventIdStr}`),
        revalidateDashboardPath("/dashboard/member"),
        revalidateDashboardPath("/dashboard/organizer"),
        revalidateDashboardPath("/dashboard/referrals"),
      ]);
    } catch {
      // Ignore revalidation errors in edge contexts
    }

    return {
      success: true,
      registrationId: regId,
      status: resolvedStatus,
      bundleVouchers: issuedBundleVouchers,
    };
  }

  return { success: false, error: lastError };
}

/**
 * Allows a verified attendee to cancel their own unpaid/non-attended registration,
 * deletes unredeemed bundle friend vouchers (`times_used === 0`), reverts any redeemed
 * voucher usage, and recalculates event capacity counters via service token.
 */
async function revertRedeemedVoucherWithCas(
  eventIdStr: string,
  redeemedCode: string,
  reg: FirestoreRegistration,
  now: string,
  serviceToken: string,
): Promise<void> {
  const vDocId = `${eventIdStr}_${redeemedCode}`;
  if (!isSafeDocId(vDocId)) return;

  let revertedVoucher: EventVoucher | null = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const vMeta = await getFirestoreDocWithMeta("event_vouchers", vDocId, serviceToken);
    if (!vMeta.data || !vMeta.updateTime) return;
    const vData = vMeta.data as unknown as EventVoucher;
    const newTimesUsed = Math.max(0, (vData.times_used ?? 1) - 1);
    const isSameRedeemer =
      vData.redeemed_by_member_id === reg.member_id ||
      (Boolean(reg.member_email) && vData.redeemed_by_email?.toLowerCase() === reg.member_email.trim().toLowerCase());

    const vCommit = await commitFirestoreDocIfMatch(
      "event_vouchers",
      vDocId,
      {
        times_used: newTimesUsed,
        ...(isSameRedeemer || newTimesUsed === 0
          ? {
              redeemed_by_member_id: null,
              redeemed_by_name: null,
              redeemed_by_email: null,
              redeemed_at: null,
            }
          : {}),
        updated_at: now,
      },
      vMeta.updateTime,
      true,
      serviceToken,
    );
    if (vCommit.ok) {
      revertedVoucher = vData;
      break;
    }
    if (!vCommit.conflict) return;
  }

  if (revertedVoucher?.source_registration_id) {
    const rawPurchaser = await getFirestoreDoc(
      "event_registrations",
      revertedVoucher.source_registration_id,
      serviceToken,
    );
    if (rawPurchaser && Array.isArray(rawPurchaser.bundle_vouchers)) {
      const updatedBuyerVouchers = (rawPurchaser.bundle_vouchers as BundleIssuedVoucher[]).map((bv) => {
        if (bv.code?.toUpperCase() === redeemedCode) {
          const {
            redeemed_by_member_id: _m,
            redeemed_by_name: _n,
            redeemed_by_email: _e,
            redeemed_at: _a,
            ...rest
          } = bv;
          return { ...rest, status: "available" as const };
        }
        return bv;
      });
      await patchFirestoreDoc(
        "event_registrations",
        revertedVoucher.source_registration_id,
        { bundle_vouchers: updatedBuyerVouchers, updated_at: now },
        true,
        serviceToken,
      );
    }
  }
}

export async function cancelMemberRegistrationServerAction(
  params: CancelMemberRegistrationInput,
): Promise<{ success: boolean; error?: string }> {
  const { registrationId, eventId, idToken, reason } = params;
  const cleanRegId = String(registrationId || "").trim();
  const eventIdStr = String(eventId || "").trim();
  if (!isSafeDocId(cleanRegId) || !isSafeDocId(eventIdStr)) {
    return { success: false, error: "Invalid registrationId or eventId." };
  }
  if (!idToken?.trim()) {
    return { success: false, error: "Authentication required." };
  }

  const verified = await verifyFirebaseIdToken(idToken.trim());
  if (!verified.valid || !verified.uid || !verified.email || !verified.emailVerified) {
    return { success: false, error: "Invalid, expired, or unverified session." };
  }

  const callerUid = verified.uid;
  const callerEmail = verified.email.toLowerCase().trim();
  const serviceToken = await getFirestoreServiceToken();

  const regMeta = await getFirestoreDocWithMeta("event_registrations", cleanRegId, serviceToken);
  if (!regMeta.data || !regMeta.updateTime) {
    return { success: false, error: "Registration not found." };
  }
  const reg = normalizeRegistrationDoc(regMeta.data, cleanRegId);

  if (String(reg.event_id) !== eventIdStr) {
    return { success: false, error: "Registration does not belong to this event." };
  }

  const regEmail = (reg.member_email || "").toLowerCase().trim();
  if (reg.member_id !== callerUid && regEmail !== callerEmail) {
    return { success: false, error: "Unauthorized: You can only cancel your own registration." };
  }

  const currentStatus = (reg.status || "").toLowerCase().trim();
  const paymentStatus = String(reg.payment_status ?? "")
    .toLowerCase()
    .trim();
  if (
    ["paid", "success"].includes(paymentStatus) ||
    currentStatus === "paid_and_registered" ||
    currentStatus === "paid_waitlisted" ||
    currentStatus === "attended" ||
    reg.is_checked_in
  ) {
    return {
      success: false,
      error:
        "Paid or attended registrations cannot be self-cancelled. Please submit a refund request or contact organizers.",
    };
  }
  if (currentStatus === "canceled" || currentStatus === "cancelled" || currentStatus === "rejected") {
    return { success: false, error: "This registration has already been cancelled or closed." };
  }
  const deliveryPaymentStatus = String(reg.delivery_request?.payment_status ?? "")
    .toLowerCase()
    .trim();
  const deliveryStatus = String(reg.delivery_request?.status ?? "")
    .toLowerCase()
    .trim();
  if (deliveryPaymentStatus === "paid" || ["pending_review", "approved", "delivered"].includes(deliveryStatus)) {
    return {
      success: false,
      error:
        "Registrations with an active or paid merchandise delivery request cannot be self-cancelled. Please contact organizers.",
    };
  }

  const now = new Date().toISOString();
  const existingLogs = Array.isArray(reg.status_logs) ? reg.status_logs : [];
  const cancelLog: RegistrationStatusLog = {
    id: `log_${Date.now()}_cancel`,
    status: "canceled",
    previous_status: reg.status,
    changed_at: now,
    changed_by_id: callerUid,
    changed_by_name: reg.member_name || callerEmail,
    changed_by_email: callerEmail,
    notes: (typeof reason === "string" ? reason.trim().slice(0, 1000) : "") || "Registration cancelled by attendee.",
  };

  const regCommit = await commitFirestoreDocIfMatch(
    "event_registrations",
    cleanRegId,
    sanitizeForFirestore({
      status: "canceled",
      status_logs: [...existingLogs, cancelLog],
      updated_at: now,
    }),
    regMeta.updateTime,
    true,
    serviceToken,
  );
  if (!regCommit.ok) {
    return {
      success: false,
      error: regCommit.conflict
        ? "This registration was modified concurrently. Please refresh and try again."
        : "Failed to cancel registration.",
    };
  }

  // Delete unredeemed bundle friend vouchers (times_used === 0)
  try {
    const voucherDocs = await getVouchersByRegistrationIdServer(cleanRegId, serviceToken);
    const seenCodes = new Set<string>();
    for (const v of voucherDocs) {
      const code = v.code?.trim().toUpperCase();
      if (!code) continue;
      seenCodes.add(code);
      if ((v.times_used ?? 0) === 0) {
        await deleteFirestoreDoc("event_vouchers", `${eventIdStr}_${code}`, serviceToken);
      }
    }
    if (Array.isArray(reg.bundle_vouchers)) {
      for (const bv of reg.bundle_vouchers) {
        const code = bv.code?.trim().toUpperCase();
        if (!code || seenCodes.has(code)) continue;
        const vDocId = `${eventIdStr}_${code}`;
        const vData = await getFirestoreDoc("event_vouchers", vDocId, serviceToken);
        if (vData && ((vData.times_used as number | undefined) ?? 0) === 0) {
          await deleteFirestoreDoc("event_vouchers", vDocId, serviceToken);
        }
      }
    }
  } catch (vDelErr) {
    console.warn("[cancelMemberRegistrationServerAction] Failed deleting unredeemed bundle vouchers:", vDelErr);
  }

  // Revert redeemed voucher usage & purchaser bundle_vouchers
  const redeemedCode = reg.voucher_code?.trim().toUpperCase();
  if (redeemedCode) {
    try {
      await revertRedeemedVoucherWithCas(eventIdStr, redeemedCode, reg, now, serviceToken);
    } catch (vRevErr) {
      console.warn("[cancelMemberRegistrationServerAction] Failed reverting redeemed voucher:", vRevErr);
    }
  }

  // Recalculate event capacity counters
  try {
    await recalculateEventCapacityInternal(eventIdStr, serviceToken);
  } catch (capErr) {
    console.warn("[cancelMemberRegistrationServerAction] Failed recalculating capacity counters:", capErr);
  }

  try {
    await Promise.all([
      revalidateDashboardPath(`/dashboard/events/${eventIdStr}`),
      revalidateDashboardPath("/dashboard/events"),
      revalidateDashboardPath("/dashboard/member"),
      revalidateDashboardPath("/dashboard/member/my-events"),
      revalidateDashboardPath(`/dashboard/member/events/${eventIdStr}`),
      revalidateDashboardPath(`/events/${eventIdStr}`),
    ]);
  } catch {
    // Ignore revalidation errors in edge contexts
  }

  return { success: true };
}

/**
 * Recalculates event capacity and stock counters via service token.
 * Allowed for team members (Executive, Core Team, Check-in Staff) OR verified members who have a registration on `eventId`.
 */
export async function recalculateEventCapacityServerAction(params: {
  eventId: string;
  idToken?: string;
}): Promise<RecalculateEventCapacityResult> {
  const eventIdStr = String(params.eventId || "").trim();
  if (!isSafeDocId(eventIdStr)) {
    return { success: false, error: "Invalid eventId." };
  }

  const isTeam = await isAuthorizedTeamSession();
  const serviceToken = await getFirestoreServiceToken();

  if (!isTeam) {
    const authToken = await resolveOptionalCookieToken(params.idToken);
    if (!authToken) {
      return { success: false, error: "Authentication required." };
    }
    const verified = await verifyFirebaseIdToken(authToken);
    if (!verified.valid || !verified.uid || !verified.email || !verified.emailVerified) {
      return { success: false, error: "Invalid, expired, or unverified session." };
    }

    const directReg = await getFirestoreDoc("event_registrations", `${eventIdStr}_${verified.uid}`, serviceToken);
    let hasReg = Boolean(directReg);
    if (!hasReg) {
      const matchedRegs = await queryFirestoreDocs<Record<string, unknown>>(
        "event_registrations",
        [
          { fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: eventIdStr } } },
          { fieldFilter: { field: { fieldPath: "member_id" }, op: "EQUAL", value: { stringValue: verified.uid } } },
        ],
        1,
        serviceToken,
      );
      hasReg = matchedRegs.length > 0;
    }

    if (!hasReg) {
      return { success: false, error: "Unauthorized: Registration on this event or team session required." };
    }
  }

  const updated = await recalculateEventCapacityInternal(eventIdStr, serviceToken);
  if (!updated) {
    return { success: false, error: "Event not found." };
  }

  return { success: true, ...updated };
}

/**
 * Deletes an unpaid, non-attended registration owned by the authenticated verified member.
 * Reverts any redeemed voucher usage, deletes unredeemed bundle friend vouchers (`times_used === 0`),
 * deletes `event_registrations/{registrationId}`, and recalculates event capacity counters via service token.
 */
export async function deleteMemberRegistrationServerAction(params: {
  registrationId: string;
  eventId: string;
  idToken: string;
}): Promise<{ success: boolean; error?: string }> {
  const registrationId = String(params.registrationId || "").trim();
  const eventIdStr = String(params.eventId || "").trim();
  if (!isSafeDocId(registrationId) || !isSafeDocId(eventIdStr) || !params.idToken?.trim()) {
    return { success: false, error: "Valid registrationId, eventId, and idToken are required." };
  }

  const verified = await verifyFirebaseIdToken(params.idToken.trim());
  if (!verified.valid || !verified.uid || !verified.email || !verified.emailVerified) {
    return { success: false, error: "A verified Google account session is required." };
  }

  const serviceToken = await getFirestoreServiceToken();
  const regMeta = await getFirestoreDocWithMeta("event_registrations", registrationId, serviceToken);
  if (!regMeta.data || !regMeta.updateTime) {
    return { success: true };
  }

  const reg = normalizeRegistrationDoc(regMeta.data, registrationId);
  if (String(reg.event_id) !== eventIdStr) {
    return { success: false, error: "Registration does not belong to this event." };
  }

  const callerEmail = verified.email.toLowerCase().trim();
  const regEmail = (reg.member_email || "").toLowerCase().trim();
  const isOwner = reg.member_id === verified.uid || (Boolean(regEmail) && regEmail === callerEmail);
  if (!isOwner) {
    return { success: false, error: "You can only delete your own registration." };
  }

  const regStatus = (reg.status || "").toLowerCase().trim();
  const paymentStatus = String(reg.payment_status ?? "")
    .toLowerCase()
    .trim();
  if (
    regStatus === "attended" ||
    reg.is_checked_in === true ||
    regStatus === "paid_and_registered" ||
    regStatus === "paid_waitlisted" ||
    ["paid", "success"].includes(paymentStatus)
  ) {
    return {
      success: false,
      error:
        "Paid or checked-in registrations cannot be deleted directly. Please request a refund or contact organizers.",
    };
  }
  const deliveryPaymentStatus = String(reg.delivery_request?.payment_status ?? "")
    .toLowerCase()
    .trim();
  const deliveryStatus = String(reg.delivery_request?.status ?? "")
    .toLowerCase()
    .trim();
  if (deliveryPaymentStatus === "paid" || ["pending_review", "approved", "delivered"].includes(deliveryStatus)) {
    return {
      success: false,
      error:
        "Registrations with an active or paid merchandise delivery request cannot be deleted. Please contact organizers.",
    };
  }

  const now = new Date().toISOString();
  const wasAlreadyVoid = regStatus === "rejected" || regStatus === "canceled" || regStatus === "cancelled";

  // Atomically claim non-void registrations before deleting to prevent concurrent double-revert races
  if (!wasAlreadyVoid) {
    const claim = await commitFirestoreDocIfMatch(
      "event_registrations",
      registrationId,
      { status: "canceled", updated_at: now },
      regMeta.updateTime,
      true,
      serviceToken,
    );
    if (!claim.ok) {
      return {
        success: false,
        error: claim.conflict
          ? "This registration was modified concurrently. Please refresh and try again."
          : "Failed to delete registration record.",
      };
    }
  }

  // 1. Delete registration doc so subsequent capacity recalculation excludes it
  const deleted = await deleteFirestoreDoc("event_registrations", registrationId, serviceToken);
  if (!deleted) {
    return { success: false, error: "Failed to delete registration record." };
  }

  // 2. Delete unredeemed bundle friend vouchers (times_used === 0)
  try {
    const voucherDocs = await getVouchersByRegistrationIdServer(registrationId, serviceToken);
    const seenCodes = new Set<string>();
    for (const v of voucherDocs) {
      const code = v.code?.trim().toUpperCase();
      if (!code) continue;
      seenCodes.add(code);
      if ((v.times_used ?? 0) === 0) {
        await deleteFirestoreDoc("event_vouchers", `${eventIdStr}_${code}`, serviceToken);
      }
    }
    if (Array.isArray(reg.bundle_vouchers)) {
      for (const bv of reg.bundle_vouchers) {
        const code = bv.code?.trim().toUpperCase();
        if (!code || seenCodes.has(code)) continue;
        const vDocId = `${eventIdStr}_${code}`;
        const vData = await getFirestoreDoc("event_vouchers", vDocId, serviceToken);
        if (vData && ((vData.times_used as number | undefined) ?? 0) === 0) {
          await deleteFirestoreDoc("event_vouchers", vDocId, serviceToken);
        }
      }
    }
  } catch (vDelErr) {
    console.warn("[deleteMemberRegistrationServerAction] Failed deleting unredeemed bundle vouchers:", vDelErr);
  }

  // 3. Revert redeemed voucher usage & purchaser bundle_vouchers if registration wasn't already void
  const redeemedCode = reg.voucher_code?.trim().toUpperCase();
  if (redeemedCode && !wasAlreadyVoid) {
    try {
      await revertRedeemedVoucherWithCas(eventIdStr, redeemedCode, reg, now, serviceToken);
    } catch (vRevErr) {
      console.warn("[deleteMemberRegistrationServerAction] Failed reverting redeemed voucher:", vRevErr);
    }
  }

  // 4. Recalculate event capacity counters
  try {
    await recalculateEventCapacityInternal(eventIdStr, serviceToken);
  } catch (capErr) {
    console.warn("[deleteMemberRegistrationServerAction] Failed recalculating capacity counters:", capErr);
  }

  try {
    await Promise.all([
      revalidateDashboardPath(`/dashboard/events/${eventIdStr}`),
      revalidateDashboardPath("/dashboard/events"),
      revalidateDashboardPath("/dashboard/member"),
      revalidateDashboardPath("/dashboard/member/my-events"),
      revalidateDashboardPath(`/dashboard/member/events/${eventIdStr}`),
      revalidateDashboardPath(`/events/${eventIdStr}`),
    ]);
  } catch {
    // Ignore revalidation errors in edge contexts
  }

  return { success: true };
}

// ── Public / Member Event Read Proxy (closes F-02) ─────────────────────────

const CONFIRMED_REGISTRATION_STATUSES = new Set([
  "approved",
  "confirmed",
  "checked_in",
  "attended",
  "paid_and_registered",
]);

const INACTIVE_REGISTRATION_STATUSES = new Set(["canceled", "cancelled", "rejected", "expired", "failed"]);

function isRestrictedEvent(event: FirestoreEvent): boolean {
  return (
    String(event.status ?? "").toLowerCase() === "draft" ||
    event.is_hidden === true ||
    (event as { hidden?: boolean }).hidden === true ||
    event.is_test === true
  );
}

/**
 * Returns a sanitized event document for unauthenticated or non-executive clients.
 * Draft/hidden/test events are only visible to team members or active registrants.
 * Virtual venue links are only included for team members or confirmed registrants.
 * Operational printer config is only included for team members; full secrets require executive organizers.
 */
export async function getPublicEventByIdServerAction(
  eventId: string,
  idToken?: string,
): Promise<FirestoreEvent | null> {
  const eventIdStr = String(eventId ?? "").trim();
  if (!isSafeDocId(eventIdStr)) return null;

  try {
    const isExecutive = await isAuthorizedExecutiveOrganizerSession();
    const isTeam = isExecutive || (await isAuthorizedTeamSession());
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const rawEvent = await getFirestoreDoc("events", eventIdStr, serviceToken);
    if (!rawEvent) return null;

    const event = normalizeEventDoc(rawEvent, eventIdStr);
    if (isExecutive) {
      return event;
    }
    if (isTeam) {
      return sanitizePublicEventForClient(event, {
        includeVirtualLinks: true,
        includeOperationalConfig: true,
      });
    }

    let hasAnyRegistration = false;
    let isConfirmedRegistrant = false;

    if (idToken) {
      const verified = await verifyFirebaseIdToken(idToken);
      if (verified?.valid && verified.uid && verified.emailVerified) {
        const eventFilter = {
          fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: eventIdStr } },
        };
        const regsByUid = await queryFirestoreDocs<{ status?: string }>(
          "event_registrations",
          [
            eventFilter,
            { fieldFilter: { field: { fieldPath: "member_id" }, op: "EQUAL", value: { stringValue: verified.uid } } },
          ],
          5,
          serviceToken,
        );
        let matchedRegs = regsByUid;
        if (matchedRegs.length === 0 && verified.email) {
          matchedRegs = await queryFirestoreDocs<{ status?: string }>(
            "event_registrations",
            [
              eventFilter,
              {
                fieldFilter: {
                  field: { fieldPath: "member_email" },
                  op: "EQUAL",
                  value: { stringValue: verified.email.toLowerCase() },
                },
              },
            ],
            5,
            serviceToken,
          );
        }
        hasAnyRegistration = matchedRegs.some(
          (r) =>
            !INACTIVE_REGISTRATION_STATUSES.has(
              String(r.status ?? "")
                .toLowerCase()
                .trim(),
            ),
        );
        isConfirmedRegistrant = matchedRegs.some((r) =>
          CONFIRMED_REGISTRATION_STATUSES.has(
            String(r.status ?? "")
              .toLowerCase()
              .trim(),
          ),
        );
      }
    }

    if (isRestrictedEvent(event) && !hasAnyRegistration) {
      return null;
    }

    return sanitizePublicEventForClient(event, {
      includeVirtualLinks: isConfirmedRegistrant,
      includeOperationalConfig: false,
    });
  } catch (err) {
    console.error(`[getPublicEventByIdServerAction] error for ${eventIdStr}:`, err);
    return null;
  }
}

/**
 * Returns events scoped by caller privilege:
 * - Executive organizers receive full events (including draft/hidden/test).
 * - Other team roles receive all events sanitized with virtual links and operational config.
 * - Public/member callers receive published, non-hidden, non-test sanitized events.
 */
export async function getPublicEventsListServerAction(maxResults = 100): Promise<FirestoreEvent[]> {
  try {
    const safeLimit = Math.min(Math.max(1, Math.floor(maxResults || 100)), 250);
    const isExecutive = await isAuthorizedExecutiveOrganizerSession();
    const isTeam = isExecutive || (await isAuthorizedTeamSession());
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const rawDocs = await queryFirestoreDocs<Record<string, unknown>>("events", undefined, 250, serviceToken);
    const normalized = rawDocs.map((doc) => normalizeEventDoc(doc, String(doc.id ?? ""))).filter((e) => Boolean(e.id));

    const scoped = isExecutive
      ? normalized
      : isTeam
        ? normalized.map((e) =>
            sanitizePublicEventForClient(e, {
              includeVirtualLinks: true,
              includeOperationalConfig: true,
            }),
          )
        : normalized
            .filter((e) => !isRestrictedEvent(e))
            .map((e) =>
              sanitizePublicEventForClient(e, {
                includeVirtualLinks: false,
                includeOperationalConfig: false,
              }),
            );

    return scoped
      .sort((a, b) => {
        const timeA = a.start_date ? Date.parse(a.start_date) : 0;
        const timeB = b.start_date ? Date.parse(b.start_date) : 0;
        return timeB - timeA;
      })
      .slice(0, safeLimit);
  } catch (err) {
    console.error("[getPublicEventsListServerAction] error:", err);
    return [];
  }
}

// ── Server-Enforced Merchandise Delivery & Refund Actions (closes F-03) ────

function isRegistrationOwnedByUser(reg: FirestoreRegistration, user: { id: string; email?: string | null }): boolean {
  if (reg.member_id && reg.member_id === user.id) return true;
  if (user.email && reg.member_email && reg.member_email.toLowerCase() === user.email.toLowerCase()) {
    return true;
  }
  return false;
}

export interface SubmitMerchandiseDeliveryServerInput {
  registrationId: string;
  eventId: string;
  recipientName: string;
  recipientPhone: string;
  shippingAddress: string;
  city: string;
  postalCode: string;
  notes?: string;
  mapsUrl?: string;
  latitude?: number;
  longitude?: number;
  customerEmail: string;
  eventTitle?: string;
  eventPictureUrl?: string;
  items?: SelectedMerchandiseOrder[];
}

export async function submitMerchandiseDeliveryRequestServerAction(
  input: SubmitMerchandiseDeliveryServerInput,
  idToken: string,
): Promise<
  | {
      success: true;
      deliveryRequest: MerchandiseDeliveryRequest;
      paymentUrl?: string;
      invoiceNumber?: string;
      paymentEnvironment: "production" | "sandbox";
      error?: undefined;
    }
  | { success: false; error: string }
> {
  try {
    if (!idToken) {
      return { success: false, error: "Authentication required. Please sign in again." };
    }
    const verifiedUser = await verifyFirebaseIdToken(idToken);
    if (!verifiedUser?.valid || !verifiedUser.uid || !verifiedUser.emailVerified) {
      return { success: false, error: "Please verify your email address before requesting merchandise delivery." };
    }

    const registrationId = String(input.registrationId ?? "").trim();
    const eventId = String(input.eventId ?? "").trim();
    if (!isSafeDocId(registrationId) || !isSafeDocId(eventId)) {
      return { success: false, error: "Valid Registration ID and Event ID are required." };
    }

    const recipientName = String(input.recipientName ?? "").trim();
    const recipientPhone = String(input.recipientPhone ?? "").trim();
    const shippingAddress = String(input.shippingAddress ?? "").trim();
    const city = String(input.city ?? "").trim();
    const postalCode = String(input.postalCode ?? "").trim();
    const notes = typeof input.notes === "string" ? input.notes.trim() : "";

    if (!recipientName || recipientName.length > 150) {
      return { success: false, error: "Recipient name must be between 1 and 150 characters." };
    }
    if (!recipientPhone || recipientPhone.length > 40) {
      return { success: false, error: "Recipient phone number must be between 1 and 40 characters." };
    }
    if (!shippingAddress || shippingAddress.length > 500) {
      return { success: false, error: "Shipping address must be between 1 and 500 characters." };
    }
    if (!city || city.length > 120) {
      return { success: false, error: "City must be between 1 and 120 characters." };
    }
    if (!postalCode || postalCode.length > 20) {
      return { success: false, error: "Postal code must be between 1 and 20 characters." };
    }
    if (notes.length > 1000) {
      return { success: false, error: "Delivery notes must be 1000 characters or fewer." };
    }
    if (
      input.latitude !== undefined &&
      (typeof input.latitude !== "number" ||
        !Number.isFinite(input.latitude) ||
        input.latitude < -90 ||
        input.latitude > 90)
    ) {
      return { success: false, error: "Invalid latitude coordinate." };
    }
    if (
      input.longitude !== undefined &&
      (typeof input.longitude !== "number" ||
        !Number.isFinite(input.longitude) ||
        input.longitude < -180 ||
        input.longitude > 180)
    ) {
      return { success: false, error: "Invalid longitude coordinate." };
    }

    const serviceToken = await getFirestoreServiceToken();
    const [rawEvent, regMeta] = await Promise.all([
      getFirestoreDoc("events", eventId, serviceToken),
      getFirestoreDocWithMeta("event_registrations", registrationId, serviceToken),
    ]);
    const rawReg = regMeta.data;
    if (!rawReg || !regMeta.updateTime) {
      return { success: false, error: "Registration not found." };
    }
    const reg = normalizeRegistrationDoc(rawReg, registrationId);
    if (String(reg.event_id) !== eventId) {
      return { success: false, error: "Registration does not belong to this event." };
    }
    if (!isRegistrationOwnedByUser(reg, { id: verifiedUser.uid, email: verifiedUser.email })) {
      return { success: false, error: "Unauthorized: You can only request delivery for your own registration." };
    }

    const regStatus = String(reg.status ?? "")
      .toLowerCase()
      .trim();
    if (!["approved", "paid_and_registered", "registered", "attended"].includes(regStatus)) {
      return { success: false, error: "Only confirmed registrations are eligible for merchandise delivery." };
    }
    if ((reg.payment_amount ?? 0) > 0) {
      const isPaid =
        regStatus === "paid_and_registered" ||
        String(reg.payment_status ?? "")
          .toLowerCase()
          .trim() === "paid" ||
        Boolean(reg.paid_at);
      if (!isPaid) {
        return { success: false, error: "Complete payment before requesting merchandise delivery." };
      }
    }

    if (
      reg.delivery_request &&
      (["pending_review", "approved", "delivered"].includes(
        String(reg.delivery_request.status ?? "")
          .toLowerCase()
          .trim(),
      ) ||
        String(reg.delivery_request.payment_status ?? "")
          .toLowerCase()
          .trim() === "paid")
    ) {
      return {
        success: false,
        error: "An active or paid delivery request already exists for this registration.",
      };
    }

    const hasMerchandise = Array.isArray(reg.selected_merchandise) && reg.selected_merchandise.length > 0;
    if (!hasMerchandise) {
      return { success: false, error: "No eligible merchandise found on this registration." };
    }
    if (reg.is_merchandise_collected) {
      return { success: false, error: "Merchandise has already been collected." };
    }

    const eventDoc = rawEvent ? normalizeEventDoc(rawEvent, eventId) : null;
    if (!eventDoc?.merchandise_refund_delivery_enabled) {
      return { success: false, error: "Merchandise refund and delivery are not enabled for this event." };
    }
    const configuredEnv = eventDoc?.merchandise_delivery_payment_environment ?? eventDoc?.payment_environment;
    const isSandbox = configuredEnv === "sandbox" || (!configuredEnv && Boolean(eventDoc?.is_test));
    const deliveryPaymentEnv: "production" | "sandbox" = isSandbox ? "sandbox" : "production";
    const isProduction = !isSandbox;
    const deliveryFee =
      typeof eventDoc?.merchandise_delivery_fee === "number" && eventDoc.merchandise_delivery_fee >= 0
        ? eventDoc.merchandise_delivery_fee
        : 50000;

    // Fee is waived (Rp 0) strictly based on authoritative server-side attendance state
    const isCheckedInAttendee = Boolean(reg.is_checked_in) || reg.status === "attended";
    const effectiveFee = isCheckedInAttendee ? 0 : deliveryFee;

    // Restrict requested items strictly to merchandise already purchased on this registration
    const regMerchById = new Map<string, SelectedMerchandiseOrder>();
    for (const m of reg.selected_merchandise ?? []) {
      if (m.id) regMerchById.set(m.id, m);
      if (m.merchandise_id) regMerchById.set(m.merchandise_id, m);
    }
    const eventMerchandise = Array.isArray(eventDoc?.merchandise) ? eventDoc.merchandise : [];
    const unsafeKeys = new Set(["__proto__", "constructor", "prototype"]);
    const normalizeVarEntries = (raw: unknown): Record<string, string> => {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
        if (unsafeKeys.has(k) || typeof v !== "string") continue;
        out[k.trim()] = v.trim();
      }
      return out;
    };
    const varsEqual = (a: Record<string, string>, b: Record<string, string>) => {
      const ea = Object.entries(a).sort(([ka], [kb]) => ka.localeCompare(kb));
      const eb = Object.entries(b).sort(([ka], [kb]) => ka.localeCompare(kb));
      return ea.length === eb.length && ea.every(([k, v], i) => eb[i]?.[0] === k && eb[i]?.[1] === v);
    };

    let finalItems: SelectedMerchandiseOrder[] | undefined = reg.selected_merchandise;
    if (Array.isArray(input.items) && input.items.length > 0) {
      const validated: SelectedMerchandiseOrder[] = [];
      const requestedQtyByRegKey = new Map<string, number>();
      for (const item of input.items) {
        const itemKey = item.merchandise_id || item.id;
        const regItem = regMerchById.get(itemKey) ?? regMerchById.get(item.id);
        if (!regItem) {
          return {
            success: false,
            error: "Selected merchandise item does not belong to this registration.",
          };
        }
        const rawQty = Number(item.quantity ?? 1);
        const maxQty = Math.max(1, Math.floor(Number(regItem.quantity) || 1));
        if (!Number.isFinite(rawQty) || rawQty < 1 || !Number.isInteger(rawQty)) {
          return { success: false, error: "Invalid merchandise item quantity." };
        }
        const regKey = regItem.id || regItem.merchandise_id || itemKey;
        const nextTotal = (requestedQtyByRegKey.get(regKey) ?? 0) + rawQty;
        if (nextTotal > maxQty) {
          return {
            success: false,
            error: `Requested quantity for "${regItem.name}" exceeds the purchased quantity (${maxQty}).`,
          };
        }
        requestedQtyByRegKey.set(regKey, nextTotal);

        let chosenVariations = regItem.selected_variations;
        if (item.selected_variations !== undefined && item.selected_variations !== null) {
          if (typeof item.selected_variations !== "object" || Array.isArray(item.selected_variations)) {
            return { success: false, error: "Invalid merchandise variation selection." };
          }
          const prevVars = normalizeVarEntries(regItem.selected_variations);
          const nextRawEntries = Object.entries(item.selected_variations as Record<string, unknown>);
          if (nextRawEntries.length > 10) {
            return { success: false, error: "Too many variation keys provided." };
          }
          const nextVars = normalizeVarEntries(item.selected_variations);
          if (!varsEqual(prevVars, nextVars)) {
            const merch = eventMerchandise.find((m) => m.id === (regItem.merchandise_id || regItem.id));
            if (!merch || !Array.isArray(merch.variations) || merch.variations.length === 0) {
              return { success: false, error: `Merchandise item "${regItem.name}" does not allow variation changes.` };
            }
            const canonical: Record<string, string> = {};
            for (const [rawKey, rawVal] of nextRawEntries) {
              if (unsafeKeys.has(rawKey)) continue;
              const key = rawKey.trim();
              if (!key || key.length > 100 || typeof rawVal !== "string") {
                return { success: false, error: "Invalid merchandise variation selection." };
              }
              const val = rawVal.trim();
              if (!val || val.length > 100) {
                return { success: false, error: "Invalid merchandise variation selection." };
              }
              const matchingVar = merch.variations.find((v) => v.name.toLowerCase().trim() === key.toLowerCase());
              if (!matchingVar) {
                return { success: false, error: `Unknown variation "${key}" for "${regItem.name}".` };
              }
              const matchedOpt = Array.isArray(matchingVar.options)
                ? matchingVar.options.find((opt) => opt === val || opt.toLowerCase().trim() === val.toLowerCase())
                : undefined;
              if (!matchedOpt) {
                return { success: false, error: `Invalid option "${val}" for ${matchingVar.name} (${regItem.name}).` };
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
              if (optPrice !== undefined && optPrice > (typeof regItem.price === "number" ? regItem.price : 0)) {
                return {
                  success: false,
                  error: `Cannot switch "${regItem.name}" to ${matchingVar.name} "${matchedOpt}" because its price exceeds the purchased price.`,
                };
              }
              canonical[matchingVar.name] = matchedOpt;
            }
            chosenVariations = Object.keys(canonical).length > 0 ? canonical : undefined;
          }
        }

        validated.push({
          ...regItem,
          id: regItem.id,
          merchandise_id: regItem.merchandise_id || regItem.id,
          name: regItem.name,
          price: typeof regItem.price === "number" ? regItem.price : 0,
          quantity: rawQty,
          ...(chosenVariations ? { selected_variations: chosenVariations } : {}),
        });
      }
      finalItems = validated;
    }

    let safeMapsUrl: string | undefined;
    if (typeof input.mapsUrl === "string" && input.mapsUrl.trim().length > 0) {
      safeMapsUrl = isSafeHttpUrl(input.mapsUrl, 3000);
      if (!safeMapsUrl) {
        return { success: false, error: "Invalid Google Maps URL." };
      }
    }

    let payResult: {
      success: boolean;
      paymentUrl?: string;
      invoiceNumber?: string;
      requestId?: string;
      error?: string;
    } = { success: true };

    if (effectiveFee > 0) {
      const paymentPayload = {
        customer: {
          name: recipientName,
          email: (verifiedUser.email || reg.member_email || input.customerEmail).trim(),
          phone: recipientPhone,
        },
        event: {
          id: eventId,
          title: eventDoc?.title ?? input.eventTitle ?? "GDG Jakarta Event",
          headerEmailUrl:
            eventDoc?.headerEmailUrl?.trim() || eventDoc?.header_email_url?.trim() || DEFAULT_PAYMENT_HEADER_EMAIL_URL,
          paymentDeadlineMinutes:
            eventDoc?.paymentDeadlinesInMinutes ??
            eventDoc?.paymentDeadlineMinutes ??
            eventDoc?.payment_deadline_minutes ??
            1440,
        },
        items: [
          {
            name: "Merchandise Delivery Fee (No-Show Commitment Cutting Fee)",
            quantity: 1,
            price: effectiveFee,
            type: "Fee",
            description: "Distribution delivery cost & non-commitment cutting fee for uncollected event merchandise.",
          },
        ],
        fees: [],
        payment: {
          paymentMethodTypes: ["QRIS"],
          sendEmail: true,
          emailTemplate: eventDoc?.payment_email_template ?? eventDoc?.paymentEmailTemplate ?? "Ticketing",
        },
        referenceId: `DELIV-${registrationId}-${Date.now().toString(36).toUpperCase()}`,
        isProduction,
      };

      try {
        payResult = await generatePaymentLinkInternal(paymentPayload, {
          purpose: "delivery",
          creatorUid: verifiedUser.uid,
          creatorEmail: (verifiedUser.email || reg.member_email || "").toLowerCase().trim(),
          registrationId,
          serviceToken,
          isProductionOverride: isProduction,
        });
      } catch (payErr) {
        console.warn("[submitMerchandiseDeliveryRequestServerAction] Payment generation error:", payErr);
        payResult = {
          success: false,
          error: payErr instanceof Error ? payErr.message : "Payment generation failed",
        };
      }

      if (!payResult.success || !payResult.paymentUrl || !payResult.invoiceNumber) {
        return {
          success: false,
          error: payResult.error || "Failed to generate delivery payment link. Please try again.",
        };
      }
    }

    const now = new Date().toISOString();
    const deliveryRequest: MerchandiseDeliveryRequest = {
      id: `del_${registrationId}_${Date.now()}`,
      status: effectiveFee === 0 ? "pending_review" : "pending_payment",
      recipient_name: recipientName,
      recipient_phone: recipientPhone,
      shipping_address: shippingAddress,
      city,
      postal_code: postalCode,
      ...(notes ? { notes } : {}),
      ...(safeMapsUrl ? { maps_url: safeMapsUrl } : {}),
      ...(typeof input.latitude === "number" && Number.isFinite(input.latitude) ? { latitude: input.latitude } : {}),
      ...(typeof input.longitude === "number" && Number.isFinite(input.longitude)
        ? { longitude: input.longitude }
        : {}),
      requested_at: now,
      fee_amount: effectiveFee,
      payment_status: effectiveFee === 0 ? "paid" : "pending",
      payment_environment: deliveryPaymentEnv,
      ...(payResult.paymentUrl ? { payment_url: payResult.paymentUrl } : {}),
      ...(payResult.invoiceNumber ? { payment_invoice_number: payResult.invoiceNumber } : {}),
      ...(payResult.requestId ? { payment_request_id: payResult.requestId } : {}),
      ...(finalItems ? { items: finalItems } : {}),
      updated_at: now,
    };

    const existingLogs = Array.isArray(reg.status_logs) ? reg.status_logs : [];
    const logEntry: RegistrationStatusLog = {
      id: `log_${Date.now()}_delivery_request_submitted`,
      status: reg.status ?? "approved",
      changed_at: now,
      changed_by_id: verifiedUser.uid,
      changed_by_name: reg.member_name || deliveryRequest.recipient_name,
      ...(verifiedUser.email ? { changed_by_email: verifiedUser.email } : {}),
      notes: `Merchandise delivery requested to ${deliveryRequest.city} (${deliveryRequest.recipient_name}).`,
    };

    const commitRes = await commitFirestoreDocIfMatch(
      "event_registrations",
      registrationId,
      {
        delivery_request: deliveryRequest,
        status_logs: [...existingLogs, logEntry],
        updated_at: now,
      },
      regMeta.updateTime,
      true,
      serviceToken,
    );
    if (!commitRes.ok) {
      return {
        success: false,
        error: commitRes.conflict
          ? "Your registration was modified concurrently. Please refresh and try again."
          : "Failed to save merchandise delivery request.",
      };
    }

    await Promise.all([
      revalidateDashboardPath("/dashboard/member/my-events"),
      revalidateDashboardPath("/dashboard/my-events"),
      revalidateDashboardPath(`/dashboard/events/${eventId}`),
      revalidateDashboardPath(`/dashboard/member/events/${eventId}`),
    ]);

    return {
      success: true,
      deliveryRequest,
      paymentUrl: payResult.paymentUrl,
      invoiceNumber: payResult.invoiceNumber,
      paymentEnvironment: deliveryPaymentEnv,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to submit merchandise delivery request.";
    console.error("[submitMerchandiseDeliveryRequestServerAction] error:", message);
    return { success: false, error: message };
  }
}

export async function confirmMerchandiseDeliveryPaymentServerAction(
  registrationId: string,
  eventId: string,
  idToken: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!idToken) {
      return { success: false, error: "Authentication required. Please sign in again." };
    }
    const verifiedUser = await verifyFirebaseIdToken(idToken);
    if (!verifiedUser?.valid || !verifiedUser.uid || !verifiedUser.emailVerified) {
      return { success: false, error: "Please verify your email address before confirming payment." };
    }

    const cleanRegId = String(registrationId ?? "").trim();
    const cleanEventId = String(eventId ?? "").trim();
    if (!isSafeDocId(cleanRegId) || !isSafeDocId(cleanEventId)) {
      return { success: false, error: "Valid Registration ID and Event ID are required." };
    }

    const serviceToken = await getFirestoreServiceToken();
    const regMeta = await getFirestoreDocWithMeta("event_registrations", cleanRegId, serviceToken);
    if (!regMeta.data || !regMeta.updateTime) {
      return { success: false, error: "Registration not found." };
    }
    const reg = normalizeRegistrationDoc(regMeta.data, cleanRegId);
    if (String(reg.event_id) !== cleanEventId) {
      return { success: false, error: "Registration does not belong to this event." };
    }
    if (!isRegistrationOwnedByUser(reg, { id: verifiedUser.uid, email: verifiedUser.email })) {
      return { success: false, error: "Unauthorized: You can only confirm payment for your own registration." };
    }
    if (!reg.delivery_request) {
      return { success: false, error: "No delivery request found for this registration." };
    }
    const regStatusLower = String(reg.status ?? "")
      .toLowerCase()
      .trim();
    if (["canceled", "cancelled", "rejected", "refunded"].includes(regStatusLower)) {
      return { success: false, error: "Cannot confirm delivery payment for a cancelled or closed registration." };
    }

    if (
      String(reg.delivery_request.payment_status ?? "")
        .toLowerCase()
        .trim() === "paid" &&
      ["pending_review", "approved", "delivered"].includes(
        String(reg.delivery_request.status ?? "")
          .toLowerCase()
          .trim(),
      )
    ) {
      return { success: true };
    }

    const rawFeeAmount = reg.delivery_request.fee_amount ?? 0;
    if (typeof rawFeeAmount !== "number" || !Number.isFinite(rawFeeAmount) || rawFeeAmount < 0) {
      return { success: false, error: "Invalid delivery fee amount. Please contact an organizer." };
    }
    const feeAmount = rawFeeAmount;
    const deliveryInvoice = reg.delivery_request.payment_invoice_number?.trim();
    if (feeAmount > 0) {
      if (!deliveryInvoice || !isSafeDocId(deliveryInvoice)) {
        return { success: false, error: "Delivery fee payment invoice is missing. Please contact an organizer." };
      }

      const { getFirestoreDocDetailed } = await import("@/server/firestore-admin");
      const invRes = await getFirestoreDocDetailed("payment_invoices", deliveryInvoice, serviceToken);
      if (!invRes.ok) {
        return {
          success: false,
          error: "Unable to verify delivery payment invoice right now. Please try again.",
        };
      }
      const inv = invRes.data;
      if (inv) {
        const invEventId = String(inv.event_id ?? "").trim();
        const invRegId = typeof inv.registration_id === "string" ? inv.registration_id.trim() : "";
        const invPurpose = typeof inv.purpose === "string" ? inv.purpose.trim() : "";
        if (invEventId !== cleanEventId || (invRegId && invRegId !== cleanRegId) || invPurpose !== "delivery") {
          return {
            success: false,
            error: "Delivery fee payment invoice does not match this delivery request. Please contact an organizer.",
          };
        }
      }

      const isProduction = reg.delivery_request.payment_environment !== "sandbox";
      const checkRes = await checkDokuPaymentStatusInternal(
        {
          invoiceNumber: deliveryInvoice,
          isProduction,
          eventId: cleanEventId,
          registrationId: cleanRegId,
          idToken,
        },
        false,
        serviceToken,
        { skipFirestoreWrites: true, expectedPurpose: "delivery" },
      );
      if (
        !checkRes.success ||
        !checkRes.isPaid ||
        checkRes.dokuStatus !== "SUCCESS" ||
        typeof checkRes.amount !== "number" ||
        !Number.isFinite(checkRes.amount) ||
        checkRes.amount < feeAmount
      ) {
        return {
          success: false,
          error: "Delivery fee payment is not yet confirmed for the required amount by the payment gateway.",
        };
      }
    }

    const now = new Date().toISOString();
    const mergedRequest: MerchandiseDeliveryRequest = {
      ...reg.delivery_request,
      status: "pending_review",
      payment_status: "paid",
      paid_at: now,
      updated_at: now,
    };
    const existingLogs = Array.isArray(reg.status_logs) ? reg.status_logs : [];
    const logEntry: RegistrationStatusLog = {
      id: `log_${Date.now()}_delivery_pending_review`,
      status: reg.status,
      changed_at: now,
      changed_by_id: verifiedUser.uid,
      changed_by_name: reg.member_name || reg.delivery_request.recipient_name,
      ...(verifiedUser.email ? { changed_by_email: verifiedUser.email } : {}),
      notes: "Delivery distribution fee confirmed. Awaiting organizer review.",
    };

    const commitRes = await commitFirestoreDocIfMatch(
      "event_registrations",
      cleanRegId,
      {
        delivery_request: mergedRequest,
        status_logs: [...existingLogs, logEntry],
        updated_at: now,
      },
      regMeta.updateTime,
      true,
      serviceToken,
    );
    if (!commitRes.ok) {
      return {
        success: false,
        error: commitRes.conflict
          ? "Your registration was modified concurrently. Please refresh and try again."
          : "Failed to update delivery payment status.",
      };
    }

    await Promise.all([
      revalidateDashboardPath("/dashboard/member/my-events"),
      revalidateDashboardPath("/dashboard/my-events"),
      revalidateDashboardPath(`/dashboard/events/${cleanEventId}`),
      revalidateDashboardPath(`/dashboard/member/events/${cleanEventId}`),
    ]);

    return { success: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to confirm payment.";
    console.error("[confirmMerchandiseDeliveryPaymentServerAction] error:", message);
    return { success: false, error: message };
  }
}

export interface SubmitRefundRequestServerInput {
  registrationId: string;
  eventId: string;
  bankName: string;
  bankAccountName: string;
  bankAccountNumber: string;
  cancellationReason: string;
  proofMediaUrl?: string;
  proofMediaName?: string;
  refundAmount?: number;
  isResubmission?: boolean;
  refundRequestId?: string;
  requestedAt?: string;
  refundType?: RefundType;
  merchandiseItems?: SelectedMerchandiseOrder[];
}

export async function submitRefundRequestServerAction(
  input: SubmitRefundRequestServerInput,
  idToken: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!idToken) {
      return { success: false, error: "Authentication required. Please sign in again." };
    }
    const verifiedUser = await verifyFirebaseIdToken(idToken);
    if (!verifiedUser?.valid || !verifiedUser.uid || !verifiedUser.emailVerified) {
      return { success: false, error: "Please verify your email address before submitting a refund request." };
    }

    const registrationId = String(input.registrationId ?? "").trim();
    const eventId = String(input.eventId ?? "").trim();
    if (!isSafeDocId(registrationId) || !isSafeDocId(eventId)) {
      return { success: false, error: "Valid Registration ID and Event ID are required." };
    }

    const bankName = String(input.bankName ?? "").trim();
    const bankAccountName = String(input.bankAccountName ?? "").trim();
    const bankAccountNumber = String(input.bankAccountNumber ?? "").trim();
    const cancellationReason = String(input.cancellationReason ?? "").trim();
    const proofMediaName = typeof input.proofMediaName === "string" ? input.proofMediaName.trim() : "";

    if (bankName.length > 100) {
      return { success: false, error: "Bank name must be 100 characters or fewer." };
    }
    if (bankAccountName.length > 150) {
      return { success: false, error: "Account holder name must be 150 characters or fewer." };
    }
    if (bankAccountNumber.length > 60) {
      return { success: false, error: "Bank account number must be 60 characters or fewer." };
    }
    if (cancellationReason.length > 2000) {
      return { success: false, error: "Cancellation reason must be 2000 characters or fewer." };
    }
    if (proofMediaName.length > 255) {
      return { success: false, error: "Proof media filename must be 255 characters or fewer." };
    }

    const serviceToken = await getFirestoreServiceToken();
    const [rawEvent, regMeta] = await Promise.all([
      getFirestoreDoc("events", eventId, serviceToken),
      getFirestoreDocWithMeta("event_registrations", registrationId, serviceToken),
    ]);
    const rawReg = regMeta.data;
    if (!rawReg || !regMeta.updateTime) {
      return { success: false, error: "Registration not found." };
    }
    const reg = normalizeRegistrationDoc(rawReg, registrationId);
    if (String(reg.event_id) !== eventId) {
      return { success: false, error: "Registration does not belong to this event." };
    }
    if (!isRegistrationOwnedByUser(reg, { id: verifiedUser.uid, email: verifiedUser.email })) {
      return { success: false, error: "Unauthorized: You can only submit a refund request for your own registration." };
    }

    const eventDoc = rawEvent ? normalizeEventDoc(rawEvent, eventId) : null;
    const refundType: RefundType = input.refundType === "merchandise" ? "merchandise" : "ticket_deposit";
    if (
      String(reg.status ?? "")
        .toLowerCase()
        .trim() === "refunded" ||
      String(reg.payment_status ?? "")
        .toLowerCase()
        .trim() === "refunded"
    ) {
      return { success: false, error: "This registration has already been refunded." };
    }
    const isPaid =
      reg.status === "paid_and_registered" ||
      String(reg.payment_status).toLowerCase() === "paid" ||
      Boolean(reg.paid_at);

    if (!isPaid) {
      return { success: false, error: "Only paid registrations are eligible for a refund." };
    }

    if (refundType === "merchandise") {
      if (!eventDoc?.merchandise_refund_delivery_enabled) {
        return { success: false, error: "Merchandise refund and delivery are not enabled for this event." };
      }
      if (!hasUncollectedMerchandise(reg, eventDoc)) {
        return { success: false, error: "No uncollected merchandise is eligible for refund on this registration." };
      }
    } else {
      if (!eventDoc?.refund_enabled) {
        return { success: false, error: "Refunds are not enabled for this event." };
      }
      const cutoff = getEventRefundCutoff(eventDoc);
      if (cutoff.isExpired) {
        return { success: false, error: cutoff.deadlineDescription || "The refund window has closed." };
      }
    }

    const existingRequest = reg.refund_request;
    if (existingRequest && existingRequest.status === "refund_completed") {
      return { success: false, error: "Refund has already been completed for this registration." };
    }

    // Compute authoritative refund amount server-side — never trust client-provided refundAmount
    const authoritativeAmount =
      refundType === "merchandise"
        ? getRegistrationMerchandiseRefundAmount(reg, eventDoc)
        : getRegistrationRefundAmount(reg, eventDoc);

    if (authoritativeAmount <= 0) {
      return { success: false, error: "No refundable amount found for this registration." };
    }

    let safeProofMediaUrl: string | undefined;
    if (typeof input.proofMediaUrl === "string" && input.proofMediaUrl.trim().length > 0) {
      safeProofMediaUrl = isSafeHttpUrl(input.proofMediaUrl, 3000);
      if (!safeProofMediaUrl) {
        return { success: false, error: "Invalid proof media URL." };
      }
    }

    const now = new Date().toISOString();
    const refundRequest: RefundRequest = {
      id: existingRequest?.id || `ref_${registrationId}_${Date.now()}`,
      status: "waiting_for_approval",
      refund_type: refundType,
      ...(refundType === "merchandise" && Array.isArray(reg.selected_merchandise)
        ? { merchandise_items: reg.selected_merchandise }
        : {}),
      bank_name: bankName,
      bank_account_name: bankAccountName,
      bank_account_number: bankAccountNumber,
      cancellation_reason: cancellationReason,
      ...(safeProofMediaUrl ? { proof_media_url: safeProofMediaUrl } : {}),
      ...(proofMediaName ? { proof_media_name: proofMediaName } : {}),
      refund_amount: authoritativeAmount,
      requested_at: existingRequest?.requested_at || now,
      ...(input.isResubmission ? { resubmitted_at: now } : {}),
      updated_at: now,
    };

    const existingLogs = Array.isArray(reg.status_logs) ? reg.status_logs : [];
    const logEntry: RegistrationStatusLog = {
      id: `log_${Date.now()}_refund_requested`,
      status: reg.status,
      changed_at: now,
      changed_by_id: verifiedUser.uid,
      changed_by_name: reg.member_name || bankAccountName,
      ...(verifiedUser.email ? { changed_by_email: verifiedUser.email } : {}),
      notes: input.isResubmission
        ? `Refund request resubmitted (${refundType === "merchandise" ? "Merchandise" : "Ticket deposit"}).`
        : `Refund request submitted (${refundType === "merchandise" ? "Merchandise" : "Ticket deposit"}).`,
    };

    const commitRes = await commitFirestoreDocIfMatch(
      "event_registrations",
      registrationId,
      {
        refund_request: refundRequest,
        status_logs: [...existingLogs, logEntry],
        updated_at: now,
      },
      regMeta.updateTime,
      true,
      serviceToken,
    );
    if (!commitRes.ok) {
      return {
        success: false,
        error: commitRes.conflict
          ? "Your registration was modified concurrently. Please refresh and try again."
          : "Failed to save refund request.",
      };
    }

    await Promise.all([
      revalidateDashboardPath("/dashboard/member/my-events"),
      revalidateDashboardPath("/dashboard/my-events"),
      revalidateDashboardPath(`/dashboard/events/${eventId}`),
      revalidateDashboardPath(`/dashboard/member/events/${eventId}`),
    ]);

    return { success: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to submit refund request.";
    console.error("[submitRefundRequestServerAction] error:", message);
    return { success: false, error: message };
  }
}
