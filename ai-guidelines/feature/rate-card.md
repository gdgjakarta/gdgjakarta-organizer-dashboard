# Rate Card Feature

Unlisted, secret-link-only media & promotion rate card for GDG Jakarta, managed entirely from the organizer
dashboard, with Instagram reach numbers pulled live from the Meta Graph API.

- Public page: `/rate-card?token=<secret>` (Executive Organizer only to manage, anyone with the link to read)
- Dashboard CMS: `/dashboard/rate-card`
- Storage: `rate_card_private/{content,access,metrics_cache}` (`isStrictOrganizer()` in `firestore.rules`)

---

## 1. Why it is built this way

The rate card contains commercial pricing that must not be indexed, must not be publicly listable, and must not leak
the share secret to third parties. It therefore never touches the publicly readable `content_settings` collection and
is never rendered from a statically cached route.

| Concern | Decision |
|---|---|
| Content storage | `rate_card_private/content` — organizer-only, never public |
| Share secret | Plaintext `raw_token` + HMAC-SHA256 `token_hash` in `rate_card_private/access` |
| Public read path | `src/server/rate-card-loader.ts` verifies the hash, then reads via the Firebase **service account** |
| Caching | `force-dynamic` + `Cache-Control: private, no-store` + `X-Robots-Tag: noindex` |
| Referrer leakage | `Referrer-Policy: no-referrer` so `?token=` never reaches an outbound link |
| Failure mode | Fail closed — missing `SESSION_SECRET`, missing service account, or a bad token all render the same neutral "not available" card |

---

## 2. Data model

`src/lib/rate-card/types.ts` is the single source of truth.

### `rate_card_private/content` — `RateCardContent`

| Field | Notes |
|---|---|
| `header` | `badge`, `title`, `subtitle`, `updatedLabel`, `audienceLabel` |
| `metricsOverride` | `mode: "auto" \| "manual"`, two numeric overrides, and the three caption strings rendered under the KPI cards |
| `packagesFootnote` | Explains Partner Assets vs. GDG production |
| `packages[]` | `RateCardPackage`: `name`, `subtitle`, `badge?`, `popular?`, `deliverables[]`, `pricing` per duration, `isActive` |
| `singleServices[]` | `RateCardSingleService`: `pricingMode: "duration" \| "flat"`, optional `productionLabel` column override, `isActive` |
| `barterProgram` | `enabled`, `title`, `description` |
| `terms[]` | `number`, `title`, `body`, optional `consequence` |
| `cta` | `heading`, `contactEmail`, `instagramHandle`, `ctaLabel`, `ctaUrl` (sanitized) |
| `updatedAt` / `updatedBy` | Stamped server-side on every save; stripped from the public projection |

Durations are fixed: `1_week`, `2_weeks`, `1_month` (`RATE_CARD_DURATION_KEYS` / `RATE_CARD_DURATION_LABELS`).
Every price is a `RateCardPricePair` — `readyToPostIdr` (partner supplies the assets) and
`withGdgProductionIdr` (GDG designs, edits the Reels, and writes the copy).

### `rate_card_private/access` — `RateCardAccessState`

`raw_token` (plaintext, so organizers can re-copy the link), `token_hash` (HMAC-SHA256), `rotated_at`, `updated_by`.
Only one active link exists at a time: rotating overwrites both fields, so the previous URL stops working immediately.

### `rate_card_private/metrics_cache` — `RateCardLiveMetrics`

`followersCount`, `avgOrganicReelsViews`, `reelsSampleSize`, `fetchedAt`, `expiresAt`, `status: "ok" | "stale"`,
`lastError`. Never rendered raw — the public page only ever sees `RateCardResolvedMetrics`.

---

## 3. Share token

`src/lib/cfp/token-crypto.ts` provides the scoped HMAC helpers reused across features:

```ts
rateCardTokenScope()                    // "rate_card:v1"
hashScopedToken(scope, rawToken)        // HMAC-SHA256 hex, throws without SESSION_SECRET
verifyScopedTokenHash(scope, raw, hash) // timing-safe, returns false on any failure
```

- `hashInviteToken` / `verifyInviteTokenHash` were refactored to delegate to these helpers, so CFP and volunteer
  invite tokens keep their exact previous behavior while gaining the shared scope separation.
- Scope separation means a rate card token can never unlock an event invite, and vice versa.
- Tokens are `rc_` + 24 random bytes (48 hex chars) from `node:crypto`.
- Verification is fail-closed: a missing `SESSION_SECRET`, a `null` hash (revoked), a malformed hash, or a
  cross-scope hash all return `false`.

---

## 4. Public page

| File | Role |
|---|---|
| `src/app/(external)/rate-card/page.tsx` | Server Component, `force-dynamic`, reads `?token=`, calls `loadPublicRateCard` |
| `.../_components/rate-card-view.tsx` | Client Component holding the duration + production-mode toggle state |
| `.../_components/rate-card-hero.tsx` | Masthead, 3 KPI cards, CTA + Print button |
| `.../_components/rate-card-packages.tsx` | 3 package cards + print-only full price matrix |
| `.../_components/rate-card-single-services.tsx` | A la carte rows + print-only matrix |
| `.../_components/rate-card-barter-terms.tsx` | Barter callout + numbered terms with consequence callouts |
| `.../_components/rate-card-invalid-token.tsx` | Neutral restricted-access card |
| `.../_components/rate-card-format.ts` | `formatRateCardCount`, `formatRateCardIdr`, `pickRateCardPrice`, `formatRateCardSyncedAt` |
| `.../loading.tsx` | Shimmer skeleton matching the real layout |

Behavior:

- Duration and production-mode toggles (`ToggleGroup`) are client state only — no round trip, no persisted preference.
- `Print / Save as PDF` calls `window.print()`. The full 6-column price matrices are `hidden print:block`, so a printed
  copy always contains every duration × production combination regardless of the toggle position.
- The floating homepage theme switcher (`homepage-theme-container.tsx`) and the public header/footer are
  `print:hidden`, so printed output is a clean document.
- Metadata sets `robots: { index: false, follow: false, nocache: true }` and `referrer: "no-referrer"`;
  `next.config.mjs` adds matching `Referrer-Policy`, `Cache-Control`, and `X-Robots-Tag` headers for `/rate-card`.

---

## 5. Instagram metrics pipeline

`fetchInstagramRateCardMetrics()` in `src/lib/instagram/client.ts` is deliberately small (2–3 Graph API calls):

1. `GET /{ig-user-id}?fields=followers_count` → `followersCount`
2. `GET /{ig-user-id}/media?fields=id,media_product_type,media_type,insights.metric(plays,total_interactions)&limit=25`
   → keep organic Reels only, average `plays` → `avgOrganicReelsViews`
3. If `META_AD_ACCOUNT_ID` is set, resolve boosted post IDs so paid reach is excluded from the average.

`src/lib/rate-card/metrics.ts` owns the cache policy:

| Constant | Value | Meaning |
|---|---|---|
| `RATE_CARD_METRICS_TTL_MS` | 6 hours | A fresh snapshot is reused without touching Meta |
| `RATE_CARD_METRICS_RETRY_MS` | 15 minutes | After a Meta error the snapshot is served but retried after 15 min |
| `RATE_CARD_FALLBACK_FOLLOWERS` | 19,600 | Used when no snapshot has ever been stored |
| `RATE_CARD_FALLBACK_REELS_VIEWS` | 9,000 | Same |

`resolveRateCardMetrics({ override, cache, now })` returns `{ metrics, needsRefresh }` with a strict precedence:

1. `manual_override` — organizer pinned the numbers, never refreshes
2. `meta_cached` — fresh or stale snapshot is served as-is
3. `fallback` — the hardcoded defaults above

Refresh happens **lazily on request** from `loadPublicRateCard` (no cron): when `needsRefresh` is true and the mode is
`auto`, the loader calls Meta, writes `metrics_cache`, and re-resolves. If Meta fails, the previous numbers are kept,
the cache is marked `stale` with a 15-minute `expiresAt`, and the public page still renders.

The dashboard's **Sync from Meta** button runs the same fetch through `syncRateCardMetricsAction` for an on-demand pull.

---

## 6. Dashboard CMS (`/dashboard/rate-card`)

| File | Role |
|---|---|
| `page.tsx` | Server Component, loads `getRateCardDashboardDataAction()` |
| `loading.tsx` | Shimmer skeleton |
| `.../_components/rate-card-dashboard.tsx` | State owner: content, saved snapshot, access, metrics, tabs, save/reset, `FloatingSaveBar`, `useUnsavedChanges` |
| `.../_components/rate-card-share-link-card.tsx` | Generate / Reveal / Copy / Open Preview / Rotate / Revoke with confirm dialogs |
| `.../_components/rate-card-instagram-metrics-card.tsx` | Live numbers, Sync button, manual-override switch + inputs |
| `.../_components/rate-card-hero-tab.tsx` | Header, reach captions, CTA |
| `.../_components/rate-card-packages-tab.tsx` | Add/remove packages, deliverables textarea, 3 × 2 price grid |
| `.../_components/rate-card-services-tab.tsx` | Add/remove services, flat vs. per-duration pricing mode |
| `.../_components/rate-card-barter-terms-tab.tsx` | Barter toggle + terms with optional consequence |
| `.../_components/rate-card-price-inputs.tsx` | Shared `RateCardPricePair` input pair |

- RBAC: `/dashboard/rate-card` is listed in `EXECUTIVE_ORGANIZER_ONLY_PREFIXES` (`src/middleware.ts`), and **every**
  server action re-checks `isAuthorizedExecutiveOrganizerSession()` — the middleware is not the only gate.
- Sidebar entry lives under **Content Management** with the `BadgeDollarSign` icon.
- Dirty tracking compares `JSON.stringify(content)` against the last saved snapshot; `FloatingSaveBar` and
  `UnsavedChangesDialog` handle save / discard / leave.
- **Reset Defaults** restores `DEFAULT_RATE_CARD_CONTENT` (the English pricing from the source rate card PDF) behind a
  confirmation dialog.

### Server actions (`src/server/rate-card-actions.ts`, `"use server"`)

| Action | Purpose |
|---|---|
| `getRateCardDashboardDataAction()` | One round trip: content + access + resolved metrics + `instagramConfigured` |
| `saveRateCardContentAction(input)` | Normalize → Zod validate → stamp `updatedAt`/`updatedBy` → patch → revalidate |
| `resetRateCardContentAction()` | Write `DEFAULT_RATE_CARD_CONTENT` |
| `generateRateCardTokenAction()` | Mint `rc_…`, store plaintext + hash, invalidate the previous link |
| `revokeRateCardTokenAction()` | Null both fields so the link 404s into the restricted card |
| `syncRateCardMetricsAction()` | Force a Meta pull, cache it, or record the 15-minute backoff on failure |

Every action revalidates both `/dashboard/rate-card` and `/rate-card`.

---

## 7. Validation & sanitization (`src/lib/rate-card/validation.ts`)

- `rateCardContentSchema` (Zod v4) bounds every string length, price, and list size.
- `sanitizeRateCardCtaUrl` allows only `https:`, `mailto:`, and `tel:`. `javascript:`, `data:`, `http:`,
  protocol-relative `//host`, and empty values all return `null`, and the normalizer falls back to the default mailto.
- `normalizeRateCardContent(unknown)` merges any partial document over `DEFAULT_RATE_CARD_CONTENT`, coerces prices to
  non-negative integers, drops unknown pricing keys, and repairs a missing `pricing`/`flatPricing` block.
- `toPublicRateCardContent(content)` strips `updatedBy` and guarantees no token fields reach the client.

---

## 8. Firestore rules

```rules
match /rate_card_private/{docId} {
  allow read, write: if isStrictOrganizer() && docId in ['content', 'access', 'metrics_cache'];
}
```

Anonymous visitors never read this collection directly. `loadPublicRateCard` uses
`getServiceAccountAccessToken("https://www.googleapis.com/auth/datastore")` with
`getFirestoreDocAsService` / `setFirestoreDocAsService`, which bypass rules by design — the token hash is the
authorization boundary, and it is verified before any content document is fetched.

---

## 9. Environment prerequisites

| Variable | Required for |
|---|---|
| `SESSION_SECRET` | Signing and verifying the share token (fail-closed without it) |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Anonymous public reads/writes through the service account |
| `INSTAGRAM_ACCESS_TOKEN` | Meta Graph API metrics |
| `INSTAGRAM_BUSINESS_ACCOUNT_ID` | Meta Graph API metrics |
| `META_AD_ACCOUNT_ID` (optional) | Excluding boosted/paid Reels from the average |

If `INSTAGRAM_*` is missing, the dashboard shows "Meta API is not configured on this environment" and the public page
serves the last cached snapshot or the hardcoded fallback — it never breaks.

---

## 10. Tests

`tests/rate-card/rate-card-invariants.test.mjs` (`node --test`) covers:

1. Token HMAC fail-closed behavior: missing `SESSION_SECRET`, wrong token, empty token, revoked (null) hash, malformed
   hash, and cross-scope replay from a registration invite scope.
2. CTA sanitizer allow-list and rejection list.
3. Content normalization: partial merge over defaults, unsafe CTA fallback, integer price coercion, unparseable price
   falling back to the default tier price.
4. Public projection stripping `updatedBy` and token fields.
5. Metrics: 6-hour TTL boundary, manual override precedence, fresh vs. stale cache, fallback when no cache exists, and
   the 15-minute stale backoff after a Meta error.

```bash
node --test tests/rate-card/rate-card-invariants.test.mjs
```

---

## 11. Operational notes

- **Rotating the link** invalidates the old URL instantly. Anyone holding a saved PDF keeps the content — the link is
  the only revocation surface.
- **Changing `SESSION_SECRET`** invalidates every existing share link (and every CFP/volunteer invite token). Regenerate
  the link after a secret rotation.
- The public page is `force-dynamic`, so every visit costs one Firestore read of `access` plus two reads of
  `content`/`metrics_cache`. Meta is only hit when the 6-hour TTL has elapsed.
- Never move this content into `content_settings`; that collection is publicly readable.
