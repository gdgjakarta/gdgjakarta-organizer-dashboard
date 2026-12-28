/**
 * Cryptographic HMAC Cookie Signing & Verification
 * Protects session role cookies from client-side tampering and privilege escalation.
 * Compatible with Edge runtime, Node.js, and browser environments.
 */

function getSecretKeyBytes(): Uint8Array {
  const secret = (process.env.SESSION_SECRET || "").trim();
  if (!secret) {
    throw new Error("SESSION_SECRET is not configured.");
  }
  return new TextEncoder().encode(secret);
}

async function getHmacCryptoKey(): Promise<CryptoKey> {
  const keyBytes = getSecretKeyBytes();
  return crypto.subtle.importKey("raw", keyBytes as unknown as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

/**
 * Signs a role string (and optional UID binding) with HMAC-SHA256.
 * Format: `<role>.<hexSignature>` or `<role>|<uid>.<hexSignature>`
 */
export async function signRoleCookie(role: string, uid?: string): Promise<string> {
  const cleanUid = uid?.trim();
  const payload = cleanUid ? `${role}|${cleanUid}` : role;
  const key = await getHmacCryptoKey();
  const data = new TextEncoder().encode(payload);
  const signatureBuffer = await crypto.subtle.sign("HMAC", key, data as unknown as BufferSource);
  const hexSignature = Array.from(new Uint8Array(signatureBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${payload}.${hexSignature}`;
}

/**
 * Verifies an HMAC-SHA256 signed role cookie value and parses any bound UID.
 * Returns `{ role, uid }` if the signature is valid, or null if forged/invalid.
 */
export async function verifyRoleCookieWithMeta(
  signedValue: string | undefined | null,
): Promise<{ role: string; uid?: string } | null> {
  if (!signedValue || typeof signedValue !== "string" || !signedValue.includes(".")) {
    return null;
  }
  const lastDotIndex = signedValue.lastIndexOf(".");
  const payload = signedValue.slice(0, lastDotIndex);
  const signatureHex = signedValue.slice(lastDotIndex + 1);

  if (!payload || !signatureHex || signatureHex.length % 2 !== 0) {
    return null;
  }

  try {
    const key = await getHmacCryptoKey();
    const data = new TextEncoder().encode(payload);
    const sigBytes = new Uint8Array(signatureHex.length / 2);
    for (let i = 0; i < signatureHex.length; i += 2) {
      const byteVal = Number.parseInt(signatureHex.substring(i, i + 2), 16);
      if (Number.isNaN(byteVal)) return null;
      sigBytes[i / 2] = byteVal;
    }
    const isValid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes as unknown as BufferSource,
      data as unknown as BufferSource,
    );
    if (!isValid) return null;

    const sep = payload.indexOf("|");
    if (sep !== -1) {
      const role = payload.slice(0, sep);
      if (!role) return null;
      const uid = payload.slice(sep + 1) || undefined;
      return { role, uid };
    }
    return { role: payload };
  } catch {
    return null;
  }
}

/**
 * Verifies an HMAC-SHA256 signed role cookie value.
 * Returns the unescaped role string if the signature is valid, or null if forged/invalid.
 */
export async function verifyRoleCookie(signedValue: string | undefined | null): Promise<string | null> {
  return (await verifyRoleCookieWithMeta(signedValue))?.role ?? null;
}
