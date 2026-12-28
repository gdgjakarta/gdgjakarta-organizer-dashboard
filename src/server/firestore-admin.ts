import { cache } from "react";

import { DEFAULT_MAINTENANCE_CONFIG, type MaintenanceConfig } from "@/config/maintenance-config";
import { buildApprovedAttendeePayload } from "@/lib/events/approved-attendee-webhook";
import { generateBundleFriendVouchers } from "@/lib/events/bundle-voucher-generator";
import { normalizeEventDoc, normalizeMerchandiseOrder, normalizeRegistrationDoc } from "@/lib/firestore/normalization";
import type {
  BundleIssuedVoucher,
  EventMerchandiseOrder,
  EventVoucher,
  FirestoreEvent,
  FirestoreRegistration,
  MerchandiseOrderStatusLog,
  PaymentTransactionItem,
  PaymentTransactionRecord,
  RefundRequest,
  RefundStatus,
  RegistrationStatus,
  RegistrationStatusLog,
} from "@/lib/firestore/types";
import { getServiceAccountAccessToken, isServiceAccountConfigured } from "@/lib/google-service-account";

/**
 * Cloud Firestore REST API configuration.
 * Using native fetch and Firestore REST eliminates Node gRPC and @grpc/proto-loader dependencies,
 * avoiding the protobufjs eval/codegen EvalError in Cloudflare Workers V8 isolates.
 */
function getFirebaseProjectId(): string {
  return process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "";
}
function getFirebaseApiKey(): string {
  return process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "";
}
function getFirestoreBaseUrl(): string {
  return `https://firestore.googleapis.com/v1/projects/${getFirebaseProjectId()}/databases/(default)/documents`;
}

/**
 * Pure utility function to strip undefined values before serializing payload.
 */
function sanitizePayload<T>(data: T): T {
  if (data === null || data === undefined) return data;
  if (Array.isArray(data)) {
    return data.filter((item) => item !== undefined).map((item) => sanitizePayload(item)) as unknown as T;
  }
  if (typeof data === "object" && !(data instanceof Date)) {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      if (value !== undefined) {
        result[key] = sanitizePayload(value);
      }
    }
    return result as T;
  }
  return data;
}

/**
 * Decodes a Firestore REST Value object into standard JavaScript primitives / objects.
 */
function decodeFirestoreValue(val: unknown): unknown {
  if (!val || typeof val !== "object") return val;
  const obj = val as Record<string, unknown>;
  if ("stringValue" in obj) return obj.stringValue;
  if ("integerValue" in obj) return Number(obj.integerValue);
  if ("doubleValue" in obj) return Number(obj.doubleValue);
  if ("booleanValue" in obj) return Boolean(obj.booleanValue);
  if ("nullValue" in obj) return null;
  if ("timestampValue" in obj) return obj.timestampValue;
  if ("mapValue" in obj) {
    const fields = (obj.mapValue as { fields?: Record<string, unknown> }).fields ?? {};
    const res: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      res[k] = decodeFirestoreValue(v);
    }
    return res;
  }
  if ("arrayValue" in obj) {
    const values = (obj.arrayValue as { values?: unknown[] }).values ?? [];
    return values.map(decodeFirestoreValue);
  }
  if ("bytesValue" in obj) return obj.bytesValue;
  if ("referenceValue" in obj) return obj.referenceValue;
  if ("geoPointValue" in obj) return obj.geoPointValue;
  return obj;
}

/**
 * Decodes a Firestore document object from the REST API into a plain JavaScript dictionary.
 */
function decodeFirestoreDoc(
  doc: { fields?: Record<string, unknown>; name?: string } | null | undefined,
): Record<string, unknown> | null {
  if (!doc?.fields) return null;
  const res: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields)) {
    res[k] = decodeFirestoreValue(v);
  }
  return res;
}

/**
 * Encodes a JavaScript value into a Firestore REST Value representation.
 */
function encodeFirestoreValue(val: unknown): Record<string, unknown> {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === "string") return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(encodeFirestoreValue) } };
  }
  if (val instanceof Date) {
    return { timestampValue: val.toISOString() };
  }
  if (typeof val === "object") {
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

/**
 * Encodes an object of field-value pairs into a Firestore REST fields map.
 */
function encodeFirestoreFields(data: Record<string, unknown>): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) {
      fields[k] = encodeFirestoreValue(v);
    }
  }
  return fields;
}

const DATASTORE_SCOPE = "https://www.googleapis.com/auth/datastore";

/**
 * Returns true when a token is a Google OAuth2 access token (e.g. `ya29.*`) rather than a Firebase JWT.
 */
export function isServiceAccessToken(token?: string): boolean {
  const trimmed = token?.trim() ?? "";
  return trimmed.startsWith("ya29.") || (trimmed.length > 0 && trimmed.split(".").length !== 3);
}

/**
 * Mints a Firestore datastore OAuth2 access token for trusted server-side operations.
 */
export async function getFirestoreServiceToken(): Promise<string> {
  return getServiceAccountAccessToken(DATASTORE_SCOPE);
}

/**
 * Checks if a 3-part JWT string is expired (or near expiration within 10s).
 * Non-JWT OAuth2 access tokens (e.g. Google service-account `ya29.*` tokens) return false.
 */
export function isJwtExpired(token: string): boolean {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const payload = JSON.parse(Buffer.from(parts[1], "base64").toString("utf-8"));
    if (typeof payload.exp === "number") {
      return payload.exp * 1000 <= Date.now() + 10_000;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Resolves Firebase Auth ID token from an explicit parameter or the HTTP-only session cookie.
 */
async function resolveAuthToken(explicitToken?: string): Promise<string | undefined> {
  if (explicitToken?.trim() && !isJwtExpired(explicitToken.trim())) {
    return explicitToken.trim();
  }
  try {
    const { cookies } = await import("next/headers");
    const cookieStore = await cookies();
    const cookieToken = cookieStore.get("auth_token")?.value;
    if (cookieToken?.trim()) {
      if (!isJwtExpired(cookieToken.trim())) {
        return cookieToken.trim();
      }
      console.warn("[Firestore REST] auth_token cookie is expired (JWT exp check). Skipping stale bearer token.");
    }
  } catch {
    // cookies() unavailable in non-request contexts
  }
  return undefined;
}

/**
 * Fetches a single document via Firestore REST API.
 */
export async function getFirestoreDoc(
  collectionName: string,
  docId: string,
  token?: string,
): Promise<Record<string, unknown> | null> {
  try {
    const url = `${getFirestoreBaseUrl()}/${collectionName}/${encodeURIComponent(docId)}?key=${getFirebaseApiKey()}`;
    const headers: Record<string, string> = { Accept: "application/json" };
    const authToken = await resolveAuthToken(token);
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const res = await fetch(url, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(6_000) : undefined,
    });
    if (res.status === 404) return null;
    if (res.status === 401 && authToken && !isServiceAccessToken(token)) {
      // The passed/cookie auth token may be expired or invalid. Retry without Authorization header for public collections.
      const retryRes = await fetch(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(6_000) : undefined,
      });
      if (retryRes.ok) {
        const data = (await retryRes.json()) as { fields?: Record<string, unknown> };
        return decodeFirestoreDoc(data);
      }
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.warn(`[Firestore REST] GET ${collectionName}/${docId} returned ${res.status}: ${errText}`);
      return null;
    }
    const data = (await res.json()) as { fields?: Record<string, unknown> };
    return decodeFirestoreDoc(data);
  } catch (err) {
    console.warn(`[Firestore REST] Failed fetching ${collectionName}/${docId}:`, err);
    return null;
  }
}

/**
 * Fetches a single document via Firestore REST API and preserves HTTP/auth failures instead of returning `null`.
 */
export async function getFirestoreDocDetailed(
  collectionName: string,
  docId: string,
  token?: string,
): Promise<{ ok: true; data: Record<string, unknown> | null } | { ok: false; status?: number; error: string }> {
  try {
    const url = `${getFirestoreBaseUrl()}/${collectionName}/${encodeURIComponent(docId)}?key=${getFirebaseApiKey()}`;
    const headers: Record<string, string> = { Accept: "application/json" };
    const authToken = await resolveAuthToken(token);
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const res = await fetch(url, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(6_000) : undefined,
    });
    if (res.status === 404) return { ok: true, data: null };
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return { ok: false, status: res.status, error: errText || `HTTP ${res.status}` };
    }
    const data = (await res.json()) as { fields?: Record<string, unknown> };
    return { ok: true, data: decodeFirestoreDoc(data) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Fetches a single document along with its server `updateTime` for atomic optimistic concurrency (SEC-1).
 */
export async function getFirestoreDocWithMeta(
  collectionName: string,
  docId: string,
  token?: string,
): Promise<{ data: Record<string, unknown> | null; updateTime: string | null }> {
  try {
    const url = `${getFirestoreBaseUrl()}/${collectionName}/${encodeURIComponent(docId)}?key=${getFirebaseApiKey()}`;
    const headers: Record<string, string> = { Accept: "application/json" };
    const authToken = await resolveAuthToken(token);
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const res = await fetch(url, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(6_000) : undefined,
    });
    if (res.status === 404) return { data: null, updateTime: null };
    if (res.status === 401 && authToken && !isServiceAccessToken(token)) {
      const retryRes = await fetch(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(6_000) : undefined,
      });
      if (retryRes.ok) {
        const raw = (await retryRes.json()) as { fields?: Record<string, unknown>; updateTime?: string };
        return { data: decodeFirestoreDoc(raw), updateTime: raw.updateTime ?? null };
      }
    }
    if (!res.ok) return { data: null, updateTime: null };
    const raw = (await res.json()) as { fields?: Record<string, unknown>; updateTime?: string };
    return { data: decodeFirestoreDoc(raw), updateTime: raw.updateTime ?? null };
  } catch (err) {
    console.warn(`[Firestore REST] Failed fetching with meta ${collectionName}/${docId}:`, err);
    return { data: null, updateTime: null };
  }
}

/**
 * Atomically patches/creates a document only if its Firestore precondition matches:
 * - `expectedUpdateTime === null` => requires `currentDocument.exists=false` (atomic create)
 * - `expectedUpdateTime` string => requires `currentDocument.updateTime=<expectedUpdateTime>` (atomic CAS)
 */
export async function commitFirestoreDocIfMatch(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>,
  expectedUpdateTime: string | null,
  merge = false,
  token?: string,
): Promise<{ ok: boolean; conflict?: boolean; status?: number; error?: string }> {
  try {
    const searchParams = new URLSearchParams();
    searchParams.set("key", getFirebaseApiKey());
    if (expectedUpdateTime === null) {
      searchParams.set("currentDocument.exists", "false");
    } else {
      searchParams.set("currentDocument.updateTime", expectedUpdateTime);
    }
    if (merge) {
      for (const k of Object.keys(data).filter((key) => data[key] !== undefined)) {
        searchParams.append("updateMask.fieldPaths", k);
      }
    }
    const url = `${getFirestoreBaseUrl()}/${collectionName}/${encodeURIComponent(docId)}?${searchParams.toString()}`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    const authToken = await resolveAuthToken(token);
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const body = JSON.stringify({ fields: encodeFirestoreFields(data) });
    let res = await fetch(url, { method: "PATCH", headers, body });
    if (res.status === 401 && authToken && !isServiceAccessToken(token)) {
      res = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body,
      });
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      const isConflict =
        res.status === 409 ||
        res.status === 412 ||
        (res.status === 400 && /FAILED_PRECONDITION|ALREADY_EXISTS/i.test(errText));
      return {
        ok: false,
        conflict: isConflict,
        status: res.status,
        error: errText || `HTTP ${res.status}`,
      };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Executes chunked Firestore REST `:commit` batch writes (up to 500 ops per request).
 */
export async function batchCommitFirestoreWrites(
  ops: Array<{ type: "set"; docPath: string; data: Record<string, unknown> } | { type: "delete"; docPath: string }>,
  token?: string,
): Promise<{ ok: boolean; error?: string }> {
  if (ops.length === 0) return { ok: true };
  try {
    const projectId = getFirebaseProjectId();
    const docRoot = `projects/${projectId}/databases/(default)/documents`;
    const url = `${getFirestoreBaseUrl()}:commit?key=${getFirebaseApiKey()}`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    const authToken = await resolveAuthToken(token);
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    const CHUNK_SIZE = 450;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const chunk = ops.slice(i, i + CHUNK_SIZE);
      const writes = chunk.map((op) =>
        op.type === "delete"
          ? { delete: `${docRoot}/${op.docPath}` }
          : {
              update: {
                name: `${docRoot}/${op.docPath}`,
                fields: encodeFirestoreFields(op.data),
              },
            },
      );
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({ writes }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        return { ok: false, error: errText || `HTTP ${res.status}` };
      }
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Patches a document via Firestore REST API with merge support and detailed error info.
 */
export async function patchFirestoreDocDetailed(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>,
  merge = true,
  token?: string,
): Promise<{ ok: boolean; status?: number; error?: string }> {
  try {
    const searchParams = new URLSearchParams();
    searchParams.set("key", getFirebaseApiKey());
    const keys = Object.keys(data).filter((k) => data[k] !== undefined);
    if (merge) {
      for (const k of keys) {
        searchParams.append("updateMask.fieldPaths", k);
      }
    }
    const url = `${getFirestoreBaseUrl()}/${collectionName}/${encodeURIComponent(docId)}?${searchParams.toString()}`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    const authToken = await resolveAuthToken(token);
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const body = JSON.stringify({ fields: encodeFirestoreFields(data) });
    const res = await fetch(url, {
      method: "PATCH",
      headers,
      body,
    });
    if (res.status === 401 && authToken && !isServiceAccessToken(token)) {
      // Retry without Authorization header if cookie token is stale/revoked on public-writable collections
      const retryRes = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body,
      });
      if (retryRes.ok) return { ok: true, status: retryRes.status };
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.warn(`[Firestore REST] PATCH ${collectionName}/${docId} returned ${res.status}: ${errText}`);
      const hint = !authToken ? " (auth_token missing or expired — please refresh login)" : "";
      return {
        ok: false,
        status: res.status,
        error: `${errText || `HTTP ${res.status}`}${hint}`.slice(0, 500),
      };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    console.warn(`[Firestore REST] Failed updating ${collectionName}/${docId}:`, err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Patches a document via Firestore REST API with merge support.
 */
export async function patchFirestoreDoc(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>,
  merge = true,
  token?: string,
): Promise<boolean> {
  const res = await patchFirestoreDocDetailed(collectionName, docId, data, merge, token);
  return res.ok;
}

/**
 * Atomically increments a numeric field via Firestore REST documents:commit fieldTransforms.
 */
export async function incrementFirestoreField(
  collectionName: string,
  docId: string,
  fieldPath: string,
  delta: number,
  token?: string,
): Promise<boolean> {
  try {
    if (!docId || docId.length > 128 || docId === "." || docId.includes("/") || docId.includes("..")) {
      return false;
    }
    if (!Number.isFinite(delta)) {
      return false;
    }
    const projectId = getFirebaseProjectId();
    const url = `${getFirestoreBaseUrl()}:commit?key=${getFirebaseApiKey()}`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    const authToken = await resolveAuthToken(token);
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const documentName = `projects/${projectId}/databases/(default)/documents/${collectionName}/${encodeURIComponent(docId)}`;
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        writes: [
          {
            transform: {
              document: documentName,
              fieldTransforms: [
                {
                  fieldPath,
                  increment: Number.isInteger(delta) ? { integerValue: String(delta) } : { doubleValue: delta },
                },
              ],
            },
          },
        ],
      }),
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(6_000) : undefined,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.warn(
        `[Firestore REST] INCREMENT ${collectionName}/${docId}.${fieldPath} returned ${res.status}: ${errText}`,
      );
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[Firestore REST] Failed incrementing ${collectionName}/${docId}.${fieldPath}:`, err);
    return false;
  }
}

/**
 * Deletes a document via Firestore REST API.
 */
export async function deleteFirestoreDoc(collectionName: string, docId: string, token?: string): Promise<boolean> {
  try {
    const url = `${getFirestoreBaseUrl()}/${collectionName}/${encodeURIComponent(docId)}?key=${getFirebaseApiKey()}`;
    const headers: Record<string, string> = { Accept: "application/json" };
    const authToken = await resolveAuthToken(token);
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const res = await fetch(url, {
      method: "DELETE",
      headers,
    });
    if (res.status === 404) return true; // Already deleted
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.warn(`[Firestore REST] DELETE ${collectionName}/${docId} returned ${res.status}: ${errText}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[Firestore REST] Failed deleting ${collectionName}/${docId}:`, err);
    return false;
  }
}

/**
 * Queries a collection using Firestore REST runQuery.
 */
async function queryRegistrationDoc(
  fieldPath: string,
  value: string,
  token?: string,
): Promise<{ id: string; data: FirestoreRegistration } | null> {
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${getFirebaseProjectId()}/databases/(default)/documents:runQuery?key=${getFirebaseApiKey()}`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    const authToken = await resolveAuthToken(token);
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const body = {
      structuredQuery: {
        from: [{ collectionId: "event_registrations" }],
        where: {
          fieldFilter: {
            field: { fieldPath },
            op: "EQUAL",
            value: { stringValue: value },
          },
        },
        limit: 1,
      },
    };
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    const items = (await res.json()) as Array<{ document?: { name?: string; fields?: Record<string, unknown> } }>;
    if (!Array.isArray(items) || items.length === 0 || !items[0]?.document) return null;
    const doc = items[0].document;
    const id = doc.name?.split("/").pop() ?? "";
    const decoded = decodeFirestoreDoc(doc);
    return decoded ? { id, data: normalizeRegistrationDoc(decoded, id) } : null;
  } catch {
    return null;
  }
}

/**
 * Queries documents from a collection via Firestore REST runQuery while preserving HTTP/error failures.
 */
export async function queryFirestoreDocsDetailed<T = Record<string, unknown>>(
  collectionId: string,
  filters?: Array<{
    fieldFilter: {
      field: { fieldPath: string };
      op: string;
      value: Record<string, unknown>;
    };
  }>,
  limit?: number,
  token?: string,
  options?: {
    selectFields?: string[];
    offset?: number;
    parentPath?: string;
  },
): Promise<{ ok: true; docs: T[] } | { ok: false; status?: number; error: string }> {
  try {
    const baseUrl = options?.parentPath ? `${getFirestoreBaseUrl()}/${options.parentPath}` : getFirestoreBaseUrl();
    const url = `${baseUrl}:runQuery?key=${getFirebaseApiKey()}`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    const authToken = await resolveAuthToken(token);
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    const structuredQuery: Record<string, unknown> = {
      from: [{ collectionId }],
    };

    if (options?.selectFields && options.selectFields.length > 0) {
      structuredQuery.select = {
        fields: options.selectFields.map((fieldPath) => ({ fieldPath })),
      };
    }

    if (filters && filters.length > 0) {
      if (filters.length === 1) {
        structuredQuery.where = filters[0];
      } else {
        structuredQuery.where = {
          compositeFilter: {
            op: "AND",
            filters,
          },
        };
      }
    }

    if (typeof options?.offset === "number" && options.offset > 0) {
      structuredQuery.offset = options.offset;
    }

    if (typeof limit === "number" && limit > 0) {
      structuredQuery.limit = limit;
    }

    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ structuredQuery }),
      cache: "no-store",
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(6_000) : undefined,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return { ok: false, status: res.status, error: errText || `HTTP ${res.status}` };
    }
    const items = (await res.json()) as Array<{ document?: { name?: string; fields?: Record<string, unknown> } }>;
    if (!Array.isArray(items)) return { ok: true, docs: [] };

    const docs: T[] = [];
    for (const item of items) {
      if (!item.document) continue;
      const id = item.document.name?.split("/").pop() ?? "";
      const decoded = decodeFirestoreDoc(item.document);
      if (decoded) {
        docs.push({ id, ...decoded } as T);
      }
    }
    return { ok: true, docs };
  } catch (err) {
    console.error(`[queryFirestoreDocsDetailed] Failed to query ${collectionId}:`, err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Queries documents from a collection using Firestore REST runQuery.
 */
export async function queryFirestoreDocs<T = Record<string, unknown>>(
  collectionId: string,
  filters?: Array<{
    fieldFilter: {
      field: { fieldPath: string };
      op: string;
      value: Record<string, unknown>;
    };
  }>,
  limit?: number,
  token?: string,
  options?: {
    selectFields?: string[];
    offset?: number;
    parentPath?: string;
  },
): Promise<T[]> {
  const res = await queryFirestoreDocsDetailed<T>(collectionId, filters, limit, token, options);
  return res.ok ? res.docs : [];
}

export interface AttendeeLookupResult {
  success: boolean;
  error?: string;
  invoiceNumber?: string;
  registrationId?: string;
  email?: string;
  fullName?: string;
  firstName?: string;
  lastName?: string;
  status?: RegistrationStatus;
  targetStatus?: "approved" | "registered" | "waiting_for_payment";
  curationMode?: boolean;
  bevyEventId?: string;
  bevyChapterId?: string;
  sessionName?: string;
  sessionCapacity?: number;
  subjectEmail?: string;
  bodyEmail?: string;
  eventName?: string;
  eventDate?: string;
  eventLocation?: string;
  eventLocationUrl?: string;
  eventHeaderEmailUrl?: string;
  checkinDeadline?: string;
  cancellationFormDeadline?: string;
  cancellationFormUrl?: string;
}

export interface UpdateRegistrationFromPaymentInput {
  invoiceNumber?: string;
  registrationId?: string;
  status?: RegistrationStatus;
  bevyAttendeeId?: number | string | null;
  attendeeCode?: string | null;
  amount?: number;
  paymentChannel?: string;
  paidAt?: string;
  errorReason?: string;
  isTeamAccess?: boolean;
  emailStatus?: "sent" | "not_sent" | "failed" | "pending";
  emailRecipient?: string;
  emailSentAt?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  issuer?: string;
  rawPayload?: Record<string, unknown>;
}

/**
 * Splits a full name into first and last name for Bevy compatibility.
 */
function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: "", lastName: "" };
  if (parts.length === 1) return { firstName: parts[0], lastName: parts[0] };
  const lastName = parts.pop() ?? "";
  const firstName = parts.join(" ");
  return { firstName, lastName };
}

/**
 * Finds an event registration document by invoice number, checking:
 * 1. Direct document ID (e.g. without "INV-" prefix or exact)
 * 2. payment_invoice_number field
 * 3. top-level invoice_number field
 */
export async function findRegistrationDoc(
  invoiceNumber: string,
  token?: string,
): Promise<{ id: string; data: FirestoreRegistration } | null> {
  const strippedId = invoiceNumber.replace(/^INV-/, "");
  try {
    const data = await getFirestoreDoc("event_registrations", strippedId, token);
    if (data) return { id: strippedId, data: normalizeRegistrationDoc(data, strippedId) };
  } catch {
    // Ignore and proceed to alternate lookup
  }

  try {
    const data = await getFirestoreDoc("event_registrations", invoiceNumber, token);
    if (data) return { id: invoiceNumber, data: normalizeRegistrationDoc(data, invoiceNumber) };
  } catch {
    // Ignore and proceed to alternate lookup
  }

  const matchPayment = await queryRegistrationDoc("payment_invoice_number", invoiceNumber, token);
  if (matchPayment) return matchPayment;

  const matchTop = await queryRegistrationDoc("invoice_number", invoiceNumber, token);
  if (matchTop) return matchTop;

  return null;
}

/**
 * Queries event_vouchers collection for all vouchers originating from a specific registration.
 */
export async function getVouchersByRegistrationIdServer(
  registrationId: string,
  token?: string,
): Promise<EventVoucher[]> {
  try {
    const url = `${getFirestoreBaseUrl()}:runQuery?key=${getFirebaseApiKey()}`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    const authToken = await resolveAuthToken(token);
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const body = {
      structuredQuery: {
        from: [{ collectionId: "event_vouchers" }],
        where: {
          fieldFilter: {
            field: { fieldPath: "source_registration_id" },
            op: "EQUAL",
            value: { stringValue: registrationId },
          },
        },
      },
    };
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    if (!res.ok) return [];
    const items = (await res.json()) as Array<{ document?: { name?: string; fields?: Record<string, unknown> } }>;
    if (!Array.isArray(items)) return [];
    const vouchers: EventVoucher[] = [];
    for (const item of items) {
      if (!item.document) continue;
      const decoded = decodeFirestoreDoc(item.document);
      if (decoded && decoded.code) {
        vouchers.push(decoded as unknown as EventVoucher);
      }
    }
    return vouchers;
  } catch (err) {
    console.warn(`[Firestore REST] Failed querying vouchers by registration ${registrationId}:`, err);
    return [];
  }
}

/**
 * Permanently deletes all bundle friend vouchers associated with a registration from event_vouchers collection.
 */
export async function deleteBundleVouchersForRegistrationServer(
  registrationId: string,
  eventId: string,
  knownVoucherCodes?: string[],
  token?: string,
): Promise<void> {
  const codesToDelete = new Set<string>();

  if (Array.isArray(knownVoucherCodes)) {
    for (const c of knownVoucherCodes) {
      if (typeof c === "string" && c.trim()) {
        codesToDelete.add(c.trim().toUpperCase());
      }
    }
  }

  // Also query event_vouchers by source_registration_id to catch all generated vouchers
  try {
    const vouchers = await getVouchersByRegistrationIdServer(registrationId, token);
    for (const v of vouchers) {
      if (v.code) {
        codesToDelete.add(v.code.trim().toUpperCase());
      }
    }
  } catch (err) {
    console.warn(
      `[deleteBundleVouchersForRegistrationServer] Failed querying vouchers for reg ${registrationId}:`,
      err,
    );
  }

  const eventIdStr = String(eventId);
  for (const code of codesToDelete) {
    try {
      const voucherDocId = `${eventIdStr}_${code}`;
      await deleteFirestoreDoc("event_vouchers", voucherDocId, token);
    } catch (err) {
      console.warn(`[deleteBundleVouchersForRegistrationServer] Failed deleting voucher ${code}:`, err);
    }
  }
}

/**
 * Executes a structured query against event_merchandise_orders collection.
 */
async function queryMerchandiseOrderDoc(
  fieldPath: string,
  value: string,
  token?: string,
): Promise<{ id: string; data: EventMerchandiseOrder } | null> {
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${getFirebaseProjectId()}/databases/(default)/documents:runQuery?key=${getFirebaseApiKey()}`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    const authToken = await resolveAuthToken(token);
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const body = {
      structuredQuery: {
        from: [{ collectionId: "event_merchandise_orders" }],
        where: {
          fieldFilter: {
            field: { fieldPath },
            op: "EQUAL",
            value: { stringValue: value },
          },
        },
        limit: 1,
      },
    };
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    const items = (await res.json()) as Array<{ document?: { name?: string; fields?: Record<string, unknown> } }>;
    if (!Array.isArray(items) || items.length === 0 || !items[0]?.document) return null;
    const doc = items[0].document;
    const id = doc.name?.split("/").pop() ?? "";
    const decoded = decodeFirestoreDoc(doc);
    return decoded ? { id, data: normalizeMerchandiseOrder(decoded, id) } : null;
  } catch {
    return null;
  }
}

/**
 * Finds an on-the-spot merchandise order document by invoice number or document ID.
 */
export async function findMerchandiseOrderDoc(
  invoiceNumber: string,
  token?: string,
): Promise<{ id: string; data: EventMerchandiseOrder } | null> {
  const strippedId = invoiceNumber.replace(/^INV-/, "");
  try {
    const data = await getFirestoreDoc("event_merchandise_orders", strippedId, token);
    if (data) return { id: strippedId, data: normalizeMerchandiseOrder(data, strippedId) };
  } catch {
    // Ignore and proceed
  }

  try {
    const data = await getFirestoreDoc("event_merchandise_orders", invoiceNumber, token);
    if (data) return { id: invoiceNumber, data: normalizeMerchandiseOrder(data, invoiceNumber) };
  } catch {
    // Ignore and proceed
  }

  const matchPaymentInvoice = await queryMerchandiseOrderDoc("payment_invoice_number", invoiceNumber, token);
  if (matchPaymentInvoice) return matchPaymentInvoice;

  const matchOrderNumber = await queryMerchandiseOrderDoc("order_number", invoiceNumber, token);
  if (matchOrderNumber) return matchOrderNumber;

  return null;
}

export interface UpdateMerchandiseOrderFromPaymentInput {
  invoiceNumber: string;
  orderId?: string;
  amount?: number;
  paymentChannel?: string;
  paidAt?: string;
  errorReason?: string;
  isTeamAccess?: boolean;
  emailStatus?: "sent" | "not_sent" | "failed" | "pending";
  emailRecipient?: string;
  emailSentAt?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  issuer?: string;
  rawPayload?: Record<string, unknown>;
}

/**
 * Reconciles an on-the-spot merchandise order upon payment confirmation.
 * Marks payment as 'paid' while keeping collection status manual.
 */
export async function updateMerchandiseOrderFromPayment(
  input: UpdateMerchandiseOrderFromPaymentInput,
  token?: string,
): Promise<{ success: boolean; error?: string; order?: EventMerchandiseOrder }> {
  const invoiceNumber = (input.invoiceNumber || "").trim();
  const orderId = (input.orderId || "").trim();
  if (!invoiceNumber && !orderId) {
    return { success: false, error: "invoiceNumber or orderId is required." };
  }

  let targetDoc: { id: string; data: EventMerchandiseOrder } | null = null;
  if (orderId) {
    const directDoc = await getFirestoreDoc("event_merchandise_orders", orderId, token);
    if (directDoc) {
      targetDoc = { id: orderId, data: normalizeMerchandiseOrder(directDoc, orderId) };
    }
  }

  if (!targetDoc && invoiceNumber) {
    targetDoc = await findMerchandiseOrderDoc(invoiceNumber, token);
  }

  if (!targetDoc) {
    return { success: false, error: `Merchandise order with invoice "${invoiceNumber || orderId}" not found.` };
  }

  const orderData = targetDoc.data;
  const now = new Date().toISOString();
  const isFailed = Boolean(input.errorReason);
  const nextPaymentStatus = isFailed ? "failed" : "paid";

  const existingLogs = Array.isArray(orderData.status_logs) ? orderData.status_logs : [];
  const logEntry: MerchandiseOrderStatusLog = {
    id: `log_${Date.now()}_doku`,
    action: isFailed ? "payment_failed" : "payment_confirmed",
    timestamp: now,
    actor_id: input.isTeamAccess ? "organizer_doku_check" : "doku_automation",
    actor_name: "DOKU Payment Gateway",
    notes: isFailed
      ? `Payment notification: ${input.errorReason}`
      : `Payment confirmed via ${input.paymentChannel || "QRIS"} (${invoiceNumber || targetDoc.id}).`,
  };

  const resolvedEmailSentAt = input.emailSentAt || (input.emailStatus === "sent" ? now : undefined);
  const updatePayload = sanitizePayload<Record<string, unknown>>({
    payment_status: nextPaymentStatus,
    ...(isFailed ? {} : { paid_at: input.paidAt || now }),
    ...(input.paymentChannel ? { payment_channel: input.paymentChannel } : {}),
    ...(invoiceNumber ? { payment_invoice_number: invoiceNumber } : {}),
    ...(input.emailStatus ? { payment_email_status: input.emailStatus } : {}),
    ...(input.emailRecipient ? { payment_email_recipient: input.emailRecipient } : {}),
    ...(resolvedEmailSentAt ? { payment_email_sent_at: resolvedEmailSentAt } : {}),
    updated_at: now,
    status_logs: [...existingLogs, logEntry],
  });

  const patchSuccess = await patchFirestoreDoc("event_merchandise_orders", targetDoc.id, updatePayload, true, token);
  if (!patchSuccess) {
    return { success: false, error: "Failed to patch merchandise order document." };
  }

  return {
    success: true,
    order: {
      ...orderData,
      payment_status: nextPaymentStatus,
      paid_at: isFailed ? orderData.paid_at : input.paidAt || now,
      payment_channel: input.paymentChannel || orderData.payment_channel,
      status_logs: [...existingLogs, logEntry],
      updated_at: now,
    },
  };
}

/**
 * Looks up an event registration in Firestore using the unique invoiceNumber.
 * Resolves event metadata and constructs the ApprovedAttendeeWebhookPayload.
 */
export async function getAttendeeByInvoiceNumber(
  rawInvoiceNumber: string,
  token?: string,
): Promise<AttendeeLookupResult> {
  const invoiceNumber = (rawInvoiceNumber || "").trim();
  if (!invoiceNumber) {
    return { success: false, error: "invoiceNumber parameter is required." };
  }

  const targetDoc = await findRegistrationDoc(invoiceNumber, token);
  if (!targetDoc) {
    return { success: false, error: `Registration with invoice number "${invoiceNumber}" was not found.` };
  }

  const regData = targetDoc.data;

  // Hydrate associated event document
  let eventData: FirestoreEvent | undefined;
  if (regData.event_id) {
    try {
      const ev = await getFirestoreEventByIdServer(String(regData.event_id));
      if (ev) eventData = ev;
    } catch (err) {
      console.warn(`[getAttendeeByInvoiceNumber] Could not fetch event ${regData.event_id}:`, err);
    }
  }

  // If this attendee bought a bundle and vouchers haven't been generated yet, generate them now before constructing email
  if (
    (regData.bundle_id || regData.bundle_name) &&
    eventData?.bundles &&
    (!Array.isArray(regData.bundle_vouchers) || regData.bundle_vouchers.length === 0)
  ) {
    const matchingBundle = eventData.bundles.find(
      (b) =>
        (regData.bundle_id && b.id === regData.bundle_id) ||
        (regData.bundle_name && b.name.toLowerCase() === regData.bundle_name.toLowerCase()),
    );
    if (matchingBundle && (matchingBundle.ticket_quantity ?? 1) > 1 && matchingBundle.generate_vouchers !== false) {
      try {
        const matchingTicketTier = eventData.tickets?.find((t) => t.id === matchingBundle.ticket_id);
        const generated = generateBundleFriendVouchers({
          bundle: matchingBundle,
          buyerRegistrationId: targetDoc.id,
          buyerMemberId: regData.member_id,
          buyerName: regData.member_name || "Bundle Purchaser",
          buyerEmail: regData.member_email,
          ticketTier: matchingTicketTier,
          eventStartDate: eventData.start_date,
        });

        regData.bundle_vouchers = generated.registrationVouchers;
        const now = new Date().toISOString();

        await patchFirestoreDoc(
          "event_registrations",
          targetDoc.id,
          {
            bundle_vouchers: generated.registrationVouchers,
            updated_at: now,
          },
          true,
          token,
        );

        for (const fv of generated.newEventVouchers) {
          const cleanCode = fv.code.trim().toUpperCase();
          const voucherDocId = `${String(regData.event_id)}_${cleanCode}`;
          await patchFirestoreDoc(
            "event_vouchers",
            voucherDocId,
            fv as unknown as Record<string, unknown>,
            true,
            token,
          );
        }
      } catch (bundleErr) {
        console.warn("[getAttendeeByInvoiceNumber] Error auto-generating bundle vouchers:", bundleErr);
      }
    }
  }

  const isCurated = eventData?.requires_approval === true || eventData?.curation_mode === true;
  const targetStatus: "approved" | "registered" = isCurated ? "approved" : "registered";

  const approvedPayload = buildApprovedAttendeePayload(regData, eventData);
  const { firstName, lastName } = splitName(approvedPayload.fullName);

  return {
    success: true,
    invoiceNumber,
    registrationId: regData.id,
    email: approvedPayload.email,
    fullName: approvedPayload.fullName,
    firstName,
    lastName,
    status: regData.status,
    targetStatus,
    curationMode: isCurated,
    bevyEventId: approvedPayload.bevyEventId,
    bevyChapterId: approvedPayload.bevyChapterId,
    sessionName: approvedPayload.sessionName,
    sessionCapacity: approvedPayload.sessionCapacity,
    subjectEmail: approvedPayload.subjectEmail,
    bodyEmail: approvedPayload.bodyEmail,
    eventName: approvedPayload.eventName,
    eventDate: approvedPayload.bevyEventDate,
    eventLocation: approvedPayload.bevyEventLocation,
    eventLocationUrl: approvedPayload.bevyEventLocationUrl,
    eventHeaderEmailUrl: approvedPayload.eventHeaderEmailUrl,
    checkinDeadline: approvedPayload.checkinDeadline,
  };
}

/**
 * Reconciles payment notification: updates registration status, sets attendee code & Bevy ID,
 * marks payment as PAID, and increments event counters.
 */
export async function updateRegistrationFromPayment(input: UpdateRegistrationFromPaymentInput, token?: string) {
  const invoiceNumber = (input.invoiceNumber || "").trim();
  const registrationId = (input.registrationId || "").trim();
  if (!invoiceNumber && !registrationId) {
    return { success: false, error: "invoiceNumber or registrationId is required." };
  }

  let targetDoc: { id: string; data: FirestoreRegistration } | null = null;
  if (registrationId) {
    const directDoc = await getFirestoreDoc("event_registrations", registrationId, token);
    if (directDoc) {
      targetDoc = {
        id: registrationId,
        data: normalizeRegistrationDoc(directDoc, registrationId),
      };
    }
  }

  if (!targetDoc && invoiceNumber) {
    targetDoc = await findRegistrationDoc(invoiceNumber, token);
  }

  if (!targetDoc) {
    return {
      success: false,
      error: `Registration with invoice number "${invoiceNumber || registrationId}" was not found.`,
    };
  }

  const regData = targetDoc.data;
  const eventIdStr = String(regData.event_id);

  const currentStatus = (regData.status ? String(regData.status) : "").toLowerCase().trim();
  const terminalStatuses = ["cancelled", "canceled", "rejected", "refunded"];
  if (terminalStatuses.includes(currentStatus)) {
    console.warn(
      `[updateRegistrationFromPayment] Refusing to overwrite terminal status "${regData.status}" on registration ${targetDoc.id}`,
    );
    return {
      success: false,
      error: `Registration is in terminal status "${regData.status}". Cannot overwrite via payment status check.`,
    };
  }

  const resolvedStatus: RegistrationStatus =
    input.status ?? (input.errorReason ? ("failed" as const) : ("paid_and_registered" as const));
  const now = new Date().toISOString();
  const existingLogs = Array.isArray(regData.status_logs) ? regData.status_logs : [];

  const statusChanged = regData.status !== resolvedStatus;
  const hasPaidLog = existingLogs.some((l) => l.status === "paid_and_registered");
  const shouldAddLog = statusChanged || (resolvedStatus === "paid_and_registered" && !hasPaidLog);

  let statusLogs = existingLogs;
  let logEntry: RegistrationStatusLog | undefined;

  if (shouldAddLog) {
    logEntry = {
      id: `log_${Date.now()}_doku`,
      status: resolvedStatus,
      previous_status: regData.status,
      changed_at: now,
      changed_by_id: input.isTeamAccess ? "organizer_doku_check" : "doku_automation",
      changed_by_name: "DOKU Payment Gateway",
      notes: input.errorReason
        ? `Payment notification: ${input.errorReason}`
        : `Payment confirmed via ${input.paymentChannel || "QRIS"} (${invoiceNumber || targetDoc.id}). Status: ${resolvedStatus}.`,
    };
    statusLogs = [...existingLogs, logEntry];
  }

  const isTeam = input.isTeamAccess ?? false;

  const resolvedRegEmailSentAt = input.emailSentAt || (input.emailStatus === "sent" ? now : undefined);
  const updatePayload = sanitizePayload<Record<string, unknown>>({
    status: resolvedStatus,
    payment_status: input.errorReason ? "failed" : "paid",
    ...(invoiceNumber ? { payment_invoice_number: invoiceNumber } : {}),
    ...(input.amount !== undefined ? { payment_amount: input.amount } : {}),
    ...(input.paymentChannel ? { payment_channel: input.paymentChannel } : {}),
    ...(input.paidAt ? { paid_at: input.paidAt } : { paid_at: now }),
    ...(input.emailStatus ? { payment_email_status: input.emailStatus } : {}),
    ...(input.emailRecipient ? { payment_email_recipient: input.emailRecipient } : {}),
    ...(resolvedRegEmailSentAt ? { payment_email_sent_at: resolvedRegEmailSentAt } : {}),
    ...(isTeam
      ? {
          reviewed_at: now,
          reviewed_by_name: "DOKU Payment Gateway",
          ...(input.bevyAttendeeId ? { bevy_attendee_id: input.bevyAttendeeId } : {}),
          ...(input.attendeeCode ? { attendee_code: input.attendeeCode } : {}),
        }
      : {}),
    answers: {
      ...(regData.answers ?? {}),
      ...(invoiceNumber ? { invoice_number: invoiceNumber } : {}),
      payment_status: input.errorReason ? "FAILED" : "PAID",
      ...(input.paymentChannel ? { payment_channel: input.paymentChannel } : {}),
      ...(input.paidAt ? { paid_at: input.paidAt } : { paid_at: now }),
      ...(input.amount !== undefined ? { payment_amount: input.amount } : {}),
      ...(input.errorReason ? { error_reason: input.errorReason } : {}),
    },
    status_logs: statusLogs,
    updated_at: now,
  });

  await patchFirestoreDoc("event_registrations", targetDoc.id, updatePayload, true, token);

  const isNowApproved =
    resolvedStatus === "approved" || resolvedStatus === "paid_and_registered" || resolvedStatus === "registered";
  const wasApproved =
    regData.status === "approved" || regData.status === "paid_and_registered" || regData.status === "registered";

  let resolvedEventTitle = regData.event_title;
  if (
    isNowApproved &&
    (!wasApproved || !Array.isArray(regData.bundle_vouchers) || regData.bundle_vouchers.length === 0)
  ) {
    try {
      const evData = await getFirestoreEventByIdServer(eventIdStr);
      if (evData?.title) {
        resolvedEventTitle = evData.title;
      }

      // Handle bundle friend voucher generation upon confirmed payment/approval
      let vouchersToIssue: BundleIssuedVoucher[] = Array.isArray(regData.bundle_vouchers)
        ? [...regData.bundle_vouchers]
        : [];

      if ((regData.bundle_id || regData.bundle_name) && evData?.bundles) {
        const matchingBundle = evData.bundles.find(
          (b) =>
            (regData.bundle_id && b.id === regData.bundle_id) ||
            (regData.bundle_name && b.name.toLowerCase() === regData.bundle_name.toLowerCase()),
        );
        if (matchingBundle && (matchingBundle.ticket_quantity ?? 1) > 1 && matchingBundle.generate_vouchers !== false) {
          // If vouchers were not generated during initial registration (e.g. waiting_for_payment), generate now
          if (vouchersToIssue.length === 0) {
            const matchingTicketTier = evData.tickets?.find((t) => t.id === matchingBundle.ticket_id);
            const generated = generateBundleFriendVouchers({
              bundle: matchingBundle,
              buyerRegistrationId: targetDoc.id,
              buyerMemberId: regData.member_id,
              buyerName: regData.member_name || "Bundle Purchaser",
              buyerEmail: regData.member_email,
              ticketTier: matchingTicketTier,
              eventStartDate: evData.start_date,
            });

            vouchersToIssue = generated.registrationVouchers;

            // Persist the generated bundle vouchers on the purchaser's registration doc
            await patchFirestoreDoc(
              "event_registrations",
              targetDoc.id,
              {
                bundle_vouchers: generated.registrationVouchers,
                updated_at: now,
              },
              true,
              token,
            );

            // Persist new friend vouchers to event_vouchers collection
            for (const fv of generated.newEventVouchers) {
              const cleanCode = fv.code.trim().toUpperCase();
              const voucherDocId = `${eventIdStr}_${cleanCode}`;
              await patchFirestoreDoc(
                "event_vouchers",
                voucherDocId,
                fv as unknown as Record<string, unknown>,
                true,
                token,
              );
            }
          }
        }
      }

      // If vouchers already existed on regData, ensure they are synced to event_vouchers
      if (
        regData.bundle_id &&
        vouchersToIssue.length > 0 &&
        Array.isArray(regData.bundle_vouchers) &&
        regData.bundle_vouchers.length > 0
      ) {
        for (const bv of vouchersToIssue) {
          const cleanCode = bv.code.trim().toUpperCase();
          const voucherDocId = `${eventIdStr}_${cleanCode}`;
          const friendVoucherPayload = {
            id: bv.voucher_id,
            event_id: eventIdStr,
            code: cleanCode,
            description: `100% Ticket Pass sponsored by ${regData.member_name || "Friend"}`,
            discount_type: "percentage",
            discount_value: 100,
            applies_to: "ticket",
            usage_limit: 1,
            times_used: 0,
            min_spend: null,
            max_discount: null,
            start_date: now,
            end_date: evData?.start_date ?? null,
            status: "active",
            source_bundle_id: regData.bundle_id,
            source_registration_id: targetDoc.id,
            purchaser_member_id: regData.member_id,
            purchaser_name: regData.member_name,
            purchaser_email: regData.member_email,
            created_at: now,
            updated_at: now,
          };

          await patchFirestoreDoc("event_vouchers", voucherDocId, friendVoucherPayload, true, token);
        }
      }

      if (!wasApproved) {
        await incrementFirestoreField("events", eventIdStr, "total_approved", 1, token);
      }
    } catch (countErr) {
      console.warn("[updateRegistrationFromPayment] Failed to update event / bundle vouchers:", countErr);
    }
  }

  // Settle deferred referral atomically when transitioning to paid_and_registered
  if (
    resolvedStatus === "paid_and_registered" &&
    regData.status !== "paid_and_registered" &&
    regData.referrer_member_id &&
    regData.member_id
  ) {
    try {
      const refereeId = String(regData.member_id).trim();
      const referrerId = String(regData.referrer_member_id).trim();
      if (refereeId && referrerId && refereeId !== referrerId) {
        const referralToken = isServiceAccessToken(token)
          ? token
          : isServiceAccountConfigured()
            ? await getFirestoreServiceToken()
            : token;
        const redemptionId = `${refereeId}_${targetDoc.id}`;
        const existingRedemption = await getFirestoreDoc("referral_redemptions", redemptionId, referralToken);
        if (!existingRedemption) {
          const { data: refereeDoc, updateTime: refereeUpdateTime } = await getFirestoreDocWithMeta(
            "members",
            refereeId,
            referralToken,
          );
          if (refereeDoc && refereeUpdateTime && refereeDoc.has_used_referral !== true) {
            const casRes = await commitFirestoreDocIfMatch(
              "members",
              refereeId,
              {
                has_used_referral: true,
                ...(regData.referral_code ? { referred_by_code: regData.referral_code } : {}),
                updated_at: now,
              },
              refereeUpdateTime,
              true,
              referralToken,
            );
            if (casRes.ok) {
              const rawPoints = (regData as unknown as Record<string, unknown>).referral_points_awarded;
              const pointsAwarded = typeof rawPoints === "number" && rawPoints > 0 ? rawPoints : 10;
              // Intentionally omit referrer_email and referee_email to avoid persisting PII in referral_redemptions
              const redemptionPayload = sanitizePayload<Record<string, unknown>>({
                id: redemptionId,
                referrer_id: referrerId,
                referrer_name: regData.referrer_name || "",
                referrer_code: regData.referral_code || "",
                referee_id: refereeId,
                referee_name: regData.member_name || "Applicant",
                event_id: eventIdStr,
                event_title: resolvedEventTitle || "GDG Event",
                ticket_id: regData.ticket_id ?? undefined,
                ticket_name: regData.ticket_name ?? undefined,
                ticket_type: regData.ticket_type ?? "paid",
                ticket_price: regData.ticket_price ?? regData.payment_amount ?? 0,
                discount_type: regData.referral_discount_type ?? undefined,
                discount_percentage: regData.referral_discount_percent ?? 0,
                discount_amount: regData.referral_discount_amount ?? 0,
                points_awarded: pointsAwarded,
                created_at: now,
              });
              const createRes = await commitFirestoreDocIfMatch(
                "referral_redemptions",
                redemptionId,
                redemptionPayload,
                null,
                false,
                referralToken,
              );
              if (createRes.ok) {
                await Promise.all([
                  incrementFirestoreField("members", referrerId, "referral_points", pointsAwarded, referralToken),
                  incrementFirestoreField("members", referrerId, "referrals_count", 1, referralToken),
                  patchFirestoreDoc("members", referrerId, { updated_at: now }, true, referralToken),
                ]);
              }
            }
          }
        }
      }
    } catch (refErr) {
      console.warn("[updateRegistrationFromPayment] Failed settling deferred referral:", refErr);
    }
  }

  return {
    success: true,
    registrationId: targetDoc.id,
    status: resolvedStatus,
    message: `Registration successfully updated to ${resolvedStatus}`,
    statusLogs,
    logEntry,
  };
}

/**
 * Loads an event from Firestore on the server (Node/RSC/Cloudflare Worker) via native REST.
 */
export const getFirestoreEventByIdServer = cache(async (eventId: string): Promise<FirestoreEvent | null> => {
  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const data = await getFirestoreDoc("events", String(eventId), serviceToken);
    let fsEvent: FirestoreEvent | null = null;
    if (data) {
      const normalized = normalizeEventDoc(data, String(eventId));
      if (normalized && "vouchers" in normalized) {
        const { vouchers: _stripped, ...safe } = normalized;
        fsEvent = safe as FirestoreEvent;
      } else {
        fsEvent = normalized;
      }
    }

    // If Firestore document exists and already has rich upstream details (title, start_date, venue), return it directly
    if (fsEvent && fsEvent.title && fsEvent.start_date && (fsEvent.venue || fsEvent.is_virtual)) {
      return fsEvent;
    }

    // Otherwise (or if Firestore only contains dashboard settings like speaker_config), enrich with upstream Bevy event details
    try {
      const { getBevyEventById, resolveEventAudience } = await import("@/lib/bevy/client");
      const bevyEv = await getBevyEventById(eventId);
      if (bevyEv) {
        const { audienceType, isVirtual } = resolveEventAudience(bevyEv.audience_type, bevyEv.is_virtual_event);
        const pictureUrl =
          bevyEv.picture?.url ??
          bevyEv.picture?.thumbnail_url ??
          bevyEv.cropped_picture_url ??
          bevyEv.banner?.url ??
          bevyEv.banner?.thumbnail_url ??
          bevyEv.cropped_banner_url ??
          (bevyEv as unknown as { picture_url?: string }).picture_url ??
          undefined;
        const bannerUrl =
          bevyEv.banner?.url ??
          bevyEv.banner?.thumbnail_url ??
          bevyEv.cropped_banner_url ??
          bevyEv.picture?.url ??
          bevyEv.picture?.thumbnail_url ??
          bevyEv.cropped_picture_url ??
          (bevyEv as unknown as { banner_url?: string }).banner_url ??
          undefined;

        const venueObj =
          bevyEv.venue_name || bevyEv.venue_address || bevyEv.venue_city || bevyEv.venue_zip_code
            ? {
                name: bevyEv.venue_name,
                address: bevyEv.venue_address,
                city: bevyEv.venue_city,
                state: bevyEv.venue_state,
                zip_code: bevyEv.venue_zip_code,
                country: bevyEv.venue_country,
                latitude: bevyEv.venue_latitude,
                longitude: bevyEv.venue_longitude,
              }
            : undefined;

        const baseEvent: FirestoreEvent = {
          id: String(bevyEv.id),
          title: bevyEv.title,
          description: bevyEv.description ?? undefined,
          description_short: bevyEv.description_short ?? undefined,
          status: (bevyEv.status as FirestoreEvent["status"]) ?? "Published",
          start_date: bevyEv.start_date,
          end_date: bevyEv.end_date,
          picture_url: pictureUrl,
          banner_url: bannerUrl,
          picture: bevyEv.picture,
          banner: bevyEv.banner,
          cropped_picture_url: bevyEv.cropped_picture_url,
          cropped_banner_url: bevyEv.cropped_banner_url,
          event_type_title: bevyEv.event_type_title ?? "Standard Event",
          audience_type: audienceType,
          is_virtual: isVirtual,
          virtual_event_type: bevyEv.virtual_event_type ?? undefined,
          attendee_virtual_venue_link: bevyEv.attendee_virtual_venue_link ?? undefined,
          join_virtual_event_url: bevyEv.join_virtual_event_url ?? undefined,
          venue: venueObj,
          url: bevyEv.url ?? undefined,
          static_url: bevyEv.static_url ?? undefined,
          tags: bevyEv.tags ?? [],
          requires_approval: false,
          registration_status: "Closed",
          custom_questions: [],
          total_registrations: bevyEv.total_attendees ?? 0,
          total_approved: bevyEv.total_attendees ?? 0,
          total_checked_in: bevyEv.checkin_count ?? 0,
          is_hidden: Boolean(bevyEv.is_hidden ?? (bevyEv as { hidden?: boolean }).hidden),
          is_test: Boolean(bevyEv.is_test),
          agenda: bevyEv.agenda,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        const merged: FirestoreEvent = {
          ...baseEvent,
          ...(fsEvent ?? {}),
          // Ensure core Bevy details populate if missing or empty in Firestore doc
          title: fsEvent?.title || baseEvent.title,
          start_date: fsEvent?.start_date || baseEvent.start_date,
          end_date: fsEvent?.end_date || baseEvent.end_date,
          venue: fsEvent?.venue || baseEvent.venue,
          picture_url: fsEvent?.picture_url || baseEvent.picture_url,
          banner_url: fsEvent?.banner_url || baseEvent.banner_url,
          status: fsEvent?.status || baseEvent.status,
        };
        return merged;
      }
    } catch (bevyErr) {
      console.warn(`[Firestore Server] getFirestoreEventByIdServer Bevy fallback error for ${eventId}:`, bevyErr);
    }

    return fsEvent;
  } catch (err) {
    console.error(`[Firestore Server] getFirestoreEventByIdServer error for ${eventId}:`, err);
    return null;
  }
});

/**
 * Updates an event's short link properties in Firestore on the server via native REST.
 */
export async function updateFirestoreEventShortLinksServer(
  eventId: string,
  links: {
    liveShortURL?: string;
    liveShortPath?: string;
    bevyShortURL?: string;
    bevyShortPath?: string;
  },
): Promise<void> {
  try {
    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (links.liveShortURL) {
      payload.short_url = links.liveShortURL;
      payload.live_short_url = links.liveShortURL;
    }
    if (links.liveShortPath) {
      payload.live_short_path = links.liveShortPath;
    }
    if (links.bevyShortURL) {
      payload.bevy_short_url = links.bevyShortURL;
    }
    if (links.bevyShortPath) {
      payload.bevy_short_path = links.bevyShortPath;
    }
    await patchFirestoreDoc("events", String(eventId), payload, true);
  } catch (err) {
    console.warn(`[Firestore Server] updateFirestoreEventShortLinksServer error for ${eventId}:`, err);
  }
}

/**
 * Loads maintenance settings from Firestore on the server (Node/RSC/Cloudflare Worker) via native REST.
 */
export async function getMaintenanceConfigServer(): Promise<MaintenanceConfig> {
  try {
    const data = await getFirestoreDoc("system_settings", "maintenance");
    if (!data) return DEFAULT_MAINTENANCE_CONFIG;
    return { ...DEFAULT_MAINTENANCE_CONFIG, ...(data as Partial<MaintenanceConfig>) };
  } catch (err) {
    console.error("[Firestore Server] getMaintenanceConfigServer error:", err);
    return DEFAULT_MAINTENANCE_CONFIG;
  }
}

/**
 * Saves maintenance settings to Firestore on the server.
 * Note: Firestore Security Rules require Organizer authentication (request.auth).
 * Since server REST runs without client user session, writes should
 * be dispatched via saveMaintenanceConfigDoc in `@/lib/firestore/client` from an authenticated client.
 */
export async function saveMaintenanceConfigServer(config: Partial<MaintenanceConfig>): Promise<void> {
  try {
    const payload = sanitizePayload({
      ...config,
      updatedAt: new Date().toISOString(),
    });
    await patchFirestoreDoc("system_settings", "maintenance", payload as Record<string, unknown>, true);
  } catch (err) {
    console.warn(
      "[Firestore Server] saveMaintenanceConfigServer warning (write should be performed via client SDK with auth session):",
      err,
    );
  }
}

/**
 * Updates refund request status on the server using Firestore REST API.
 * Ensures status is updated to 'canceled' and payment_status to 'refunded' upon refund completion.
 */
export async function updateRefundStatusServer(
  registrationId: string,
  status: RefundStatus,
  details?: Partial<RefundRequest>,
  reviewer?: { id: string; name: string; email?: string },
  token?: string,
): Promise<boolean> {
  try {
    const rawDoc = await getFirestoreDoc("event_registrations", registrationId, token);
    if (!rawDoc) {
      console.warn(`[updateRefundStatusServer] Registration ${registrationId} not found`);
      return false;
    }
    const existing = rawDoc as unknown as FirestoreRegistration;
    const existingRequest = existing.refund_request;
    if (!existingRequest) {
      console.warn(`[updateRefundStatusServer] Registration ${registrationId} has no active refund request`);
      return false;
    }

    const now = new Date().toISOString();
    const mergedRequest: RefundRequest = {
      ...existingRequest,
      ...(details ?? {}),
      status,
      updated_at: now,
    };

    const updatePayload: Record<string, unknown> = {
      refund_request: mergedRequest,
      updated_at: now,
    };

    if (status === "refund_completed") {
      updatePayload.payment_status = "refunded";

      const isMerchRefund = mergedRequest.refund_type === "merchandise";
      if (isMerchRefund) {
        updatePayload.is_merchandise_refunded = true;
        // If attendee actually attended, do NOT overwrite their status to canceled
        if (existing.status !== "attended") {
          updatePayload.status = "canceled";
        }
      } else {
        updatePayload.status = "canceled";
      }

      const vCode = existing.voucher_code?.trim().toUpperCase();
      const wasAlreadyVoid =
        existing.status === "rejected" || existing.status === "canceled" || existing.status === "cancelled";
      if (vCode && !wasAlreadyVoid && existing.event_id) {
        try {
          const vDocId = `${existing.event_id}_${vCode}`;
          const rawVoucher = await getFirestoreDoc("event_vouchers", vDocId, token);
          if (rawVoucher) {
            const currentTimes = typeof rawVoucher.times_used === "number" ? rawVoucher.times_used : 1;
            const newTimes = Math.max(0, currentTimes - 1);
            await patchFirestoreDoc("event_vouchers", vDocId, { times_used: newTimes, updated_at: now }, true, token);
          }
        } catch (vErr) {
          console.warn("[updateRefundStatusServer] Failed to decrement voucher times_used:", vErr);
        }
      }
    }

    const existingLogs = Array.isArray(existing.status_logs) ? existing.status_logs : [];
    let logStatus = existing.status;
    if (status === "refund_completed") {
      logStatus =
        mergedRequest.refund_type === "merchandise" && existing.status === "attended" ? "attended" : "canceled";
    }

    const logEntry: RegistrationStatusLog = {
      id: `log_${Date.now()}_refund_${status}`,
      status: logStatus,
      changed_at: now,
      changed_by_id: reviewer?.id ?? details?.completed_by_id ?? details?.rejected_by_id ?? "organizer",
      changed_by_name: reviewer?.name ?? details?.completed_by_name ?? details?.rejected_by_name ?? "Organizer",
      changed_by_email: reviewer?.email ?? details?.completed_by_email ?? details?.rejected_by_email,
      notes: (() => {
        if (status === "refund_completed") {
          return mergedRequest.refund_type === "merchandise"
            ? `Merchandise refund completed. Proof uploaded by ${reviewer?.name ?? "organizer"}.`
            : `Refund completed. Proof uploaded by ${reviewer?.name ?? "organizer"}.`;
        }
        if (status === "rejected") {
          return `Refund rejected: ${details?.rejection_reason ?? "No reason specified"}`;
        }
        return "Refund request resubmitted.";
      })(),
    };
    updatePayload.status_logs = [...existingLogs, logEntry];

    return await patchFirestoreDoc("event_registrations", registrationId, sanitizePayload(updatePayload), true, token);
  } catch (err) {
    console.error(`[updateRefundStatusServer] Error updating refund status for ${registrationId}:`, err);
    return false;
  }
}

/**
 * Persists or updates a payment transaction record in Firestore collection 'payment_transactions'.
 */
export async function recordPaymentTransaction(
  record: Partial<PaymentTransactionRecord> & { invoice_number: string },
  token?: string,
): Promise<{ success: boolean; error?: string; id?: string }> {
  try {
    const invoiceNumber = record.invoice_number.trim();
    if (!invoiceNumber) {
      return { success: false, error: "invoice_number is required" };
    }

    const now = new Date().toISOString();
    const docId = invoiceNumber;

    const resolvedToken = token ?? (isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined);
    const existingDecoded = await getFirestoreDoc("payment_transactions", docId, resolvedToken);

    const payload: PaymentTransactionRecord = {
      id: docId,
      invoice_number: invoiceNumber,
      customer_name: (
        record.customer_name ||
        (existingDecoded?.customer_name as string) ||
        "Anonymous Customer"
      ).trim(),
      customer_email: (record.customer_email || (existingDecoded?.customer_email as string) || "").trim(),
      customer_phone: record.customer_phone ?? (existingDecoded?.customer_phone as string | null) ?? null,
      amount: typeof record.amount === "number" ? record.amount : Number(existingDecoded?.amount) || 0,
      issuer: record.issuer ?? (existingDecoded?.issuer as string | null) ?? "QRIS",
      payment_channel: record.payment_channel ?? (existingDecoded?.payment_channel as string | null) ?? "QRIS",
      payment_status: record.payment_status || (existingDecoded?.payment_status as string) || "paid",
      email_status:
        record.email_status || (existingDecoded?.email_status as "sent" | "not_sent" | "failed" | "pending") || "sent",
      email_recipient:
        record.email_recipient ?? (existingDecoded?.email_recipient as string | null) ?? "payment@gdgjakarta.org",
      email_sent_at:
        record.email_sent_at ??
        (existingDecoded?.email_sent_at as string | null) ??
        (record.email_status === "sent" ? now : null),
      transaction_date: record.transaction_date || (existingDecoded?.transaction_date as string) || now,
      source_type:
        record.source_type ||
        (existingDecoded?.source_type as "registration" | "merchandise_order" | "direct_webhook") ||
        "direct_webhook",
      event_id: record.event_id ?? (existingDecoded?.event_id as string | null) ?? null,
      event_title: record.event_title ?? (existingDecoded?.event_title as string | null) ?? null,
      registration_id: record.registration_id ?? (existingDecoded?.registration_id as string | null) ?? null,
      order_id: record.order_id ?? (existingDecoded?.order_id as string | null) ?? null,
      items: record.items ?? (existingDecoded?.items as PaymentTransactionItem[] | undefined) ?? [],
      terminal_id: record.terminal_id ?? (existingDecoded?.terminal_id as string | null) ?? null,
      approval_code: record.approval_code ?? (existingDecoded?.approval_code as string | null) ?? null,
      raw_payload: record.raw_payload ?? (existingDecoded?.raw_payload as Record<string, unknown> | null) ?? null,
      created_at: (existingDecoded?.created_at as string) || now,
      updated_at: now,
    };

    await patchFirestoreDoc(
      "payment_transactions",
      docId,
      sanitizePayload(payload as unknown as Record<string, unknown>),
      true,
      resolvedToken,
    );
    return { success: true, id: docId };
  } catch (err) {
    console.error("[recordPaymentTransaction] Error:", err);
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Loads all payment transactions for the organizer dashboard from 'payment_transactions',
 * automatically combining historical registration & order payments that have invoice numbers.
 */
export async function getPaymentTransactionsServer(token?: string): Promise<PaymentTransactionRecord[]> {
  try {
    const txDocs = await queryFirestoreDocs<PaymentTransactionRecord>("payment_transactions", undefined, 500, token);
    const txMap = new Map<string, PaymentTransactionRecord>();
    for (const tx of txDocs) {
      if (tx.invoice_number) {
        txMap.set(tx.invoice_number, tx);
      }
    }

    // Backfill from event_registrations with payment_status: 'paid'
    try {
      const regDocs = await queryFirestoreDocs<Record<string, unknown>>(
        "event_registrations",
        [
          {
            fieldFilter: {
              field: { fieldPath: "payment_status" },
              op: "EQUAL",
              value: { stringValue: "paid" },
            },
          },
        ],
        300,
        token,
      );

      for (const raw of regDocs) {
        const answersObj = raw.answers as Record<string, unknown> | undefined;
        const inv = (raw.payment_invoice_number || answersObj?.invoice_number || answersObj?.payment_invoice_number) as
          | string
          | undefined;
        if (inv && !txMap.has(inv)) {
          const paidAt = (raw.paid_at || raw.registered_at || new Date().toISOString()) as string;
          const regAmount = Number(raw.payment_amount) || Number(raw.ticket_price) || Number(raw.bundle_price) || 0;
          txMap.set(inv, {
            id: inv,
            invoice_number: inv,
            customer_name: (raw.member_name as string) || (raw.user_name as string) || "Attendee",
            customer_email: (raw.member_email as string) || (raw.user_email as string) || "",
            customer_phone: (raw.phone_number as string) || (answersObj?.phone as string) || null,
            amount: regAmount,
            issuer: (raw.payment_channel as string) || "QRIS",
            payment_channel: (raw.payment_channel as string) || "QRIS",
            payment_status: "paid",
            email_status: (raw.payment_email_status as "sent" | "not_sent" | "failed" | "pending") || "sent",
            email_recipient: (raw.payment_email_recipient as string) || "payment@gdgjakarta.org",
            email_sent_at: (raw.payment_email_sent_at as string) || paidAt,
            transaction_date: paidAt,
            source_type: "registration",
            event_id: String(raw.event_id || ""),
            event_title: (raw.event_title as string) || null,
            registration_id: String(raw.id || ""),
            created_at: paidAt,
            updated_at: paidAt,
          });
        }
      }
    } catch (e) {
      console.warn("[getPaymentTransactionsServer] Failed to backfill registrations:", e);
    }

    // Backfill from event_merchandise_orders with payment_status: 'paid'
    try {
      const orderDocs = await queryFirestoreDocs<Record<string, unknown>>(
        "event_merchandise_orders",
        [
          {
            fieldFilter: {
              field: { fieldPath: "payment_status" },
              op: "EQUAL",
              value: { stringValue: "paid" },
            },
          },
        ],
        100,
        token,
      );

      for (const ord of orderDocs) {
        const inv = ord.payment_invoice_number as string | undefined;
        if (inv && !txMap.has(inv)) {
          const cust = ord.customer as Record<string, unknown> | undefined;
          const paidAt = (ord.paid_at || ord.created_at || new Date().toISOString()) as string;
          txMap.set(inv, {
            id: inv,
            invoice_number: inv,
            customer_name: (cust?.name as string) || "Customer",
            customer_email: (cust?.email as string) || "",
            customer_phone: (cust?.phone as string) || null,
            amount: Number(ord.total_amount) || 0,
            issuer: (ord.payment_channel as string) || "QRIS",
            payment_channel: (ord.payment_channel as string) || "QRIS",
            payment_status: "paid",
            email_status: (ord.payment_email_status as "sent" | "not_sent" | "failed" | "pending") || "sent",
            email_recipient: (ord.payment_email_recipient as string) || "payment@gdgjakarta.org",
            email_sent_at: (ord.payment_email_sent_at as string) || paidAt,
            transaction_date: paidAt,
            source_type: "merchandise_order",
            event_id: String(ord.event_id || ""),
            order_id: String(ord.id || ""),
            created_at: paidAt,
            updated_at: paidAt,
          });
        }
      }
    } catch (e) {
      console.warn("[getPaymentTransactionsServer] Failed to backfill merchandise orders:", e);
    }

    const list = Array.from(txMap.values());
    list.sort((a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime());
    return list;
  } catch (err) {
    console.error("[getPaymentTransactionsServer] Error:", err);
    return [];
  }
}
