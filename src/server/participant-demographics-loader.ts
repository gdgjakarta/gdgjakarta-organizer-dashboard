/**
 * Server-only loader for all-time GDG Jakarta participant demographics shown on `/partnership`.
 *
 * Reads `event_registrations` via the Firebase service account (public visitors have no Firestore read access to
 * registrations) and caches the aggregated summary in `sync_metadata/participant_demographics` for 6 hours.
 */

import { getServiceAccountAccessToken, isServiceAccountConfigured } from "@/lib/google-service-account";
import {
  type AllTimeParticipantDemographics,
  aggregateParticipantDemographics,
  isDemographicsCacheFresh,
  normalizeCachedDemographics,
  type RawRegistrationDemographicRecord,
} from "@/lib/partnership/participant-demographics";

import { getFirestoreDocAsService, setFirestoreDocAsService } from "./firestore-service";

const DATASTORE_SCOPE = "https://www.googleapis.com/auth/datastore";
const CACHE_COLLECTION = "sync_metadata";
const CACHE_DOC_ID = "participant_demographics";

// shortcut: caps full-collection scan at 20,000 registrations per 6h cache refresh; upgrade to incremental counters or a scheduled aggregator once all-time registrations exceed 20k.
const PAGE_SIZE = 2000;
const MAX_PAGES = 10;

const REGISTRATION_SELECT_FIELDS = ["member_id", "member_email", "event_id", "status", "registered_at", "answers"];

function decodeFirestoreValue(value: unknown): unknown {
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
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) out[k] = decodeFirestoreValue(v);
    return out;
  }
  if ("arrayValue" in obj) {
    const values = (obj.arrayValue as { values?: unknown[] }).values ?? [];
    return values.map(decodeFirestoreValue);
  }
  return obj;
}

async function fetchAllRegistrationsForDemographics(
  serviceToken: string,
): Promise<RawRegistrationDemographicRecord[]> {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "";
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "";
  if (!projectId || !apiKey) return [];

  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery?key=${apiKey}`;
  const results: RawRegistrationDemographicRecord[] = [];
  let lastDocName: string | null = null;

  for (let page = 0; page < MAX_PAGES; page++) {
    const structuredQuery: Record<string, unknown> = {
      from: [{ collectionId: "event_registrations" }],
      select: {
        fields: REGISTRATION_SELECT_FIELDS.map((fieldPath) => ({ fieldPath })),
      },
      orderBy: [{ field: { fieldPath: "__name__" }, direction: "ASCENDING" }],
      limit: PAGE_SIZE,
    };

    if (lastDocName) {
      structuredQuery.startAt = {
        values: [{ referenceValue: lastDocName }],
        before: false,
      };
    }

    const res = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${serviceToken}`,
      },
      cache: "no-store",
      body: JSON.stringify({ structuredQuery }),
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(12_000) : undefined,
    });

    if (!res.ok) {
      throw new Error(`Firestore demographics query failed (${res.status}): ${await res.text()}`);
    }

    const rows = (await res.json()) as Array<{ document?: { name?: string; fields?: Record<string, unknown> } }>;
    if (!Array.isArray(rows)) break;

    let pageDocCount = 0;
    for (const row of rows) {
      if (!row.document?.name || !row.document.fields) continue;
      pageDocCount += 1;
      lastDocName = row.document.name;
      const decoded: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(row.document.fields)) {
        decoded[k] = decodeFirestoreValue(v);
      }
      results.push({
        id: row.document.name.split("/").pop() ?? "",
        event_id: decoded.event_id as string | number | null | undefined,
        member_id: decoded.member_id as string | number | null | undefined,
        member_email: typeof decoded.member_email === "string" ? decoded.member_email : null,
        status: typeof decoded.status === "string" ? decoded.status : null,
        registered_at: typeof decoded.registered_at === "string" ? decoded.registered_at : null,
        answers:
          decoded.answers && typeof decoded.answers === "object"
            ? (decoded.answers as Record<string, unknown>)
            : null,
      });
    }

    if (pageDocCount < PAGE_SIZE) break;
  }

  return results;
}

export async function loadAllTimeParticipantDemographics(): Promise<AllTimeParticipantDemographics | null> {
  if (!isServiceAccountConfigured()) {
    return null;
  }

  let serviceToken: string;
  try {
    serviceToken = await getServiceAccountAccessToken(DATASTORE_SCOPE);
  } catch (err) {
    console.warn("[participant-demographics] Failed to mint service-account token:", err);
    return null;
  }

  let cached: AllTimeParticipantDemographics | null = null;
  try {
    const raw = await getFirestoreDocAsService(CACHE_COLLECTION, CACHE_DOC_ID, serviceToken);
    cached = normalizeCachedDemographics(raw);
    if (isDemographicsCacheFresh(cached)) {
      return cached;
    }
  } catch (err) {
    console.warn("[participant-demographics] Failed to read cache:", err);
  }

  try {
    const rows = await fetchAllRegistrationsForDemographics(serviceToken);
    const fresh = aggregateParticipantDemographics(rows);
    await setFirestoreDocAsService(CACHE_COLLECTION, CACHE_DOC_ID, { ...fresh }, serviceToken).catch((err) => {
      console.warn("[participant-demographics] Failed to persist cache:", err);
    });
    return fresh;
  } catch (err) {
    console.warn("[participant-demographics] Failed to compute all-time demographics:", err);
    if (cached) {
      const withBackoff: AllTimeParticipantDemographics = {
        ...cached,
        lastAttemptedAt: new Date().toISOString(),
      };
      await setFirestoreDocAsService(CACHE_COLLECTION, CACHE_DOC_ID, { ...withBackoff }, serviceToken).catch(() => {});
      return cached;
    }
    return null;
  }
}
