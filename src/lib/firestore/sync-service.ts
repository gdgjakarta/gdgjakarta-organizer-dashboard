"use client";

import { collection, doc, getDocs, writeBatch } from "firebase/firestore";

import { resolveEventAudience } from "@/lib/bevy/audience";
import { type BevyChapterTeamMember, getChapterRoleById, isGooglerRole } from "@/lib/bevy/types";
import { splitFullName } from "@/lib/utils";
import {
  fetchAllBevyChapterMembersAction,
  fetchBevyChapterEventsAction,
  fetchBevyChapterTeamsAction,
} from "@/server/bevy-actions";

import { db, sanitizeFirestoreData, updateSyncMetadata } from "./client";
import type { FirestoreEvent } from "./types";

function cleanPayload<T extends Record<string, unknown>>(obj: T): Partial<T> {
  return sanitizeFirestoreData(obj);
}

export function isMaskedEmailMatch(maskedEmail: string, candidateEmail: string): boolean {
  if (!maskedEmail || !candidateEmail) return false;
  const c = maskedEmail.toLowerCase().trim();
  const t = candidateEmail.toLowerCase().trim();
  if (c === t) return true;
  if (!c.includes("*")) return false;
  const cParts = c.split("@");
  const tParts = t.split("@");
  if (cParts.length !== 2 || tParts.length !== 2) return false;
  const [cLocal, cDomain] = cParts;
  const [tLocal, tDomain] = tParts;
  if (!cLocal || !cDomain || !tLocal || !tDomain || cDomain !== tDomain) return false;
  if (cLocal.length !== tLocal.length) return false;
  const firstStar = cLocal.indexOf("*");
  const lastStar = cLocal.lastIndexOf("*");
  const prefix = cLocal.slice(0, firstStar);
  const suffix = cLocal.slice(lastStar + 1);
  if (tLocal.length < prefix.length + suffix.length + 1) return false;
  if (!tLocal.startsWith(prefix) || (suffix.length > 0 && !tLocal.endsWith(suffix))) return false;
  for (let i = 0; i < cLocal.length; i++) {
    if (cLocal[i] !== "*" && cLocal[i] !== tLocal[i]) return false;
  }
  return true;
}

function findUniqueMaskedEmailMatch<T>(cleanEmail: string, existingByEmail: Map<string, T>): T | null {
  if (!cleanEmail.includes("*")) return null;
  const matches: T[] = [];
  for (const [candidateEmail, rec] of existingByEmail.entries()) {
    if (isMaskedEmailMatch(cleanEmail, candidateEmail)) {
      matches.push(rec);
    }
  }
  return matches.length === 1 ? matches[0] : null;
}

function isCleanEmail(email?: string | null): boolean {
  if (!email) return false;
  const trimmed = email.trim().toLowerCase();
  return Boolean(trimmed && !trimmed.includes("*") && !trimmed.startsWith("user_") && trimmed.includes("@"));
}

function resolveCanonicalTeamRole(tm: BevyChapterTeamMember): {
  role: string;
  chapterRole: string;
  roleTitle: string;
} {
  const roleObj = tm.role;
  const roleId =
    typeof roleObj === "object" && roleObj !== null && typeof roleObj.id === "number"
      ? roleObj.id
      : typeof roleObj === "number"
        ? roleObj
        : null;
  const roleName =
    typeof roleObj === "object" && roleObj !== null && typeof roleObj.name === "string"
      ? roleObj.name
      : typeof roleObj === "string"
        ? roleObj
        : "";
  const lower = `${roleName} ${tm.title || ""}`.toLowerCase();

  let role = "organizer";
  let chapterRole = "Organizer";

  if (isGooglerRole(getChapterRoleById(roleId)) || isGooglerRole(lower)) {
    role = "organizer";
    chapterRole = "Googler";
  } else if (roleId === 3 || lower.includes("check-in") || lower.includes("checkin")) {
    role = "check_in_staff";
    chapterRole = "Check-in Staff";
  } else if (
    roleId === 2 ||
    (roleId !== 1 && (lower.includes("team member") || lower.includes("core team") || lower.includes("staff")))
  ) {
    role = "core_team";
    chapterRole = "Core Team";
  }

  const roleTitle = tm.title?.trim() || roleName.trim() || chapterRole;
  return { role, chapterRole, roleTitle };
}

/**
 * Syncs events from Bevy into Firestore.
 * Preserves custom registration fields and dashboard configurations using merge writes.
 */
export async function syncBevyEventsToFirestore(): Promise<{
  success: boolean;
  totalSynced: number;
  error?: string;
}> {
  try {
    const eventsResponse = await fetchBevyChapterEventsAction(100, 1, true, "Published");
    const bevyEvents = (eventsResponse?.results ?? []).filter((e) =>
      e.status ? e.status.toLowerCase() === "published" : true,
    );

    if (bevyEvents.length === 0) {
      return { success: true, totalSynced: 0 };
    }

    const batch = writeBatch(db);
    const now = new Date().toISOString();

    // Query existing event IDs to distinguish newly detected events
    const existingEventsSnap = await getDocs(collection(db, "events"));
    const existingIds = new Set(existingEventsSnap.docs.map((d) => d.id));

    for (const event of bevyEvents) {
      const eventId = String(event.id);
      const docRef = doc(db, "events", eventId);

      const rawStatus = event.status || (event.completed ? "Completed" : "Published");
      let status: FirestoreEvent["status"] = "Published";
      if (rawStatus === "Canceled" || rawStatus === "Cancelled") {
        status = "Canceled";
      } else if (rawStatus === "Draft") {
        status = "Draft";
      } else if (rawStatus === "Completed" || event.completed) {
        status = "Completed";
      }

      const { audienceType, isVirtual } = resolveEventAudience(event.audience_type, event.is_virtual_event);

      const rawEventPayload: Record<string, unknown> = {
        id: eventId,
        title: event.title || "Untitled Event",
        description: event.description ?? null,
        description_short: event.description_short ?? null,
        status,
        start_date: event.start_date || now,
        end_date: event.end_date || event.start_date || now,
        picture_url:
          event.picture?.url ||
          event.picture?.thumbnail_url ||
          event.cropped_picture_url ||
          event.banner?.url ||
          event.banner?.thumbnail_url ||
          event.cropped_banner_url ||
          null,
        banner_url:
          event.banner?.url ||
          event.banner?.thumbnail_url ||
          event.cropped_banner_url ||
          event.picture?.url ||
          event.cropped_picture_url ||
          null,
        event_type_title: event.event_type_title || "Standard Event",
        audience_type: audienceType,
        is_virtual: isVirtual,
        venue:
          event.venue_name || event.venue_address || event.venue_city
            ? {
                name: event.venue_name,
                address: event.venue_address,
                city: event.venue_city,
              }
            : null,
        url: event.url || event.cohost_registration_url || null,
        static_url: event.static_url || null,
        tags: event.tags || [],
        is_hidden: Boolean(event.is_hidden || (event as { hidden?: boolean }).hidden),
        is_test: Boolean(event.is_test),
        total_registrations: event.total_attendees ?? 0,
        total_approved: event.total_attendees ?? 0,
        total_checked_in: event.checkin_count ?? 0,
        synced_from_bevy_at: now,
        updated_at: now,
      };

      if (!existingIds.has(eventId)) {
        rawEventPayload.registration_status = "Closed";
        rawEventPayload.custom_questions = [];
      }

      batch.set(docRef, cleanPayload(rawEventPayload), { merge: true });
    }

    await batch.commit();

    await updateSyncMetadata({
      last_synced_events_at: now,
      total_events_synced: bevyEvents.length,
      status: "success",
    });

    return { success: true, totalSynced: bevyEvents.length };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    console.error("[Sync Service] syncBevyEventsToFirestore failed:", error);
    await updateSyncMetadata({ status: "error", error_message: errorMsg });
    return { success: false, totalSynced: 0, error: errorMsg };
  }
}

/**
 * Syncs chapter members & core team from Bevy into Firestore.
 * Preserves primary Auth UID documents, never spawns duplicate numeric ID docs for existing members,
 * and chunks writes across Firestore batches to safely support higher sync volumes.
 */
export async function syncBevyMembersToFirestore(maxMembers = 1000): Promise<{
  success: boolean;
  totalSynced: number;
  error?: string;
}> {
  try {
    const [teamMembers, membersResponse, existingMembersSnap] = await Promise.all([
      fetchBevyChapterTeamsAction(),
      fetchAllBevyChapterMembersAction(maxMembers),
      getDocs(collection(db, "members")),
    ]);

    // Build index of existing Firestore members to deduplicate and prevent resurrecting numeric Bevy doc IDs
    const existingByEmail = new Map<
      string,
      { id: string; email: string; isAuthUid: boolean; role?: string; chapter_role?: string; team?: string }
    >();
    const existingByBevyId = new Map<
      string,
      { id: string; email: string; isAuthUid: boolean; role?: string; chapter_role?: string; team?: string }
    >();

    for (const d of existingMembersSnap.docs) {
      const data = d.data();
      const docId = d.id;
      const isAuthUid = !/^\d+$/.test(docId) && docId.length > 15;
      const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
      const bevyId = data.bevy_user_id != null ? String(data.bevy_user_id).trim() : "";

      const record = {
        id: docId,
        email,
        isAuthUid,
        role: typeof data.role === "string" ? data.role : undefined,
        chapter_role: typeof data.chapter_role === "string" ? data.chapter_role : undefined,
        team: typeof data.team === "string" ? data.team : undefined,
      };

      if (isCleanEmail(email)) {
        const prev = existingByEmail.get(email);
        // Prioritize Auth UID documents
        if (!prev || (!prev.isAuthUid && isAuthUid)) {
          existingByEmail.set(email, record);
        }
      }

      if (bevyId && bevyId !== "none" && bevyId !== "null" && bevyId !== "0" && bevyId !== "undefined") {
        const prev = existingByBevyId.get(bevyId);
        if (!prev || (!prev.isAuthUid && isAuthUid)) {
          existingByBevyId.set(bevyId, record);
        }
      }
    }

    interface TeamInfo {
      role: string;
      chapterRole: string;
      roleTitle: string;
      avatarUrl?: string | null;
      company?: string | null;
    }
    const teamMap = new Map<string, TeamInfo>();
    for (const tm of teamMembers) {
      const email = tm.user?.email?.toLowerCase();
      const userId = tm.user?.id ? String(tm.user.id) : String(tm.user_id || "");
      const { role, chapterRole, roleTitle } = resolveCanonicalTeamRole(tm);

      const teamInfo: TeamInfo = {
        role,
        chapterRole,
        roleTitle,
        avatarUrl: tm.user?.avatar?.url || tm.user?.avatar?.thumbnail_url || null,
        company: tm.user?.company || null,
      };

      if (email) teamMap.set(email, teamInfo);
      if (userId) teamMap.set(`id:${userId}`, teamInfo);
    }

    const fetchedMembers = membersResponse?.results || [];
    if (fetchedMembers.length === 0 && teamMembers.length === 0) {
      return { success: true, totalSynced: 0 };
    }

    const now = new Date().toISOString();
    let count = 0;
    const processedUserIds = new Set<string>();

    // Chunking writes across 400-doc batches to remain strictly below Firestore's 500 limit
    let currentBatch = writeBatch(db);
    let batchOpsCount = 0;

    const commitBatchIfFull = async () => {
      if (batchOpsCount >= 400) {
        await currentBatch.commit();
        currentBatch = writeBatch(db);
        batchOpsCount = 0;
      }
    };

    for (const m of fetchedMembers) {
      const rawEmail = (m.user.email || "").trim();
      const cleanEmail = rawEmail.toLowerCase();
      const userId = String(m.user.id);
      processedUserIds.add(userId);

      // Determine authoritative target document ID:
      // Check if an existing member doc exists by clean email or by Bevy ID
      const existingMatch =
        (isCleanEmail(cleanEmail) ? existingByEmail.get(cleanEmail) : null) || existingByBevyId.get(userId);

      const targetDocId = existingMatch ? existingMatch.id : userId;

      const teamInfo = teamMap.get(cleanEmail) || teamMap.get(`id:${userId}`) || null;
      const existingIsTeam =
        existingMatch?.team === "Core Team" || (existingMatch?.role && existingMatch.role.toLowerCase() !== "member");
      const preserveExistingTeam = !teamInfo && teamMembers.length === 0 && existingIsTeam;

      const resolvedRole = teamInfo
        ? teamInfo.role
        : preserveExistingTeam
          ? existingMatch?.role || "Organizer"
          : "Member";
      const resolvedChapterRole = teamInfo
        ? teamInfo.chapterRole
        : preserveExistingTeam
          ? existingMatch?.chapter_role || "Organizer"
          : null;
      const resolvedTeam = teamInfo || preserveExistingTeam ? "Core Team" : "Community";
      const displayName = m.user.full_name?.trim() || cleanEmail.split("@")[0] || "Community Member";
      const { firstName, lastName } = splitFullName(m.user.full_name?.trim() || displayName);

      const memberDocRef = doc(db, "members", targetDocId);

      // Always prefer a clean unmasked existingMatch.email over incoming masked/placeholder emails
      const cleanExistingEmail =
        existingMatch?.email &&
        !existingMatch.email.includes("*") &&
        !existingMatch.email.toLowerCase().startsWith("user_")
          ? existingMatch.email
          : "";
      const finalEmail =
        cleanExistingEmail ||
        (rawEmail && !rawEmail.includes("*") ? rawEmail : "") ||
        (existingMatch?.email && !existingMatch.email.includes("*") ? existingMatch.email : "") ||
        `user_${m.user.id}@community.dev`;

      const rawMemberPayload: Record<string, unknown> = {
        id: targetDocId,
        bevy_user_id: String(m.user.id),
        bevy_member_id: m.id || null,
        name: displayName,
        first_name: firstName || null,
        last_name: lastName || null,
        ...(finalEmail.trim().includes("@") ? { email: finalEmail.trim() } : {}),
        role: resolvedRole,
        chapter_role: resolvedChapterRole,
        team: resolvedTeam,
        ...(teamInfo?.roleTitle ? { title: teamInfo.roleTitle } : {}),
        status: "Active",
        joined_date: m.created_date || now,
        raw_created_date: m.created_date || now,
        avatar_url: teamInfo?.avatarUrl || m.user.avatar?.url || null,
        profile_url: m.user.profile_url || null,
        is_email_verified: Boolean(m.user.is_email_verified),
        company: teamInfo?.company || null,
        events_registered_count: m.events_registered_count ?? 0,
        synced_from_bevy_at: now,
        updated_at: now,
      };

      currentBatch.set(memberDocRef, cleanPayload(rawMemberPayload), { merge: true });
      batchOpsCount++;
      count++;
      await commitBatchIfFull();
    }

    // Explicitly guarantee all Chapter Team Members are synced into Firestore members collection
    for (const tm of teamMembers) {
      const userId = tm.user?.id ? String(tm.user.id) : String(tm.user_id || "");
      if (!userId || processedUserIds.has(userId)) continue;
      processedUserIds.add(userId);

      const rawEmail = (tm.user?.email || "").trim();
      const cleanEmail = rawEmail.toLowerCase();

      let existingMatch =
        (isCleanEmail(cleanEmail) ? existingByEmail.get(cleanEmail) : null) || existingByBevyId.get(userId);

      if (!existingMatch && cleanEmail.includes("*")) {
        existingMatch = findUniqueMaskedEmailMatch(cleanEmail, existingByEmail) ?? undefined;
      }

      const targetDocId = existingMatch ? existingMatch.id : userId;

      const teamInfo = teamMap.get(cleanEmail) || teamMap.get(`id:${userId}`) || resolveCanonicalTeamRole(tm);
      const displayName =
        tm.user?.full_name?.trim() ||
        [tm.user?.first_name, tm.user?.last_name].filter(Boolean).join(" ").trim() ||
        cleanEmail.split("@")[0] ||
        "Community Organizer";
      const { firstName, lastName } = splitFullName(displayName);

      const memberDocRef = doc(db, "members", targetDocId);
      const cleanExistingEmail =
        existingMatch?.email &&
        !existingMatch.email.includes("*") &&
        !existingMatch.email.toLowerCase().startsWith("user_")
          ? existingMatch.email
          : "";
      const finalEmail =
        cleanExistingEmail ||
        (rawEmail && !rawEmail.includes("*") ? rawEmail : "") ||
        existingMatch?.email ||
        rawEmail ||
        "";

      const rawMemberPayload: Record<string, unknown> = {
        id: targetDocId,
        bevy_user_id: String(tm.user?.id ?? tm.user_id ?? userId),
        name: displayName,
        first_name: firstName || null,
        last_name: lastName || null,
        email: finalEmail.trim().includes("@") ? finalEmail.trim() : `user_${userId}@community.dev`,
        role: teamInfo.role,
        chapter_role: teamInfo.chapterRole,
        title: teamInfo.roleTitle,
        team: "Core Team",
        status: "Active",
        joined_date: now,
        raw_created_date: now,
        avatar_url: ("avatarUrl" in teamInfo ? teamInfo.avatarUrl : null) || tm.user?.avatar?.url || null,
        company: ("company" in teamInfo ? teamInfo.company : null) || tm.user?.company || null,
        synced_from_bevy_at: now,
        updated_at: now,
      };

      currentBatch.set(memberDocRef, cleanPayload(rawMemberPayload), { merge: true });
      batchOpsCount++;
      count++;
      await commitBatchIfFull();
    }

    if (batchOpsCount > 0) {
      await currentBatch.commit();
    }

    await updateSyncMetadata({
      last_synced_members_at: now,
      total_members_synced: count,
      status: "success",
    });

    return { success: true, totalSynced: count };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    console.error("[Sync Service] syncBevyMembersToFirestore failed:", error);
    await updateSyncMetadata({ status: "error", error_message: errorMsg });
    return { success: false, totalSynced: 0, error: errorMsg };
  }
}

/**
 * Syncs only the Chapter Team (Organizers, Core Team, Check-in Staff, Googlers) from Bevy into Firestore.
 * Updates existing `/members/{uid}` documents (matching by Bevy User ID, exact email, or masked email)
 * and ensures a `/members/{bevyUserId}` mirror exists for unbootstrapped team members so `firestore.rules`
 * (`hasCallerVerifiedBevyTeamDoc`) immediately grants team access on first login.
 */
export async function syncChapterTeamRolesToFirestore(passedTeamMembers?: BevyChapterTeamMember[]): Promise<{
  success: boolean;
  totalSynced: number;
  error?: string;
}> {
  try {
    const [teamMembers, existingMembersSnap] = await Promise.all([
      passedTeamMembers && passedTeamMembers.length > 0
        ? Promise.resolve(passedTeamMembers)
        : fetchBevyChapterTeamsAction(),
      getDocs(collection(db, "members")),
    ]);

    if (!teamMembers || teamMembers.length === 0) {
      return {
        success: false,
        totalSynced: 0,
        error: "Could not retrieve chapter team from Bevy (empty or timed out).",
      };
    }

    const existingByEmail = new Map<string, { id: string; email: string; isAuthUid: boolean }>();
    const existingByBevyId = new Map<string, { id: string; email: string; isAuthUid: boolean }>();

    for (const d of existingMembersSnap.docs) {
      const data = d.data();
      const docId = d.id;
      const isAuthUid = !/^\d+$/.test(docId) && docId.length > 15;
      const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
      const bevyId = data.bevy_user_id != null ? String(data.bevy_user_id).trim() : "";

      const record = { id: docId, email, isAuthUid };
      if (isCleanEmail(email)) {
        const prev = existingByEmail.get(email);
        if (!prev || (!prev.isAuthUid && isAuthUid)) {
          existingByEmail.set(email, record);
        }
      }
      if (bevyId && bevyId !== "none" && bevyId !== "null" && bevyId !== "0" && bevyId !== "undefined") {
        const prev = existingByBevyId.get(bevyId);
        if (!prev || (!prev.isAuthUid && isAuthUid)) {
          existingByBevyId.set(bevyId, record);
        }
      }
    }

    const now = new Date().toISOString();
    const batch = writeBatch(db);
    let count = 0;

    for (const tm of teamMembers) {
      const userId = tm.user?.id ? String(tm.user.id) : String(tm.user_id || "");
      if (!userId) continue;

      const rawEmail = (tm.user?.email || "").trim();
      const cleanEmail = rawEmail.toLowerCase();

      let existingMatch =
        (isCleanEmail(cleanEmail) ? existingByEmail.get(cleanEmail) : null) || existingByBevyId.get(userId);

      if (!existingMatch && cleanEmail.includes("*")) {
        existingMatch = findUniqueMaskedEmailMatch(cleanEmail, existingByEmail) ?? undefined;
      }

      const targetDocId = existingMatch ? existingMatch.id : userId;
      const { role, chapterRole, roleTitle } = resolveCanonicalTeamRole(tm);
      const displayName =
        tm.user?.full_name?.trim() ||
        [tm.user?.first_name, tm.user?.last_name].filter(Boolean).join(" ").trim() ||
        (existingMatch?.email ? existingMatch.email.split("@")[0] : cleanEmail.split("@")[0]) ||
        "Community Organizer";
      const { firstName, lastName } = splitFullName(displayName);
      const cleanExistingEmail =
        existingMatch?.email &&
        !existingMatch.email.includes("*") &&
        !existingMatch.email.toLowerCase().startsWith("user_")
          ? existingMatch.email
          : "";
      const finalEmail =
        cleanExistingEmail ||
        (rawEmail && !rawEmail.includes("*") ? rawEmail : "") ||
        existingMatch?.email ||
        rawEmail ||
        "";

      const rawMemberPayload: Record<string, unknown> = {
        id: targetDocId,
        bevy_user_id: userId,
        name: displayName,
        first_name: firstName || null,
        last_name: lastName || null,
        email: finalEmail.trim().includes("@") ? finalEmail.trim() : `user_${userId}@community.dev`,
        role,
        chapter_role: chapterRole,
        title: roleTitle,
        team: "Core Team",
        status: "Active",
        avatar_url: tm.user?.avatar?.url || tm.user?.avatar?.thumbnail_url || null,
        company: tm.user?.company || null,
        synced_from_bevy_at: now,
        updated_at: now,
      };

      batch.set(doc(db, "members", targetDocId), cleanPayload(rawMemberPayload), { merge: true });
      count++;
    }

    await batch.commit();
    return { success: true, totalSynced: count };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    console.error("[Sync Service] syncChapterTeamRolesToFirestore failed:", error);
    return { success: false, totalSynced: 0, error: errorMsg };
  }
}

/**
 * Full synchronization of both Events and Members.
 */
export async function syncAllBevyData(): Promise<{
  eventsSynced: number;
  membersSynced: number;
  success: boolean;
  error?: string;
}> {
  await updateSyncMetadata({ status: "syncing" });

  const eventsResult = await syncBevyEventsToFirestore();
  const membersResult = await syncBevyMembersToFirestore();

  const success = eventsResult.success && membersResult.success;
  return {
    eventsSynced: eventsResult.totalSynced,
    membersSynced: membersResult.totalSynced,
    success,
    error: eventsResult.error ?? membersResult.error,
  };
}
