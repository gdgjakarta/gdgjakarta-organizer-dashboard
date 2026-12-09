/**
 * GDG Jakarta Media & Promotion Rate Card — shared types.
 *
 * Content lives in the organizer-only `rate_card_private` collection (see `firestore.rules`), never in the
 * publicly readable `content_settings` collection, so pricing can only be read through a valid share token.
 */

export type RateCardDurationKey = "1_week" | "2_weeks" | "1_month";

export const RATE_CARD_DURATION_KEYS: readonly RateCardDurationKey[] = ["1_week", "2_weeks", "1_month"] as const;

export const RATE_CARD_DURATION_LABELS: Record<RateCardDurationKey, string> = {
  "1_week": "1 Week",
  "2_weeks": "2 Weeks",
  "1_month": "1 Month",
};

/** Partner-supplied assets vs. GDG-produced creative. */
export type RateCardProductionMode = "partner_assets" | "gdg_production";

export interface RateCardPricePair {
  /** Partner provides ready-to-post assets. */
  readyToPostIdr: number;
  /** Includes GDG graphic design, Reels editing, and copywriting. */
  withGdgProductionIdr: number;
}

export interface RateCardDeliverableItem {
  label: string;
  perks?: string[];
}

export type RateCardDeliverable = string | RateCardDeliverableItem;

export function toRateCardDeliverableItem(item: RateCardDeliverable): { label: string; perks: string[] } {
  if (typeof item === "string") {
    return { label: item, perks: [] };
  }
  return {
    label: item.label,
    perks: Array.isArray(item.perks) ? item.perks : [],
  };
}

export interface RateCardPackage {
  id: string;
  name: string;
  subtitle: string;
  badge?: string;
  popular?: boolean;
  deliverables: RateCardDeliverable[];
  pricing: Record<RateCardDurationKey, RateCardPricePair>;
  isActive: boolean;
}

export interface RateCardSingleService {
  id: string;
  name: string;
  specifications: string;
  pricingMode: "duration" | "flat";
  pricing?: Record<RateCardDurationKey, RateCardPricePair>;
  flatPricing?: RateCardPricePair;
  /** Optional label override for the "+ GDG production" column (e.g. "GDG Story Design & Copywriting"). */
  productionLabel?: string;
  isActive: boolean;
}

export interface RateCardBarterProgram {
  enabled: boolean;
  title: string;
  description: string;
}

export interface RateCardTerm {
  id: string;
  number: number;
  title: string;
  body: string;
  consequence?: string;
}

export interface RateCardMetricsOverride {
  mode: "auto" | "manual";
  followersCountOverride: number | null;
  avgOrganicReelsViewsOverride: number | null;
  followersCaption: string;
  reelsCaption: string;
  ecosystemValue: string;
  ecosystemLabel: string;
  ecosystemCaption: string;
}

export interface RateCardCtaConfig {
  heading: string;
  contactEmail: string;
  instagramHandle: string;
  ctaLabel: string;
  /** Strictly validated to `https:`, `mailto:`, or `tel:` (see `sanitizeRateCardCtaUrl`). */
  ctaUrl: string;
}

export interface RateCardHeader {
  badge: string;
  title: string;
  subtitle: string;
  updatedLabel: string;
  audienceLabel: string;
}

export interface RateCardContent {
  header: RateCardHeader;
  metricsOverride: RateCardMetricsOverride;
  packagesFootnote: string;
  packages: RateCardPackage[];
  singleServices: RateCardSingleService[];
  barterProgram: RateCardBarterProgram;
  terms: RateCardTerm[];
  cta: RateCardCtaConfig;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export interface RateCardDemographicSlice {
  label: string;
  pct: number;
}

/** Non-PII 30-day Instagram performance & follower demographic summary. */
export interface RateCardAudienceInsights {
  monthlyViews: number | null;
  monthlyReach: number | null;
  monthlyAccountsEngaged: number | null;
  engagementRatePct: number | null;
  age: RateCardDemographicSlice[];
  gender: RateCardDemographicSlice[];
  topCities: RateCardDemographicSlice[];
}

/** Raw Meta API snapshot persisted in `rate_card_private/metrics_cache`. */
export interface RateCardLiveMetrics {
  followersCount: number | null;
  avgOrganicReelsViews: number | null;
  reelsSampleSize: number;
  insights?: RateCardAudienceInsights | null;
  fetchedAt: string;
  /** Cache expiry. Normally `fetchedAt + 6h`; shortened to a retry backoff after a Meta error. */
  expiresAt: string;
  status: "ok" | "stale";
  lastError?: string | null;
}

export type RateCardMetricsSource = "meta_cached" | "manual_override" | "fallback";

/** Metrics as rendered on the public page (never carries raw Meta errors). */
export interface RateCardResolvedMetrics {
  followersCount: number;
  avgOrganicReelsViews: number;
  source: RateCardMetricsSource;
  lastSyncedAt: string | null;
  reelsSampleSize: number;
  insights?: RateCardAudienceInsights | null;
}

/** Organizer-facing share link state. `rawToken` never leaves the dashboard. */
export interface RateCardAccessState {
  hasActiveToken: boolean;
  rawToken: string | null;
  rotatedAt: string | null;
}

/** Everything the public page needs — nothing secret is included. */
export interface PublicRateCardData {
  content: RateCardContent;
  metrics: RateCardResolvedMetrics;
}

/** Everything the organizer dashboard needs on first paint. */
export interface RateCardDashboardData {
  content: RateCardContent;
  access: RateCardAccessState;
  metrics: RateCardResolvedMetrics;
  instagramConfigured: boolean;
}
