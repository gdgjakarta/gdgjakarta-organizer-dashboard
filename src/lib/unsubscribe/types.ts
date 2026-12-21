import { z } from "zod";

export const CHAPTER_MEMBER_AUDIENCE_TYPES = [
  "chapter_members",
  "chapter_members_without_ticket",
  "chapter_members_never_registered",
] as const;

export type ChapterMemberAudienceType = (typeof CHAPTER_MEMBER_AUDIENCE_TYPES)[number];

export function isChapterMemberAudience(audienceType: string | undefined | null): boolean {
  if (!audienceType) return false;
  return (CHAPTER_MEMBER_AUDIENCE_TYPES as readonly string[]).includes(audienceType);
}

export const LEAVE_REASON_CODES = [
  "too_many_emails",
  "not_relevant",
  "relocated",
  "joined_by_mistake",
  "privacy_concerns",
  "other",
] as const;

export type LeaveReasonCode = (typeof LEAVE_REASON_CODES)[number];

export interface LeaveReasonOption {
  code: LeaveReasonCode;
  label: string;
}

export const LEAVE_REASON_OPTIONS: readonly LeaveReasonOption[] = [
  { code: "too_many_emails", label: "Too many emails or notifications" },
  { code: "not_relevant", label: "Content or events are no longer relevant to me" },
  { code: "relocated", label: "I moved away from Jakarta / no longer in the area" },
  { code: "joined_by_mistake", label: "I didn't mean to join or don't recognize this chapter" },
  { code: "privacy_concerns", label: "Privacy or data concerns" },
  { code: "other", label: "Other" },
] as const;

export const submitUnsubscribeSchema = z
  .object({
    token: z.string().trim().min(1).optional(),
    idToken: z.string().trim().min(1).optional(),
    reason: z.enum(LEAVE_REASON_CODES, {
      error: "Please select a reason for leaving GDG Jakarta.",
    }),
    reasonDetails: z.string().trim().max(500, "Details must be 500 characters or fewer.").optional(),
    confirmed: z.literal(true, {
      error: "Please confirm that you understand this action is permanent.",
    }),
  })
  .refine((val) => Boolean(val.token || val.idToken), {
    message: "A valid unsubscribe link or Google Sign-In session is required.",
    path: ["token"],
  })
  .refine((val) => val.reason !== "other" || Boolean(val.reasonDetails && val.reasonDetails.trim().length > 0), {
    message: "Please provide a brief explanation when selecting Other.",
    path: ["reasonDetails"],
  });

export type SubmitUnsubscribeInput = z.infer<typeof submitUnsubscribeSchema>;

export type UnsubscribeVerificationStatus = "valid" | "missing" | "invalid" | "expired" | "team_member";

export interface UnsubscribeVerificationResult {
  status: UnsubscribeVerificationStatus;
  maskedEmail?: string;
  source?: "email_token" | "google_signin";
  error?: string;
}

export type DeletionStepOutcome = "deleted" | "not_found" | "failed" | "skipped";

export interface SubmitUnsubscribeResult {
  success: boolean;
  alreadyLeft?: boolean;
  blocked?: "team_member" | "rate_limited";
  error?: string;
  steps?: {
    bevy: DeletionStepOutcome;
    firestore: DeletionStepOutcome;
    firebaseAuth: DeletionStepOutcome;
  };
}

export interface ChapterLeaveLogEntry {
  id: string;
  emailHash?: string;
  isSuppressed?: boolean;
  reasonCode: LeaveReasonCode | string;
  reasonDetails: string | null;
  maskedEmail: string;
  leftAt: string;
  source: "email_token" | "google_signin" | string;
  deletionStatus: {
    bevy: DeletionStepOutcome | string;
    firestore: DeletionStepOutcome | string;
    firebaseAuth: DeletionStepOutcome | string;
  };
}

export interface FetchChapterLeaveLogsResult {
  success: boolean;
  logs?: ChapterLeaveLogEntry[];
  error?: string;
}
