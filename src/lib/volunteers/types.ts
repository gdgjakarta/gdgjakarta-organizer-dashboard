import type { AccessibilityFields } from "@/lib/accessibility/schema";
import type { CustomQuestion } from "@/lib/firestore/types";

export type VolunteerConfigStatus = "draft" | "open" | "closed";

export type VolunteerApplicationStatus =
  | "submitted"
  | "shortlisted"
  | "approved"
  | "waitlisted"
  | "rejected"
  | "cancelled"
  | "withdrawn";

export type VolunteerNotificationStatus = "unsent" | "sent" | "failed";

export type VolunteerAiRecommendation = "strong_yes" | "yes" | "maybe" | "no";

export type VolunteerWindowState = "disabled" | "draft" | "upcoming" | "open" | "closed" | "invite_open";

export type VolunteerApplicantGender = "Male" | "Female" | "Prefer not to say";

export type VolunteerApplicantRoleBadge = "organizer" | "core_team" | "member";

export type VolunteerSocialPlatform = "linkedin" | "instagram" | "x" | "github" | "website" | "other";

export interface VolunteerSocialLink {
  platform: VolunteerSocialPlatform;
  label?: string;
  url: string;
}

export interface VolunteerRoleOption {
  id: string;
  name: string;
  description?: string;
  quota?: number | null;
}

/**
 * Public volunteer configuration stored at `events/{eventId}.volunteer_config`.
 * Plaintext `late_invite_token` and WhatsApp group links MUST NEVER be stored here.
 */
export interface EventVolunteerConfig {
  enabled: boolean;
  status: VolunteerConfigStatus;
  open_at?: string | null;
  close_at?: string | null;
  close_at_millis?: number | null;
  headline?: string;
  intro_markdown?: string;
  guidelines_markdown?: string;
  perks_markdown?: string;
  roles: VolunteerRoleOption[];
  custom_questions: CustomQuestion[];
  portfolio_required_role_ids?: string[];
  required_social_platforms?: VolunteerSocialPlatform[];
  role_required_social_platforms?: Record<string, VolunteerSocialPlatform[]>;
  late_invite_token_hash?: string | null;
  updated_at: string;
}

/**
 * Organizer-only secret configuration stored at `event_volunteer_private/{eventId}`.
 * Protected by `isStrictOrganizer()` in `firestore.rules`.
 */
export interface EventVolunteerPrivateConfig {
  event_id: string;
  whatsapp_group_link: string;
  role_whatsapp_links?: Record<string, string>;
  reply_contact_email: string;
  late_invite_token?: string | null;
  updated_at: string;
}

/**
 * Volunteer application document stored at `volunteer_applications/${eventId}_${uid}`.
 */
export interface VolunteerApplication extends AccessibilityFields {
  id: string;
  event_id: string;
  applicant_uid: string;
  applicant_name: string;
  applicant_email: string;
  applicant_avatar_url?: string | null;
  applicant_role_badge: VolunteerApplicantRoleBadge;
  whatsapp_number: string;
  gender: VolunteerApplicantGender;
  domicile: string;
  institution: string;
  linkedin_url?: string | null;
  other_social_media?: string | null;
  primary_role_id: string;
  primary_role_name: string;
  secondary_role_id?: string | null;
  secondary_role_name?: string | null;
  interest_reason: string;
  relevant_experience: string;
  why_choose_you: string;
  portfolio_or_stories?: string | null;
  questions_or_comments?: string | null;
  custom_answers?: Record<string, string | string[]> | null;
  confirmation_jobdesc: boolean;
  confirmation_updates: boolean;
  status: VolunteerApplicationStatus;
  assigned_role_id?: string | null;
  assigned_role_name?: string | null;
  notification_status: VolunteerNotificationStatus;
  notification_sent_at?: string | null;
  notification_error?: string | null;
  late_invite_used?: boolean | null;
  content_hash: string;
  created_at: string;
  updated_at: string;
}

/**
 * Organizer-only curation & AI evaluation stored at `volunteer_curation/${eventId}_${uid}`.
 * Protected by `isStrictOrganizer()` in `firestore.rules`.
 */
export interface VolunteerCurationRecord {
  id: string;
  event_id: string;
  application_id: string;
  organizer_notes?: string | null;
  ai_summary?: string | null;
  ai_fit_score?: number | null;
  ai_recommended_decision?: VolunteerAiRecommendation | null;
  ai_recommended_role_id?: string | null;
  ai_recommended_role_name?: string | null;
  ai_strengths?: string[] | null;
  ai_concerns?: string[] | null;
  ai_input_hash?: string | null;
  ai_generated_at?: string | null;
  ai_model?: string | null;
  decision_by_id?: string | null;
  decision_by_name?: string | null;
  decision_at?: string | null;
  updated_at: string;
}

export type VolunteerJoinedApplication = VolunteerApplication & {
  curation?: VolunteerCurationRecord | null;
  is_ai_stale?: boolean;
  event_title?: string;
  event_start_date?: string;
};

export interface VolunteerCohortShortlistRecommendation {
  application_id: string;
  applicant_name: string;
  recommended_role_id: string;
  recommended_role_name: string;
  reason: string;
  priority: "high" | "medium";
}

/**
 * Organizer-only cohort shortlist stored at `event_volunteer_ai_shortlists/{eventId}`.
 */
export interface VolunteerCohortShortlist {
  event_id: string;
  summary: string;
  recommendations: VolunteerCohortShortlistRecommendation[];
  role_fill_notes: string[];
  generated_at: string;
  model: string;
}

export interface VolunteerRoleQuotaStat {
  role_id: string;
  role_name: string;
  quota: number | null;
  primary_count: number;
  secondary_count: number;
  approved_count: number;
  shortlisted_count: number;
  submitted_count: number;
  waitlisted_count: number;
  remaining_quota: number | null;
}
