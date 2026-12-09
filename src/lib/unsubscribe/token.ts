/**
 * Stateless HMAC-SHA256 signed token utilities for chapter unsubscribe links.
 * Compatible with Cloudflare Workers (WebCrypto) and Node.js.
 * Fails closed when SESSION_SECRET is missing.
 */

const TOKEN_DOMAIN_PREFIX = "chapter-unsubscribe:v1:";
const DEFAULT_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const PUBLIC_APP_ORIGIN = "https://gdgjakarta.com";

export interface UnsubscribeTokenPayload {
  v: 1;
  e: string; // normalized lowercase email
  m?: string; // optional Bevy chapter member ID (BevyChapterMember.id)
  iat: number; // issued-at unix seconds
  exp: number; // expiry unix seconds
  jti: string; // 16-byte random hex nonce
}

function resolveSessionSecret(explicitSecret?: string): string {
  const secret = (explicitSecret ?? process.env.SESSION_SECRET ?? "").trim();
  if (!secret) {
    throw new Error("SESSION_SECRET is not configured. Cannot sign or verify chapter unsubscribe tokens.");
  }
  return secret;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(input: string): Uint8Array | null {
  if (!input || !/^[A-Za-z0-9_-]+$/.test(input)) return null;
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0 || !/^[a-f0-9]+$/i.test(hex)) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = Number.parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const keyBytes = new TextEncoder().encode(secret);
  return crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return bytesToHex(new Uint8Array(digest));
}

export async function signUnsubscribeToken(
  input: { email: string; bevyMemberId?: string | number | null },
  options?: { secret?: string; ttlSeconds?: number; nowSeconds?: number },
): Promise<string> {
  const secret = resolveSessionSecret(options?.secret);
  const normalizedEmail = input.email.trim().toLowerCase();
  if (!normalizedEmail?.includes("@")) {
    throw new Error("A valid email address is required to sign an unsubscribe token.");
  }

  const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = options?.ttlSeconds ?? DEFAULT_TTL_SECONDS;
  const nonceBytes = new Uint8Array(16);
  crypto.getRandomValues(nonceBytes);

  const memberId =
    input.bevyMemberId !== undefined && input.bevyMemberId !== null && String(input.bevyMemberId).trim() !== ""
      ? String(input.bevyMemberId).trim()
      : undefined;

  const payload: UnsubscribeTokenPayload = {
    v: 1,
    e: normalizedEmail,
    ...(memberId ? { m: memberId } : {}),
    iat: now,
    exp: now + ttl,
    jti: bytesToHex(nonceBytes),
  };

  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret);
  const signingInput = new TextEncoder().encode(`${TOKEN_DOMAIN_PREFIX}${payloadB64}`);
  const sigBuf = await crypto.subtle.sign("HMAC", key, signingInput);
  const sigHex = bytesToHex(new Uint8Array(sigBuf));

  return `${payloadB64}.${sigHex}`;
}

export type VerifyTokenResult =
  | { valid: true; payload: UnsubscribeTokenPayload }
  | { valid: false; reason: "invalid" | "expired" };

export async function verifyUnsubscribeToken(
  rawToken: string | undefined | null,
  options?: { secret?: string; nowSeconds?: number },
): Promise<VerifyTokenResult> {
  if (!rawToken || typeof rawToken !== "string") {
    return { valid: false, reason: "invalid" };
  }
  const trimmed = rawToken.trim();
  const dotIdx = trimmed.indexOf(".");
  if (dotIdx <= 0 || dotIdx !== trimmed.lastIndexOf(".")) {
    return { valid: false, reason: "invalid" };
  }

  const payloadB64 = trimmed.slice(0, dotIdx);
  const sigHex = trimmed.slice(dotIdx + 1);
  if (sigHex.length !== 64) {
    return { valid: false, reason: "invalid" };
  }

  const sigBytes = hexToBytes(sigHex);
  if (!sigBytes) {
    return { valid: false, reason: "invalid" };
  }

  let secret: string;
  try {
    secret = resolveSessionSecret(options?.secret);
  } catch {
    return { valid: false, reason: "invalid" };
  }

  try {
    const key = await importHmacKey(secret);
    const signingInput = new TextEncoder().encode(`${TOKEN_DOMAIN_PREFIX}${payloadB64}`);
    const ok = await crypto.subtle.verify("HMAC", key, sigBytes as unknown as BufferSource, signingInput);
    if (!ok) {
      return { valid: false, reason: "invalid" };
    }

    const decodedBytes = fromBase64Url(payloadB64);
    if (!decodedBytes) return { valid: false, reason: "invalid" };

    const parsed = JSON.parse(new TextDecoder().decode(decodedBytes)) as Partial<UnsubscribeTokenPayload>;
    if (
      parsed.v !== 1 ||
      typeof parsed.e !== "string" ||
      !parsed.e.includes("@") ||
      typeof parsed.exp !== "number" ||
      typeof parsed.iat !== "number" ||
      typeof parsed.jti !== "string"
    ) {
      return { valid: false, reason: "invalid" };
    }

    const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (now > parsed.exp) {
      return { valid: false, reason: "expired" };
    }

    return {
      valid: true,
      payload: {
        v: 1,
        e: parsed.e.trim().toLowerCase(),
        ...(typeof parsed.m === "string" && parsed.m.trim() ? { m: parsed.m.trim() } : {}),
        iat: parsed.iat,
        exp: parsed.exp,
        jti: parsed.jti,
      },
    };
  } catch {
    return { valid: false, reason: "invalid" };
  }
}

export function buildUnsubscribeUrl(token: string): string {
  return `${PUBLIC_APP_ORIGIN}/unsubscribe?token=${encodeURIComponent(token)}`;
}
