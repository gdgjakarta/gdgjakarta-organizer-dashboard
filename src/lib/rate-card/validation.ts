import { z } from "zod";

import { DEFAULT_RATE_CARD_CONTENT } from "./defaults";
import {
  RATE_CARD_DURATION_KEYS,
  type RateCardContent,
  type RateCardDurationKey,
  type RateCardPricePair,
} from "./types";

const MAX_IDR = 1_000_000_000;

const pricePairSchema = z.object({
  readyToPostIdr: z.number().int().min(0).max(MAX_IDR),
  withGdgProductionIdr: z.number().int().min(0).max(MAX_IDR),
});

const durationPricingSchema = z.object({
  "1_week": pricePairSchema,
  "2_weeks": pricePairSchema,
  "1_month": pricePairSchema,
});

const headerSchema = z.object({
  badge: z.string().trim().max(80),
  title: z.string().trim().min(1).max(140),
  subtitle: z.string().trim().max(2000),
  updatedLabel: z.string().trim().max(80),
  audienceLabel: z.string().trim().max(120),
});

const metricsOverrideSchema = z.object({
  mode: z.enum(["auto", "manual"]),
  followersCountOverride: z.number().int().min(0).max(MAX_IDR).nullable(),
  avgOrganicReelsViewsOverride: z.number().int().min(0).max(MAX_IDR).nullable(),
  followersCaption: z.string().trim().max(160),
  reelsCaption: z.string().trim().max(160),
  ecosystemValue: z.string().trim().max(60),
  ecosystemLabel: z.string().trim().max(60),
  ecosystemCaption: z.string().trim().max(160),
});

const deliverableItemSchema = z.union([
  z.string().trim().min(1).max(240),
  z.object({
    label: z.string().trim().min(1).max(240),
    perks: z.array(z.string().trim().min(1).max(200)).max(12).optional(),
  }),
]);

const packageSchema = z.object({
  id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(80),
  subtitle: z.string().trim().max(160),
  badge: z.string().trim().max(40).optional(),
  popular: z.boolean().optional(),
  deliverables: z.array(deliverableItemSchema).max(12),
  pricing: durationPricingSchema,
  isActive: z.boolean(),
});

const singleServiceSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    name: z.string().trim().min(1).max(80),
    specifications: z.string().trim().max(240),
    pricingMode: z.enum(["duration", "flat"]),
    pricing: durationPricingSchema.optional(),
    flatPricing: pricePairSchema.optional(),
    productionLabel: z.string().trim().max(80).optional(),
    isActive: z.boolean(),
  })
  .superRefine((service, ctx) => {
    if (service.pricingMode === "duration" && !service.pricing) {
      ctx.addIssue({
        code: "custom",
        path: ["pricing"],
        message: "Duration pricing is required when pricing mode is duration.",
      });
    }
    if (service.pricingMode === "flat" && !service.flatPricing) {
      ctx.addIssue({
        code: "custom",
        path: ["flatPricing"],
        message: "Flat pricing is required when pricing mode is flat.",
      });
    }
  });

const barterProgramSchema = z.object({
  enabled: z.boolean(),
  title: z.string().trim().max(120),
  description: z.string().trim().max(4000),
});

const termSchema = z.object({
  id: z.string().trim().min(1).max(64),
  number: z.number().int().min(1).max(99),
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().max(4000),
  consequence: z.string().trim().max(2000).optional(),
});

const ctaSchema = z.object({
  heading: z.string().trim().max(160),
  contactEmail: z.email().max(160),
  instagramHandle: z.string().trim().max(60),
  ctaLabel: z.string().trim().max(60),
  ctaUrl: z.string().trim().max(400),
});

export const rateCardContentSchema = z.object({
  header: headerSchema,
  metricsOverride: metricsOverrideSchema,
  packagesFootnote: z.string().trim().max(4000),
  packages: z.array(packageSchema).max(12),
  singleServices: z.array(singleServiceSchema).max(12),
  barterProgram: barterProgramSchema,
  terms: z.array(termSchema).max(12),
  cta: ctaSchema,
});

export type RateCardContentInput = z.input<typeof rateCardContentSchema>;

const ALLOWED_CTA_PROTOCOLS = ["https:", "mailto:", "tel:"];

/**
 * Rejects `javascript:`, `data:`, protocol-relative (`//evil.com`), and plain `http:` targets so a compromised or
 * careless CMS edit can never inject a script URL into the public share page.
 * Returns `null` when the URL is not allowed.
 */
export function sanitizeRateCardCtaUrl(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  if (value.startsWith("//")) return null;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (!ALLOWED_CTA_PROTOCOLS.includes(parsed.protocol)) return null;
  return value;
}

const DEFAULT_SERVICE_PRICING = DEFAULT_RATE_CARD_CONTENT.singleServices[0]?.pricing ?? {
  "1_week": { readyToPostIdr: 0, withGdgProductionIdr: 0 },
  "2_weeks": { readyToPostIdr: 0, withGdgProductionIdr: 0 },
  "1_month": { readyToPostIdr: 0, withGdgProductionIdr: 0 },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function toPricePair(value: unknown, fallback: RateCardPricePair): RateCardPricePair {
  const record = asRecord(value);
  const ready = Number(record.readyToPostIdr);
  const produced = Number(record.withGdgProductionIdr);
  return {
    readyToPostIdr: Number.isFinite(ready) && ready >= 0 ? Math.round(ready) : fallback.readyToPostIdr,
    withGdgProductionIdr:
      Number.isFinite(produced) && produced >= 0 ? Math.round(produced) : fallback.withGdgProductionIdr,
  };
}

function toDurationPricing(
  value: unknown,
  fallback: Record<RateCardDurationKey, RateCardPricePair>,
): Record<RateCardDurationKey, RateCardPricePair> {
  const record = asRecord(value);
  const result = {} as Record<RateCardDurationKey, RateCardPricePair>;
  for (const key of RATE_CARD_DURATION_KEYS) {
    result[key] = toPricePair(record[key], fallback[key]);
  }
  return result;
}

/**
 * Merges a raw Firestore document over the defaults and validates it.
 * Unknown / malformed values fall back to defaults instead of throwing, so a partially written document can never
 * break the public page. Returns `DEFAULT_RATE_CARD_CONTENT` when the merged shape is still invalid.
 */
export function normalizeRateCardContent(raw: unknown): RateCardContent {
  const doc = asRecord(raw);
  const defaults = DEFAULT_RATE_CARD_CONTENT;

  const header = asRecord(doc.header);
  const metricsOverride = asRecord(doc.metricsOverride);
  const barterProgram = asRecord(doc.barterProgram);
  const cta = asRecord(doc.cta);

  const packages = asArray(doc.packages)
    .map((item, index) => {
      const record = asRecord(item);
      const fallback = defaults.packages[index] ?? defaults.packages[0];
      return {
        id: String(record.id ?? fallback.id),
        name: String(record.name ?? fallback.name),
        subtitle: String(record.subtitle ?? ""),
        badge: typeof record.badge === "string" && record.badge.trim() ? record.badge : undefined,
        popular: Boolean(record.popular),
        deliverables: asArray(record.deliverables)
          .map((d) => {
            if (typeof d === "string") return d.trim();
            if (isRecord(d)) {
              const label = String(d.label ?? "").trim();
              if (!label) return "";
              const perks = asArray(d.perks)
                .map((p) => String(p ?? "").trim())
                .filter(Boolean);
              return perks.length > 0 ? { label, perks } : label;
            }
            return "";
          })
          .filter((d) => d !== ""),
        pricing: toDurationPricing(record.pricing, fallback.pricing),
        isActive: record.isActive === undefined ? true : Boolean(record.isActive),
      };
    })
    .filter((item) => item.id && item.name);

  const singleServices = asArray(doc.singleServices)
    .map((item, index) => {
      const record = asRecord(item);
      const fallback = defaults.singleServices[index] ?? defaults.singleServices[0];
      const pricingMode = record.pricingMode === "flat" ? "flat" : "duration";
      const durationFallback = fallback.pricing ?? DEFAULT_SERVICE_PRICING;
      const flatFallback = fallback.flatPricing ?? { readyToPostIdr: 0, withGdgProductionIdr: 0 };
      return {
        id: String(record.id ?? fallback.id),
        name: String(record.name ?? fallback.name),
        specifications: String(record.specifications ?? ""),
        pricingMode,
        pricing: pricingMode === "duration" ? toDurationPricing(record.pricing, durationFallback) : undefined,
        flatPricing: pricingMode === "flat" ? toPricePair(record.flatPricing, flatFallback) : undefined,
        productionLabel:
          typeof record.productionLabel === "string" && record.productionLabel.trim()
            ? record.productionLabel
            : undefined,
        isActive: record.isActive === undefined ? true : Boolean(record.isActive),
      };
    })
    .filter((item) => item.id && item.name);

  const terms = asArray(doc.terms)
    .map((item, index) => {
      const record = asRecord(item);
      const fallback = defaults.terms[index] ?? defaults.terms[0];
      return {
        id: String(record.id ?? fallback.id),
        number: Number.isFinite(Number(record.number)) ? Number(record.number) : index + 1,
        title: String(record.title ?? fallback.title),
        body: String(record.body ?? ""),
        consequence:
          typeof record.consequence === "string" && record.consequence.trim() ? record.consequence : undefined,
      };
    })
    .filter((item) => item.id && item.title);

  const merged = {
    header: {
      badge: String(header.badge ?? defaults.header.badge),
      title: String(header.title ?? defaults.header.title),
      subtitle: String(header.subtitle ?? defaults.header.subtitle),
      updatedLabel: String(header.updatedLabel ?? defaults.header.updatedLabel),
      audienceLabel: String(header.audienceLabel ?? defaults.header.audienceLabel),
    },
    metricsOverride: {
      mode: metricsOverride.mode === "manual" ? "manual" : "auto",
      followersCountOverride: toNullableNumber(metricsOverride.followersCountOverride),
      avgOrganicReelsViewsOverride: toNullableNumber(metricsOverride.avgOrganicReelsViewsOverride),
      followersCaption: String(metricsOverride.followersCaption ?? defaults.metricsOverride.followersCaption),
      reelsCaption: String(metricsOverride.reelsCaption ?? defaults.metricsOverride.reelsCaption),
      ecosystemValue: String(metricsOverride.ecosystemValue ?? defaults.metricsOverride.ecosystemValue),
      ecosystemLabel: String(metricsOverride.ecosystemLabel ?? defaults.metricsOverride.ecosystemLabel),
      ecosystemCaption: String(metricsOverride.ecosystemCaption ?? defaults.metricsOverride.ecosystemCaption),
    },
    packagesFootnote: String(doc.packagesFootnote ?? defaults.packagesFootnote),
    packages: Array.isArray(doc.packages) ? packages : defaults.packages,
    singleServices: Array.isArray(doc.singleServices) ? singleServices : defaults.singleServices,
    barterProgram: {
      enabled: barterProgram.enabled === undefined ? defaults.barterProgram.enabled : Boolean(barterProgram.enabled),
      title: String(barterProgram.title ?? defaults.barterProgram.title),
      description: String(barterProgram.description ?? defaults.barterProgram.description),
    },
    terms: Array.isArray(doc.terms) ? terms : defaults.terms,
    cta: {
      heading: String(cta.heading ?? defaults.cta.heading),
      contactEmail: String(cta.contactEmail ?? defaults.cta.contactEmail),
      instagramHandle: String(cta.instagramHandle ?? defaults.cta.instagramHandle),
      ctaLabel: String(cta.ctaLabel ?? defaults.cta.ctaLabel),
      ctaUrl: sanitizeRateCardCtaUrl(String(cta.ctaUrl ?? "")) ?? defaults.cta.ctaUrl,
    },
    updatedAt: typeof doc.updatedAt === "string" ? doc.updatedAt : null,
    updatedBy: typeof doc.updatedBy === "string" ? doc.updatedBy : null,
  };

  const parsed = rateCardContentSchema.safeParse(merged);
  if (!parsed.success) {
    console.warn("[rate-card] Invalid content document, falling back to defaults:", parsed.error.issues);
    return defaults;
  }

  return {
    ...parsed.data,
    packages: parsed.data.packages.map((pkg) => ({ ...pkg, badge: pkg.badge || undefined })),
    singleServices: parsed.data.singleServices.map((service) => ({
      ...service,
      productionLabel: service.productionLabel || undefined,
    })),
    terms: parsed.data.terms.map((term) => ({ ...term, consequence: term.consequence || undefined })),
    updatedAt: merged.updatedAt,
    updatedBy: merged.updatedBy,
  };
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : null;
}

/**
 * Strictly validates organizer-submitted rate card content before saving to Firestore.
 * Unlike `normalizeRateCardContent`, invalid inputs are rejected with a clear error instead of falling back to defaults.
 */
export function validateRateCardContentInput(
  input: unknown,
): { success: true; data: RateCardContent } | { success: false; error: string } {
  const prepared = isRecord(input)
    ? {
        ...input,
        packages: Array.isArray(input.packages)
          ? input.packages.map((pkg) =>
              isRecord(pkg) && Array.isArray(pkg.deliverables)
                ? {
                    ...pkg,
                    deliverables: pkg.deliverables
                      .map((entry) => {
                        if (typeof entry === "string") return entry.trim();
                        if (isRecord(entry)) {
                          const label = typeof entry.label === "string" ? entry.label.trim() : "";
                          if (!label) return "";
                          const perks = Array.isArray(entry.perks)
                            ? entry.perks.map((p) => (typeof p === "string" ? p.trim() : "")).filter((p) => p !== "")
                            : [];
                          return perks.length > 0 ? { label, perks } : label;
                        }
                        return entry;
                      })
                      .filter((entry) => entry !== ""),
                  }
                : pkg,
            )
          : input.packages,
      }
    : input;

  const parsed = rateCardContentSchema.safeParse(prepared);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path?.length ? `${issue.path.join(".")}: ` : "";
    return { success: false, error: `${path}${issue?.message || "Invalid rate card content."}` };
  }

  const sanitizedCtaUrl = sanitizeRateCardCtaUrl(parsed.data.cta.ctaUrl);
  if (!sanitizedCtaUrl) {
    return { success: false, error: "CTA button URL must use https:, mailto:, or tel:." };
  }

  return {
    success: true,
    data: {
      ...parsed.data,
      packages: parsed.data.packages.map((pkg) => ({ ...pkg, badge: pkg.badge || undefined })),
      singleServices: parsed.data.singleServices.map((service) => ({
        ...service,
        pricing: service.pricingMode === "duration" ? service.pricing : undefined,
        flatPricing: service.pricingMode === "flat" ? service.flatPricing : undefined,
        productionLabel: service.productionLabel || undefined,
      })),
      terms: parsed.data.terms.map((term, index) => ({
        ...term,
        number: index + 1,
        consequence: term.consequence || undefined,
      })),
      cta: { ...parsed.data.cta, ctaUrl: sanitizedCtaUrl },
    },
  };
}

/** Drops organizer identity before sending content to the public page. */
export function toPublicRateCardContent(content: RateCardContent): RateCardContent {
  return { ...content, updatedBy: null };
}
