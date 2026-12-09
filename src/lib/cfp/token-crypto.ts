import { createHmac, timingSafeEqual } from "node:crypto";

function resolveSessionSecret(explicitSecret?: string): string {
  const secret = (explicitSecret ?? process.env.SESSION_SECRET ?? "").trim();
  if (!secret) {
    throw new Error("SESSION_SECRET is not configured. Cannot hash or verify CFP invite tokens.");
  }
  return secret;
}

/**
 * HMAC scope for registration late-invite tokens. Domain-separated from CFP (raw eventId) so tokens can't be swapped.
 */
export const registrationInviteScope = (eventId: string | number) => `reg:${String(eventId)}`;

/**
 * HMAC scope for volunteer late-invite tokens. Domain-separated from CFP and registration so tokens can't be swapped.
 */
export const volunteerInviteScope = (eventId: string | number) => `vol:${String(eventId)}`;

/**
 * HMAC scope for the public Rate Card share token. Domain-separated from every event-scoped token so a leaked
 * rate card link can never unlock a registration, volunteer, or CFP form (and vice versa).
 */
export const rateCardTokenScope = () => "rate_card:v1";

/**
 * Computes a 64-char hex HMAC-SHA256 hash of a token scoped to an arbitrary domain-separated namespace.
 * Fails closed when SESSION_SECRET is missing. Server-only.
 */
export function hashScopedToken(scope: string, rawToken: string, explicitSecret?: string): string {
  const secret = resolveSessionSecret(explicitSecret);
  const normalizedToken = rawToken.trim();
  if (!normalizedToken) {
    throw new Error("Token cannot be empty.");
  }
  return createHmac("sha256", secret).update(`${scope}:${normalizedToken}`).digest("hex");
}

/**
 * Constant-time verification of a raw token against an expected scoped HMAC-SHA256 hash. Server-only.
 */
export function verifyScopedTokenHash(
  scope: string,
  rawToken: string | undefined | null,
  expectedHash: string | undefined | null,
  explicitSecret?: string,
): boolean {
  if (!rawToken?.trim() || !expectedHash?.trim()) return false;
  if (!/^[a-f0-9]{64}$/i.test(expectedHash.trim())) return false;
  try {
    const computed = hashScopedToken(scope, rawToken, explicitSecret);
    const a = Buffer.from(computed, "hex");
    const b = Buffer.from(expectedHash.trim().toLowerCase(), "hex");
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/**
 * Computes a 64-char hex HMAC-SHA256 hash of a CFP late-submission invite token scoped to eventId.
 * Fails closed when SESSION_SECRET is missing. Server-only.
 */
export function hashInviteToken(eventId: string | number, rawToken: string, explicitSecret?: string): string {
  return hashScopedToken(String(eventId), rawToken, explicitSecret);
}

/**
 * Constant-time verification of a raw `?invite=` query token against `cfp_config.late_invite_token_hash`.
 * Server-only.
 */
export function verifyInviteTokenHash(
  eventId: string | number,
  rawToken: string | undefined | null,
  expectedHash: string | undefined | null,
  explicitSecret?: string,
): boolean {
  return verifyScopedTokenHash(String(eventId), rawToken, expectedHash, explicitSecret);
}
