import { RATE_CARD_FALLBACK_FOLLOWERS, RATE_CARD_FALLBACK_REELS_VIEWS } from "./defaults";
import type {
  RateCardLiveMetrics,
  RateCardMetricsOverride,
  RateCardMetricsSource,
  RateCardResolvedMetrics,
} from "./types";

/** Live Meta metrics are reused for 6 hours before another Graph API call is made. */
export const RATE_CARD_METRICS_TTL_MS = 6 * 60 * 60 * 1000;

/** After a Meta error, wait 15 minutes before retrying so a broken token cannot hammer the API. */
export const RATE_CARD_METRICS_RETRY_MS = 15 * 60 * 1000;

export function buildRateCardMetricsCache(input: {
  followersCount: number;
  avgOrganicReelsViews: number;
  reelsSampleSize: number;
  now?: number;
}): RateCardLiveMetrics {
  const now = input.now ?? Date.now();
  return {
    followersCount: input.followersCount,
    avgOrganicReelsViews: input.avgOrganicReelsViews,
    reelsSampleSize: input.reelsSampleSize,
    fetchedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + RATE_CARD_METRICS_TTL_MS).toISOString(),
    status: "ok",
    lastError: null,
  };
}

/** Marks a cache entry stale and shortens its expiry to the retry backoff window. */
export function markRateCardMetricsStale(
  previous: RateCardLiveMetrics | null,
  error: string,
  now = Date.now(),
): RateCardLiveMetrics {
  return {
    followersCount: previous?.followersCount ?? null,
    avgOrganicReelsViews: previous?.avgOrganicReelsViews ?? null,
    reelsSampleSize: previous?.reelsSampleSize ?? 0,
    fetchedAt: previous?.fetchedAt ?? new Date(now).toISOString(),
    expiresAt: new Date(now + RATE_CARD_METRICS_RETRY_MS).toISOString(),
    status: "stale",
    lastError: error.slice(0, 300),
  };
}

function toMetricCount(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : null;
}

export function normalizeRateCardMetricsCache(raw: Record<string, unknown> | null): RateCardLiveMetrics | null {
  if (!raw) return null;
  const fetchedAt = typeof raw.fetchedAt === "string" ? raw.fetchedAt : null;
  const expiresAt = typeof raw.expiresAt === "string" ? raw.expiresAt : null;
  if (!fetchedAt || !expiresAt) return null;
  return {
    followersCount: toMetricCount(raw.followersCount),
    avgOrganicReelsViews: toMetricCount(raw.avgOrganicReelsViews),
    reelsSampleSize: Number.isFinite(Number(raw.reelsSampleSize)) ? Number(raw.reelsSampleSize) : 0,
    fetchedAt,
    expiresAt,
    status: raw.status === "stale" ? "stale" : "ok",
    lastError: typeof raw.lastError === "string" ? raw.lastError : null,
  };
}

export function isRateCardMetricsFresh(cache: RateCardLiveMetrics | null, now = Date.now()): boolean {
  if (cache?.status !== "ok") return false;
  const expiresAt = new Date(cache.expiresAt).getTime();
  return Number.isFinite(expiresAt) && now < expiresAt;
}

/**
 * True when a live Meta call should be attempted. Respects both the 6-hour `ok` TTL and the 15-minute `stale`
 * error retry backoff so a Meta outage never hammers the Graph API on every page load.
 */
export function shouldRefreshRateCardMetrics(cache: RateCardLiveMetrics | null, now = Date.now()): boolean {
  if (!cache) return true;
  const expiresAt = new Date(cache.expiresAt).getTime();
  return !Number.isFinite(expiresAt) || now >= expiresAt;
}

function hasNumber(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/**
 * Resolves which numbers the public page renders, in strict precedence order:
 *   1. Manual override (organizer explicitly pinned the numbers)
 *   2. Fresh Meta cache
 *   3. Stale Meta cache (still real numbers, just older than 6h)
 *   4. Hardcoded fallback so the page never shows 0 / NaN
 *
 * `needsRefresh` tells the loader whether a live Meta call should be attempted.
 */
export function resolveRateCardMetrics(input: {
  override: RateCardMetricsOverride;
  cache: RateCardLiveMetrics | null;
  now?: number;
}): { metrics: RateCardResolvedMetrics; needsRefresh: boolean } {
  const now = input.now ?? Date.now();
  const { override, cache } = input;

  if (
    override.mode === "manual" &&
    hasNumber(override.followersCountOverride) &&
    hasNumber(override.avgOrganicReelsViewsOverride)
  ) {
    return {
      metrics: {
        followersCount: Math.round(override.followersCountOverride),
        avgOrganicReelsViews: Math.round(override.avgOrganicReelsViewsOverride),
        source: "manual_override",
        lastSyncedAt: null,
        reelsSampleSize: 0,
      },
      needsRefresh: false,
    };
  }

  if (cache && hasNumber(cache.followersCount) && hasNumber(cache.avgOrganicReelsViews)) {
    const source: RateCardMetricsSource = "meta_cached";
    return {
      metrics: {
        followersCount: Math.round(cache.followersCount),
        avgOrganicReelsViews: Math.round(cache.avgOrganicReelsViews),
        source,
        lastSyncedAt: cache.fetchedAt,
        reelsSampleSize: cache.reelsSampleSize,
      },
      needsRefresh: shouldRefreshRateCardMetrics(cache, now),
    };
  }

  return {
    metrics: {
      followersCount: hasNumber(override.followersCountOverride)
        ? Math.round(override.followersCountOverride)
        : RATE_CARD_FALLBACK_FOLLOWERS,
      avgOrganicReelsViews: hasNumber(override.avgOrganicReelsViewsOverride)
        ? Math.round(override.avgOrganicReelsViewsOverride)
        : RATE_CARD_FALLBACK_REELS_VIEWS,
      source: "fallback",
      lastSyncedAt: null,
      reelsSampleSize: 0,
    },
    needsRefresh: shouldRefreshRateCardMetrics(cache, now),
  };
}

/** Human label for the freshness badge on the public page. */
export function describeRateCardMetricsSource(source: RateCardMetricsSource): string {
  switch (source) {
    case "meta_cached":
      return "Instagram snapshot";
    case "manual_override":
      return "Verified community reach";
    default:
      return "Community reach";
  }
}
