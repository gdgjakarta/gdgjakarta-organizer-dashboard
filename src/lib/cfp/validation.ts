import { z } from "zod";

import { accessibilitySchema, stripAccessibilityFields } from "@/lib/accessibility/schema";
import { parseTimeLabel } from "@/lib/events/live-agenda";
import type { EventSpeakerConfirmation, FirestoreEvent, SpeakerTalkType } from "@/lib/firestore/types";
import { normalizeSpeakerConfirmationEcosystem } from "@/lib/speakers/google-ecosystem";

import {
  type CfpAiConsensus,
  type CfpAiCurationItem,
  type CfpAiCurationResult,
  type CfpAiReviewSummary,
  type CfpJoinedSubmission,
  type CfpOrganizerCommentView,
  type CfpPublicComment,
  type CfpPublicCommentView,
  type CfpPublicCoSpeaker,
  type CfpPublicShowcaseProposal,
  type CfpPublicVote,
  type CfpReview,
  type CfpSubmission,
  type CfpSubmissionIdentity,
  type CfpVotingWindowEvaluation,
  type CfpWindowState,
  DEFAULT_CFP_AUDIENCE_LEVELS,
  DEFAULT_CFP_FORMATS,
  DEFAULT_CFP_TRACKS,
  type EventCfpConfig,
  type EventCfpPublicVotingConfig,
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

export const cfpPublicVotingConfigSchema = z.object({
  enabled: z.boolean().default(false),
  status: z.enum(["draft", "open", "closed"]).default("draft"),
  open_at: z.string().max(50).nullable().optional(),
  open_at_millis: z.number().int().nullable().optional(),
  close_at: z.string().max(50).nullable().optional(),
  close_at_millis: z.number().int().nullable().optional(),
  show_live_vote_counts: z.boolean().default(true),
  allow_comments: z.boolean().default(true),
  headline: z.string().trim().max(200).optional().default(""),
  intro_text: z.string().trim().max(1500).optional().default(""),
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
  public_voting: cfpPublicVotingConfigSchema.nullable().optional(),
});

const optionalHttpUrlSchema = z
  .string()
  .trim()
  .max(2000)
  .refine((val) => !val || /^https?:\/\/[^\s]+$/i.test(val), "Must be a valid http(s) URL")
  .optional()
  .or(z.literal(""))
  .nullable();

export const cfpCoSpeakerSchema = z.object({
  name: z.string().trim().min(1, "Co-speaker name is required").max(150),
  email: z.string().trim().email("Valid co-speaker email is required").max(150),
  job_title: z.string().trim().max(150).optional().default(""),
  company: z.string().trim().max(150).optional().default(""),
  bio: z.string().trim().max(2000).optional().default(""),
  avatar_url: optionalHttpUrlSchema.transform((val) => val ?? ""),
});

const optionalUrlSchema = optionalHttpUrlSchema;

export const cfpSubmitSchema = z
  .object({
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
      .record(z.string().max(128), z.union([z.string().max(5000), z.array(z.string().max(5000)).max(50)]))
      .refine((obj) => Object.keys(obj).length <= 50, "Maximum of 50 custom answers allowed")
      .optional()
      .default({}),
    // Speaker identity fields
    speaker_name: z.string().trim().min(1, "Full name is required").max(150),
    speaker_email: z.string().trim().email("Valid email is required").max(150),
    speaker_phone: z.string().trim().max(50).nullable().optional(),
    speaker_job_title: z.string().trim().max(150).nullable().optional(),
    speaker_company: z.string().trim().max(150).nullable().optional(),
    speaker_bio: z.string().trim().min(10, "Speaker bio must be at least 10 characters").max(5000),
    speaker_avatar_url: optionalHttpUrlSchema,
    speaker_linkedin_url: optionalHttpUrlSchema,
    speaker_twitter_url: optionalHttpUrlSchema,
    speaker_github_url: optionalHttpUrlSchema,
    speaker_portfolio_url: optionalUrlSchema,
    speaker_google_ecosystem: z.string().trim().max(100).nullable().optional(),
    speaker_google_ecosystem_details: z.string().trim().max(500).nullable().optional(),
    co_speakers: z.array(cfpCoSpeakerSchema).max(2).optional().default([]),
  })
  .and(accessibilitySchema);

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

export const cfpPublicVoteInputSchema = z.object({
  event_id: z.string().trim().min(1).max(128),
  submission_id: z.string().trim().min(1).max(128),
});

export const cfpPublicCommentInputSchema = z.object({
  event_id: z.string().trim().min(1).max(128),
  submission_id: z.string().trim().min(1).max(128),
  body: z
    .string()
    .trim()
    .min(5, "Feedback must be at least 5 characters")
    .max(1500, "Feedback must be 1,500 characters or fewer"),
});

export const cfpCommentModerationSchema = z.object({
  status: z.enum(["visible", "hidden"]),
  moderation_reason: z.string().trim().max(500).nullable().optional(),
});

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
    is_from_google_ecosystem: identity.speaker_google_ecosystem?.trim()
      ? normalizeSpeakerConfirmationEcosystem(identity.speaker_google_ecosystem)
      : undefined,
    ecosystem_details: identity.speaker_google_ecosystem_details?.trim() || undefined,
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
 * Builds a default public voting configuration (disabled / draft) for an event CFP.
 */
export function buildDefaultPublicVotingConfig(): EventCfpPublicVotingConfig {
  return {
    enabled: false,
    status: "draft",
    open_at: null,
    open_at_millis: null,
    close_at: null,
    close_at_millis: null,
    show_live_vote_counts: true,
    allow_comments: true,
    headline: "",
    intro_text: "",
  };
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
    public_voting: buildDefaultPublicVotingConfig(),
    updated_at: new Date().toISOString(),
  };
}

/**
 * Strips private fields (`late_invite_token_hash`) before exposing an EventCfpConfig publicly.
 */
export function sanitizePublicCfpConfig(config: EventCfpConfig): Omit<EventCfpConfig, "late_invite_token_hash"> {
  const { late_invite_token_hash: _stripped, ...rest } = config;
  return rest;
}

function resolveTimestampMs(millis: number | null | undefined, iso: string | null | undefined): number {
  if (typeof millis === "number") return millis;
  return iso ? Date.parse(iso) : Number.NaN;
}

/**
 * Evaluates public showcase visibility, voting availability, live tally visibility, and commenting permissions.
 */
export function isCfpVotingWindowOpen(
  config: EventCfpConfig | null | undefined,
  now: Date = new Date(),
): CfpVotingWindowEvaluation {
  const pv = config?.public_voting;
  if (!config?.enabled || !pv?.enabled) {
    return { state: "disabled", canViewShowcase: false, canVote: false, canViewCounts: false, canComment: false };
  }
  if (pv.status === "draft") {
    return { state: "draft", canViewShowcase: false, canVote: false, canViewCounts: false, canComment: false };
  }

  const nowMs = now.getTime();
  const openMs = resolveTimestampMs(pv.open_at_millis, pv.open_at);
  const closeMs = resolveTimestampMs(pv.close_at_millis, pv.close_at);

  if (pv.status === "closed" || (!Number.isNaN(closeMs) && nowMs > closeMs)) {
    return { state: "closed", canViewShowcase: true, canVote: false, canViewCounts: true, canComment: false };
  }
  if (!Number.isNaN(openMs) && nowMs < openMs) {
    return { state: "upcoming", canViewShowcase: true, canVote: false, canViewCounts: false, canComment: false };
  }

  return {
    state: "open",
    canViewShowcase: true,
    canVote: true,
    canViewCounts: Boolean(pv.show_live_vote_counts),
    canComment: Boolean(pv.allow_comments),
  };
}

function sanitizeHttpUrl(raw?: string | null, maxLen = 2000): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return null;
  return trimmed.slice(0, maxLen);
}

function trimOrNull(raw: string | null | undefined, maxLen: number): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

/**
 * Projects a CFP submission + identity into a zero-PII public showcase document.
 * Strictly allowlists public fields so private email/phone/UID/accessibility/review data can never leak.
 */
export function buildPublicShowcaseFromCfp(params: {
  submission: CfpSubmission;
  identity: CfpSubmissionIdentity;
  nowIso?: string;
}): CfpPublicShowcaseProposal {
  const { submission, identity } = params;
  const now = params.nowIso ?? new Date().toISOString();

  const tags = Array.isArray(submission.tags)
    ? submission.tags
        .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
        .map((t) => t.trim().slice(0, 40))
        .slice(0, 20)
    : null;

  const coSpeakers: CfpPublicCoSpeaker[] | null = Array.isArray(identity.co_speakers)
    ? identity.co_speakers
        .slice(0, 2)
        .map((co): CfpPublicCoSpeaker | null => {
          const name = typeof co?.name === "string" ? co.name.trim().slice(0, 150) : "";
          if (!name) return null;
          // Omit undefined keys so Firestore rules `hasOnlyAllowedFields` checks pass cleanly.
          const projected: CfpPublicCoSpeaker = { name };
          const jobTitle = trimOrNull(co.job_title, 150);
          const company = trimOrNull(co.company, 150);
          const bio = trimOrNull(co.bio, 2000);
          const avatarUrl = sanitizeHttpUrl(co.avatar_url);
          if (jobTitle) projected.job_title = jobTitle;
          if (company) projected.company = company;
          if (bio) projected.bio = bio;
          if (avatarUrl) projected.avatar_url = avatarUrl;
          return projected;
        })
        .filter((co): co is CfpPublicCoSpeaker => co !== null)
    : null;

  return {
    id: submission.id,
    event_id: submission.event_id,
    title: submission.title.trim().slice(0, 300),
    abstract: submission.abstract.trim().slice(0, 5000),
    outline: trimOrNull(submission.outline, 10000),
    track: trimOrNull(submission.track, 120),
    format: trimOrNull(submission.format, 100),
    level: trimOrNull(submission.level, 50),
    language: trimOrNull(submission.language, 50),
    duration_minutes:
      typeof submission.duration_minutes === "number" &&
      Number.isFinite(submission.duration_minutes) &&
      Math.round(submission.duration_minutes) > 0 &&
      Math.round(submission.duration_minutes) <= 480
        ? Math.round(submission.duration_minutes)
        : null,
    tags: tags?.length ? tags : null,
    slides_url: sanitizeHttpUrl(submission.slides_url),
    speaker_name: identity.speaker_name.trim().slice(0, 150),
    speaker_job_title: trimOrNull(identity.speaker_job_title, 150),
    speaker_company: trimOrNull(identity.speaker_company, 150),
    speaker_bio: trimOrNull(identity.speaker_bio, 5000),
    speaker_avatar_url: sanitizeHttpUrl(identity.speaker_avatar_url),
    speaker_linkedin_url: sanitizeHttpUrl(identity.speaker_linkedin_url),
    speaker_twitter_url: sanitizeHttpUrl(identity.speaker_twitter_url),
    speaker_github_url: sanitizeHttpUrl(identity.speaker_github_url),
    speaker_portfolio_url: sanitizeHttpUrl(identity.speaker_portfolio_url),
    speaker_google_ecosystem: trimOrNull(identity.speaker_google_ecosystem, 100),
    speaker_google_ecosystem_details: trimOrNull(identity.speaker_google_ecosystem_details, 500),
    co_speakers: coSpeakers?.length ? coSpeakers : null,
    published: true,
    showcased_at: submission.showcased_at?.trim() || now,
    updated_at: now,
  };
}

/**
 * Projects a public comment for community viewers, stripping author UID and moderation metadata.
 */
export function projectPublicComment(comment: CfpPublicComment, currentUid?: string | null): CfpPublicCommentView {
  return {
    id: comment.id,
    event_id: comment.event_id,
    submission_id: comment.submission_id,
    display_label: "Community Member",
    body: comment.body,
    is_mine: Boolean(currentUid && comment.author_uid === currentUid),
    created_at: comment.created_at,
  };
}

/**
 * Projects a public comment for organizers, stripping author/moderator UIDs while preserving moderation status.
 */
export function projectOrganizerComment(comment: CfpPublicComment): CfpOrganizerCommentView {
  return {
    id: comment.id,
    event_id: comment.event_id,
    submission_id: comment.submission_id,
    display_label: "Community Member",
    body: comment.body,
    status: comment.status,
    moderated_at: comment.moderated_at ?? null,
    moderation_reason: comment.moderation_reason ?? null,
    created_at: comment.created_at,
    updated_at: comment.updated_at,
  };
}

/**
 * Aggregates public votes per submission ID, optionally filtering to known showcased submission IDs.
 */
export function aggregatePublicVotes(
  votes: ReadonlyArray<Pick<CfpPublicVote, "submission_id">>,
  validSubmissionIds?: ReadonlySet<string>,
): { counts: Record<string, number>; totalVotes: number } {
  const counts: Record<string, number> = {};
  let totalVotes = 0;

  for (const vote of votes) {
    const subId = vote.submission_id;
    if (!subId || subId === "__proto__" || subId === "constructor" || subId === "prototype") continue;
    if (validSubmissionIds && !validSubmissionIds.has(subId)) continue;
    counts[subId] = (Object.hasOwn(counts, subId) ? counts[subId] : 0) + 1;
    totalVotes += 1;
  }

  return { counts, totalVotes };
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
    const votingCheck = isCfpVotingWindowOpen(cfg, now);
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
      voting_state: votingCheck.state,
      voting_open_at: cfg.public_voting?.open_at ?? null,
      voting_close_at: cfg.public_voting?.close_at ?? null,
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
