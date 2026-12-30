"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { toast } from "sonner";

import { revalidateDashboardPath } from "@/server/server-actions";

import {
  DEFAULT_ATTENDEE_COMPANIES_CONTENT,
  DEFAULT_BRAND_GUIDELINES_CONTENT,
  DEFAULT_CAPTURED_MOMENTS_CONTENT,
  DEFAULT_DOCUMENTATION_GUIDELINE_CONTENT,
  DEFAULT_FAQ_CONTENT,
  DEFAULT_FEATURED_EVENT_CONTENT,
  DEFAULT_PARTNERSHIP_CONTENT,
  DEFAULT_PAYMENT_POLICY_CONTENT,
} from "./defaults";
import type {
  AttendeeCompaniesContent,
  BrandGuidelinesContent,
  CapturedMomentsContent,
  DocumentationGuidelineContent,
  FaqContent,
  FeaturedEventContent,
  PartnershipContent,
  PaymentPolicyContent,
} from "./types";

// NOTE: `@/lib/firestore/client` is always loaded via dynamic `import()` so that
// `firebase/firestore` never ends up in the server / Cloudflare Worker bundle (see dev-note.md).

type ContentKind =
  | "faq"
  | "partnership"
  | "featuredEvent"
  | "paymentPolicy"
  | "documentationGuideline"
  | "capturedMoments"
  | "attendeeCompanies"
  | "brandGuidelines";

interface ContentConfig<T> {
  cacheKey: string;
  defaults: T;
  revalidatePaths: string[];
  label: string;
  load: () => Promise<T | null>;
  save: (content: T) => Promise<void>;
  subscribe: (onUpdate: (content: T) => void) => Promise<() => void>;
}

const CONFIGS: {
  faq: ContentConfig<FaqContent>;
  partnership: ContentConfig<PartnershipContent>;
  featuredEvent: ContentConfig<FeaturedEventContent>;
  paymentPolicy: ContentConfig<PaymentPolicyContent>;
  documentationGuideline: ContentConfig<DocumentationGuidelineContent>;
  capturedMoments: ContentConfig<CapturedMomentsContent>;
  attendeeCompanies: ContentConfig<AttendeeCompaniesContent>;
  brandGuidelines: ContentConfig<BrandGuidelinesContent>;
} = {
  faq: {
    cacheKey: "gdg_faq_content_cache",
    defaults: DEFAULT_FAQ_CONTENT,
    revalidatePaths: ["/faq", "/dashboard/faq"],
    label: "FAQ",
    load: async () => (await import("@/lib/firestore/client")).getFaqContentDoc(),
    save: async (content) => (await import("@/lib/firestore/client")).saveFaqContentDoc(content),
    subscribe: async (onUpdate) => (await import("@/lib/firestore/client")).subscribeFaqContentDoc(onUpdate),
  },
  partnership: {
    cacheKey: "gdg_partnership_content_cache",
    defaults: DEFAULT_PARTNERSHIP_CONTENT,
    revalidatePaths: ["/partnership", "/dashboard/partnership"],
    label: "Partnership",
    load: async () => (await import("@/lib/firestore/client")).getPartnershipContentDoc(),
    save: async (content) => (await import("@/lib/firestore/client")).savePartnershipContentDoc(content),
    subscribe: async (onUpdate) => (await import("@/lib/firestore/client")).subscribePartnershipContentDoc(onUpdate),
  },
  featuredEvent: {
    cacheKey: "gdg_featured_event_cache",
    defaults: DEFAULT_FEATURED_EVENT_CONTENT,
    revalidatePaths: ["/", "/dashboard/featured-event"],
    label: "Featured Event",
    load: async () => (await import("@/lib/firestore/client")).getFeaturedEventContentDoc(),
    save: async (content) => (await import("@/lib/firestore/client")).saveFeaturedEventContentDoc(content),
    subscribe: async (onUpdate) => (await import("@/lib/firestore/client")).subscribeFeaturedEventContentDoc(onUpdate),
  },
  paymentPolicy: {
    cacheKey: "gdg_payment_policy_content_cache",
    defaults: DEFAULT_PAYMENT_POLICY_CONTENT,
    revalidatePaths: ["/payment-policy", "/faq", "/dashboard/faq"],
    label: "Payment Policy",
    load: async () => (await import("@/lib/firestore/client")).getPaymentPolicyContentDoc(),
    save: async (content) => (await import("@/lib/firestore/client")).savePaymentPolicyContentDoc(content),
    subscribe: async (onUpdate) => (await import("@/lib/firestore/client")).subscribePaymentPolicyContentDoc(onUpdate),
  },
  documentationGuideline: {
    cacheKey: "gdg_documentation_guideline_content_cache",
    defaults: DEFAULT_DOCUMENTATION_GUIDELINE_CONTENT,
    revalidatePaths: ["/documentation-guideline", "/dashboard/documentation-guideline"],
    label: "Documentation Guideline",
    load: async () => (await import("@/lib/firestore/client")).getDocumentationGuidelineContentDoc(),
    save: async (content) => (await import("@/lib/firestore/client")).saveDocumentationGuidelineContentDoc(content),
    subscribe: async (onUpdate) =>
      (await import("@/lib/firestore/client")).subscribeDocumentationGuidelineContentDoc(onUpdate),
  },
  capturedMoments: {
    cacheKey: "gdg_captured_moments_content_cache",
    defaults: DEFAULT_CAPTURED_MOMENTS_CONTENT,
    revalidatePaths: ["/", "/dashboard/captured-moments"],
    label: "Captured Moments",
    load: async () => (await import("@/lib/firestore/client")).getCapturedMomentsContentDoc(),
    save: async (content) => (await import("@/lib/firestore/client")).saveCapturedMomentsContentDoc(content),
    subscribe: async (onUpdate) =>
      (await import("@/lib/firestore/client")).subscribeCapturedMomentsContentDoc(onUpdate),
  },
  attendeeCompanies: {
    cacheKey: "gdg_attendee_companies_content_cache",
    defaults: DEFAULT_ATTENDEE_COMPANIES_CONTENT,
    revalidatePaths: ["/partnership", "/dashboard/attendee-companies"],
    label: "Attendee Companies",
    load: async () => (await import("@/lib/firestore/client")).getAttendeeCompaniesContentDoc(),
    save: async (content) => (await import("@/lib/firestore/client")).saveAttendeeCompaniesContentDoc(content),
    subscribe: async (onUpdate) =>
      (await import("@/lib/firestore/client")).subscribeAttendeeCompaniesContentDoc(onUpdate),
  },
  brandGuidelines: {
    cacheKey: "gdg_brand_guidelines_content_cache",
    defaults: DEFAULT_BRAND_GUIDELINES_CONTENT,
    revalidatePaths: ["/brand-guidelines", "/dashboard/brand-guidelines"],
    label: "Brand Guidelines",
    load: async () => (await import("@/lib/firestore/client")).getBrandGuidelinesContentDoc(),
    save: async (content) => (await import("@/lib/firestore/client")).saveBrandGuidelinesContentDoc(content),
    subscribe: async (onUpdate) =>
      (await import("@/lib/firestore/client")).subscribeBrandGuidelinesContentDoc(onUpdate),
  },
};

function writeCache<T>(key: string, value: T) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota / privacy-mode errors; cache is best-effort only.
  }
}

export function fastCanonicalStringify(obj: unknown): string {
  if (obj === null || typeof obj !== "object") {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return `[${obj.map(fastCanonicalStringify).join(",")}]`;
  }
  const keys = Object.keys(obj as Record<string, unknown>).sort();
  return `{${keys
    .filter((k) => (obj as Record<string, unknown>)[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${fastCanonicalStringify((obj as Record<string, unknown>)[k])}`)
    .join(",")}}`;
}

function useContent<T extends object>(config: ContentConfig<T>) {
  // Always start from defaults so server and client render the same markup (no hydration mismatch).
  const [content, setContent] = useState<T>(config.defaults);
  const [savedContent, setSavedContent] = useState<T>(config.defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const hasUserEditedRef = useRef({ edited: false });

  const hasChanges = useMemo(() => {
    return fastCanonicalStringify(content) !== fastCanonicalStringify(savedContent);
  }, [content, savedContent]);

  const updateContent: typeof setContent = useCallback((value) => {
    hasUserEditedRef.current.edited = true;
    setContent(value);
  }, []);

  const discardChanges = useCallback(() => {
    setContent(savedContent);
    hasUserEditedRef.current.edited = false;
  }, [savedContent]);

  useEffect(() => {
    let isMounted = true;

    try {
      const cached = localStorage.getItem(config.cacheKey);
      if (cached) {
        const parsed = { ...config.defaults, ...(JSON.parse(cached) as Partial<T>) };
        setContent(parsed);
        setSavedContent(parsed);
      }
    } catch {
      // Ignore malformed cache.
    }

    const apply = (data: T) => {
      if (!isMounted) return;
      const merged = { ...config.defaults, ...data };
      if (!hasUserEditedRef.current.edited) {
        setContent(merged);
        setSavedContent(merged);
      } else {
        setSavedContent(merged);
      }
      writeCache(config.cacheKey, merged);
    };

    config
      .load()
      .then((data) => {
        if (data) apply(data);
      })
      .catch((err: unknown) => console.warn(`[use${config.label}Content] load error:`, err))
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [config]);

  const saveContent = useCallback(
    async (newContent: T) => {
      setSaving(true);
      try {
        await config.save(newContent);
        setContent(newContent);
        setSavedContent(newContent);
        hasUserEditedRef.current.edited = false;
        writeCache(config.cacheKey, newContent);
        await Promise.all(config.revalidatePaths.map((p) => revalidateDashboardPath(p)));
        toast.success(`${config.label} content saved`, {
          description: "Your changes are now live on the public page.",
        });
        return true;
      } catch (err) {
        console.error(`[use${config.label}Content] save error:`, err);
        toast.error(`Failed to save ${config.label} content`, {
          description: err instanceof Error ? err.message : "Please check your connection and permissions.",
        });
        return false;
      } finally {
        setSaving(false);
      }
    },
    [config],
  );

  const resetToDefaults = useCallback(() => saveContent(config.defaults), [saveContent, config]);

  return {
    content,
    setContent: updateContent,
    savedContent,
    hasChanges,
    discardChanges,
    loading,
    saving,
    saveContent,
    resetToDefaults,
  };
}

export function useFaqContent() {
  return useContent(CONFIGS.faq);
}

export function usePartnershipContent() {
  return useContent(CONFIGS.partnership);
}

export function useFeaturedEventContent() {
  return useContent(CONFIGS.featuredEvent);
}

export function usePaymentPolicyContent() {
  return useContent(CONFIGS.paymentPolicy);
}

export function useDocumentationGuidelineContent() {
  return useContent(CONFIGS.documentationGuideline);
}

export function useCapturedMomentsContent() {
  return useContent(CONFIGS.capturedMoments);
}

export function useAttendeeCompaniesContent() {
  return useContent(CONFIGS.attendeeCompanies);
}

export function useBrandGuidelinesContent() {
  return useContent(CONFIGS.brandGuidelines);
}

export type { ContentKind };
