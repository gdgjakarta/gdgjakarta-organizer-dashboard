interface ServiceAccountJson {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

export const FIREBASE_SERVICE_ACCOUNT_ENV = "FIREBASE_SERVICE_ACCOUNT_JSON";

const tokenCache = new Map<string, { token: string; expiresAt: number; clientEmail: string }>();

/**
 * Parses a service account JSON (raw or base64) from an environment secret.
 * Same format/fallbacks as `GA4_SERVICE_ACCOUNT_JSON` in `lib/analytics/providers/ga4.ts`.
 */
function parseServiceAccount(raw: string): ServiceAccountJson {
  const trimmed = raw.trim();
  const jsonStr = trimmed.startsWith("{") ? trimmed : Buffer.from(trimmed, "base64").toString("utf-8");
  const parsed = JSON.parse(jsonStr) as Partial<ServiceAccountJson>;
  if (!parsed.client_email || !parsed.private_key) {
    throw new Error(`${FIREBASE_SERVICE_ACCOUNT_ENV} is missing client_email or private_key.`);
  }
  return {
    client_email: parsed.client_email,
    private_key: parsed.private_key.replace(/\\n/g, "\n"),
    token_uri: parsed.token_uri || "https://oauth2.googleapis.com/token",
  };
}

export function isServiceAccountConfigured(envVar = FIREBASE_SERVICE_ACCOUNT_ENV): boolean {
  return Boolean(process.env[envVar]?.trim());
}

function base64UrlEncode(input: string | ArrayBuffer): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Mints (and caches) a Google OAuth access token for a service account via the JWT bearer grant.
 * Requests made with this token bypass Firestore security rules, so it must only be used in server routes.
 */
export async function getServiceAccountAccessToken(
  scope: string,
  envVar = FIREBASE_SERVICE_ACCOUNT_ENV,
): Promise<string> {
  const raw = process.env[envVar]?.trim();
  if (!raw) {
    throw new Error(`${envVar} is not configured.`);
  }
  const sa = parseServiceAccount(raw);

  const cacheKey = `${sa.client_email}:${scope}`;
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.clientEmail === sa.client_email && Date.now() < cached.expiresAt) {
    return cached.token;
  }

  const now = Math.floor(Date.now() / 1000);
  const tokenUri = sa.token_uri || "https://oauth2.googleapis.com/token";
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope,
      aud: tokenUri,
      iat: now,
      exp: now + 3600,
    }),
  );
  const signingInput = `${header}.${payload}`;

  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(sa.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", cryptoKey, new TextEncoder().encode(signingInput));
  const assertion = `${signingInput}.${base64UrlEncode(signature)}`;

  const res = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }).toString(),
    signal: AbortSignal.timeout(10_000),
  });

  const data = (await res.json()) as { access_token?: string; error_description?: string; error?: string };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `Google OAuth token exchange failed (${res.status})`);
  }

  tokenCache.set(cacheKey, {
    token: data.access_token,
    expiresAt: Date.now() + 50 * 60 * 1000,
    clientEmail: sa.client_email,
  });
  return data.access_token;
}
