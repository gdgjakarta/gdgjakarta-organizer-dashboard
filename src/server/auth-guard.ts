import { cookies } from "next/headers";

import { hasTeamOperationalAccess, isCoreTeamOnly, isExecutiveOrganizer } from "@/lib/auth-roles";
import { verifyRoleCookie, verifyRoleCookieWithMeta } from "@/lib/security/session-cookie";

/**
 * Cryptographically verifies a Firebase Auth ID Token using Firebase Identity Toolkit REST API.
 * Runs in all JavaScript/Edge/Cloudflare environments via standard fetch.
 */
export async function verifyFirebaseIdTokenInternal(
  idToken: string,
): Promise<{ valid: boolean; email?: string; uid?: string; emailVerified?: boolean }> {
  if (!idToken) return { valid: false };
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) {
    console.error(
      "[Auth Token Verification] Configuration error: Missing NEXT_PUBLIC_FIREBASE_API_KEY environment variable.",
    );
    return { valid: false };
  }
  try {
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
    });

    if (!res.ok) {
      console.warn(`[Auth Token Verification] Verification failed with status ${res.status}`);
      return { valid: false };
    }

    const data = (await res.json()) as {
      users?: Array<{ localId: string; email?: string; emailVerified?: boolean; disabled?: boolean }>;
    };
    const user = data.users?.[0];
    if (user?.disabled === true) {
      console.warn(`[Auth Token Verification] Rejected disabled Firebase user: ${user.localId ?? "unknown"}`);
      return { valid: false };
    }
    if (user?.localId && user?.email) {
      return {
        valid: true,
        email: user.email.toLowerCase().trim(),
        uid: user.localId,
        emailVerified: Boolean(user.emailVerified),
      };
    }
    return { valid: false };
  } catch (err) {
    console.error("[Auth Token Verification] Network error verifying token:", err);
    return { valid: false };
  }
}

async function resolveVerifiedSession(): Promise<{ role: string; uid: string; email: string } | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("auth_token")?.value;
    const signedRole = cookieStore.get("auth_role")?.value;
    if (!token || !signedRole) return null;

    const cookieMeta = await verifyRoleCookieWithMeta(signedRole);
    if (!cookieMeta) return null;

    const verified = await verifyFirebaseIdTokenInternal(token);
    if (!verified.valid || !verified.emailVerified || !verified.uid) {
      return null;
    }
    if (!cookieMeta.uid || cookieMeta.uid !== verified.uid) {
      return null;
    }

    const email = (verified.email ?? "").toLowerCase().trim();
    const { isServiceAccountConfigured } = await import("@/lib/google-service-account");
    if (isServiceAccountConfigured()) {
      const { getFirestoreDocDetailed, getFirestoreServiceToken } = await import("@/server/firestore-admin");
      const serviceToken = await getFirestoreServiceToken();
      const memberRes = await getFirestoreDocDetailed("members", verified.uid, serviceToken);
      if (memberRes.ok) {
        if (!memberRes.data) {
          return { role: "member", uid: verified.uid, email };
        }
        const status = typeof memberRes.data.status === "string" ? memberRes.data.status.trim().toLowerCase() : "";
        if (status && status !== "active") {
          return null;
        }
        const norm = (v: unknown) => (typeof v === "string" ? v.toLowerCase().trim() : "");
        const r = norm(memberRes.data.role);
        const cr = norm(memberRes.data.chapter_role);
        const isExplicitStaffValue = (v: string) =>
          v !== "google staff" && /(check[ _-]?in|team[ _-]?member|(?:^|[^a-z])staff(?:[^a-z]|$))/.test(v);
        const isExplicitStaff = isExplicitStaffValue(r) || isExplicitStaffValue(cr);
        const rawRole = typeof memberRes.data.role === "string" ? memberRes.data.role : undefined;
        const rawChapterRole =
          typeof memberRes.data.chapter_role === "string" ? memberRes.data.chapter_role : undefined;
        const rawTeam = typeof memberRes.data.team === "string" ? memberRes.data.team : undefined;

        let liveRole = "member";
        if (!isExplicitStaff && isExecutiveOrganizer({ role: rawRole, chapterRole: rawChapterRole })) {
          liveRole = "organizer";
        } else if (
          !isExplicitStaff &&
          (isCoreTeamOnly({ role: rawRole, chapterRole: rawChapterRole }) || isCoreTeamOnly(rawTeam))
        ) {
          liveRole = "core_team";
        } else if (isExplicitStaff || hasTeamOperationalAccess({ role: rawRole, chapterRole: rawChapterRole })) {
          liveRole = "check_in_staff";
        }

        return { role: liveRole, uid: verified.uid, email };
      }

      const isTransient = memberRes.status === undefined || memberRes.status === 429 || memberRes.status >= 500;
      if (!isTransient) {
        return null;
      }
    }

    return {
      role: cookieMeta.role,
      uid: verified.uid,
      email,
    };
  } catch {
    return null;
  }
}

/**
 * Returns the cryptographically verified role from the auth_role cookie.
 * Returns null if the cookie is missing, forged, or fails HMAC verification.
 */
export async function getVerifiedSessionRole(): Promise<string | null> {
  try {
    const cookieStore = await cookies();
    const signedRole = cookieStore.get("auth_role")?.value;
    return await verifyRoleCookie(signedRole);
  } catch {
    return null;
  }
}

/**
 * Verifies that the caller has an active authenticated session with team operational access
 * (Executive Organizer, Core Team, or Check-in Staff), bound to a live Firebase ID token.
 */
export async function isAuthorizedTeamSession(): Promise<boolean> {
  const session = await resolveVerifiedSession();
  return Boolean(session && hasTeamOperationalAccess(session.role));
}

/**
 * Verifies that the caller has an active authenticated organizer session
 * (Executive Organizer or Core Team only; excludes Check-in Staff / Team Member),
 * matching firestore.rules `isOrganizer()` 1:1.
 */
export async function isAuthorizedOrganizerSession(): Promise<boolean> {
  const session = await resolveVerifiedSession();
  return Boolean(session && (isExecutiveOrganizer(session.role) || isCoreTeamOnly(session.role)));
}

/**
 * Verifies that the caller has an active executive organizer session
 * (Lead Organizer, Co-Organizer, Googler), bound to a live Firebase ID token.
 */
export async function isAuthorizedExecutiveOrganizerSession(): Promise<boolean> {
  const session = await resolveVerifiedSession();
  return Boolean(session && isExecutiveOrganizer(session.role));
}

/**
 * Extracts the authenticated user's ID, display name, and email from the session cookie.
 */
export async function getAuthenticatedSessionUser(): Promise<{
  id: string;
  name: string;
  email: string;
} | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("auth_token")?.value;
    if (!token?.includes(".")) return null;
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const payloadBase64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const jsonStr = Buffer.from(payloadBase64, "base64").toString("utf-8");
    const payload = JSON.parse(jsonStr) as {
      user_id?: string;
      sub?: string;
      name?: string;
      email?: string;
    };
    const id = payload.user_id || payload.sub || "organizer";
    const email = payload.email ? payload.email.toLowerCase().trim() : "";
    let name = payload.name?.trim() || "";
    if (!name && email) {
      name = email.split("@")[0];
    }
    return { id, name: name || "Event Organizer", email };
  } catch {
    return null;
  }
}

/**
 * Extracts the authenticated user email from the auth_token cookie.
 */
export async function getAuthenticatedSessionEmail(): Promise<string | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("auth_token")?.value;
    if (!token?.includes(".")) return null;
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const payloadBase64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const jsonStr = Buffer.from(payloadBase64, "base64").toString("utf-8");
    const payload = JSON.parse(jsonStr) as { email?: string };
    return payload.email ? payload.email.toLowerCase().trim() : null;
  } catch {
    return null;
  }
}

/**
 * Verifies that the caller is either an active authorized organizer,
 * or is an authenticated user acting strictly on their own verified email address.
 * Prevents phishing relay and open email relay exploitation.
 */
export async function isAuthorizedOrganizerOrSelfEmail(targetEmail: string | undefined | null): Promise<boolean> {
  if (await isAuthorizedOrganizerSession()) {
    return true;
  }
  if (!targetEmail) return false;
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("auth_token")?.value;
    if (!token) return false;
    const verified = await verifyFirebaseIdTokenInternal(token);
    return Boolean(
      verified.valid &&
        verified.emailVerified &&
        verified.email?.toLowerCase().trim() === targetEmail.toLowerCase().trim(),
    );
  } catch {
    return false;
  }
}
