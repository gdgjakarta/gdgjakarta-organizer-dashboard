"use server";

import { revalidatePath } from "next/cache";

import { hashScopedToken, rateCardTokenScope } from "@/lib/cfp/token-crypto";
import { fetchInstagramRateCardMetrics, isInstagramConfigured } from "@/lib/instagram/client";
import { DEFAULT_RATE_CARD_CONTENT } from "@/lib/rate-card/defaults";
import {
  buildRateCardMetricsCache,
  markRateCardMetricsStale,
  normalizeRateCardMetricsCache,
  resolveRateCardMetrics,
} from "@/lib/rate-card/metrics";
import type {
  RateCardAccessState,
  RateCardContent,
  RateCardDashboardData,
  RateCardLiveMetrics,
  RateCardResolvedMetrics,
} from "@/lib/rate-card/types";
import { normalizeRateCardContent, validateRateCardContentInput } from "@/lib/rate-card/validation";
import { extractApiMessage } from "@/lib/utils";

import { getAuthenticatedSessionEmail, isAuthorizedExecutiveOrganizerSession } from "./auth-guard";
import { getFirestoreDoc, getFirestoreDocDetailed, patchFirestoreDocDetailed } from "./firestore-admin";
import { randomBytes } from "node:crypto";

const PRIVATE_COLLECTION = "rate_card_private";
const CONTENT_DOC = "content";
const DEFAULTS_DOC = "defaults";
const ACCESS_DOC = "access";
const METRICS_DOC = "metrics_cache";

const UNAUTHORIZED = "Unauthorized: Organizer privileges required.";

function revalidateRateCardPaths() {
  revalidatePath("/dashboard/rate-card");
  revalidatePath("/rate-card");
}

function normalizeAccess(raw: Record<string, unknown> | null): RateCardAccessState {
  const rawToken = typeof raw?.raw_token === "string" && raw.raw_token.trim() ? raw.raw_token.trim() : null;
  const tokenHash = typeof raw?.token_hash === "string" && raw.token_hash.trim() ? raw.token_hash.trim() : null;
  return {
    hasActiveToken: Boolean(rawToken && tokenHash),
    rawToken: rawToken && tokenHash ? rawToken : null,
    rotatedAt: typeof raw?.rotated_at === "string" ? raw.rotated_at : null,
  };
}

async function readContent(): Promise<RateCardContent> {
  const raw = await getFirestoreDoc(PRIVATE_COLLECTION, CONTENT_DOC);
  return normalizeRateCardContent(raw);
}

async function readMetricsCache(): Promise<RateCardLiveMetrics | null> {
  return normalizeRateCardMetricsCache(await getFirestoreDoc(PRIVATE_COLLECTION, METRICS_DOC));
}

/** Single round-trip payload for the organizer dashboard. */
export async function getRateCardDashboardDataAction(): Promise<
  { success: true; data: RateCardDashboardData } | { success: false; error: string }
> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) return { success: false, error: UNAUTHORIZED };
  try {
    const [contentRes, accessRes, cacheRes] = await Promise.all([
      getFirestoreDocDetailed(PRIVATE_COLLECTION, CONTENT_DOC),
      getFirestoreDocDetailed(PRIVATE_COLLECTION, ACCESS_DOC),
      getFirestoreDocDetailed(PRIVATE_COLLECTION, METRICS_DOC),
    ]);
    const failed = [contentRes, accessRes, cacheRes].find((res) => !res.ok);
    if (failed && !failed.ok) {
      return { success: false, error: failed.error || "Failed to load the rate card from Firestore." };
    }

    const content = normalizeRateCardContent(contentRes.ok ? contentRes.data : null);
    const access = normalizeAccess(accessRes.ok ? accessRes.data : null);
    const cache = normalizeRateCardMetricsCache(cacheRes.ok ? cacheRes.data : null);
    const { metrics } = resolveRateCardMetrics({ override: content.metricsOverride, cache });

    return {
      success: true,
      data: {
        content,
        access,
        metrics,
        instagramConfigured: isInstagramConfigured(),
      },
    };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to load the rate card.") };
  }
}

export async function saveRateCardContentAction(
  input: unknown,
): Promise<
  { success: true; content: RateCardContent; metrics: RateCardResolvedMetrics } | { success: false; error: string }
> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) return { success: false, error: UNAUTHORIZED };
  try {
    const validated = validateRateCardContentInput(input);
    if (!validated.success) {
      return { success: false, error: validated.error };
    }

    const updatedAt = new Date().toISOString();
    const updatedBy = (await getAuthenticatedSessionEmail()) ?? null;
    const content: RateCardContent = { ...validated.data, updatedAt, updatedBy };

    const saved = await patchFirestoreDocDetailed(PRIVATE_COLLECTION, CONTENT_DOC, { ...content }, true);
    if (!saved.ok) return { success: false, error: saved.error || "Failed to save the rate card." };

    const cache = await readMetricsCache();
    const { metrics } = resolveRateCardMetrics({ override: content.metricsOverride, cache });

    revalidateRateCardPaths();
    return { success: true, content, metrics };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to save the rate card.") };
  }
}

export async function setRateCardDefaultsAction(
  input: unknown,
): Promise<{ success: true; content: RateCardContent } | { success: false; error: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) return { success: false, error: UNAUTHORIZED };
  try {
    const validated = validateRateCardContentInput(input);
    if (!validated.success) {
      return { success: false, error: validated.error };
    }

    const updatedAt = new Date().toISOString();
    const updatedBy = (await getAuthenticatedSessionEmail()) ?? null;
    const content: RateCardContent = { ...validated.data, updatedAt, updatedBy };

    const saved = await patchFirestoreDocDetailed(PRIVATE_COLLECTION, DEFAULTS_DOC, { ...content }, true);
    if (!saved.ok) return { success: false, error: saved.error || "Failed to save default rate card." };

    revalidateRateCardPaths();
    return { success: true, content };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to save default rate card.") };
  }
}

export async function resetRateCardContentAction(): Promise<
  { success: true; content: RateCardContent; metrics: RateCardResolvedMetrics } | { success: false; error: string }
> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) return { success: false, error: UNAUTHORIZED };
  try {
    const defaultsRes = await getFirestoreDocDetailed(PRIVATE_COLLECTION, DEFAULTS_DOC);
    if (!defaultsRes.ok && defaultsRes.status !== 404) {
      return { success: false, error: defaultsRes.error || "Failed to load default rate card." };
    }

    const baseContent =
      defaultsRes.ok && defaultsRes.data ? normalizeRateCardContent(defaultsRes.data) : DEFAULT_RATE_CARD_CONTENT;
    const updatedAt = new Date().toISOString();
    const updatedBy = (await getAuthenticatedSessionEmail()) ?? null;
    const content: RateCardContent = { ...baseContent, updatedAt, updatedBy };
    const saved = await patchFirestoreDocDetailed(PRIVATE_COLLECTION, CONTENT_DOC, { ...content }, true);
    if (!saved.ok) return { success: false, error: saved.error || "Failed to reset the rate card." };

    const cache = await readMetricsCache();
    const { metrics } = resolveRateCardMetrics({ override: content.metricsOverride, cache });

    revalidateRateCardPaths();
    return { success: true, content, metrics };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to reset the rate card.") };
  }
}

async function writeAccess(rawToken: string | null, tokenHash: string | null): Promise<string | null> {
  const updatedBy = (await getAuthenticatedSessionEmail()) ?? null;
  const saved = await patchFirestoreDocDetailed(
    PRIVATE_COLLECTION,
    ACCESS_DOC,
    {
      raw_token: rawToken,
      token_hash: tokenHash,
      rotated_at: new Date().toISOString(),
      updated_by: updatedBy,
    },
    true,
  );
  return saved.ok ? null : saved.error || "Failed to update the share link.";
}

/**
 * Generates (or rotates) the single active share link. Rotating immediately invalidates the previous URL because only
 * one `token_hash` is ever stored.
 */
export async function generateRateCardTokenAction(): Promise<
  { success: true; access: RateCardAccessState } | { success: false; error: string }
> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) return { success: false, error: UNAUTHORIZED };
  try {
    const rawToken = `rc_${randomBytes(24).toString("hex")}`;
    const tokenHash = hashScopedToken(rateCardTokenScope(), rawToken);
    const error = await writeAccess(rawToken, tokenHash);
    if (error) return { success: false, error };
    revalidateRateCardPaths();
    return {
      success: true,
      access: { hasActiveToken: true, rawToken, rotatedAt: new Date().toISOString() },
    };
  } catch (err) {
    return {
      success: false,
      error: extractApiMessage(err, "Failed to generate a share link. Check that SESSION_SECRET is configured."),
    };
  }
}

export async function revokeRateCardTokenAction(): Promise<
  { success: true; access: RateCardAccessState } | { success: false; error: string }
> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) return { success: false, error: UNAUTHORIZED };
  try {
    const error = await writeAccess(null, null);
    if (error) return { success: false, error };
    revalidateRateCardPaths();
    return { success: true, access: { hasActiveToken: false, rawToken: null, rotatedAt: null } };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to revoke the share link.") };
  }
}

/**
 * Pulls fresh Followers + Avg. Organic Reels Views from the Meta Graph API and stores them in the 6-hour cache.
 * On failure the previous snapshot is kept (marked stale with a 15-minute retry window) and the organizer sees why.
 */
export async function syncRateCardMetricsAction(): Promise<
  { success: true; metrics: RateCardResolvedMetrics; syncedAt: string } | { success: false; error: string }
> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) return { success: false, error: UNAUTHORIZED };

  const content = await readContent();
  const previous = await readMetricsCache();

  try {
    const live = await fetchInstagramRateCardMetrics();
    const cache = buildRateCardMetricsCache(live);
    const saved = await patchFirestoreDocDetailed(PRIVATE_COLLECTION, METRICS_DOC, { ...cache }, true);
    if (!saved.ok) return { success: false, error: saved.error || "Failed to cache Instagram metrics." };

    const { metrics } = resolveRateCardMetrics({ override: content.metricsOverride, cache });
    revalidateRateCardPaths();
    return { success: true, metrics, syncedAt: cache.fetchedAt };
  } catch (err) {
    const message = extractApiMessage(err, "Failed to reach the Meta Graph API.");
    const stale = markRateCardMetricsStale(previous, message);
    await patchFirestoreDocDetailed(PRIVATE_COLLECTION, METRICS_DOC, { ...stale }, true);
    revalidateRateCardPaths();
    return { success: false, error: message };
  }
}
