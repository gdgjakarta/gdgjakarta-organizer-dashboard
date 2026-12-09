import type { RateCardContent } from "./types";

/** Fallback reach numbers used when Meta is unreachable and no manual override is set. */
export const RATE_CARD_FALLBACK_FOLLOWERS = 19_600;
export const RATE_CARD_FALLBACK_REELS_VIEWS = 9_000;

/**
 * Default English seed content, transcribed from the GDG Jakarta Media & Promotion Rate Card.
 * Organizers edit everything here from `/dashboard/rate-card`.
 */
export const DEFAULT_RATE_CARD_CONTENT: RateCardContent = {
  header: {
    badge: "Official Rate Card",
    title: "Media & Promotion Rate Card",
    subtitle:
      "Put your brand in front of Jakarta's developer community through Instagram, Reels, Broadcast Channels, and Discord.",
    updatedLabel: "Updated: Q4 2026",
    audienceLabel: "Tech & Software Professionals",
  },
  metricsOverride: {
    mode: "auto",
    followersCountOverride: null,
    avgOrganicReelsViewsOverride: null,
    followersCaption: "Engineers, PMs, Designers & Tech Talent",
    reelsCaption: "High engagement & viral potential",
    ecosystemValue: "Multi-Channel",
    ecosystemLabel: "Ecosystem Blast",
    ecosystemCaption: "IG Feed, Reels, Broadcast & Discord",
  },
  packagesFootnote:
    "Partner Assets (Ready to Post): poster/carousel designs, Reels videos, and captions are provided in full by the partner. + GDG Jakarta Design & Production: includes graphic design, Reels video editing, and copywriting by the GDG Jakarta team.",
  packages: [
    {
      id: "tier-1-growth",
      name: "Tier 1: Growth",
      subtitle: "Event & Webinar Promo",
      popular: false,
      deliverables: [
        { label: "1x Instagram Feed / Carousel Post", perks: ["Tag Post"] },
        { label: "2x Instagram Story", perks: ["Tag Post"] },
        "1x Instagram Broadcast Channel",
      ],
      pricing: {
        "1_week": { readyToPostIdr: 1_500_000, withGdgProductionIdr: 2_250_000 },
        "2_weeks": { readyToPostIdr: 2_100_000, withGdgProductionIdr: 2_850_000 },
        "1_month": { readyToPostIdr: 3_000_000, withGdgProductionIdr: 3_750_000 },
      },
      isActive: true,
    },
    {
      id: "tier-2-impact",
      name: "Tier 2: Impact",
      subtitle: "Recommended for maximum reach",
      badge: "Recommended",
      popular: true,
      deliverables: [
        { label: "1x High-Reach Reels Post", perks: ["Collaborator Post"] },
        { label: "3x Instagram Story", perks: ["Tag Post"] },
        "1x Instagram Broadcast Channel",
        "1x Newsletter Email",
      ],
      pricing: {
        "1_week": { readyToPostIdr: 2_750_000, withGdgProductionIdr: 4_000_000 },
        "2_weeks": { readyToPostIdr: 3_500_000, withGdgProductionIdr: 4_750_000 },
        "1_month": { readyToPostIdr: 4_750_000, withGdgProductionIdr: 6_000_000 },
      },
      isActive: true,
    },
    {
      id: "tier-3-enterprise-takeover",
      name: "Tier 3: Enterprise Takeover",
      subtitle: "Full campaign",
      popular: false,
      deliverables: [
        { label: "2x High-Reach Reels Posts", perks: ["Collaborator Post"] },
        {
          label: "1x Dedicated Carousel / Feed Post (for the selected display duration)",
          perks: ["Collaborator Post"],
        },
        { label: "5x Instagram Story", perks: ["Tag Post"] },
        "2x All-Channel Blasts (IG Broadcast Channel + Newsletter Email)",
        "Instagram Bio Link Placement for 3 Days",
      ],
      pricing: {
        "1_week": { readyToPostIdr: 4_500_000, withGdgProductionIdr: 6_500_000 },
        "2_weeks": { readyToPostIdr: 5_750_000, withGdgProductionIdr: 7_750_000 },
        "1_month": { readyToPostIdr: 7_500_000, withGdgProductionIdr: 9_500_000 },
      },
      isActive: true,
    },
  ],
  singleServices: [
    {
      id: "instagram-reels-collaborative",
      name: "Instagram Reels (Collaborative)",
      specifications: "1x High-Reach Reels + Invite Collaborator + Link in IG Story",
      pricingMode: "duration",
      pricing: {
        "1_week": { readyToPostIdr: 1_250_000, withGdgProductionIdr: 2_000_000 },
        "2_weeks": { readyToPostIdr: 1_750_000, withGdgProductionIdr: 2_500_000 },
        "1_month": { readyToPostIdr: 2_500_000, withGdgProductionIdr: 3_250_000 },
      },
      isActive: true,
    },
    {
      id: "carousel-feed-post",
      name: "Carousel / Feed Post",
      specifications: "1x Carousel / Feed Post (Non-Permanent) + Partner Tag + 1x IG Story",
      pricingMode: "duration",
      pricing: {
        "1_week": { readyToPostIdr: 850_000, withGdgProductionIdr: 1_350_000 },
        "2_weeks": { readyToPostIdr: 1_250_000, withGdgProductionIdr: 1_750_000 },
        "1_month": { readyToPostIdr: 1_850_000, withGdgProductionIdr: 2_350_000 },
      },
      isActive: true,
    },
    {
      id: "multi-channel-community-blast",
      name: "Multi-Channel Community Blast",
      specifications: "1x IG Story (24 Hours) + 1x IG Broadcast Channel + 1x Newsletter Email",
      pricingMode: "flat",
      flatPricing: { readyToPostIdr: 750_000, withGdgProductionIdr: 1_000_000 },
      productionLabel: "GDG Story Design & Copywriting",
      isActive: true,
    },
  ],
  barterProgram: {
    enabled: true,
    title: "Non-Profit & Community Barter Program",
    description:
      "Exclusively for non-profit community or campus events, GDG Jakarta offers a free Community Barter collaboration: 1x IG Story + Group Blast in exchange for logo placement, 2–3 complimentary ticket passes, or an exclusive ticket discount for GDG Jakarta members.",
  },
  terms: [
    {
      id: "term-1",
      number: 1,
      title: "Display Duration & Non-Permanent Status",
      body: "Feed and Carousel posts are non-permanent. The GDG Jakarta team will automatically archive the post once the 1-week, 2-week, or 1-month display period ends.",
    },
    {
      id: "term-2",
      number: 2,
      title: "Asset / Brief Submission Deadline (Max D-5)",
      body: "Ready-to-post assets (Partner Assets) or creative briefs and raw assets (GDG Production) must be submitted in full no later than D-5.",
      consequence:
        "Late submissions may be unilaterally rescheduled (non-refundable) or incur an Express Handling Fee of Rp 250,000.",
    },
    {
      id: "term-4",
      number: 3,
      title: "Payment Schedule & Settlement Consequences",
      body: "A minimum 50% down payment (DP) is required to lock the schedule, and 100% full payment must be received no later than D-1 before publishing.",
      consequence:
        "If payment is not received by publishing day, the campaign is fully cancelled and the down payment is forfeited (non-refundable).",
    },
  ],
  cta: {
    heading: "Ready to collaborate with GDG Jakarta?",
    contactEmail: "info@gdgjakarta.org",
    instagramHandle: "@gdgjakarta",
    ctaLabel: "Contact GDG Jakarta",
    ctaUrl: "mailto:info@gdgjakarta.org?subject=GDG%20Jakarta%20Rate%20Card%20Collaboration%20Inquiry",
  },
};
