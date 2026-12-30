"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

import { sendEmailBlast } from "@/app/(main)/dashboard/email-manager/_actions/send-email-blast";
import type { BevyAgenda, BevyAgendaDay } from "@/lib/bevy/types";
import { hashInviteToken, verifyInviteTokenHash } from "@/lib/cfp/token-crypto";
import type {
  CfpAiCurationResult,
  CfpAiReviewSummary,
  CfpJoinedSubmission,
  CfpPublicComment,
  CfpPublicVote,
  CfpReview,
  CfpSubmission,
  CfpSubmissionIdentity,
  CfpSubmissionStatus,
  CfpWindowState,
  EventCfpConfig,
  EventCfpPrivateConfig,
  PublicCfpDirectoryItem,
} from "@/lib/cfp/types";
import {
  aggregatePublicVotes,
  buildDefaultEventCfpConfig,
  buildDefaultPublicVotingConfig,
  buildSpeakerConfirmationFromCfp,
  type CfpSlotAssignInput,
  type CfpSubmitInput,
  cfpConfigSchema,
  cfpDecisionSchema,
  cfpReviewSchema,
  cfpSlotAssignSchema,
  cfpSubmitSchema,
  classifyPublicCfpDirectoryItems,
  computeReviewStats,
  deriveCfpPseudonym,
  findAgendaSlotConflicts,
  isCfpWindowOpen,
  projectCfpSubmission,
  sanitizeCfpAiCurationResult,
  sanitizeCfpAiReviewSummary,
} from "@/lib/cfp/validation";
import {
  getCleanDefaultTemplateDataForType,
  getDefaultTemplateByKey,
  interpolateTemplateHtml,
  splitFullName,
} from "@/lib/events/email-templates";
import { sanitizePublicEventForClient } from "@/lib/firestore/event-sanitizer";
import type { EmailTemplateKey, EventPresentationSlide, EventSession, FirestoreEvent } from "@/lib/firestore/types";
import { isServiceAccountConfigured } from "@/lib/google-service-account";
import { extractApiMessage } from "@/lib/utils";
import { generateGeminiContent } from "@/server/gemini";
import {
  type GenerateCfpTalkCoreResult,
  type GenerateSpeakerBioCoreResult,
  generateCfpTalkCore,
  generateSpeakerBioCore,
} from "@/server/speaker-ai-service";

import { verifyFirebaseIdToken } from "./auth-actions";
import {
  getAuthenticatedSessionUser,
  isAuthorizedExecutiveOrganizerSession,
  isAuthorizedOrganizerSession,
} from "./auth-guard";
import { sendEmailDirectInternal } from "./email-template-actions";
import {
  batchCommitFirestoreWrites,
  deleteFirestoreDoc,
  getFirestoreDoc,
  getFirestoreEventByIdServer,
  getFirestoreServiceToken,
  patchFirestoreDoc,
  patchFirestoreDocDetailed,
  queryFirestoreDocs,
} from "./firestore-admin";
import { deleteFirestoreDocAsService, queryFirestoreDocsAsService } from "./firestore-service";
import { randomBytes } from "node:crypto";

const generateCfpId = (prefix: string, bytes = 12) => `${prefix}_${randomBytes(bytes).toString("hex")}`;

async function getVerifiedSessionIdentity(): Promise<{ uid: string; email?: string; emailVerified: boolean } | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("auth_token")?.value?.trim();
    if (!token) return null;
    const verified = await verifyFirebaseIdToken(token);
    if (!verified.valid || !verified.uid) return null;
    return { uid: verified.uid, email: verified.email, emailVerified: verified.emailVerified === true };
  } catch {
    return null;
  }
}

function stripPrivateHashFromConfig(config: EventCfpConfig): Omit<EventCfpConfig, "late_invite_token_hash"> {
  const { late_invite_token_hash: _omitted, ...publicConfig } = config;
  return publicConfig;
}

function stripInternalCfpReviewFields(submission: CfpJoinedSubmission): CfpJoinedSubmission {
  const {
    avg_score: _avgScore,
    review_count: _reviewCount,
    decision_notes: _decisionNotes,
    decision_by_id: _decisionById,
    decision_by_name: _decisionByName,
    ...speakerSafe
  } = submission;
  return speakerSafe;
}

// ---------------------------------------------------------------------------
// 1. Public CFP Landing, Directory & Config Reads
// ---------------------------------------------------------------------------

export async function listPublicCfpDirectoryAction(): Promise<{
  success: boolean;
  active: PublicCfpDirectoryItem[];
  upcoming: PublicCfpDirectoryItem[];
  completed: PublicCfpDirectoryItem[];
  error?: string;
}> {
  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const events = await queryFirestoreDocs<FirestoreEvent>(
      "events",
      [
        {
          fieldFilter: {
            field: { fieldPath: "cfp_config.enabled" },
            op: "EQUAL",
            value: { booleanValue: true },
          },
        },
      ],
      100,
      serviceToken,
    );

    const safeEvents = events.map((ev) => sanitizePublicEventForClient(ev, { includeVirtualLinks: false }));
    const { active, upcoming, completed } = classifyPublicCfpDirectoryItems(safeEvents);
    return { success: true, active, upcoming, completed };
  } catch (err) {
    return {
      success: false,
      active: [],
      upcoming: [],
      completed: [],
      error: extractApiMessage(err, "Failed to load Call for Speakers directory."),
    };
  }
}

export async function getEventCfpPublicAction(
  eventId: string | number,
  inviteToken?: string | null,
): Promise<{
  success: boolean;
  event?: FirestoreEvent;
  config?: Omit<EventCfpConfig, "late_invite_token_hash">;
  windowState?: CfpWindowState;
  canSubmit?: boolean;
  hasValidLateInvite?: boolean;
  mySubmissions?: CfpJoinedSubmission[];
  memberPrefill?: {
    name?: string;
    email?: string;
    phone?: string;
    job_title?: string;
    company?: string;
    bio?: string;
    avatar_url?: string;
    linkedin_url?: string;
    twitter_url?: string;
    github_url?: string;
    portfolio_url?: string;
  } | null;
  error?: string;
}> {
  try {
    const event = await getFirestoreEventByIdServer(String(eventId));
    if (!event) {
      return { success: false, error: "Event not found." };
    }
    const isRestrictedEvent =
      String(event.status ?? "").toLowerCase() === "draft" ||
      event.is_hidden === true ||
      (event as { hidden?: boolean }).hidden === true ||
      event.is_test === true;
    if (isRestrictedEvent && !(await isAuthorizedExecutiveOrganizerSession())) {
      return { success: false, error: "Event not found." };
    }

    const config = event.cfp_config ?? buildDefaultEventCfpConfig(event.title);
    const hasValidLateInvite = verifyInviteTokenHash(eventId, inviteToken, config.late_invite_token_hash);
    const windowCheck = isCfpWindowOpen(config, new Date(), hasValidLateInvite);

    const identity = await getVerifiedSessionIdentity();
    let mySubmissions: CfpJoinedSubmission[] = [];
    let memberPrefill = null;

    if (identity?.uid) {
      const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
      const [subs, ids, memberDoc] = await Promise.all([
        queryFirestoreDocs<CfpSubmission>(
          "cfp_submissions",
          [
            { fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: String(eventId) } } },
            { fieldFilter: { field: { fieldPath: "speaker_uid" }, op: "EQUAL", value: { stringValue: identity.uid } } },
          ],
          undefined,
          serviceToken,
        ),
        queryFirestoreDocs<CfpSubmissionIdentity>(
          "cfp_submission_identities",
          [
            { fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: String(eventId) } } },
            { fieldFilter: { field: { fieldPath: "speaker_uid" }, op: "EQUAL", value: { stringValue: identity.uid } } },
          ],
          undefined,
          serviceToken,
        ),
        getFirestoreDoc("members", identity.uid, serviceToken),
      ]);

      const identityMap = new Map(ids.map((idDoc) => [idDoc.id, idDoc]));
      mySubmissions = subs
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
        .map((sub) =>
          stripInternalCfpReviewFields(
            projectCfpSubmission(sub, identityMap.get(sub.id) ?? null, false, {
              event_title: event.title,
              event_start_date: event.start_date,
            }),
          ),
        );

      const authUser = !memberDoc?.name ? await getAuthenticatedSessionUser() : null;
      const fallbackName = authUser?.id === identity.uid ? authUser.name : undefined;
      if (memberDoc) {
        memberPrefill = {
          name: (memberDoc.name as string) || fallbackName,
          email: (memberDoc.email as string) || identity.email,
          phone: (memberDoc.phone as string) || undefined,
          job_title: (memberDoc.title as string) || undefined,
          company: ((memberDoc.company || memberDoc.company_or_institution) as string) || undefined,
          bio: (memberDoc.bio as string) || undefined,
          avatar_url: ((memberDoc.avatar_url || memberDoc.photo_url) as string) || undefined,
          linkedin_url: (memberDoc.linkedin as string) || undefined,
          twitter_url: (memberDoc.twitter as string) || undefined,
          github_url: (memberDoc.github as string) || undefined,
          portfolio_url: (memberDoc.website as string) || undefined,
        };
      } else {
        memberPrefill = { name: fallbackName, email: identity.email };
      }
    }

    return {
      success: true,
      event: sanitizePublicEventForClient(event, { includeVirtualLinks: false }),
      config: stripPrivateHashFromConfig(config),
      windowState: windowCheck.state,
      canSubmit: windowCheck.open,
      hasValidLateInvite,
      mySubmissions,
      memberPrefill,
    };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to load Call for Speakers configuration.") };
  }
}

// ---------------------------------------------------------------------------
// 2. Organizer CFP Config Management (Strict Executive Organizer Only)
// ---------------------------------------------------------------------------

export async function updateEventCfpConfigAction(
  eventId: string | number,
  input: Partial<EventCfpConfig>,
): Promise<{ success: boolean; config?: EventCfpConfig; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer privileges required." };
  }

  try {
    const existingEvent = await getFirestoreEventByIdServer(String(eventId));
    if (!existingEvent) {
      return { success: false, error: "Event not found." };
    }

    const base = existingEvent.cfp_config ?? buildDefaultEventCfpConfig(existingEvent.title);
    const mergedInput = {
      ...base,
      ...input,
      ...(input.public_voting !== undefined
        ? {
            public_voting:
              input.public_voting === null
                ? null
                : {
                    ...buildDefaultPublicVotingConfig(),
                    ...(base.public_voting ?? {}),
                    ...input.public_voting,
                  },
          }
        : {}),
    };
    const parsed = cfpConfigSchema.safeParse(mergedInput);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues.map((i) => i.message).join(", ") };
    }

    const closeAt = parsed.data.close_at || null;
    const closeAtMillis = closeAt && !Number.isNaN(Date.parse(closeAt)) ? Date.parse(closeAt) : null;

    const rawPublicVoting = parsed.data.public_voting;
    let normalizedPublicVoting: EventCfpConfig["public_voting"] = null;
    if (rawPublicVoting) {
      const pv = { ...buildDefaultPublicVotingConfig(), ...rawPublicVoting };
      const pvOpenAt = pv.open_at || null;
      const pvCloseAt = pv.close_at || null;
      const pvOpenAtMillis = pvOpenAt ? Date.parse(pvOpenAt) : null;
      const pvCloseAtMillis = pvCloseAt ? Date.parse(pvCloseAt) : null;
      if (pvOpenAt && (pvOpenAtMillis === null || Number.isNaN(pvOpenAtMillis))) {
        return { success: false, error: "Public voting open date is invalid." };
      }
      if (pvCloseAt && (pvCloseAtMillis === null || Number.isNaN(pvCloseAtMillis))) {
        return { success: false, error: "Public voting close date is invalid." };
      }
      if (pvOpenAtMillis !== null && pvCloseAtMillis !== null && pvOpenAtMillis > pvCloseAtMillis) {
        return { success: false, error: "Public voting open date must be earlier than or equal to the close date." };
      }
      normalizedPublicVoting = {
        ...pv,
        open_at: pvOpenAt,
        open_at_millis: pvOpenAtMillis,
        close_at: pvCloseAt,
        close_at_millis: pvCloseAtMillis,
      };
    }

    const mergedConfig: EventCfpConfig = {
      ...parsed.data,
      open_at: parsed.data.open_at || null,
      close_at: closeAt,
      close_at_millis: closeAtMillis,
      banner_override_url: parsed.data.banner_override_url || null,
      // Preserve existing hash — never accept raw late_invite_token on public events doc
      late_invite_token_hash: base.late_invite_token_hash ?? null,
      public_voting: normalizedPublicVoting,
      updated_at: new Date().toISOString(),
    };

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const res = await patchFirestoreDocDetailed(
      "events",
      String(eventId),
      { cfp_config: mergedConfig as unknown as Record<string, unknown> },
      true,
      serviceToken,
    );
    if (!res.ok) {
      return { success: false, error: res.error || "Failed to save CFP configuration." };
    }

    revalidatePath(`/dashboard/events/${eventId}`);
    revalidatePath(`/events/${eventId}/cfp`);
    revalidatePath(`/events/${eventId}/cfp/vote`);
    revalidatePath(`/events/${eventId}`);
    revalidatePath("/cfp");
    return { success: true, config: mergedConfig };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to update CFP configuration.") };
  }
}

export async function getEventCfpPrivateTokenAction(
  eventId: string | number,
): Promise<{ success: boolean; late_invite_token?: string | null; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer privileges required." };
  }

  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const doc = (await getFirestoreDoc(
      "event_cfp_private",
      String(eventId),
      serviceToken,
    )) as unknown as EventCfpPrivateConfig | null;
    return { success: true, late_invite_token: doc?.late_invite_token ?? null };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to read CFP invite token.") };
  }
}

export async function regenerateCfpLateInviteTokenAction(
  eventId: string | number,
): Promise<{ success: boolean; late_invite_token?: string; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer privileges required." };
  }

  try {
    const existingEvent = await getFirestoreEventByIdServer(String(eventId));
    if (!existingEvent) {
      return { success: false, error: "Event not found." };
    }

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const rawToken = generateCfpId("cfpinv", 16);
    const tokenHash = hashInviteToken(eventId, rawToken);
    const now = new Date().toISOString();

    const privateSaved = await patchFirestoreDocDetailed(
      "event_cfp_private",
      String(eventId),
      { event_id: String(eventId), late_invite_token: rawToken, updated_at: now },
      false,
      serviceToken,
    );
    if (!privateSaved.ok) {
      return { success: false, error: privateSaved.error || "Failed to save private CFP invite token." };
    }

    const baseConfig = existingEvent.cfp_config ?? buildDefaultEventCfpConfig(existingEvent.title);
    const updatedConfig: EventCfpConfig = {
      ...baseConfig,
      late_invite_token_hash: tokenHash,
      updated_at: now,
    };
    const publicSaved = await patchFirestoreDocDetailed(
      "events",
      String(eventId),
      { cfp_config: updatedConfig as unknown as Record<string, unknown> },
      true,
      serviceToken,
    );
    if (!publicSaved.ok) {
      return { success: false, error: publicSaved.error || "Failed to update CFP invite token hash." };
    }

    revalidatePath(`/dashboard/events/${eventId}`);
    return { success: true, late_invite_token: rawToken };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to regenerate CFP invite token.") };
  }
}

export async function cloneCfpConfigFromEventAction(
  targetEventId: string | number,
  sourceEventId: string | number,
): Promise<{ success: boolean; config?: EventCfpConfig; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer privileges required." };
  }

  try {
    const [targetEvent, sourceEvent] = await Promise.all([
      getFirestoreEventByIdServer(String(targetEventId)),
      getFirestoreEventByIdServer(String(sourceEventId)),
    ]);
    if (!targetEvent) return { success: false, error: "Target event not found." };
    if (!sourceEvent?.cfp_config) {
      return { success: false, error: "Source event does not have a CFP configuration to clone." };
    }

    const src = sourceEvent.cfp_config;
    const cloned: EventCfpConfig = {
      enabled: false,
      status: "draft",
      open_at: null,
      close_at: null,
      close_at_millis: null,
      max_submissions_per_speaker: src.max_submissions_per_speaker ?? 3,
      allow_co_speakers: src.allow_co_speakers ?? true,
      max_co_speakers: Math.min(2, src.max_co_speakers ?? 2),
      blind_mode: src.blind_mode ?? true,
      headline: `Call for Speakers — ${targetEvent.title}`,
      intro_markdown: src.intro_markdown ?? "",
      guidelines_markdown: src.guidelines_markdown ?? "",
      perks_markdown: src.perks_markdown ?? "",
      banner_override_url: null,
      key_dates: [],
      tracks: [...(src.tracks ?? [])],
      formats: [...(src.formats ?? [])],
      audience_levels: [...(src.audience_levels ?? [])],
      custom_questions: [...(src.custom_questions ?? [])],
      late_invite_token_hash: targetEvent.cfp_config?.late_invite_token_hash ?? null,
      public_voting: {
        ...buildDefaultPublicVotingConfig(),
        show_live_vote_counts: src.public_voting?.show_live_vote_counts ?? true,
        allow_comments: src.public_voting?.allow_comments ?? true,
      },
      updated_at: new Date().toISOString(),
    };

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const res = await patchFirestoreDocDetailed(
      "events",
      String(targetEventId),
      { cfp_config: cloned as unknown as Record<string, unknown> },
      true,
      serviceToken,
    );
    if (!res.ok) {
      return { success: false, error: res.error || "Failed to clone CFP configuration." };
    }

    revalidatePath(`/dashboard/events/${targetEventId}`);
    return { success: true, config: cloned };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to clone CFP configuration.") };
  }
}

// ---------------------------------------------------------------------------
// 3. Speaker Submission, Edit, Withdraw & My Proposals (Authenticated Member)
// ---------------------------------------------------------------------------

export async function submitCfpProposalAction(
  eventId: string | number,
  input: CfpSubmitInput,
  inviteToken?: string | null,
): Promise<{ success: boolean; submissionId?: string; emailSent?: boolean; error?: string }> {
  const identity = await getVerifiedSessionIdentity();
  if (!identity?.email) {
    return { success: false, error: "Please sign in with Google to submit a talk proposal." };
  }
  if (!identity.emailVerified) {
    return { success: false, error: "Please verify your email address before submitting a talk proposal." };
  }

  const eventIdStr = String(eventId).trim();
  if (!eventIdStr || eventIdStr.includes("/")) {
    return { success: false, error: "Invalid event ID." };
  }

  try {
    const event = await getFirestoreEventByIdServer(eventIdStr);
    if (!event?.cfp_config) {
      return { success: false, error: "Call for Speakers is not configured for this event." };
    }

    const isRestrictedEvent =
      String(event.status ?? "").toLowerCase() === "draft" ||
      event.is_hidden === true ||
      (event as { hidden?: boolean }).hidden === true ||
      event.is_test === true;
    const config = event.cfp_config;
    const hasValidLateInvite = verifyInviteTokenHash(eventIdStr, inviteToken, config.late_invite_token_hash);
    if (isRestrictedEvent && !hasValidLateInvite && !(await isAuthorizedExecutiveOrganizerSession())) {
      return { success: false, error: "Event not found." };
    }
    const windowCheck = isCfpWindowOpen(config, new Date(), hasValidLateInvite);
    if (!windowCheck.open) {
      return { success: false, error: "Call for Speakers is currently closed for this event." };
    }

    const parsed = cfpSubmitSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues.map((i) => i.message).join(", ") };
    }

    const data = parsed.data;
    const coSpeakers = config.allow_co_speakers ? data.co_speakers.slice(0, config.max_co_speakers ?? 2) : [];

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    // Enforce max submissions per speaker (excluding withdrawn); fail closed on query errors when serviceToken is configured.
    const quotaFilters = [
      { fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: eventIdStr } } },
      { fieldFilter: { field: { fieldPath: "speaker_uid" }, op: "EQUAL", value: { stringValue: identity.uid } } },
    ];
    const existingSubs = serviceToken
      ? ((await queryFirestoreDocsAsService(
          "cfp_submissions",
          quotaFilters,
          100,
          serviceToken,
        )) as unknown as CfpSubmission[])
      : await queryFirestoreDocs<CfpSubmission>("cfp_submissions", quotaFilters, 100);
    const activeCount = existingSubs.filter((s) => s.status !== "withdrawn").length;
    if (activeCount >= (config.max_submissions_per_speaker || 3)) {
      return {
        success: false,
        error: `You have reached the maximum of ${config.max_submissions_per_speaker} active proposals for this event.`,
      };
    }

    const submissionId = generateCfpId("cfp", 12);
    const now = new Date().toISOString();

    const submissionDoc: CfpSubmission = {
      id: submissionId,
      event_id: eventIdStr,
      speaker_uid: identity.uid,
      title: data.title,
      abstract: data.abstract,
      outline: data.outline || null,
      track: data.track,
      format: data.format,
      level: data.level,
      language: data.language,
      duration_minutes: data.duration_minutes,
      tags: data.tags,
      slides_url: data.slides_url || null,
      custom_answers: data.custom_answers,
      has_co_speakers: coSpeakers.length > 0,
      co_speakers_count: coSpeakers.length,
      status: "submitted",
      notification_status: "pending",
      avg_score: 0,
      review_count: 0,
      promoted_confirmation_id: null,
      assigned_session_id: null,
      late_invite_used: hasValidLateInvite,
      created_at: now,
      updated_at: now,
    };

    const identityDoc: CfpSubmissionIdentity = {
      id: submissionId,
      event_id: eventIdStr,
      speaker_uid: identity.uid,
      speaker_name: data.speaker_name,
      speaker_email: identity.email.toLowerCase().trim(),
      speaker_phone: data.speaker_phone || null,
      speaker_job_title: data.speaker_job_title || null,
      speaker_company: data.speaker_company || null,
      speaker_bio: data.speaker_bio,
      speaker_avatar_url: data.speaker_avatar_url || null,
      speaker_linkedin_url: data.speaker_linkedin_url || null,
      speaker_twitter_url: data.speaker_twitter_url || null,
      speaker_github_url: data.speaker_github_url || null,
      speaker_portfolio_url: data.speaker_portfolio_url || null,
      speaker_google_ecosystem: data.speaker_google_ecosystem || null,
      speaker_google_ecosystem_details: data.speaker_google_ecosystem_details || null,
      co_speakers: coSpeakers,
      accessibility_status: data.accessibility_status,
      accessibility_needs: data.accessibility_needs,
      accessibility_notes: data.accessibility_notes,
      created_at: now,
      updated_at: now,
    };

    const commitRes = await batchCommitFirestoreWrites(
      [
        {
          type: "set",
          docPath: `cfp_submissions/${submissionId}`,
          data: submissionDoc as unknown as Record<string, unknown>,
        },
        {
          type: "set",
          docPath: `cfp_submission_identities/${submissionId}`,
          data: identityDoc as unknown as Record<string, unknown>,
        },
      ],
      serviceToken,
    );

    if (!commitRes.ok) {
      return { success: false, error: commitRes.error || "Failed to save proposal." };
    }

    // Auto-send submission receipt (best-effort; never blocks submission)
    let emailSent = false;
    try {
      const recipientEmail = identity.email.toLowerCase().trim();
      const templateHtml = event.email_templates?.cfp_received || getDefaultTemplateByKey("cfp_received");
      const baseData = getCleanDefaultTemplateDataForType("cfp_received", event);
      const renderedHtml = interpolateTemplateHtml(templateHtml, {
        ...baseData,
        attendee: { name: data.speaker_name, email: recipientEmail },
        talkTitle: data.title,
        cfpTrack: data.track,
        myProposalsUrl: "https://gdgjakarta.com/dashboard/member/my-events#proposals",
      });
      const { firstName, lastName } = splitFullName(data.speaker_name);
      const mailRes = await sendEmailDirectInternal({
        first_name: firstName,
        last_name: lastName,
        email: recipientEmail,
        subjectEmail: `Proposal Received: ${data.title} — ${event.title}`,
        bodyEmail: renderedHtml,
      });
      emailSent = mailRes.success;
    } catch (mailErr) {
      console.warn("[CFP] Auto-receipt email failed:", mailErr);
    }

    revalidatePath(`/events/${eventIdStr}/cfp`);
    revalidatePath(`/dashboard/events/${eventIdStr}`);
    revalidatePath("/dashboard/member/my-events");
    return { success: true, submissionId, emailSent };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to submit proposal.") };
  }
}

export async function updateOwnCfpProposalAction(
  submissionId: string,
  input: CfpSubmitInput,
): Promise<{ success: boolean; error?: string }> {
  const identity = await getVerifiedSessionIdentity();
  if (!identity?.email) {
    return { success: false, error: "Authentication required." };
  }
  if (!identity.emailVerified) {
    return { success: false, error: "Please verify your email address before editing your proposal." };
  }

  const cleanSubmissionId = submissionId.trim();
  if (!cleanSubmissionId || cleanSubmissionId.includes("/")) {
    return { success: false, error: "Invalid submission ID." };
  }

  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const existing = (await getFirestoreDoc(
      "cfp_submissions",
      cleanSubmissionId,
      serviceToken,
    )) as unknown as CfpSubmission | null;
    if (!existing) return { success: false, error: "Proposal not found." };
    if (existing.speaker_uid !== identity.uid) {
      return { success: false, error: "Unauthorized: You can only edit your own proposal." };
    }
    if (existing.status !== "submitted" && existing.status !== "under_review") {
      return { success: false, error: "This proposal can no longer be edited after a decision has been made." };
    }

    const event = await getFirestoreEventByIdServer(existing.event_id);
    const windowCheck = isCfpWindowOpen(event?.cfp_config, new Date(), Boolean(existing.late_invite_used));
    if (!windowCheck.open && !existing.late_invite_used) {
      return { success: false, error: "The CFP editing window has closed." };
    }

    const parsed = cfpSubmitSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues.map((i) => i.message).join(", ") };
    }

    const data = parsed.data;
    const maxCo = event?.cfp_config?.allow_co_speakers ? (event.cfp_config.max_co_speakers ?? 2) : 0;
    const coSpeakers = data.co_speakers.slice(0, maxCo);
    const now = new Date().toISOString();

    const [subRes, idRes] = await Promise.all([
      patchFirestoreDocDetailed(
        "cfp_submissions",
        cleanSubmissionId,
        {
          title: data.title,
          abstract: data.abstract,
          outline: data.outline || null,
          track: data.track,
          format: data.format,
          level: data.level,
          language: data.language,
          duration_minutes: data.duration_minutes,
          tags: data.tags,
          slides_url: data.slides_url || null,
          custom_answers: data.custom_answers,
          has_co_speakers: coSpeakers.length > 0,
          co_speakers_count: coSpeakers.length,
          updated_at: now,
        },
        true,
        serviceToken,
      ),
      patchFirestoreDocDetailed(
        "cfp_submission_identities",
        cleanSubmissionId,
        {
          speaker_name: data.speaker_name,
          speaker_email: identity.email.toLowerCase().trim(),
          speaker_phone: data.speaker_phone || null,
          speaker_job_title: data.speaker_job_title || null,
          speaker_company: data.speaker_company || null,
          speaker_bio: data.speaker_bio,
          speaker_avatar_url: data.speaker_avatar_url || null,
          speaker_linkedin_url: data.speaker_linkedin_url || null,
          speaker_twitter_url: data.speaker_twitter_url || null,
          speaker_github_url: data.speaker_github_url || null,
          speaker_portfolio_url: data.speaker_portfolio_url || null,
          speaker_google_ecosystem: data.speaker_google_ecosystem || null,
          speaker_google_ecosystem_details: data.speaker_google_ecosystem_details || null,
          co_speakers: coSpeakers,
          accessibility_status: data.accessibility_status,
          accessibility_needs: data.accessibility_needs,
          accessibility_notes: data.accessibility_notes,
          updated_at: now,
        },
        true,
        serviceToken,
      ),
    ]);

    if (!subRes.ok || !idRes.ok) {
      return { success: false, error: subRes.error || idRes.error || "Failed to update proposal." };
    }

    revalidatePath(`/events/${existing.event_id}/cfp`);
    revalidatePath(`/dashboard/events/${existing.event_id}`);
    revalidatePath("/dashboard/member/my-events");
    return { success: true };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to update proposal.") };
  }
}

export async function withdrawOwnCfpProposalAction(
  submissionId: string,
): Promise<{ success: boolean; error?: string }> {
  const identity = await getVerifiedSessionIdentity();
  if (!identity) {
    return { success: false, error: "Authentication required." };
  }
  if (!identity.emailVerified) {
    return { success: false, error: "Please verify your email address before withdrawing your proposal." };
  }

  const cleanSubmissionId = submissionId.trim();
  if (!cleanSubmissionId || cleanSubmissionId.includes("/")) {
    return { success: false, error: "Invalid submission ID." };
  }

  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const existing = (await getFirestoreDoc(
      "cfp_submissions",
      cleanSubmissionId,
      serviceToken,
    )) as unknown as CfpSubmission | null;
    if (!existing) return { success: false, error: "Proposal not found." };
    if (existing.speaker_uid !== identity.uid) {
      return { success: false, error: "Unauthorized: You can only withdraw your own proposal." };
    }
    if (existing.status !== "submitted" && existing.status !== "under_review") {
      return { success: false, error: "Only pending proposals can be withdrawn." };
    }

    const res = await patchFirestoreDocDetailed(
      "cfp_submissions",
      cleanSubmissionId,
      { status: "withdrawn", updated_at: new Date().toISOString() },
      true,
      serviceToken,
    );
    if (!res.ok) {
      return { success: false, error: res.error || "Failed to withdraw proposal." };
    }

    revalidatePath(`/events/${existing.event_id}/cfp`);
    revalidatePath(`/dashboard/events/${existing.event_id}`);
    revalidatePath("/dashboard/member/my-events");
    return { success: true };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to withdraw proposal.") };
  }
}

export async function listMyCfpSubmissionsAction(): Promise<{
  success: boolean;
  submissions?: CfpJoinedSubmission[];
  error?: string;
}> {
  const identity = await getVerifiedSessionIdentity();
  if (!identity?.uid) {
    return { success: false, error: "Authentication required." };
  }

  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const [subs, ids] = await Promise.all([
      queryFirestoreDocs<CfpSubmission>(
        "cfp_submissions",
        [{ fieldFilter: { field: { fieldPath: "speaker_uid" }, op: "EQUAL", value: { stringValue: identity.uid } } }],
        undefined,
        serviceToken,
      ),
      queryFirestoreDocs<CfpSubmissionIdentity>(
        "cfp_submission_identities",
        [{ fieldFilter: { field: { fieldPath: "speaker_uid" }, op: "EQUAL", value: { stringValue: identity.uid } } }],
        undefined,
        serviceToken,
      ),
    ]);

    const identityMap = new Map(ids.map((idDoc) => [idDoc.id, idDoc]));
    const uniqueEventIds = Array.from(new Set(subs.map((s) => s.event_id)));
    const events = await Promise.all(uniqueEventIds.map((id) => getFirestoreEventByIdServer(id)));
    const eventMap = new Map(events.filter(Boolean).map((ev) => [String(ev!.id), ev!]));

    const joined = subs
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .map((sub) => {
        const ev = eventMap.get(String(sub.event_id));
        return stripInternalCfpReviewFields(
          projectCfpSubmission(sub, identityMap.get(sub.id) ?? null, false, {
            event_title: ev?.title,
            event_start_date: ev?.start_date,
            canViewAccessibility: true,
          }),
        );
      });

    return { success: true, submissions: joined };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to load your proposals.") };
  }
}

// ---------------------------------------------------------------------------
// 4. Team Review & Blind-Mode Enforced Listing (`hasTeamAccess`)
// ---------------------------------------------------------------------------

export async function listEventCfpSubmissionsAction(
  eventId: string | number,
  opts?: { blindPreview?: boolean },
): Promise<{
  success: boolean;
  submissions?: CfpJoinedSubmission[];
  blindActive?: boolean;
  isExecutiveOrganizer?: boolean;
  error?: string;
}> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Team access required." };
  }

  try {
    const [event, isExecutive, authUser, verifiedIdentity] = await Promise.all([
      getFirestoreEventByIdServer(String(eventId)),
      isAuthorizedExecutiveOrganizerSession(),
      getAuthenticatedSessionUser(),
      getVerifiedSessionIdentity(),
    ]);
    if (!event) return { success: false, error: "Event not found." };
    if (!isExecutive && !verifiedIdentity) {
      return { success: false, error: "Authentication required." };
    }
    const callerUid = verifiedIdentity?.uid ?? authUser?.id;

    const eventBlindOn = event.cfp_config?.blind_mode === true;
    // Non-executive Core Team reviewers are strictly locked into Blind Mode when enabled
    const blindActive = eventBlindOn ? !isExecutive || opts?.blindPreview !== false : Boolean(opts?.blindPreview);

    const eventIdFilter = {
      fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: String(eventId) } },
    };

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;

    const [subs, reviews, identities] = await Promise.all([
      queryFirestoreDocs<CfpSubmission>("cfp_submissions", [eventIdFilter], undefined, serviceToken),
      queryFirestoreDocs<CfpReview>("cfp_reviews", [eventIdFilter], undefined, serviceToken),
      blindActive
        ? Promise.resolve([] as CfpSubmissionIdentity[])
        : queryFirestoreDocs<CfpSubmissionIdentity>(
            "cfp_submission_identities",
            [eventIdFilter],
            undefined,
            serviceToken,
          ),
    ]);

    let hasPublicStats = false;
    let voteCounts: Record<string, number> = {};
    const visibleCommentCounts = new Map<string, number>();

    if (isExecutive && serviceToken) {
      try {
        const [voteDocs, commentDocs] = await Promise.all([
          queryFirestoreDocsAsService("cfp_public_votes", [eventIdFilter], 5000, serviceToken),
          queryFirestoreDocsAsService("cfp_public_comments", [eventIdFilter], 2000, serviceToken),
        ]);
        voteCounts = aggregatePublicVotes(voteDocs as unknown as CfpPublicVote[]).counts;
        for (const comment of commentDocs as unknown as CfpPublicComment[]) {
          if (comment.status !== "visible") continue;
          visibleCommentCounts.set(comment.submission_id, (visibleCommentCounts.get(comment.submission_id) ?? 0) + 1);
        }
        hasPublicStats = true;
      } catch (statsErr) {
        console.warn("[CFP] Failed loading public vote/comment counts via service account:", statsErr);
      }
    }

    const identityMap = new Map(identities.map((idDoc) => [idDoc.id, idDoc]));
    const reviewsBySub = new Map<string, CfpReview[]>();
    for (const rev of reviews) {
      const list = reviewsBySub.get(rev.submission_id) ?? [];
      list.push(rev);
      reviewsBySub.set(rev.submission_id, list);
    }

    const joined = subs
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .map((sub) => {
        // Hide peer reviews and score aggregates on a Core Team speaker's own proposal (F-13).
        const isOwnProposalAsNonExec = !isExecutive && Boolean(callerUid && sub.speaker_uid === callerUid);
        const subReviews = isOwnProposalAsNonExec ? [] : (reviewsBySub.get(sub.id) ?? []);
        const myReview =
          !isOwnProposalAsNonExec && callerUid ? (subReviews.find((r) => r.reviewer_uid === callerUid) ?? null) : null;
        const projectedSub = isOwnProposalAsNonExec ? { ...sub, avg_score: 0, review_count: 0 } : sub;
        const projected = projectCfpSubmission(projectedSub, identityMap.get(sub.id) ?? null, blindActive, {
          reviews: subReviews,
          my_review: myReview,
          event_title: event.title,
          event_start_date: event.start_date,
          canViewAccessibility: isExecutive,
        });
        if (!hasPublicStats) return projected;
        return {
          ...projected,
          public_vote_count: Object.hasOwn(voteCounts, sub.id) ? voteCounts[sub.id] : 0,
          public_comment_count: visibleCommentCounts.get(sub.id) ?? 0,
        };
      });

    return {
      success: true,
      submissions: joined,
      blindActive,
      isExecutiveOrganizer: isExecutive,
    };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to load CFP submissions.") };
  }
}

export async function upsertCfpReviewAction(
  submissionId: string,
  input: { score: number; comment?: string | null },
): Promise<{ success: boolean; avg_score?: number; review_count?: number; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Team access required to review proposals." };
  }

  const [identity, authUser] = await Promise.all([getVerifiedSessionIdentity(), getAuthenticatedSessionUser()]);
  if (!identity) {
    return { success: false, error: "Authentication required." };
  }
  if (!identity.emailVerified) {
    return { success: false, error: "Please verify your email address before submitting a review." };
  }

  const cleanSubmissionId = submissionId.trim();
  if (!cleanSubmissionId || cleanSubmissionId.includes("/")) {
    return { success: false, error: "Invalid submission ID." };
  }

  const parsed = cfpReviewSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues.map((i) => i.message).join(", ") };
  }

  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const submission = (await getFirestoreDoc(
      "cfp_submissions",
      cleanSubmissionId,
      serviceToken,
    )) as unknown as CfpSubmission | null;
    if (!submission) return { success: false, error: "Proposal not found." };
    if (submission.speaker_uid === identity.uid) {
      return { success: false, error: "You cannot review your own proposal." };
    }

    const reviewId = `${cleanSubmissionId}_${identity.uid}`;
    const existingReview = (await getFirestoreDoc(
      "cfp_reviews",
      reviewId,
      serviceToken,
    )) as unknown as CfpReview | null;
    const now = new Date().toISOString();

    const reviewDoc: CfpReview = {
      id: reviewId,
      event_id: submission.event_id,
      submission_id: cleanSubmissionId,
      reviewer_uid: identity.uid,
      reviewer_name: authUser?.name || "Reviewer",
      reviewer_email: identity.email || null,
      score: parsed.data.score,
      comment: parsed.data.comment || null,
      created_at: existingReview?.created_at ?? now,
      updated_at: now,
    };

    const writeRes = await patchFirestoreDocDetailed(
      "cfp_reviews",
      reviewId,
      reviewDoc as unknown as Record<string, unknown>,
      false,
      serviceToken,
    );
    if (!writeRes.ok) {
      return { success: false, error: writeRes.error || "Failed to save review." };
    }

    // Recompute aggregate score cache on submission via service token
    const allReviews = await queryFirestoreDocs<CfpReview>(
      "cfp_reviews",
      [
        {
          fieldFilter: {
            field: { fieldPath: "submission_id" },
            op: "EQUAL",
            value: { stringValue: cleanSubmissionId },
          },
        },
      ],
      undefined,
      serviceToken,
    );
    const stats = computeReviewStats(allReviews);
    const cachePatched = await patchFirestoreDoc(
      "cfp_submissions",
      cleanSubmissionId,
      { avg_score: stats.avg_score, review_count: stats.review_count, updated_at: now },
      true,
      serviceToken,
    );
    if (!cachePatched) {
      console.warn(`[CFP] Failed updating review score cache on cfp_submissions/${cleanSubmissionId}.`);
    }

    revalidatePath(`/dashboard/events/${submission.event_id}`);
    return { success: true, ...stats };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to submit review.") };
  }
}

// ---------------------------------------------------------------------------
// 5. Organizer Decisions, 1-Click Promotion, Slot Assignment & Bulk Emails
// ---------------------------------------------------------------------------

export async function updateCfpDecisionAction(
  submissionId: string,
  input: { status: Exclude<CfpSubmissionStatus, "withdrawn">; decision_notes?: string | null },
): Promise<{ success: boolean; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer privileges required." };
  }

  const parsed = cfpDecisionSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues.map((i) => i.message).join(", ") };
  }

  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const [existing, authUser] = await Promise.all([
      getFirestoreDoc("cfp_submissions", submissionId, serviceToken) as Promise<CfpSubmission | null>,
      getAuthenticatedSessionUser(),
    ]);
    if (!existing) return { success: false, error: "Proposal not found." };

    const now = new Date().toISOString();
    const statusChanged = existing.status !== parsed.data.status;

    const res = await patchFirestoreDocDetailed(
      "cfp_submissions",
      submissionId,
      {
        status: parsed.data.status,
        ...(statusChanged ? { notification_status: "pending" } : {}),
        decision_at: now,
        decision_by_id: authUser?.id || null,
        decision_by_name: authUser?.name || null,
        ...(parsed.data.decision_notes !== undefined ? { decision_notes: parsed.data.decision_notes } : {}),
        updated_at: now,
      },
      true,
      serviceToken,
    );

    if (!res.ok) {
      return { success: false, error: res.error || "Failed to update proposal decision." };
    }

    revalidatePath(`/dashboard/events/${existing.event_id}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to update proposal status.") };
  }
}

export async function promoteCfpToSpeakerAction(
  submissionId: string,
): Promise<{ success: boolean; confirmationId?: string; confirmationUrl?: string; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer privileges required." };
  }

  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const [submission, identity] = await Promise.all([
      getFirestoreDoc("cfp_submissions", submissionId, serviceToken) as Promise<CfpSubmission | null>,
      getFirestoreDoc("cfp_submission_identities", submissionId, serviceToken) as Promise<CfpSubmissionIdentity | null>,
    ]);
    if (!submission || !identity) {
      return { success: false, error: "Proposal or speaker identity not found." };
    }
    if (submission.status !== "accepted") {
      return { success: false, error: "Only accepted proposals can be promoted to confirmed speakers." };
    }

    const event = await getFirestoreEventByIdServer(submission.event_id);
    if (!event) return { success: false, error: "Event not found." };

    // Ensure event.speaker_config.share_token exists so the confirmation URL works immediately
    let shareToken = event.speaker_config?.share_token;
    if (!shareToken) {
      shareToken = generateCfpId("spk", 12);
      await patchFirestoreDoc(
        "events",
        submission.event_id,
        {
          speaker_config: {
            ...(event.speaker_config ?? {}),
            enabled: true,
            share_token: shareToken,
            updated_at: new Date().toISOString(),
          },
        },
        true,
        serviceToken,
      );
    }

    const now = new Date().toISOString();
    const primaryConfirmation = buildSpeakerConfirmationFromCfp({
      eventId: submission.event_id,
      eventTitle: event.title,
      submission,
      identity,
      shareToken,
      nowIso: now,
    });

    const writes: Array<{ type: "set"; docPath: string; data: Record<string, unknown> }> = [
      {
        type: "set",
        docPath: `event_speaker_confirmations/${primaryConfirmation.id}`,
        data: primaryConfirmation as unknown as Record<string, unknown>,
      },
    ];

    // Also prefill speaker confirmation records for co-speakers if present
    if (identity.co_speakers?.length) {
      for (const co of identity.co_speakers) {
        const coConfirmation = buildSpeakerConfirmationFromCfp({
          eventId: submission.event_id,
          eventTitle: event.title,
          submission,
          identity: {
            ...identity,
            speaker_name: co.name,
            speaker_email: co.email,
            speaker_job_title: co.job_title || "Co-Speaker",
            speaker_company: co.company || "Independent",
            speaker_bio: co.bio || "",
            speaker_avatar_url: co.avatar_url || null,
          },
          shareToken,
          nowIso: now,
        });
        writes.push({
          type: "set",
          docPath: `event_speaker_confirmations/${coConfirmation.id}`,
          data: coConfirmation as unknown as Record<string, unknown>,
        });
      }
    }

    const batchRes = await batchCommitFirestoreWrites(writes, serviceToken);
    if (!batchRes.ok) {
      return { success: false, error: batchRes.error || "Failed to create speaker confirmation record." };
    }

    await patchFirestoreDoc(
      "cfp_submissions",
      submissionId,
      { promoted_confirmation_id: primaryConfirmation.id, updated_at: now },
      true,
      serviceToken,
    );

    const confirmationUrl = `https://gdgjakarta.com/events/${submission.event_id}/speaker-confirmation?token=${encodeURIComponent(shareToken)}`;
    revalidatePath(`/dashboard/events/${submission.event_id}`);
    return { success: true, confirmationId: primaryConfirmation.id, confirmationUrl };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to promote proposal to speaker.") };
  }
}

export async function assignCfpScheduleSlotAction(
  submissionId: string,
  input: CfpSlotAssignInput,
): Promise<{
  success: boolean;
  conflicts?: Array<{ activity: string; time: string }>;
  error?: string;
}> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer privileges required." };
  }

  const parsed = cfpSlotAssignSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues.map((i) => i.message).join(", ") };
  }

  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const [submission, identity] = await Promise.all([
      getFirestoreDoc("cfp_submissions", submissionId, serviceToken) as Promise<CfpSubmission | null>,
      getFirestoreDoc("cfp_submission_identities", submissionId, serviceToken) as Promise<CfpSubmissionIdentity | null>,
    ]);
    if (!submission || !identity) {
      return { success: false, error: "Proposal not found." };
    }
    if (submission.status !== "accepted") {
      return { success: false, error: "Only accepted proposals can be assigned to the schedule." };
    }

    const event = await getFirestoreEventByIdServer(submission.event_id);
    if (!event) return { success: false, error: "Event not found." };

    const { day_index, track_name, time_range, room, create_breakout_session, capacity } = parsed.data;
    const rawAgenda = event.agenda as BevyAgenda | undefined;
    const days: BevyAgendaDay[] = Array.isArray(rawAgenda?.days)
      ? rawAgenda.days.map((d) => ({ ...d, items: [...(d.items ?? d.agenda ?? [])] }))
      : [];

    while (days.length <= day_index) {
      days.push({ title: days.length === day_index ? track_name : `Track ${days.length + 1}`, items: [] });
    }
    const targetDay = days[day_index];
    if (!targetDay.title?.trim()) {
      targetDay.title = track_name;
    }
    const existingItems = targetDay.items ?? [];
    const conflicts = findAgendaSlotConflicts(existingItems, time_range, submission.title);

    const speakerNames = [identity.speaker_name, ...(identity.co_speakers?.map((c) => c.name) ?? [])].filter(Boolean);
    const activityDesc = `${submission.abstract.slice(0, 350)}${speakerNames.length ? ` — ${speakerNames.join(", ")}` : ""}`;

    // Replace existing agenda item with same title or append
    const existingIdx = existingItems.findIndex(
      (it) => it.activity?.trim().toLowerCase() === submission.title.trim().toLowerCase(),
    );
    const newItem = {
      time: time_range,
      activity: submission.title,
      description: activityDesc,
    };
    if (existingIdx >= 0) {
      existingItems[existingIdx] = newItem;
    } else {
      existingItems.push(newItem);
    }
    targetDay.items = existingItems;

    // Sync presentation_slides entry so buildUnifiedAgenda binds speakers + co-speakers cleanly
    const existingSlides: EventPresentationSlide[] = Array.isArray(event.presentation_slides)
      ? [...event.presentation_slides]
      : [];
    const slideId = `cfp_slide_${submissionId}`;
    const slideEntry: EventPresentationSlide = {
      id: slideId,
      title: submission.title,
      speaker_name: speakerNames.join(", "),
      speakers: [
        {
          name: identity.speaker_name,
          role: [identity.speaker_job_title, identity.speaker_company].filter(Boolean).join(" @ ") || undefined,
          avatar_url: identity.speaker_avatar_url || undefined,
          type: "Speaker",
        },
        ...(identity.co_speakers ?? []).map((co) => ({
          name: co.name,
          role: [co.job_title, co.company].filter(Boolean).join(" @ ") || undefined,
          avatar_url: co.avatar_url || undefined,
          type: "Co-Speaker",
        })),
      ],
      time_slot: time_range,
      slides_url: submission.slides_url || "",
      agenda_activity_id: submission.title,
    };
    const slideIdx = existingSlides.findIndex((s) => s.id === slideId);
    if (slideIdx >= 0) {
      existingSlides[slideIdx] = slideEntry;
    } else {
      existingSlides.push(slideEntry);
    }

    const eventPatch: Record<string, unknown> = {
      agenda: { ...(rawAgenda ?? {}), empty: false, days },
      presentation_slides: existingSlides,
      updated_at: new Date().toISOString(),
    };

    let assignedSessionId = submission.assigned_session_id ?? `day-${day_index}:${time_range}`;
    if (create_breakout_session) {
      const existingSessions: EventSession[] = Array.isArray(event.sessions) ? [...event.sessions] : [];
      const sessId = `cfp_sess_${submissionId}`;
      const newSession: EventSession = {
        id: sessId,
        title: submission.title,
        speaker_name: speakerNames.join(", "),
        description: submission.abstract.slice(0, 500),
        time_slot: time_range,
        location: room || track_name,
        capacity: capacity ?? 100,
        slides_url: submission.slides_url || undefined,
        agenda_activity_id: submission.title,
      };
      const sessIdx = existingSessions.findIndex((s) => s.id === sessId);
      if (sessIdx >= 0) {
        existingSessions[sessIdx] = newSession;
      } else {
        existingSessions.push(newSession);
      }
      eventPatch.sessions = existingSessions;
      assignedSessionId = sessId;
    }

    const eventRes = await patchFirestoreDocDetailed("events", submission.event_id, eventPatch, true, serviceToken);
    if (!eventRes.ok) {
      return { success: false, error: eventRes.error || "Failed to update event agenda." };
    }

    await patchFirestoreDoc(
      "cfp_submissions",
      submissionId,
      { assigned_session_id: assignedSessionId, updated_at: new Date().toISOString() },
      true,
      serviceToken,
    );

    revalidatePath(`/dashboard/events/${submission.event_id}`);
    revalidatePath(`/events/${submission.event_id}`);
    revalidatePath(`/events/${submission.event_id}/live-agenda`);
    return { success: true, conflicts };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to assign schedule slot.") };
  }
}

export async function dispatchCfpBulkEmailsAction(
  eventId: string | number,
  input: {
    submissionIds: string[];
    templateKey: Extract<EmailTemplateKey, "cfp_accepted" | "cfp_rejected" | "cfp_waitlisted">;
    subject: string;
    bodyHtml?: string;
  },
): Promise<{ success: boolean; sentCount?: number; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer privileges required." };
  }
  if (!input.submissionIds.length) {
    return { success: false, error: "Select at least one proposal to notify." };
  }

  try {
    const event = await getFirestoreEventByIdServer(String(eventId));
    if (!event) return { success: false, error: "Event not found." };

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const [subs, ids] = await Promise.all([
      queryFirestoreDocs<CfpSubmission>(
        "cfp_submissions",
        [{ fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: String(eventId) } } }],
        undefined,
        serviceToken,
      ),
      queryFirestoreDocs<CfpSubmissionIdentity>(
        "cfp_submission_identities",
        [{ fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: String(eventId) } } }],
        undefined,
        serviceToken,
      ),
    ]);

    const selectedSet = new Set(input.submissionIds);
    const idMap = new Map(ids.map((i) => [i.id, i]));
    const targets = subs.filter((s) => selectedSet.has(s.id) && idMap.has(s.id));
    if (!targets.length) {
      return { success: false, error: "No matching proposals with speaker identities found." };
    }

    const shareToken = event.speaker_config?.share_token || "";
    const speakerConfirmationUrl = shareToken
      ? `https://gdgjakarta.com/events/${eventId}/speaker-confirmation?token=${encodeURIComponent(shareToken)}`
      : `https://gdgjakarta.com/events/${eventId}/speaker-confirmation`;
    const myProposalsUrl = "https://gdgjakarta.com/dashboard/member/my-events#proposals";

    const rawTemplate =
      input.bodyHtml?.trim() ||
      event.email_templates?.[input.templateKey] ||
      getDefaultTemplateByKey(input.templateKey);
    const baseData = getCleanDefaultTemplateDataForType(input.templateKey, event);

    // Pre-interpolate event-wide fields, leaving per-recipient [[tokens]] for n8n bulk worker
    const bulkBody = interpolateTemplateHtml(rawTemplate, {
      ...baseData,
      attendee: { name: "[[Name]]", email: "[[Email]]" },
      talkTitle: "[[TalkTitle]]",
      cfpTrack: "[[CfpTrack]]",
      speakerConfirmationUrl: "[[SpeakerConfirmationUrl]]",
      myProposalsUrl: "[[MyProposalsUrl]]",
    });

    const recipients = targets.map((sub) => {
      const idDoc = idMap.get(sub.id)!;
      const { firstName, lastName } = splitFullName(idDoc.speaker_name);
      return {
        name: idDoc.speaker_name,
        email: idDoc.speaker_email,
        firstName,
        lastName,
        status: sub.status,
        Name: idDoc.speaker_name,
        Email: idDoc.speaker_email,
        TalkTitle: sub.title,
        CfpTrack: sub.track || "General",
        SpeakerConfirmationUrl: speakerConfirmationUrl,
        MyProposalsUrl: myProposalsUrl,
      };
    });

    const blastRes = await sendEmailBlast({
      eventId: String(eventId),
      eventTitle: event.title,
      recipientSource: "audience",
      audienceType: input.templateKey,
      audienceLabel: `CFP ${input.templateKey.replace("cfp_", "").toUpperCase()} Speakers`,
      subject: input.subject.trim(),
      headerUrl: event.banner_url || event.picture_url || undefined,
      body: bulkBody,
      recipients,
    });

    const now = new Date().toISOString();
    await Promise.all(
      targets.map((sub) =>
        patchFirestoreDoc(
          "cfp_submissions",
          sub.id,
          {
            notification_status: blastRes.success ? "sent" : "failed",
            notification_sent_at: blastRes.success ? now : null,
            notification_error: blastRes.success ? null : (blastRes.error ?? "Bulk dispatch failed").slice(0, 500),
            updated_at: now,
          },
          true,
          serviceToken,
        ),
      ),
    );

    revalidatePath(`/dashboard/events/${eventId}`);
    if (!blastRes.success) {
      return { success: false, error: blastRes.error || "Failed to dispatch CFP bulk emails." };
    }
    return { success: true, sentCount: targets.length };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to dispatch CFP bulk emails.") };
  }
}

export async function deleteCfpSubmissionAction(submissionId: string): Promise<{ success: boolean; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer privileges required." };
  }

  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const existing = (await getFirestoreDoc(
      "cfp_submissions",
      submissionId,
      serviceToken,
    )) as unknown as CfpSubmission | null;
    if (!existing) return { success: true };

    const eventIdFilter = {
      fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: existing.event_id } },
    };

    const reviews = await queryFirestoreDocs<CfpReview>(
      "cfp_reviews",
      [{ fieldFilter: { field: { fieldPath: "submission_id" }, op: "EQUAL", value: { stringValue: submissionId } } }],
      undefined,
      serviceToken,
    );

    await Promise.all([
      deleteFirestoreDoc("cfp_submissions", submissionId, serviceToken),
      deleteFirestoreDoc("cfp_submission_identities", submissionId, serviceToken),
      deleteFirestoreDoc("cfp_public_showcase", submissionId, serviceToken),
      ...reviews.map((r) => deleteFirestoreDoc("cfp_reviews", r.id, serviceToken)),
    ]);

    if (serviceToken) {
      try {
        const [voteDocs, commentDocs] = await Promise.all([
          queryFirestoreDocsAsService("cfp_public_votes", [eventIdFilter], 5000, serviceToken),
          queryFirestoreDocsAsService("cfp_public_comments", [eventIdFilter], 2000, serviceToken),
        ]);
        const matchingVotes = (voteDocs as unknown as CfpPublicVote[]).filter((v) => v.submission_id === submissionId);
        const matchingComments = (commentDocs as unknown as CfpPublicComment[]).filter(
          (c) => c.submission_id === submissionId,
        );
        await Promise.all([
          ...matchingVotes.map((v) => deleteFirestoreDocAsService("cfp_public_votes", v.id, serviceToken)),
          ...matchingComments.map((c) => deleteFirestoreDocAsService("cfp_public_comments", c.id, serviceToken)),
        ]);
      } catch (cleanupErr) {
        console.warn(`[CFP] Failed cleaning up public votes/comments for ${submissionId}:`, cleanupErr);
      }
    } else {
      console.warn(
        `[CFP] FIREBASE_SERVICE_ACCOUNT_JSON not configured; skipped cleanup of public votes/comments for ${submissionId}.`,
      );
    }

    revalidatePath(`/dashboard/events/${existing.event_id}`);
    revalidatePath(`/events/${existing.event_id}/cfp/vote`);
    return { success: true };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to delete proposal.") };
  }
}

// ---------------------------------------------------------------------------
// 6. AI Review Summarization & AI Curation Recommendations (Gemini, Zero PII)
// ---------------------------------------------------------------------------

async function callGeminiCfpJson(
  prompt: string,
): Promise<{ success: boolean; data?: Record<string, unknown>; error?: string }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      success: false,
      error: "GEMINI_API_KEY is not configured on the server. Add it to enable AI CFP insights.",
    };
  }

  try {
    const gemini = await generateGeminiContent(apiKey, {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.25,
      },
    });

    if (!gemini.ok) {
      return { success: false, error: gemini.error };
    }

    const parsed = JSON.parse(gemini.text) as Record<string, unknown>;
    return { success: true, data: parsed };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to generate AI response.") };
  }
}

/**
 * Summarizes committee reviews & talk quality for a single CFP proposal.
 * Strictly blind-mode safe: never sends speaker PII or reviewer emails to Gemini.
 */
export async function summarizeCfpProposalReviewsAction(
  submissionId: string,
): Promise<{ success: boolean; summary?: CfpAiReviewSummary; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Team access required." };
  }

  try {
    const [isExecutive, verifiedIdentity, serviceToken] = await Promise.all([
      isAuthorizedExecutiveOrganizerSession(),
      getVerifiedSessionIdentity(),
      isServiceAccountConfigured() ? getFirestoreServiceToken() : Promise.resolve(undefined),
    ]);
    if (!isExecutive && !verifiedIdentity) {
      return { success: false, error: "Authentication required." };
    }

    const [submission, reviews] = await Promise.all([
      getFirestoreDoc("cfp_submissions", submissionId, serviceToken) as Promise<CfpSubmission | null>,
      queryFirestoreDocs<CfpReview>(
        "cfp_reviews",
        [{ fieldFilter: { field: { fieldPath: "submission_id" }, op: "EQUAL", value: { stringValue: submissionId } } }],
        undefined,
        serviceToken,
      ),
    ]);

    if (!submission) {
      return { success: false, error: "Proposal not found." };
    }
    if (!isExecutive && verifiedIdentity && submission.speaker_uid === verifiedIdentity.uid) {
      return { success: false, error: "You cannot view review summaries for your own proposal." };
    }

    const stats = computeReviewStats(reviews);
    const anonymizedReviews = reviews.length
      ? reviews
          .map(
            (r, idx) =>
              `- Reviewer ${idx + 1}: ${r.score}/5${r.comment?.trim() ? ` — "${r.comment.trim().slice(0, 500)}"` : " (no comment)"}`,
          )
          .join("\n")
      : "No committee reviews submitted yet. Evaluate based on the talk proposal alone.";

    const prompt = [
      "You are a technical program committee chair for GDG Jakarta (Google Developer Group Jakarta).",
      "Summarize the talk proposal and anonymized committee reviews below objectively.",
      "Rules:",
      "- Ground your summary strictly in the proposal and reviews below. Do not invent facts.",
      "- Never include personal names or emails.",
      "- Return ONLY valid JSON matching this exact schema:",
      JSON.stringify({
        consensus: "strong_accept | lean_accept | split | lean_reject | strong_reject",
        summary: "2-3 sentence synthesis of the talk quality and committee sentiment.",
        strengths: ["Up to 3 concise strengths"],
        concerns: ["Up to 3 concise concerns or gaps"],
        suggested_decision: "accepted | waitlisted | rejected",
        rationale: "1 sentence explaining the suggested decision.",
      }),
      "",
      "--- PROPOSAL (ANONYMIZED) ---",
      `Pseudonym: ${deriveCfpPseudonym(submission.id)}`,
      `Title: ${submission.title}`,
      `Track: ${submission.track || "General"} | Format: ${submission.format || "Session"} | Level: ${submission.level || "All Levels"}`,
      `Abstract: ${submission.abstract.slice(0, 2000)}`,
      submission.outline ? `Outline: ${submission.outline.slice(0, 1500)}` : "",
      "",
      `--- COMMITTEE REVIEWS (${stats.review_count} total, avg ${stats.avg_score}/5) ---`,
      anonymizedReviews,
    ]
      .filter(Boolean)
      .join("\n");

    const aiRes = await callGeminiCfpJson(prompt);
    if (!aiRes.success || !aiRes.data) {
      return { success: false, error: aiRes.error || "Failed to summarize reviews." };
    }

    const summary = sanitizeCfpAiReviewSummary(aiRes.data, {
      submissionId,
      avgScore: stats.avg_score,
      reviewCount: stats.review_count,
    });

    return { success: true, summary };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to summarize CFP reviews.") };
  }
}

/**
 * Generates event-wide lineup curation recommendations for Executive Organizers.
 * Balances committee scores, track diversity, audience levels, and duplicate topic detection.
 * Strictly blind-mode safe: never sends speaker PII to Gemini.
 */
export async function generateCfpCurationRecommendationsAction(
  eventId: string | number,
  opts?: { targetSlots?: number },
): Promise<{ success: boolean; curation?: CfpAiCurationResult; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer privileges required." };
  }

  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const [event, subs, reviews] = await Promise.all([
      getFirestoreEventByIdServer(String(eventId)),
      queryFirestoreDocs<CfpSubmission>(
        "cfp_submissions",
        [{ fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: String(eventId) } } }],
        undefined,
        serviceToken,
      ),
      queryFirestoreDocs<CfpReview>(
        "cfp_reviews",
        [{ fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: String(eventId) } } }],
        undefined,
        serviceToken,
      ),
    ]);

    if (!event) return { success: false, error: "Event not found." };

    const activeSubs = subs.filter((s) => s.status !== "withdrawn");
    if (activeSubs.length === 0) {
      return { success: false, error: "No active proposals available to curate." };
    }

    const targetSlots = Math.max(1, Math.min(activeSubs.length, opts?.targetSlots ?? Math.min(8, activeSubs.length)));
    const reviewsBySub = new Map<string, CfpReview[]>();
    for (const r of reviews) {
      const list = reviewsBySub.get(r.submission_id) ?? [];
      list.push(r);
      reviewsBySub.set(r.submission_id, list);
    }

    // Cap at top 60 proposals by score/recency to stay comfortably inside prompt budget
    const sorted = [...activeSubs]
      .sort((a, b) => (b.avg_score ?? 0) - (a.avg_score ?? 0) || Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, 60);

    const catalogLines = sorted.map((s) => {
      const subRevs = reviewsBySub.get(s.id) ?? [];
      const comments = subRevs
        .map((r) => r.comment?.trim())
        .filter(Boolean)
        .slice(0, 2)
        .map((c) => `"${c!.slice(0, 140)}"`)
        .join("; ");
      return [
        `ID: ${s.id} | CurrentStatus: ${s.status} | Track: ${s.track || "General"} | Format: ${s.format || "Session"} | Level: ${s.level || "All"}`,
        `Score: ${(s.avg_score ?? 0).toFixed(2)}/5 (${s.review_count ?? 0} reviews) | Title: ${s.title}`,
        `Abstract: ${s.abstract.slice(0, 280).replace(/\s+/g, " ")}`,
        comments ? `Notes: ${comments}` : "",
      ]
        .filter(Boolean)
        .join(" | ");
    });

    const prompt = [
      `You are the Lead Program Chair curating the speaker lineup for "${event.title}" by GDG Jakarta (Google Developer Group Jakarta).`,
      `Target number of ACCEPTED sessions: approximately ${targetSlots} out of ${sorted.length} active proposals.`,
      "Curation Goals:",
      "- Prioritize higher committee scores and strong technical depth.",
      "- Ensure balanced track coverage and audience levels (avoid accepting near-duplicate topics).",
      "- Recommend strong runner-ups as 'waitlisted' and weaker/duplicate fits as 'rejected'.",
      "- Include a recommendation for EVERY proposal ID listed below using the exact submission_id.",
      "- Return ONLY valid JSON matching this exact schema:",
      JSON.stringify({
        executive_summary: "2-3 sentence overview of the proposal pool quality and recommended lineup.",
        track_balance_notes: ["Up to 4 notes on track balance, duplicate topics, or coverage gaps"],
        recommendations: [
          {
            submission_id: "exact ID from the list",
            recommended_status: "accepted | waitlisted | rejected",
            confidence: "high | medium | low",
            reason: "1 concise sentence explaining why",
          },
        ],
      }),
      "",
      "--- ANONYMIZED PROPOSAL POOL ---",
      ...catalogLines,
    ].join("\n");

    const aiRes = await callGeminiCfpJson(prompt);
    if (!aiRes.success || !aiRes.data) {
      return { success: false, error: aiRes.error || "Failed to generate curation recommendations." };
    }

    const curation = sanitizeCfpAiCurationResult(aiRes.data, {
      eventId: String(eventId),
      validSubmissionIds: new Set(sorted.map((s) => s.id)),
    });

    return { success: true, curation };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to generate AI curation recommendations.") };
  }
}

// ---------------------------------------------------------------------------
// 7. Speaker-Facing CFP AI Helpers (Authenticated Member, Open Window)
// ---------------------------------------------------------------------------

async function verifyCfpAiAccess(
  eventId: string | number,
  inviteToken?: string | null,
): Promise<{ ok: true; event: FirestoreEvent } | { ok: false; error: string }> {
  const identity = await getVerifiedSessionIdentity();
  if (!identity?.email) {
    return { ok: false, error: "Please sign in with Google to use AI generation." };
  }
  if (!identity.emailVerified) {
    return { ok: false, error: "Please verify your email address before using AI generation." };
  }

  const eventIdStr = String(eventId).trim();
  if (!eventIdStr || eventIdStr.includes("/")) {
    return { ok: false, error: "Invalid event ID." };
  }

  const event = await getFirestoreEventByIdServer(eventIdStr);
  if (!event?.cfp_config) {
    return { ok: false, error: "Call for Speakers is not configured for this event." };
  }

  const isRestrictedEvent =
    String(event.status ?? "").toLowerCase() === "draft" ||
    event.is_hidden === true ||
    (event as { hidden?: boolean }).hidden === true ||
    event.is_test === true;
  const hasValidLateInvite = verifyInviteTokenHash(eventIdStr, inviteToken, event.cfp_config.late_invite_token_hash);
  const isExecOrganizer = await isAuthorizedExecutiveOrganizerSession();

  if (isRestrictedEvent && !hasValidLateInvite && !isExecOrganizer) {
    return { ok: false, error: "Event not found." };
  }

  const windowCheck = isCfpWindowOpen(event.cfp_config, new Date(), hasValidLateInvite);
  if (!windowCheck.open && !isExecOrganizer) {
    return { ok: false, error: "Call for Speakers is currently closed for this event." };
  }

  return { ok: true, event };
}

export async function generateCfpTalkWithAiAction(params: {
  eventId: string | number;
  inviteToken?: string | null;
  targetField: "both" | "title" | "abstract";
  topicPrompt?: string;
  currentTitle?: string;
  currentAbstract?: string;
  track?: string;
  format?: string;
  durationMinutes?: number;
  level?: string;
  language?: string;
  speakerName?: string;
  speakerJobTitle?: string;
  speakerCompany?: string;
  speakerBio?: string;
}): Promise<GenerateCfpTalkCoreResult> {
  try {
    const access = await verifyCfpAiAccess(params.eventId, params.inviteToken);
    if (!access.ok) {
      return { success: false, error: access.error };
    }

    return await generateCfpTalkCore({
      eventTitle: access.event.title,
      targetField: params.targetField,
      topicPrompt: params.topicPrompt,
      currentTitle: params.currentTitle,
      currentAbstract: params.currentAbstract,
      track: params.track,
      format: params.format,
      durationMinutes: params.durationMinutes,
      level: params.level,
      language: params.language,
      speakerName: params.speakerName,
      speakerJobTitle: params.speakerJobTitle,
      speakerCompany: params.speakerCompany,
      speakerBio: params.speakerBio,
    });
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to generate CFP talk details with AI.") };
  }
}

export async function generateCfpSpeakerBioWithAiAction(params: {
  eventId: string | number;
  inviteToken?: string | null;
  fullName: string;
  websiteUrl?: string;
  linkedinUrl?: string;
  jobTitle?: string;
  company?: string;
  googleEcosystem?: string;
  githubUrl?: string;
  twitterUrl?: string;
  currentBio?: string;
}): Promise<GenerateSpeakerBioCoreResult> {
  try {
    const access = await verifyCfpAiAccess(params.eventId, params.inviteToken);
    if (!access.ok) {
      return { success: false, error: access.error };
    }

    return await generateSpeakerBioCore({
      eventTitle: access.event.title,
      fullName: params.fullName,
      websiteUrl: params.websiteUrl,
      linkedinUrl: params.linkedinUrl,
      jobTitle: params.jobTitle,
      company: params.company,
      googleEcosystem: params.googleEcosystem,
      githubUrl: params.githubUrl,
      twitterUrl: params.twitterUrl,
      currentBio: params.currentBio,
      maxLength: 1800,
    });
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to generate speaker bio with AI.") };
  }
}
