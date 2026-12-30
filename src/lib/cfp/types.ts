import type { AccessibilityFields } from "@/lib/accessibility/schema";
import type { CustomQuestion } from "@/lib/firestore/types";

export type CfpConfigStatus = "draft" | "open" | "closed";

export type CfpSubmissionStatus = "submitted" | "under_review" | "accepted" | "waitlisted" | "rejected" | "withdrawn";

export type CfpNotificationStatus = "pending" | "sent" | "failed";

export interface CfpFormatOption {
  id: string;
  label: string;
  duration_minutes: number;
}

export interface CfpKeyDate {
  label: string;
  date: string;
}

export type CfpPublicVotingStatus = "draft" | "open" | "closed";

export type CfpVotingWindowState = "disabled" | "draft" | "upcoming" | "open" | "closed";

export interface EventCfpPublicVotingConfig {
  enabled: boolean;
  status: CfpPublicVotingStatus;
  open_at?: string | null;
  open_at_millis?: number | null;
  close_at?: string | null;
  close_at_millis?: number | null;
  show_live_vote_counts: boolean;
  allow_comments: boolean;
  headline?: string;
  intro_text?: string;
}

/**
 * Public CFP configuration stored at `events/{eventId}.cfp_config`.
 * Plaintext `late_invite_token` MUST NEVER be stored here — only `late_invite_token_hash`.
 */
export interface EventCfpConfig {
  enabled: boolean;
  status: CfpConfigStatus;
  open_at?: string | null;
  close_at?: string | null;
  close_at_millis?: number | null;
  max_submissions_per_speaker: number;
  allow_co_speakers: boolean;
  max_co_speakers: number;
  blind_mode: boolean;
  headline?: string;
  intro_markdown?: string;
  guidelines_markdown?: string;
  perks_markdown?: string;
  banner_override_url?: string | null;
  key_dates?: CfpKeyDate[];
  tracks: string[];
  formats: CfpFormatOption[];
  audience_levels: string[];
  custom_questions: CustomQuestion[];
  late_invite_token_hash?: string | null;
  public_voting?: EventCfpPublicVotingConfig | null;
  updated_at: string;
}

/**
 * Organizer-only secret doc stored at `event_cfp_private/{eventId}`.
 */
export interface EventCfpPrivateConfig {
  event_id: string;
  late_invite_token: string;
  updated_at: string;
}

export interface CfpCoSpeaker {
  name: string;
  email: string;
  job_title?: string;
  company?: string;
  bio?: string;
  avatar_url?: string;
}

/**
 * Anonymous proposal document stored at `cfp_submissions/{submissionId}`.
 * Contains zero speaker PII so Blind Mode is enforced at the Firestore rules boundary.
 */
export interface CfpSubmission {
  id: string;
  event_id: string;
  speaker_uid: string;
  title: string;
  abstract: string;
  outline?: string | null;
  track?: string | null;
  format?: string | null;
  level?: string | null;
  language?: string | null;
  duration_minutes?: number | null;
  tags?: string[] | null;
  slides_url?: string | null;
  custom_answers?: Record<string, string | string[]> | null;
  has_co_speakers?: boolean | null;
  co_speakers_count?: number | null;
  status: CfpSubmissionStatus;
  notification_status: CfpNotificationStatus;
  notification_sent_at?: string | null;
  notification_error?: string | null;
  avg_score?: number | null;
  review_count?: number | null;
  promoted_confirmation_id?: string | null;
  assigned_session_id?: string | null;
  decision_at?: string | null;
  decision_by_id?: string | null;
  decision_by_name?: string | null;
  decision_notes?: string | null;
  late_invite_used?: boolean | null;
  showcase_for_voting?: boolean | null;
  showcased_at?: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Speaker & co-speaker PII stored at `cfp_submission_identities/{submissionId}`.
 * Readable only by owner, strict organizer, or team when `blind_mode != true`.
 */
export interface CfpSubmissionIdentity extends AccessibilityFields {
  id: string;
  event_id: string;
  speaker_uid: string;
  speaker_name: string;
  speaker_email: string;
  speaker_phone?: string | null;
  speaker_job_title?: string | null;
  speaker_company?: string | null;
  speaker_bio?: string | null;
  speaker_avatar_url?: string | null;
  speaker_linkedin_url?: string | null;
  speaker_twitter_url?: string | null;
  speaker_github_url?: string | null;
  speaker_portfolio_url?: string | null;
  speaker_google_ecosystem?: string | null;
  speaker_google_ecosystem_details?: string | null;
  co_speakers?: CfpCoSpeaker[] | null;
  created_at: string;
  updated_at: string;
}

/**
 * Reviewer evaluation stored at `cfp_reviews/{submissionId}_{reviewerUid}`.
 * Never readable by non-team speakers.
 */
export interface CfpReview {
  id: string;
  event_id: string;
  submission_id: string;
  reviewer_uid: string;
  reviewer_name: string;
  reviewer_email?: string | null;
  score: number;
  comment?: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Joined projection returned to Organizer / Reviewer / Member UIs.
 * When `blind_active` is true, `identity` is null and `speaker_uid` is masked.
 */
export interface CfpJoinedSubmission extends CfpSubmission {
  pseudonym: string;
  blind_active: boolean;
  identity: CfpSubmissionIdentity | null;
  reviews?: CfpReview[];
  my_review?: CfpReview | null;
  event_title?: string;
  event_start_date?: string;
  public_vote_count?: number;
  public_comment_count?: number;
}

export type CfpWindowState = "disabled" | "draft" | "upcoming" | "open" | "closed" | "invite_open";

export type PublicCfpDirectoryBucket = "active" | "upcoming" | "completed";

export interface PublicCfpDirectoryItem {
  event_id: string;
  event_title: string;
  event_start_date: string;
  event_end_date?: string;
  event_status?: string;
  venue_name?: string;
  venue_city?: string;
  is_virtual_event?: boolean;
  banner_url?: string;
  headline: string;
  intro_preview: string;
  open_at?: string | null;
  close_at?: string | null;
  tracks: string[];
  formats: CfpFormatOption[];
  audience_levels: string[];
  allow_co_speakers: boolean;
  max_submissions_per_speaker: number;
  window_state: CfpWindowState;
  bucket: PublicCfpDirectoryBucket;
  voting_state?: CfpVotingWindowState;
  voting_open_at?: string | null;
  voting_close_at?: string | null;
}

export interface CfpPublicCoSpeaker {
  name: string;
  job_title?: string;
  company?: string;
  bio?: string;
  avatar_url?: string;
}

export interface CfpPublicShowcaseProposal {
  id: string;
  event_id: string;
  title: string;
  abstract: string;
  outline?: string | null;
  track?: string | null;
  format?: string | null;
  level?: string | null;
  language?: string | null;
  duration_minutes?: number | null;
  tags?: string[] | null;
  slides_url?: string | null;
  speaker_name: string;
  speaker_job_title?: string | null;
  speaker_company?: string | null;
  speaker_bio?: string | null;
  speaker_avatar_url?: string | null;
  speaker_linkedin_url?: string | null;
  speaker_twitter_url?: string | null;
  speaker_github_url?: string | null;
  speaker_portfolio_url?: string | null;
  speaker_google_ecosystem?: string | null;
  speaker_google_ecosystem_details?: string | null;
  co_speakers?: CfpPublicCoSpeaker[] | null;
  published: boolean;
  showcased_at: string;
  updated_at: string;
}

export interface CfpPublicVote {
  id: string;
  event_id: string;
  submission_id: string;
  voter_uid: string;
  created_at: string;
  updated_at: string;
}

export type CfpPublicCommentStatus = "visible" | "hidden";

export interface CfpPublicComment {
  id: string;
  event_id: string;
  submission_id: string;
  author_uid: string;
  display_label: "Community Member";
  body: string;
  status: CfpPublicCommentStatus;
  moderated_at?: string | null;
  moderated_by_id?: string | null;
  moderation_reason?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CfpPublicCommentView {
  id: string;
  event_id: string;
  submission_id: string;
  display_label: "Community Member";
  body: string;
  is_mine: boolean;
  created_at: string;
}

export interface CfpOrganizerCommentView {
  id: string;
  event_id: string;
  submission_id: string;
  display_label: "Community Member";
  body: string;
  status: CfpPublicCommentStatus;
  moderated_at?: string | null;
  moderation_reason?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CfpVotingWindowEvaluation {
  state: CfpVotingWindowState;
  canViewShowcase: boolean;
  canVote: boolean;
  canViewCounts: boolean;
  canComment: boolean;
}

export type CfpAiConsensus = "strong_accept" | "lean_accept" | "split" | "lean_reject" | "strong_reject";

export interface CfpAiReviewSummary {
  submission_id: string;
  consensus: CfpAiConsensus;
  summary: string;
  strengths: string[];
  concerns: string[];
  suggested_decision: "accepted" | "waitlisted" | "rejected";
  rationale: string;
  avg_score: number;
  review_count: number;
  generated_at: string;
}

export interface CfpAiCurationItem {
  submission_id: string;
  recommended_status: "accepted" | "waitlisted" | "rejected";
  confidence: "high" | "medium" | "low";
  reason: string;
}

export interface CfpAiCurationResult {
  event_id: string;
  executive_summary: string;
  track_balance_notes: string[];
  recommendations: CfpAiCurationItem[];
  generated_at: string;
}

export const DEFAULT_CFP_TRACKS = ["Android", "Cloud", "AI / ML", "Web", "Flutter", "Firebase", "Career & Community"];

export const DEFAULT_CFP_FORMATS: CfpFormatOption[] = [
  { id: "talk_45", label: "Technical Talk (45 mins)", duration_minutes: 45 },
  { id: "talk_30", label: "Session Talk (30 mins)", duration_minutes: 30 },
  { id: "lightning_15", label: "Lightning Talk (15 mins)", duration_minutes: 15 },
  { id: "workshop_90", label: "Hands-on Workshop (90 mins)", duration_minutes: 90 },
  { id: "panel_45", label: "Panel Discussion (45 mins)", duration_minutes: 45 },
];

export const DEFAULT_CFP_AUDIENCE_LEVELS = ["Beginner", "Intermediate", "Advanced", "All Levels"];
