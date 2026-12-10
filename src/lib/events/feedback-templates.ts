import type {
  CustomQuestion,
  EventFeedbackAudienceConfig,
  EventFeedbackConfig,
  EventSession,
  FeedbackAudience,
  FeedbackEmailTimingPreset,
  FeedbackFormSectionConfig,
  FeedbackTemplateId,
} from "@/lib/firestore/types";

export interface FeedbackTemplateDefinition {
  id: FeedbackTemplateId;
  audience: FeedbackAudience;
  label: string;
  description: string;
  title: string;
  formDescription: string;
  thankYouMessage: string;
  sections: FeedbackFormSectionConfig[];
  questions: CustomQuestion[];
}

const STANDARD_RATING_COLUMNS = ["1 - Poor", "2 - Fair", "3 - Good", "4 - Very Good", "5 - Excellent"];

export const STANDARD_MEETUP_FEEDBACK_TEMPLATE: FeedbackTemplateDefinition = {
  id: "standard_meetup",
  audience: "attendee",
  label: "Standard Meetup",
  description: "Ideal for single-track GDG Jakarta meetups, study jams, and workshops.",
  title: "Event Feedback",
  formDescription:
    "Thank you for joining GDG Jakarta! Your honest feedback helps us improve future sessions, venues, and community programs.",
  thankYouMessage: "Thank you for sharing your feedback with GDG Jakarta!",
  sections: [
    { id: "overall", title: "Overall Experience", description: "How was your overall experience at the event?" },
    { id: "sessions", title: "Sessions & Speakers", description: "Rate the content and delivery." },
    { id: "logistics", title: "Venue & Logistics", description: "Rate the event operations and venue." },
    { id: "future", title: "Community & Future Topics", description: "Help us plan what comes next." },
  ],
  questions: [
    {
      id: "overall_satisfaction",
      label: "Overall, how satisfied were you with this event?",
      type: "linear_scale",
      required: true,
      section: "overall",
      scale_min: 1,
      scale_max: 5,
      scale_min_label: "Not satisfied",
      scale_max_label: "Very satisfied",
    },
    {
      id: "nps_recommend",
      label: "How likely are you to recommend GDG Jakarta events to a friend or colleague?",
      type: "linear_scale",
      required: true,
      section: "overall",
      scale_min: 1,
      scale_max: 5,
      scale_min_label: "Unlikely",
      scale_max_label: "Definitely",
    },
    {
      id: "session_ratings",
      label: "How would you rate the session quality?",
      type: "rating_grid",
      required: false,
      section: "sessions",
      grid_rows: ["Main Session Content", "Technical Depth & Clarity", "Q&A & Speaker Interaction"],
      grid_columns: STANDARD_RATING_COLUMNS,
    },
    {
      id: "logistics_ratings",
      label: "How would you rate the event logistics?",
      type: "rating_grid",
      required: false,
      section: "logistics",
      grid_rows: ["Registration & Check-in", "Venue & Seating", "Audio / Visual Quality", "Food & Refreshments"],
      grid_columns: STANDARD_RATING_COLUMNS,
    },
    {
      id: "favorite_part",
      label: "What did you enjoy most about this event?",
      type: "textarea",
      required: false,
      section: "future",
      placeholder: "Share your favorite session, moment, or takeaway...",
    },
    {
      id: "improvement_suggestions",
      label: "What could we improve for future GDG Jakarta events?",
      type: "textarea",
      required: false,
      section: "future",
      placeholder: "Any constructive feedback on pacing, venue, registration, or topics...",
    },
    {
      id: "future_topics",
      label: "Which topics would you like to see next?",
      type: "multiselect",
      required: false,
      section: "future",
      options: [
        "AI & Machine Learning (Gemini / Vertex AI)",
        "Android & Kotlin",
        "Web & Angular / Next.js",
        "Cloud & DevOps (GCP / Kubernetes)",
        "Flutter & Cross-Platform",
        "Career & Engineering Leadership",
      ],
      allow_other: true,
      other_placeholder: "Suggest another topic...",
    },
  ],
};

export const DEVFEST_MULTITRACK_FEEDBACK_TEMPLATE: FeedbackTemplateDefinition = {
  id: "devfest_multitrack",
  audience: "attendee",
  label: "DevFest / Multi-Track",
  description: "Designed for DevFest Jakarta and large multi-track conferences.",
  title: "DevFest Jakarta Feedback",
  formDescription:
    "Thank you for being part of DevFest Jakarta! Tell us which tracks you attended and how we can make next year even better.",
  thankYouMessage: "Thank you for helping us shape the next DevFest Jakarta!",
  sections: [
    { id: "overall", title: "Overall Experience" },
    { id: "tracks", title: "Tracks & Sessions" },
    { id: "logistics", title: "Conference Operations" },
    { id: "future", title: "Highlights & Future Topics" },
  ],
  questions: [
    {
      id: "overall_satisfaction",
      label: "Overall, how satisfied were you with DevFest Jakarta?",
      type: "linear_scale",
      required: true,
      section: "overall",
      scale_min: 1,
      scale_max: 5,
      scale_min_label: "Not satisfied",
      scale_max_label: "Very satisfied",
    },
    {
      id: "nps_recommend",
      label: "How likely are you to attend or recommend DevFest Jakarta next year?",
      type: "linear_scale",
      required: true,
      section: "overall",
      scale_min: 1,
      scale_max: 5,
      scale_min_label: "Unlikely",
      scale_max_label: "Definitely",
    },
    {
      id: "tracks_attended",
      label: "Which tracks or sessions did you attend?",
      type: "multiselect",
      required: false,
      section: "tracks",
      options: [
        "Keynote",
        "AI / ML Track",
        "Mobile (Android / Flutter) Track",
        "Web & Cloud Track",
        "Workshop / Codelab",
      ],
      allow_other: true,
      other_placeholder: "Other session or track...",
    },
    {
      id: "session_ratings",
      label: "How would you rate each area of the program?",
      type: "rating_grid",
      required: false,
      section: "tracks",
      grid_rows: ["Keynote", "Track Sessions", "Speaker Quality", "Hands-on / Codelab"],
      grid_columns: STANDARD_RATING_COLUMNS,
    },
    {
      id: "logistics_ratings",
      label: "How would you rate the conference operations?",
      type: "rating_grid",
      required: false,
      section: "logistics",
      grid_rows: [
        "Registration & Badge Print",
        "Venue & Wayfinding",
        "Stage AV & Wi-Fi",
        "Booths & Networking",
        "Lunch & Refreshments",
      ],
      grid_columns: STANDARD_RATING_COLUMNS,
    },
    {
      id: "favorite_part",
      label: "What was your highlight of the event?",
      type: "textarea",
      required: false,
      section: "future",
      placeholder: "Favorite talk, booth, or community moment...",
    },
    {
      id: "improvement_suggestions",
      label: "What should we improve for next year?",
      type: "textarea",
      required: false,
      section: "future",
      placeholder: "Share any feedback on scheduling, room capacity, food, or tracks...",
    },
    {
      id: "future_topics",
      label: "Topics you want more of next time",
      type: "multiselect",
      required: false,
      section: "future",
      options: [
        "Generative AI & Agents",
        "Cloud Architecture & SRE",
        "Android & Kotlin Multiplatform",
        "Modern Web & Performance",
        "Flutter",
        "Open Source & Security",
      ],
      allow_other: true,
      other_placeholder: "Suggest another topic...",
    },
  ],
};

export const SPEAKER_STANDARD_FEEDBACK_TEMPLATE: FeedbackTemplateDefinition = {
  id: "speaker_standard",
  audience: "speaker",
  label: "Speaker Feedback",
  description: "Post-event feedback form tailored for GDG Jakarta speakers & mentors.",
  title: "Speaker Experience Feedback",
  formDescription:
    "Thank you for speaking at GDG Jakarta! Your feedback helps us improve speaker onboarding, stage support, and hospitality.",
  thankYouMessage: "Thank you for speaking with us and sharing your feedback!",
  sections: [
    { id: "experience", title: "Overall Speaker Experience" },
    { id: "support", title: "Coordination & Stage Support" },
    { id: "future", title: "Improvements & Future Collaboration" },
  ],
  questions: [
    {
      id: "overall_speaker_experience",
      label: "Overall, how was your experience as a speaker at this event?",
      type: "linear_scale",
      required: true,
      section: "experience",
      scale_min: 1,
      scale_max: 5,
      scale_min_label: "Needs improvement",
      scale_max_label: "Outstanding",
    },
    {
      id: "organizer_support_ratings",
      label: "How would you rate our organizer and stage support?",
      type: "rating_grid",
      required: false,
      section: "support",
      grid_rows: [
        "Pre-event Communication",
        "Speaker Handbook & Onboarding",
        "Stage & AV Setup",
        "Audience Engagement",
        "Hospitality & Swag",
      ],
      grid_columns: STANDARD_RATING_COLUMNS,
    },
    {
      id: "what_went_well",
      label: "What worked well in our speaker coordination?",
      type: "textarea",
      required: false,
      section: "future",
      placeholder: "Anything our team did well...",
    },
    {
      id: "speaker_improvements",
      label: "How can GDG Jakarta better support speakers next time?",
      type: "textarea",
      required: false,
      section: "future",
      placeholder: "Suggestions on briefing, AV check, timing, or logistics...",
    },
    {
      id: "speak_again",
      label: "Would you be interested in speaking at a future GDG Jakarta event?",
      type: "radio",
      required: true,
      section: "future",
      options: ["Yes, definitely", "Maybe, depending on schedule", "Not at the moment"],
    },
  ],
};

export const FEEDBACK_TEMPLATES: Record<FeedbackTemplateId, FeedbackTemplateDefinition> = {
  standard_meetup: STANDARD_MEETUP_FEEDBACK_TEMPLATE,
  devfest_multitrack: DEVFEST_MULTITRACK_FEEDBACK_TEMPLATE,
  speaker_standard: SPEAKER_STANDARD_FEEDBACK_TEMPLATE,
};

export function getFeedbackTemplateById(templateId: FeedbackTemplateId): FeedbackTemplateDefinition {
  return FEEDBACK_TEMPLATES[templateId] ?? STANDARD_MEETUP_FEEDBACK_TEMPLATE;
}

function cloneQuestions(questions: CustomQuestion[]): CustomQuestion[] {
  return questions.map((q) => ({
    ...q,
    options: q.options ? [...q.options] : undefined,
    grid_rows: q.grid_rows ? [...q.grid_rows] : undefined,
    grid_columns: q.grid_columns ? [...q.grid_columns] : undefined,
  }));
}

/**
 * Syncs event sessions into session-related feedback questions (`tracks_attended` and `session_ratings`).
 */
export function syncEventSessionsToFeedbackQuestions(
  questions: CustomQuestion[],
  event: { sessions?: EventSession[] },
): CustomQuestion[] {
  const sessionTitles = (event.sessions ?? [])
    .map((s) => s.title?.trim())
    .filter((title): title is string => Boolean(title));

  if (sessionTitles.length === 0) {
    return cloneQuestions(questions);
  }

  return questions.map((q) => {
    if (q.id === "tracks_attended") {
      return { ...q, options: [...sessionTitles] };
    }
    if (q.id === "session_ratings") {
      return {
        ...q,
        grid_rows: [...sessionTitles],
        grid_columns: q.grid_columns?.length ? [...q.grid_columns] : [...STANDARD_RATING_COLUMNS],
      };
    }
    return {
      ...q,
      options: q.options ? [...q.options] : undefined,
      grid_rows: q.grid_rows ? [...q.grid_rows] : undefined,
      grid_columns: q.grid_columns ? [...q.grid_columns] : undefined,
    };
  });
}

const TIMING_OFFSET_HOURS: Record<Exclude<FeedbackEmailTimingPreset, "custom">, number> = {
  "0h": 0,
  "1h": 1,
  "2h": 2,
  "24h": 24,
};

/**
 * Computes the scheduled ISO timestamp for a feedback email blast.
 */
export function computeScheduledFeedbackEmailAt(
  eventEndDate?: string | null,
  timingPreset: FeedbackEmailTimingPreset = "2h",
  customScheduledAt?: string | null,
): string | null {
  if (timingPreset === "custom") {
    if (!customScheduledAt) return null;
    const parsed = new Date(customScheduledAt);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }

  if (!eventEndDate) return null;
  const endMs = new Date(eventEndDate).getTime();
  if (Number.isNaN(endMs)) return null;

  const offsetHours = TIMING_OFFSET_HOURS[timingPreset] ?? 2;
  return new Date(endMs + offsetHours * 60 * 60 * 1000).toISOString();
}

function buildAudienceConfig(
  template: FeedbackTemplateDefinition,
  event: { title?: string; end_date?: string | null; sessions?: EventSession[] },
  options: {
    emailEnabled: boolean;
    timingPreset: FeedbackEmailTimingPreset;
    recipientFilter: "checked_in" | "all_registered" | "confirmed_speakers";
  },
): EventFeedbackAudienceConfig {
  const questions =
    template.audience === "attendee"
      ? syncEventSessionsToFeedbackQuestions(template.questions, event)
      : cloneQuestions(template.questions);

  const scheduledAt = options.emailEnabled
    ? computeScheduledFeedbackEmailAt(event.end_date, options.timingPreset)
    : null;

  const eventLabel = event.title?.trim() || "this GDG Jakarta event";
  const subject =
    template.audience === "speaker"
      ? `Thank you for speaking at ${eventLabel} — Share your feedback`
      : `How was ${eventLabel}? Share your feedback with GDG Jakarta`;

  const introMessage =
    template.audience === "speaker"
      ? `Thank you for sharing your knowledge at ${eventLabel}! We'd love to hear your feedback on speaker coordination, stage setup, and how we can support you better next time.`
      : `Thank you for joining ${eventLabel}! Please take 2 minutes to share your feedback — it directly helps GDG Jakarta improve future events and topics.`;

  return {
    enabled: true,
    template_id: template.id,
    title: template.title,
    description: template.formDescription,
    thank_you_message: template.thankYouMessage,
    sections: template.sections.map((s) => ({ ...s })),
    questions,
    short_url: null,
    short_path: null,
    email_schedule: {
      enabled: options.emailEnabled,
      timing_preset: options.timingPreset,
      scheduled_at: scheduledAt,
      recipient_filter: options.recipientFilter,
      subject,
      intro_message: introMessage,
      status: options.emailEnabled && scheduledAt ? "scheduled" : "unscheduled",
      sent_at: null,
      sent_count: 0,
      last_error: null,
    },
  };
}

/**
 * Builds the default EventFeedbackConfig for an event.
 */
export function buildDefaultEventFeedbackConfig(event: {
  id: string;
  title?: string;
  end_date?: string | null;
  sessions?: EventSession[];
  event_type_title?: string;
}): EventFeedbackConfig {
  const nowIso = new Date().toISOString();
  const titleLower = (event.title || "").toLowerCase();
  const isMultitrack = titleLower.includes("devfest") || (event.sessions?.length ?? 0) > 2;
  const attendeeTemplate = isMultitrack ? DEVFEST_MULTITRACK_FEEDBACK_TEMPLATE : STANDARD_MEETUP_FEEDBACK_TEMPLATE;

  return {
    id: String(event.id),
    event_id: String(event.id),
    event_title: event.title || undefined,
    event_end_date: event.end_date ?? null,
    attendee: buildAudienceConfig(attendeeTemplate, event, {
      emailEnabled: true,
      timingPreset: "2h",
      recipientFilter: "checked_in",
    }),
    speaker: buildAudienceConfig(SPEAKER_STANDARD_FEEDBACK_TEMPLATE, event, {
      emailEnabled: false,
      timingPreset: "24h",
      recipientFilter: "confirmed_speakers",
    }),
    created_at: nowIso,
    updated_at: nowIso,
  };
}

import type {
  AccessibilityFields,
  FeedbackAccessibilityFields,
} from "@/lib/accessibility/schema";
import {
  validateAccessibilityInput,
  validateFeedbackAccessibilityInput,
} from "@/lib/accessibility/schema";

export interface RawFeedbackSubmissionInput extends AccessibilityFields, FeedbackAccessibilityFields {
  is_anonymous?: boolean;
  contact_consent?: boolean;
  respondent_name?: string | null;
  respondent_email?: string | null;
  answers?: Record<string, unknown>;
}

export interface SanitizedFeedbackSubmission extends AccessibilityFields, FeedbackAccessibilityFields {
  is_anonymous: boolean;
  contact_consent: boolean;
  respondent_name?: string;
  respondent_email?: string;
  answers: Record<string, string | number | string[] | Record<string, string>>;
}

const MAX_FEEDBACK_ANSWERS_KEYS = 100;
const MAX_FEEDBACK_STRING_LENGTH = 5000;
const MAX_FEEDBACK_SHORT_STRING_LENGTH = 500;
const MAX_FEEDBACK_ARRAY_ITEMS = 50;
const MAX_RESPONDENT_NAME_LENGTH = 200;
const MAX_RESPONDENT_EMAIL_LENGTH = 320;

/**
 * Sanitizes a public feedback submission payload.
 * Zero-PII invariant: strictly omits respondent_name and respondent_email
 * whenever is_anonymous === true OR contact_consent !== true.
 * Also enforces key/length bounds matching firestore.rules.
 */
export function sanitizeFeedbackSubmissionPayload(input: RawFeedbackSubmissionInput): SanitizedFeedbackSubmission {
  const isAnonymous = input.is_anonymous !== false;
  const contactConsent = input.contact_consent === true;
  const canStoreIdentity = !isAnonymous && contactConsent;

  const rawName =
    canStoreIdentity && typeof input.respondent_name === "string"
      ? input.respondent_name.trim().slice(0, MAX_RESPONDENT_NAME_LENGTH)
      : "";
  const rawEmail =
    canStoreIdentity && typeof input.respondent_email === "string"
      ? input.respondent_email.trim().toLowerCase().slice(0, MAX_RESPONDENT_EMAIL_LENGTH)
      : "";

  const sanitizedAnswers: Record<string, string | number | string[] | Record<string, string>> = {};
  if (input.answers && typeof input.answers === "object" && !Array.isArray(input.answers)) {
    let keyCount = 0;
    for (const [key, val] of Object.entries(input.answers)) {
      if (keyCount >= MAX_FEEDBACK_ANSWERS_KEYS) break;
      if (val === undefined || val === null) continue;
      const cleanKey = key.trim().slice(0, MAX_FEEDBACK_SHORT_STRING_LENGTH);
      if (!cleanKey) continue;

      if (typeof val === "number" && Number.isFinite(val)) {
        sanitizedAnswers[cleanKey] = val;
        keyCount += 1;
      } else if (typeof val === "string") {
        const trimmed = val.trim().slice(0, MAX_FEEDBACK_STRING_LENGTH);
        if (trimmed) {
          sanitizedAnswers[cleanKey] = trimmed;
          keyCount += 1;
        }
      } else if (Array.isArray(val)) {
        const items = val
          .slice(0, MAX_FEEDBACK_ARRAY_ITEMS)
          .map((item) => String(item).trim().slice(0, MAX_FEEDBACK_SHORT_STRING_LENGTH))
          .filter(Boolean);
        if (items.length > 0) {
          sanitizedAnswers[cleanKey] = items;
          keyCount += 1;
        }
      } else if (typeof val === "object") {
        const gridMap: Record<string, string> = {};
        let gridCount = 0;
        for (const [rowKey, colVal] of Object.entries(val as Record<string, unknown>)) {
          if (gridCount >= MAX_FEEDBACK_ARRAY_ITEMS) break;
          if (typeof colVal === "string" && colVal.trim()) {
            const cleanRow = rowKey.trim().slice(0, MAX_FEEDBACK_SHORT_STRING_LENGTH);
            if (cleanRow) {
              gridMap[cleanRow] = colVal.trim().slice(0, MAX_FEEDBACK_SHORT_STRING_LENGTH);
              gridCount += 1;
            }
          }
        }
        if (Object.keys(gridMap).length > 0) {
          sanitizedAnswers[cleanKey] = gridMap;
          keyCount += 1;
        }
      }
    }
  }

  const result: SanitizedFeedbackSubmission = {
    is_anonymous: isAnonymous,
    contact_consent: contactConsent,
    answers: sanitizedAnswers,
  };

  if (canStoreIdentity && rawName) {
    result.respondent_name = rawName;
  }
  if (canStoreIdentity && rawEmail) {
    result.respondent_email = rawEmail;
  }

  if (input.accessibility_status !== undefined) {
    const accRes = validateAccessibilityInput({
      accessibility_status: input.accessibility_status,
      accessibility_needs: input.accessibility_needs,
      accessibility_notes: input.accessibility_notes,
    });
    if (accRes.success) {
      result.accessibility_status = accRes.data.accessibility_status;
      result.accessibility_needs = accRes.data.accessibility_needs;
      if (accRes.data.accessibility_notes) {
        result.accessibility_notes = accRes.data.accessibility_notes;
      }
    }
  }

  if (input.accessibility_rating !== undefined) {
    const fbAccRes = validateFeedbackAccessibilityInput({
      accessibility_rating: input.accessibility_rating,
      accessibility_feedback: input.accessibility_feedback,
    });
    if (fbAccRes.success) {
      result.accessibility_rating = fbAccRes.data.accessibility_rating;
      if (fbAccRes.data.accessibility_feedback) {
        result.accessibility_feedback = fbAccRes.data.accessibility_feedback;
      }
    }
  }

  return result;
}
