import type { FeedbackAudience, FeedbackClaimPass } from "@/lib/firestore/types";

const CLAIM_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CLAIM_CODE_REGEX = /^FBK-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/;

/**
 * Generates an unguessable one-time Feedback Merchandise Claim code (`FBK-XXXXXXXX`).
 */
export function generateFeedbackClaimCode(): string {
  const bytes = new Uint8Array(8);
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 8; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let suffix = "";
  for (let i = 0; i < 8; i++) {
    suffix += CLAIM_CODE_ALPHABET[bytes[i] % CLAIM_CODE_ALPHABET.length];
  }
  return `FBK-${suffix}`;
}

/**
 * Parses a bare `FBK-XXXXXXXX` code or JSON QR payload `{ feedback_claim_code: "FBK-..." }`.
 * Returns normalized uppercase code or null when not a valid feedback claim pass.
 */
export function parseFeedbackClaimCode(raw: string): string | null {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return null;

  const upper = trimmed.toUpperCase();
  if (CLAIM_CODE_REGEX.test(upper)) {
    return upper;
  }

  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const candidate =
        typeof parsed.feedback_claim_code === "string"
          ? parsed.feedback_claim_code
          : typeof parsed.claim_code === "string"
            ? parsed.claim_code
            : "";
      const norm = candidate.trim().toUpperCase();
      if (CLAIM_CODE_REGEX.test(norm)) {
        return norm;
      }
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Validates whether a FeedbackClaimPass can transition from `unclaimed` to `claimed`.
 */
export function evaluateFeedbackClaimTransition(
  claim: Pick<FeedbackClaimPass, "status" | "claimed_at" | "claimed_by_email">,
): { canClaim: true } | { canClaim: false; reason: string } {
  if (claim.status === "claimed") {
    const timeStr = claim.claimed_at
      ? new Intl.DateTimeFormat("en-GB", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "Asia/Jakarta",
        }).format(new Date(claim.claimed_at))
      : "earlier";
    const byStr = claim.claimed_by_email ? ` by ${claim.claimed_by_email}` : "";
    return {
      canClaim: false,
      reason: `This feedback pass was already claimed (${timeStr} WIB${byStr}).`,
    };
  }
  return { canClaim: true };
}

export interface FeedbackClaimPassSummary {
  code: string;
  event_id: string;
  audience: FeedbackAudience;
  linked_to_ticket: boolean;
  created_at: string;
}
