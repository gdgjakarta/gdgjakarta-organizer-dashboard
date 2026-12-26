"use client";

import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  type Firestore,
  getDoc,
  getDocs,
  getFirestore,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";

import type { AccessibilityFields } from "@/lib/accessibility/schema";

export { deleteField };

import { app, auth } from "@/config/firebase";
import type {
  AttendeeCompaniesContent,
  CapturedMomentsContent,
  DocumentationGuidelineContent,
  FaqContent,
  FeaturedEventContent,
  PartnershipContent,
  PaymentPolicyContent,
} from "@/lib/content/types";
import { normalizeRelatedLink } from "@/lib/events/agenda-unification";
import { normalizeEventLiveAgendaConfig } from "@/lib/events/live-agenda";
import type { EventLiveAgendaConfig } from "@/lib/events/live-agenda-types";

import type { SelectedMerchandiseOrder, SessionRelatedLink } from "./types";

export const db: Firestore = typeof window !== "undefined" ? getFirestore(app) : (null as unknown as Firestore);

export function isFirestoreFieldValue(val: unknown): boolean {
  return (
    val !== null &&
    typeof val === "object" &&
    ("_methodName" in val ||
      Boolean((val as { constructor?: { name?: string } }).constructor?.name?.includes("FieldValue")))
  );
}

export function isFirestorePermissionError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: unknown; message?: unknown };
  if (typeof err.code === "string" && err.code.includes("permission-denied")) {
    return true;
  }
  if (typeof err.message === "string" && err.message.toLowerCase().includes("permission")) {
    return true;
  }
  return false;
}

/**
 * Recursively removes `undefined` properties from objects and arrays so Firestore writes
 * never fail with: "Unsupported field value: undefined".
 * Preserves null, Date, and Firestore FieldValues (such as deleteField()).
 */
export function sanitizeFirestoreData<T>(data: T): T {
  if (data === null || data === undefined) {
    return data;
  }
  if (Array.isArray(data)) {
    return data
      .filter((item) => item !== undefined && !isFirestoreFieldValue(item))
      .map((item) => sanitizeFirestoreData(item)) as unknown as T;
  }
  if (isFirestoreFieldValue(data) || data instanceof Date) {
    return data;
  }
  if (typeof data === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      if (value !== undefined) {
        result[key] = sanitizeFirestoreData(value);
      }
    }
    return result as T;
  }
  return data;
}

import { parseFirestoreDate } from "@/lib/date-utils";
import { generateBundleFriendVouchers } from "@/lib/events/bundle-voucher-generator";
import { isRegistrationInSession } from "@/lib/events/capacity-validator";
import {
  DEFAULT_REGULAR_TICKET_ID,
  DEFAULT_REGULAR_TICKET_NAME,
  ensureEventTickets,
} from "@/lib/events/ticket-templates";

import { normalizeEventDoc, normalizeRegistrationDoc } from "./normalization";

export { normalizeEventDoc, normalizeRegistrationDoc };

import type {
  AuditLogEntry,
  BundleIssuedVoucher,
  EventBundlePackage,
  EventEmailTemplates,
  EventMerchandiseItem,
  EventPresentationSlide,
  EventSession,
  EventTicketTier,
  EventVoucher,
  ExcludedReferralMember,
  FirestoreEvent,
  FirestoreMember,
  FirestoreRegistration,
  FirestoreSyncMetadata,
  MerchandiseDeliveryRequest,
  MerchandiseDeliveryStatus,
  ReferralLeaderboardEntry,
  ReferralOwnerInfo,
  ReferralProgramSettings,
  ReferralRedemption,
  RefundRequest,
  RefundStatus,
  RegistrationStatus,
  RegistrationStatusLog,
  SessionCheckInRecord,
} from "./types";

// ── Events ──────────────────────────────────────────────────────────────────

export async function getFirestoreEvents(maxResults = 250, includeHidden = true): Promise<FirestoreEvent[]> {
  if (typeof window === "undefined") return [];
  try {
    const eventsRef = collection(db, "events");
    const q = query(eventsRef, orderBy("start_date", "desc"), limit(maxResults));
    const snapshot = await getDocs(q);

    return snapshot.docs
      .map((docSnap) => normalizeEventDoc(docSnap.data() as Record<string, unknown>, docSnap.id))
      .filter((e) => includeHidden || (!e.is_hidden && !(e as { hidden?: boolean }).hidden && !e.is_test));
  } catch (error) {
    console.error("[Firestore] getFirestoreEvents error:", error);
    return [];
  }
}

export async function getFirestoreEventById(eventId: string): Promise<FirestoreEvent | null> {
  if (typeof window === "undefined") return null;
  try {
    const docRef = doc(db, "events", eventId);
    const snap = await getDoc(docRef);
    if (!snap.exists()) return null;
    return normalizeEventDoc(snap.data() as Record<string, unknown>, snap.id);
  } catch (error) {
    console.error(`[Firestore] getFirestoreEventById error for ${eventId}:`, error);
    return null;
  }
}

export async function saveFirestoreEvent(event: Partial<FirestoreEvent> | Record<string, unknown>): Promise<void> {
  if (typeof window === "undefined") return;
  const docRef = doc(db, "events", String(event.id));
  // Late-invite hash is server-managed; drop it so stale client spreads (`...event`) never revert a rotation/revoke.
  const { registration_late_invite_token_hash: _serverManaged, ...rest } = event as Record<string, unknown>;
  const sanitized = sanitizeFirestoreData(rest);
  await setDoc(docRef, sanitized, { merge: true });
}

// ── Members ─────────────────────────────────────────────────────────────────

export async function getFirestoreMembers(maxResults?: number): Promise<FirestoreMember[]> {
  if (typeof window === "undefined") return [];
  try {
    const membersRef = collection(db, "members");
    const q = maxResults ? query(membersRef, limit(maxResults)) : query(membersRef);
    const snapshot = await getDocs(q);

    return snapshot.docs.map((docSnap) => ({
      id: docSnap.id,
      ...docSnap.data(),
    })) as FirestoreMember[];
  } catch (error) {
    console.error("[Firestore] getFirestoreMembers error:", error);
    return [];
  }
}

export async function getFirestoreMemberByEmail(email: string): Promise<FirestoreMember | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  try {
    const q = query(collection(db, "members"), where("email", "==", normalized), limit(1));
    const snapshot = await getDocs(q);
    if (snapshot.empty) return null;
    const d = snapshot.docs[0];
    return { id: d.id, ...d.data() } as FirestoreMember;
  } catch (error) {
    console.error(`[Firestore] getFirestoreMemberByEmail error for ${normalized}:`, error);
    return null;
  }
}

export async function getFirestoreMemberById(memberId: string): Promise<FirestoreMember | null> {
  if (typeof window === "undefined") return null;
  try {
    const docRef = doc(db, "members", memberId);
    const snap = await getDoc(docRef);
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as FirestoreMember;
  } catch (error) {
    console.error(`[Firestore] getFirestoreMemberById error for ${memberId}:`, error);
    return null;
  }
}

export async function saveFirestoreMember(
  member: Partial<FirestoreMember> | Record<string, unknown>,
  options?: { allowRoleDowngrade?: boolean },
): Promise<void> {
  if (typeof window === "undefined") return;
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady();
  }
  const currentUid = auth.currentUser?.uid;
  const memberId = String(member.id ?? currentUid ?? "");
  if (!memberId) return;

  const docRef = doc(db, "members", memberId);
  const now = new Date().toISOString();

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const existing = snap.data() as FirestoreMember;
      // Strip immutable fields so owner diff check strictly passes
      const {
        id: _ignoredId,
        uid: _ignoredUid,
        referral_points: _ignoredPoints,
        referrals_count: _ignoredCount,
        ...allowedUpdateFields
      } = member as Partial<FirestoreMember>;

      const updatePayload: Record<string, unknown> = {
        ...allowedUpdateFields,
        id: existing.id ?? memberId,
        uid: existing.uid ?? currentUid ?? memberId,
        joined_date: existing.joined_date || (member.joined_date as string) || now,
        referral_code: existing.referral_code ?? member.referral_code ?? generateUserReferralCode(memberId),
        updated_at: now,
      };

      const isExistingTeam =
        existing.team === "Core Team" ||
        (typeof existing.role === "string" &&
          existing.role.toLowerCase() !== "member" &&
          existing.role.trim().length > 0) ||
        (typeof existing.chapter_role === "string" &&
          existing.chapter_role.toLowerCase() !== "member" &&
          existing.chapter_role.trim().length > 0);

      const isIncomingMemberOnly =
        (!member.role || String(member.role).toLowerCase() === "member") &&
        (!member.chapter_role || String(member.chapter_role).toLowerCase() === "member") &&
        (!member.team || String(member.team).toLowerCase() === "community");

      // Prevent transient Bevy timeouts or profile saves from accidentally demoting an existing team member
      const preserveExistingTeamRole = isExistingTeam && isIncomingMemberOnly && !options?.allowRoleDowngrade;

      if (preserveExistingTeamRole) {
        if (existing.role) updatePayload.role = existing.role;
        if (existing.chapter_role !== undefined) updatePayload.chapter_role = existing.chapter_role;
        if (existing.team) updatePayload.team = existing.team;
      } else {
        if (member.role) {
          updatePayload.role = member.role;
        } else if (existing.role) {
          updatePayload.role = existing.role;
        }
        if (member.chapter_role !== undefined) {
          updatePayload.chapter_role = member.chapter_role;
        } else if (existing.chapter_role !== undefined) {
          updatePayload.chapter_role = existing.chapter_role;
        }
        if (member.team) {
          updatePayload.team = member.team;
        } else if (existing.team) {
          updatePayload.team = existing.team;
        }
      }
      if (typeof existing.referral_points === "number") {
        updatePayload.referral_points = existing.referral_points;
      }
      if (typeof existing.referrals_count === "number") {
        updatePayload.referrals_count = existing.referrals_count;
      }
      if (member.bevy_user_id !== undefined && member.bevy_user_id !== null) {
        updatePayload.bevy_user_id = member.bevy_user_id;
      } else if (existing.bevy_user_id !== undefined && existing.bevy_user_id !== null) {
        updatePayload.bevy_user_id = existing.bevy_user_id;
      }
      if (member.bevy_member_id !== undefined && member.bevy_member_id !== null) {
        updatePayload.bevy_member_id = member.bevy_member_id;
      } else if (existing.bevy_member_id !== undefined && existing.bevy_member_id !== null) {
        updatePayload.bevy_member_id = existing.bevy_member_id;
      }
      if (typeof existing.events_registered_count === "number") {
        updatePayload.events_registered_count = existing.events_registered_count;
      }
      if (typeof existing.events_attended_count === "number") {
        updatePayload.events_attended_count = existing.events_attended_count;
      }

      const sanitized = sanitizeFirestoreData(updatePayload);
      await setDoc(docRef, sanitized, { merge: true });
      return;
    }
  } catch (err) {
    console.warn("[Firestore] saveFirestoreMember update error:", err);
    throw err;
  }

  // Document does not exist yet: create conforming strictly to isValidMember schema
  const createPayload: Record<string, unknown> = {
    id: memberId,
    uid: currentUid ?? memberId,
    name: (member.name as string) ?? (member.email as string)?.split("@")[0] ?? "Community Member",
    email: (member.email as string) ?? auth.currentUser?.email ?? "",
    role: (member.role as string) ?? "Member",
    team: (member.team as string) ?? "Community",
    status: (member.status as string) ?? "Active",
    joined_date: (member.joined_date as string) ?? now,
    referral_code: (member.referral_code as string) ?? generateUserReferralCode(memberId),
    referral_points: 0,
    referrals_count: 0,
    has_used_referral: false,
    updated_at: now,
    ...member,
  };

  createPayload.id = memberId;
  if (currentUid) {
    createPayload.uid = currentUid;
  }
  createPayload.referral_points = 0;
  createPayload.referrals_count = 0;

  const sanitized = sanitizeFirestoreData(createPayload);
  await setDoc(docRef, sanitized, { merge: true });
}

export async function updateFirestoreMemberBevyId(uid: string, bevyUserId: string): Promise<void> {
  if (typeof window === "undefined" || !uid || !bevyUserId) return;
  try {
    const memberRef = doc(db, "members", uid);
    const sanitized = sanitizeFirestoreData({
      bevy_user_id: String(bevyUserId),
      updated_at: new Date().toISOString(),
    });
    await setDoc(memberRef, sanitized, { merge: true });
    console.log(`[Firestore] Updated member ${uid} with bevy_user_id: ${bevyUserId}`);
  } catch (error) {
    console.error(`[Firestore] Failed to update bevy_user_id for member ${uid}:`, error);
  }
}

/**
 * Merges two Firestore member documents into one authoritative document.
 * - Preserves the primary document's real email (never overrides with a masked email like f*********@gmail.com).
 * - Copies non-empty fields from duplicateDoc into primaryDoc (e.g. bevy_user_id, bevy_member_id, roles).
 * - Re-links event_registrations and event_merchandise_orders referencing duplicateDocId to targetMemberId.
 * - Deletes the secondary/duplicate member document from Firestore.
 */
export async function mergeFirestoreMemberDocuments(
  targetMemberId: string,
  duplicateDocId: string,
  forcedBevyUserId?: string | number,
): Promise<{ success: boolean; error?: string }> {
  if (typeof window === "undefined" || !targetMemberId || !duplicateDocId) {
    return { success: false, error: "Target and duplicate member IDs are required." };
  }
  if (targetMemberId === duplicateDocId) {
    return { success: false, error: "Target document and duplicate document cannot be the same." };
  }

  try {
    const targetRef = doc(db, "members", targetMemberId);
    const duplicateRef = doc(db, "members", duplicateDocId);

    const [targetSnap, duplicateSnap] = await Promise.all([getDoc(targetRef), getDoc(duplicateRef)]);

    if (!targetSnap.exists() && !duplicateSnap.exists()) {
      return { success: false, error: "Neither document was found in Firestore." };
    }

    const targetData = (targetSnap.exists() ? targetSnap.data() : {}) as Record<string, unknown>;
    const duplicateData = (duplicateSnap.exists() ? duplicateSnap.data() : {}) as Record<string, unknown>;

    // Determine unmasked email (never overwrite a clean email with a masked one like `f*********@gmail.com`)
    const targetEmail = typeof targetData.email === "string" ? targetData.email.trim() : "";
    const duplicateEmail = typeof duplicateData.email === "string" ? duplicateData.email.trim() : "";

    let finalEmail = targetEmail;
    if (finalEmail.includes("*") || !finalEmail) {
      if (duplicateEmail && !duplicateEmail.includes("*")) {
        finalEmail = duplicateEmail;
      }
    }

    // Determine resolved Bevy User ID
    const resolvedBevyUserId = forcedBevyUserId ?? targetData.bevy_user_id ?? duplicateData.bevy_user_id ?? null;

    const now = new Date().toISOString();

    // Construct merged data payload
    const mergedPayload: Record<string, unknown> = {
      ...duplicateData,
      ...targetData,
      id: targetMemberId,
      uid: targetData.uid ?? duplicateData.uid ?? targetMemberId,
      email: finalEmail || targetEmail || duplicateEmail,
      bevy_user_id: resolvedBevyUserId ? String(resolvedBevyUserId) : null,
      updated_at: now,
    };

    // Keep highest priority roles if either is organizer/team
    if (
      duplicateData.role === "Organizer" ||
      duplicateData.role === "organizer" ||
      targetData.role === "Organizer" ||
      targetData.role === "organizer"
    ) {
      mergedPayload.role = "Organizer";
    }

    const sanitized = sanitizeFirestoreData(mergedPayload);
    await setDoc(targetRef, sanitized, { merge: true });

    // Re-link references in event_registrations
    try {
      const regQuery = query(collection(db, "event_registrations"), where("member_id", "==", duplicateDocId));
      const regSnap = await getDocs(regQuery);
      if (!regSnap.empty) {
        const batch = writeBatch(db);
        for (const rDoc of regSnap.docs) {
          batch.update(rDoc.ref, { member_id: targetMemberId, updated_at: now });
        }
        await batch.commit();
      }
    } catch (e) {
      console.warn("[Merge Member] Re-linking event_registrations non-fatal error:", e);
    }

    // Delete duplicate document
    if (duplicateSnap.exists()) {
      await deleteDoc(duplicateRef);
    }

    console.log(`[Firestore] Successfully merged member ${duplicateDocId} into ${targetMemberId}`);
    return { success: true };
  } catch (err) {
    console.error("[Firestore] mergeFirestoreMemberDocuments error:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to merge member documents.",
    };
  }
}

export type DuplicateMemberCluster = {
  key: string;
  reason: "email" | "bevy_user_id";
  authoritativeId: string;
  duplicateIds: string[];
  members: FirestoreMember[];
};

/**
 * Scans all Firestore members and identifies duplicate clusters based on:
 * 1. Normalized unmasked email address (e.g. two documents with fachridantm@gmail.com)
 * 2. Shared valid Bevy user ID (e.g. two documents with bevy_user_id = 331870)
 *
 * For each cluster, determines the authoritative document:
 * - Prefers Firebase UID (non-numeric, typically alphanumeric ~28 chars) over numeric Bevy ID doc.
 * - Prefers document with unmasked email.
 * - Prefers document with highest role (Organizer > Core Team > Member).
 */
export async function findFirestoreDuplicateMemberClusters(): Promise<DuplicateMemberCluster[]> {
  if (typeof window === "undefined") return [];
  try {
    const allMembers = await getFirestoreMembers();
    if (!allMembers || allMembers.length < 2) return [];

    const clustersMap = new Map<string, { reason: "email" | "bevy_user_id"; members: FirestoreMember[] }>();

    // Index by email (ignoring placeholder/masked emails with *** or user_*)
    for (const m of allMembers) {
      const email = (m.email || "").trim().toLowerCase();
      if (email && !email.includes("***") && !email.startsWith("user_") && email.includes("@")) {
        const key = `email:${email}`;
        const existing = clustersMap.get(key) || { reason: "email", members: [] };
        if (!existing.members.some((ex) => ex.id === m.id)) {
          existing.members.push(m);
        }
        clustersMap.set(key, existing);
      }

      // Index by genuine Bevy user ID (excluding null, empty, 0, or legacy 'none')
      const bevyId = m.bevy_user_id != null ? String(m.bevy_user_id).trim() : "";
      if (bevyId && bevyId !== "none" && bevyId !== "null" && bevyId !== "0" && bevyId !== "undefined") {
        const key = `bevy:${bevyId}`;
        const existing = clustersMap.get(key) || { reason: "bevy_user_id", members: [] };
        if (!existing.members.some((ex) => ex.id === m.id)) {
          existing.members.push(m);
        }
        clustersMap.set(key, existing);
      }
    }

    const result: DuplicateMemberCluster[] = [];

    for (const [key, cluster] of clustersMap.entries()) {
      if (cluster.members.length < 2) continue;

      // Determine authoritative member:
      // Score documents based on attributes:
      // +100: Auth UID (non-numeric, has uid matching doc id)
      // +50: Unmasked clean email
      // +30: Organizer role
      // +10: Has joined date or events registered count
      const scored = cluster.members.map((member) => {
        let score = 0;
        const idStr = String(member.id || "");
        const isNumeric = /^\d+$/.test(idStr);
        if (!isNumeric && idStr.length > 15) score += 100;
        if (member.uid && member.uid === member.id) score += 50;

        const email = (member.email || "").trim();
        if (email && !email.includes("*")) score += 40;

        const role = (member.role || "").toLowerCase();
        if (role === "organizer" || role === "core_team" || role === "googler") score += 30;

        if ((member.events_registered_count ?? 0) > 0) score += 10;
        if (member.joined_date) score += 5;

        return { member, score };
      });

      scored.sort((a, b) => b.score - a.score);

      const authoritative = scored[0].member;
      const duplicates = scored.slice(1).map((s) => s.member);

      result.push({
        key,
        reason: cluster.reason,
        authoritativeId: String(authoritative.id),
        duplicateIds: duplicates.map((d) => String(d.id)),
        members: cluster.members,
      });
    }

    return result;
  } catch (error) {
    console.error("[Firestore] findFirestoreDuplicateMemberClusters error:", error);
    return [];
  }
}

/**
 * Bulk merges all duplicate clusters into their respective authoritative documents.
 */
export async function bulkMergeDuplicateMembers(): Promise<{
  success: boolean;
  totalClustersMerged: number;
  totalDuplicatesDeleted: number;
  errors: string[];
}> {
  const clusters = await findFirestoreDuplicateMemberClusters();
  if (clusters.length === 0) {
    return { success: true, totalClustersMerged: 0, totalDuplicatesDeleted: 0, errors: [] };
  }

  let totalClustersMerged = 0;
  let totalDuplicatesDeleted = 0;
  const errors: string[] = [];

  for (const cluster of clusters) {
    let clusterHadSuccess = false;
    for (const dupId of cluster.duplicateIds) {
      if (dupId === cluster.authoritativeId) continue;
      const res = await mergeFirestoreMemberDocuments(cluster.authoritativeId, dupId);
      if (res.success) {
        totalDuplicatesDeleted++;
        clusterHadSuccess = true;
      } else if (res.error) {
        errors.push(`Error merging ${dupId} into ${cluster.authoritativeId}: ${res.error}`);
      }
    }
    if (clusterHadSuccess) {
      totalClustersMerged++;
    }
  }

  return {
    success: errors.length === 0,
    totalClustersMerged,
    totalDuplicatesDeleted,
    errors,
  };
}

// ── Referral Program ────────────────────────────────────────────────────────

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

/**
 * Evaluates whether an event (and optionally the selected ticket) is eligible for referral code redemption
 * based on master active toggle, chapter excluded events list, event-level referral toggle,
 * and the configured referral enablement condition (all, paid_events_only, or paid_tickets_only).
 */
export function isReferralEligibleForEvent(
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
  if (condition === "all") {
    return { eligible: true };
  }

  const rawEvent = event as { tickets?: EventTicketTier[]; ticket_types?: EventTicketTier[] } | null | undefined;
  const eventTickets = ensureEventTickets(rawEvent?.tickets ?? rawEvent?.ticket_types);
  const hasPaidPass =
    eventTickets.some(
      (t) => t.type === "paid" || t.type === "commitment_fee" || (typeof t.price === "number" && t.price > 0),
    ) ||
    (Array.isArray(event?.bundles) && event.bundles.some((b) => typeof b.price === "number" && b.price > 0));

  if (condition === "paid_events_only") {
    if (!hasPaidPass) {
      return {
        eligible: false,
        reason: "Referral codes are only eligible for events with paid passes.",
      };
    }
    return { eligible: true };
  }

  if (condition === "paid_tickets_only") {
    if (typeof selectedTicketPrice === "number") {
      if (selectedTicketPrice <= 0) {
        return {
          eligible: false,
          reason: "Referral codes are only eligible when purchasing a paid ticket pass.",
        };
      }
    } else if (!hasPaidPass) {
      return {
        eligible: false,
        reason: "Referral codes are only eligible for events with paid passes.",
      };
    }
    return { eligible: true };
  }

  return { eligible: true };
}

export async function getReferralProgramSettings(): Promise<ReferralProgramSettings> {
  if (typeof window === "undefined") return DEFAULT_REFERRAL_SETTINGS;
  try {
    const docRef = doc(db, "system_settings", "referral");
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      return DEFAULT_REFERRAL_SETTINGS;
    }
    const data = snap.data() as Partial<ReferralProgramSettings>;
    const rawRoles = data.auto_exclude_roles;
    let autoExcludeRoles: string[] = [];
    if (Array.isArray(rawRoles)) {
      autoExcludeRoles = rawRoles.map((r: unknown) => String(r).toLowerCase().trim());
    } else if (data.auto_exclude_organizers) {
      autoExcludeRoles = ["googler", "organizer", "team_member"];
    }

    const rawBlocked = data.blocked_redemption_roles;
    let blockedRedemptionRoles: string[] = [];
    if (Array.isArray(rawBlocked)) {
      blockedRedemptionRoles = rawBlocked.map((r: unknown) => String(r).toLowerCase().trim());
    }

    return {
      default_discount_type: data.default_discount_type === "fixed" ? "fixed" : "percentage",
      default_discount_percentage:
        typeof data.default_discount_percentage === "number" ? data.default_discount_percentage : 10,
      default_discount_amount: typeof data.default_discount_amount === "number" ? data.default_discount_amount : 25000,
      points_per_referral: typeof data.points_per_referral === "number" ? data.points_per_referral : 10,
      is_active: data.is_active !== false,
      enabled_condition:
        data.enabled_condition === "all" ||
        data.enabled_condition === "paid_events_only" ||
        data.enabled_condition === "paid_tickets_only"
          ? data.enabled_condition
          : "paid_events_only",
      merch_prize_description: data.merch_prize_description ?? "Exclusive GDG Jakarta merchandise bundle",
      excluded_member_ids: Array.isArray(data.excluded_member_ids) ? data.excluded_member_ids : [],
      excluded_event_ids: Array.isArray(data.excluded_event_ids) ? data.excluded_event_ids : [],
      auto_exclude_roles: autoExcludeRoles,
      auto_exclude_organizers: Boolean(data.auto_exclude_organizers) || autoExcludeRoles.includes("organizer"),
      blocked_redemption_roles: blockedRedemptionRoles,
      updated_at: data.updated_at ?? new Date().toISOString(),
      updated_by_name: data.updated_by_name,
    };
  } catch (err) {
    console.warn("[Firestore] getReferralProgramSettings fallback:", err);
    return DEFAULT_REFERRAL_SETTINGS;
  }
}

export async function saveReferralProgramSettings(settings: Partial<ReferralProgramSettings>): Promise<void> {
  if (typeof window === "undefined") return;
  const docRef = doc(db, "system_settings", "referral");
  const payload = sanitizeFirestoreData({
    ...settings,
    updated_at: new Date().toISOString(),
  });
  await setDoc(docRef, payload, { merge: true });
}

import { generateRandomCode, generateUserReferralCode } from "./referral-utils";

export { generateRandomCode, generateUserReferralCode };

export async function generateUniqueReferralCode(userId?: string): Promise<string> {
  if (userId) {
    return generateUserReferralCode(userId);
  }
  return generateRandomCode();
}

export async function getOrCreateMemberReferralCode(
  memberId: string,
  memberEmail: string,
  name?: string,
): Promise<{
  code: string;
  points: number;
  count: number;
  hasUsedReferral: boolean;
  discountType: "percentage" | "fixed";
  discountPercentage: number;
  discountAmount?: number;
  pointsPerReferral: number;
  referredByCode?: string;
}> {
  const settings = await getReferralProgramSettings();
  const defType = settings.default_discount_type ?? "percentage";
  const userFallbackCode = generateUserReferralCode(memberId || memberEmail);

  if (typeof window === "undefined" || !memberId) {
    return {
      code: userFallbackCode,
      points: 0,
      count: 0,
      hasUsedReferral: false,
      discountType: defType,
      discountPercentage: settings.default_discount_percentage,
      discountAmount: settings.default_discount_amount ?? 25000,
      pointsPerReferral: settings.points_per_referral,
    };
  }

  try {
    const memberRef = doc(db, "members", memberId);
    const snap = await getDoc(memberRef);
    if (snap.exists()) {
      const data = snap.data() as FirestoreMember;
      if (data.referral_code) {
        return {
          code: data.referral_code,
          points: data.referral_points ?? 0,
          count: data.referrals_count ?? 0,
          hasUsedReferral: Boolean(data.has_used_referral),
          discountType: defType,
          discountPercentage: settings.default_discount_percentage,
          discountAmount: settings.default_discount_amount ?? 25000,
          pointsPerReferral: settings.points_per_referral,
          referredByCode: data.referred_by_code,
        };
      }

      // Member exists but has no referral code:
      // Assign the unique deterministic referral code for this user.
      // NOTE: Only update referral_code and updated_at on existing member doc,
      // avoiding any diff rejection on restricted privilege fields like referral_points.
      const newCode = userFallbackCode;
      const now = new Date().toISOString();
      await setDoc(
        memberRef,
        sanitizeFirestoreData({
          referral_code: newCode,
          updated_at: now,
        }),
        { merge: true },
      );

      return {
        code: newCode,
        points: data.referral_points ?? 0,
        count: data.referrals_count ?? 0,
        hasUsedReferral: Boolean(data.has_used_referral),
        discountType: defType,
        discountPercentage: settings.default_discount_percentage,
        discountAmount: settings.default_discount_amount ?? 25000,
        pointsPerReferral: settings.points_per_referral,
        referredByCode: data.referred_by_code,
      };
    }

    // Member doc doesn't exist yet: create with valid member schema
    const newCode = userFallbackCode;
    const now = new Date().toISOString();
    await setDoc(
      memberRef,
      sanitizeFirestoreData({
        id: memberId,
        uid: memberId,
        email: memberEmail,
        name: name ?? (memberEmail ? memberEmail.split("@")[0] : "GDG Member"),
        role: "member",
        team: "Community",
        status: "Active",
        joined_date: now,
        referral_code: newCode,
        referral_points: 0,
        referrals_count: 0,
        has_used_referral: false,
        updated_at: now,
      }),
      { merge: true },
    );

    return {
      code: newCode,
      points: 0,
      count: 0,
      hasUsedReferral: false,
      discountType: defType,
      discountPercentage: settings.default_discount_percentage,
      discountAmount: settings.default_discount_amount ?? 25000,
      pointsPerReferral: settings.points_per_referral,
    };
  } catch (err) {
    console.warn("[Firestore] getOrCreateMemberReferralCode error:", err);
    return {
      code: userFallbackCode,
      points: 0,
      count: 0,
      hasUsedReferral: false,
      discountType: defType,
      discountPercentage: settings.default_discount_percentage,
      discountAmount: settings.default_discount_amount ?? 25000,
      pointsPerReferral: settings.points_per_referral,
    };
  }
}

export async function validateReferralCode(
  code: string,
  currentMemberId: string,
  currentMemberEmail: string,
  eventId?: string,
  ticketPrice?: number,
): Promise<{
  valid: boolean;
  error?: string;
  referrer?: { id: string; name: string; email: string; code: string };
  discountType?: "percentage" | "fixed";
  discountPercentage?: number;
  discountAmount?: number;
}> {
  if (typeof window === "undefined") {
    return { valid: false, error: "Validation must be performed from client" };
  }

  const cleanCode = (code || "").trim().toUpperCase();
  if (!cleanCode) {
    return { valid: false, error: "Please enter a referral code." };
  }

  // Ensure Firebase Auth state is fully restored on client before making Firestore calls
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady();
  }
  const effectiveMemberId = auth.currentUser?.uid ?? currentMemberId;
  const effectiveMemberEmail = auth.currentUser?.email ?? currentMemberEmail;

  // 1. Fetch referral settings
  const settings = await getReferralProgramSettings();
  if (!settings.is_active) {
    return { valid: false, error: "Referral program is currently not active." };
  }

  // 1.1 Excluded event check
  if (eventId && settings.excluded_event_ids?.includes(String(eventId))) {
    return {
      valid: false,
      error: "Referral code redemption is not eligible for this event.",
    };
  }

  // 2. Query member with this referral_code
  try {
    const membersRef = collection(db, "members");
    const q = query(membersRef, where("referral_code", "==", cleanCode), limit(1));
    const snap = await getDocs(q);

    if (snap.empty) {
      return { valid: false, error: `Referral code "${cleanCode}" does not exist. Please check and try again.` };
    }

    const referrerDoc = snap.docs[0];
    const referrerData = referrerDoc.data() as FirestoreMember;
    const referrerId = referrerDoc.id;

    // 3. Self-referral prevention
    const currentEmailNorm = (effectiveMemberEmail || "").trim().toLowerCase();
    const referrerEmailNorm = (referrerData.email || "").trim().toLowerCase();

    if (referrerId === effectiveMemberId || (referrerEmailNorm && currentEmailNorm === referrerEmailNorm)) {
      return { valid: false, error: "You cannot use your own referral code." };
    }

    // 4. One-per-account rule
    if (effectiveMemberId) {
      const currentSnap = await getDoc(doc(db, "members", effectiveMemberId));
      if (currentSnap.exists()) {
        const currentData = currentSnap.data() as FirestoreMember;
        if (currentData.has_used_referral) {
          return {
            valid: false,
            error: "Referral code can only be applied once per account.",
          };
        }
      }
    }

    // 4.1 Blocked redemption roles check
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

    // 5. Determine applicable discount
    let discountType: "percentage" | "fixed" = settings.default_discount_type ?? "percentage";
    let discountPercent = settings.default_discount_percentage;
    let discountAmount = settings.default_discount_amount ?? 25000;

    if (eventId) {
      try {
        const evSnap = await getDoc(doc(db, "events", String(eventId)));
        if (evSnap.exists()) {
          const evData = evSnap.data() as FirestoreEvent;
          const eligibility = isReferralEligibleForEvent(settings, evData, ticketPrice);
          if (!eligibility.eligible) {
            return {
              valid: false,
              error: eligibility.reason ?? "Referral code is not eligible for this event.",
            };
          }
          if (evData.referral_discount_type === "fixed") {
            discountType = "fixed";
            if (typeof evData.referral_discount_amount === "number" && evData.referral_discount_amount >= 0) {
              discountAmount = evData.referral_discount_amount;
            }
          } else if (evData.referral_discount_type === "percentage") {
            discountType = "percentage";
            if (typeof evData.referral_discount_percentage === "number" && evData.referral_discount_percentage >= 0) {
              discountPercent = evData.referral_discount_percentage;
            }
          } else if (
            typeof evData.referral_discount_percentage === "number" &&
            evData.referral_discount_percentage >= 0
          ) {
            // Backwards compatibility if referral_discount_type wasn't explicitly saved
            discountType = "percentage";
            discountPercent = evData.referral_discount_percentage;
          }
        }
      } catch {
        // Fallback to default
      }
    }

    return {
      valid: true,
      referrer: {
        id: referrerId,
        name: referrerData.name || "Community Member",
        email: referrerData.email || "",
        code: cleanCode,
      },
      discountType,
      discountPercentage: discountType === "percentage" ? discountPercent : undefined,
      discountAmount: discountType === "fixed" ? discountAmount : undefined,
    };
  } catch (err) {
    console.error("[Firestore] validateReferralCode error:", err);
    // Graceful permission-denied fallback for regular attendee lookups:
    // If collection listing on /members is restricted, validate against GDG referral code format and self-referral
    if (cleanCode.startsWith("GDG") && cleanCode.length >= 7) {
      if (eventId && settings.excluded_event_ids?.includes(String(eventId))) {
        return { valid: false, error: "Referral code redemption is not eligible for this event." };
      }
      const currentCode = generateUserReferralCode(currentMemberId || currentMemberEmail);
      if (cleanCode === currentCode) {
        return { valid: false, error: "You cannot use your own referral code." };
      }
      return {
        valid: true,
        referrer: {
          id: "member_referrer",
          name: "GDG Member",
          email: "",
          code: cleanCode,
        },
        discountType: settings.default_discount_type ?? "percentage",
        discountPercentage: settings.default_discount_percentage,
        discountAmount: settings.default_discount_amount ?? 25000,
      };
    }
    return { valid: false, error: "Unable to validate referral code right now. Please try again." };
  }
}

export type ReferralExcludedRole = "googler" | "organizer" | "team_member";

/**
 * Maps a member's role / team attributes to one of the 3 key chapter roles:
 * - "googler": Google staff / advisor
 * - "organizer": GDG Organizer / Lead / Co-Organizer / Admin
 * - "team_member": Core Team / Team Member / Check-in Staff / Volunteer
 */
export function getMemberRoleCategory(member?: Partial<FirestoreMember> | null): ReferralExcludedRole | null {
  if (!member) return null;

  const role = (member.role ?? "").toLowerCase().trim();
  const chapterRole = (member.chapter_role ?? "").toLowerCase().trim();
  const str = `${role} ${chapterRole}`.trim();

  // 1. Googler
  if (str.includes("googler") || str.includes("google")) {
    return "googler";
  }

  // 2. Organizer
  if (str.includes("organizer") || str.includes("lead")) {
    return "organizer";
  }

  // 3. Team Member (Core Team / Chapter Crew / Staff)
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

export function isMemberExcludedByRole(
  member?: Partial<FirestoreMember> | null,
  autoExcludeRoles: string[] = [],
): { excluded: boolean; matchedRole?: ReferralExcludedRole } {
  if (!member || !autoExcludeRoles || autoExcludeRoles.length === 0) {
    return { excluded: false };
  }
  const category = getMemberRoleCategory(member);
  if (category && autoExcludeRoles.includes(category)) {
    return { excluded: true, matchedRole: category };
  }
  return { excluded: false };
}

export function isExcludedOrganizerOrStaff(member?: Partial<FirestoreMember> | null): boolean {
  return Boolean(getMemberRoleCategory(member));
}

export async function getReferralLeaderboard(limitCount = 100): Promise<ReferralLeaderboardEntry[]> {
  if (typeof window === "undefined") return [];
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady().catch(() => {
      /* ignore auth readiness failure */
    });
  }
  if (!auth.currentUser) return [];
  try {
    const settings = await getReferralProgramSettings();
    const excludedIds = new Set(settings.excluded_member_ids ?? []);
    const autoExcludeRoles =
      settings.auto_exclude_roles ?? (settings.auto_exclude_organizers ? ["googler", "organizer", "team_member"] : []);

    const membersRef = collection(db, "members");
    const snapshot = await getDocs(membersRef);
    const entries: ReferralLeaderboardEntry[] = [];

    for (const docSnap of snapshot.docs) {
      const data = docSnap.data() as FirestoreMember;
      const points = typeof data.referral_points === "number" ? data.referral_points : 0;
      const count = typeof data.referrals_count === "number" ? data.referrals_count : 0;

      // Check exclusion
      const isExplicitlyExcluded = excludedIds.has(docSnap.id);
      const isRoleExcluded = isMemberExcludedByRole(data, autoExcludeRoles).excluded;

      if (isExplicitlyExcluded || isRoleExcluded) {
        continue;
      }

      if (points > 0 || count > 0 || data.referral_code) {
        const resolvedCode = data.referral_code ?? generateUserReferralCode(docSnap.id);

        entries.push({
          rank: 0, // Assigned after sort
          member_id: docSnap.id,
          name: data.name || "Anonymous Member",
          email: data.email || "",
          role: data.role,
          avatar_url: data.avatar_url,
          referral_code: resolvedCode,
          referral_points: points,
          referrals_count: count,
          is_prize_winner: false,
          joined_date: data.joined_date || new Date().toISOString(),
          last_active: data.last_active,
        });
      }
    }

    // Sort descending by points, then referrals_count
    entries.sort((a, b) => {
      if (b.referral_points !== a.referral_points) {
        return b.referral_points - a.referral_points;
      }
      return b.referrals_count - a.referrals_count;
    });

    const topEntries = entries.slice(0, limitCount);
    topEntries.forEach((entry, idx) => {
      entry.rank = idx + 1;
      entry.is_prize_winner = idx === 0 && entry.referral_points > 0;
    });

    return topEntries;
  } catch (err: unknown) {
    if (isFirestorePermissionError(err)) {
      console.warn("[Firestore] getReferralLeaderboard: access restricted");
    } else {
      console.error("[Firestore] getReferralLeaderboard error:", err);
    }
    return [];
  }
}

export async function getExcludedReferralMembers(): Promise<ExcludedReferralMember[]> {
  if (typeof window === "undefined") return [];
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady().catch(() => {
      /* ignore auth readiness failure */
    });
  }
  if (!auth.currentUser) return [];
  try {
    const settings = await getReferralProgramSettings();
    const excludedIds = new Set(settings.excluded_member_ids ?? []);
    const autoExcludeRoles =
      settings.auto_exclude_roles ?? (settings.auto_exclude_organizers ? ["googler", "organizer", "team_member"] : []);

    const membersRef = collection(db, "members");
    const snapshot = await getDocs(membersRef);
    const results: ExcludedReferralMember[] = [];
    const matchedDocIds = new Set<string>();

    for (const docSnap of snapshot.docs) {
      const data = docSnap.data() as FirestoreMember;
      const isExplicitlyExcluded = excludedIds.has(docSnap.id);
      const roleCheck = isMemberExcludedByRole(data, autoExcludeRoles);

      if (isExplicitlyExcluded || roleCheck.excluded) {
        matchedDocIds.add(docSnap.id);
        const resolvedCode = data.referral_code ?? generateUserReferralCode(docSnap.id);

        results.push({
          member_id: docSnap.id,
          name: data.name || "Anonymous Member",
          email: data.email || "",
          role: data.role || (data.team === "Core Team" ? "Core Team" : "Member"),
          avatar_url: data.avatar_url,
          referral_code: resolvedCode,
          referral_points: typeof data.referral_points === "number" ? data.referral_points : 0,
          referrals_count: typeof data.referrals_count === "number" ? data.referrals_count : 0,
          joined_date: data.joined_date || new Date().toISOString(),
          reason: isExplicitlyExcluded ? "manual" : "role_auto",
          excluded_role: roleCheck.matchedRole,
        });
      }
    }

    // Include any explicitly excluded IDs whose doc might not have been returned in full scan
    for (const id of excludedIds) {
      if (!matchedDocIds.has(id)) {
        try {
          const directSnap = await getDoc(doc(db, "members", id));
          if (directSnap.exists()) {
            const data = directSnap.data() as FirestoreMember;
            results.push({
              member_id: directSnap.id,
              name: data.name || "Anonymous Member",
              email: data.email || "",
              role: data.role || "Member",
              avatar_url: data.avatar_url,
              referral_code: data.referral_code ?? generateUserReferralCode(directSnap.id),
              referral_points: typeof data.referral_points === "number" ? data.referral_points : 0,
              referrals_count: typeof data.referrals_count === "number" ? data.referrals_count : 0,
              joined_date: data.joined_date || new Date().toISOString(),
              reason: "manual",
            });
          } else {
            results.push({
              member_id: id,
              name: `Excluded Member (${id.slice(0, 8)})`,
              email: "Unsynced Member",
              role: "Excluded",
              avatar_url: null,
              referral_code: generateUserReferralCode(id),
              referral_points: 0,
              referrals_count: 0,
              joined_date: new Date().toISOString(),
              reason: "manual",
            });
          }
        } catch {
          // Ignore individual fetch failure
        }
      }
    }

    return results;
  } catch (err: unknown) {
    if (isFirestorePermissionError(err)) {
      console.warn("[Firestore] getExcludedReferralMembers: access restricted");
    } else {
      console.error("[Firestore] getExcludedReferralMembers error:", err);
    }
    return [];
  }
}

export async function resetMemberReferrals(memberId: string): Promise<void> {
  if (typeof window === "undefined" || !memberId) return;
  const memberRef = doc(db, "members", memberId);
  await updateDoc(
    memberRef,
    sanitizeFirestoreData({
      referral_points: 0,
      referrals_count: 0,
      updated_at: new Date().toISOString(),
    }),
  );
}

export async function resetAllMembersReferrals(): Promise<{ resetCount: number }> {
  if (typeof window === "undefined") return { resetCount: 0 };
  if (!auth.currentUser) return { resetCount: 0 };
  const membersRef = collection(db, "members");
  const snapshot = await getDocs(membersRef);

  const toReset = snapshot.docs.filter((d) => {
    const data = d.data() as FirestoreMember;
    return (data.referral_points ?? 0) > 0 || (data.referrals_count ?? 0) > 0;
  });

  if (toReset.length === 0) return { resetCount: 0 };

  const CHUNK_SIZE = 450;
  const now = new Date().toISOString();
  for (let i = 0; i < toReset.length; i += CHUNK_SIZE) {
    const chunk = toReset.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const docSnap of chunk) {
      batch.update(doc(db, "members", docSnap.id), {
        referral_points: 0,
        referrals_count: 0,
        updated_at: now,
      });
    }
    await batch.commit();
  }

  return { resetCount: toReset.length };
}

export async function excludeMemberFromLeaderboard(memberId: string): Promise<void> {
  if (typeof window === "undefined" || !memberId) return;
  const settings = await getReferralProgramSettings();
  const currentList = settings.excluded_member_ids ?? [];
  if (!currentList.includes(memberId)) {
    await saveReferralProgramSettings({
      excluded_member_ids: [...currentList, memberId],
    });
  }
}

export async function includeMemberInLeaderboard(memberId: string): Promise<void> {
  if (typeof window === "undefined" || !memberId) return;
  const settings = await getReferralProgramSettings();
  const currentList = settings.excluded_member_ids ?? [];
  const updatedList = currentList.filter((id) => id !== memberId);
  await saveReferralProgramSettings({
    excluded_member_ids: updatedList,
  });
}

export async function excludeEventFromReferrals(eventId: string): Promise<void> {
  if (typeof window === "undefined" || !eventId) return;
  const settings = await getReferralProgramSettings();
  const currentList = settings.excluded_event_ids ?? [];
  const idStr = String(eventId);
  if (!currentList.includes(idStr)) {
    await saveReferralProgramSettings({
      excluded_event_ids: [...currentList, idStr],
    });
  }
}

export async function includeEventInReferrals(eventId: string): Promise<void> {
  if (typeof window === "undefined" || !eventId) return;
  const settings = await getReferralProgramSettings();
  const currentList = settings.excluded_event_ids ?? [];
  const idStr = String(eventId);
  const updatedList = currentList.filter((id) => id !== idStr);
  await saveReferralProgramSettings({
    excluded_event_ids: updatedList,
  });
}

export async function searchMembersForExclusion(searchTerm: string): Promise<
  Array<{
    id: string;
    name: string;
    email: string;
    role: string;
    avatar_url?: string | null;
    isAlreadyExcluded: boolean;
  }>
> {
  if (typeof window === "undefined") return [];
  if (!auth.currentUser) return [];
  try {
    const [settings, membersSnap] = await Promise.all([
      getReferralProgramSettings(),
      getDocs(collection(db, "members")),
    ]);
    const excludedSet = new Set(settings.excluded_member_ids ?? []);
    const autoExcludeRoles =
      settings.auto_exclude_roles ?? (settings.auto_exclude_organizers ? ["googler", "organizer", "team_member"] : []);
    const q = searchTerm.trim().toLowerCase();

    const results: Array<{
      id: string;
      name: string;
      email: string;
      role: string;
      avatar_url?: string | null;
      isAlreadyExcluded: boolean;
    }> = [];

    const foundIds = new Set<string>();

    for (const docSnap of membersSnap.docs) {
      const data = docSnap.data() as FirestoreMember;
      const name = data.name || "Anonymous Member";
      const email = data.email || "";
      const role = data.role || (data.team === "Core Team" ? "Core Team" : "Member");
      const memberId = docSnap.id;
      const refCode = data.referral_code ?? "";

      if (
        q &&
        !name.toLowerCase().includes(q) &&
        !email.toLowerCase().includes(q) &&
        !memberId.toLowerCase().includes(q) &&
        !refCode.toLowerCase().includes(q)
      ) {
        continue;
      }

      foundIds.add(memberId);
      const isManual = excludedSet.has(memberId);
      const isRole = isMemberExcludedByRole(data, autoExcludeRoles).excluded;

      results.push({
        id: memberId,
        name,
        email,
        role,
        avatar_url: data.avatar_url,
        isAlreadyExcluded: isManual || isRole,
      });

      if (results.length >= 50) break;
    }

    // Direct document ID fallback if someone enters exact Firestore doc ID / UID that wasn't matched
    if (results.length === 0 && q) {
      try {
        const directSnap = await getDoc(doc(db, "members", searchTerm.trim()));
        if (directSnap.exists() && !foundIds.has(directSnap.id)) {
          const data = directSnap.data() as FirestoreMember;
          const name = data.name || "Anonymous Member";
          const email = data.email || "";
          const role = data.role || (data.team === "Core Team" ? "Core Team" : "Member");
          const isManual = excludedSet.has(directSnap.id);
          const isRole = isMemberExcludedByRole(data, autoExcludeRoles).excluded;

          results.push({
            id: directSnap.id,
            name,
            email,
            role,
            avatar_url: data.avatar_url,
            isAlreadyExcluded: isManual || isRole,
          });
        }
      } catch {
        // Fallback quiet
      }
    }

    return results;
  } catch (err: unknown) {
    if (isFirestorePermissionError(err)) {
      console.warn("[Firestore] searchMembersForExclusion: access restricted");
    } else {
      console.error("[Firestore] searchMembersForExclusion error:", err);
    }
    return [];
  }
}

export async function getMemberReferralHistory(memberId: string, referralCode?: string): Promise<ReferralRedemption[]> {
  if (typeof window === "undefined" || (!memberId && !referralCode)) return [];
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady().catch(() => {
      /* ignore auth readiness failure */
    });
  }
  if (!auth.currentUser) return [];
  try {
    const redemptionsRef = collection(db, "referral_redemptions");
    const map = new Map<string, ReferralRedemption>();

    // 1. Query by referrer_id if memberId provided
    if (memberId) {
      try {
        const qId = query(redemptionsRef, where("referrer_id", "==", memberId));
        const snapId = await getDocs(qId);
        for (const docSnap of snapId.docs) {
          map.set(docSnap.id, {
            id: docSnap.id,
            ...docSnap.data(),
          } as ReferralRedemption);
        }
      } catch (err) {
        console.warn("[Firestore] Query redemptions by referrer_id error:", err);
      }
    }

    // 2. Query by referrer_code if referralCode provided
    const cleanCode = (referralCode ?? "").trim().toUpperCase();
    if (cleanCode) {
      try {
        const qCode = query(redemptionsRef, where("referrer_code", "==", cleanCode));
        const snapCode = await getDocs(qCode);
        for (const docSnap of snapCode.docs) {
          if (!map.has(docSnap.id)) {
            map.set(docSnap.id, {
              id: docSnap.id,
              ...docSnap.data(),
            } as ReferralRedemption);
          }
        }
      } catch (err) {
        console.warn("[Firestore] Query redemptions by referrer_code error:", err);
      }
    }

    // 3. Fallback: If no records found in referral_redemptions, check event_registrations directly
    if (map.size === 0 && cleanCode) {
      try {
        const regRef = collection(db, "event_registrations");
        const qReg = query(regRef, where("referral_code", "==", cleanCode));
        const snapReg = await getDocs(qReg);
        for (const rDoc of snapReg.docs) {
          const rData = rDoc.data() as FirestoreRegistration;
          map.set(rDoc.id, {
            id: rDoc.id,
            referrer_id: memberId ? memberId : (rData.referrer_member_id ?? ""),
            referrer_name: rData.referrer_name ?? "GDG Referrer",
            referrer_email: "",
            referrer_code: cleanCode,
            referee_id: rData.member_id,
            referee_name: rData.member_name ?? "Applicant",
            referee_email: rData.member_email ?? "",
            event_id: rData.event_id,
            event_title: rData.event_title ?? "GDG Event",
            ticket_id: rData.ticket_id,
            ticket_name: rData.ticket_name,
            ticket_type: rData.ticket_type,
            ticket_price: rData.ticket_price,
            discount_type: rData.referral_discount_type ?? "percentage",
            discount_percentage: rData.referral_discount_percent ?? 10,
            discount_amount: rData.referral_discount_amount ?? 0,
            points_awarded: 10,
            created_at: rData.registered_at || new Date().toISOString(),
          });
        }
      } catch (fallbackErr) {
        console.warn("[Firestore] Fallback query to event_registrations warning:", fallbackErr);
      }
    }

    const list = Array.from(map.values());
    return list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  } catch (err) {
    console.warn("[Firestore] getMemberReferralHistory error:", err);
    return [];
  }
}

export async function getReferralOwner(
  referralCode: string,
  referrerMemberId?: string,
): Promise<ReferralOwnerInfo | null> {
  if (typeof window === "undefined") return null;
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady().catch(() => {
      /* ignore auth readiness failure */
    });
  }
  if (!auth.currentUser) return null;

  try {
    // 1. Direct member lookup by ID if provided
    if (referrerMemberId) {
      const memberRef = doc(db, "members", referrerMemberId);
      const memberSnap = await getDoc(memberRef);
      if (memberSnap.exists()) {
        const data = memberSnap.data() as FirestoreMember;
        return {
          id: memberSnap.id,
          name: data.name ?? "Community Member",
          email: data.email,
          role: data.role,
          avatar_url: data.avatar_url,
          referral_code: data.referral_code ?? referralCode,
        };
      }
    }

    // 2. Query member by referral_code
    const cleanCode = referralCode.trim().toUpperCase();
    if (!cleanCode) return null;

    const membersRef = collection(db, "members");
    const q = query(membersRef, where("referral_code", "==", cleanCode), limit(1));
    const snap = await getDocs(q);

    if (!snap.empty) {
      const docSnap = snap.docs[0];
      const data = docSnap.data() as FirestoreMember;
      return {
        id: docSnap.id,
        name: data.name ?? "Community Member",
        email: data.email,
        role: data.role,
        avatar_url: data.avatar_url,
        referral_code: data.referral_code ?? cleanCode,
      };
    }
  } catch (err) {
    console.warn("[Firestore] getReferralOwner error:", err);
  }

  return null;
}

// ── Registrations & Filtration ──────────────────────────────────────────────

export async function getEventRegistrations(eventId: string): Promise<FirestoreRegistration[]> {
  if (typeof window === "undefined") return [];
  try {
    await auth.authStateReady();
  } catch {
    // Ignore authStateReady errors
  }
  if (!auth.currentUser) return [];
  try {
    const regRef = collection(db, "event_registrations");
    const strId = String(eventId);
    const numId = Number(eventId);
    const hasNum = !Number.isNaN(numId) && String(numId) === strId;

    const snapshot = await getDocs(query(regRef, where("event_id", "==", strId)));
    const map = new Map<string, FirestoreRegistration>();

    for (const docSnap of snapshot.docs) {
      map.set(docSnap.id, normalizeRegistrationDoc(docSnap.data() as Record<string, unknown>, docSnap.id));
    }

    if (hasNum) {
      try {
        const snapNum = await getDocs(query(regRef, where("event_id", "==", numId)));
        for (const docSnap of snapNum.docs) {
          map.set(docSnap.id, normalizeRegistrationDoc(docSnap.data() as Record<string, unknown>, docSnap.id));
        }
      } catch {
        // Numeric query fallback ignored if index requires exact type
      }
    }

    const list = Array.from(map.values());
    return list.sort((a, b) => {
      const timeA = parseFirestoreDate(a.registered_at)?.getTime() ?? 0;
      const timeB = parseFirestoreDate(b.registered_at)?.getTime() ?? 0;
      return timeB - timeA;
    });
  } catch (error: unknown) {
    if (isFirestorePermissionError(error)) {
      console.warn(`[Firestore] getEventRegistrations: access restricted for event ${eventId}`);
    } else {
      console.error(`[Firestore] getEventRegistrations error for ${eventId}:`, error);
    }
    return [];
  }
}

export function subscribeEventRegistrations(
  eventId: string,
  callback: (registrations: FirestoreRegistration[]) => void,
  onError?: (error: Error) => void,
): () => void {
  if (typeof window === "undefined") {
    return () => {
      // No-op on server
    };
  }
  if (!auth.currentUser) {
    return () => {
      // No-op if user is not authenticated yet
    };
  }

  try {
    const regRef = collection(db, "event_registrations");
    const strId = String(eventId);
    const numId = Number(eventId);
    const hasNum = !Number.isNaN(numId) && String(numId) === strId;

    const q = hasNum
      ? query(regRef, where("event_id", "in", [strId, numId]))
      : query(regRef, where("event_id", "==", strId));

    return onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((docSnap) =>
          normalizeRegistrationDoc(docSnap.data() as Record<string, unknown>, docSnap.id),
        );

        list.sort((a, b) => {
          const timeA = parseFirestoreDate(a.registered_at)?.getTime() ?? 0;
          const timeB = parseFirestoreDate(b.registered_at)?.getTime() ?? 0;
          return timeB - timeA;
        });

        callback(list);
      },
      (error) => {
        if (isFirestorePermissionError(error)) {
          console.warn(`[Firestore] subscribeEventRegistrations: access restricted for event ${eventId}`);
        } else {
          console.warn(`[Firestore] subscribeEventRegistrations error for ${eventId}:`, error);
        }
        onError?.(error);
      },
    );
  } catch (err) {
    console.warn(`[Firestore] Failed to subscribe to event registrations for ${eventId}:`, err);
    return () => {
      // No-op on error
    };
  }
}

export async function getMemberRegistrations(
  memberId?: string,
  memberEmail?: string,
): Promise<FirestoreRegistration[]> {
  if (typeof window === "undefined") return [];
  if (!auth.currentUser) return [];
  try {
    const regRef = collection(db, "event_registrations");
    let registrations: FirestoreRegistration[] = [];

    if (memberEmail) {
      const normalizedEmail = memberEmail.trim().toLowerCase();
      const q = query(regRef, where("member_email", "==", normalizedEmail));
      const snapshot = await getDocs(q);
      registrations = snapshot.docs.map((docSnap) =>
        normalizeRegistrationDoc(docSnap.data() as Record<string, unknown>, docSnap.id),
      );
    } else if (memberId) {
      const q = query(regRef, where("member_id", "==", memberId));
      const snapshot = await getDocs(q);
      registrations = snapshot.docs.map((docSnap) =>
        normalizeRegistrationDoc(docSnap.data() as Record<string, unknown>, docSnap.id),
      );
    }

    return registrations.sort((a, b) => {
      const timeA = parseFirestoreDate(a.registered_at)?.getTime() ?? 0;
      const timeB = parseFirestoreDate(b.registered_at)?.getTime() ?? 0;
      return timeB - timeA;
    });
  } catch (error) {
    console.warn("[Firestore] getMemberRegistrations warning:", error);
    return [];
  }
}

export async function checkExistingRegistration(
  eventId: string,
  memberId?: string,
  memberEmail?: string,
): Promise<FirestoreRegistration | null> {
  if (typeof window === "undefined") return null;
  if (!auth.currentUser) return null;
  try {
    const normalizedEmail = (memberEmail ?? "").trim().toLowerCase();
    const eventIdStr = String(eventId);
    const regRef = collection(db, "event_registrations");

    // 1. Check direct doc ID: `${eventIdStr}_${memberId}`
    if (memberId) {
      const docId = `${eventIdStr}_${memberId}`;
      try {
        const directDoc = await getDoc(doc(db, "event_registrations", docId));
        if (directDoc.exists()) {
          return normalizeRegistrationDoc(directDoc.data() as Record<string, unknown>, directDoc.id);
        }
      } catch (docErr) {
        console.warn(`[Firestore] directDoc lookup warning for ${docId}:`, docErr);
      }
    }

    // 2. Query scoped directly to the caller's member ID (avoids listing all event attendees)
    if (memberId) {
      try {
        const memberQuery = query(
          regRef,
          where("event_id", "==", eventIdStr),
          where("member_id", "==", String(memberId)),
        );
        const snap = await getDocs(memberQuery);
        if (!snap.empty) {
          return normalizeRegistrationDoc(snap.docs[0].data() as Record<string, unknown>, snap.docs[0].id);
        }
      } catch (queryErr) {
        console.warn("[Firestore] memberQuery fallback warning:", queryErr);
      }
    }

    // 3. Fallback scoped query by verified email
    if (normalizedEmail) {
      try {
        const emailQuery = query(
          regRef,
          where("event_id", "==", eventIdStr),
          where("member_email", "==", normalizedEmail),
        );
        const snap = await getDocs(emailQuery);
        if (!snap.empty) {
          return normalizeRegistrationDoc(snap.docs[0].data() as Record<string, unknown>, snap.docs[0].id);
        }
      } catch (queryErr) {
        console.warn("[Firestore] emailQuery fallback warning:", queryErr);
      }
    }

    return null;
  } catch (error) {
    console.warn("[Firestore] checkExistingRegistration error:", error);
    return null;
  }
}

export async function getRegistrationById(registrationId: string): Promise<FirestoreRegistration | null> {
  if (typeof window === "undefined" || !registrationId) return null;
  try {
    const docRef = doc(db, "event_registrations", registrationId);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return normalizeRegistrationDoc(snap.data() as Record<string, unknown>, snap.id);
    }
  } catch (err) {
    console.warn(`[Firestore] getRegistrationById error for ${registrationId}:`, err);
  }
  return null;
}

/**
 * Evaluates venue, session, ticket, bundle, and merchandise stock quotas against an event snapshot.
 * Reused both as a pre-transaction fast-fail and inside `runTransaction` to prevent TOCTOU overselling.
 */
function evaluateRegistrationCapacityAndStock(
  eventData: FirestoreEvent,
  registration: Omit<FirestoreRegistration, "id">,
  authoritativeTimeMillis: number,
  options: { initialWaitlisted: boolean; allowAutoWaitlist: boolean },
): { isWaitlisted: boolean } {
  let isWaitlisted = options.initialWaitlisted;
  const allowWaitlist = options.allowAutoWaitlist && eventData.allow_waitlist !== false;

  if (!isWaitlisted) {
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
      if (isCurated) {
        if (Number(eventData.total_approved || 0) >= venueCapacity) {
          if (allowWaitlist) {
            isWaitlisted = true;
          } else {
            throw new Error(
              `Registration is already full. The venue capacity (${venueCapacity} approved attendees) has been reached.`,
            );
          }
        }
      } else {
        if (Number(eventData.total_registrations || 0) >= venueCapacity) {
          if (allowWaitlist) {
            isWaitlisted = true;
          } else {
            throw new Error(
              `Registration is already full. The maximum capacity of ${venueCapacity} attendees has been reached.`,
            );
          }
        }
      }
    }

    // 2. Session capacity check
    if (!isWaitlisted && registration.session_id) {
      const matchingSession = eventData.sessions?.find((s) => s.id === registration.session_id);
      if (matchingSession && matchingSession.capacity > 0) {
        const currentCount = matchingSession.total_registered || 0;
        if (currentCount >= matchingSession.capacity) {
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

    // 3. Ticket sales window and capacity check
    const isUsingBundleVoucher = Boolean(registration.voucher_code?.trim().toUpperCase().startsWith("BNDL-"));

    if (!isWaitlisted && registration.ticket_id && eventData.tickets) {
      const matchingTicket = eventData.tickets.find((t) => t.id === registration.ticket_id);
      if (matchingTicket) {
        if (matchingTicket.status === "hidden") {
          throw new Error(`The ticket tier "${matchingTicket.name}" is not open for registration.`);
        }
        if (matchingTicket.status === "sold_out") {
          throw new Error(`The ticket tier "${matchingTicket.name}" is sold out.`);
        }
        // Bundle friend vouchers are exempt from ticket sales window restrictions
        if (!isUsingBundleVoucher && matchingTicket.sales_start_date && matchingTicket.sales_start_date.trim() !== "") {
          const startTime = new Date(matchingTicket.sales_start_date).getTime();
          if (!Number.isNaN(startTime) && authoritativeTimeMillis < startTime) {
            throw new Error(`Sales for ticket "${matchingTicket.name}" have not started yet.`);
          }
        }
        if (!isUsingBundleVoucher && matchingTicket.sales_end_date && matchingTicket.sales_end_date.trim() !== "") {
          const endTime = new Date(matchingTicket.sales_end_date).getTime();
          if (!Number.isNaN(endTime) && authoritativeTimeMillis > endTime) {
            throw new Error(`Sales for ticket "${matchingTicket.name}" have ended.`);
          }
        }
        if (typeof matchingTicket.capacity === "number" && matchingTicket.capacity > 0) {
          const currentTicketCount = matchingTicket.total_registered || 0;
          if (currentTicketCount >= matchingTicket.capacity) {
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

    // 4. Bundle package sales window and capacity check
    if (!isWaitlisted && registration.bundle_id && eventData.bundles) {
      const matchingBundle = eventData.bundles.find((b) => b.id === registration.bundle_id);
      if (matchingBundle) {
        if (matchingBundle.status === "hidden") {
          throw new Error(`The bundling package "${matchingBundle.name}" is not open for registration.`);
        }
        if (matchingBundle.status === "sold_out") {
          throw new Error(`The bundling package "${matchingBundle.name}" is sold out.`);
        }
        if (matchingBundle.sales_start_date && matchingBundle.sales_start_date.trim() !== "") {
          const startTime = new Date(matchingBundle.sales_start_date).getTime();
          if (!Number.isNaN(startTime) && authoritativeTimeMillis < startTime) {
            throw new Error(`Sales for package "${matchingBundle.name}" have not started yet.`);
          }
        }
        if (matchingBundle.sales_end_date && matchingBundle.sales_end_date.trim() !== "") {
          const endTime = new Date(matchingBundle.sales_end_date).getTime();
          if (!Number.isNaN(endTime) && authoritativeTimeMillis > endTime) {
            throw new Error(`Sales for package "${matchingBundle.name}" have ended.`);
          }
        }
        if (typeof matchingBundle.capacity === "number" && matchingBundle.capacity > 0) {
          const currentBundleCount = matchingBundle.total_registered || 0;
          if (currentBundleCount >= matchingBundle.capacity) {
            if (allowWaitlist) {
              isWaitlisted = true;
            } else {
              throw new Error(
                `The package "${matchingBundle.name}" is sold out (${matchingBundle.capacity} packages).`,
              );
            }
          }
        }
      }
    }

    // 5. Merchandise sales window and availability check
    if (registration.selected_merchandise && registration.selected_merchandise.length > 0 && eventData.merchandise) {
      for (const order of registration.selected_merchandise) {
        const matchingMerch = eventData.merchandise.find((m) => m.id === order.id);
        if (matchingMerch) {
          if (matchingMerch.status === "out_of_stock") {
            throw new Error(`The merchandise item "${matchingMerch.name}" is out of stock.`);
          }
          if (matchingMerch.status === "draft" || matchingMerch.status === "hidden") {
            throw new Error(`The merchandise item "${matchingMerch.name}" is currently not available.`);
          }
          if (matchingMerch.sales_start_date && matchingMerch.sales_start_date.trim() !== "") {
            const startTime = new Date(matchingMerch.sales_start_date).getTime();
            if (!Number.isNaN(startTime) && authoritativeTimeMillis < startTime) {
              throw new Error(`Sales for merchandise "${matchingMerch.name}" have not started yet.`);
            }
          }
          if (matchingMerch.sales_end_date && matchingMerch.sales_end_date.trim() !== "") {
            const endTime = new Date(matchingMerch.sales_end_date).getTime();
            if (!Number.isNaN(endTime) && authoritativeTimeMillis > endTime) {
              throw new Error(`Sales for merchandise "${matchingMerch.name}" have ended.`);
            }
          }

          // Stock quota checks
          const orderQty = order.quantity || 1;
          if (matchingMerch.stock !== null && matchingMerch.stock !== undefined) {
            const currentSold = matchingMerch.total_sold ?? 0;
            if (currentSold + orderQty > matchingMerch.stock) {
              const remaining = Math.max(0, matchingMerch.stock - currentSold);
              throw new Error(
                remaining > 0
                  ? `Only ${remaining} item(s) left in stock for "${matchingMerch.name}".`
                  : `The merchandise item "${matchingMerch.name}" is sold out.`,
              );
            }
          }

          // Variation-level stock quota checks
          if (order.selected_variations && matchingMerch.variations) {
            for (const [varName, chosenOpt] of Object.entries(order.selected_variations)) {
              const matchingVar = matchingMerch.variations.find((v) => v.name.toLowerCase() === varName.toLowerCase());
              const detail = matchingVar?.option_details?.[chosenOpt];
              if (detail?.stock !== null && detail?.stock !== undefined) {
                const optSold = detail.total_sold ?? 0;
                if (optSold + orderQty > detail.stock) {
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
    }
  }

  return { isWaitlisted };
}

export async function registerMemberForEvent(
  registration: Omit<FirestoreRegistration, "id">,
): Promise<{ registrationId: string; bundleVouchers?: BundleIssuedVoucher[]; status: RegistrationStatus }> {
  if (typeof window === "undefined") throw new Error("Registration must be performed from client");

  // Ensure Firebase Auth state is fully restored on client before making Firestore calls
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady();
  }
  const currentAuthUser = auth.currentUser;
  const effectiveMemberId = currentAuthUser?.uid ?? registration.member_id;

  if (!effectiveMemberId || !registration.member_email.trim()) {
    throw new Error("You must join the community by signing in with Google before registering.");
  }
  const normalizedEmail = registration.member_email.trim().toLowerCase();
  const eventIdStr = String(registration.event_id);

  // 1. Check if member / email already registered for this event
  const existing = await checkExistingRegistration(eventIdStr, effectiveMemberId, normalizedEmail);
  if (
    existing &&
    existing.status !== "canceled" &&
    existing.status !== "cancelled" &&
    existing.refund_request?.status !== "refund_completed"
  ) {
    throw new Error(`Email ${normalizedEmail} is already registered for this event.`);
  }

  // 2. Validate sales window eligibility against server-authoritative clock and get NTP timestamp
  const { validateRegistrationEligibilityAction } = await import("@/server/event-registration-actions");
  const salesEligibility = await validateRegistrationEligibilityAction({
    eventId: eventIdStr,
    ticketId: registration.ticket_id,
    bundleId: registration.bundle_id,
    selectedMerchandise: registration.selected_merchandise,
  });

  if (!salesEligibility.valid) {
    throw new Error(salesEligibility.error || "Event registration is currently not open.");
  }

  const authoritativeTimeIso = salesEligibility.serverTimeIso;
  const authoritativeTimeMillis = salesEligibility.serverTimeMillis;

  // 3. Fetch event document to validate session capacity and evaluate curation mode
  let eventData: FirestoreEvent | null = null;
  const eventRef = doc(db, "events", eventIdStr);
  try {
    const eventSnap = await getDoc(eventRef);
    if (eventSnap.exists()) {
      eventData = eventSnap.data() as FirestoreEvent;
    }
  } catch (eventErr) {
    console.warn("[Firestore] Could not load event document in registerMemberForEvent:", eventErr);
  }

  // Paid submissions that already generated a DOKU invoice must reject cleanly on sold-out rather than silently waitlisting
  const hasGeneratedPaymentLink = Boolean(registration.payment_invoice_number || registration.payment_url);

  // Pre-transaction fast-fail capacity & stock check (re-verified atomically inside runTransaction)
  let isWaitlisted = registration.status === "waitlisted";
  if (eventData) {
    const preCheck = evaluateRegistrationCapacityAndStock(eventData, registration, authoritativeTimeMillis, {
      initialWaitlisted: isWaitlisted,
      allowAutoWaitlist: !hasGeneratedPaymentLink,
    });
    isWaitlisted = preCheck.isWaitlisted;
  }

  // 3. Enforce registration status:
  // If waitlisted, status is "waitlisted". Otherwise default is "pending".
  const resolvedStatus: RegistrationStatus = isWaitlisted ? "waitlisted" : registration.status;

  const regId = `${eventIdStr}_${effectiveMemberId}`;
  const docRef = doc(db, "event_registrations", regId);

  const preEventSessionsForDefault = (eventData?.sessions ?? []).filter((s) => s.include_in_registration !== false);
  const resolvedSessionTitle =
    registration.session_title ??
    (preEventSessionsForDefault.length > 0
      ? preEventSessionsForDefault[0].title
      : eventData?.default_session_name?.trim() || "Main Event");

  // Include session_id, session_title and payment metadata inside answers for backward compatibility
  const updatedAnswers = {
    ...(registration.answers ?? {}),
    ...(registration.session_id ? { session_id: registration.session_id } : {}),
    ...(registration.payment_invoice_number ? { payment_invoice_number: registration.payment_invoice_number } : {}),
    ...(registration.payment_request_id ? { payment_request_id: registration.payment_request_id } : {}),
    session_title: resolvedSessionTitle,
    Session: registration.answers?.Session ?? resolvedSessionTitle,
  };

  const initialStatusLog: RegistrationStatusLog = {
    id: `log_${authoritativeTimeMillis}_initial`,
    status: resolvedStatus,
    changed_at: authoritativeTimeIso,
    changed_by_id: effectiveMemberId,
    changed_by_name: registration.member_name || "Applicant",
    notes: isWaitlisted ? "Registered on waitlist as event capacity was reached." : "Initial registration submitted.",
  };

  // Guard against oversized base64 data URIs exceeding Firestore constraints
  const safePictureUrl =
    registration.event_picture_url && registration.event_picture_url.length <= 500000
      ? registration.event_picture_url
      : undefined;
  const safeBannerUrl =
    registration.event_banner_url && registration.event_banner_url.length <= 500000
      ? registration.event_banner_url
      : undefined;
  const safeAvatar =
    registration.member_avatar && registration.member_avatar.length <= 500000 ? registration.member_avatar : undefined;

  // Generate friend vouchers if this registration includes a bundle with multiple tickets
  // ONLY if the registration is immediately confirmed (e.g. free event/bundle where status is approved/registered).
  // For paid bundles, vouchers are generated only when status becomes paid_and_registered upon confirmed payment.
  let issuedBundleVouchers: BundleIssuedVoucher[] | undefined;
  let newFriendVouchers: EventVoucher[] = [];

  const isImmediatelyConfirmed =
    resolvedStatus === "approved" || resolvedStatus === "paid_and_registered" || resolvedStatus === "registered";

  if (isImmediatelyConfirmed && registration.bundle_id && eventData?.bundles) {
    const matchingBundle = eventData.bundles.find((b) => b.id === registration.bundle_id);
    if (matchingBundle && (matchingBundle.ticket_quantity ?? 1) > 1 && matchingBundle.generate_vouchers !== false) {
      const matchingTicketTier = eventData.tickets?.find((t) => t.id === matchingBundle.ticket_id);
      const generated = generateBundleFriendVouchers({
        bundle: matchingBundle,
        buyerRegistrationId: regId,
        buyerMemberId: effectiveMemberId,
        buyerName: registration.member_name || "Bundle Purchaser",
        buyerEmail: normalizedEmail,
        ticketTier: matchingTicketTier,
        eventStartDate: eventData.start_date,
      });
      issuedBundleVouchers = generated.registrationVouchers;
      newFriendVouchers = generated.newEventVouchers;
    }
  }

  const refSettings = await getReferralProgramSettings();
  const selectedTicketTier = registration.ticket_id
    ? eventData?.tickets?.find((t) => t.id === registration.ticket_id)
    : undefined;
  const selectedTicketPrice = selectedTicketTier ? selectedTicketTier.price : undefined;
  const eligibility = isReferralEligibleForEvent(refSettings, eventData, selectedTicketPrice);
  const isEventExcludedFromReferral = !eligibility.eligible;

  const cleanPayload = sanitizeFirestoreData<FirestoreRegistration>({
    ...registration,
    ...(isEventExcludedFromReferral
      ? {
          referral_code: undefined,
          referrer_member_id: undefined,
          referrer_name: undefined,
          referral_discount_type: undefined,
          referral_discount_percent: undefined,
          referral_discount_amount: undefined,
        }
      : {}),
    bundle_vouchers: issuedBundleVouchers ?? (isImmediatelyConfirmed ? registration.bundle_vouchers : undefined),
    member_id: effectiveMemberId,
    event_picture_url: safePictureUrl,
    event_banner_url: safeBannerUrl,
    member_avatar: safeAvatar,
    ticket_id: registration.ticket_id != null ? String(registration.ticket_id) : DEFAULT_REGULAR_TICKET_ID,
    ticket_name: registration.ticket_name ?? DEFAULT_REGULAR_TICKET_NAME,
    ticket_type: registration.ticket_type ?? "free",
    ticket_price: typeof registration.ticket_price === "number" ? registration.ticket_price : 0,
    session_id: registration.session_id != null ? String(registration.session_id) : undefined,
    session_title: resolvedSessionTitle,
    bundle_id: registration.bundle_id != null ? String(registration.bundle_id) : undefined,
    payment_amount: typeof registration.payment_amount === "number" ? registration.payment_amount : undefined,
    payment_expired_datetime:
      registration.payment_expired_datetime != null ? String(registration.payment_expired_datetime) : undefined,
    status: resolvedStatus,
    answers: updatedAnswers,
    event_id: eventIdStr,
    member_email: normalizedEmail,
    id: regId,
    registered_at: authoritativeTimeIso,
    registered_at_millis: authoritativeTimeMillis,
    status_logs: [initialStatusLog],
  });

  // Re-registering over a canceled/refunded doc: overwrite it fully (no merge) so stale review, check-in,
  // payment and refund fields don't leak into the new registration. Past refunds move to refund_history.
  const isReRegistration = Boolean(existing && existing.id === regId);
  const combinedRefundHistory = [
    ...(registration.refund_history ?? []),
    ...(isReRegistration ? (existing?.refund_history ?? []) : []),
    ...(isReRegistration && existing?.refund_request ? [existing.refund_request] : []),
  ];
  const seenRefundKeys = new Set<string>();
  const refundHistory = combinedRefundHistory.filter((r) => {
    const key = `${r.requested_at}_${r.status}_${r.refund_amount}`;
    if (seenRefundKeys.has(key)) return false;
    seenRefundKeys.add(key);
    return true;
  });
  const writePayload = refundHistory.length > 0 ? { ...cleanPayload, refund_history: refundHistory } : cleanPayload;

  // ── ATOMIC REGISTRATION & VOUCHER TRANSACTION ─────────────────────────────
  // Validates voucher existence, active status, validity dates, and usage_limit
  // atomically before writing the registration and incrementing times_used.
  const normalizedVoucherCode = registration.voucher_code?.trim().toUpperCase();
  const vDocRef = normalizedVoucherCode ? doc(db, "event_vouchers", `${eventIdStr}_${normalizedVoucherCode}`) : null;

  let finalCommittedStatus: RegistrationStatus = resolvedStatus;
  try {
    finalCommittedStatus = await runTransaction(db, async (transaction) => {
      // 1. Transactional Reads
      let voucherData: EventVoucher | null = null;
      let purchaserRegRef: ReturnType<typeof doc> | null = null;
      let purchaserRegData: FirestoreRegistration | null = null;

      if (vDocRef) {
        const vSnap = await transaction.get(vDocRef);
        if (!vSnap.exists()) {
          throw new Error(`Voucher "${normalizedVoucherCode}" is invalid or does not exist.`);
        }
        voucherData = vSnap.data() as EventVoucher;

        if (voucherData.status !== "active") {
          throw new Error(voucherData.status === "expired" ? "This voucher has expired." : "This voucher is inactive.");
        }

        const isBundleFriendVoucher = Boolean(
          voucherData.source_bundle_id ||
            (typeof voucherData.code === "string" && voucherData.code.trim().toUpperCase().startsWith("BNDL-")),
        );

        if (!isBundleFriendVoucher) {
          if (voucherData.start_date && authoritativeTimeMillis < new Date(voucherData.start_date).getTime()) {
            throw new Error("This voucher is not active yet.");
          }
          if (voucherData.end_date && authoritativeTimeMillis > new Date(voucherData.end_date).getTime()) {
            throw new Error("This voucher has expired.");
          }
        }

        const currentTimesUsed = voucherData.times_used ?? 0;
        if (
          voucherData.usage_limit !== null &&
          voucherData.usage_limit !== undefined &&
          currentTimesUsed >= voucherData.usage_limit
        ) {
          throw new Error("This voucher has reached its maximum redemption limit.");
        }

        if (voucherData.source_registration_id) {
          purchaserRegRef = doc(db, "event_registrations", voucherData.source_registration_id);
          const pSnap = await transaction.get(purchaserRegRef);
          if (pSnap.exists()) {
            purchaserRegData = pSnap.data() as FirestoreRegistration;
          }
        }
      }

      const eventSnap = await transaction.get(eventRef);
      const currentEventData: FirestoreEvent | null = eventSnap.exists()
        ? (eventSnap.data() as FirestoreEvent)
        : eventData;

      // Re-verify venue, session, ticket, bundle, and merchandise stock atomically inside the transaction
      let txIsWaitlisted = isWaitlisted;
      if (currentEventData) {
        const txCheck = evaluateRegistrationCapacityAndStock(currentEventData, registration, authoritativeTimeMillis, {
          initialWaitlisted: txIsWaitlisted,
          allowAutoWaitlist: !hasGeneratedPaymentLink,
        });
        txIsWaitlisted = txCheck.isWaitlisted;
      }

      const txResolvedStatus: RegistrationStatus = txIsWaitlisted ? "waitlisted" : resolvedStatus;
      const flippedToWaitlist = txIsWaitlisted && !isWaitlisted;
      const txWritePayload: FirestoreRegistration = flippedToWaitlist
        ? sanitizeFirestoreData<FirestoreRegistration>({
            ...writePayload,
            status: "waitlisted",
            bundle_vouchers: undefined,
            status_logs: [
              {
                ...initialStatusLog,
                status: "waitlisted",
                notes: "Registered on waitlist as event capacity was reached.",
              },
            ],
          })
        : writePayload;

      // 2. Transactional Writes
      // Write the registration document
      if (isReRegistration) {
        transaction.set(docRef, txWritePayload);
      } else {
        transaction.set(docRef, txWritePayload, { merge: true });
      }

      // Atomically update voucher document with +1 times_used and redemption metadata
      if (vDocRef && voucherData) {
        const nextTimesUsed = (voucherData.times_used ?? 0) + 1;
        transaction.update(vDocRef, {
          times_used: nextTimesUsed,
          redeemed_by_member_id: effectiveMemberId,
          redeemed_by_name: registration.member_name || undefined,
          redeemed_by_email: normalizedEmail,
          redeemed_at: authoritativeTimeIso,
          updated_at: authoritativeTimeIso,
        });

        if (purchaserRegRef && purchaserRegData && Array.isArray(purchaserRegData.bundle_vouchers)) {
          const updatedBuyerVouchers = purchaserRegData.bundle_vouchers.map((bv) => {
            if (bv.code.toUpperCase() === normalizedVoucherCode) {
              return {
                ...bv,
                status: "redeemed" as const,
                redeemed_by_member_id: effectiveMemberId,
                redeemed_by_name: registration.member_name || "Friend",
                redeemed_by_email: normalizedEmail,
                redeemed_at: authoritativeTimeIso,
              };
            }
            return bv;
          });
          transaction.update(purchaserRegRef, {
            bundle_vouchers: updatedBuyerVouchers,
            updated_at: authoritativeTimeIso,
          });
        }
      }

      // Update event counters if event document exists
      if (currentEventData) {
        const isCurated = Boolean(currentEventData.curation_mode ?? currentEventData.requires_approval);
        const isSeatConsumingRegistration =
          txResolvedStatus === "approved" ||
          txResolvedStatus === "paid_and_registered" ||
          txResolvedStatus === "registered" ||
          (!isCurated && txResolvedStatus !== "waitlisted" && txResolvedStatus !== "rejected");

        const currentCount =
          typeof currentEventData.total_registrations === "number" ? currentEventData.total_registrations : 0;
        const currentWaitlistCount =
          typeof currentEventData.total_waitlisted === "number" ? currentEventData.total_waitlisted : 0;

        const updateData: Record<string, unknown> = {
          total_registrations: currentCount + 1,
          ...(txResolvedStatus === "approved" ? { total_approved: (currentEventData.total_approved ?? 0) + 1 } : {}),
          ...(txIsWaitlisted ? { total_waitlisted: currentWaitlistCount + 1 } : {}),
          updated_at: authoritativeTimeIso,
        };

        if (registration.session_id && Array.isArray(currentEventData.sessions)) {
          updateData.sessions = currentEventData.sessions.map((sess) => {
            if (sess.id === registration.session_id) {
              return {
                ...sess,
                total_registered: (sess.total_registered ?? 0) + (isSeatConsumingRegistration ? 1 : 0),
              };
            }
            return sess;
          });
        }

        if (registration.ticket_id && Array.isArray(currentEventData.tickets)) {
          updateData.tickets = currentEventData.tickets.map((t) => {
            if (t.id === registration.ticket_id) {
              return {
                ...t,
                total_registered: (t.total_registered ?? 0) + (isSeatConsumingRegistration ? 1 : 0),
              };
            }
            return t;
          });
        }

        if (registration.bundle_id && Array.isArray(currentEventData.bundles)) {
          updateData.bundles = currentEventData.bundles.map((b) => {
            if (b.id === registration.bundle_id) {
              return {
                ...b,
                total_registered: (b.total_registered ?? 0) + (isSeatConsumingRegistration ? 1 : 0),
              };
            }
            return b;
          });
        }

        if (
          isSeatConsumingRegistration &&
          Array.isArray(registration.selected_merchandise) &&
          registration.selected_merchandise.length > 0 &&
          Array.isArray(currentEventData.merchandise)
        ) {
          const orderMap = new Map<string, SelectedMerchandiseOrder>();
          for (const order of registration.selected_merchandise) {
            orderMap.set(order.id, order);
          }

          const updatedMerchandise = currentEventData.merchandise.map((item) => {
            const matchingOrder = orderMap.get(item.id);
            if (!matchingOrder) return item;

            const addedQty = matchingOrder.quantity || 1;
            const nextItemSold = (item.total_sold ?? 0) + addedQty;

            let updatedVariations = item.variations;
            if (matchingOrder.selected_variations && Array.isArray(item.variations)) {
              updatedVariations = item.variations.map((v) => {
                const selectedOpt = matchingOrder.selected_variations?.[v.name];
                if (!selectedOpt) return v;

                const details = { ...(v.option_details || {}) };
                const currentDetail = details[selectedOpt] || {};
                details[selectedOpt] = {
                  ...currentDetail,
                  total_sold: (currentDetail.total_sold ?? 0) + addedQty,
                };

                return {
                  ...v,
                  option_details: details,
                };
              });
            }

            return {
              ...item,
              total_sold: nextItemSold,
              variations: updatedVariations,
            };
          });

          updateData.merchandise = updatedMerchandise;
        }

        transaction.update(eventRef, sanitizeFirestoreData(updateData));
      }

      return txResolvedStatus;
    });
  } catch (txErr) {
    console.error("[registerMemberForEvent] Failed atomic registration transaction:", txErr, {
      regId,
      effectiveMemberId,
      status: resolvedStatus,
      isReRegistration,
      voucherCode: normalizedVoucherCode,
    });
    const errCode = (txErr as { code?: string } | null)?.code;
    const errMessage = txErr instanceof Error ? txErr.message : String(txErr);
    if (errCode === "aborted" || /too much contention/i.test(errMessage)) {
      throw new Error("High registration traffic right now. Please tap Register again in a moment.");
    }
    throw txErr;
  }

  // Track final committed status (waitlist flip inside runTransaction suppresses friend voucher issuance)
  const finalStatus: RegistrationStatus = finalCommittedStatus;
  const finalBundleVouchers = finalStatus === "waitlisted" ? undefined : issuedBundleVouchers;
  const friendVouchersToSave = finalStatus === "waitlisted" ? [] : newFriendVouchers;

  // Save newly generated friend vouchers to private event_vouchers collection
  if (friendVouchersToSave.length > 0) {
    try {
      const friendBatch = writeBatch(db);
      for (const fv of friendVouchersToSave) {
        const fvDocRef = doc(db, "event_vouchers", `${eventIdStr}_${fv.code.trim().toUpperCase()}`);
        friendBatch.set(fvDocRef, {
          ...fv,
          event_id: eventIdStr,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }
      await friendBatch.commit();
    } catch (fErr) {
      console.warn("[Firestore] Failed saving bundle friend vouchers to event_vouchers:", fErr);
    }
  }

  // 4. Process Referral Redemption & Award Points
  if (registration.referral_code && !isEventExcludedFromReferral) {
    try {
      const refCode = registration.referral_code.trim().toUpperCase();
      const membersRef = collection(db, "members");
      const qRef = query(membersRef, where("referral_code", "==", refCode), limit(1));
      const refSnap = await getDocs(qRef);

      if (!refSnap.empty) {
        const referrerDoc = refSnap.docs[0];
        const referrerData = referrerDoc.data() as FirestoreMember;
        const referrerId = referrerDoc.id;

        // Ensure not self-referral and role is not blocked from redemption
        const blockedRoles = refSettings.blocked_redemption_roles ?? [];
        const roleCategory = getMemberRoleCategory(referrerData);
        const isBlocked = roleCategory && blockedRoles.includes(roleCategory);

        if (referrerId !== effectiveMemberId && !isBlocked) {
          const pointsAwarded =
            typeof refSettings.points_per_referral === "number" ? refSettings.points_per_referral : 10;

          // 1. Atomically increment referrer points and referrals_count
          await updateDoc(
            doc(db, "members", referrerId),
            sanitizeFirestoreData({
              referral_points: increment(pointsAwarded),
              referrals_count: increment(1),
              updated_at: new Date().toISOString(),
            }),
          );

          // 2. Mark referee member doc as having redeemed their 1-time referral
          await updateDoc(
            doc(db, "members", effectiveMemberId),
            sanitizeFirestoreData({
              has_used_referral: true,
              referred_by_code: refCode,
              updated_at: new Date().toISOString(),
            }),
          );

          // 3. Record redemption transaction in referral_redemptions collection
          const redemptionId = `${effectiveMemberId}_${regId}`;
          const redemptionDocRef = doc(db, "referral_redemptions", redemptionId);
          await setDoc(
            redemptionDocRef,
            sanitizeFirestoreData<ReferralRedemption>({
              id: redemptionId,
              referrer_id: referrerId,
              referrer_name: referrerData.name || "GDG Member",
              referrer_email: referrerData.email || "",
              referrer_code: refCode,
              referee_id: effectiveMemberId,
              referee_name: registration.member_name ?? "Applicant",
              referee_email: normalizedEmail,
              event_id: eventIdStr,
              event_title: registration.event_title ?? eventData?.title ?? "GDG Event",
              ticket_id: registration.ticket_id,
              ticket_name: registration.ticket_name,
              ticket_type: registration.ticket_type,
              ticket_price: registration.ticket_price,
              discount_type:
                registration.referral_discount_type ?? (registration.referral_discount_amount ? "fixed" : "percentage"),
              discount_percentage: registration.referral_discount_percent ?? 0,
              discount_amount: registration.referral_discount_amount ?? 0,
              points_awarded: pointsAwarded,
              created_at: new Date().toISOString(),
            }),
            { merge: true },
          );
        }
      }
    } catch (refErr) {
      console.warn("[registerMemberForEvent] Failed to process referral redemption:", refErr);
    }
  }

  return {
    registrationId: regId,
    bundleVouchers: finalBundleVouchers,
    status: finalStatus,
  };
}

export function isRegistrationSeatOccupied(reg: FirestoreRegistration, isCurated: boolean): boolean {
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

/**
 * Recalculates all event-level capacity and operational counters from actual registrations:
 * - total_registrations
 * - total_approved
 * - total_waitlisted
 * - total_checked_in
 * - sessions[].total_registered (tracks capacity filled per session)
 * - tickets[].total_registered (tracks capacity filled per ticket)
 * - bundles[].total_registered (tracks capacity filled per bundle)
 *
 * For curated events (requires_approval / curation_mode):
 * Capacity is consumed ONLY when an attendee status is approved (or attended, paid_and_registered, registered, or waiting_for_payment).
 * Pending applicants do not consume session/ticket capacity until approved.
 *
 * For non-curated events:
 * Active registrations (non-rejected, non-cancelled, non-expired, non-waitlisted) consume capacity immediately.
 */
export async function recalculateEventCapacityCounters(
  eventId: string,
  existingRegistrations?: FirestoreRegistration[],
): Promise<{
  sessions?: EventSession[];
  tickets?: EventTicketTier[];
  bundles?: EventBundlePackage[];
  merchandise?: EventMerchandiseItem[];
} | null> {
  if (typeof window === "undefined") return null;

  try {
    const eventIdStr = String(eventId);
    const eventRef = doc(db, "events", eventIdStr);
    const eventSnap = await getDoc(eventRef);
    if (!eventSnap.exists()) return null;

    const eventData = eventSnap.data() as FirestoreEvent;
    let registrations = existingRegistrations;
    if (!registrations) {
      const { getGlobalAuthUser } = await import("@/stores/auth/auth-store");
      const { hasTeamOperationalAccess } = await import("@/lib/auth-roles");
      const currentUser = getGlobalAuthUser();
      if (!hasTeamOperationalAccess(currentUser)) {
        // Non-team users lack permissions to list all event registrations in Firestore rules.
        // Avoid attempting unauthorized queries or overwriting event counters.
        return null;
      }
      registrations = await getEventRegistrations(eventIdStr);
    }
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

    // Filter registrations that occupy session/ticket capacity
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
              Boolean(reg.is_checked_in) &&
              isRegistrationInSession(reg, { sessionId: sess.id, sessionTitle: sess.title })
            );
          }
          return false;
        }).length;

        return {
          ...sess,
          total_registered: count,
          total_checked_in: checkedInCount,
        };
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

        return {
          ...t,
          total_registered: count,
        };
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

        return {
          ...b,
          total_registered: count,
        };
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
              const qty = order.quantity || 1;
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
            details[opt] = {
              ...currentDetail,
              total_sold: vMap[opt] || 0,
            };
          }

          return {
            ...v,
            option_details: details,
          };
        });

        return {
          ...item,
          total_sold: itemSold,
          variations: updatedVariations,
        };
      });
      updatePayload.merchandise = updatedMerchandise;
    }

    await updateDoc(eventRef, sanitizeFirestoreData(updatePayload));

    return {
      sessions: updatedSessions,
      tickets: updatedTickets,
      bundles: updatedBundles,
      merchandise: updatedMerchandise,
    };
  } catch (err) {
    console.warn("[Firestore] Failed to recalculate event capacity counters:", err);
    return null;
  }
}

export async function getEventSessionRegistrationCounts(
  eventId: string,
  isCurated?: boolean,
): Promise<Record<string, number>> {
  if (typeof window === "undefined") return {};
  try {
    const eventData = await getFirestoreEventById(eventId);
    const sessions = eventData?.sessions ?? [];

    const counts: Record<string, number> = {};
    for (const sess of sessions) {
      counts[sess.id] = sess.total_registered ?? 0;
    }

    // Only attempt full registration recalculation if the user is an organizer or staff member.
    // Regular members/guests do not have permissions to query all registrations in Firestore rules,
    // and eventData.sessions[].total_registered already reflects live aggregated session registrations.
    const { getGlobalAuthUser } = await import("@/stores/auth/auth-store");
    const { hasTeamOperationalAccess } = await import("@/lib/auth-roles");
    const currentUser = getGlobalAuthUser();
    if (!hasTeamOperationalAccess(currentUser)) {
      return counts;
    }

    const registrations = await getEventRegistrations(eventId);
    if (registrations.length === 0) {
      return counts;
    }

    const effectiveIsCurated =
      typeof isCurated === "boolean" ? isCurated : Boolean(eventData?.curation_mode ?? eventData?.requires_approval);

    const occupiedRegs = registrations.filter((r) => isRegistrationSeatOccupied(r, effectiveIsCurated));

    for (const sess of sessions) {
      counts[sess.id] = 0;
    }

    for (const reg of occupiedRegs) {
      for (const sess of sessions) {
        if (isRegistrationInSession(reg, { sessionId: sess.id, sessionTitle: sess.title })) {
          counts[sess.id] = (counts[sess.id] ?? 0) + 1;
        }
      }
    }

    return counts;
  } catch (error) {
    console.warn("[Firestore] getEventSessionRegistrationCounts error:", error);
    return {};
  }
}

/**
 * Decrements the voucher's times_used counter when an attendee is rejected, canceled, or removed,
 * and releases bundle friend vouchers back to 'available' if applicable.
 */
export async function revertVoucherUsage(
  eventId: string,
  voucherCode: string,
  regData?: Partial<FirestoreRegistration> | null,
): Promise<void> {
  if (!voucherCode || typeof window === "undefined") return;
  const cleanCode = voucherCode.trim().toUpperCase();
  const eventIdStr = String(eventId);
  const now = new Date().toISOString();

  try {
    const vDocRef = doc(db, "event_vouchers", `${eventIdStr}_${cleanCode}`);
    const vSnap = await getDoc(vDocRef);
    if (vSnap.exists()) {
      const vData = vSnap.data() as EventVoucher;
      const newTimesUsed = Math.max(0, (vData.times_used ?? 1) - 1);
      const isSameRedeemer =
        vData.redeemed_by_member_id === regData?.member_id ||
        (Boolean(regData?.member_email) &&
          vData.redeemed_by_email?.toLowerCase() === regData?.member_email?.trim().toLowerCase());

      await updateDoc(vDocRef, {
        times_used: newTimesUsed,
        ...(isSameRedeemer || newTimesUsed === 0
          ? {
              redeemed_by_member_id: deleteField(),
              redeemed_by_name: deleteField(),
              redeemed_by_email: deleteField(),
              redeemed_at: deleteField(),
            }
          : {}),
        updated_at: now,
      });

      // If this voucher originated from a bundle package, revert the friend voucher back to available
      if (vData.source_registration_id) {
        try {
          const purchaserRegRef = doc(db, "event_registrations", vData.source_registration_id);
          const purchaserRegSnap = await getDoc(purchaserRegRef);
          if (purchaserRegSnap.exists()) {
            const pData = purchaserRegSnap.data() as FirestoreRegistration;
            if (Array.isArray(pData.bundle_vouchers)) {
              const updatedBuyerVouchers = pData.bundle_vouchers.map((bv) => {
                if (bv.code.toUpperCase() === cleanCode) {
                  return {
                    ...bv,
                    status: "available" as const,
                    redeemed_by_member_id: undefined,
                    redeemed_by_name: undefined,
                    redeemed_by_email: undefined,
                    redeemed_at: undefined,
                  };
                }
                return bv;
              });
              await updateDoc(purchaserRegRef, {
                bundle_vouchers: updatedBuyerVouchers,
                updated_at: now,
              });
            }
          }
        } catch (buyerRevertErr) {
          console.warn("[revertVoucherUsage] Failed to revert purchaser bundle voucher:", buyerRevertErr);
        }
      }
    }
  } catch (vErr) {
    console.warn("[revertVoucherUsage] Failed to decrement voucher usage:", vErr);
  }
}

/**
 * Re-increments the voucher's times_used counter if a previously rejected/canceled registration
 * is restored back to an active status (e.g. approved or pending).
 */
export async function restoreVoucherUsage(
  eventId: string,
  voucherCode: string,
  regData?: Partial<FirestoreRegistration> | null,
): Promise<void> {
  if (!voucherCode || typeof window === "undefined") return;
  const cleanCode = voucherCode.trim().toUpperCase();
  const eventIdStr = String(eventId);
  const now = new Date().toISOString();

  try {
    const vDocRef = doc(db, "event_vouchers", `${eventIdStr}_${cleanCode}`);
    const vSnap = await getDoc(vDocRef);
    if (vSnap.exists()) {
      const vData = vSnap.data() as EventVoucher;
      const nextTimesUsed = (vData.times_used ?? 0) + 1;
      await updateDoc(vDocRef, {
        times_used: nextTimesUsed,
        redeemed_by_member_id: regData?.member_id,
        redeemed_by_name: regData?.member_name || undefined,
        redeemed_by_email: regData?.member_email ? regData.member_email.trim().toLowerCase() : undefined,
        redeemed_at: now,
        updated_at: now,
      });
    }
  } catch (vErr) {
    console.warn("[restoreVoucherUsage] Failed to increment voucher usage:", vErr);
  }
}

/**
 * Permanently deletes all bundle friend vouchers generated from a specific purchaser registration.
 */
export async function deleteBundleFriendVouchersForRegistration(
  eventId: string,
  registrationId: string,
  bundleVouchers?: BundleIssuedVoucher[],
): Promise<void> {
  if (typeof window === "undefined" || !registrationId || !eventId) return;
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady();
  }
  const eventIdStr = String(eventId);
  const codesToDelete = new Set<string>();

  if (Array.isArray(bundleVouchers)) {
    for (const bv of bundleVouchers) {
      if (bv.code) {
        codesToDelete.add(bv.code.trim().toUpperCase());
      }
    }
  }

  try {
    const q = query(
      collection(db, "event_vouchers"),
      where("event_id", "==", eventIdStr),
      where("source_registration_id", "==", registrationId),
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const vData = d.data() as EventVoucher;
      if (vData.code) {
        codesToDelete.add(vData.code.trim().toUpperCase());
      }
    }
  } catch (err) {
    console.warn(`[deleteBundleFriendVouchersForRegistration] Query error for reg ${registrationId}:`, err);
  }

  for (const code of codesToDelete) {
    try {
      const vRef = doc(db, "event_vouchers", `${eventIdStr}_${code}`);
      await deleteDoc(vRef);
    } catch (err) {
      console.warn(`[deleteBundleFriendVouchersForRegistration] Error deleting voucher ${code}:`, err);
    }
  }
}

export async function updateRegistrationStatus(
  registrationId: string,
  eventId: string,
  status: RegistrationStatus,
  reviewer?: { id: string; name: string; email?: string },
  notes?: string,
  extraFields?: Partial<FirestoreRegistration>,
): Promise<void> {
  if (typeof window === "undefined") return;
  const docRef = doc(db, "event_registrations", registrationId);
  const now = new Date().toISOString();

  let previousStatus: RegistrationStatus | undefined;
  let memberName = "";
  let memberEmail = "";
  let eventTitle = "";
  let existingLogs: RegistrationStatusLog[] = [];
  let regData: FirestoreRegistration | null = null;

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data() as FirestoreRegistration;
      regData = data;
      previousStatus = data.status;
      memberName = data.member_name || "";
      memberEmail = data.member_email || "";
      eventTitle = data.event_title || "";
      existingLogs = Array.isArray(data.status_logs) ? data.status_logs : [];
    }
  } catch (readErr) {
    console.warn("[updateRegistrationStatus] Failed to read existing registration for audit log:", readErr);
  }

  const isNoopStatusChange = previousStatus === status;
  const hasSameDuplicateLog =
    isNoopStatusChange &&
    existingLogs.length > 0 &&
    existingLogs[existingLogs.length - 1]?.status === status &&
    (notes === undefined || existingLogs[existingLogs.length - 1]?.notes === notes);

  const logEntry: RegistrationStatusLog = {
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    status,
    previous_status: previousStatus,
    changed_at: now,
    changed_by_id: reviewer?.id ?? "unknown",
    changed_by_name: reviewer?.name ?? "Organizer",
    changed_by_email: reviewer?.email,
    notes,
  };

  // Deduplicate existing consecutive identical auto-expired logs while preserving other entries
  const dedupedLogs = existingLogs.filter((log, idx, arr) => {
    if (idx === 0) return true;
    const prev = arr[idx - 1];
    if (
      log.status === "expired" &&
      prev.status === "expired" &&
      log.notes === prev.notes &&
      log.changed_by_name === prev.changed_by_name
    ) {
      return false;
    }
    return true;
  });

  const updatedLogs = hasSameDuplicateLog ? dedupedLogs : [...dedupedLogs, logEntry];

  const isNowConfirmed = status === "approved" || status === "paid_and_registered" || status === "registered";
  const _wasConfirmed =
    previousStatus === "approved" || previousStatus === "paid_and_registered" || previousStatus === "registered";

  let issuedBundleVouchers: BundleIssuedVoucher[] | undefined;
  let newFriendVouchers: EventVoucher[] = [];

  if (
    isNowConfirmed &&
    (regData?.bundle_id || regData?.bundle_name) &&
    (!Array.isArray(regData.bundle_vouchers) || regData.bundle_vouchers.length === 0)
  ) {
    try {
      const eventSnap = await getDoc(doc(db, "events", eventId));
      if (eventSnap.exists()) {
        const evData = eventSnap.data() as FirestoreEvent;
        const matchingBundle = evData.bundles?.find(
          (b) =>
            (regData?.bundle_id && b.id === regData.bundle_id) ||
            (regData?.bundle_name && b.name.toLowerCase() === regData.bundle_name.toLowerCase()),
        );
        if (matchingBundle && (matchingBundle.ticket_quantity ?? 1) > 1 && matchingBundle.generate_vouchers !== false) {
          const matchingTicketTier = evData.tickets?.find((t) => t.id === matchingBundle.ticket_id);
          const generated = generateBundleFriendVouchers({
            bundle: matchingBundle,
            buyerRegistrationId: registrationId,
            buyerMemberId: regData.member_id,
            buyerName: regData.member_name || "Bundle Purchaser",
            buyerEmail: regData.member_email || "",
            ticketTier: matchingTicketTier,
            eventStartDate: evData.start_date,
          });
          issuedBundleVouchers = generated.registrationVouchers;
          newFriendVouchers = generated.newEventVouchers;
        }
      }
    } catch (bundleErr) {
      console.warn("[updateRegistrationStatus] Failed to generate bundle vouchers on approval:", bundleErr);
    }
  }

  const isPending = status === "pending";

  const updatePayload = sanitizeFirestoreData<Record<string, unknown>>({
    status,
    ...(isPending
      ? {
          reviewed_at: deleteField(),
          reviewed_by_id: deleteField(),
          reviewed_by_name: deleteField(),
          reviewed_by_email: deleteField(),
        }
      : {
          reviewed_at: now,
          ...(reviewer
            ? {
                reviewed_by_id: reviewer.id,
                reviewed_by_name: reviewer.name,
                ...(reviewer.email ? { reviewed_by_email: reviewer.email } : { reviewed_by_email: deleteField() }),
              }
            : {}),
        }),
    ...(issuedBundleVouchers ? { bundle_vouchers: issuedBundleVouchers } : {}),
    ...(notes !== undefined ? { notes } : {}),
    ...(extraFields ? extraFields : {}),
    ...(extraFields?.payment_invoice_number
      ? { "answers.payment_invoice_number": extraFields.payment_invoice_number }
      : {}),
    ...(extraFields?.payment_request_id ? { "answers.payment_request_id": extraFields.payment_request_id } : {}),
    status_logs: updatedLogs,
    updated_at: now,
  });

  await updateDoc(docRef, updatePayload);

  if (newFriendVouchers.length > 0) {
    try {
      const batch = writeBatch(db);
      for (const fv of newFriendVouchers) {
        const fvRef = doc(db, "event_vouchers", `${eventId}_${fv.code.trim().toUpperCase()}`);
        batch.set(fvRef, {
          ...fv,
          event_id: eventId,
          created_at: now,
          updated_at: now,
        });
      }
      await batch.commit();
    } catch (fErr) {
      console.warn("[updateRegistrationStatus] Failed saving bundle vouchers to event_vouchers:", fErr);
    }
  }

  // Handle voucher redemption decrement when registration is rejected or canceled
  const voucherCode = (regData?.voucher_code || extraFields?.voucher_code)?.trim().toUpperCase();
  if (voucherCode) {
    const isVoid = (s?: string) => s === "rejected" || s === "canceled" || s === "cancelled";
    const isNowVoid = isVoid(status);
    const wasVoid = isVoid(previousStatus);

    if (isNowVoid && !wasVoid) {
      await revertVoucherUsage(eventId, voucherCode, regData);
    } else if (wasVoid && !isNowVoid) {
      await restoreVoucherUsage(eventId, voucherCode, regData);
    }
  }

  // If this registration is cancelled or rejected, also remove any bundle friend vouchers it generated
  const isCancelledOrRejected = status === "rejected" || status === "canceled" || status === "cancelled";
  const wasCancelledOrRejected =
    previousStatus === "rejected" || previousStatus === "canceled" || previousStatus === "cancelled";
  if (isCancelledOrRejected && !wasCancelledOrRejected) {
    await deleteBundleFriendVouchersForRegistration(eventId, registrationId, regData?.bundle_vouchers);
  }

  // Dedicated audit_logs collection entry (skip if already in target status with duplicate log)
  if (!hasSameDuplicateLog) {
    try {
      const auditEntry: AuditLogEntry = {
        action: "registration_status_change",
        entity_type: "registration",
        entity_id: registrationId,
        event_id: eventId,
        event_title: eventTitle,
        member_name: memberName,
        member_email: memberEmail,
        actor_id: reviewer?.id ?? "unknown",
        actor_name: reviewer?.name ?? "Organizer",
        actor_email: reviewer?.email,
        previous_value: previousStatus,
        new_value: status,
        notes,
        timestamp: now,
      };
      await addDoc(collection(db, "audit_logs"), sanitizeFirestoreData(auditEntry));
      console.log(
        `[Organizer Review Audit] Organizer ${reviewer?.name ?? "Organizer"} (${reviewer?.email ?? "unknown"}) updated registration ${registrationId} (${memberName}) to ${status}.`,
      );
    } catch (auditErr) {
      console.warn("[updateRegistrationStatus] Failed to write audit log entry:", auditErr);
    }
  }

  // Recalculate event counters, session capacities & ticket counters
  try {
    await recalculateEventCapacityCounters(eventId);
  } catch (err) {
    console.warn("[Firestore] Failed to recalculate event counters and session capacities:", err);
  }
}

/**
 * Persists status logs for an existing registration document directly to Firestore.
 */
export async function updateRegistrationStatusLogsInFirestore(
  registrationId: string,
  logs: RegistrationStatusLog[],
): Promise<void> {
  const docRef = doc(db, "event_registrations", registrationId);
  await updateDoc(docRef, {
    status_logs: logs,
    updated_at: new Date().toISOString(),
  });
}

/**
 * Updates answers and session for an existing pending registration.
 */
export async function updateRegistrationAnswers(
  registrationId: string,
  eventId: string,
  data: {
    answers: Record<string, unknown>;
    session_id?: string;
    session_title?: string;
  } & AccessibilityFields,
): Promise<void> {
  if (typeof window === "undefined") return;

  const docRef = doc(db, "event_registrations", registrationId);
  const snap = await getDoc(docRef);
  if (!snap.exists()) {
    throw new Error("Registration record not found.");
  }

  const existing = snap.data() as FirestoreRegistration;
  const isPaid = existing.status === "paid_and_registered" || String(existing.payment_status).toLowerCase() === "paid";
  if (isPaid) {
    throw new Error("Registration details are locked because payment has already been completed.");
  }
  if (existing.status === "approved" || existing.status === "attended") {
    throw new Error("Cannot edit application because it has already been accepted.");
  }
  if (existing.status === "rejected") {
    throw new Error("Cannot edit application because it has already been rejected.");
  }

  const oldSessionId = existing.session_id;
  const newSessionId = data.session_id;

  // Validate session capacity if session changed
  if (newSessionId && newSessionId !== oldSessionId) {
    try {
      const eventRef = doc(db, "events", String(eventId));
      const eventSnap = await getDoc(eventRef);
      if (eventSnap.exists()) {
        const eventData = eventSnap.data() as FirestoreEvent;
        const matchingSession = eventData.sessions?.find((s) => s.id === newSessionId);
        if (matchingSession && matchingSession.capacity > 0) {
          const currentCount = matchingSession.total_registered || 0;
          if (currentCount >= matchingSession.capacity) {
            throw new Error(
              `The session "${matchingSession.title}" has reached its maximum capacity (${matchingSession.capacity} attendees). Please select an alternate session.`,
            );
          }
        }
      }
    } catch (sessionErr) {
      if (sessionErr instanceof Error && sessionErr.message.includes("maximum capacity")) {
        throw sessionErr;
      }
    }
  }

  const updatedAnswers = {
    ...data.answers,
    ...(data.session_id ? { session_id: data.session_id } : {}),
    ...(data.session_title ? { session_title: data.session_title } : {}),
  };

  const updatePayload = sanitizeFirestoreData<Partial<FirestoreRegistration>>({
    answers: updatedAnswers,
    session_id: data.session_id ? data.session_id : null,
    session_title: data.session_title ? data.session_title : null,
    ...(data.accessibility_status !== undefined
      ? {
          accessibility_status: data.accessibility_status,
          accessibility_needs: data.accessibility_needs ?? [],
          accessibility_notes: data.accessibility_notes ?? "",
        }
      : {}),
  });

  await updateDoc(docRef, updatePayload);

  // If session changed, recalculate event capacity counters
  if (oldSessionId !== newSessionId) {
    try {
      await recalculateEventCapacityCounters(eventId);
    } catch (countErr) {
      console.warn("[Firestore] Failed to update session counter on session change:", countErr);
    }
  }
}

export async function updateRegistrationCheckIn(
  registrationId: string,
  eventId: string,
  isCheckedIn: boolean,
  bevyAttendeeId?: number | null,
  checkinDate?: string | null,
  attendeeCode?: string | null,
  fallbackRegistration?: Partial<FirestoreRegistration>,
): Promise<void> {
  if (typeof window === "undefined") return;

  // 1. Skip writing to Firestore for sample mock attendees (e.g. GOOGA263443955)
  if (registrationId.startsWith("sample_")) {
    return;
  }

  const docRef = doc(db, "event_registrations", registrationId);
  const now = new Date().toISOString();
  const updatePayload = sanitizeFirestoreData<Partial<FirestoreRegistration>>({
    is_checked_in: isCheckedIn,
    checked_in_at: isCheckedIn ? (checkinDate ?? now) : undefined,
    ...(bevyAttendeeId !== undefined ? { bevy_attendee_id: bevyAttendeeId } : {}),
    ...(checkinDate !== undefined ? { checkin_date: checkinDate } : {}),
    ...(attendeeCode !== undefined ? { attendee_code: attendeeCode } : {}),
  });

  let wasCheckedIn = false;
  let didWriteDoc = false;

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      wasCheckedIn = Boolean((snap.data() as Partial<FirestoreRegistration>)?.is_checked_in);
      await updateDoc(docRef, updatePayload);
      didWriteDoc = true;
    } else if (fallbackRegistration) {
      // Document does not exist in Firestore yet: upsert it with available registration info
      const createPayload = sanitizeFirestoreData<FirestoreRegistration>({
        id: registrationId,
        event_id: eventId,
        event_title: fallbackRegistration.event_title || "GDG Jakarta Event",
        member_id: fallbackRegistration.member_id || String(bevyAttendeeId || registrationId),
        member_name: fallbackRegistration.member_name || "Community Attendee",
        member_email: fallbackRegistration.member_email || "",
        member_phone: fallbackRegistration.member_phone || "",
        status: fallbackRegistration.status || "approved",
        ticket_tier: fallbackRegistration.ticket_tier || "Bevy Ticket",
        bevy_attendee_id: bevyAttendeeId ?? fallbackRegistration.bevy_attendee_id,
        attendee_code: attendeeCode ?? fallbackRegistration.attendee_code ?? null,
        registered_at: fallbackRegistration.registered_at || now,
        registered_at_millis: Date.now(),
        is_checked_in: isCheckedIn,
        checked_in_at: isCheckedIn ? (checkinDate ?? now) : undefined,
        ...fallbackRegistration,
        ...updatePayload,
      } as FirestoreRegistration);
      await setDoc(docRef, createPayload, { merge: true });
      didWriteDoc = true;
    }
  } catch (err) {
    if (registrationId.startsWith("bevy_")) {
      console.warn(`[Firestore] Check-in document ${registrationId} update skipped:`, err);
      return;
    }
    throw err;
  }

  // Update event checked-in counter in O(1) only when check-in state actually changed
  if (didWriteDoc && wasCheckedIn !== isCheckedIn) {
    try {
      const eventRef = doc(db, "events", eventId);
      if (isCheckedIn) {
        await updateDoc(eventRef, {
          total_checked_in: increment(1),
          updated_at: now,
        });
      } else {
        await runTransaction(db, async (transaction) => {
          const evSnap = await transaction.get(eventRef);
          if (!evSnap.exists()) return;
          const current = Number((evSnap.data() as Partial<FirestoreEvent>).total_checked_in ?? 0);
          transaction.update(eventRef, {
            total_checked_in: Math.max(0, current - 1),
            updated_at: now,
          });
        });
      }
    } catch (err) {
      console.warn("[Firestore] Failed to update checked-in counter:", err);
    }
  }
}

export async function updateRegistrationMerchandiseCollection(
  registrationId: string,
  eventId: string,
  isCollected: boolean,
  reviewer?: {
    id: string;
    name: string;
    email?: string;
    notes?: string;
  },
  fallbackRegistration?: Partial<FirestoreRegistration>,
  updatedSelectedMerchandise?: SelectedMerchandiseOrder[],
): Promise<{ statusLog: RegistrationStatusLog; collectedAt: string }> {
  if (typeof window === "undefined") {
    throw new Error("Client Firestore call not supported on server.");
  }

  const now = new Date().toISOString();
  if (registrationId.startsWith("sample_")) {
    return {
      statusLog: {
        id: `log_${Date.now()}_merch`,
        status: isCollected ? "merchandise_collected" : "merchandise_uncollected",
        changed_at: now,
        changed_by_id: reviewer?.id || "organizer",
        changed_by_name: reviewer?.name || "GDG Organizer",
        changed_by_email: reviewer?.email,
        notes: isCollected
          ? "Merchandise marked as collected (Demo sample)"
          : "Merchandise collection undone (Demo sample)",
      },
      collectedAt: now,
    };
  }

  const docRef = doc(db, "event_registrations", registrationId);
  const existingSnap = await getDoc(docRef);
  const existingData = existingSnap.exists() ? (existingSnap.data() as FirestoreRegistration) : null;

  const actorId = reviewer?.id || "system_organizer";
  const actorName = reviewer?.name || "GDG Organizer";
  const actorEmail = reviewer?.email;

  const currentMerchList =
    updatedSelectedMerchandise ?? existingData?.selected_merchandise ?? fallbackRegistration?.selected_merchandise;
  const merchSummary =
    currentMerchList && currentMerchList.length > 0
      ? currentMerchList
          .map((m) => {
            const itemName = m.name || m.merchandise_title || "Merchandise";
            const varEntries = m.selected_variations ? Object.values(m.selected_variations).filter(Boolean) : [];
            const fallbackVariant = m.selected_variant || m.selected_size || "";
            const variantText = varEntries.length > 0 ? varEntries.join(", ") : fallbackVariant;
            const variantLabel = variantText ? ` (${variantText})` : "";
            return `${m.quantity || 1}x ${itemName}${variantLabel}`;
          })
          .join(", ")
      : "Event Merchandise";

  const actionStatus = isCollected ? "merchandise_collected" : "merchandise_uncollected";
  const defaultNote = isCollected
    ? `Merchandise marked as collected (${merchSummary}) by ${actorName}.`
    : `Merchandise collection reverted to not collected (${merchSummary}) by ${actorName}.`;

  const statusLog: RegistrationStatusLog = sanitizeFirestoreData({
    id: `merch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    status: actionStatus,
    previous_status: existingData?.is_merchandise_collected ? "merchandise_collected" : "merchandise_uncollected",
    changed_at: now,
    changed_by_id: actorId,
    changed_by_name: actorName,
    ...(actorEmail ? { changed_by_email: actorEmail } : {}),
    notes: reviewer?.notes || defaultNote,
  });

  const existingLogs = Array.isArray(existingData?.status_logs) ? existingData.status_logs : [];
  const updatedLogs = [...existingLogs, statusLog];

  const updatePayload = sanitizeFirestoreData<Partial<FirestoreRegistration>>({
    is_merchandise_collected: isCollected,
    merchandise_collected_at: isCollected ? now : null,
    merchandise_collected_by_id: isCollected ? actorId : null,
    merchandise_collected_by_name: isCollected ? actorName : null,
    merchandise_collected_by_email: isCollected ? (actorEmail ?? null) : null,
    ...(updatedSelectedMerchandise ? { selected_merchandise: updatedSelectedMerchandise } : {}),
    status_logs: updatedLogs,
  });

  if (existingSnap.exists()) {
    await updateDoc(docRef, updatePayload);
  } else if (fallbackRegistration) {
    const createPayload = sanitizeFirestoreData<FirestoreRegistration>({
      id: registrationId,
      event_id: eventId,
      event_title: fallbackRegistration.event_title || "GDG Jakarta Event",
      member_id: fallbackRegistration.member_id || String(fallbackRegistration.bevy_attendee_id || registrationId),
      member_name: fallbackRegistration.member_name || "Community Attendee",
      member_email: fallbackRegistration.member_email || "",
      member_phone: fallbackRegistration.member_phone || "",
      status: fallbackRegistration.status || "approved",
      ticket_tier: fallbackRegistration.ticket_tier || "Bevy Ticket",
      bevy_attendee_id: fallbackRegistration.bevy_attendee_id,
      attendee_code: fallbackRegistration.attendee_code ?? null,
      registered_at: fallbackRegistration.registered_at || now,
      registered_at_millis: Date.now(),
      ...fallbackRegistration,
      ...updatePayload,
    } as FirestoreRegistration);
    await setDoc(docRef, createPayload, { merge: true });
  } else {
    await updateDoc(docRef, updatePayload);
  }

  try {
    const auditEntry: AuditLogEntry = sanitizeFirestoreData({
      action: "registration_status_change",
      entity_type: "registration",
      entity_id: registrationId,
      event_id: eventId,
      event_title: existingData?.event_title ? existingData.event_title.slice(0, 300) : undefined,
      member_id: existingData?.member_id,
      member_name: existingData?.member_name,
      member_email: existingData?.member_email?.includes("@") ? existingData.member_email : undefined,
      actor_id: actorId,
      actor_name: actorName,
      actor_email: actorEmail?.includes("@") ? actorEmail : undefined,
      previous_value: existingData?.is_merchandise_collected ? "merchandise_collected" : "merchandise_uncollected",
      new_value: actionStatus,
      notes: reviewer?.notes || defaultNote,
      timestamp: now,
    });
    await addDoc(collection(db, "audit_logs"), auditEntry);
  } catch (err) {
    console.warn("[Firestore] Failed to write merchandise audit log entry:", err);
  }

  return { statusLog, collectedAt: now };
}

export async function updateRegistrationCommitmentFeeCollection(
  registrationId: string,
  eventId: string,
  isCollected: boolean,
  reviewer?: {
    id: string;
    name: string;
    email?: string;
    notes?: string;
  },
  fallbackRegistration?: Partial<FirestoreRegistration>,
): Promise<{ statusLog: RegistrationStatusLog; collectedAt: string }> {
  if (typeof window === "undefined") {
    throw new Error("Client Firestore call not supported on server.");
  }

  const now = new Date().toISOString();
  if (registrationId.startsWith("sample_")) {
    return {
      statusLog: {
        id: `log_${Date.now()}_commitment_fee`,
        status: isCollected ? "commitment_fee_collected" : "commitment_fee_uncollected",
        changed_at: now,
        changed_by_id: reviewer?.id || "organizer",
        changed_by_name: reviewer?.name || "GDG Organizer",
        changed_by_email: reviewer?.email,
        notes: isCollected
          ? "Commitment fee marked as collected (Demo sample)"
          : "Commitment fee collection undone (Demo sample)",
      },
      collectedAt: now,
    };
  }

  const docRef = doc(db, "event_registrations", registrationId);
  const existingSnap = await getDoc(docRef);
  const existingData = existingSnap.exists() ? (existingSnap.data() as FirestoreRegistration) : null;

  const actorId = reviewer?.id || "system_organizer";
  const actorName = reviewer?.name || "GDG Organizer";
  const actorEmail = reviewer?.email;

  const ticketLabel = existingData?.ticket_name || fallbackRegistration?.ticket_name || "Commitment Fee";
  const actionStatus = isCollected ? "commitment_fee_collected" : "commitment_fee_uncollected";
  const defaultNote = isCollected
    ? `Commitment fee marked as collected (${ticketLabel}) by ${actorName}.`
    : `Commitment fee collection reverted to not collected (${ticketLabel}) by ${actorName}.`;

  const statusLog: RegistrationStatusLog = sanitizeFirestoreData({
    id: `cfee_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    status: actionStatus,
    previous_status: existingData?.is_commitment_fee_collected
      ? "commitment_fee_collected"
      : "commitment_fee_uncollected",
    changed_at: now,
    changed_by_id: actorId,
    changed_by_name: actorName,
    ...(actorEmail ? { changed_by_email: actorEmail } : {}),
    notes: reviewer?.notes || defaultNote,
  });

  const existingLogs = Array.isArray(existingData?.status_logs) ? existingData.status_logs : [];
  const updatedLogs = [...existingLogs, statusLog];

  const updatePayload = sanitizeFirestoreData<Partial<FirestoreRegistration>>({
    is_commitment_fee_collected: isCollected,
    commitment_fee_collected_at: isCollected ? now : null,
    commitment_fee_collected_by_id: isCollected ? actorId : null,
    commitment_fee_collected_by_name: isCollected ? actorName : null,
    commitment_fee_collected_by_email: isCollected ? (actorEmail ?? null) : null,
    status_logs: updatedLogs,
  });

  if (existingSnap.exists()) {
    await updateDoc(docRef, updatePayload);
  } else if (fallbackRegistration) {
    const createPayload = sanitizeFirestoreData<FirestoreRegistration>({
      id: registrationId,
      event_id: eventId,
      event_title: fallbackRegistration.event_title || "GDG Jakarta Event",
      member_id: fallbackRegistration.member_id || String(fallbackRegistration.bevy_attendee_id || registrationId),
      member_name: fallbackRegistration.member_name || "Community Attendee",
      member_email: fallbackRegistration.member_email || "",
      member_phone: fallbackRegistration.member_phone || "",
      status: fallbackRegistration.status || "approved",
      ticket_tier: fallbackRegistration.ticket_tier || "Bevy Ticket",
      bevy_attendee_id: fallbackRegistration.bevy_attendee_id,
      attendee_code: fallbackRegistration.attendee_code ?? null,
      registered_at: fallbackRegistration.registered_at || now,
      registered_at_millis: Date.now(),
      ...fallbackRegistration,
      ...updatePayload,
    } as FirestoreRegistration);
    await setDoc(docRef, createPayload, { merge: true });
  } else {
    await updateDoc(docRef, updatePayload);
  }

  try {
    const auditEntry: AuditLogEntry = sanitizeFirestoreData({
      action: "registration_status_change",
      entity_type: "registration",
      entity_id: registrationId,
      event_id: eventId,
      event_title: existingData?.event_title ? existingData.event_title.slice(0, 300) : undefined,
      member_id: existingData?.member_id,
      member_name: existingData?.member_name,
      member_email: existingData?.member_email?.includes("@") ? existingData.member_email : undefined,
      actor_id: actorId,
      actor_name: actorName,
      actor_email: actorEmail?.includes("@") ? actorEmail : undefined,
      previous_value: existingData?.is_commitment_fee_collected
        ? "commitment_fee_collected"
        : "commitment_fee_uncollected",
      new_value: actionStatus,
      notes: reviewer?.notes || defaultNote,
      timestamp: now,
    });
    await addDoc(collection(db, "audit_logs"), auditEntry);
  } catch (err) {
    console.warn("[Firestore] Failed to write commitment fee audit log entry:", err);
  }

  return { statusLog, collectedAt: now };
}

/**
 * Permanently deletes an event registration document and recalculates event counters,
 * freeing up capacity and allowing the attendee to re-register again.
 */
export async function deleteEventRegistration(registrationId: string, eventId: string): Promise<void> {
  if (typeof window === "undefined") return;
  const docRef = doc(db, "event_registrations", registrationId);
  const snap = await getDoc(docRef);
  if (!snap.exists()) {
    return;
  }

  const regData = snap.data() as FirestoreRegistration;

  // 1. Delete registration doc
  await deleteDoc(docRef);

  // 2. Revert voucher redemption if voucher was used and registration was NOT already void (rejected/canceled)
  const voucherCode = regData.voucher_code?.trim().toUpperCase();
  const wasAlreadyVoid =
    regData.status === "rejected" || regData.status === "canceled" || regData.status === "cancelled";

  if (voucherCode && !wasAlreadyVoid) {
    await revertVoucherUsage(eventId, voucherCode, regData);
  }

  // 3. Remove any bundle friend vouchers generated from this purchaser registration
  await deleteBundleFriendVouchersForRegistration(eventId, registrationId, regData.bundle_vouchers);

  // 4. Recalculate event counters and capacity
  try {
    await recalculateEventCapacityCounters(eventId);
  } catch (err) {
    console.warn("[Firestore] Failed to update event counters on registration deletion:", err);
  }
}

/**
 * Permanently deletes multiple event registration documents in batch and recalculates event counters.
 */
export async function deleteBatchEventRegistrations(registrationIds: string[], eventId: string): Promise<void> {
  if (typeof window === "undefined" || registrationIds.length === 0) return;

  const batch = writeBatch(db);
  const regsToDelete: FirestoreRegistration[] = [];

  for (const regId of registrationIds) {
    const regRef = doc(db, "event_registrations", regId);
    const snap = await getDoc(regRef);
    if (snap.exists()) {
      regsToDelete.push(snap.data() as FirestoreRegistration);
      batch.delete(regRef);
    }
  }

  if (regsToDelete.length === 0) return;

  await batch.commit();

  // Revert vouchers used across deleted registrations
  for (const reg of regsToDelete) {
    const vCode = reg.voucher_code?.trim().toUpperCase();
    const wasAlreadyVoid = reg.status === "rejected" || reg.status === "canceled" || reg.status === "cancelled";
    if (vCode && !wasAlreadyVoid) {
      await revertVoucherUsage(eventId, vCode, reg);
    }
    // Remove bundle friend vouchers generated from this registration
    await deleteBundleFriendVouchersForRegistration(eventId, reg.id, reg.bundle_vouchers);
  }

  // Recalculate event counters and capacity
  try {
    await recalculateEventCapacityCounters(eventId);
  } catch (err) {
    console.warn("[Firestore] Failed to update event counters on batch registration deletion:", err);
  }
}

const ALLOWED_EVENT_DOC_KEYS = new Set<string>([
  "id",
  "title",
  "description",
  "description_short",
  "status",
  "start_date",
  "end_date",
  "picture_url",
  "banner_url",
  "picture",
  "banner",
  "cropped_picture_url",
  "cropped_banner_url",
  "event_type_title",
  "audience_type",
  "is_virtual",
  "venue",
  "url",
  "static_url",
  "tags",
  "is_hidden",
  "is_test",
  "requires_approval",
  "curation_mode",
  "allow_waitlist",
  "max_attendees",
  "total_registrations",
  "total_approved",
  "total_checked_in",
  "total_waitlisted",
  "custom_questions",
  "agenda",
  "speakers",
  "sessions",
  "default_session_name",
  "default_session_time",
  "default_session_checkin_deadline",
  "default_session_location",
  "default_session_location_url",
  "webhook_url",
  "payment_webhook_url",
  "payment_environment",
  "merchandise_delivery_payment_environment",
  "merchandise_delivery_fee",
  "merchandise_delivery_lead_time_weeks",
  "merchandise_delivery_shipping_time_weeks",
  "merchandise_delivery_notes",
  "headerEmailUrl",
  "header_email_url",
  "paymentDeadlinesInMinutes",
  "paymentDeadlineMinutes",
  "payment_deadline_minutes",
  "payment_email_template",
  "paymentEmailTemplate",
  "registration_status",
  "registration_start_date",
  "registration_end_date",
  "tickets",
  "max_tickets_per_person",
  "merchandise",
  "max_merchandise_per_person",
  "bundles",
  "vouchers",
  "referral_discount_percentage",
  "referral_discount_type",
  "referral_discount_amount",
  "referral_enabled",
  "video_url",
  "highlight_video_url",
  "highlight_video_title",
  "photo_album_url",
  "photo_album_title",
  "recap_description",
  "presentation_slides",
  "drive_workspace",
  "email_templates",
  "printer_config",
  "certificate_config",
  "synced_from_bevy_at",
  "created_at",
  "updated_at",
]);

function pickAllowedEventFields(payload: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (ALLOWED_EVENT_DOC_KEYS.has(key) && value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

/**
 * Helper to ensure an event document exists in Firestore with required fields before modifying it.
 * Returns true if the document already existed, false if it was newly initialized.
 */
async function ensureEventDocInitialized(
  eventId: string,
  baseEvent?: Partial<FirestoreEvent>,
  additionalFields?: Record<string, unknown>,
): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const eventRef = doc(db, "events", String(eventId));
  const snap = await getDoc(eventRef);

  if (!snap.exists()) {
    const now = new Date().toISOString();
    const fullPayload: Record<string, unknown> = {
      ...(baseEvent ?? {}),
      id: String(eventId),
      title: baseEvent?.title ?? "Untitled Event",
      status: baseEvent?.status ?? "Published",
      start_date: baseEvent?.start_date ?? now,
      end_date: baseEvent?.end_date ?? baseEvent?.start_date ?? now,
      total_registrations: baseEvent?.total_registrations ?? 0,
      total_approved: baseEvent?.total_approved ?? 0,
      total_checked_in: baseEvent?.total_checked_in ?? 0,
      requires_approval: baseEvent?.requires_approval ?? false,
      ...(additionalFields ?? {}),
      updated_at: now,
      created_at: now,
    };
    const sanitized = sanitizeFirestoreData(pickAllowedEventFields(fullPayload)) as Record<string, unknown>;
    const createPayload: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(sanitized)) {
      if (!isFirestoreFieldValue(v)) {
        createPayload[k] = v;
      }
    }
    await setDoc(eventRef, createPayload, { merge: true });
    return false;
  }
  return true;
}

export async function updateEventTickets(
  eventId: string,
  tickets: EventTicketTier[],
  maxTicketsPerPerson?: number | null,
  baseEvent?: Partial<FirestoreEvent>,
): Promise<void> {
  if (typeof window === "undefined") return;
  const eventRef = doc(db, "events", String(eventId));
  const updatePayload: Record<string, unknown> = {
    tickets,
    updated_at: new Date().toISOString(),
  };
  if (maxTicketsPerPerson !== undefined) {
    updatePayload.max_tickets_per_person = maxTicketsPerPerson;
  }

  const exists = await ensureEventDocInitialized(eventId, baseEvent, updatePayload);
  if (!exists) return;

  const sanitized = sanitizeFirestoreData(updatePayload);
  await setDoc(eventRef, sanitized, { merge: true });
}

export async function updateEventMerchandise(
  eventId: string,
  merchandise: EventMerchandiseItem[],
  maxMerchandisePerPerson?: number | null,
  baseEvent?: Partial<FirestoreEvent>,
): Promise<void> {
  if (typeof window === "undefined") return;
  const eventRef = doc(db, "events", String(eventId));
  const updatePayload: Record<string, unknown> = {
    merchandise,
    updated_at: new Date().toISOString(),
  };
  if (maxMerchandisePerPerson !== undefined) {
    updatePayload.max_merchandise_per_person = maxMerchandisePerPerson;
  }

  const exists = await ensureEventDocInitialized(eventId, baseEvent, updatePayload);
  if (!exists) return;

  const sanitized = sanitizeFirestoreData(updatePayload);
  await setDoc(eventRef, sanitized, { merge: true });
}

export async function getEventVouchers(eventId: string): Promise<EventVoucher[]> {
  if (typeof window === "undefined" || !eventId) return [];
  try {
    const q = query(collection(db, "event_vouchers"), where("event_id", "==", String(eventId)));
    const snap = await getDocs(q);
    if (!snap.empty) {
      return snap.docs.map((d) => {
        const data = d.data() as EventVoucher;
        return {
          ...data,
          id: data.id || d.id,
        };
      });
    }
  } catch (err) {
    console.warn(`[Firestore] getEventVouchers error for ${eventId}:`, err);
  }

  return [];
}

export async function syncMissingBundleVouchers(
  eventId: string,
  bundleVouchers: EventVoucher[],
  registrationUpdates?: Array<{ registrationId: string; bundleVouchers: BundleIssuedVoucher[] }>,
): Promise<void> {
  if (typeof window === "undefined" || !eventId) return;
  if (bundleVouchers.length === 0 && (!registrationUpdates || registrationUpdates.length === 0)) return;

  const eventIdStr = String(eventId);
  const now = new Date().toISOString();

  try {
    const batch = writeBatch(db);
    for (const v of bundleVouchers) {
      const cleanCode = v.code.trim().toUpperCase();
      const docId = `${eventIdStr}_${cleanCode}`;
      const docRef = doc(db, "event_vouchers", docId);
      const voucherDocPayload = sanitizeFirestoreData({
        ...v,
        id: v.id || `bndl-vch-${Date.now()}-${cleanCode}`,
        event_id: eventIdStr,
        code: cleanCode,
        discount_type: v.discount_type ?? "percentage",
        discount_value: Number(v.discount_value) || 100,
        applies_to: v.applies_to ?? "ticket",
        status: v.status ?? "active",
        times_used: Number(v.times_used) || 0,
        updated_at: v.updated_at ?? now,
        created_at: v.created_at ?? now,
      });
      batch.set(docRef, voucherDocPayload, { merge: true });
    }

    if (registrationUpdates && registrationUpdates.length > 0) {
      for (const regUpd of registrationUpdates) {
        const regRef = doc(db, "event_registrations", regUpd.registrationId);
        batch.update(
          regRef,
          sanitizeFirestoreData({
            bundle_vouchers: regUpd.bundleVouchers,
            updated_at: now,
          }),
        );
      }
    }

    await batch.commit();
  } catch (err) {
    console.warn(`[Firestore] Failed to sync missing bundle vouchers for ${eventIdStr}:`, err);
  }
}

/**
 * Syncs partner share lookup mappings and pre-computes partner report document for a voucher.
 * Automatically provisions partner_shares/{token} and partner_voucher_reports/{token}.
 */
export async function syncPartnerVoucherReport(
  eventId: string,
  voucher: import("./types").EventVoucher,
  baseEvent?: Partial<FirestoreEvent>,
  registrations?: FirestoreRegistration[],
): Promise<void> {
  if (typeof window === "undefined" || !eventId || !voucher.partner_share_token?.trim()) return;

  const eventIdStr = String(eventId);
  const token = voucher.partner_share_token.trim();
  const cleanCode = voucher.code.trim().toUpperCase();
  const docId = voucher.id?.includes("_") ? voucher.id : `${eventIdStr}_${cleanCode}`;
  const now = new Date().toISOString();

  try {
    const shareRef = doc(db, "partner_shares", token);
    const reportRef = doc(db, "partner_voucher_reports", token);

    if (!voucher.partner_share_enabled) {
      const batch = writeBatch(db);
      batch.delete(shareRef);
      batch.delete(reportRef);
      await batch.commit();
      return;
    }

    // 1. Maintain partner_shares lookup document
    await setDoc(
      shareRef,
      sanitizeFirestoreData({
        share_token: token,
        voucher_doc_id: docId,
        event_id: eventIdStr,
        voucher_code: cleanCode,
        updated_at: now,
      }),
      { merge: true },
    );

    // 2. Pre-compute and sync partner_voucher_reports
    let activeRegs = registrations;
    if (!activeRegs) {
      try {
        activeRegs = await getEventRegistrations(eventIdStr);
      } catch {
        activeRegs = [];
      }
    }

    const { maskEmail, maskName, maskPhone, maskVoucherCode } = await import("@/lib/security/pii-mask");
    const matchedRegs = (activeRegs || []).filter((reg) => {
      const regCode = (reg.voucher_code || "").trim().toUpperCase();
      const regVoucherId = reg.voucher_id;
      return (regCode && regCode === cleanCode) || (regVoucherId && voucher.id && regVoucherId === voucher.id);
    });

    matchedRegs.sort((a, b) => {
      const timeA = a.registered_at_millis || (a.registered_at ? new Date(a.registered_at).getTime() : 0);
      const timeB = b.registered_at_millis || (b.registered_at ? new Date(b.registered_at).getTime() : 0);
      return timeB - timeA;
    });

    const redemptions = matchedRegs.map((reg, index) => {
      let discountAmount: number | undefined;
      if (typeof reg.voucher_discount_amount === "number") {
        discountAmount = reg.voucher_discount_amount;
      } else if (voucher.discount_type === "fixed") {
        discountAmount = voucher.discount_value;
      }

      return {
        id: reg.id || `redemption-${index}`,
        redeemed_at: reg.registered_at || new Date().toISOString(),
        attendee_name_masked: maskName(reg.member_name || "Attendee"),
        attendee_email_masked: maskEmail(reg.member_email || ""),
        attendee_phone_masked: reg.member_phone ? maskPhone(reg.member_phone) : undefined,
        ticket_name: reg.ticket_tier || reg.ticket_type,
        ticket_type: reg.ticket_type,
        status: reg.status,
        discount_amount: discountAmount,
      };
    });

    const totalRedeemed = Math.max(voucher.times_used || 0, redemptions.length);
    const usageLimit = typeof voucher.usage_limit === "number" && voucher.usage_limit > 0 ? voucher.usage_limit : null;
    const percentUsed = usageLimit ? Math.min(100, Math.round((totalRedeemed / usageLimit) * 100)) : 100;
    const totalDiscountGiven = redemptions.reduce((acc, curr) => acc + (curr.discount_amount || 0), 0);

    const isCodeMasked = !voucher.partner_show_voucher_code;
    const voucherDisplayCode = isCodeMasked ? maskVoucherCode(voucher.code) : voucher.code.toUpperCase();
    const discountDisplay =
      voucher.discount_type === "percentage"
        ? `${voucher.discount_value}% OFF`
        : `Rp ${(voucher.discount_value || 0).toLocaleString("id-ID")} OFF`;

    let eventTitle = baseEvent?.title || "GDG Jakarta Event";
    let eventStartDate = baseEvent?.start_date || null;
    let eventEndDate = baseEvent?.end_date || null;
    let eventBannerUrl = baseEvent?.picture_url || baseEvent?.banner_url || null;

    if (!baseEvent?.title) {
      try {
        const evSnap = await getDoc(doc(db, "events", eventIdStr));
        if (evSnap.exists()) {
          const evData = evSnap.data();
          eventTitle = (evData.title as string) || eventTitle;
          eventStartDate = (evData.start_date as string) ?? eventStartDate;
          eventEndDate = (evData.end_date as string) ?? eventEndDate;
          eventBannerUrl = (evData.picture_url as string) || (evData.banner_url as string) || eventBannerUrl;
        }
      } catch {
        // Ignored
      }
    }

    const reportData = sanitizeFirestoreData({
      partner_name: voucher.partner_name || null,
      partner_access_code: voucher.partner_access_code || null,
      event_id: eventIdStr,
      event_title: eventTitle,
      event_start_date: eventStartDate,
      event_end_date: eventEndDate,
      event_banner_url: eventBannerUrl,
      voucher_display_code: voucherDisplayCode,
      is_code_masked: isCodeMasked,
      discount_display: discountDisplay,
      discount_type: voucher.discount_type,
      discount_value: voucher.discount_value,
      applies_to: voucher.applies_to,
      status: voucher.status,
      usage_limit: usageLimit,
      times_used: totalRedeemed,
      percent_used: percentUsed,
      total_discount_given: totalDiscountGiven,
      redemptions,
      updated_at: now,
    });

    await setDoc(reportRef, reportData, { merge: true });
  } catch (err) {
    console.warn(`[Firestore] syncPartnerVoucherReport for ${token} warning:`, err);
  }
}

export async function updateEventVouchers(
  eventId: string,
  vouchers: EventVoucher[],
  baseEvent?: Partial<FirestoreEvent>,
): Promise<void> {
  if (typeof window === "undefined" || !eventId) return;

  const eventIdStr = String(eventId);
  const now = new Date().toISOString();

  // 1. Fetch existing private voucher documents for this event to identify deleted ones
  try {
    const q = query(collection(db, "event_vouchers"), where("event_id", "==", eventIdStr));
    const existingSnap = await getDocs(q);
    const newCodes = new Set(vouchers.map((v) => v.code.trim().toUpperCase()));

    const batch = writeBatch(db);

    // Delete vouchers that the organizer removed
    for (const docSnap of existingSnap.docs) {
      const vData = docSnap.data() as EventVoucher;
      if (vData.code && !newCodes.has(vData.code.trim().toUpperCase())) {
        batch.delete(docSnap.ref);
      }
    }

    // Upsert each voucher into its private document `${eventId}_${code}`
    for (const v of vouchers) {
      const cleanCode = v.code.trim().toUpperCase();
      const docId = `${eventIdStr}_${cleanCode}`;
      const docRef = doc(db, "event_vouchers", docId);
      const voucherDocPayload = sanitizeFirestoreData({
        ...v,
        id: v.id || `voucher-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        event_id: eventIdStr,
        code: cleanCode,
        discount_type: v.discount_type,
        discount_value: Number(v.discount_value) || 0,
        applies_to: v.applies_to,
        status: v.status,
        times_used: Number(v.times_used) || 0,
        updated_at: now,
        created_at: v.created_at ?? now,
      });
      batch.set(docRef, voucherDocPayload, { merge: true });

      // If partner sharing is configured with an opaque share token, maintain direct lookup mapping in partner_shares and pre-compute partner_voucher_reports
      if (v.partner_share_token?.trim()) {
        const shareTokenClean = v.partner_share_token.trim();
        const shareRef = doc(db, "partner_shares", shareTokenClean);
        const reportRef = doc(db, "partner_voucher_reports", shareTokenClean);
        if (v.partner_share_enabled) {
          batch.set(
            shareRef,
            {
              share_token: shareTokenClean,
              voucher_doc_id: docId,
              event_id: eventIdStr,
              voucher_code: cleanCode,
              updated_at: now,
            },
            { merge: true },
          );
        } else {
          batch.delete(shareRef);
          batch.delete(reportRef);
        }
      }
    }

    await batch.commit();
  } catch (batchErr) {
    console.error(`[Firestore] Failed to batch save event_vouchers for ${eventIdStr}:`, batchErr);
    throw batchErr;
  }

  // 2. Remove `vouchers` from public `events/{eventId}` document to prevent any leak
  try {
    const eventRef = doc(db, "events", eventIdStr);
    const updatePayload: Record<string, unknown> = {
      vouchers: deleteField(),
      updated_at: now,
    };
    await ensureEventDocInitialized(eventId, baseEvent, updatePayload);
    await updateDoc(eventRef, updatePayload);
  } catch (evErr) {
    console.warn(`[Firestore] Note: Could not deleteField vouchers on events/${eventIdStr}:`, evErr);
  }

  // 3. Pre-compute and sync partner_voucher_reports documents for enabled share tokens
  const enabledShareVouchers = vouchers.filter((v) => v.partner_share_enabled && v.partner_share_token?.trim());
  if (enabledShareVouchers.length > 0) {
    try {
      const registrations = await getEventRegistrations(eventIdStr);
      const { maskEmail, maskName, maskPhone, maskVoucherCode } = await import("@/lib/security/pii-mask");

      const reportBatch = writeBatch(db);
      for (const v of enabledShareVouchers) {
        const token = v.partner_share_token?.trim();
        if (!token) continue;
        const normCode = v.code.trim().toUpperCase();
        const matchedRegs = registrations.filter((reg) => {
          const regCode = (reg.voucher_code || "").trim().toUpperCase();
          const regVoucherId = reg.voucher_id;
          return (regCode && regCode === normCode) || (regVoucherId && v.id && regVoucherId === v.id);
        });

        matchedRegs.sort((a, b) => {
          const timeA = a.registered_at_millis || (a.registered_at ? new Date(a.registered_at).getTime() : 0);
          const timeB = b.registered_at_millis || (b.registered_at ? new Date(b.registered_at).getTime() : 0);
          return timeB - timeA;
        });

        const redemptions = matchedRegs.map((reg, index) => {
          let discountAmount: number | undefined;
          if (typeof reg.voucher_discount_amount === "number") {
            discountAmount = reg.voucher_discount_amount;
          } else if (v.discount_type === "fixed") {
            discountAmount = v.discount_value;
          }

          return {
            id: reg.id || `redemption-${index}`,
            redeemed_at: reg.registered_at || new Date().toISOString(),
            attendee_name_masked: maskName(reg.member_name || "Attendee"),
            attendee_email_masked: maskEmail(reg.member_email || ""),
            attendee_phone_masked: reg.member_phone ? maskPhone(reg.member_phone) : undefined,
            ticket_name: reg.ticket_tier || reg.ticket_type,
            ticket_type: reg.ticket_type,
            status: reg.status,
            discount_amount: discountAmount,
          };
        });

        const totalRedeemed = Math.max(v.times_used || 0, redemptions.length);
        const usageLimit = typeof v.usage_limit === "number" && v.usage_limit > 0 ? v.usage_limit : null;
        const percentUsed = usageLimit ? Math.min(100, Math.round((totalRedeemed / usageLimit) * 100)) : 100;
        const totalDiscountGiven = redemptions.reduce((acc, curr) => acc + (curr.discount_amount || 0), 0);

        const isCodeMasked = !v.partner_show_voucher_code;
        const voucherDisplayCode = isCodeMasked ? maskVoucherCode(v.code) : v.code.toUpperCase();
        const discountDisplay =
          v.discount_type === "percentage"
            ? `${v.discount_value}% OFF`
            : `Rp ${v.discount_value.toLocaleString("id-ID")} OFF`;

        const reportData = sanitizeFirestoreData({
          partner_name: v.partner_name || null,
          partner_access_code: v.partner_access_code || null,
          event_id: eventIdStr,
          event_title: baseEvent?.title || "GDG Jakarta Event",
          event_start_date: baseEvent?.start_date || null,
          event_end_date: baseEvent?.end_date || null,
          event_banner_url: baseEvent?.picture_url || baseEvent?.banner_url || null,
          voucher_display_code: voucherDisplayCode,
          is_code_masked: isCodeMasked,
          discount_display: discountDisplay,
          discount_type: v.discount_type,
          discount_value: v.discount_value,
          applies_to: v.applies_to,
          status: v.status,
          usage_limit: usageLimit,
          times_used: totalRedeemed,
          percent_used: percentUsed,
          total_discount_given: totalDiscountGiven,
          redemptions,
          updated_at: now,
        });

        reportBatch.set(doc(db, "partner_voucher_reports", token), reportData, { merge: true });
      }
      await reportBatch.commit();
    } catch (reportErr) {
      console.warn("[Firestore] Failed to sync partner_voucher_reports:", reportErr);
    }
  }
}

/**
 * Loads a pre-computed public partner voucher report directly using Firebase Web SDK.
 * Bypasses Node.js server DNS resolution failures (getaddrinfo ENOTFOUND) in local development.
 * Note: partner_voucher_reports already has all PII masked server-side / upon saving.
 */
/**
 * Loads a public partner voucher report directly using Firebase Web SDK.
 * 1. Checks pre-computed partner_voucher_reports/{token}.
 * 2. If missing, attempts direct lookup via partner_shares/{token} -> event_vouchers/{docId} & events/{eventId}.
 */
export async function getPublicPartnerVoucherReport(
  shareToken: string,
  accessCode?: string,
): Promise<
  | { success: true; report: import("./types").PublicPartnerVoucherReport }
  | { success: false; error: string; requiresCode?: boolean }
> {
  const cleanToken = (shareToken || "").trim();
  if (!cleanToken) {
    return { success: false, error: "Invalid or missing share link." };
  }

  try {
    // 1. Try reading pre-computed report
    const reportRef = doc(db, "partner_voucher_reports", cleanToken);
    const snap = await getDoc(reportRef);

    if (snap.exists() && snap.data()) {
      const docData = snap.data();
      const storedAccessCode = String(docData.partner_access_code || "").trim();
      const providedCode = (accessCode || "").trim();

      if (storedAccessCode) {
        if (!providedCode) {
          return {
            success: false,
            error: "Access code is required to view this partner report.",
            requiresCode: true,
          };
        }
        if (providedCode.toUpperCase() !== storedAccessCode.toUpperCase()) {
          return {
            success: false,
            error: "Incorrect access code. Please check with the organizer.",
            requiresCode: true,
          };
        }
      }

      const report: import("./types").PublicPartnerVoucherReport = {
        partner_name: (docData.partner_name as string) || undefined,
        event_id: String(docData.event_id || ""),
        event_title: String(docData.event_title || "GDG Jakarta Event"),
        event_start_date: (docData.event_start_date as string) ?? null,
        event_end_date: (docData.event_end_date as string) ?? null,
        event_banner_url: (docData.event_banner_url as string) || undefined,
        voucher_display_code: String(docData.voucher_display_code || "PROMO"),
        is_code_masked: Boolean(docData.is_code_masked),
        discount_display: String(docData.discount_display || ""),
        discount_type: (docData.discount_type as "percentage" | "fixed") || "fixed",
        discount_value: Number(docData.discount_value) || 0,
        applies_to: (docData.applies_to as "all" | "ticket" | "bundle" | "merchandise") || "all",
        status: (docData.status as "active" | "inactive" | "expired") || "active",
        usage_limit: docData.usage_limit != null ? Number(docData.usage_limit) : null,
        times_used: Number(docData.times_used) || 0,
        percent_used: Number(docData.percent_used) || 0,
        total_discount_given: Number(docData.total_discount_given) || 0,
        redemptions: Array.isArray(docData.redemptions)
          ? (docData.redemptions as import("./types").MaskedVoucherRedemption[])
          : [],
      };

      return { success: true, report };
    }

    // 2. Direct fallback via partner_shares lookup doc
    const shareRef = doc(db, "partner_shares", cleanToken);
    const shareSnap = await getDoc(shareRef);
    if (shareSnap.exists() && shareSnap.data()) {
      const shareData = shareSnap.data();
      const voucherDocId = String(shareData.voucher_doc_id || "").trim();
      const eventIdStr = String(shareData.event_id || "").trim();

      if (voucherDocId) {
        const voucherRef = doc(db, "event_vouchers", voucherDocId);
        const voucherSnap = await getDoc(voucherRef);

        if (voucherSnap.exists() && voucherSnap.data()) {
          const v = voucherSnap.data() as import("./types").EventVoucher;
          if (v.partner_share_enabled && v.partner_share_token === cleanToken) {
            const storedAccessCode = String(v.partner_access_code || "").trim();
            const providedCode = (accessCode || "").trim();

            if (storedAccessCode) {
              if (!providedCode) {
                return {
                  success: false,
                  error: "Access code is required to view this partner report.",
                  requiresCode: true,
                };
              }
              if (providedCode.toUpperCase() !== storedAccessCode.toUpperCase()) {
                return {
                  success: false,
                  error: "Incorrect access code. Please check with the organizer.",
                  requiresCode: true,
                };
              }
            }

            let eventTitle = "GDG Jakarta Event";
            let eventStartDate: string | null = null;
            let eventEndDate: string | null = null;
            let eventBannerUrl: string | undefined;

            if (eventIdStr) {
              try {
                const eventSnap = await getDoc(doc(db, "events", eventIdStr));
                if (eventSnap.exists()) {
                  const evData = eventSnap.data();
                  eventTitle = (evData.title as string) || eventTitle;
                  eventStartDate = (evData.start_date as string) ?? null;
                  eventEndDate = (evData.end_date as string) ?? null;
                  eventBannerUrl = (evData.picture_url as string) || (evData.banner_url as string) || undefined;
                }
              } catch {
                // Non-critical fallback
              }
            }

            const { maskVoucherCode } = await import("@/lib/security/pii-mask");
            const isCodeMasked = !v.partner_show_voucher_code;
            const voucherDisplayCode = isCodeMasked ? maskVoucherCode(v.code) : v.code.toUpperCase();
            const discountDisplay =
              v.discount_type === "percentage"
                ? `${v.discount_value}% OFF`
                : `Rp ${(v.discount_value || 0).toLocaleString("id-ID")} OFF`;

            const usageLimit = typeof v.usage_limit === "number" && v.usage_limit > 0 ? v.usage_limit : null;
            const timesUsed = Number(v.times_used) || 0;
            const percentUsed = usageLimit ? Math.min(100, Math.round((timesUsed / usageLimit) * 100)) : 100;

            const report: import("./types").PublicPartnerVoucherReport = {
              partner_name: v.partner_name || undefined,
              event_id: eventIdStr,
              event_title: eventTitle,
              event_start_date: eventStartDate,
              event_end_date: eventEndDate,
              event_banner_url: eventBannerUrl,
              voucher_display_code: voucherDisplayCode,
              is_code_masked: isCodeMasked,
              discount_display: discountDisplay,
              discount_type: v.discount_type,
              discount_value: v.discount_value,
              applies_to: v.applies_to,
              status: v.status,
              usage_limit: usageLimit,
              times_used: timesUsed,
              percent_used: percentUsed,
              total_discount_given: 0,
              redemptions: [],
            };

            return { success: true, report };
          }
        }
      }
    }

    return { success: false, error: "Voucher report not found or link has expired." };
  } catch (err) {
    console.warn("[getPublicPartnerVoucherReport] error:", err);
    return { success: false, error: "Failed to load partner report." };
  }
}

/**
 * Resets redemptions for a specific voucher back to 0, clears redemption attribution,
 * and records an immutable audit log entry capturing who cleared the redemptions.
 */
export async function resetEventVoucherRedemptions(
  eventId: string,
  voucherCode: string,
  actor: { id: string; name: string; email?: string },
  reason?: string,
): Promise<{ success: boolean; previousTimesUsed: number }> {
  if (typeof window === "undefined" || !eventId || !voucherCode) {
    return { success: false, previousTimesUsed: 0 };
  }

  const eventIdStr = String(eventId);
  const cleanCode = voucherCode.trim().toUpperCase();
  const docId = `${eventIdStr}_${cleanCode}`;
  const vDocRef = doc(db, "event_vouchers", docId);
  const vSnap = await getDoc(vDocRef);

  if (!vSnap.exists()) {
    throw new Error(`Voucher "${cleanCode}" not found.`);
  }

  const vData = vSnap.data() as EventVoucher;
  const previousTimesUsed = vData.times_used ?? 0;
  const now = new Date().toISOString();

  // 1. Reset voucher document in event_vouchers
  const resetPayload: Record<string, unknown> = {
    times_used: 0,
    redeemed_by_member_id: deleteField(),
    redeemed_by_name: deleteField(),
    redeemed_by_email: deleteField(),
    redeemed_at: deleteField(),
    last_reset_at: now,
    last_reset_by_id: actor.id,
    last_reset_by_name: actor.name,
    last_reset_previous_times_used: previousTimesUsed,
    updated_at: now,
  };
  if (actor.email) {
    resetPayload.last_reset_by_email = actor.email;
  }
  if (reason?.trim()) {
    resetPayload.last_reset_reason = reason.trim();
  }

  await updateDoc(vDocRef, resetPayload);

  // 2. If voucher originated from a bundle purchase, reset purchaser's friend voucher status
  if (vData.source_registration_id) {
    try {
      const purchaserRegRef = doc(db, "event_registrations", vData.source_registration_id);
      const purchaserRegSnap = await getDoc(purchaserRegRef);
      if (purchaserRegSnap.exists()) {
        const pData = purchaserRegSnap.data() as FirestoreRegistration;
        if (Array.isArray(pData.bundle_vouchers)) {
          const updatedBuyerVouchers = pData.bundle_vouchers.map((bv) => {
            if (bv.code.toUpperCase() === cleanCode) {
              const resetItem: BundleIssuedVoucher = {
                ...bv,
                status: "available",
              };
              delete resetItem.redeemed_by_member_id;
              delete resetItem.redeemed_by_name;
              delete resetItem.redeemed_by_email;
              delete resetItem.redeemed_at;
              return resetItem;
            }
            return bv;
          });
          await updateDoc(
            purchaserRegRef,
            sanitizeFirestoreData({
              bundle_vouchers: updatedBuyerVouchers,
              updated_at: now,
            }),
          );
        }
      }
    } catch (buyerResetErr) {
      console.warn("[Firestore] Failed to update purchaser bundle voucher state on reset:", buyerResetErr);
    }
  }

  // 3. Write structured audit log entry to audit_logs collection
  try {
    const auditEntry: AuditLogEntry = {
      action: "voucher_reset",
      entity_type: "voucher",
      entity_id: docId,
      event_id: eventIdStr,
      actor_id: actor.id,
      actor_name: actor.name,
      actor_email: actor.email,
      previous_value: previousTimesUsed,
      new_value: 0,
      notes: reason?.trim()
        ? `${reason.trim()} (previously ${previousTimesUsed} used${vData.redeemed_by_name ? `, claimed by ${vData.redeemed_by_name}` : ""})`
        : `Voucher ${cleanCode} redemptions cleared (previously ${previousTimesUsed} used${vData.redeemed_by_name ? `, claimed by ${vData.redeemed_by_name}` : ""})`,
      timestamp: now,
    };
    await addDoc(collection(db, "audit_logs"), sanitizeFirestoreData(auditEntry));
    console.log(
      `[Audit Log] Organizer ${actor.name} (${actor.email ?? "unknown"}) reset voucher ${cleanCode} (was ${previousTimesUsed} used).`,
    );
  } catch (auditErr) {
    console.warn("[resetEventVoucherRedemptions] Failed writing audit log:", auditErr);
  }

  return { success: true, previousTimesUsed };
}

export async function updateEventReferralConfig(
  eventId: string,
  config: {
    referral_enabled?: boolean;
    referral_discount_type?: "percentage" | "fixed";
    referral_discount_percentage?: number | null;
    referral_discount_amount?: number | null;
  },
  baseEvent?: Partial<FirestoreEvent>,
): Promise<void> {
  if (typeof window === "undefined" || !eventId) return;
  const eventRef = doc(db, "events", String(eventId));
  const updatePayload: Record<string, unknown> = {
    ...config,
    updated_at: new Date().toISOString(),
  };

  const exists = await ensureEventDocInitialized(eventId, baseEvent, updatePayload);
  if (!exists) return;

  const sanitized = sanitizeFirestoreData(updatePayload);
  await setDoc(eventRef, sanitized, { merge: true });
}

export async function updateEventBundles(
  eventId: string,
  bundles: EventBundlePackage[],
  baseEvent?: Partial<FirestoreEvent>,
): Promise<void> {
  if (typeof window === "undefined") return;
  const eventRef = doc(db, "events", String(eventId));
  const updatePayload: Record<string, unknown> = {
    bundles,
    updated_at: new Date().toISOString(),
  };

  const exists = await ensureEventDocInitialized(eventId, baseEvent, updatePayload);
  if (!exists) return;

  const sanitized = sanitizeFirestoreData(updatePayload);
  await setDoc(eventRef, sanitized, { merge: true });
}

function cleanPresentationSlides(slides?: EventPresentationSlide[]): EventPresentationSlide[] {
  if (!slides || !Array.isArray(slides)) return [];
  return slides.map((s) => {
    const cleaned: EventPresentationSlide = {
      id: s.id || `slide-${Date.now()}`,
      title: s.title || "Untitled Presentation",
    };
    if (s.agenda_activity_id?.trim()) cleaned.agenda_activity_id = s.agenda_activity_id.trim();
    if (s.time_slot?.trim()) cleaned.time_slot = s.time_slot.trim();

    if (Array.isArray(s.speakers) && s.speakers.length > 0) {
      const validSpeakers = s.speakers
        .filter((sp) => Boolean(sp?.name?.trim()))
        .map((sp) => ({
          name: sp.name.trim(),
          ...(sp.role?.trim() ? { role: sp.role.trim() } : {}),
          ...(sp.avatar_url?.trim() ? { avatar_url: sp.avatar_url.trim() } : {}),
          ...(sp.type?.trim() ? { type: sp.type.trim() } : {}),
        }));
      if (validSpeakers.length > 0) {
        cleaned.speakers = validSpeakers;
        if (!s.speaker_name?.trim()) {
          cleaned.speaker_name = validSpeakers.map((sp) => sp.name).join(", ");
        }
      }
    }

    if (s.speaker_name?.trim() && !cleaned.speaker_name) {
      cleaned.speaker_name = s.speaker_name.trim();
    }
    if (s.slides_url?.trim()) cleaned.slides_url = s.slides_url.trim();
    if (s.slides_title?.trim()) cleaned.slides_title = s.slides_title.trim();
    if (Array.isArray(s.related_links)) {
      const validLinks = s.related_links
        .map((l) => (l ? normalizeRelatedLink(l) : null))
        .filter((l): l is SessionRelatedLink => Boolean(l && l.url.trim().length > 0))
        .map((l) => ({
          title: (l.title || "").trim(),
          url: l.url.trim(),
        }));
      if (validLinks.length > 0) {
        cleaned.related_links = validLinks;
      }
    }
    return cleaned;
  });
}

export async function updateEventHighlightsMedia(
  eventId: string,
  data: {
    highlight_video_url?: string;
    highlight_video_title?: string;
    photo_album_url?: string;
    photo_album_title?: string;
    recap_description?: string;
    presentation_slides?: EventPresentationSlide[];
    sessions?: EventSession[];
  },
  baseEvent?: Partial<FirestoreEvent>,
): Promise<void> {
  if (typeof window === "undefined") return;
  const eventRef = doc(db, "events", String(eventId));
  const updatePayload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (data.highlight_video_url !== undefined) {
    updatePayload.highlight_video_url = data.highlight_video_url.trim()
      ? data.highlight_video_url.trim()
      : deleteField();
  }
  if (data.highlight_video_title !== undefined) {
    updatePayload.highlight_video_title = data.highlight_video_title.trim()
      ? data.highlight_video_title.trim()
      : deleteField();
  }
  if (data.photo_album_url !== undefined) {
    updatePayload.photo_album_url = data.photo_album_url.trim() ? data.photo_album_url.trim() : deleteField();
  }
  if (data.photo_album_title !== undefined) {
    updatePayload.photo_album_title = data.photo_album_title.trim() ? data.photo_album_title.trim() : deleteField();
  }
  if (data.recap_description !== undefined) {
    updatePayload.recap_description = data.recap_description.trim() ? data.recap_description.trim() : deleteField();
  }
  if (data.presentation_slides !== undefined) {
    const cleanedSlides = cleanPresentationSlides(data.presentation_slides);
    updatePayload.presentation_slides = cleanedSlides.length > 0 ? cleanedSlides : deleteField();
  } else if (data.sessions !== undefined) {
    // Legacy fallback only if presentation_slides is omitted
    updatePayload.sessions = data.sessions.length > 0 ? data.sessions : deleteField();
  }

  const exists = await ensureEventDocInitialized(eventId, baseEvent, updatePayload);
  if (!exists) return;

  const sanitized = sanitizeFirestoreData(updatePayload);
  await setDoc(eventRef, sanitized, { merge: true });
}

export async function updateEventEmailTemplates(
  eventId: string,
  emailTemplates: EventEmailTemplates,
  baseEvent?: Partial<FirestoreEvent>,
): Promise<void> {
  if (typeof window === "undefined") return;
  const eventRef = doc(db, "events", String(eventId));
  const updatePayload: Record<string, unknown> = {
    email_templates: emailTemplates,
    updated_at: new Date().toISOString(),
  };

  const exists = await ensureEventDocInitialized(eventId, baseEvent, updatePayload);
  if (!exists) return;

  const sanitized = sanitizeFirestoreData(updatePayload);
  await setDoc(eventRef, sanitized, { merge: true });
}

export async function updateEventPrinterConfig(
  eventId: string,
  printerConfig: Partial<import("@/lib/printers/types").PrinterConfig>,
  baseEvent?: Partial<FirestoreEvent>,
): Promise<void> {
  if (typeof window === "undefined") return;
  const eventRef = doc(db, "events", String(eventId));
  const updatePayload: Record<string, unknown> = {
    printer_config: printerConfig,
    updated_at: new Date().toISOString(),
  };

  const exists = await ensureEventDocInitialized(eventId, baseEvent, updatePayload);
  if (!exists) return;

  const sanitized = sanitizeFirestoreData(updatePayload);
  await setDoc(eventRef, sanitized, { merge: true });
}

// ── Breakout Sessions & Session Check-in ───────────────────────────────────

export async function updateEventBreakoutSessions(
  eventId: string,
  sessions: EventSession[],
  defaultSessionName?: string,
  baseEvent?: Partial<FirestoreEvent>,
  defaultSessionDetails?: {
    default_session_time?: string;
    default_session_checkin_deadline?: string;
    default_session_location?: string;
    default_session_location_url?: string;
  },
): Promise<void> {
  if (typeof window === "undefined") return;
  const eventRef = doc(db, "events", String(eventId));
  const now = new Date().toISOString();
  const cleanedSessions = sessions.map((sess) => ({
    ...sess,
    ...(Array.isArray(sess.related_links)
      ? {
          related_links: sess.related_links
            .map((l) => (l ? normalizeRelatedLink(l) : null))
            .filter((l): l is SessionRelatedLink => Boolean(l && l.url.trim().length > 0))
            .map((l) => ({
              title: (l.title || "").trim(),
              url: l.url.trim(),
            })),
        }
      : {}),
  }));

  const updatePayload: Record<string, unknown> = {
    sessions: cleanedSessions.length > 0 ? cleanedSessions : deleteField(),
    ...(defaultSessionName !== undefined
      ? {
          default_session_name: defaultSessionName.trim() ? defaultSessionName.trim() : "Main Event",
        }
      : {}),
    ...(defaultSessionDetails?.default_session_time !== undefined
      ? {
          default_session_time: defaultSessionDetails.default_session_time.trim()
            ? defaultSessionDetails.default_session_time.trim()
            : deleteField(),
        }
      : {}),
    ...(defaultSessionDetails?.default_session_checkin_deadline !== undefined
      ? {
          default_session_checkin_deadline: defaultSessionDetails.default_session_checkin_deadline.trim()
            ? defaultSessionDetails.default_session_checkin_deadline.trim()
            : deleteField(),
        }
      : {}),
    ...(defaultSessionDetails?.default_session_location !== undefined
      ? {
          default_session_location: defaultSessionDetails.default_session_location.trim()
            ? defaultSessionDetails.default_session_location.trim()
            : deleteField(),
        }
      : {}),
    ...(defaultSessionDetails?.default_session_location_url !== undefined
      ? {
          default_session_location_url: defaultSessionDetails.default_session_location_url.trim()
            ? defaultSessionDetails.default_session_location_url.trim()
            : deleteField(),
        }
      : {}),
    updated_at: now,
  };

  const exists = await ensureEventDocInitialized(eventId, baseEvent, updatePayload);
  if (!exists) return;

  const sanitized = sanitizeFirestoreData(updatePayload);
  await setDoc(eventRef, sanitized, { merge: true });

  try {
    await recalculateEventCapacityCounters(eventId);
  } catch (err) {
    console.warn("[Firestore] Failed to recalculate session counters after updateEventBreakoutSessions:", err);
  }
}

export async function assignRegistrantsToBreakoutSession(
  eventId: string,
  sessionId: string,
  sessionTitle: string,
  registrationIds: string[],
  markCheckedIn = false,
  reviewer?: { id: string; name: string; email?: string },
): Promise<{ updatedCount: number }> {
  if (typeof window === "undefined" || registrationIds.length === 0) return { updatedCount: 0 };

  const now = new Date().toISOString();
  const batch = writeBatch(db);
  let updatedCount = 0;

  for (const regId of registrationIds) {
    const regRef = doc(db, "event_registrations", regId);
    const snap = await getDoc(regRef);
    if (!snap.exists()) continue;

    const data = snap.data() as FirestoreRegistration;
    const currentBreakoutIds = Array.isArray(data.breakout_session_ids) ? [...data.breakout_session_ids] : [];
    if (!currentBreakoutIds.includes(sessionId)) {
      currentBreakoutIds.push(sessionId);
    }

    const updateFields: Record<string, unknown> = {
      breakout_session_ids: currentBreakoutIds,
      updated_at: now,
    };

    if (markCheckedIn) {
      const existingCheckIns = data.session_check_ins ? { ...data.session_check_ins } : {};
      existingCheckIns[sessionId] = sanitizeFirestoreData<SessionCheckInRecord>({
        session_id: sessionId,
        session_title: sessionTitle,
        is_checked_in: true,
        checked_in_at: now,
        checked_in_by_id: reviewer?.id ?? "organizer",
        checked_in_by_name: reviewer?.name ?? "Organizer",
        checked_in_by_email: reviewer?.email,
        check_in_method: "manual",
      });
      updateFields.session_check_ins = existingCheckIns;
    }

    batch.update(regRef, sanitizeFirestoreData(updateFields));
    updatedCount += 1;
  }

  if (updatedCount > 0) {
    await batch.commit();
    try {
      await recalculateEventCapacityCounters(eventId);
    } catch (err) {
      console.warn("[Firestore] Failed to recalculate session counters after manual assignment:", err);
    }
  }

  return { updatedCount };
}

export async function removeRegistrantFromBreakoutSession(
  eventId: string,
  sessionId: string,
  registrationId: string,
  sessionTitle?: string,
): Promise<void> {
  if (typeof window === "undefined" || !registrationId) return;
  const regRef = doc(db, "event_registrations", registrationId);
  const snap = await getDoc(regRef);
  if (!snap.exists()) return;

  const data = snap.data() as FirestoreRegistration;
  const now = new Date().toISOString();
  const updatedBreakoutIds = (data.breakout_session_ids ?? []).filter((id) => id !== sessionId);
  const updatedCheckIns = { ...(data.session_check_ins ?? {}) };
  delete updatedCheckIns[sessionId];

  const updateFields: Record<string, unknown> = {
    breakout_session_ids: updatedBreakoutIds,
    session_check_ins: updatedCheckIns,
    updated_at: now,
  };

  const normTitle = (sessionTitle ?? "").trim().toLowerCase();
  const matchesPrimarySession =
    data.session_id === sessionId ||
    data.answers?.session_id === sessionId ||
    (normTitle.length > 0 &&
      typeof data.session_title === "string" &&
      data.session_title.trim().toLowerCase() === normTitle);

  if (matchesPrimarySession) {
    updateFields.session_id = deleteField();
    updateFields.session_title = deleteField();
  }

  if (data.answers && typeof data.answers === "object") {
    const updatedAnswers = { ...data.answers };
    let answersChanged = false;

    const matchesAnswerTitle = (val: unknown) => {
      if (typeof val !== "string" || !normTitle) return false;
      const clean = val.toLowerCase().split(",")[0].trim();
      return clean === normTitle || clean.includes(normTitle) || normTitle.includes(clean);
    };

    if (matchesPrimarySession || updatedAnswers.session_id === sessionId) {
      if ("session_id" in updatedAnswers) {
        delete updatedAnswers.session_id;
        answersChanged = true;
      }
      if ("session_title" in updatedAnswers) {
        delete updatedAnswers.session_title;
        answersChanged = true;
      }
    }
    if (matchesPrimarySession || matchesAnswerTitle(updatedAnswers.session_title)) {
      if ("session_title" in updatedAnswers) {
        delete updatedAnswers.session_title;
        answersChanged = true;
      }
    }
    if (matchesPrimarySession || matchesAnswerTitle(updatedAnswers.session)) {
      if ("session" in updatedAnswers) {
        delete updatedAnswers.session;
        answersChanged = true;
      }
    }
    if (matchesPrimarySession || matchesAnswerTitle(updatedAnswers.Session)) {
      if ("Session" in updatedAnswers) {
        delete updatedAnswers.Session;
        answersChanged = true;
      }
    }

    if (answersChanged) {
      updateFields.answers = updatedAnswers;
    }
  }

  await updateDoc(regRef, updateFields);

  try {
    await recalculateEventCapacityCounters(eventId);
  } catch (err) {
    console.warn("[Firestore] Failed to recalculate session counters after removing registrant:", err);
  }
}

export async function updateBreakoutSessionCheckIn(
  registrationId: string,
  eventId: string,
  sessionId: string,
  sessionTitle: string,
  isCheckedIn: boolean,
  reviewer?: {
    id: string;
    name: string;
    email?: string;
    method?: "qr_scan" | "manual";
    rawQr?: string;
    bevyAttendeeId?: number | null;
    syncedToBevy?: boolean;
  },
): Promise<SessionCheckInRecord> {
  if (typeof window === "undefined") {
    throw new Error("Client Firestore call not supported on server.");
  }

  const now = new Date().toISOString();
  if (registrationId.startsWith("sample_")) {
    return {
      session_id: sessionId,
      session_title: sessionTitle,
      checked_in_at: isCheckedIn ? now : null,
      is_checked_in: isCheckedIn,
      checked_in_by_id: reviewer?.id ?? null,
      checked_in_by_name: reviewer?.name ?? null,
      checked_in_by_email: reviewer?.email ?? null,
      check_in_method: reviewer?.method ?? "qr_scan",
      raw_qr_text: reviewer?.rawQr,
      synced_to_bevy: Boolean(reviewer?.syncedToBevy),
    };
  }

  const regRef = doc(db, "event_registrations", registrationId);
  const snap = await getDoc(regRef);
  if (!snap.exists()) {
    throw new Error(`Registration ${registrationId} not found.`);
  }

  const data = snap.data() as FirestoreRegistration;

  const currentBreakoutIds = Array.isArray(data.breakout_session_ids) ? [...data.breakout_session_ids] : [];
  if (isCheckedIn && data.session_id !== sessionId && !currentBreakoutIds.includes(sessionId)) {
    currentBreakoutIds.push(sessionId);
  }

  const record: SessionCheckInRecord = sanitizeFirestoreData<SessionCheckInRecord>({
    session_id: sessionId,
    session_title: sessionTitle,
    is_checked_in: isCheckedIn,
    checked_in_at: isCheckedIn ? now : undefined,
    checked_in_by_id: isCheckedIn ? (reviewer?.id ?? "organizer") : undefined,
    checked_in_by_name: isCheckedIn ? (reviewer?.name ?? "Organizer") : undefined,
    checked_in_by_email: isCheckedIn ? reviewer?.email : undefined,
    check_in_method: isCheckedIn ? (reviewer?.method ?? "manual") : undefined,
    raw_qr_text: isCheckedIn ? reviewer?.rawQr : undefined,
    bevy_attendee_id: isCheckedIn ? (reviewer?.bevyAttendeeId ?? data.bevy_attendee_id) : undefined,
    synced_to_bevy: isCheckedIn ? (reviewer?.syncedToBevy ?? false) : undefined,
  });

  const existingCheckIns = data.session_check_ins ? { ...data.session_check_ins } : {};
  existingCheckIns[sessionId] = record;

  await updateDoc(
    regRef,
    sanitizeFirestoreData({
      breakout_session_ids: currentBreakoutIds,
      session_check_ins: existingCheckIns,
      ...(reviewer?.bevyAttendeeId && !data.bevy_attendee_id ? { bevy_attendee_id: reviewer.bevyAttendeeId } : {}),
      updated_at: now,
    }),
  );

  try {
    const auditEntry: AuditLogEntry = sanitizeFirestoreData({
      action: "registration_status_change",
      entity_type: "registration",
      entity_id: registrationId,
      event_id: eventId,
      event_title: data.event_title ? data.event_title.slice(0, 300) : undefined,
      member_id: data.member_id,
      member_name: data.member_name,
      member_email: data.member_email?.includes("@") ? data.member_email : undefined,
      actor_id: reviewer?.id ?? "organizer",
      actor_name: reviewer?.name ?? "Organizer",
      actor_email: reviewer?.email?.includes("@") ? reviewer.email : undefined,
      previous_value: data.session_check_ins?.[sessionId]?.is_checked_in
        ? "session_checked_in"
        : "session_not_checked_in",
      new_value: isCheckedIn ? "session_checked_in" : "session_not_checked_in",
      notes: isCheckedIn
        ? `Checked in to session "${sessionTitle}" (${reviewer?.method === "qr_scan" ? "QR Scan" : "Manual"}).`
        : `Session check-in reverted for "${sessionTitle}".`,
      timestamp: now,
    });
    await addDoc(collection(db, "audit_logs"), auditEntry);
  } catch (err) {
    console.warn("[Firestore] Failed to write session check-in audit log:", err);
  }

  try {
    await recalculateEventCapacityCounters(eventId);
  } catch (err) {
    console.warn("[Firestore] Failed to recalculate session counters after session check-in:", err);
  }

  return record;
}

// ── Sync Metadata ───────────────────────────────────────────────────────────

export async function getSyncMetadata(): Promise<FirestoreSyncMetadata | null> {
  if (typeof window === "undefined") return null;
  try {
    const docRef = doc(db, "sync_metadata", "bevy");
    const snap = await getDoc(docRef);
    if (!snap.exists()) return null;
    return snap.data() as FirestoreSyncMetadata;
  } catch (error) {
    console.error("[Firestore] getSyncMetadata error:", error);
    return null;
  }
}

export async function updateSyncMetadata(metadata: Partial<FirestoreSyncMetadata>): Promise<void> {
  if (typeof window === "undefined") return;
  const docRef = doc(db, "sync_metadata", "bevy");
  const sanitized = sanitizeFirestoreData({ ...metadata, id: "bevy" });
  await setDoc(docRef, sanitized, { merge: true });
}

// ── Content Settings (FAQ & Partnership) ────────────────────────────────────

export async function getFaqContentDoc(): Promise<FaqContent | null> {
  if (typeof window === "undefined") return null;
  try {
    const docRef = doc(db, "content_settings", "faq");
    const snap = await getDoc(docRef);
    if (!snap.exists()) return null;
    return snap.data() as FaqContent;
  } catch (error) {
    console.error("[Firestore] getFaqContentDoc error:", error);
    return null;
  }
}

export async function saveFaqContentDoc(content: FaqContent): Promise<void> {
  if (typeof window === "undefined") return;
  const docRef = doc(db, "content_settings", "faq");
  const sanitized = sanitizeFirestoreData({
    ...content,
    updatedAt: new Date().toISOString(),
  });
  await setDoc(docRef, sanitized, { merge: true });
}

export function subscribeFaqContentDoc(
  onUpdate: (content: FaqContent) => void,
  onError?: (error: Error) => void,
): () => void {
  if (typeof window === "undefined") {
    return () => {
      // noop in server or non-window environment
    };
  }
  const docRef = doc(db, "content_settings", "faq");
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.exists()) {
        onUpdate(snap.data() as FaqContent);
      }
    },
    (err) => {
      console.warn("[Firestore] subscribeFaqContentDoc error:", err);
      onError?.(err);
    },
  );
}

export async function getPartnershipContentDoc(): Promise<PartnershipContent | null> {
  if (typeof window === "undefined") return null;
  try {
    const docRef = doc(db, "content_settings", "partnership");
    const snap = await getDoc(docRef);
    if (!snap.exists()) return null;
    return snap.data() as PartnershipContent;
  } catch (error) {
    console.error("[Firestore] getPartnershipContentDoc error:", error);
    return null;
  }
}

export async function savePartnershipContentDoc(content: PartnershipContent): Promise<void> {
  if (typeof window === "undefined") return;
  const docRef = doc(db, "content_settings", "partnership");
  const sanitized = sanitizeFirestoreData({
    ...content,
    updatedAt: new Date().toISOString(),
  });
  await setDoc(docRef, sanitized, { merge: true });
}

export function subscribePartnershipContentDoc(
  onUpdate: (content: PartnershipContent) => void,
  onError?: (error: Error) => void,
): () => void {
  if (typeof window === "undefined") {
    return () => {
      // noop in server or non-window environment
    };
  }
  const docRef = doc(db, "content_settings", "partnership");
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.exists()) {
        onUpdate(snap.data() as PartnershipContent);
      }
    },
    (err) => {
      console.warn("[Firestore] subscribePartnershipContentDoc error:", err);
      onError?.(err);
    },
  );
}

// ── Featured Event (Home Public Page Spotlight) ───────────────────────────

export async function getFeaturedEventContentDoc(): Promise<FeaturedEventContent | null> {
  if (typeof window === "undefined") return null;
  try {
    const docRef = doc(db, "content_settings", "featured_event");
    const snap = await getDoc(docRef);
    if (!snap.exists()) return null;
    return snap.data() as FeaturedEventContent;
  } catch (error) {
    console.error("[Firestore] getFeaturedEventContentDoc error:", error);
    return null;
  }
}

export async function saveFeaturedEventContentDoc(content: FeaturedEventContent): Promise<void> {
  if (typeof window === "undefined") return;
  const docRef = doc(db, "content_settings", "featured_event");
  const sanitized = sanitizeFirestoreData({
    ...content,
    updatedAt: new Date().toISOString(),
  });
  await setDoc(docRef, sanitized, { merge: true });
}

export function subscribeFeaturedEventContentDoc(
  onUpdate: (content: FeaturedEventContent) => void,
  onError?: (error: Error) => void,
): () => void {
  if (typeof window === "undefined") {
    return () => {
      // noop in server or non-window environment
    };
  }
  const docRef = doc(db, "content_settings", "featured_event");
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.exists()) {
        onUpdate(snap.data() as FeaturedEventContent);
      }
    },
    (err) => {
      console.warn("[Firestore] subscribeFeaturedEventContentDoc error:", err);
      onError?.(err);
    },
  );
}

// ── Payment Policy Content Settings ────────────────────────────────────────

export async function getPaymentPolicyContentDoc(): Promise<PaymentPolicyContent | null> {
  if (typeof window === "undefined") return null;
  try {
    const docRef = doc(db, "content_settings", "payment_policy");
    const snap = await getDoc(docRef);
    if (!snap.exists()) return null;
    return snap.data() as PaymentPolicyContent;
  } catch (error) {
    console.error("[Firestore] getPaymentPolicyContentDoc error:", error);
    return null;
  }
}

export async function savePaymentPolicyContentDoc(content: PaymentPolicyContent): Promise<void> {
  if (typeof window === "undefined") return;
  const docRef = doc(db, "content_settings", "payment_policy");
  const sanitized = sanitizeFirestoreData({
    ...content,
    updatedAt: new Date().toISOString(),
  });
  await setDoc(docRef, sanitized, { merge: true });
}

export function subscribePaymentPolicyContentDoc(
  onUpdate: (content: PaymentPolicyContent) => void,
  onError?: (error: Error) => void,
): () => void {
  if (typeof window === "undefined") {
    return () => {
      // noop in server or non-window environment
    };
  }
  const docRef = doc(db, "content_settings", "payment_policy");
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.exists()) {
        onUpdate(snap.data() as PaymentPolicyContent);
      }
    },
    (err) => {
      console.warn("[Firestore] subscribePaymentPolicyContentDoc error:", err);
      onError?.(err);
    },
  );
}

// ── Documentation Guideline Content Settings ────────────────────────────────

export async function getDocumentationGuidelineContentDoc(): Promise<DocumentationGuidelineContent | null> {
  if (typeof window === "undefined") return null;
  try {
    const docRef = doc(db, "content_settings", "documentation_guideline");
    const snap = await getDoc(docRef);
    if (!snap.exists()) return null;
    return snap.data() as DocumentationGuidelineContent;
  } catch (error) {
    console.error("[Firestore] getDocumentationGuidelineContentDoc error:", error);
    return null;
  }
}

export async function saveDocumentationGuidelineContentDoc(content: DocumentationGuidelineContent): Promise<void> {
  if (typeof window === "undefined") return;
  const docRef = doc(db, "content_settings", "documentation_guideline");
  const sanitized = sanitizeFirestoreData({
    ...content,
    updatedAt: new Date().toISOString(),
  });
  await setDoc(docRef, sanitized, { merge: true });
}

export function subscribeDocumentationGuidelineContentDoc(
  onUpdate: (content: DocumentationGuidelineContent) => void,
  onError?: (error: Error) => void,
): () => void {
  if (typeof window === "undefined") {
    return () => {
      // noop in server or non-window environment
    };
  }
  const docRef = doc(db, "content_settings", "documentation_guideline");
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.exists()) {
        onUpdate(snap.data() as DocumentationGuidelineContent);
      }
    },
    (err) => {
      console.warn("[Firestore] subscribeDocumentationGuidelineContentDoc error:", err);
      onError?.(err);
    },
  );
}

// ── Captured Moments Content Settings ──────────────────────────────────────

export async function getCapturedMomentsContentDoc(): Promise<CapturedMomentsContent | null> {
  if (typeof window === "undefined") return null;
  try {
    const docRef = doc(db, "content_settings", "captured_moments");
    const snap = await getDoc(docRef);
    if (!snap.exists()) return null;
    return snap.data() as CapturedMomentsContent;
  } catch (error) {
    console.error("[Firestore] getCapturedMomentsContentDoc error:", error);
    return null;
  }
}

export async function saveCapturedMomentsContentDoc(content: CapturedMomentsContent): Promise<void> {
  if (typeof window === "undefined") return;
  const docRef = doc(db, "content_settings", "captured_moments");
  const sanitized = sanitizeFirestoreData({
    ...content,
    updatedAt: new Date().toISOString(),
  });
  await setDoc(docRef, sanitized, { merge: true });
}

export function subscribeCapturedMomentsContentDoc(
  onUpdate: (content: CapturedMomentsContent) => void,
  onError?: (error: Error) => void,
): () => void {
  if (typeof window === "undefined") {
    return () => {
      // noop in server or non-window environment
    };
  }
  const docRef = doc(db, "content_settings", "captured_moments");
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.exists()) {
        onUpdate(snap.data() as CapturedMomentsContent);
      }
    },
    (err) => {
      console.warn("[Firestore] subscribeCapturedMomentsContentDoc error:", err);
      onError?.(err);
    },
  );
}

// ── Attendee Companies Content Settings ────────────────────────────────────

export async function getAttendeeCompaniesContentDoc(): Promise<AttendeeCompaniesContent | null> {
  if (typeof window === "undefined") return null;
  try {
    const docRef = doc(db, "content_settings", "attendee_companies");
    const snap = await getDoc(docRef);
    if (!snap.exists()) return null;
    return snap.data() as AttendeeCompaniesContent;
  } catch (error) {
    console.error("[Firestore] getAttendeeCompaniesContentDoc error:", error);
    return null;
  }
}

export async function saveAttendeeCompaniesContentDoc(content: AttendeeCompaniesContent): Promise<void> {
  if (typeof window === "undefined") return;
  const docRef = doc(db, "content_settings", "attendee_companies");
  const sanitized = sanitizeFirestoreData({
    ...content,
    updatedAt: new Date().toISOString(),
  });
  await setDoc(docRef, sanitized, { merge: true });
}

export function subscribeAttendeeCompaniesContentDoc(
  onUpdate: (content: AttendeeCompaniesContent) => void,
  onError?: (error: Error) => void,
): () => void {
  if (typeof window === "undefined") {
    return () => {
      // noop in server or non-window environment
    };
  }
  const docRef = doc(db, "content_settings", "attendee_companies");
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.exists()) {
        onUpdate(snap.data() as AttendeeCompaniesContent);
      }
    },
    (err) => {
      console.warn("[Firestore] subscribeAttendeeCompaniesContentDoc error:", err);
      onError?.(err);
    },
  );
}

// ── Merchandise Delivery Requests ──────────────────────────────────────────

/**
 * Saves or initiates a merchandise delivery request for a registration.
 */
export async function saveMerchandiseDeliveryRequest(
  registrationId: string,
  deliveryRequest: MerchandiseDeliveryRequest,
  updatedItems?: SelectedMerchandiseOrder[],
): Promise<void> {
  if (typeof window === "undefined") return;
  const docRef = doc(db, "event_registrations", registrationId);
  const snap = await getDoc(docRef);
  const existing = snap.exists() ? (snap.data() as FirestoreRegistration) : null;
  const existingLogs = Array.isArray(existing?.status_logs) ? existing.status_logs : [];

  const now = new Date().toISOString();
  const logEntry: RegistrationStatusLog = {
    id: `log_${Date.now()}_delivery_request_submitted`,
    status: existing?.status ?? "approved",
    changed_at: now,
    changed_by_id: existing?.member_id ?? "attendee",
    changed_by_name: existing?.member_name ?? deliveryRequest.recipient_name,
    changed_by_email: existing?.member_email,
    notes: `Merchandise delivery requested to ${deliveryRequest.city} (${deliveryRequest.recipient_name}).`,
  };

  const sanitized = sanitizeFirestoreData({
    delivery_request: {
      ...deliveryRequest,
      updated_at: now,
    },
    status_logs: [...existingLogs, logEntry],
    ...(updatedItems && updatedItems.length > 0 ? { selected_merchandise: updatedItems } : {}),
    updated_at: now,
  });
  await updateDoc(docRef, sanitized);
}

/**
 * Updates the status and fulfillment details of a merchandise delivery request.
 */
export async function updateMerchandiseDeliveryStatus(
  registrationId: string,
  status: MerchandiseDeliveryStatus,
  details?: Partial<MerchandiseDeliveryRequest>,
  reviewer?: { id?: string; name?: string; email?: string },
): Promise<void> {
  if (typeof window === "undefined") return;
  const docRef = doc(db, "event_registrations", registrationId);
  const snap = await getDoc(docRef);
  if (!snap.exists()) {
    throw new Error(`Registration ${registrationId} not found`);
  }
  const existing = snap.data() as FirestoreRegistration;
  const existingRequest = existing.delivery_request;
  if (!existingRequest) {
    throw new Error(`Registration ${registrationId} does not have an active delivery request`);
  }

  const now = new Date().toISOString();
  const isRevertingDelivered = existingRequest.status === "delivered" && status === "approved";
  const mergedRequest: MerchandiseDeliveryRequest = {
    ...existingRequest,
    ...(details ?? {}),
    status,
    updated_at: now,
  };
  if (isRevertingDelivered) {
    delete mergedRequest.delivered_at;
  }

  const existingLogs = Array.isArray(existing.status_logs) ? existing.status_logs : [];
  const logEntry: RegistrationStatusLog = {
    id: `log_${Date.now()}_delivery_${status}`,
    status: existing.status,
    changed_at: now,
    changed_by_id: reviewer?.id ?? details?.reviewed_by_id ?? "organizer",
    changed_by_name: reviewer?.name ?? details?.reviewed_by_name ?? "Organizer",
    changed_by_email: reviewer?.email,
    notes: (() => {
      if (isRevertingDelivered) {
        return "Delivery status reverted from Delivered back to In Transit.";
      }
      if (status === "approved") {
        return `Delivery approved & dispatched. Courier: ${details?.courier_type ?? mergedRequest.courier_type ?? "Courier"} (Resi: ${details?.tracking_number ?? mergedRequest.tracking_number ?? "N/A"}).`;
      }
      if (status === "delivered") {
        return "Package confirmed delivered to attendee.";
      }
      if (status === "rejected") {
        return `Delivery request rejected: ${details?.rejection_reason ?? mergedRequest.rejection_reason ?? "No reason specified"}`;
      }
      if (status === "pending_review") {
        return "Delivery distribution fee confirmed. Awaiting organizer review.";
      }
      return `Delivery status updated to ${status}.`;
    })(),
  };

  const sanitized = sanitizeFirestoreData({
    delivery_request: mergedRequest,
    status_logs: [...existingLogs, logEntry],
    updated_at: now,
  });
  await updateDoc(docRef, sanitized);
}

/**
 * Fetches all registrations for an event that contain a merchandise delivery request.
 */
export async function getEventMerchandiseDeliveryRequests(eventId: string): Promise<FirestoreRegistration[]> {
  const registrations = await getEventRegistrations(eventId);
  return registrations
    .filter((r) => Boolean(r.delivery_request))
    .sort((a, b) => {
      const timeA = a.delivery_request?.requested_at ? new Date(a.delivery_request.requested_at).getTime() : 0;
      const timeB = b.delivery_request?.requested_at ? new Date(b.delivery_request.requested_at).getTime() : 0;
      return timeB - timeA;
    });
}

/**
 * Updates the merchandise delivery configuration on the event document.
 */
export async function updateEventMerchandiseDeliveryConfig(
  eventId: string,
  config:
    | {
        environment?: "production" | "sandbox";
        fee?: number;
        leadTimeWeeks?: number;
        shippingTimeWeeks?: number;
        notes?: string | null;
      }
    | ("production" | "sandbox"),
  baseEvent?: Partial<FirestoreEvent>,
): Promise<void> {
  if (typeof window === "undefined") return;
  const eventRef = doc(db, "events", String(eventId));
  const envValue = typeof config === "string" ? config : config.environment;
  const feeValue = typeof config === "object" ? config.fee : undefined;
  const leadTimeWeeks = typeof config === "object" ? config.leadTimeWeeks : undefined;
  const shippingTimeWeeks = typeof config === "object" ? config.shippingTimeWeeks : undefined;
  const notesValue = typeof config === "object" ? config.notes : undefined;

  const updatePayload: Record<string, unknown> = {
    ...(envValue ? { merchandise_delivery_payment_environment: envValue } : {}),
    ...(typeof feeValue === "number" ? { merchandise_delivery_fee: feeValue } : {}),
    ...(typeof leadTimeWeeks === "number" ? { merchandise_delivery_lead_time_weeks: leadTimeWeeks } : {}),
    ...(typeof shippingTimeWeeks === "number" ? { merchandise_delivery_shipping_time_weeks: shippingTimeWeeks } : {}),
    ...(notesValue !== undefined ? { merchandise_delivery_notes: notesValue ? notesValue.trim() : null } : {}),
    updated_at: new Date().toISOString(),
  };

  const exists = await ensureEventDocInitialized(eventId, baseEvent, updatePayload);
  if (!exists) return;

  const sanitized = sanitizeFirestoreData(updatePayload);
  await setDoc(eventRef, sanitized, { merge: true });
}

// ── Refund Requests ────────────────────────────────────────────────────────

/**
 * Saves or updates an attendee refund request for a registration.
 */
export async function saveRefundRequest(registrationId: string, refundRequest: RefundRequest): Promise<void> {
  if (typeof window === "undefined") return;
  const docRef = doc(db, "event_registrations", registrationId);
  const snap = await getDoc(docRef);
  const existing = snap.exists() ? (snap.data() as FirestoreRegistration) : null;
  const existingRequest = existing?.refund_request;
  const now = new Date().toISOString();

  const finalRequest: RefundRequest = {
    ...refundRequest,
    // Preserve immutable id and original requested_at to adhere to Firestore rules on update
    id: existingRequest?.id || refundRequest.id,
    requested_at: existingRequest?.requested_at || refundRequest.requested_at || now,
    updated_at: now,
  };

  // Strip organizer-only fields to avoid rule violations on attendee update
  delete finalRequest.rejection_reason;
  delete finalRequest.rejected_at;
  delete finalRequest.rejected_by_id;
  delete finalRequest.rejected_by_name;
  delete finalRequest.rejected_by_email;
  delete finalRequest.completion_proof_url;
  delete finalRequest.completion_notes;
  delete finalRequest.completed_at;
  delete finalRequest.completed_by_id;
  delete finalRequest.completed_by_name;
  delete finalRequest.completed_by_email;

  const sanitized = sanitizeFirestoreData({
    refund_request: finalRequest,
    updated_at: now,
  });
  await updateDoc(docRef, sanitized);
}

/**
 * Updates the status and details of a refund request (Approval with proof or Rejection with reason).
 */
export async function updateRefundStatus(
  registrationId: string,
  status: RefundStatus,
  details?: Partial<RefundRequest>,
  reviewer?: { id: string; name: string; email?: string },
): Promise<void> {
  if (typeof window === "undefined") return;
  const docRef = doc(db, "event_registrations", registrationId);
  const snap = await getDoc(docRef);
  if (!snap.exists()) {
    throw new Error(`Registration ${registrationId} not found`);
  }
  const existing = snap.data() as FirestoreRegistration;
  const existingRequest = existing.refund_request;
  if (!existingRequest) {
    throw new Error(`Registration ${registrationId} does not have an active refund request`);
  }

  const now = new Date().toISOString();
  const mergedRequest: RefundRequest = {
    ...existingRequest,
    ...(details ?? {}),
    status,
    updated_at: now,
  };

  const updatePayload: Record<string, unknown> = {
    refund_request: mergedRequest,
    updated_at: now,
  };

  // If approved and completed, mark payment_status as refunded and cancel the registration RSVP
  if (status === "refund_completed") {
    updatePayload.payment_status = "refunded";
    updatePayload.status = "canceled";

    const vCode = existing.voucher_code?.trim().toUpperCase();
    const wasAlreadyVoid =
      existing.status === "rejected" || existing.status === "canceled" || existing.status === "cancelled";
    if (vCode && !wasAlreadyVoid) {
      await revertVoucherUsage(existing.event_id, vCode, existing);
    }
  }

  const existingLogs = Array.isArray(existing.status_logs) ? existing.status_logs : [];
  const logEntry: RegistrationStatusLog = {
    id: `log_${Date.now()}_refund_${status}`,
    status: status === "refund_completed" ? "canceled" : existing.status,
    changed_at: now,
    changed_by_id: reviewer?.id ?? details?.completed_by_id ?? details?.rejected_by_id ?? "organizer",
    changed_by_name: reviewer?.name ?? details?.completed_by_name ?? details?.rejected_by_name ?? "Organizer",
    changed_by_email: reviewer?.email ?? details?.completed_by_email ?? details?.rejected_by_email,
    notes: (() => {
      if (status === "refund_completed") {
        return `Refund completed. Proof uploaded by ${reviewer?.name ?? "organizer"}.`;
      }
      if (status === "rejected") {
        return `Refund rejected: ${details?.rejection_reason ?? "No reason specified"}`;
      }
      return "Refund request resubmitted.";
    })(),
  };
  updatePayload.status_logs = [...existingLogs, logEntry];

  await updateDoc(docRef, sanitizeFirestoreData(updatePayload));
}

/**
 * Fetches all registrations for an event that contain a refund request.
 */
export async function getEventRefundRequests(eventId: string): Promise<FirestoreRegistration[]> {
  const registrations = await getEventRegistrations(eventId);
  const { expandRefundRecords } = await import("@/lib/events/refund-utils");
  return expandRefundRecords(registrations);
}

/**
 * Updates the refund configuration on the event document (enabled, cutoff days, cutoff date, policy notes).
 */
export async function updateEventRefundConfig(
  eventId: string,
  config: {
    refund_enabled?: boolean;
    refund_include_fee?: boolean;
    refund_cutoff_days_before?: number;
    refund_cutoff_date?: string | null;
    refund_policy_notes?: string | null;
  },
  baseEvent?: Partial<FirestoreEvent>,
): Promise<void> {
  if (typeof window === "undefined") return;
  const eventRef = doc(db, "events", String(eventId));
  const updatePayload: Record<string, unknown> = {
    ...(config.refund_enabled !== undefined ? { refund_enabled: config.refund_enabled } : {}),
    ...(config.refund_include_fee !== undefined ? { refund_include_fee: config.refund_include_fee } : {}),
    ...(config.refund_cutoff_days_before !== undefined
      ? { refund_cutoff_days_before: config.refund_cutoff_days_before }
      : {}),
    ...(config.refund_cutoff_date !== undefined ? { refund_cutoff_date: config.refund_cutoff_date } : {}),
    ...(config.refund_policy_notes !== undefined ? { refund_policy_notes: config.refund_policy_notes } : {}),
    updated_at: new Date().toISOString(),
  };

  const exists = await ensureEventDocInitialized(eventId, baseEvent, updatePayload);
  if (!exists) return;

  const sanitized = sanitizeFirestoreData(updatePayload);
  await setDoc(eventRef, sanitized, { merge: true });
}

/**
 * Updates the payment gateway environment and webhook URL override on the event document.
 */
export async function updateEventPaymentConfig(
  eventId: string,
  config: {
    payment_environment: "production" | "sandbox";
    merchandise_delivery_payment_environment?: "production" | "sandbox";
    merchandise_delivery_fee?: number;
    payment_webhook_url?: string | null;
    headerEmailUrl?: string | null;
    header_email_url?: string | null;
    paymentDeadlinesInMinutes?: number | null;
    paymentDeadlineMinutes?: number | null;
    payment_deadline_minutes?: number | null;
    payment_email_template?: string | null;
    paymentEmailTemplate?: string | null;
    payment_fee_enabled?: boolean;
    payment_fee_bearer?: import("@/lib/events/payment-fee").PaymentFeeBearer;
    payment_fee_type?: import("@/lib/events/payment-fee").PaymentFeeType;
    payment_fee_fixed_amount?: number;
    payment_fee_percentage?: number;
    payment_fee_threshold?: number;
    payment_fee_tier_below_amount?: number;
    payment_fee_tier_above_percent?: number;
    payment_fee_label?: string | null;
    member_payment_check_limit?: number | null;
  },
  baseEvent?: Partial<FirestoreEvent>,
): Promise<void> {
  if (typeof window === "undefined") return;
  const eventRef = doc(db, "events", String(eventId));
  const resolvedHeaderUrl = config.headerEmailUrl ?? config.header_email_url;
  const resolvedDeadline =
    config.paymentDeadlinesInMinutes ?? config.paymentDeadlineMinutes ?? config.payment_deadline_minutes;
  const resolvedEmailTemplate = config.payment_email_template ?? config.paymentEmailTemplate;

  const updatePayload: Record<string, unknown> = {
    payment_environment: config.payment_environment,
    ...(config.merchandise_delivery_payment_environment
      ? { merchandise_delivery_payment_environment: config.merchandise_delivery_payment_environment }
      : {}),
    ...(typeof config.merchandise_delivery_fee === "number"
      ? { merchandise_delivery_fee: config.merchandise_delivery_fee }
      : {}),
    ...(config.payment_webhook_url !== undefined
      ? {
          payment_webhook_url:
            config.payment_webhook_url && config.payment_webhook_url.trim().length > 0
              ? config.payment_webhook_url.trim()
              : deleteField(),
        }
      : {}),
    ...(resolvedHeaderUrl !== undefined
      ? {
          headerEmailUrl:
            resolvedHeaderUrl && resolvedHeaderUrl.trim().length > 0 ? resolvedHeaderUrl.trim() : deleteField(),
          header_email_url:
            resolvedHeaderUrl && resolvedHeaderUrl.trim().length > 0 ? resolvedHeaderUrl.trim() : deleteField(),
        }
      : {}),
    ...(resolvedDeadline !== undefined
      ? {
          paymentDeadlinesInMinutes:
            typeof resolvedDeadline === "number" && resolvedDeadline > 0 ? resolvedDeadline : deleteField(),
          paymentDeadlineMinutes:
            typeof resolvedDeadline === "number" && resolvedDeadline > 0 ? resolvedDeadline : deleteField(),
          payment_deadline_minutes:
            typeof resolvedDeadline === "number" && resolvedDeadline > 0 ? resolvedDeadline : deleteField(),
        }
      : {}),
    ...(resolvedEmailTemplate !== undefined
      ? {
          payment_email_template:
            resolvedEmailTemplate && resolvedEmailTemplate.trim().length > 0
              ? resolvedEmailTemplate.trim()
              : deleteField(),
          paymentEmailTemplate:
            resolvedEmailTemplate && resolvedEmailTemplate.trim().length > 0
              ? resolvedEmailTemplate.trim()
              : deleteField(),
        }
      : {}),
    ...(config.payment_fee_enabled !== undefined ? { payment_fee_enabled: config.payment_fee_enabled } : {}),
    ...(config.payment_fee_bearer !== undefined ? { payment_fee_bearer: config.payment_fee_bearer } : {}),
    ...(config.payment_fee_type !== undefined ? { payment_fee_type: config.payment_fee_type } : {}),
    ...(typeof config.payment_fee_fixed_amount === "number"
      ? { payment_fee_fixed_amount: config.payment_fee_fixed_amount }
      : {}),
    ...(typeof config.payment_fee_percentage === "number"
      ? { payment_fee_percentage: config.payment_fee_percentage }
      : {}),
    ...(typeof config.payment_fee_threshold === "number"
      ? { payment_fee_threshold: config.payment_fee_threshold }
      : {}),
    ...(typeof config.payment_fee_tier_below_amount === "number"
      ? { payment_fee_tier_below_amount: config.payment_fee_tier_below_amount }
      : {}),
    ...(typeof config.payment_fee_tier_above_percent === "number"
      ? { payment_fee_tier_above_percent: config.payment_fee_tier_above_percent }
      : {}),
    ...(config.payment_fee_label !== undefined
      ? {
          payment_fee_label:
            config.payment_fee_label && config.payment_fee_label.trim().length > 0
              ? config.payment_fee_label.trim()
              : deleteField(),
        }
      : {}),
    ...(typeof config.member_payment_check_limit === "number"
      ? { member_payment_check_limit: config.member_payment_check_limit }
      : config.member_payment_check_limit === null
        ? { member_payment_check_limit: deleteField() }
        : {}),
    updated_at: new Date().toISOString(),
  };

  const exists = await ensureEventDocInitialized(eventId, baseEvent, updatePayload);
  if (!exists) return;

  const sanitized = sanitizeFirestoreData(updatePayload);
  await setDoc(eventRef, sanitized, { merge: true });
}

/**
 * Subscribes to real-time updates for an event document in Firestore.
 */
export function subscribeFirestoreEventDoc(
  eventId: string,
  onUpdate: (event: FirestoreEvent) => void,
  onError?: (error: Error) => void,
): () => void {
  if (typeof window === "undefined" || !eventId) {
    return () => {
      // noop in server or non-window environment
    };
  }
  const eventRef = doc(db, "events", String(eventId));
  return onSnapshot(
    eventRef,
    (snap) => {
      if (snap.exists()) {
        onUpdate(normalizeEventDoc(snap.data() as Record<string, unknown>, snap.id));
      }
    },
    (err) => {
      console.warn(`[Firestore] subscribeFirestoreEventDoc error for ${eventId}:`, err);
      onError?.(err);
    },
  );
}

/**
 * Subscribes to real-time updates for an event's live agenda config in Firestore.
 */
export function subscribeEventLiveAgenda(
  eventId: string,
  onUpdate: (config: EventLiveAgendaConfig | null) => void,
  onError?: (error: Error) => void,
): () => void {
  if (typeof window === "undefined" || !eventId) {
    return () => {
      // noop in server or non-window environment
    };
  }
  const docRef = doc(db, "event_live_agenda", String(eventId));
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.exists()) {
        onUpdate(normalizeEventLiveAgendaConfig(snap.data(), String(eventId)));
      } else {
        onUpdate(null);
      }
    },
    (err) => {
      console.warn(`[Firestore] subscribeEventLiveAgenda error for ${eventId}:`, err);
      onError?.(err);
    },
  );
}

// ── Maintenance Settings ───────────────────────────────────────────────────

import { DEFAULT_MAINTENANCE_CONFIG, type MaintenanceConfig } from "@/config/maintenance-config";

export async function getMaintenanceConfigDoc(): Promise<MaintenanceConfig> {
  if (typeof window === "undefined") return DEFAULT_MAINTENANCE_CONFIG;
  try {
    const docRef = doc(db, "system_settings", "maintenance");
    const snap = await getDoc(docRef);
    if (!snap.exists()) return DEFAULT_MAINTENANCE_CONFIG;
    return { ...DEFAULT_MAINTENANCE_CONFIG, ...(snap.data() as Partial<MaintenanceConfig>) };
  } catch (error) {
    console.error("[Firestore] getMaintenanceConfigDoc error:", error);
    return DEFAULT_MAINTENANCE_CONFIG;
  }
}

export async function saveMaintenanceConfigDoc(config: Partial<MaintenanceConfig>): Promise<void> {
  if (typeof window === "undefined") return;
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady();
  }
  const docRef = doc(db, "system_settings", "maintenance");
  const sanitized = sanitizeFirestoreData({
    ...config,
    updatedAt: new Date().toISOString(),
  });
  await setDoc(docRef, sanitized, { merge: true });
}

export function subscribeMaintenanceConfigDoc(
  onUpdate: (config: MaintenanceConfig) => void,
  onError?: (error: Error) => void,
): () => void {
  if (typeof window === "undefined") {
    return () => {
      // No-op for server-side execution
    };
  }
  const docRef = doc(db, "system_settings", "maintenance");
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.exists()) {
        onUpdate({ ...DEFAULT_MAINTENANCE_CONFIG, ...(snap.data() as Partial<MaintenanceConfig>) });
      } else {
        onUpdate(DEFAULT_MAINTENANCE_CONFIG);
      }
    },
    (err) => {
      console.warn("[Firestore] subscribeMaintenanceConfigDoc error:", err);
      onError?.(err);
    },
  );
}

// ---------------------------------------------------------------------------
// PRINTER & PRINT QUEUE ACTIONS
// ---------------------------------------------------------------------------

export async function getPrinterConfigDoc(): Promise<import("@/lib/printers/types").PrinterConfig> {
  const { DEFAULT_PRINTER_CONFIG } = await import("@/lib/printers/templates");
  if (typeof window === "undefined") return DEFAULT_PRINTER_CONFIG;
  try {
    const docRef = doc(db, "system_settings", "printer");
    const snap = await getDoc(docRef);
    if (!snap.exists()) return DEFAULT_PRINTER_CONFIG;
    return { ...DEFAULT_PRINTER_CONFIG, ...(snap.data() as Partial<import("@/lib/printers/types").PrinterConfig>) };
  } catch (error) {
    console.error("[Firestore] getPrinterConfigDoc error:", error);
    return DEFAULT_PRINTER_CONFIG;
  }
}

export async function savePrinterConfigDoc(
  config: Partial<import("@/lib/printers/types").PrinterConfig>,
): Promise<void> {
  if (typeof window === "undefined") return;
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady();
  }
  const docRef = doc(db, "system_settings", "printer");
  const sanitized = sanitizeFirestoreData({
    ...config,
    updated_at: new Date().toISOString(),
  });
  await setDoc(docRef, sanitized, { merge: true });
}

export function subscribePrinterConfigDoc(
  onUpdate: (config: import("@/lib/printers/types").PrinterConfig) => void,
  onError?: (error: Error) => void,
): () => void {
  if (typeof window === "undefined") {
    return () => {
      // No-op on server
    };
  }
  const docRef = doc(db, "system_settings", "printer");
  return onSnapshot(
    docRef,
    async (snap) => {
      const { DEFAULT_PRINTER_CONFIG } = await import("@/lib/printers/templates");
      if (snap.exists()) {
        onUpdate({
          ...DEFAULT_PRINTER_CONFIG,
          ...(snap.data() as Partial<import("@/lib/printers/types").PrinterConfig>),
        });
      } else {
        onUpdate(DEFAULT_PRINTER_CONFIG);
      }
    },
    (err) => {
      const isPermission =
        err &&
        typeof err === "object" &&
        ("code" in err
          ? (err as { code?: string }).code === "permission-denied"
          : "message" in err && (err as { message?: string }).message?.includes("permission"));
      if (!isPermission) {
        console.warn("[Firestore] subscribePrinterConfigDoc error:", err);
      }
      onError?.(err);
    },
  );
}

export async function saveSystemHealthConfigDoc(
  config: Partial<import("@/lib/system-health/types").SystemHealthConfig>,
): Promise<void> {
  if (typeof window === "undefined") return;
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady();
  }
  const docRef = doc(db, "system_settings", "system_health");
  const sanitized = sanitizeFirestoreData({
    ...config,
    id: "system_health",
    updated_at: new Date().toISOString(),
  });
  await setDoc(docRef, sanitized, { merge: true });
}

// ---- Shared Email Blast Templates (system_settings/email_blast_templates) -------------------------

export async function getSharedEmailBlastTemplatesDoc(): Promise<
  import("@/app/(main)/dashboard/email-manager/_components/default-html-template").EmailBlastTemplate[]
> {
  if (typeof window === "undefined") return [];
  try {
    const docRef = doc(db, "system_settings", "email_blast_templates");
    const snap = await getDoc(docRef);
    if (!snap.exists()) return [];
    const data = snap.data();
    return Array.isArray(data?.templates) ? data.templates : [];
  } catch (error) {
    console.warn("[Firestore] getSharedEmailBlastTemplatesDoc error:", error);
    return [];
  }
}

export async function saveSharedEmailBlastTemplatesDoc(
  templates: import("@/app/(main)/dashboard/email-manager/_components/default-html-template").EmailBlastTemplate[],
  updater?: { name?: string; email?: string },
): Promise<void> {
  if (typeof window === "undefined") return;
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady();
  }
  const docRef = doc(db, "system_settings", "email_blast_templates");
  const sanitized = sanitizeFirestoreData({
    id: "email_blast_templates",
    templates: templates.slice(0, 100),
    updated_at: new Date().toISOString(),
    ...(updater?.name ? { updated_by_name: updater.name } : {}),
    ...(updater?.email ? { updated_by_email: updater.email } : {}),
  });
  await setDoc(docRef, sanitized, { merge: true });
}

export function subscribeSharedEmailBlastTemplatesDoc(
  onUpdate: (
    templates: import("@/app/(main)/dashboard/email-manager/_components/default-html-template").EmailBlastTemplate[],
  ) => void,
  onError?: (error: Error) => void,
): () => void {
  if (typeof window === "undefined") {
    return () => {
      // No-op on server
    };
  }
  const docRef = doc(db, "system_settings", "email_blast_templates");
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        onUpdate(Array.isArray(data?.templates) ? data.templates : []);
      } else {
        onUpdate([]);
      }
    },
    (err) => {
      const isPermission =
        err &&
        typeof err === "object" &&
        ("code" in err
          ? (err as { code?: string }).code === "permission-denied"
          : "message" in err && (err as { message?: string }).message?.includes("permission"));
      if (!isPermission) {
        console.warn("[Firestore] subscribeSharedEmailBlastTemplatesDoc error:", err);
      }
      onError?.(err);
    },
  );
}

// ---- Print queue & print stations ------------------------------------------------------------------
// One document per job (`print_jobs`) and per laptop (`print_workers`). Several laptops write at the same time, so a
// job changes hands only inside a transaction: whichever printer claims it first holds it, nobody else can.

type PrintTypes = typeof import("@/lib/printers/types");
type PrintJob = import("@/lib/printers/types").PrintJob;
type PrintStation = import("@/lib/printers/types").PrintStation;

const PRINT_JOBS_COLLECTION = "print_jobs";
const PRINT_WORKERS_COLLECTION = "print_workers";

function isPermissionDeniedError(err: unknown): boolean {
  return (
    !!err &&
    typeof err === "object" &&
    ("code" in err
      ? (err as { code?: string }).code === "permission-denied"
      : "message" in err && (err as { message?: string }).message?.includes("permission") === true)
  );
}

async function waitForAuthReady(): Promise<void> {
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady();
  }
}

export interface PrintJobClaimant {
  stationId: string;
  stationName: string;
  /** Printer the job is handed to (`BROWSER_PRINTER_NAME` for the browser dialog fallback). */
  printer: string | null;
}

export type PrintJobOutcome =
  /** `printer` is the printer that really printed, when the worker reports it. */
  | { ok: true; printer?: string | null }
  /** `retryElsewhere` is true when another online printer could still take the job. */
  | { ok: false; error: string; retryElsewhere: boolean };

export interface EnqueuePrintJobOptions {
  printedBy?: PrintJobClaimant;
  /**
   * Optional deterministic job ID (e.g. `job_${eventId}_${registrationId}`).
   * When set (and `forceNewJob` is not true), if a job with this ID already exists and is `pending`, `printing`,
   * or `completed`, it will not be overwritten or duplicated.
   */
  deterministicId?: string;
  forceNewJob?: boolean;
}

export async function enqueuePrintJob(
  jobData: Omit<PrintJob, "id" | "status" | "created_at">,
  options?: EnqueuePrintJobOptions,
): Promise<string> {
  if (typeof window === "undefined") return "";
  await waitForAuthReady();
  const now = new Date().toISOString();
  const useDeterministic = Boolean(options?.deterministicId && !options?.forceNewJob && !options?.printedBy);
  const jobId =
    useDeterministic && options?.deterministicId
      ? options.deterministicId.replace(/[^a-zA-Z0-9_-]/g, "_")
      : `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  // A job that was already printed directly (test print) is logged as completed so no station picks it up.
  const printedBy = options?.printedBy;
  const currentUser = auth.currentUser;
  const newJob = sanitizeFirestoreData<PrintJob>({
    ...jobData,
    id: jobId,
    status: printedBy ? "completed" : "pending",
    created_at: now,
    triggered_by_name: jobData.triggered_by_name ?? currentUser?.displayName ?? undefined,
    triggered_by_email: jobData.triggered_by_email ?? currentUser?.email ?? undefined,
    ...(printedBy
      ? {
          printed_at: now,
          assigned_station_id: printedBy.stationId,
          assigned_station_name: printedBy.stationName,
          assigned_printer: printedBy.printer,
          assigned_at: now,
        }
      : {}),
  });

  const jobRef = doc(db, PRINT_JOBS_COLLECTION, jobId);
  if (useDeterministic) {
    await runTransaction(db, async (transaction) => {
      const existing = await transaction.get(jobRef);
      if (existing.exists()) {
        const existingData = existing.data() as PrintJob;
        // Already queued, printing, or printed: do not create a duplicate label.
        if (
          existingData.status === "pending" ||
          existingData.status === "printing" ||
          existingData.status === "completed"
        ) {
          return;
        }
      }
      transaction.set(jobRef, newJob);
    });
    return jobId;
  }

  await setDoc(jobRef, newJob);
  return jobId;
}

/**
 * Hands a pending job to one printer. Returns the job when this printer won it, or null when another printer
 * already took it (or the job is gone / this printer already failed it).
 */
export async function claimPrintJob(jobId: string, claimant: PrintJobClaimant): Promise<PrintJob | null> {
  if (typeof window === "undefined") return null;
  await waitForAuthReady();
  const { printerKey }: PrintTypes = await import("@/lib/printers/types");
  const ref = doc(db, PRINT_JOBS_COLLECTION, jobId);

  return runTransaction(db, async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) return null;
    const job = snap.data() as PrintJob;
    if (job.status !== "pending") return null;
    if (job.target_station_id && job.target_station_id !== claimant.stationId) return null;
    if (job.target_printer && job.target_printer !== claimant.printer) return null;
    if (job.excluded_printers?.includes(printerKey(claimant.stationId, claimant.printer))) return null;

    const now = new Date().toISOString();
    const patch = {
      status: "printing" as const,
      assigned_station_id: claimant.stationId,
      assigned_station_name: claimant.stationName,
      assigned_printer: claimant.printer,
      assigned_at: now,
      attempts: [
        ...(job.attempts ?? []),
        {
          station_id: claimant.stationId,
          station_name: claimant.stationName,
          printer: claimant.printer,
          started_at: now,
        },
      ],
    };
    transaction.update(ref, sanitizeFirestoreData({ ...patch, error_message: deleteField() }));
    return { ...job, ...patch };
  });
}

/** Records how a claimed job ended: completed, back to pending for another printer, or failed. */
export async function finishPrintJob(jobId: string, stationId: string, outcome: PrintJobOutcome): Promise<void> {
  if (typeof window === "undefined") return;
  await waitForAuthReady();
  const { MAX_PRINT_ATTEMPTS, printerKey }: PrintTypes = await import("@/lib/printers/types");
  const ref = doc(db, PRINT_JOBS_COLLECTION, jobId);

  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) return;
    const job = snap.data() as PrintJob;
    // Someone else (e.g. the lost-station sweep) already settled this job: leave it alone.
    if (job.status !== "printing" || job.assigned_station_id !== stationId) return;

    const now = new Date().toISOString();
    const attempts = [...(job.attempts ?? [])];
    const last = attempts[attempts.length - 1];
    if (last && last.station_id === stationId && !last.ended_at) {
      attempts[attempts.length - 1] = {
        ...last,
        ended_at: now,
        ...(outcome.ok ? {} : { error: outcome.error }),
        ...(outcome.ok && outcome.printer !== undefined ? { printer: outcome.printer } : {}),
      };
    }

    if (outcome.ok) {
      transaction.update(
        ref,
        sanitizeFirestoreData({
          status: "completed" as const,
          printed_at: now,
          assigned_printer: outcome.printer !== undefined ? outcome.printer : (job.assigned_printer ?? null),
          attempts,
          error_message: deleteField(),
        }),
      );
      return;
    }

    const triesUsed = attempts.length - (job.retry_from_attempt ?? 0);
    if (outcome.retryElsewhere && triesUsed < MAX_PRINT_ATTEMPTS) {
      transaction.update(
        ref,
        sanitizeFirestoreData({
          status: "pending" as const,
          excluded_printers: [
            ...new Set([...(job.excluded_printers ?? []), printerKey(stationId, job.assigned_printer ?? null)]),
          ],
          assigned_station_id: deleteField(),
          assigned_station_name: deleteField(),
          assigned_printer: deleteField(),
          assigned_at: deleteField(),
          attempts,
          error_message: outcome.error,
        }),
      );
      return;
    }

    transaction.update(
      ref,
      sanitizeFirestoreData({ status: "failed" as const, failed_at: now, attempts, error_message: outcome.error }),
    );
  });
}

/** Puts a failed job back in the queue with a fresh retry budget (any printer, including ones that failed it). */
export async function retryPrintJob(jobId: string): Promise<void> {
  if (typeof window === "undefined") return;
  await waitForAuthReady();
  const ref = doc(db, PRINT_JOBS_COLLECTION, jobId);

  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) return;
    const job = snap.data() as PrintJob;
    if (job.status !== "failed") return;
    transaction.update(
      ref,
      sanitizeFirestoreData({
        status: "pending" as const,
        excluded_printers: [],
        retry_from_attempt: (job.attempts ?? []).length,
        failed_at: deleteField(),
        error_message: deleteField(),
        assigned_station_id: deleteField(),
        assigned_station_name: deleteField(),
        assigned_printer: deleteField(),
        assigned_at: deleteField(),
      }),
    );
  });
}

/**
 * Cancels (deletes) a print job only if it is still `pending` in the queue.
 * Returns `true` if cancelled, or `false` if a station already claimed/finished it.
 */
export async function cancelQueuedPrintJob(jobId: string): Promise<boolean> {
  if (typeof window === "undefined") return false;
  await waitForAuthReady();
  const ref = doc(db, PRINT_JOBS_COLLECTION, jobId);

  return runTransaction(db, async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) return false;
    const job = snap.data() as PrintJob;
    if (job.status !== "pending") return false;
    transaction.delete(ref);
    return true;
  });
}

/**
 * Deletes all currently queued (`status === "pending"`) print jobs in batches of 400.
 * Already completed, failed, or currently printing jobs are left untouched.
 */
export async function clearPendingPrintQueue(): Promise<number> {
  if (typeof window === "undefined") return 0;
  await waitForAuthReady();
  const snap = await getDocs(query(collection(db, PRINT_JOBS_COLLECTION), where("status", "==", "pending")));
  if (snap.empty) return 0;

  let cleared = 0;
  const docs = snap.docs;
  for (let i = 0; i < docs.length; i += 400) {
    const chunk = docs.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const d of chunk) {
      batch.delete(d.ref);
    }
    await batch.commit();
    cleared += chunk.length;
  }
  return cleared;
}

/**
 * Fails a job whose laptop stopped answering while it was printing. It is not handed to another printer: the label
 * may already have come out, so a person checks and retries.
 */
export async function failLostPrintJob(jobId: string, stationId: string, reason: string): Promise<void> {
  if (typeof window === "undefined") return;
  await waitForAuthReady();
  const ref = doc(db, PRINT_JOBS_COLLECTION, jobId);

  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) return;
    const job = snap.data() as PrintJob;
    if (job.status !== "printing" || job.assigned_station_id !== stationId) return;

    const now = new Date().toISOString();
    const attempts = [...(job.attempts ?? [])];
    const last = attempts[attempts.length - 1];
    if (last && last.station_id === stationId && !last.ended_at) {
      attempts[attempts.length - 1] = { ...last, ended_at: now, error: reason };
    }
    transaction.update(
      ref,
      sanitizeFirestoreData({ status: "failed" as const, failed_at: now, attempts, error_message: reason }),
    );
  });
}

export function subscribePendingPrintQueue(
  onJobsUpdate: (jobs: PrintJob[]) => void,
  onError?: (error: Error) => void,
): () => void {
  if (typeof window === "undefined") {
    return () => {
      // No-op on server
    };
  }
  return onSnapshot(
    query(collection(db, PRINT_JOBS_COLLECTION), where("status", "==", "pending")),
    (snap) => {
      const pendingJobs = snap.docs
        .map((d) => d.data() as PrintJob)
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
      onJobsUpdate(pendingJobs);
    },
    (err) => {
      console.warn("[Firestore] subscribePendingPrintQueue error:", err);
      if (isPermissionDeniedError(err)) {
        onJobsUpdate([]);
      }
      onError?.(err);
    },
  );
}

export function subscribeRecentPrintQueue(
  limitCount = 25,
  onJobsUpdate: (jobs: PrintJob[]) => void,
  onError?: (error: Error) => void,
): () => void {
  if (typeof window === "undefined") {
    return () => {
      // No-op on server
    };
  }
  return onSnapshot(
    query(collection(db, PRINT_JOBS_COLLECTION), orderBy("created_at", "desc"), limit(limitCount)),
    (snap) => {
      onJobsUpdate(snap.docs.map((d) => d.data() as PrintJob));
    },
    (err) => {
      console.warn("[Firestore] subscribeRecentPrintQueue error:", err);
      if (isPermissionDeniedError(err)) {
        onJobsUpdate([]);
      }
      onError?.(err);
    },
  );
}

/** One-shot fresh fetch of the latest print jobs (used by the manual Refresh button). */
export async function fetchRecentPrintQueue(limitCount = 200): Promise<PrintJob[]> {
  if (typeof window === "undefined") return [];
  await waitForAuthReady();
  const snap = await getDocs(
    query(collection(db, PRINT_JOBS_COLLECTION), orderBy("created_at", "desc"), limit(limitCount)),
  );
  return snap.docs.map((d) => d.data() as PrintJob);
}

/** Heartbeat of one laptop: who it is, whether its worker runs, which printers it has and what they are doing. */
export async function upsertPrintStation(station: Omit<PrintStation, "last_seen_at">): Promise<void> {
  if (typeof window === "undefined") return;
  await waitForAuthReady();
  await setDoc(
    doc(db, PRINT_WORKERS_COLLECTION, station.id),
    sanitizeFirestoreData({ ...station, last_seen_at: new Date().toISOString() }),
  );
}

export async function removePrintStation(stationId: string): Promise<void> {
  if (typeof window === "undefined") return;
  await waitForAuthReady();
  await deleteDoc(doc(db, PRINT_WORKERS_COLLECTION, stationId));
}

export function subscribePrintStations(
  onUpdate: (stations: PrintStation[]) => void,
  onError?: (error: Error) => void,
): () => void {
  if (typeof window === "undefined") {
    return () => {
      // No-op on server
    };
  }
  return onSnapshot(
    collection(db, PRINT_WORKERS_COLLECTION),
    (snap) => {
      onUpdate(
        snap.docs
          .map((d) => d.data() as PrintStation)
          .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
      );
    },
    (err) => {
      console.warn("[Firestore] subscribePrintStations error:", err);
      if (isPermissionDeniedError(err)) {
        onUpdate([]);
      }
      onError?.(err);
    },
  );
}
