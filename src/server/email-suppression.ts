"use server";

import { getServiceAccountAccessToken, isServiceAccountConfigured } from "@/lib/google-service-account";
import { maskEmail } from "@/lib/security/pii-mask";
import { sha256Hex } from "@/lib/unsubscribe/token";
import {
  deleteFirestoreDocAsService,
  queryFirestoreDocsAsService,
  setFirestoreDocAsService,
} from "@/server/firestore-service";

const DATASTORE_SCOPE = "https://www.googleapis.com/auth/datastore";
const SUPPRESSIONS_COLLECTION = "email_suppressions";

export async function normalizeAndHashEmail(email: string): Promise<{ normalized: string; emailHash: string }> {
  const normalized = email.trim().toLowerCase();
  const emailHash = await sha256Hex(normalized);
  return { normalized, emailHash };
}

/**
 * Adds a normalized email hash to `email_suppressions` so Email Manager skips it across all blasts.
 * Stores only `email_hash` and `masked_email` (no raw email PII).
 */
export async function addEmailSuppression(
  email: string,
  source: string,
  existingToken?: string,
): Promise<{ emailHash: string }> {
  const { normalized, emailHash } = await normalizeAndHashEmail(email);
  if (!isServiceAccountConfigured()) {
    return { emailHash };
  }
  const token = existingToken ?? (await getServiceAccountAccessToken(DATASTORE_SCOPE));
  await setFirestoreDocAsService(
    SUPPRESSIONS_COLLECTION,
    emailHash,
    {
      email_hash: emailHash,
      masked_email: maskEmail(normalized),
      suppressed_at: new Date().toISOString(),
      source,
    },
    token,
  );
  return { emailHash };
}

/**
 * Lifts email suppression by raw email (used automatically when a user signs back into the dashboard).
 */
export async function removeEmailSuppressionByEmail(email: string, existingToken?: string): Promise<boolean> {
  if (!email.trim() || !isServiceAccountConfigured()) return false;
  const { emailHash } = await normalizeAndHashEmail(email);
  return removeEmailSuppressionByHash(emailHash, existingToken);
}

/**
 * Lifts email suppression by SHA-256 email hash (used by Executive Organizers in Leave Feedback).
 */
export async function removeEmailSuppressionByHash(emailHash: string, existingToken?: string): Promise<boolean> {
  const cleanHash = emailHash.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(cleanHash) || !isServiceAccountConfigured()) return false;
  const token = existingToken ?? (await getServiceAccountAccessToken(DATASTORE_SCOPE));
  const res = await deleteFirestoreDocAsService(SUPPRESSIONS_COLLECTION, cleanHash, token);
  return res === "deleted";
}

/**
 * Loads all active suppressed SHA-256 email hashes from `email_suppressions`.
 */
export async function fetchSuppressedEmailHashes(existingToken?: string): Promise<Set<string>> {
  if (!isServiceAccountConfigured()) return new Set();
  const token = existingToken ?? (await getServiceAccountAccessToken(DATASTORE_SCOPE));
  // shortcut: capped at 5000 suppressed hashes; switch to per-batch lookup or cursor pagination if exceeded.
  const docs = await queryFirestoreDocsAsService(SUPPRESSIONS_COLLECTION, [], 5000, token);
  const hashes = new Set<string>();
  for (const doc of docs) {
    const id = typeof doc.id === "string" ? doc.id.trim().toLowerCase() : "";
    const hash = typeof doc.email_hash === "string" ? doc.email_hash.trim().toLowerCase() : id;
    if (hash) hashes.add(hash);
  }
  return hashes;
}

/**
 * Filters out recipients whose email hash is in `email_suppressions`.
 */
export async function filterSuppressedRecipients<T extends { email: string }>(
  recipients: T[],
): Promise<{ allowed: T[]; skippedCount: number }> {
  if (recipients.length === 0 || !isServiceAccountConfigured()) {
    return { allowed: recipients, skippedCount: 0 };
  }

  try {
    const suppressedHashes = await fetchSuppressedEmailHashes();
    if (suppressedHashes.size === 0) {
      return { allowed: recipients, skippedCount: 0 };
    }

    const allowed: T[] = [];
    let skippedCount = 0;

    for (const recipient of recipients) {
      const normalized = recipient.email?.trim().toLowerCase() ?? "";
      if (!normalized) {
        allowed.push(recipient);
        continue;
      }
      const hash = await sha256Hex(normalized);
      if (suppressedHashes.has(hash)) {
        skippedCount += 1;
      } else {
        allowed.push(recipient);
      }
    }

    return { allowed, skippedCount };
  } catch (err) {
    console.error("[Email Suppression] Failed to check suppression list:", err);
    return { allowed: recipients, skippedCount: 0 };
  }
}
