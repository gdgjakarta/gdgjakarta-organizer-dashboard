/**
 * Cloudflare-Workers-compatible Firebase Auth Admin helpers using the Identity Toolkit REST API
 * authenticated with a Google Service Account OAuth2 bearer token (no Node gRPC / firebase-admin).
 */

import { getServiceAccountAccessToken } from "@/lib/google-service-account";

const IDENTITY_TOOLKIT_SCOPE = "https://www.googleapis.com/auth/identitytoolkit";

function getFirebaseProjectId(): string {
  const projectId = (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "").trim();
  if (!projectId) {
    throw new Error("NEXT_PUBLIC_FIREBASE_PROJECT_ID is not configured.");
  }
  return projectId;
}

function getIdentityToolkitBaseUrl(): string {
  return `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(getFirebaseProjectId())}`;
}

export interface FirebaseAuthUserSummary {
  uid: string;
  email?: string;
}

/**
 * Looks up a Firebase Auth user by email via Identity Toolkit Admin REST `accounts:lookup`.
 * Returns `null` if no user exists for the email.
 */
export async function lookupFirebaseUserByEmail(email: string): Promise<FirebaseAuthUserSummary | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;

  const accessToken = await getServiceAccountAccessToken(IDENTITY_TOOLKIT_SCOPE);
  const res = await fetch(`${getIdentityToolkitBaseUrl()}/accounts:lookup`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ email: [normalized] }),
    cache: "no-store",
    signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(8_000) : undefined,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Identity Toolkit accounts:lookup failed (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as { users?: Array<{ localId?: string; email?: string }> };
  const user = data.users?.[0];
  if (!user?.localId) return null;

  return {
    uid: user.localId,
    email: user.email?.toLowerCase().trim(),
  };
}

/**
 * Deletes a Firebase Auth user by UID (`localId`) via Identity Toolkit Admin REST `accounts:delete`.
 * Treats `USER_NOT_FOUND` as idempotent success (`not_found`).
 */
export async function deleteFirebaseUserByUid(uid: string): Promise<"deleted" | "not_found"> {
  const cleanUid = uid.trim();
  if (!cleanUid) return "not_found";

  const accessToken = await getServiceAccountAccessToken(IDENTITY_TOOLKIT_SCOPE);
  const res = await fetch(`${getIdentityToolkitBaseUrl()}/accounts:delete`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ localId: cleanUid }),
    cache: "no-store",
    signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(8_000) : undefined,
  });

  if (res.ok) {
    return "deleted";
  }

  const errText = await res.text().catch(() => "");
  if (res.status === 404 || /USER_NOT_FOUND/i.test(errText)) {
    return "not_found";
  }

  throw new Error(`Identity Toolkit accounts:delete failed (${res.status}): ${errText}`);
}
