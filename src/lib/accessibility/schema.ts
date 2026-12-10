import { z } from "zod";

export const ACCESSIBILITY_STATUSES = [
  "none",
  "yes",
  "prefer_not_to_say",
] as const;

export type AccessibilityStatus = (typeof ACCESSIBILITY_STATUSES)[number];

export const ACCESSIBILITY_NEED_OPTIONS = [
  {
    value: "wheelchair_access",
    label: "Wheelchair / step-free access",
  },
  {
    value: "sign_language_interpreter",
    label: "Sign language interpreter",
  },
  {
    value: "visual_support",
    label: "Visual support (large print / front seating)",
  },
  {
    value: "quiet_sensory_space",
    label: "Quiet / sensory-friendly space",
  },
  {
    value: "priority_seating",
    label: "Priority seating",
  },
  {
    value: "other",
    label: "Other (please specify)",
  },
] as const;

export type AccessibilityNeedOption =
  (typeof ACCESSIBILITY_NEED_OPTIONS)[number]["value"];

const ACCESSIBILITY_NEED_VALUES = ACCESSIBILITY_NEED_OPTIONS.map(
  (opt) => opt.value,
) as [AccessibilityNeedOption, ...AccessibilityNeedOption[]];

const ACCESSIBILITY_NEED_LABEL_MAP: Record<AccessibilityNeedOption, string> =
  Object.fromEntries(
    ACCESSIBILITY_NEED_OPTIONS.map((opt) => [opt.value, opt.label]),
  ) as Record<AccessibilityNeedOption, string>;

export interface AccessibilityFields {
  accessibility_status?: AccessibilityStatus;
  accessibility_needs?: AccessibilityNeedOption[];
  accessibility_notes?: string;
}

export interface FeedbackAccessibilityFields {
  accessibility_rating?: number;
  accessibility_feedback?: string;
}

export const ACCESSIBILITY_NOTES_MAX_LENGTH = 500;

const accessibilityNeedEnum = z.enum(ACCESSIBILITY_NEED_VALUES);

export const accessibilitySchema = z
  .object({
    accessibility_status: z.enum(ACCESSIBILITY_STATUSES, {
      message: "Please select an accessibility option.",
    }),
    accessibility_needs: z.array(accessibilityNeedEnum).optional().default([]),
    accessibility_notes: z.string().optional().default(""),
  })
  .superRefine((val, ctx) => {
    const trimmedNotes = (val.accessibility_notes ?? "").trim();

    if (val.accessibility_status === "yes") {
      const uniqueNeeds = Array.from(new Set(val.accessibility_needs ?? []));
      if (uniqueNeeds.length < 1 || uniqueNeeds.length > ACCESSIBILITY_NEED_OPTIONS.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["accessibility_needs"],
          message: "Please select at least one accessibility need.",
        });
      }

      if (uniqueNeeds.includes("other")) {
        if (trimmedNotes.length < 1) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["accessibility_notes"],
            message: "Please describe your accessibility needs when selecting Other.",
          });
        } else if (trimmedNotes.length > ACCESSIBILITY_NOTES_MAX_LENGTH) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["accessibility_notes"],
            message: `Notes must be ${ACCESSIBILITY_NOTES_MAX_LENGTH} characters or fewer.`,
          });
        }
      } else if (trimmedNotes.length > ACCESSIBILITY_NOTES_MAX_LENGTH) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["accessibility_notes"],
          message: `Notes must be ${ACCESSIBILITY_NOTES_MAX_LENGTH} characters or fewer.`,
        });
      }
    }
  })
  .transform((val) => {
    if (val.accessibility_status !== "yes") {
      return {
        accessibility_status: val.accessibility_status,
        accessibility_needs: [] as AccessibilityNeedOption[],
        accessibility_notes: "",
      };
    }

    return {
      accessibility_status: val.accessibility_status,
      accessibility_needs: Array.from(new Set(val.accessibility_needs ?? [])),
      accessibility_notes: (val.accessibility_notes ?? "").trim(),
    };
  });

export type ValidatedAccessibilityInput = z.infer<typeof accessibilitySchema>;

export const feedbackAccessibilitySchema = z.object({
  accessibility_rating: z
    .number({ message: "Please rate event accessibility from 1 to 5." })
    .int("Accessibility rating must be a whole number.")
    .min(1, "Accessibility rating must be at least 1.")
    .max(5, "Accessibility rating must be at most 5."),
  accessibility_feedback: z
    .string()
    .optional()
    .default("")
    .transform((v) => v.trim())
    .refine((v) => v.length <= ACCESSIBILITY_NOTES_MAX_LENGTH, {
      message: `Accessibility feedback must be ${ACCESSIBILITY_NOTES_MAX_LENGTH} characters or fewer.`,
    }),
});

export type ValidatedFeedbackAccessibilityInput = z.infer<
  typeof feedbackAccessibilitySchema
>;

export type ValidationResult<T> =
  | { success: true; data: T; error?: undefined }
  | { success: false; data?: undefined; error: string };

export function validateAccessibilityInput(
  input: unknown,
): ValidationResult<ValidatedAccessibilityInput> {
  const parsed = accessibilitySchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      success: false,
      error: firstIssue?.message ?? "Invalid accessibility input.",
    };
  }
  return { success: true, data: parsed.data };
}

export function validateFeedbackAccessibilityInput(
  input: unknown,
): ValidationResult<ValidatedFeedbackAccessibilityInput> {
  const parsed = feedbackAccessibilitySchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      success: false,
      error: firstIssue?.message ?? "Invalid accessibility feedback input.",
    };
  }
  return { success: true, data: parsed.data };
}

export function hasAccessibilityNeeds(
  record?: AccessibilityFields | null,
): boolean {
  return record?.accessibility_status === "yes";
}

export function getAccessibilityNeedLabel(
  need: AccessibilityNeedOption,
): string {
  return ACCESSIBILITY_NEED_LABEL_MAP[need] ?? need;
}

export function formatAccessibilitySummary(
  record?: AccessibilityFields | null,
): string {
  if (!record || !record.accessibility_status) {
    return "Not specified";
  }
  if (record.accessibility_status === "none") {
    return "No accessibility needs";
  }
  if (record.accessibility_status === "prefer_not_to_say") {
    return "Prefer not to say";
  }

  const labels = (record.accessibility_needs ?? []).map((n) =>
    getAccessibilityNeedLabel(n),
  );
  const notes = record.accessibility_notes?.trim();

  if (labels.length === 0 && notes) {
    return notes;
  }
  if (labels.length === 0) {
    return "Accessibility needs requested";
  }
  return notes ? `${labels.join(", ")} — ${notes}` : labels.join(", ");
}

const ACCESSIBILITY_FIELD_KEYS = [
  "accessibility_status",
  "accessibility_needs",
  "accessibility_notes",
  "accessibility_rating",
  "accessibility_feedback",
] as const;

export function stripAccessibilityFields<T extends Record<string, unknown>>(
  record: T,
): Omit<T, (typeof ACCESSIBILITY_FIELD_KEYS)[number]> {
  const copy = { ...record };
  for (const key of ACCESSIBILITY_FIELD_KEYS) {
    delete copy[key];
  }
  return copy as Omit<T, (typeof ACCESSIBILITY_FIELD_KEYS)[number]>;
}
