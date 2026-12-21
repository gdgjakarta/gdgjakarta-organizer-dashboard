"use server";

import { BEVY_CONFIG } from "@/config/bevy-config";
import { hasTeamOperationalAccess } from "@/lib/auth-roles";
import {
  deleteBevyChapterMember,
  getChapterTeam,
  normalizeBevyMemberId,
  searchBevyChapterMembersWithStatus,
} from "@/lib/bevy/client";
import { getServiceAccountAccessToken, isServiceAccountConfigured } from "@/lib/google-service-account";
import { maskEmail } from "@/lib/security/pii-mask";
import { sha256Hex, verifyUnsubscribeToken } from "@/lib/unsubscribe/token";
import {
  type ChapterLeaveLogEntry,
  type DeletionStepOutcome,
  type FetchChapterLeaveLogsResult,
  type SubmitUnsubscribeInput,
  type SubmitUnsubscribeResult,
  submitUnsubscribeSchema,
  type UnsubscribeVerificationResult,
} from "@/lib/unsubscribe/types";
import { clearAuthSessionCookie, verifyFirebaseIdToken } from "@/server/auth-actions";
import { getAuthenticatedSessionEmail, isAuthorizedExecutiveOrganizerSession } from "@/server/auth-guard";
import {
  addEmailSuppression,
  fetchSuppressedEmailHashes,
  removeEmailSuppressionByHash,
} from "@/server/email-suppression";
import { deleteFirebaseUserByUid, lookupFirebaseUserByEmail } from "@/server/firebase-auth-admin";
import {
  createFirestoreDocAsService,
  deleteFirestoreDocAsService,
  getFirestoreDocAsService,
  queryFirestoreDocsAsService,
  setFirestoreDocAsService,
} from "@/server/firestore-service";

const DATASTORE_SCOPE = "https://www.googleapis.com/auth/datastore";
const LEAVE_LOGS_COLLECTION = "chapter_leave_logs";
const MAX_ATTEMPTS_PER_HOUR = 5;

interface MemberDocRecord {
  id: string;
  role?: string | null;
  chapter_role?: string | null;
  team?: string | null;
  bevy_member_id?: string | number | null;
  bevy_user_id?: string | number | null;
  email?: string | null;
}

function isProtectedTeamMemberDoc(doc: MemberDocRecord): boolean {
  if (hasTeamOperationalAccess({ role: doc.role, chapterRole: doc.chapter_role })) {
    return true;
  }
  if (typeof doc.team === "string" && doc.team.trim().toLowerCase() === "core team") {
    return true;
  }
  return false;
}

async function findAllMemberDocsForIdentity(
  normalizedEmail: string,
  datastoreToken: string,
  uid?: string | null,
): Promise<MemberDocRecord[]> {
  const byId = new Map<string, MemberDocRecord>();

  const queried = await queryFirestoreDocsAsService(
    "members",
    [
      {
        fieldFilter: {
          field: { fieldPath: "email" },
          op: "EQUAL",
          value: { stringValue: normalizedEmail },
        },
      },
    ],
    10,
    datastoreToken,
  );

  for (const raw of queried) {
    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    if (id) {
      byId.set(id, { ...(raw as unknown as MemberDocRecord), id });
    }
  }

  if (uid?.trim() && !byId.has(uid.trim())) {
    const uidDoc = await getFirestoreDocAsService("members", uid.trim(), datastoreToken);
    if (uidDoc) {
      byId.set(uid.trim(), { ...(uidDoc as unknown as MemberDocRecord), id: uid.trim() });
    }
  }

  // Also check any linked Bevy user ID doc (dual-doc cleanup)
  const linkedBevyIds = new Set<string>();
  for (const doc of byId.values()) {
    const bevyUserId = normalizeBevyMemberId(doc.bevy_user_id);
    if (bevyUserId && !byId.has(bevyUserId)) {
      linkedBevyIds.add(bevyUserId);
    }
  }
  for (const bevyUserId of linkedBevyIds) {
    const bevyDoc = await getFirestoreDocAsService("members", bevyUserId, datastoreToken);
    if (bevyDoc) {
      byId.set(bevyUserId, { ...(bevyDoc as unknown as MemberDocRecord), id: bevyUserId });
    }
  }

  return Array.from(byId.values());
}

async function isEmailInBevyChapterTeam(normalizedEmail: string): Promise<boolean> {
  try {
    const team = await getChapterTeam(BEVY_CONFIG.chapterId);
    return team.some((tm) => tm.user?.email?.trim().toLowerCase() === normalizedEmail);
  } catch (err) {
    console.warn("[Chapter Unsubscribe] Could not cross-check Bevy chapter team:", err);
    return false;
  }
}

async function checkTeamMemberGuard(
  normalizedEmail: string,
  uid?: string | null,
  existingDocs?: MemberDocRecord[],
  existingToken?: string,
): Promise<boolean> {
  let docs = existingDocs;
  if (!docs && isServiceAccountConfigured()) {
    try {
      const token = existingToken ?? (await getServiceAccountAccessToken(DATASTORE_SCOPE));
      docs = await findAllMemberDocsForIdentity(normalizedEmail, token, uid);
    } catch (err) {
      console.warn("[Chapter Unsubscribe] Firestore team check failed:", err);
    }
  }

  if (docs?.some(isProtectedTeamMemberDoc)) {
    return true;
  }

  return isEmailInBevyChapterTeam(normalizedEmail);
}

/**
 * Read-only verification of a signed email unsubscribe token.
 * Safe to call during SSR (never mutates state).
 */
export async function verifyChapterUnsubscribeTokenAction(
  rawToken: string | undefined | null,
): Promise<UnsubscribeVerificationResult> {
  if (!rawToken?.trim()) {
    return { status: "missing" };
  }

  const verified = await verifyUnsubscribeToken(rawToken);
  if (!verified.valid) {
    if (verified.reason === "expired") {
      return {
        status: "expired",
        error: "This unsubscribe link has expired. You can sign in with Google below to continue.",
      };
    }
    return {
      status: "invalid",
      error: "This unsubscribe link is invalid or has been modified.",
    };
  }

  const email = verified.payload.e;
  const masked = maskEmail(email);

  const isTeam = await checkTeamMemberGuard(email);
  if (isTeam) {
    return {
      status: "team_member",
      maskedEmail: masked,
      source: "email_token",
    };
  }

  return {
    status: "valid",
    maskedEmail: masked,
    source: "email_token",
  };
}

/**
 * Read-only verification of a Google Sign-In Firebase ID token as fallback when the user
 * visits `/unsubscribe` directly or has an expired/missing email token.
 */
export async function verifySignedInMemberForUnsubscribeAction(
  idToken: string,
): Promise<UnsubscribeVerificationResult> {
  const verified = await verifyFirebaseIdToken(idToken);
  if (!verified.valid || !verified.email) {
    return {
      status: "invalid",
      error: "Google Sign-In verification failed. Please try signing in again.",
    };
  }

  const email = verified.email.trim().toLowerCase();
  const masked = maskEmail(email);

  const isTeam = await checkTeamMemberGuard(email, verified.uid);
  if (isTeam) {
    return {
      status: "team_member",
      maskedEmail: masked,
      source: "google_signin",
    };
  }

  return {
    status: "valid",
    maskedEmail: masked,
    source: "google_signin",
  };
}

/**
 * Executes the permanent chapter unsubscribe & account removal flow:
 * 1. Verifies identity (signed token OR Firebase ID token) + Zod input validation
 * 2. Acquires atomic CAS lock & enforces per-email hourly rate limit
 * 3. Blocks active Organizers / Core Team / Check-in Staff / Googlers
 * 4. Attempts to delete chapter membership on Bevy (best-effort: if Bevy fails, continues removing dashboard account)
 * 5. Deletes all matching Firestore `members` docs (UID + Bevy ID + email matches)
 * 6. Deletes Firebase Auth account via Identity Toolkit REST API
 * 7. Clears active browser session cookies if matching
 * 8. Writes anonymized leave log to `chapter_leave_logs`
 */
export async function submitChapterUnsubscribeAction(input: SubmitUnsubscribeInput): Promise<SubmitUnsubscribeResult> {
  const parsed = submitUnsubscribeSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Invalid submission.";
    return { success: false, error: firstIssue };
  }

  if (!isServiceAccountConfigured()) {
    console.error("[Chapter Unsubscribe] FIREBASE_SERVICE_ACCOUNT_JSON is not configured.");
    return {
      success: false,
      error: "Account removal service is temporarily unavailable. Please contact hello@gdgjakarta.org.",
    };
  }

  const { token, idToken, reason, reasonDetails } = parsed.data;

  // 1. Resolve verified identity strictly from signed token or Firebase ID token
  let normalizedEmail = "";
  let tokenBevyMemberId: string | null = null;
  let verifiedUid: string | null = null;
  let source: "email_unsubscribe" | "google_signin" = "email_unsubscribe";

  if (token) {
    const verified = await verifyUnsubscribeToken(token);
    if (!verified.valid) {
      return {
        success: false,
        error:
          verified.reason === "expired"
            ? "This unsubscribe link has expired. Please sign in with Google to continue."
            : "This unsubscribe link is invalid.",
      };
    }
    normalizedEmail = verified.payload.e;
    tokenBevyMemberId = normalizeBevyMemberId(verified.payload.m);
    source = "email_unsubscribe";
  } else if (idToken) {
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified.valid || !verified.email) {
      return {
        success: false,
        error: "Your Google Sign-In session could not be verified. Please sign in again.",
      };
    }
    normalizedEmail = verified.email.trim().toLowerCase();
    verifiedUid = verified.uid ?? null;
    source = "google_signin";
  }

  const emailHash = await sha256Hex(normalizedEmail);
  const maskedEmail = maskEmail(normalizedEmail);
  const lockDocId = `_lock_${emailHash}`;
  let datastoreToken = "";
  let lockAcquired = false;

  try {
    datastoreToken = await getServiceAccountAccessToken(DATASTORE_SCOPE);

    // 2. Atomic CAS in-flight lock to prevent duplicate concurrent submissions
    lockAcquired = await createFirestoreDocAsService(
      LEAVE_LOGS_COLLECTION,
      lockDocId,
      {
        type: "lock",
        email_hash: emailHash,
        created_at: new Date().toISOString(),
      },
      datastoreToken,
    );

    if (!lockAcquired) {
      return {
        success: false,
        blocked: "rate_limited",
        error: "A removal request for this account is already in progress. Please wait a moment.",
      };
    }

    // Hourly rate limit check per hashed email
    const recentLogs = await queryFirestoreDocsAsService(
      LEAVE_LOGS_COLLECTION,
      [
        {
          fieldFilter: {
            field: { fieldPath: "email_hash" },
            op: "EQUAL",
            value: { stringValue: emailHash },
          },
        },
      ],
      10,
      datastoreToken,
    );

    const oneHourAgoMs = Date.now() - 60 * 60 * 1000;
    const recentAttemptCount = recentLogs.filter((doc) => {
      if (doc.type === "lock") return false;
      const ts = typeof doc.left_at === "string" ? Date.parse(doc.left_at) : Number.NaN;
      return Number.isFinite(ts) && ts >= oneHourAgoMs;
    }).length;

    if (recentAttemptCount >= MAX_ATTEMPTS_PER_HOUR) {
      return {
        success: false,
        blocked: "rate_limited",
        error: "Too many attempts for this account. Please try again later or contact hello@gdgjakarta.org.",
      };
    }

    // 3. Lookup Firebase Auth user + Firestore member docs + Team Member Guard
    const authUser = await lookupFirebaseUserByEmail(normalizedEmail);
    const resolvedUid = authUser?.uid ?? verifiedUid;
    const memberDocs = await findAllMemberDocsForIdentity(normalizedEmail, datastoreToken, resolvedUid);

    const isTeam = await checkTeamMemberGuard(normalizedEmail, resolvedUid, memberDocs, datastoreToken);
    if (isTeam) {
      return {
        success: false,
        blocked: "team_member",
        error:
          "Active GDG Organizers and Core Team members cannot self-remove via this page. Please coordinate role handoff with a GDG Organizer first.",
      };
    }

    // 4. Step 1 (Bevy, best-effort): attempt chapter member deletion on Bevy; if it fails, continue dashboard removal
    let bevyMemberId: string | null = tokenBevyMemberId;
    if (!bevyMemberId) {
      for (const doc of memberDocs) {
        const candidate = normalizeBevyMemberId(doc.bevy_member_id);
        if (candidate) {
          bevyMemberId = candidate;
          break;
        }
      }
    }

    let bevyOutcome: DeletionStepOutcome = "not_found";

    if (!bevyMemberId) {
      const searchRes = await searchBevyChapterMembersWithStatus(normalizedEmail, BEVY_CONFIG.chapterId, 5);
      if (searchRes.status !== "ready") {
        console.warn(
          `[Chapter Unsubscribe] Bevy member lookup failed (${searchRes.status}) for ${maskedEmail}; continuing dashboard removal`,
        );
        bevyOutcome = "failed";
      } else {
        const exactMatch = searchRes.members.find((m) => m.user.email?.trim().toLowerCase() === normalizedEmail);
        if (exactMatch) {
          bevyMemberId = normalizeBevyMemberId(exactMatch.id);
        }
      }
    }

    if (bevyMemberId) {
      const bevyRes = await deleteBevyChapterMember(bevyMemberId, BEVY_CONFIG.chapterId);
      if (!bevyRes.success) {
        console.warn(
          `[Chapter Unsubscribe] Bevy DELETE failed for ${maskedEmail}; continuing dashboard removal:`,
          bevyRes.error,
        );
        bevyOutcome = "failed";
      } else {
        bevyOutcome = bevyRes.notFound ? "not_found" : "deleted";
      }
    }

    // 5. Step 2 (Firestore): delete all matching `members` documents
    let firestoreOutcome: DeletionStepOutcome = "not_found";
    try {
      if (memberDocs.length > 0) {
        const results = await Promise.all(
          memberDocs.map((doc) => deleteFirestoreDocAsService("members", doc.id, datastoreToken)),
        );
        firestoreOutcome = results.some((r) => r === "deleted") ? "deleted" : "not_found";
      }
    } catch (err) {
      console.error(`[Chapter Unsubscribe] Firestore deletion failed for ${maskedEmail}:`, err);
      return {
        success: false,
        error:
          bevyOutcome === "deleted"
            ? "Your GDG Jakarta Bevy chapter membership was removed, but we couldn't finish removing your dashboard profile. Please click Try Again to complete removal."
            : "We couldn't finish removing your dashboard profile. Please click Try Again to complete removal.",
        steps: { bevy: bevyOutcome, firestore: "failed", firebaseAuth: "skipped" },
      };
    }

    // 6. Step 3 (Firebase Auth): delete sign-in account if present
    let firebaseAuthOutcome: DeletionStepOutcome = "not_found";
    try {
      if (resolvedUid) {
        firebaseAuthOutcome = await deleteFirebaseUserByUid(resolvedUid);
      }
    } catch (err) {
      console.error(`[Chapter Unsubscribe] Firebase Auth deletion failed for ${maskedEmail}:`, err);
      return {
        success: false,
        error:
          bevyOutcome === "deleted"
            ? "Your chapter membership and profile were removed, but we couldn't remove your sign-in account. Please click Try Again or contact hello@gdgjakarta.org."
            : "Your dashboard profile was removed, but we couldn't remove your sign-in account. Please click Try Again or contact hello@gdgjakarta.org.",
        steps: { bevy: bevyOutcome, firestore: firestoreOutcome, firebaseAuth: "failed" },
      };
    }

    // 7. Clear active browser session cookies if the caller is signed in as this email
    const sessionEmail = await getAuthenticatedSessionEmail();
    if (sessionEmail && sessionEmail === normalizedEmail) {
      await clearAuthSessionCookie();
    }

    // 7.5 Add email hash to `email_suppressions` so Email Manager immediately skips this recipient across all blasts
    try {
      await addEmailSuppression(normalizedEmail, source, datastoreToken);
    } catch (suppErr) {
      console.warn("[Chapter Unsubscribe] Failed to write email suppression record:", suppErr);
    }

    // 8. Persist anonymized leave log (no raw email / PII)
    const nowIso = new Date().toISOString();
    const logId = `leave_${Date.now()}_${emailHash.slice(0, 12)}`;
    try {
      await setFirestoreDocAsService(
        LEAVE_LOGS_COLLECTION,
        logId,
        {
          reason_code: reason,
          reason_details: reasonDetails?.trim() || null,
          email_hash: emailHash,
          masked_email: maskedEmail,
          left_at: nowIso,
          source,
          deletion_status: {
            bevy: bevyOutcome,
            firestore: firestoreOutcome,
            firebase_auth: firebaseAuthOutcome,
          },
        },
        datastoreToken,
      );
    } catch (logErr) {
      // Non-fatal: account deletion already succeeded
      console.warn("[Chapter Unsubscribe] Failed to write anonymized leave log:", logErr);
    }

    const alreadyLeft =
      bevyOutcome === "not_found" && firestoreOutcome === "not_found" && firebaseAuthOutcome === "not_found";

    return {
      success: true,
      alreadyLeft,
      steps: {
        bevy: bevyOutcome,
        firestore: firestoreOutcome,
        firebaseAuth: firebaseAuthOutcome,
      },
    };
  } catch (err) {
    console.error(`[Chapter Unsubscribe] Unexpected error for ${maskedEmail}:`, err);
    return {
      success: false,
      error: "Something went wrong while processing your request. Please try again or contact hello@gdgjakarta.org.",
    };
  } finally {
    if (lockAcquired && datastoreToken) {
      await deleteFirestoreDocAsService(LEAVE_LOGS_COLLECTION, lockDocId, datastoreToken).catch((unlockErr) => {
        console.warn("[Chapter Unsubscribe] Failed releasing CAS lock:", unlockErr);
      });
    }
  }
}

/**
 * Fetches anonymized chapter leave feedback logs from `chapter_leave_logs`.
 * Strictly restricted to Executive Organizers.
 */
export async function fetchChapterLeaveLogsAction(): Promise<FetchChapterLeaveLogsResult> {
  try {
    const authorized = await isAuthorizedExecutiveOrganizerSession();
    if (!authorized) {
      return { success: false, error: "Unauthorized: Executive Organizer access is required." };
    }

    if (!isServiceAccountConfigured()) {
      return { success: false, error: "Server configuration error: Firestore service account is not configured." };
    }

    const datastoreToken = await getServiceAccountAccessToken(DATASTORE_SCOPE);
    // shortcut: capped at 500 logs without pagination; add cursor pagination if churn volume exceeds this.
    const [rawDocs, suppressedHashes] = await Promise.all([
      queryFirestoreDocsAsService(LEAVE_LOGS_COLLECTION, [], 500, datastoreToken),
      fetchSuppressedEmailHashes(datastoreToken).catch(() => new Set<string>()),
    ]);

    const logs: ChapterLeaveLogEntry[] = [];
    for (const doc of rawDocs) {
      if (doc.type === "lock") continue;
      const leftAt = typeof doc.left_at === "string" ? doc.left_at : "";
      if (!leftAt) continue;

      const deletion =
        doc.deletion_status && typeof doc.deletion_status === "object"
          ? (doc.deletion_status as Record<string, unknown>)
          : {};
      const docEmailHash = typeof doc.email_hash === "string" ? doc.email_hash.trim().toLowerCase() : "";

      logs.push({
        id: typeof doc.id === "string" ? doc.id : `leave_${leftAt}`,
        emailHash: docEmailHash || undefined,
        isSuppressed: docEmailHash ? suppressedHashes.has(docEmailHash) : false,
        reasonCode: typeof doc.reason_code === "string" ? doc.reason_code : "other",
        reasonDetails: typeof doc.reason_details === "string" && doc.reason_details.trim() ? doc.reason_details : null,
        maskedEmail: typeof doc.masked_email === "string" ? doc.masked_email : "—",
        leftAt,
        source: typeof doc.source === "string" ? doc.source : "unknown",
        deletionStatus: {
          bevy: typeof deletion.bevy === "string" ? deletion.bevy : "unknown",
          firestore: typeof deletion.firestore === "string" ? deletion.firestore : "unknown",
          firebaseAuth: typeof deletion.firebase_auth === "string" ? deletion.firebase_auth : "unknown",
        },
      });
    }

    logs.sort((a, b) => Date.parse(b.leftAt) - Date.parse(a.leftAt));

    return { success: true, logs };
  } catch (err) {
    console.error("[Chapter Unsubscribe] Failed to fetch leave logs:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to load chapter leave feedback logs.",
    };
  }
}

/**
 * Lifts email suppression for a specific hashed email from `email_suppressions`.
 * Strictly restricted to Executive Organizers.
 */
export async function liftEmailSuppressionAction(emailHash: string): Promise<{ success: boolean; error?: string }> {
  try {
    const authorized = await isAuthorizedExecutiveOrganizerSession();
    if (!authorized) {
      return { success: false, error: "Unauthorized: Executive Organizer access is required." };
    }
    if (!/^[a-f0-9]{64}$/i.test(emailHash.trim())) {
      return { success: false, error: "Invalid email hash." };
    }
    await removeEmailSuppressionByHash(emailHash);
    return { success: true };
  } catch (err) {
    console.error("[Chapter Unsubscribe] Failed to lift email suppression:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to lift email suppression.",
    };
  }
}
