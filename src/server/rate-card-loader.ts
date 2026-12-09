/**
 * Server-only loader for the unlisted public Rate Card page.
 *
 * The page is reachable only with `?token=<secret>`: the raw token is HMAC-verified against
 * `rate_card_private/access.token_hash` before any pricing document is read. Because the visitor is anonymous,
 * reads and cache writes go through the Firebase service account (which bypasses security rules). When the service
 * account is not configured the loader fails closed and the page renders the restricted-access state.
 */

import { rateCardTokenScope, verifyScopedTokenHash } from "@/lib/cfp/token-crypto";
import { getServiceAccountAccessToken, isServiceAccountConfigured } from "@/lib/google-service-account";
import { fetchInstagramRateCardMetrics, isInstagramConfigured } from "@/lib/instagram/client";
import {
  buildRateCardMetricsCache,
  isRateCardMetricsFresh,
  markRateCardMetricsStale,
  normalizeRateCardMetricsCache,
  resolveRateCardMetrics,
} from "@/lib/rate-card/metrics";
import type { PublicRateCardData, RateCardContent, RateCardLiveMetrics } from "@/lib/rate-card/types";
import { normalizeRateCardContent, toPublicRateCardContent } from "@/lib/rate-card/validation";

import { getFirestoreDocAsService, setFirestoreDocAsService } from "./firestore-service";

const DATASTORE_SCOPE = "https://www.googleapis.com/auth/datastore";
const PRIVATE_COLLECTION = "rate_card_private";
const CONTENT_DOC = "content";
const ACCESS_DOC = "access";
const METRICS_DOC = "metrics_cache";

/**
 * Verifies the share token and returns everything the public page renders, or `null` when the link is missing,
 * revoked, rotated, or the token does not match. Never leaks whether a token merely expired vs. never existed.
 */
export async function loadPublicRateCard(rawToken: string | null | undefined): Promise<PublicRateCardData | null> {
  const token = (rawToken ?? "").trim();
  if (!token) return null;
  if (!isServiceAccountConfigured()) {
    console.warn("[rate-card] FIREBASE_SERVICE_ACCOUNT is not configured; refusing to serve the public rate card.");
    return null;
  }

  let serviceToken: string;
  try {
    serviceToken = await getServiceAccountAccessToken(DATASTORE_SCOPE);
  } catch (err) {
    console.warn("[rate-card] Could not mint a service-account token:", err);
    return null;
  }

  let accessDoc: Record<string, unknown> | null;
  try {
    accessDoc = await getFirestoreDocAsService(PRIVATE_COLLECTION, ACCESS_DOC, serviceToken);
  } catch (err) {
    console.warn("[rate-card] Failed to read the access document:", err);
    return null;
  }

  const expectedHash = typeof accessDoc?.token_hash === "string" ? accessDoc.token_hash : null;
  if (!verifyScopedTokenHash(rateCardTokenScope(), token, expectedHash)) return null;

  let content: RateCardContent;
  let cache: RateCardLiveMetrics | null;
  try {
    const [contentRaw, cacheRaw] = await Promise.all([
      getFirestoreDocAsService(PRIVATE_COLLECTION, CONTENT_DOC, serviceToken),
      getFirestoreDocAsService(PRIVATE_COLLECTION, METRICS_DOC, serviceToken),
    ]);
    content = normalizeRateCardContent(contentRaw);
    cache = normalizeRateCardMetricsCache(cacheRaw);
  } catch (err) {
    console.warn("[rate-card] Failed to read rate card content:", err);
    return null;
  }

  let resolved = resolveRateCardMetrics({ override: content.metricsOverride, cache });

  // Refresh the Meta snapshot lazily on request once the 6-hour TTL (or the 15-minute retry window) has elapsed.
  if (resolved.needsRefresh && content.metricsOverride.mode !== "manual" && isInstagramConfigured()) {
    try {
      const live = await fetchInstagramRateCardMetrics();
      const fresh = buildRateCardMetricsCache(live);
      resolved = resolveRateCardMetrics({ override: content.metricsOverride, cache: fresh });
      await setFirestoreDocAsService(PRIVATE_COLLECTION, METRICS_DOC, { ...fresh }, serviceToken).catch((err) => {
        console.warn("[rate-card] Failed to persist the Instagram metrics cache:", err);
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const stale = markRateCardMetricsStale(cache, message);
      await setFirestoreDocAsService(PRIVATE_COLLECTION, METRICS_DOC, { ...stale }, serviceToken).catch(
        (persistErr) => {
          console.warn("[rate-card] Failed to record the Meta retry backoff:", persistErr);
        },
      );
      // Keep serving the previous numbers (or the fallback) — the public page must never break on a Meta outage.
      console.warn("[rate-card] Instagram metrics refresh failed:", message);
    }
  }

  return {
    content: toPublicRateCardContent(content),
    metrics: resolved.metrics,
  };
}

/** True when a valid token would resolve, used by the dashboard preview without re-reading content. */
export async function isRateCardTokenActive(rawToken: string | null | undefined): Promise<boolean> {
  const token = (rawToken ?? "").trim();
  if (!token || !isServiceAccountConfigured()) return false;
  try {
    const serviceToken = await getServiceAccountAccessToken(DATASTORE_SCOPE);
    const accessDoc = await getFirestoreDocAsService(PRIVATE_COLLECTION, ACCESS_DOC, serviceToken);
    const expectedHash = typeof accessDoc?.token_hash === "string" ? accessDoc.token_hash : null;
    return verifyScopedTokenHash(rateCardTokenScope(), token, expectedHash);
  } catch {
    return false;
  }
}

/** Exposed for the loader's own tests. */
export const __rateCardLoaderInternals = { normalizeCache: normalizeRateCardMetricsCache, isRateCardMetricsFresh };
