"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { isCoreTeamOnly, isCoreTeamOrStaff, isExecutiveOrganizer } from "@/lib/auth-roles";
import {
  getMemberById,
  getUserById,
  importMemberToBevy,
  isBevyUserNotFoundError,
  searchBevyChapterMembers,
  validateBevyOrganizer,
} from "@/lib/bevy/client";
import { type BevyUser, ChapterRole, type OrganizerValidationResult } from "@/lib/bevy/types";
import { signRoleCookie } from "@/lib/security/session-cookie";
import { splitFullName } from "@/lib/utils";
import {
  isAuthorizedExecutiveOrganizerSession,
  isAuthorizedOrganizerSession,
  verifyFirebaseIdTokenInternal,
} from "@/server/auth-guard";
import { removeEmailSuppressionByEmail } from "@/server/email-suppression";

const AUTH_COOKIE = "auth_token";
const ROLE_COOKIE = "auth_role";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export type LoginResult = { success: false; error: string } | { success: true };

export interface UserAuthSyncParams {
  uid: string;
  email: string;
  name?: string;
  avatar?: string;
  token?: string;
  firstName?: string;
  lastName?: string;
  cachedRole?: string;
  cachedChapterRole?: string;
  cachedTeam?: string;
  cachedBevyUserId?: string;
}

/**
 * Validates the authenticated Google user against the Bevy chapter team list.
 */
export async function validateOrganizerAction(
  email: string,
  name?: string,
  firstName?: string,
  lastName?: string,
): Promise<OrganizerValidationResult> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return {
      isValidOrganizer: false,
      role: "member",
      bevyUserId: null,
      chapterRole: "Member",
      chapterRoleType: ChapterRole.MEMBER,
      roleId: null,
      roleTitle: "Member",
      error: "Unauthorized: Executive Organizer access required.",
    };
  }
  return await validateBevyOrganizer(email, name, firstName, lastName);
}

/**
 * Server action to import a new member into Bevy via the GDG Jakarta n8n API webhook.
 */
export async function importMemberAction(params: { firstName: string; lastName?: string; email: string }) {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer access required." };
  }
  return await importMemberToBevy(params);
}

/**
 * Syncs a member from Bevy using their email:
 * Attempts getUserById(email) (with retries to handle any Bevy indexing latency).
 * If found, returns the resolved Bevy User ID.
 */
export async function syncMemberBevyUserAction(
  email: string,
  maxAttempts = 4,
  delayMs = 1500,
  idToken?: string,
): Promise<{ success: boolean; bevyUserId?: string; error?: string }> {
  if (!email) {
    return { success: false, error: "Email is required." };
  }

  const normalizedEmail = email.toLowerCase().trim();
  let verifiedUidForPersist: string | null = null;
  if (idToken?.trim()) {
    const verified = await verifyFirebaseIdToken(idToken.trim());
    if (!verified.valid || !verified.emailVerified || verified.email !== normalizedEmail) {
      return { success: false, error: "Unauthorized Bevy sync request." };
    }
    verifiedUidForPersist = verified.uid ?? null;
  } else {
    const isOrg = await isAuthorizedOrganizerSession();
    if (!isOrg) {
      return { success: false, error: "Unauthorized Bevy sync request." };
    }
  }

  console.log(`[Sync Member to Bevy] Attempting to resolve Bevy user by email: ${normalizedEmail}`);

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const memberResponse = await getMemberById(normalizedEmail);
      if (memberResponse.data?.id !== undefined && memberResponse.data?.id !== null) {
        const bevyUserId = String(memberResponse.data.id);
        console.log(`[Sync Member to Bevy] Successfully resolved Bevy User ID: ${bevyUserId} on attempt ${attempt}`);
        if (verifiedUidForPersist) {
          try {
            const { getFirestoreServiceToken, patchFirestoreDoc } = await import("@/server/firestore-admin");
            const serviceToken = await getFirestoreServiceToken();
            await patchFirestoreDoc(
              "members",
              verifiedUidForPersist,
              { bevy_user_id: bevyUserId, updated_at: new Date().toISOString() },
              true,
              serviceToken,
            );
          } catch (persistErr) {
            console.warn("[Sync Member to Bevy] Failed persisting bevy_user_id via service account:", persistErr);
          }
        }
        return { success: true, bevyUserId };
      }

      // Abort retry loop immediately if rate limited (429) or server error (500+)
      if (memberResponse.status === 429) {
        console.warn(`[Sync Member to Bevy] Attempt ${attempt} hit Bevy 429 rate limit. Aborting retries.`);
        return { success: false, error: "Bevy API rate limited (429)." };
      }
      if (typeof memberResponse.status === "number" && memberResponse.status >= 500) {
        console.warn(
          `[Sync Member to Bevy] Attempt ${attempt} hit Bevy server error (${memberResponse.status}). Aborting retries.`,
        );
        return { success: false, error: `Bevy API server error (${memberResponse.status}).` };
      }
    } catch (err) {
      console.warn(`[Sync Member to Bevy] Attempt ${attempt} failed for ${normalizedEmail}:`, err);
    }

    if (attempt < maxAttempts) {
      console.log(`[Sync Member to Bevy] Waiting ${delayMs}ms before attempt ${attempt + 1}...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  console.warn(
    `[Sync Member to Bevy] Could not resolve Bevy User ID for ${normalizedEmail} after ${maxAttempts} attempts.`,
  );
  return { success: false, error: `Member not found on Bevy after ${maxAttempts} attempts.` };
}

/**
 * Checks whether an individual user is already a Bevy member inside the chapter.
 */
export async function checkBevyMemberStatusAction(
  email: string,
): Promise<{ isBevyMember: boolean; bevyUserId?: string; bevyUser?: BevyUser | null }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { isBevyMember: false };
  }
  if (!email) {
    return { isBevyMember: false };
  }

  const normalizedEmail = email.toLowerCase().trim();
  try {
    const user = await getUserById(normalizedEmail);
    if (user?.id !== undefined && user?.id !== null) {
      return { isBevyMember: true, bevyUserId: String(user.id), bevyUser: user };
    }
  } catch (err) {
    console.warn(`[Check Bevy Member] Error checking status for ${normalizedEmail}:`, err);
  }

  return { isBevyMember: false };
}

/**
 * Checks and syncs an individual member with Bevy:
 * If the user isn't in Bevy, imports them via webhook and retrieves their Bevy ID.
 */
export async function syncSingleMemberToBevyAction(params: {
  email: string;
  name?: string;
  firstName?: string;
  lastName?: string;
}): Promise<{ success: boolean; bevyUserId?: string; isAlreadyMember?: boolean; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer access required." };
  }
  const { email, name, firstName, lastName } = params;
  if (!email) {
    return { success: false, error: "Email is required." };
  }

  const normalizedEmail = email.toLowerCase().trim();
  console.log(`[Sync Single Member] Checking Bevy status for: ${normalizedEmail}`);

  // 1. Fast-Path: Check Bevy's Algolia chapter member index first (high-throughput, no 429 rate limit)
  try {
    const algoliaHits = await searchBevyChapterMembers(normalizedEmail, undefined, 5);
    const matchedHit = algoliaHits.find((hit) => {
      const hitEmail = hit.user?.email?.toLowerCase().trim();
      return hitEmail && hitEmail === normalizedEmail;
    });

    if (matchedHit?.user?.id != null) {
      const bevyUserId = String(matchedHit.user.id);
      console.log(`[Sync Single Member] User ${normalizedEmail} found via Algolia fast-path (ID: ${bevyUserId})`);
      return { success: true, bevyUserId, isAlreadyMember: true };
    }
  } catch (algoliaErr) {
    console.warn(
      `[Sync Single Member] Algolia fast-path check failed for ${normalizedEmail}, falling back to REST:`,
      algoliaErr,
    );
  }

  // 2. Fallback: Check if user exists via Bevy REST API
  try {
    const memberResponse = await getMemberById(normalizedEmail);
    if (memberResponse.data?.id !== undefined && memberResponse.data?.id !== null) {
      const bevyUserId = String(memberResponse.data.id);
      console.log(`[Sync Single Member] User ${normalizedEmail} is already a Bevy member (ID: ${bevyUserId})`);
      return { success: true, bevyUserId, isAlreadyMember: true };
    }

    if (memberResponse.status === 429) {
      return { success: false, error: "Bevy API is currently rate limited (429). Please try again shortly." };
    }
    if (typeof memberResponse.status === "number" && memberResponse.status >= 500) {
      return { success: false, error: `Bevy API server error (${memberResponse.status}).` };
    }

    if (!isBevyUserNotFoundError(memberResponse)) {
      return { success: false, error: `Bevy member lookup returned unexpected status: ${memberResponse.status}.` };
    }
  } catch (err) {
    console.warn(`[Sync Single Member] Error checking user ${normalizedEmail}:`, err);
  }

  // 2. If not registered on Bevy, import member using GDG Jakarta webhook
  console.log(`[Sync Single Member] Member ${normalizedEmail} not in Bevy. Importing via webhook...`);
  const { firstName: splitFirst, lastName: splitLast } = splitFullName(name);
  const safeFirstName = firstName?.trim() || splitFirst.trim() || normalizedEmail.split("@")[0] || "Member";
  const safeLastName = (lastName?.trim() ?? splitLast ?? "").trim() || ".";

  const importResult = await importMemberToBevy({
    firstName: safeFirstName,
    lastName: safeLastName,
    email: normalizedEmail,
  });

  if (!importResult.success) {
    return { success: false, error: importResult.error ?? "Failed to import member to Bevy." };
  }

  // 3. Resolve Bevy User ID with retries
  const syncResult = await syncMemberBevyUserAction(normalizedEmail, 4, 1500);
  if (syncResult.success && syncResult.bevyUserId) {
    return { success: true, bevyUserId: syncResult.bevyUserId, isAlreadyMember: false };
  }

  return {
    success: false,
    error: syncResult.error ?? "Member imported, but Bevy User ID could not be retrieved yet.",
  };
}

/**
 * Cryptographically verifies a Firebase Auth ID Token using Firebase Identity Toolkit REST API.
 * Runs in all JavaScript/Edge/Cloudflare environments via standard fetch.
 */
export async function verifyFirebaseIdToken(
  idToken: string,
): Promise<{ valid: boolean; email?: string; uid?: string; emailVerified?: boolean }> {
  return verifyFirebaseIdTokenInternal(idToken);
}

function buildReferralCodeFallback(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  }
  return `GDG-${hash.toString(36).toUpperCase().padStart(6, "0").slice(0, 6)}`;
}

async function upsertVerifiedMemberDocAsService(params: {
  uid: string;
  email: string;
  name?: string;
  avatar?: string;
  role: string;
  chapterRole: string;
  team: "Core Team" | "Check-in Staff" | "Community";
  bevyUserId?: string | null;
}): Promise<void> {
  try {
    const { isServiceAccountConfigured } = await import("@/lib/google-service-account");
    if (!isServiceAccountConfigured()) return;
    const { getFirestoreDoc, getFirestoreServiceToken, patchFirestoreDoc } = await import("@/server/firestore-admin");
    const serviceToken = await getFirestoreServiceToken();
    const existing = await getFirestoreDoc("members", params.uid, serviceToken);
    const now = new Date().toISOString();

    if (existing) {
      await patchFirestoreDoc(
        "members",
        params.uid,
        {
          id: params.uid,
          uid: params.uid,
          email: params.email,
          role: params.role,
          chapter_role: params.chapterRole,
          team: params.team,
          ...(params.bevyUserId ? { bevy_user_id: String(params.bevyUserId) } : {}),
          ...(existing.referral_code ? {} : { referral_code: buildReferralCodeFallback(params.uid) }),
          last_active: now,
          updated_at: now,
        },
        true,
        serviceToken,
      );

      const isNonActive =
        typeof existing.status === "string" &&
        existing.status.trim() !== "" &&
        existing.status.trim().toLowerCase() !== "active";
      const isDowngraded = params.role.toLowerCase() !== "organizer";
      const legacyBevyId = String(params.bevyUserId || existing.bevy_user_id || "").trim();
      const isSafeLegacyId =
        Boolean(legacyBevyId) &&
        legacyBevyId.length <= 128 &&
        legacyBevyId !== "." &&
        !legacyBevyId.includes("/") &&
        !legacyBevyId.includes("..");
      if ((isDowngraded || isNonActive) && isSafeLegacyId && legacyBevyId !== params.uid) {
        const legacyDoc = await getFirestoreDoc("members", legacyBevyId, serviceToken);
        if (legacyDoc) {
          await patchFirestoreDoc(
            "members",
            legacyBevyId,
            {
              role: isNonActive ? "member" : params.role,
              chapter_role: isNonActive ? "Member" : params.chapterRole,
              team: isNonActive ? "Community" : params.team,
              ...(isNonActive ? { status: existing.status } : {}),
              updated_at: now,
            },
            true,
            serviceToken,
          );
        }
      }
      return;
    }

    await patchFirestoreDoc(
      "members",
      params.uid,
      {
        id: params.uid,
        uid: params.uid,
        name: params.name?.trim() || params.email.split("@")[0] || "Community Member",
        email: params.email,
        avatar_url: params.avatar ?? "",
        role: params.role,
        chapter_role: params.chapterRole,
        team: params.team,
        ...(params.bevyUserId ? { bevy_user_id: String(params.bevyUserId) } : {}),
        status: "Active",
        joined_date: now,
        referral_code: buildReferralCodeFallback(params.uid),
        referral_points: 0,
        referrals_count: 0,
        has_used_referral: false,
        events_registered_count: 0,
        events_attended_count: 0,
        last_active: now,
        updated_at: now,
      },
      true,
      serviceToken,
    );
  } catch (err) {
    console.warn("[Auth Server] Failed upserting authoritative member role via service account:", err);
  }
}

/**
 * Handles user post-login sync:
 * 1. Cryptographically validates Firebase ID token.
 * 2. Validates strictly against Authorized Organizer list & exact Bevy Chapter Team via session spoofing.
 * 3. Persists authoritative role fields onto `members/{uid}` via service account.
 * 4. Sets the session cookies (auth_token & auth_role).
 */
export async function handleUserPostLoginAction(params: UserAuthSyncParams): Promise<OrganizerValidationResult> {
  try {
    const { uid, email, name, avatar, token, firstName, lastName } = params;
    console.log(`[Auth Step 1 - Server] Received handleUserPostLoginAction for UID: ${uid}, Email: ${email}`);

    // Security check: Validate the Firebase ID token cryptographically to prevent email spoofing
    let verifiedEmail = email ? email.toLowerCase().trim() : "";
    let verifiedUid = uid;
    let isTokenVerified = false;

    if (token) {
      const tokenVerification = await verifyFirebaseIdToken(token);
      if (tokenVerification.valid && tokenVerification.email && tokenVerification.emailVerified) {
        verifiedEmail = tokenVerification.email;
        verifiedUid = tokenVerification.uid || uid;
        isTokenVerified = true;
        console.log(`[Auth Step 1.5 - Server] Successfully verified ID token for email: ${verifiedEmail}`);
      } else {
        console.warn(`[Auth Step 1.5 - Server] Token verification failed or email unverified for email: ${email}`);
      }
    }

    if (!isTokenVerified) {
      console.warn(`[Auth Security] Rejecting session creation for unverified token (email: ${email})`);
      return {
        isValidOrganizer: false,
        role: "member",
        bevyUserId: null,
        chapterRole: "Member",
        chapterRoleType: ChapterRole.MEMBER,
        roleId: null,
        roleTitle: "Member",
        wasImported: false,
        cookieSet: false,
        error: "Invalid or unverified authentication token.",
      };
    }

    // Lift any prior email suppression when a member signs back into the dashboard
    if (verifiedEmail) {
      await removeEmailSuppressionByEmail(verifiedEmail).catch((suppErr) => {
        console.warn("[Auth Step 1.5 - Server] Could not clear email suppression on login:", suppErr);
      });
    }

    // 1. Validate role directly against Bevy API (/chapter/{chapterId}/team/) using verified email and Bevy User ID
    let validation: OrganizerValidationResult = {
      isValidOrganizer: false,
      role: "Member",
      bevyUserId: null,
      chapterRole: "Member",
    };
    try {
      validation = await validateBevyOrganizer(verifiedEmail, name, firstName, lastName, {
        uid: verifiedUid,
        token,
      });
    } catch (valErr) {
      console.error("[Auth Step 2 - Server] Validation error:", valErr);
    }

    const isExecutive = isExecutiveOrganizer({
      role: validation.role,
      chapterRole: validation.chapterRole,
      chapterRoleType: validation.chapterRoleType,
      roleId: validation.roleId,
    });
    const isCoreTeam =
      !isExecutive &&
      isCoreTeamOnly({
        role: validation.role,
        chapterRole: validation.chapterRole,
        chapterRoleType: validation.chapterRoleType,
        roleId: validation.roleId,
      });
    const isAnyStaff =
      !isExecutive &&
      isCoreTeamOrStaff({
        role: validation.role,
        chapterRole: validation.chapterRole,
        chapterRoleType: validation.chapterRoleType,
        roleId: validation.roleId,
      });
    const isCheckInStaff =
      !isExecutive && !isCoreTeam && (isAnyStaff || validation.role === "check_in_staff" || validation.roleId === 3);

    const isAuthorizedTeam = validation.isValidOrganizer || isExecutive || isCoreTeam || isCheckInStaff;
    const role = isExecutive ? "organizer" : isCheckInStaff ? "check_in_staff" : isCoreTeam ? "core_team" : "member";
    const chapterRole = isAuthorizedTeam
      ? (validation.chapterRole ?? (isExecutive ? "Organizer" : isCheckInStaff ? "Check-in Staff" : "Core Team"))
      : "Member";
    const team: "Core Team" | "Check-in Staff" | "Community" =
      isExecutive || isCoreTeam ? "Core Team" : isCheckInStaff ? "Check-in Staff" : "Community";
    console.log(
      `[Auth Step 2 - Server] Role resolved for ${verifiedEmail} -> role: "${role}", chapterRole: "${chapterRole}", team: "${team}"`,
    );

    // Persist authoritative role and Bevy ID via service account so clients cannot self-escalate
    await upsertVerifiedMemberDocAsService({
      uid: verifiedUid,
      email: verifiedEmail,
      name,
      avatar,
      role,
      chapterRole,
      team,
      bevyUserId: validation.bevyUserId ? String(validation.bevyUserId) : null,
    });

    // 2. Set Session Cookie if token verified
    let cookieRes: { ok: boolean; error?: string } = { ok: false, error: "Missing auth token." };
    if (token) {
      console.log(
        `[Auth Step 3 - Server] Setting session cookies (auth_token & auth_role="${role}") for ${verifiedEmail}`,
      );
      cookieRes = await setAuthSessionCookie(token, role, true, verifiedUid);
    }

    console.log(`[Auth Step 4 - Server] Completed post-login sync for ${verifiedEmail}`);
    // 3. Return ONLY a plain, cleanly serializable object to prevent RSC flight serialization failures
    let resolvedRoleType: ChapterRole = ChapterRole.MEMBER;
    if (isExecutive) {
      resolvedRoleType = ChapterRole.ORGANIZER;
    } else if (isCoreTeam || isCheckInStaff) {
      resolvedRoleType = ChapterRole.CORE_TEAM;
    }

    return {
      isValidOrganizer: isAuthorizedTeam,
      role: role,
      bevyUserId: validation.bevyUserId ? String(validation.bevyUserId) : null,
      chapterRole: chapterRole,
      chapterRoleType: validation.chapterRoleType ?? resolvedRoleType,
      roleId: validation.roleId ?? null,
      roleTitle: validation.roleTitle ?? chapterRole,
      wasImported: Boolean(validation.wasImported),
      cookieSet: cookieRes.ok,
      error: cookieRes.error,
    };
  } catch (fatalError) {
    console.error("[handleUserPostLoginAction] Unexpected server error during post-login sync:", fatalError);
    return {
      isValidOrganizer: false,
      role: "member",
      bevyUserId: null,
      chapterRole: "Member",
      chapterRoleType: ChapterRole.MEMBER,
      roleId: null,
      roleTitle: "Member",
      wasImported: false,
      cookieSet: false,
      error: fatalError instanceof Error ? fatalError.message : "Unexpected error during post-login sync.",
    };
  }
}

/**
 * Internal helper to set session cookies. Not exported as a public server action.
 */
async function setAuthSessionCookie(
  token: string,
  role: string,
  remember = true,
  uid?: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const cookieStore = await cookies();
    const signedRole = await signRoleCookie(role, uid);

    // Prevent redundant cookie writes if tokens and roles haven't changed.
    // Avoids triggering automatic Next.js router cache invalidation and page RSC re-render!
    const currentToken = cookieStore.get(AUTH_COOKIE)?.value;
    const currentRole = cookieStore.get(ROLE_COOKIE)?.value;
    if (currentToken === token && currentRole === signedRole) {
      return { ok: true };
    }

    const options: {
      httpOnly: boolean;
      secure: boolean;
      sameSite: "lax";
      path: string;
      maxAge?: number;
    } = {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    };
    if (remember) {
      options.maxAge = COOKIE_MAX_AGE;
    }

    console.log(`[Auth Cookie] Setting cookies: auth_token (len=${token.length}), auth_role=${role} (signed)`);
    cookieStore.set(AUTH_COOKIE, token, options);
    cookieStore.set(ROLE_COOKIE, signedRole, options);
    return { ok: true };
  } catch (err) {
    console.error("[Auth Cookie] Error setting session cookies:", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to set session cookies.",
    };
  }
}

export interface SessionRestoreResult {
  success: boolean;
  role: string;
  chapterRole: string;
  chapterRoleType?: ChapterRole;
  roleId?: number | null;
  roleTitle?: string;
  bevyUserId?: string | null;
  isValidOrganizer?: boolean;
  cookieSet?: boolean;
  error?: string;
}

/**
 * Restores HTTP-only auth cookies with server-side Firestore role lookup
 * to prevent client-side privilege escalation.
 */
export async function restoreSessionCookieAction(token: string, cachedRole?: string): Promise<SessionRestoreResult> {
  try {
    if (!token) {
      return {
        success: false,
        cookieSet: false,
        error: "Missing auth token.",
        role: "member",
        chapterRole: "Member",
        chapterRoleType: ChapterRole.MEMBER,
        roleId: null,
        roleTitle: "Member",
        bevyUserId: null,
        isValidOrganizer: false,
      };
    }

    const cookieStore = await cookies();
    const existingRoleCookie = cookieStore.get(ROLE_COOKIE)?.value;

    const { verifyRoleCookieWithMeta } = await import("@/lib/security/session-cookie");
    const verifiedExistingRoleMeta = await verifyRoleCookieWithMeta(existingRoleCookie);
    const verifiedExistingRole = verifiedExistingRoleMeta?.role ?? null;

    const tokenVerification = await verifyFirebaseIdToken(token);
    if (
      !tokenVerification.valid ||
      !tokenVerification.email ||
      !tokenVerification.emailVerified ||
      !tokenVerification.uid
    ) {
      console.warn("[Auth Restore] Invalid or unverified token supplied to restoreSessionCookieAction");
      return {
        success: false,
        cookieSet: false,
        error: "Invalid or unverified auth token.",
        role: "member",
        chapterRole: "Member",
        chapterRoleType: ChapterRole.MEMBER,
        roleId: null,
        roleTitle: "Member",
        bevyUserId: null,
        isValidOrganizer: false,
      };
    }

    const verifiedEmail = tokenVerification.email.toLowerCase().trim();
    const uid = tokenVerification.uid;

    // O(1) UID-only Firestore lookup via service account token (no email-based role inheritance)
    const { getFirestoreDocDetailed, getFirestoreServiceToken } = await import("@/server/firestore-admin");
    const { isServiceAccountConfigured } = await import("@/lib/google-service-account");
    const hasServiceAccount = isServiceAccountConfigured();
    type MemberDocShape = {
      role?: string;
      chapter_role?: string;
      team?: string;
      bevy_user_id?: string | number;
      status?: string;
    };
    const isActiveMemberStatus = (status?: string | null): boolean =>
      !status || status.trim().toLowerCase() === "active";

    let memberDoc: MemberDocShape | null = null;
    let firestoreReadFailed = false;
    try {
      const lookupToken = hasServiceAccount ? await getFirestoreServiceToken() : token;
      const uidRes = await getFirestoreDocDetailed("members", uid, lookupToken);
      if (!uidRes.ok) {
        throw Object.assign(
          new Error(`members/${uid} lookup failed (${uidRes.status ?? "network"}): ${uidRes.error}`),
          { status: uidRes.status },
        );
      }
      memberDoc = uidRes.data as MemberDocShape | null;
    } catch (fsErr) {
      const explicitStatus =
        typeof fsErr === "object" &&
        fsErr !== null &&
        "status" in fsErr &&
        typeof (fsErr as { status?: unknown }).status === "number"
          ? (fsErr as { status: number }).status
          : undefined;
      const errMsg = fsErr instanceof Error ? fsErr.message : String(fsErr);
      const statusMatch = errMsg.match(/\bfailed \((\d{3})\):/);
      const matchedStatus = explicitStatus ?? (statusMatch ? Number(statusMatch[1]) : undefined);
      if (matchedStatus === undefined || matchedStatus === 429 || matchedStatus >= 500) {
        firestoreReadFailed = true;
        console.warn("[Auth Restore] Transient Firestore member lookup failure:", fsErr);
      } else {
        console.warn("[Auth Restore] Non-transient Firestore member lookup failure (not preserving role):", fsErr);
      }
    }

    const norm = (val?: string | null) => (typeof val === "string" ? val.toLowerCase().trim() : "");
    const rawRole = norm(memberDoc?.role);
    const rawChapterRole = norm(memberDoc?.chapter_role);
    const isExplicitStaffValue = (v: string) =>
      v !== "google staff" && /(check[ _-]?in|team[ _-]?member|(?:^|[^a-z])staff(?:[^a-z]|$))/.test(v);
    const isExplicitStaff = isExplicitStaffValue(rawRole) || isExplicitStaffValue(rawChapterRole);

    const isMemberActive = isActiveMemberStatus(memberDoc?.status);
    let isExecutive =
      isMemberActive &&
      !isExplicitStaff &&
      isExecutiveOrganizer({
        role: memberDoc?.role,
        chapterRole: memberDoc?.chapter_role,
      });
    let isCoreTeam =
      isMemberActive &&
      !isExecutive &&
      !isExplicitStaff &&
      (isCoreTeamOnly({
        role: memberDoc?.role,
        chapterRole: memberDoc?.chapter_role,
      }) ||
        isCoreTeamOnly(memberDoc?.team));
    let isCheckInStaff =
      isMemberActive &&
      !isExecutive &&
      !isCoreTeam &&
      (isExplicitStaff ||
        isCoreTeamOrStaff({
          role: memberDoc?.role,
          chapterRole: memberDoc?.chapter_role,
        }));
    let isAuthorizedTeam = isExecutive || isCoreTeam || isCheckInStaff;
    let role = isExecutive ? "organizer" : isCheckInStaff ? "check_in_staff" : isCoreTeam ? "core_team" : "member";

    // Only preserve a UID-bound verified team cookie on transient Firestore read failure (network/429/5xx).
    if (
      firestoreReadFailed &&
      !isAuthorizedTeam &&
      verifiedExistingRoleMeta?.uid === uid &&
      (verifiedExistingRole === "organizer" ||
        verifiedExistingRole === "core_team" ||
        verifiedExistingRole === "check_in_staff")
    ) {
      role = verifiedExistingRole;
      isExecutive = verifiedExistingRole === "organizer";
      isCoreTeam = verifiedExistingRole === "core_team";
      isCheckInStaff = verifiedExistingRole === "check_in_staff";
      isAuthorizedTeam = true;
    }

    const chapterRole = isAuthorizedTeam
      ? memberDoc?.chapter_role && memberDoc.chapter_role.toLowerCase() !== "member"
        ? memberDoc.chapter_role
        : isExecutive
          ? "Organizer"
          : isCheckInStaff
            ? "Check-in Staff"
            : "Core Team"
      : "Member";

    let resolvedRoleType: ChapterRole = ChapterRole.MEMBER;
    if (isExecutive) {
      resolvedRoleType = ChapterRole.ORGANIZER;
    } else if (isCoreTeam || isCheckInStaff) {
      resolvedRoleType = ChapterRole.CORE_TEAM;
    }

    const cookieRes = await setAuthSessionCookie(token, role, true, uid);
    return {
      success: cookieRes.ok,
      cookieSet: cookieRes.ok,
      error: cookieRes.error,
      role,
      chapterRole,
      chapterRoleType: resolvedRoleType,
      roleId: isExecutive ? 1 : isCheckInStaff ? 3 : isCoreTeam ? 2 : null,
      roleTitle: chapterRole,
      bevyUserId: memberDoc?.bevy_user_id ? String(memberDoc.bevy_user_id) : null,
      isValidOrganizer: isAuthorizedTeam,
    };
  } catch (err) {
    console.error("[Auth Restore] Failed to restore session cookie:", err);
    return {
      success: false,
      cookieSet: false,
      error: err instanceof Error ? err.message : "Failed to restore session cookie.",
      role: "member",
      chapterRole: "Member",
      chapterRoleType: ChapterRole.MEMBER,
      roleId: null,
      roleTitle: "Member",
      bevyUserId: null,
      isValidOrganizer: false,
    };
  }
}

/**
 * Forces a fresh role validation against Bevy API and updates the session cookies.
 * Used by the "Clear Cache & Sync Role" feature in the user profile menu.
 */
export async function refreshUserRoleAction(params: {
  uid: string;
  email: string;
  token?: string;
  displayName?: string;
}): Promise<{
  success: boolean;
  role: string;
  chapterRole: string;
  bevyUserId: string | null;
  isValidOrganizer: boolean;
  roleTitle: string;
  message: string;
}> {
  try {
    const { email, token, displayName } = params;
    if (!email || !token) {
      return {
        success: false,
        role: "member",
        chapterRole: "Member",
        bevyUserId: null,
        isValidOrganizer: false,
        roleTitle: "Member",
        message: "Valid authentication token and email are required.",
      };
    }

    const normalizedEmail = email.toLowerCase().trim();
    console.log(`[Clear Cache] Forcing fresh Bevy API evaluation for: ${normalizedEmail}...`);

    const tokenVerification = await verifyFirebaseIdToken(token);
    if (!tokenVerification.valid || !tokenVerification.email || !tokenVerification.emailVerified) {
      return {
        success: false,
        role: "member",
        chapterRole: "Member",
        bevyUserId: null,
        isValidOrganizer: false,
        roleTitle: "Member",
        message: "Invalid or unverified authentication token.",
      };
    }
    const verifiedEmail = tokenVerification.email.toLowerCase().trim();
    const verifiedUid = tokenVerification.uid || params.uid;

    const { firstName, lastName } = splitFullName(displayName);
    const validation = await validateBevyOrganizer(
      verifiedEmail,
      displayName,
      firstName.trim() ? firstName : undefined,
      lastName.trim() ? lastName : undefined,
      { uid: verifiedUid, token },
    );

    const isExecutive = isExecutiveOrganizer({
      role: validation.role,
      chapterRole: validation.chapterRole,
      chapterRoleType: validation.chapterRoleType,
      roleId: validation.roleId,
    });
    const isCoreTeam =
      !isExecutive &&
      isCoreTeamOnly({
        role: validation.role,
        chapterRole: validation.chapterRole,
        chapterRoleType: validation.chapterRoleType,
        roleId: validation.roleId,
      });
    const isAnyStaff =
      !isExecutive &&
      isCoreTeamOrStaff({
        role: validation.role,
        chapterRole: validation.chapterRole,
        chapterRoleType: validation.chapterRoleType,
        roleId: validation.roleId,
      });
    const isCheckInStaff =
      !isExecutive && !isCoreTeam && (isAnyStaff || validation.role === "check_in_staff" || validation.roleId === 3);
    const isAuthorizedTeam = isExecutive || isCoreTeam || isCheckInStaff;

    let role = "member";
    if (isExecutive) {
      role = "organizer";
    } else if (isCheckInStaff) {
      role = "check_in_staff";
    } else if (isCoreTeam) {
      role = "core_team";
    }

    let defaultChapterRole = "Member";
    if (isExecutive) {
      defaultChapterRole = "Organizer";
    } else if (isCheckInStaff) {
      defaultChapterRole = "Check-in Staff";
    } else if (isCoreTeam) {
      defaultChapterRole = "Core Team";
    }
    const chapterRole = validation.chapterRole ?? defaultChapterRole;
    const team: "Core Team" | "Check-in Staff" | "Community" =
      isExecutive || isCoreTeam ? "Core Team" : isCheckInStaff ? "Check-in Staff" : "Community";

    await upsertVerifiedMemberDocAsService({
      uid: verifiedUid,
      email: verifiedEmail,
      name: displayName,
      role,
      chapterRole,
      team,
      bevyUserId: validation.bevyUserId ? String(validation.bevyUserId) : null,
    });

    console.log(`[Clear Cache] Updating session cookies with fresh role "${role}" for ${verifiedEmail}`);
    const cookieRes = await setAuthSessionCookie(token, role, true, verifiedUid);
    if (!cookieRes.ok) {
      return {
        success: false,
        role,
        chapterRole,
        bevyUserId: validation.bevyUserId ? String(validation.bevyUserId) : null,
        isValidOrganizer: isAuthorizedTeam,
        roleTitle: validation.roleTitle ?? chapterRole,
        message: cookieRes.error ?? "Failed to update session cookie.",
      };
    }

    return {
      success: true,
      role,
      chapterRole,
      bevyUserId: validation.bevyUserId ? String(validation.bevyUserId) : null,
      isValidOrganizer: isAuthorizedTeam,
      roleTitle: validation.roleTitle ?? chapterRole,
      message: `Permissions updated: ${chapterRole}`,
    };
  } catch (error) {
    console.error("[Clear Cache] Error during manual refresh:", error);
    return {
      success: false,
      role: "member",
      chapterRole: "Member",
      bevyUserId: null,
      isValidOrganizer: false,
      roleTitle: "Member",
      message: error instanceof Error ? error.message : "Failed to refresh permissions.",
    };
  }
}

/**
 * Clears the auth_token cookie and all related session cookies without redirecting.
 */
export async function clearAuthSessionCookie(): Promise<void> {
  try {
    console.log("[Auth Cookie] Clearing all auth and session cookies");
    const cookieStore = await cookies();
    cookieStore.delete(AUTH_COOKIE);
    cookieStore.delete(ROLE_COOKIE);
    cookieStore.delete("bevy_session");
    cookieStore.delete("auth_provider");
    cookieStore.delete("auth_email");
  } catch (err) {
    console.error("[Auth Cookie] Error clearing auth cookies:", err);
  }
}

/**
 * Direct password login action - disabled for security.
 * GDG Jakarta uses Google Sign-In with Firebase Authentication.
 */
export async function loginAction(email: string, _password: string, _remember: boolean): Promise<LoginResult> {
  console.warn(`[Auth Security] Direct password login attempt rejected for: ${email}`);
  return { success: false, error: "Password authentication is disabled. Please sign in using Google." };
}

/**
 * Logs the user out by clearing the auth cookie and redirecting to unified login.
 */
export async function logoutAction(): Promise<void> {
  console.log("[Auth Action] Logging out user and redirecting to /auth/login");
  await clearAuthSessionCookie();
  redirect("/auth/login");
}
