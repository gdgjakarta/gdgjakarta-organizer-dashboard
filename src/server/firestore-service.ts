/**
 * Minimal Firestore REST helpers for requests authenticated with a Google service-account access token.
 *
 * `server/firestore-admin.ts` authenticates with the end user's ID token (cookie), which cannot be used from a
 * webhook. Requests carrying a service-account token are evaluated as admin, so they bypass security rules — that is
 * required here because creating `print_jobs` is restricted to team members.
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

function decodeValue(value: unknown): unknown {
  if (!value || typeof value !== "object") return value;
  const obj = value as Record<string, unknown>;
  if ("stringValue" in obj) return obj.stringValue;
  if ("integerValue" in obj) return Number(obj.integerValue);
  if ("doubleValue" in obj) return Number(obj.doubleValue);
  if ("booleanValue" in obj) return Boolean(obj.booleanValue);
  if ("nullValue" in obj) return null;
  if ("timestampValue" in obj) return obj.timestampValue;
  if ("mapValue" in obj) {
    const fields = ((obj.mapValue as { fields?: Record<string, unknown> }).fields ?? {}) as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) result[k] = decodeValue(v);
    return result;
  }
  if ("arrayValue" in obj) {
    const values = (obj.arrayValue as { values?: unknown[] }).values ?? [];
    return values.map(decodeValue);
  }
  return obj;
}

function decodeDoc(doc: { fields?: Record<string, unknown> } | null | undefined): Record<string, unknown> | null {
  if (!doc?.fields) return null;
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields)) result[k] = decodeValue(v);
  return result;
}

function encodeValue(value: unknown): Record<string, unknown> {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") {
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (typeof value === "string") return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === "object") {
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = encodeValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

function encodeFields(data: Record<string, unknown>): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) fields[k] = encodeValue(v);
  }
  return fields;
}

function authHeaders(token: string): Record<string, string> {
  return {
    Accept: "application/json",
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

export async function getFirestoreDocAsService(
  collectionName: string,
  docId: string,
  token: string,
): Promise<Record<string, unknown> | null> {
  const url = `${getFirestoreBaseUrl()}/${collectionName}/${encodeURIComponent(docId)}?key=${getFirebaseApiKey()}`;
  const res = await fetch(url, {
    method: "GET",
    headers: authHeaders(token),
    cache: "no-store",
    signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(8_000) : undefined,
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore GET ${collectionName}/${docId} failed (${res.status}): ${await res.text()}`);
  }
  return decodeDoc((await res.json()) as { fields?: Record<string, unknown> });
}

export interface ServiceQueryFilter {
  fieldFilter: {
    field: { fieldPath: string };
    op: string;
    value: Record<string, unknown>;
  };
}

export async function queryFirestoreDocsAsService(
  collectionId: string,
  filters: ServiceQueryFilter[],
  limitCount: number,
  token: string,
): Promise<Array<Record<string, unknown>>> {
  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId }],
    limit: limitCount,
  };
  if (filters.length === 1) {
    structuredQuery.where = filters[0];
  } else if (filters.length > 1) {
    structuredQuery.where = { compositeFilter: { op: "AND", filters } };
  }

  const url = `${getFirestoreBaseUrl()}:runQuery?key=${getFirebaseApiKey()}`;
  const res = await fetch(url, {
    method: "POST",
    headers: authHeaders(token),
    cache: "no-store",
    body: JSON.stringify({ structuredQuery }),
    signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(8_000) : undefined,
  });
  if (!res.ok) {
    throw new Error(`Firestore query ${collectionId} failed (${res.status}): ${await res.text()}`);
  }
  const rows = (await res.json()) as Array<{ document?: { name?: string; fields?: Record<string, unknown> } }>;
  const docs: Array<Record<string, unknown>> = [];
  for (const row of rows) {
    const decoded = decodeDoc(row.document);
    if (!decoded) continue;
    const name = row.document?.name ?? "";
    docs.push({ ...decoded, id: decoded.id ?? name.split("/").pop() });
  }
  return docs;
}

function getDocumentName(collectionName: string, docId: string): string {
  return `projects/${getFirebaseProjectId()}/databases/(default)/documents/${collectionName}/${encodeURIComponent(docId)}`;
}

/**
 * Creates a document only if it does not already exist, using a `currentDocument.exists: false` precondition.
 *
 * This is what keeps the server webhook and the browser watcher from double-enqueuing: both derive the same job id,
 * and a plain upsert would let the loser clobber a job the print station had already claimed.
 *
 * @returns `false` when the document already exists (someone else won the race).
 */
export async function createFirestoreDocAsService(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>,
  token: string,
): Promise<boolean> {
  const res = await fetch(`${getFirestoreBaseUrl()}:commit?key=${getFirebaseApiKey()}`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({
      writes: [
        {
          update: { name: getDocumentName(collectionName, docId), fields: encodeFields(data) },
          currentDocument: { exists: false },
        },
      ],
    }),
    signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(8_000) : undefined,
  });
  if (res.ok) return true;

  const body = await res.text();
  // The precondition failing is surfaced as ALREADY_EXISTS/FAILED_PRECONDITION depending on the path.
  if (res.status === 409 || /ALREADY_EXISTS|FAILED_PRECONDITION|already exists/i.test(body)) {
    return false;
  }
  throw new Error(`Firestore create ${collectionName}/${docId} failed (${res.status}): ${body}`);
}

/** Creates or fully replaces a document (no update mask). Only use this when an overwrite is intended. */
export async function setFirestoreDocAsService(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>,
  token: string,
): Promise<void> {
  const url = `${getFirestoreBaseUrl()}/${collectionName}/${encodeURIComponent(docId)}?key=${getFirebaseApiKey()}`;
  const res = await fetch(url, {
    method: "PATCH",
    headers: authHeaders(token),
    body: JSON.stringify({ fields: encodeFields(data) }),
    signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(8_000) : undefined,
  });
  if (!res.ok) {
    throw new Error(`Firestore PATCH ${collectionName}/${docId} failed (${res.status}): ${await res.text()}`);
  }
}

/** Deletes a document using a service-account token. Treats 404 as idempotent success. */
export async function deleteFirestoreDocAsService(
  collectionName: string,
  docId: string,
  token: string,
): Promise<"deleted" | "not_found"> {
  const url = `${getFirestoreBaseUrl()}/${collectionName}/${encodeURIComponent(docId)}?key=${getFirebaseApiKey()}`;
  const res = await fetch(url, {
    method: "DELETE",
    headers: authHeaders(token),
    cache: "no-store",
    signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(8_000) : undefined,
  });
  if (res.status === 404) return "not_found";
  if (!res.ok) {
    throw new Error(`Firestore DELETE ${collectionName}/${docId} failed (${res.status}): ${await res.text()}`);
  }
  return "deleted";
}
