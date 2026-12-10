import { z } from "zod";

import { accessibilitySchema, stripAccessibilityFields } from "@/lib/accessibility/schema";
import { parseTimeLabel } from "@/lib/events/live-agenda";
import type { EventSpeakerConfirmation, FirestoreEvent, SpeakerTalkType } from "@/lib/firestore/types";

import {
  type CfpAiConsensus,
  type CfpAiCurationItem,
  type CfpAiCurationResult,
  type CfpAiReviewSummary,
  type CfpJoinedSubmission,
  type CfpReview,
  type CfpSubmission,
  type CfpSubmissionIdentity,
  type CfpWindowState,
  DEFAULT_CFP_AUDIENCE_LEVELS,
  DEFAULT_CFP_FORMATS,
  DEFAULT_CFP_TRACKS,
  type EventCfpConfig,
  type PublicCfpDirectoryItem,
} from "./types";

// ---------------------------------------------------------------------------
// Zod Validation Schemas
// ---------------------------------------------------------------------------

export const cfpFormatOptionSchema = z.object({
  id: z.string().trim().min(1).max(64),
  label: z.string().trim().min(1).max(100),
  duration_minutes: z.number().int().min(5).max(480),
});

export const cfpKeyDateSchema = z.object({
  label: z.string().trim().min(1).max(100),
  date: z.string().trim().min(1).max(80),
});

export const cfpConfigSchema = z.object({
  enabled: z.boolean().default(false),
  status: z.enum(["draft", "open", "closed"]).default("draft"),
  open_at: z.string().max(50).nullable().optional(),
  close_at: z.string().max(50).nullable().optional(),
  max_submissions_per_speaker: z.number().int().min(1).max(10).default(3),
  allow_co_speakers: z.boolean().default(true),
  max_co_speakers: z.number().int().min(0).max(2).default(2),
  blind_mode: z.boolean().default(true),
  headline: z.string().trim().max(200).optional().default(""),
  intro_markdown: z.string().max(5000).optional().default(""),
  guidelines_markdown: z.string().max(10000).optional().default(""),
  perks_markdown: z.string().max(5000).optional().default(""),
  banner_override_url: z.string().trim().max(2000).nullable().optional(),
  key_dates: z.array(cfpKeyDateSchema).max(10).optional().default([]),
  tracks: z.array(z.string().trim().min(1).max(80)).max(30).default(DEFAULT_CFP_TRACKS),
  formats: z.array(cfpFormatOptionSchema).max(15).default(DEFAULT_CFP_FORMATS),
  audience_levels: z.array(z.string().trim().min(1).max(50)).max(10).default(DEFAULT_CFP_AUDIENCE_LEVELS),
  custom_questions: z.array(z.any()).max(30).default([]),
});

export const cfpCoSpeakerSchema = z.object({
  name: z.string().trim().min(1, "Co-speaker name is required").max(150),
  email: z.string().trim().email("Valid co-speaker email is required").max(150),
  job_title: z.string().trim().max(150).optional().default(""),
  company: z.string().trim().max(150).optional().default(""),
  bio: z.string().trim().max(2000).optional().default(""),
  avatar_url: z.string().trim().max(2000).optional().default(""),
});

const optionalUrlSchema = z
  .string()
  .trim()
  .max(2000)
  .refine((val) => !val || /^https?:\/\//i.test(val), "Must be a valid http(s) URL")
  .optional()
  .nullable();

export const cfpSubmitSchema = z.object({
  // Talk fields
  title: z.string().trim().min(5, "Talk title must be at least 5 characters").max(300),
  abstract: z.string().trim().min(20, "Talk abstract must be at least 20 characters").max(5000),
  outline: z.string().trim().max(10000).nullable().optional(),
  track: z.string().trim().min(1, "Track is required").max(120),
  format: z.string().trim().min(1, "Session format is required").max(100),
  level: z.string().trim().min(1, "Audience level is required").max(50),
  language: z.string().trim().max(50).default("English"),
  duration_minutes: z.number().int().min(5).max(480).default(45),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  slides_url: optionalUrlSchema,
  custom_answers: z
    .record(z.string(), z.union([z.string(), z.array(z.string())]))
    .optional()
    .default({}),
  // Speaker identity fields
  speaker_name: z.string().trim().min(1, "Full name is required").max(150),
  speaker_email: z.string().trim().email("Valid email is required").max(150),
  speaker_phone: z.string().trim().max(50).nullable().optional(),
  speaker_job_title: z.string().trim().max(150).nullable().optional(),
  speaker_company: z.string().trim().max(150).nullable().optional(),
  speaker_bio: z.string().trim().min(10, "Speaker bio must be at least 10 characters").max(5000),
  speaker_avatar_url: z.string().trim().max(3000).nullable().optional(),
  speaker_linkedin_url: z.string().trim().max(2000).nullable().optional(),
  speaker_twitter_url: z.string().trim().max(2000).nullable().optional(),
  speaker_github_url: z.string().trim().max(2000).nullable().optional(),
  speaker_portfolio_url: optionalUrlSchema,
  speaker_google_ecosystem: z.string().trim().max(100).nullable().optional(),
  co_speakers: z.array(cfpCoSpeakerSchema).max(2).optional().default([]),
}).and(accessibilitySchema);

export type CfpSubmitInput = z.input<typeof cfpSubmitSchema>;

export const cfpReviewSchema = z.object({
  score: z.number().int().min(1, "Score must be between 1 and 5").max(5, "Score must be between 1 and 5"),
  comment: z.string().trim().max(5000).nullable().optional(),
});

export const cfpDecisionSchema = z.object({
  status: z.enum(["submitted", "under_review", "accepted", "waitlisted", "rejected"]),
  decision_notes: z.string().trim().max(2000).nullable().optional(),
});

export const cfpSlotAssignSchema = z.object({
  day_index: z.number().int().min(0).max(30),
  track_name: z.string().trim().min(1).max(120),
  time_range: z
    .string()
    .trim()
    .min(5)
    .max(60)
    .refine((val) => {
      const parsed = parseTimeLabel(val);
      return Boolean(parsed && parsed.end !== null && parsed.end > parsed.start);
    }, 'Time range must be a valid interval like "10:00 - 10:45 WIB"'),
  room: z.string().trim().max(120).optional().default(""),
  create_breakout_session: z.boolean().optional().default(false),
  capacity: z.number().int().min(1).max(5000).optional(),
});

export type CfpSlotAssignInput = z.infer<typeof cfpSlotAssignSchema>;

// ---------------------------------------------------------------------------
// Pure Domain Helpers
// ---------------------------------------------------------------------------

/**
 * Evaluates whether CFP submissions are currently open for an event.
 */
export function isCfpWindowOpen(
  config: EventCfpConfig | null | undefined,
  now: Date = new Date(),
  hasValidLateInvite = false,
): { open: boolean; state: CfpWindowState } {
  if (!config || !config.enabled) {
    return { open: false, state: "disabled" };
  }
  if (config.status === "draft") {
    return { open: false, state: "draft" };
  }

  const nowMs = now.getTime();
  const openMs = config.open_at ? Date.parse(config.open_at) : Number.NaN;
  const closeMs =
    typeof config.close_at_millis === "number"
      ? config.close_at_millis
      : config.close_at
        ? Date.parse(config.close_at)
        : Number.NaN;

  if (config.status === "closed") {
    return hasValidLateInvite ? { open: true, state: "invite_open" } : { open: false, state: "closed" };
  }

  if (!Number.isNaN(openMs) && nowMs < openMs) {
    return hasValidLateInvite ? { open: true, state: "invite_open" } : { open: false, state: "upcoming" };
  }

  if (!Number.isNaN(closeMs) && nowMs > closeMs) {
    return hasValidLateInvite ? { open: true, state: "invite_open" } : { open: false, state: "closed" };
  }

  return { open: true, state: "open" };
}

/**
 * Generates a deterministic anonymous speaker label from a submission ID (e.g. "Speaker #A4F2").
 */
export function deriveCfpPseudonym(submissionId: string): string {
  const clean = submissionId.replace(/^cfp_/i, "").replace(/[^a-z0-9]/gi, "");
  const suffix = (clean.slice(-4) || "0000").toUpperCase();
  return `Speaker #${suffix}`;
}

/**
 * Computes rounded average score and total review count from an array of reviews.
 */
export function computeReviewStats(reviews: ReadonlyArray<Pick<CfpReview, "score">>): {
  avg_score: number;
  review_count: number;
} {
  if (!reviews.length) {
    return { avg_score: 0, review_count: 0 };
  }
  const valid = reviews.filter((r) => typeof r.score === "number" && r.score >= 1 && r.score <= 5);
  if (!valid.length) {
    return { avg_score: 0, review_count: 0 };
  }
  const sum = valid.reduce((acc, r) => acc + r.score, 0);
  return {
    avg_score: Math.round((sum / valid.length) * 100) / 100,
    review_count: valid.length,
  };
}

/**
 * Projects a submission + identity into a UI-safe record, stripping speaker PII and UID when Blind Mode is active.
 */
export function projectCfpSubmission(
  submission: CfpSubmission,
  identity: CfpSubmissionIdentity | null,
  blindActive: boolean,
  extra?: {
    reviews?: CfpReview[];
    my_review?: CfpReview | null;
    event_title?: string;
    event_start_date?: string;
    canViewAccessibility?: boolean;
  },
): CfpJoinedSubmission {
  const pseudonym = deriveCfpPseudonym(submission.id);
  const canViewAccessibility = extra?.canViewAccessibility ?? true;
  const projectedIdentity = blindActive
    ? null
    : identity && !canViewAccessibility
      ? (stripAccessibilityFields(identity as unknown as Record<string, unknown>) as unknown as CfpSubmissionIdentity)
      : identity;
  return {
    ...submission,
    speaker_uid: blindActive ? "" : submission.speaker_uid,
    pseudonym,
    blind_active: blindActive,
    identity: projectedIdentity,
    reviews: extra?.reviews,
    my_review: extra?.my_review,
    event_title: extra?.event_title,
    event_start_date: extra?.event_start_date,
  };
}

/**
 * Builds an EventSpeakerConfirmation document from an accepted CFP submission + identity
 * for 1-click promotion into the existing Speaker Confirmation & Bevy sync pipeline.
 */
export function buildSpeakerConfirmationFromCfp(params: {
  eventId: string;
  eventTitle?: string;
  submission: CfpSubmission;
  identity: CfpSubmissionIdentity;
  shareToken?: string;
  nowIso?: string;
}): EventSpeakerConfirmation {
  const { eventId, eventTitle, submission, identity, shareToken } = params;
  const now = params.nowIso ?? new Date().toISOString();
  const sanitizedEmail = identity.speaker_email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 75);
  const docId = `spkconf_${String(eventId)}_${sanitizedEmail}`;

  return {
    id: docId,
    event_id: String(eventId),
    event_title: eventTitle,
    share_token: shareToken,
    full_name: identity.speaker_name.trim(),
    display_name: identity.speaker_name.trim(),
    job_title: identity.speaker_job_title?.trim() || "Speaker",
    company_institution: identity.speaker_company?.trim() || "Independent",
    speaker_email: identity.speaker_email.trim().toLowerCase(),
    whatsapp_number: identity.speaker_phone?.trim() || undefined,
    speaker_profile_url: identity.speaker_avatar_url?.trim() || undefined,
    linkedin_url: identity.speaker_linkedin_url?.trim() || undefined,
    twitter_url: identity.speaker_twitter_url?.trim() || undefined,
    portfolio_url: identity.speaker_portfolio_url?.trim() || undefined,
    is_from_google_ecosystem: identity.speaker_google_ecosystem?.trim() || undefined,
    talk_title: submission.title.trim(),
    talk_type: (submission.format?.trim() || "Technical Talk (45 mins)") as SpeakerTalkType,
    talk_description: submission.abstract.trim().slice(0, 1000),
    biography: identity.speaker_bio?.trim() || "",
    presentation_slides_url: submission.slides_url?.trim() || undefined,
    presenter_role: "speakers",
    ...(identity.accessibility_status ? { accessibility_status: identity.accessibility_status } : {}),
    ...(identity.accessibility_needs?.length ? { accessibility_needs: identity.accessibility_needs } : {}),
    ...(identity.accessibility_notes?.trim() ? { accessibility_notes: identity.accessibility_notes.trim() } : {}),
    created_at: now,
    updated_at: now,
  };
}

/**
 * Detects time-slot overlaps within a single agenda day/track using `parseTimeLabel` from `live-agenda.ts`.
 */
export function findAgendaSlotConflicts(
  existingItems: ReadonlyArray<{ time?: string; activity?: string }>,
  candidateTimeRange: string,
  excludeActivityTitle?: string,
): Array<{ activity: string; time: string }> {
  const candidate = parseTimeLabel(candidateTimeRange);
  if (!candidate || candidate.end === null || candidate.end <= candidate.start) {
    return [];
  }
  const normalizedExclude = excludeActivityTitle?.trim().toLowerCase();
  const conflicts: Array<{ activity: string; time: string }> = [];

  for (const item of existingItems) {
    if (!item.time || !item.activity) continue;
    if (normalizedExclude && item.activity.trim().toLowerCase() === normalizedExclude) continue;
    const parsed = parseTimeLabel(item.time);
    if (!parsed) continue;
    const itemEnd = parsed.end ?? parsed.start + 45;
    if (candidate.start < itemEnd && candidate.end > parsed.start) {
      conflicts.push({ activity: item.activity, time: item.time });
    }
  }
  return conflicts;
}

/**
 * Builds a default EventCfpConfig for an event that hasn't configured CFP yet.
 */
export function buildDefaultEventCfpConfig(eventTitle?: string): EventCfpConfig {
  return {
    enabled: false,
    status: "draft",
    open_at: null,
    close_at: null,
    close_at_millis: null,
    max_submissions_per_speaker: 3,
    allow_co_speakers: true,
    max_co_speakers: 2,
    blind_mode: true,
    headline: eventTitle ? `Call for Speakers — ${eventTitle}` : "Call for Speakers",
    intro_markdown: "",
    guidelines_markdown:
      "<h3>What We're Looking For</h3><ul><li>Practical, developer-focused technical sessions, demos, and real-world case studies.</li><li>All sessions must adhere to the GDG Jakarta Code of Conduct.</li><li>Avoid sales pitches; focus on actionable takeaways.</li></ul>",
    perks_markdown:
      "<ul><li>Official speaker pass &amp; exclusive GDG Jakarta speaker swag</li><li>Featured profile on the event page &amp; social media</li><li>Speaker appreciation certificate</li></ul>",
    banner_override_url: null,
    key_dates: [],
    tracks: [...DEFAULT_CFP_TRACKS],
    formats: [...DEFAULT_CFP_FORMATS],
    audience_levels: [...DEFAULT_CFP_AUDIENCE_LEVELS],
    custom_questions: [],
    late_invite_token_hash: null,
    updated_at: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// AI Response Sanitization Helpers (Pure & Unit-Testable)
// ---------------------------------------------------------------------------

function sanitizeAiStringList(value: unknown, maxItems: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim().slice(0, 300))
    .slice(0, maxItems);
}

const VALID_CONSENSUS = new Set<CfpAiConsensus>([
  "strong_accept",
  "lean_accept",
  "split",
  "lean_reject",
  "strong_reject",
]);
const VALID_DECISIONS = new Set<"accepted" | "waitlisted" | "rejected">(["accepted", "waitlisted", "rejected"]);
const VALID_CONFIDENCE = new Set<"high" | "medium" | "low">(["high", "medium", "low"]);

export function sanitizeCfpAiReviewSummary(
  raw: Record<string, unknown>,
  meta: { submissionId: string; avgScore: number; reviewCount: number; nowIso?: string },
): CfpAiReviewSummary {
  const consensus =
    typeof raw.consensus === "string" && VALID_CONSENSUS.has(raw.consensus as CfpAiConsensus)
      ? (raw.consensus as CfpAiConsensus)
      : meta.avgScore >= 4
        ? "lean_accept"
        : meta.avgScore >= 3
          ? "split"
          : "lean_reject";

  const suggested =
    typeof raw.suggested_decision === "string" &&
    VALID_DECISIONS.has(raw.suggested_decision as "accepted" | "waitlisted" | "rejected")
      ? (raw.suggested_decision as "accepted" | "waitlisted" | "rejected")
      : meta.avgScore >= 4
        ? "accepted"
        : meta.avgScore >= 3
          ? "waitlisted"
          : "rejected";

  return {
    submission_id: meta.submissionId,
    consensus,
    summary:
      typeof raw.summary === "string" && raw.summary.trim()
        ? raw.summary.trim().slice(0, 1200)
        : "Committee feedback summary generated.",
    strengths: sanitizeAiStringList(raw.strengths, 3),
    concerns: sanitizeAiStringList(raw.concerns, 3),
    suggested_decision: suggested,
    rationale:
      typeof raw.rationale === "string" && raw.rationale.trim()
        ? raw.rationale.trim().slice(0, 500)
        : "Based on proposal content and committee scores.",
    avg_score: meta.avgScore,
    review_count: meta.reviewCount,
    generated_at: meta.nowIso ?? new Date().toISOString(),
  };
}

export function sanitizeCfpAiCurationResult(
  raw: Record<string, unknown>,
  meta: { eventId: string; validSubmissionIds: ReadonlySet<string>; nowIso?: string },
): CfpAiCurationResult {
  const rawItems = Array.isArray(raw.recommendations) ? raw.recommendations : [];
  const seen = new Set<string>();
  const recommendations: CfpAiCurationItem[] = [];

  for (const item of rawItems) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const subId = typeof rec.submission_id === "string" ? rec.submission_id.trim() : "";
    if (!subId || !meta.validSubmissionIds.has(subId) || seen.has(subId)) continue;

    const status =
      typeof rec.recommended_status === "string" &&
      VALID_DECISIONS.has(rec.recommended_status as "accepted" | "waitlisted" | "rejected")
        ? (rec.recommended_status as "accepted" | "waitlisted" | "rejected")
        : "waitlisted";

    const confidence =
      typeof rec.confidence === "string" && VALID_CONFIDENCE.has(rec.confidence as "high" | "medium" | "low")
        ? (rec.confidence as "high" | "medium" | "low")
        : "medium";

    const reason =
      typeof rec.reason === "string" && rec.reason.trim()
        ? rec.reason.trim().slice(0, 300)
        : "Recommended based on track fit and committee score.";

    seen.add(subId);
    recommendations.push({
      submission_id: subId,
      recommended_status: status,
      confidence,
      reason,
    });
  }

  return {
    event_id: meta.eventId,
    executive_summary:
      typeof raw.executive_summary === "string" && raw.executive_summary.trim()
        ? raw.executive_summary.trim().slice(0, 1200)
        : "Lineup curation recommendations generated.",
    track_balance_notes: sanitizeAiStringList(raw.track_balance_notes, 4),
    recommendations,
    generated_at: meta.nowIso ?? new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Public CFP Directory Classification
// ---------------------------------------------------------------------------

function stripMarkdownPreview(raw: string | undefined | null, maxLen = 200): string {
  if (!raw || typeof raw !== "string") return "";
  const cleaned = raw
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[`*_>#~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

function parseTimeMs(value: string | null | undefined): number {
  if (!value) return Number.NaN;
  return Date.parse(value);
}

/**
 * Classifies public events with enabled non-draft CFP configurations into
 * `active`, `upcoming`, and `completed` directory buckets without leaking
 * private hashes, vouchers, or speaker confirmation tokens.
 */
export function classifyPublicCfpDirectoryItems(
  events: Array<
    Pick<
      FirestoreEvent,
      | "id"
      | "title"
      | "start_date"
      | "end_date"
      | "status"
      | "venue"
      | "is_virtual"
      | "banner_url"
      | "picture_url"
      | "description_short"
      | "is_hidden"
      | "is_test"
      | "cfp_config"
    > & { hidden?: boolean }
  >,
  now: Date = new Date(),
): {
  active: PublicCfpDirectoryItem[];
  upcoming: PublicCfpDirectoryItem[];
  completed: PublicCfpDirectoryItem[];
} {
  const nowMs = now.getTime();
  const active: PublicCfpDirectoryItem[] = [];
  const upcoming: PublicCfpDirectoryItem[] = [];
  const completed: PublicCfpDirectoryItem[] = [];

  for (const ev of events) {
    if (ev.is_hidden || ev.hidden || ev.is_test) continue;
    const cfg = ev.cfp_config;
    if (!cfg || !cfg.enabled || cfg.status === "draft") continue;

    const windowCheck = isCfpWindowOpen(cfg, now, false);
    const eventStatusLower = (ev.status || "").toLowerCase();
    const endMs = parseTimeMs(ev.end_date || ev.start_date);
    const isEventCompleted = eventStatusLower === "completed" || (!Number.isNaN(endMs) && endMs < nowMs);

    let bucket: PublicCfpDirectoryItem["bucket"];
    if (isEventCompleted || windowCheck.state === "closed") {
      bucket = "completed";
    } else if (windowCheck.state === "upcoming") {
      bucket = "upcoming";
    } else {
      bucket = "active";
    }

    const item: PublicCfpDirectoryItem = {
      event_id: String(ev.id),
      event_title: ev.title,
      event_start_date: ev.start_date,
      event_end_date: ev.end_date,
      event_status: ev.status,
      venue_name: ev.venue?.name,
      venue_city: ev.venue?.city,
      is_virtual_event: ev.is_virtual,
      banner_url: cfg.banner_override_url || ev.banner_url || ev.picture_url,
      headline: cfg.headline?.trim() || `Call for Speakers — ${ev.title}`,
      intro_preview: stripMarkdownPreview(cfg.intro_markdown || cfg.guidelines_markdown || ev.description_short),
      open_at: cfg.open_at ?? null,
      close_at: cfg.close_at ?? null,
      tracks: Array.isArray(cfg.tracks) ? cfg.tracks : [],
      formats: Array.isArray(cfg.formats) ? cfg.formats : [],
      audience_levels: Array.isArray(cfg.audience_levels) ? cfg.audience_levels : [],
      allow_co_speakers: Boolean(cfg.allow_co_speakers),
      max_submissions_per_speaker: Number(cfg.max_submissions_per_speaker || 3),
      window_state: windowCheck.state,
      bucket,
    };

    if (bucket === "active") active.push(item);
    else if (bucket === "upcoming") upcoming.push(item);
    else completed.push(item);
  }

  // Active: soonest deadline first (missing deadlines last)
  active.sort((a, b) => {
    const aMs = parseTimeMs(a.close_at);
    const bMs = parseTimeMs(b.close_at);
    if (Number.isNaN(aMs) && Number.isNaN(bMs)) return 0;
    if (Number.isNaN(aMs)) return 1;
    if (Number.isNaN(bMs)) return -1;
    return aMs - bMs;
  });

  // Upcoming: soonest open_at first
  upcoming.sort((a, b) => {
    const aMs = parseTimeMs(a.open_at);
    const bMs = parseTimeMs(b.open_at);
    if (Number.isNaN(aMs) && Number.isNaN(bMs)) return 0;
    if (Number.isNaN(aMs)) return 1;
    if (Number.isNaN(bMs)) return -1;
    return aMs - bMs;
  });

  // Completed: most recent event_start_date / close_at first
  completed.sort((a, b) => {
    const aMs = parseTimeMs(a.event_start_date) || parseTimeMs(a.close_at) || 0;
    const bMs = parseTimeMs(b.event_start_date) || parseTimeMs(b.close_at) || 0;
    return bMs - aMs;
  });

  return { active, upcoming, completed };
}
