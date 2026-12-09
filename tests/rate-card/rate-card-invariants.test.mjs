/**
 * Rate Card Invariants Test Suite
 *
 * Tests real TypeScript modules from `src/lib/rate-card/*` and `src/lib/cfp/token-crypto.ts`:
 *   1. Share-token HMAC fail-closed secret handling, cross-scope replay rejection, and revoked (null) hashes.
 *   2. CTA URL sanitizer (https/mailto/tel allowed; javascript/data/http/protocol-relative rejected).
 *   3. Content normalization: partial documents merge over defaults, invalid CTA falls back, public projection
 *      strips organizer identity.
 *   4. 6-hour Instagram metrics cache TTL, 15-minute retry backoff, and manual-override precedence.
 *
 * Run:
 *   node --test tests/rate-card/rate-card-invariants.test.mjs
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { afterEach, describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

function resolveTsFile(candidateBase) {
  for (const ext of [".ts", ".tsx", ".js", ".mjs"]) {
    const full = candidateBase.endsWith(ext) ? candidateBase : `${candidateBase}${ext}`;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return pathToFileURL(full).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const target = path.join(REPO_ROOT, "src", specifier.slice(2));
      const resolved = resolveTsFile(target);
      if (resolved) {
        return { url: resolved, shortCircuit: true };
      }
    }
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file://")) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const resolved = resolveTsFile(path.resolve(parentDir, specifier));
      if (resolved) {
        return { url: resolved, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const tokenCrypto = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/cfp/token-crypto.ts")).href);
const validation = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/rate-card/validation.ts")).href);
const metrics = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/rate-card/metrics.ts")).href);
const defaults = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/rate-card/defaults.ts")).href);

const { hashScopedToken, rateCardTokenScope, verifyScopedTokenHash, registrationInviteScope } = tokenCrypto;
const { normalizeRateCardContent, sanitizeRateCardCtaUrl, toPublicRateCardContent, validateRateCardContentInput } =
  validation;
const {
  RATE_CARD_METRICS_RETRY_MS,
  RATE_CARD_METRICS_TTL_MS,
  buildRateCardMetricsCache,
  isRateCardMetricsFresh,
  markRateCardMetricsStale,
  normalizeRateCardMetricsCache,
  resolveRateCardMetrics,
} = metrics;
const { DEFAULT_RATE_CARD_CONTENT, RATE_CARD_FALLBACK_FOLLOWERS, RATE_CARD_FALLBACK_REELS_VIEWS } = defaults;

const originalSessionSecret = process.env.SESSION_SECRET;
afterEach(() => {
  if (originalSessionSecret === undefined) {
    delete process.env.SESSION_SECRET;
  } else {
    process.env.SESSION_SECRET = originalSessionSecret;
  }
});

describe("Rate card share token HMAC (fail-closed)", () => {
  test("throws when SESSION_SECRET is missing", () => {
    delete process.env.SESSION_SECRET;
    assert.throws(() => hashScopedToken(rateCardTokenScope(), "rc_abc123"), /SESSION_SECRET/);
  });

  test("verifies a matching token and rejects wrong, empty, revoked, and cross-scope tokens", () => {
    process.env.SESSION_SECRET = "test-session-secret-32-bytes-minimum";
    const rawToken = "rc_0123456789abcdef0123456789abcdef0123456789abcdef";
    const hash = hashScopedToken(rateCardTokenScope(), rawToken);

    assert.match(hash, /^[a-f0-9]{64}$/);
    assert.equal(verifyScopedTokenHash(rateCardTokenScope(), rawToken, hash), true);
    assert.equal(verifyScopedTokenHash(rateCardTokenScope(), `${rawToken}x`, hash), false);
    assert.equal(verifyScopedTokenHash(rateCardTokenScope(), "", hash), false);
    assert.equal(verifyScopedTokenHash(rateCardTokenScope(), rawToken, null), false, "revoked link has no hash");
    assert.equal(verifyScopedTokenHash(rateCardTokenScope(), rawToken, "not-a-hash"), false);
    assert.equal(
      verifyScopedTokenHash(registrationInviteScope("ev_1"), rawToken, hash),
      false,
      "a rate card token must not unlock an event invite",
    );
  });

  test("fails closed when SESSION_SECRET disappears after the hash was written", () => {
    process.env.SESSION_SECRET = "test-session-secret-32-bytes-minimum";
    const hash = hashScopedToken(rateCardTokenScope(), "rc_token");
    delete process.env.SESSION_SECRET;
    assert.equal(verifyScopedTokenHash(rateCardTokenScope(), "rc_token", hash), false);
  });
});

describe("Rate card CTA URL sanitizer", () => {
  test("allows https, mailto, and tel targets", () => {
    assert.equal(sanitizeRateCardCtaUrl("https://gdgjakarta.com/partnership"), "https://gdgjakarta.com/partnership");
    assert.equal(
      sanitizeRateCardCtaUrl("mailto:info@gdgjakarta.org?subject=Rate%20Card"),
      "mailto:info@gdgjakarta.org?subject=Rate%20Card",
    );
    assert.equal(sanitizeRateCardCtaUrl("tel:+622112345678"), "tel:+622112345678");
  });

  test("rejects script, data, insecure, protocol-relative, and empty targets", () => {
    assert.equal(sanitizeRateCardCtaUrl("javascript:alert(1)"), null);
    assert.equal(sanitizeRateCardCtaUrl("data:text/html;base64,PHNjcmlwdD4="), null);
    assert.equal(sanitizeRateCardCtaUrl("http://gdgjakarta.com"), null);
    assert.equal(sanitizeRateCardCtaUrl("//evil.example.com/phish"), null);
    assert.equal(sanitizeRateCardCtaUrl("   "), null);
    assert.equal(sanitizeRateCardCtaUrl(null), null);
  });
});

describe("Rate card content normalization", () => {
  test("merges a partial document over the defaults", () => {
    const content = normalizeRateCardContent({
      header: { title: "Custom Rate Card" },
    });
    assert.equal(content.header.title, "Custom Rate Card");
    assert.equal(content.header.badge, DEFAULT_RATE_CARD_CONTENT.header.badge);
    assert.equal(content.packages.length, DEFAULT_RATE_CARD_CONTENT.packages.length);
    assert.equal(content.singleServices.length, DEFAULT_RATE_CARD_CONTENT.singleServices.length);
    assert.equal(content.terms.length, DEFAULT_RATE_CARD_CONTENT.terms.length);
  });

  test("preserves explicitly saved empty arrays on read", () => {
    const content = normalizeRateCardContent({
      ...DEFAULT_RATE_CARD_CONTENT,
      packages: [],
      singleServices: [],
      terms: [],
    });
    assert.equal(content.packages.length, 0);
    assert.equal(content.singleServices.length, 0);
    assert.equal(content.terms.length, 0);
  });

  test("replaces an unsafe CTA URL with the default mailto target", () => {
    const content = normalizeRateCardContent({
      cta: { ...DEFAULT_RATE_CARD_CONTENT.cta, ctaUrl: "javascript:alert(1)" },
    });
    assert.equal(content.cta.ctaUrl, DEFAULT_RATE_CARD_CONTENT.cta.ctaUrl);
  });

  test("normalizes prices to integers and hides unknown pricing keys", () => {
    const content = normalizeRateCardContent({
      packages: [
        {
          id: "tier-custom",
          name: "Custom Tier",
          deliverables: ["1x Reel"],
          pricing: {
            "1_week": { readyToPostIdr: 1_234_567.8, withGdgProductionIdr: 2_000_000 },
            "2_weeks": { readyToPostIdr: "bad", withGdgProductionIdr: 3_000_000 },
          },
          isActive: false,
        },
      ],
    });
    assert.equal(content.packages[0].pricing["1_week"].readyToPostIdr, 1_234_568);
    assert.equal(
      content.packages[0].pricing["2_weeks"].readyToPostIdr,
      DEFAULT_RATE_CARD_CONTENT.packages[0].pricing["2_weeks"].readyToPostIdr,
      "an unparseable price falls back to the default tier price",
    );
    assert.equal(content.packages[0].isActive, false);
  });

  test("public projection strips organizer identity and never carries token fields", () => {
    const content = normalizeRateCardContent({ updatedBy: "organizer@gdgjakarta.org" });
    const projected = toPublicRateCardContent(content);
    assert.equal(projected.updatedBy, null);
    assert.equal("raw_token" in projected, false);
    assert.equal("token_hash" in projected, false);
  });
});

describe("Rate card Instagram metrics cache", () => {
  const now = Date.parse("2026-12-09T00:00:00Z");

  test("a fresh snapshot is reused for 6 hours", () => {
    const cache = buildRateCardMetricsCache({
      followersCount: 19_600,
      avgOrganicReelsViews: 9_400,
      reelsSampleSize: 12,
      now,
    });
    assert.equal(Date.parse(cache.expiresAt) - Date.parse(cache.fetchedAt), RATE_CARD_METRICS_TTL_MS);
    assert.equal(isRateCardMetricsFresh(cache, now + RATE_CARD_METRICS_TTL_MS - 1), true);
    assert.equal(isRateCardMetricsFresh(cache, now + RATE_CARD_METRICS_TTL_MS + 1), false);
  });

  test("manual override always wins and never triggers a refresh", () => {
    const cache = buildRateCardMetricsCache({
      followersCount: 1,
      avgOrganicReelsViews: 1,
      reelsSampleSize: 1,
      now,
    });
    const { metrics: resolved, needsRefresh } = resolveRateCardMetrics({
      override: {
        ...DEFAULT_RATE_CARD_CONTENT.metricsOverride,
        mode: "manual",
        followersCountOverride: 21_000,
        avgOrganicReelsViewsOverride: 12_500,
      },
      cache,
      now,
    });
    assert.equal(resolved.source, "manual_override");
    assert.equal(resolved.followersCount, 21_000);
    assert.equal(resolved.avgOrganicReelsViews, 12_500);
    assert.equal(needsRefresh, false);
  });

  test("fresh cache is served without refresh, stale cache is served with refresh", () => {
    const cache = buildRateCardMetricsCache({
      followersCount: 19_600,
      avgOrganicReelsViews: 9_400,
      reelsSampleSize: 12,
      now,
    });
    const override = { ...DEFAULT_RATE_CARD_CONTENT.metricsOverride, mode: "auto" };

    const fresh = resolveRateCardMetrics({ override, cache, now: now + 1_000 });
    assert.equal(fresh.metrics.source, "meta_cached");
    assert.equal(fresh.metrics.followersCount, 19_600);
    assert.equal(fresh.needsRefresh, false);

    const stale = resolveRateCardMetrics({ override, cache, now: now + RATE_CARD_METRICS_TTL_MS + 1 });
    assert.equal(stale.metrics.source, "meta_cached");
    assert.equal(stale.needsRefresh, true);
  });

  test("falls back to the published defaults when no cache exists", () => {
    const { metrics: resolved, needsRefresh } = resolveRateCardMetrics({
      override: { ...DEFAULT_RATE_CARD_CONTENT.metricsOverride, mode: "auto" },
      cache: null,
      now,
    });
    assert.equal(resolved.source, "fallback");
    assert.equal(resolved.followersCount, RATE_CARD_FALLBACK_FOLLOWERS);
    assert.equal(resolved.avgOrganicReelsViews, RATE_CARD_FALLBACK_REELS_VIEWS);
    assert.equal(needsRefresh, true);
  });

  test("a Meta error keeps the previous numbers and backs off for 15 minutes", () => {
    const cache = buildRateCardMetricsCache({
      followersCount: 19_600,
      avgOrganicReelsViews: 9_400,
      reelsSampleSize: 12,
      now: now - RATE_CARD_METRICS_TTL_MS - 1,
    });
    const stale = markRateCardMetricsStale(cache, "Meta rate limit", now);
    assert.equal(stale.status, "stale");
    assert.equal(stale.followersCount, 19_600);
    assert.equal(stale.avgOrganicReelsViews, 9_400);
    assert.equal(Date.parse(stale.expiresAt) - now, RATE_CARD_METRICS_RETRY_MS);
    assert.equal(isRateCardMetricsFresh(stale, now + 1), false);

    const override = { ...DEFAULT_RATE_CARD_CONTENT.metricsOverride, mode: "auto" };
    const withinBackoff = resolveRateCardMetrics({ override, cache: stale, now: now + 1 });
    assert.equal(withinBackoff.metrics.followersCount, 19_600);
    assert.equal(withinBackoff.needsRefresh, false);

    const afterBackoff = resolveRateCardMetrics({
      override,
      cache: stale,
      now: now + RATE_CARD_METRICS_RETRY_MS + 1,
    });
    assert.equal(afterBackoff.needsRefresh, true);
  });

  test("an initial Meta error with no prior cache still backs off for 15 minutes and preserves null counts", () => {
    const stale = markRateCardMetricsStale(null, "Invalid token", now);
    const decoded = normalizeRateCardMetricsCache({
      ...stale,
      followersCount: null,
      avgOrganicReelsViews: null,
    });
    assert.equal(decoded?.followersCount, null);
    assert.equal(decoded?.avgOrganicReelsViews, null);

    const override = { ...DEFAULT_RATE_CARD_CONTENT.metricsOverride, mode: "auto" };
    const withinBackoff = resolveRateCardMetrics({ override, cache: decoded, now: now + 5_000 });
    assert.equal(withinBackoff.metrics.source, "fallback");
    assert.equal(withinBackoff.metrics.followersCount, RATE_CARD_FALLBACK_FOLLOWERS);
    assert.equal(withinBackoff.needsRefresh, false);

    const afterBackoff = resolveRateCardMetrics({
      override,
      cache: decoded,
      now: now + RATE_CARD_METRICS_RETRY_MS + 1,
    });
    assert.equal(afterBackoff.needsRefresh, true);
  });
});

describe("Rate card strict save validation", () => {
  test("rejects invalid title, invalid email, unsafe CTA URL, and missing mode-specific pricing", () => {
    const emptyTitle = validateRateCardContentInput({
      ...DEFAULT_RATE_CARD_CONTENT,
      header: { ...DEFAULT_RATE_CARD_CONTENT.header, title: "   " },
    });
    assert.equal(emptyTitle.success, false);

    const badEmail = validateRateCardContentInput({
      ...DEFAULT_RATE_CARD_CONTENT,
      cta: { ...DEFAULT_RATE_CARD_CONTENT.cta, contactEmail: "not-an-email" },
    });
    assert.equal(badEmail.success, false);

    const unsafeUrl = validateRateCardContentInput({
      ...DEFAULT_RATE_CARD_CONTENT,
      cta: { ...DEFAULT_RATE_CARD_CONTENT.cta, ctaUrl: "javascript:alert(1)" },
    });
    assert.equal(unsafeUrl.success, false);

    const missingDurationPricing = validateRateCardContentInput({
      ...DEFAULT_RATE_CARD_CONTENT,
      singleServices: [
        {
          id: "svc-1",
          name: "Test",
          specifications: "",
          pricingMode: "duration",
          isActive: true,
        },
      ],
    });
    assert.equal(missingDurationPricing.success, false);
  });

  test("preserves intentionally empty arrays and trims/filters deliverables and perks on save", () => {
    const result = validateRateCardContentInput({
      ...DEFAULT_RATE_CARD_CONTENT,
      packages: [
        {
          ...DEFAULT_RATE_CARD_CONTENT.packages[0],
          deliverables: [
            "  1x Feed Post  ",
            "",
            { label: "  2x Instagram Story ", perks: [" D-7 ", "", " D-3 with Link Sticker "] },
            { label: "1x Broadcast", perks: ["  ", ""] },
            { label: "   ", perks: ["orphan perk"] },
          ],
        },
      ],
      singleServices: [],
      terms: [],
    });
    assert.equal(result.success, true);
    if (result.success) {
      assert.deepEqual(result.data.packages[0].deliverables, [
        "1x Feed Post",
        { label: "2x Instagram Story", perks: ["D-7", "D-3 with Link Sticker"] },
        "1x Broadcast",
      ]);
      assert.equal(result.data.singleServices.length, 0);
      assert.equal(result.data.terms.length, 0);
    }
  });

  test("normalizes and resolves non-PII audience insights without breaking legacy caches", () => {
    const now = Date.parse("2026-06-01T12:00:00.000Z");
    const legacy = normalizeRateCardMetricsCache({
      followersCount: 19600,
      avgOrganicReelsViews: 9000,
      reelsSampleSize: 12,
      fetchedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + RATE_CARD_METRICS_TTL_MS).toISOString(),
      status: "ok",
    });
    assert.equal(legacy?.insights, null);

    const withInsights = buildRateCardMetricsCache({
      followersCount: 20500,
      avgOrganicReelsViews: 11200,
      reelsSampleSize: 12,
      insights: {
        monthlyViews: 185000,
        monthlyReach: 92000,
        monthlyAccountsEngaged: 6440,
        engagementRatePct: 7,
        age: [
          { label: "18-24", pct: 44.2 },
          { label: "25-34", pct: 41.8 },
        ],
        gender: [
          { label: "Male", pct: 68.5 },
          { label: "Female", pct: 31.5 },
        ],
        topCities: [{ label: "Jakarta", pct: 52.1 }],
      },
      now,
    });
    const normalized = normalizeRateCardMetricsCache(withInsights);
    assert.equal(normalized?.insights?.monthlyViews, 185000);
    assert.equal(normalized?.insights?.engagementRatePct, 7);
    assert.equal(normalized?.insights?.age.length, 2);
    assert.equal(normalized?.insights?.topCities[0]?.label, "Jakarta");

    const resolved = resolveRateCardMetrics({
      override: DEFAULT_RATE_CARD_CONTENT.metricsOverride,
      cache: normalized,
      now,
    });
    assert.equal(resolved.metrics.insights?.monthlyReach, 92000);
  });
});
