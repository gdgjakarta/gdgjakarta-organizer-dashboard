"use server";

import { revalidatePath } from "next/cache";

import { validateAccessibilityInput, validateFeedbackAccessibilityInput } from "@/lib/accessibility/schema";
import {
  evaluateFeedbackClaimTransition,
  type FeedbackClaimPassSummary,
  generateFeedbackClaimCode,
  parseFeedbackClaimCode,
} from "@/lib/events/feedback-claims";
import {
  buildFeedbackAiPrompt,
  computeFeedbackMetrics,
  type FeedbackComputedMetrics,
} from "@/lib/events/feedback-metrics";
import {
  buildDefaultEventFeedbackConfig,
  computeScheduledFeedbackEmailAt,
  type RawFeedbackSubmissionInput,
  sanitizeFeedbackSubmissionPayload,
} from "@/lib/events/feedback-templates";
import type {
  EventFeedbackAudienceConfig,
  EventFeedbackConfig,
  FeedbackAiInsights,
  FeedbackAudience,
  FeedbackClaimPass,
  FeedbackResponse,
  FirestoreEvent,
  FirestoreRegistration,
} from "@/lib/firestore/types";
import { isServiceAccountConfigured } from "@/lib/google-service-account";
import { getAuthenticatedSessionEmail, isAuthorizedOrganizerSession } from "@/server/auth-guard";
import {
  dispatchFeedbackEmailsForConfig,
  ensureEventFeedbackConfig,
  tryCreateFeedbackShortLink,
} from "@/server/feedback-service";
import {
  getFirestoreDoc,
  getFirestoreServiceToken,
  patchFirestoreDocDetailed,
  queryFirestoreDocs,
} from "@/server/firestore-admin";
import { generateGeminiContent } from "@/server/gemini";

export async function ensureEventFeedbackConfigAction(
  eventId: string,
): Promise<{ success: boolean; config?: EventFeedbackConfig; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }
  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const config = await ensureEventFeedbackConfig(eventId, undefined, serviceToken);
    return { success: true, config };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to initialize feedback config" };
  }
}

export async function generateFeedbackShortLinkAction(
  eventId: string,
  audience: FeedbackAudience,
): Promise<{ success: boolean; short_url?: string; short_path?: string; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }
  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const config = await ensureEventFeedbackConfig(eventId, undefined, serviceToken);
    const eventLabel = config.event_title?.trim() || `Event ${eventId}`;
    const created = await tryCreateFeedbackShortLink(eventId, eventLabel, audience);
    if (!created) {
      return { success: false, error: "Failed to generate short link. Check shortlink provider configuration." };
    }

    const updatedAudience: EventFeedbackAudienceConfig = {
      ...config[audience],
      short_url: created.short_url,
      short_path: created.short_path,
    };

    const saveRes = await patchFirestoreDocDetailed(
      "event_feedback_configs",
      eventId,
      {
        [audience]: updatedAudience,
        updated_at: new Date().toISOString(),
      },
      true,
      serviceToken,
    );
    if (!saveRes.ok) {
      return { success: false, error: saveRes.error || "Failed to save generated short link" };
    }

    revalidatePath(`/dashboard/events/${eventId}`);
    return { success: true, ...created };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to generate short link" };
  }
}

function normalizeAudienceScheduleForSave(
  audienceConfig: EventFeedbackAudienceConfig,
  eventEndDate?: string | null,
): EventFeedbackAudienceConfig {
  const schedule = audienceConfig.email_schedule;
  const computedScheduledAt = schedule.enabled
    ? computeScheduledFeedbackEmailAt(eventEndDate, schedule.timing_preset, schedule.scheduled_at)
    : null;

  let nextStatus = schedule.status;
  if (schedule.status !== "sent" && schedule.status !== "sending") {
    nextStatus = schedule.enabled && computedScheduledAt ? "scheduled" : "unscheduled";
  }

  return {
    ...audienceConfig,
    email_schedule: {
      ...schedule,
      scheduled_at: computedScheduledAt,
      status: nextStatus,
    },
  };
}

export async function saveEventFeedbackConfigAction(
  eventId: string,
  input: Pick<EventFeedbackConfig, "attendee" | "speaker"> & { event_title?: string; event_end_date?: string | null },
): Promise<{ success: boolean; config?: EventFeedbackConfig; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const existing = await ensureEventFeedbackConfig(eventId, undefined, serviceToken);
    const eventDoc = (await getFirestoreDoc("events", eventId, serviceToken)) as Partial<FirestoreEvent> | null;
    const eventEndDate = input.event_end_date ?? eventDoc?.end_date ?? existing.event_end_date ?? null;
    const eventTitle = input.event_title ?? eventDoc?.title ?? existing.event_title;

    const updatedConfig: EventFeedbackConfig = {
      ...existing,
      id: eventId,
      event_id: eventId,
      event_title: eventTitle,
      event_end_date: eventEndDate,
      attendee: normalizeAudienceScheduleForSave(input.attendee, eventEndDate),
      speaker: normalizeAudienceScheduleForSave(input.speaker, eventEndDate),
      updated_at: new Date().toISOString(),
    };

    const saveRes = await patchFirestoreDocDetailed(
      "event_feedback_configs",
      eventId,
      updatedConfig as unknown as Record<string, unknown>,
      false,
      serviceToken,
    );

    if (!saveRes.ok) {
      return { success: false, error: saveRes.error || "Failed to save feedback configuration" };
    }

    revalidatePath(`/dashboard/events/${eventId}`);
    revalidatePath(`/events/${eventId}/feedback`);
    revalidatePath(`/events/${eventId}/feedback/speaker`);
    revalidatePath("/dashboard/feedback");

    return { success: true, config: updatedConfig };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to save feedback configuration" };
  }
}

export interface PublicFeedbackFormPayload {
  event: {
    id: string;
    title: string;
    start_date?: string;
    end_date?: string;
    picture_url?: string;
    venue_name?: string;
  };
  audience: FeedbackAudience;
  form: {
    enabled: boolean;
    template_id: EventFeedbackAudienceConfig["template_id"];
    title: string;
    description?: string;
    thank_you_message?: string;
    sections?: EventFeedbackAudienceConfig["sections"];
    questions: EventFeedbackAudienceConfig["questions"];
    short_url?: string | null;
  };
}

function isValidFeedbackEventId(eventId: string): boolean {
  return (
    eventId.length > 0 &&
    eventId.length <= 128 &&
    eventId !== "." &&
    eventId !== ".." &&
    !/[\\/\s]/.test(eventId) &&
    !eventId.includes("..")
  );
}

/**
 * Fetches public-safe feedback form configuration for an event.
 * Never exposes email_schedule or ai_insights.
 */
export async function getPublicFeedbackFormAction(
  eventId: string,
  audience: FeedbackAudience,
): Promise<{ success: boolean; data?: PublicFeedbackFormPayload; error?: string }> {
  try {
    const cleanEventId = String(eventId || "").trim();
    if (!isValidFeedbackEventId(cleanEventId)) {
      return { success: false, error: "Invalid event ID." };
    }

    const serviceToken = await getFirestoreServiceToken();
    const [rawConfig, eventDoc] = await Promise.all([
      getFirestoreDoc("event_feedback_configs", cleanEventId, serviceToken) as Promise<EventFeedbackConfig | null>,
      getFirestoreDoc("events", cleanEventId, serviceToken) as Promise<Partial<FirestoreEvent> | null>,
    ]);

    const config =
      rawConfig && rawConfig.attendee && rawConfig.speaker
        ? rawConfig
        : buildDefaultEventFeedbackConfig({
            id: cleanEventId,
            title: eventDoc?.title,
            end_date: eventDoc?.end_date,
            sessions: eventDoc?.sessions,
            event_type_title: eventDoc?.event_type_title,
          });

    const audConfig = audience === "speaker" ? config.speaker : config.attendee;

    return {
      success: true,
      data: {
        event: {
          id: cleanEventId,
          title: eventDoc?.title || config.event_title || "GDG Jakarta Event",
          start_date: eventDoc?.start_date,
          end_date: eventDoc?.end_date ?? config.event_end_date ?? undefined,
          picture_url: eventDoc?.cropped_picture_url || eventDoc?.picture_url || eventDoc?.picture?.url,
          venue_name: eventDoc?.venue?.name,
        },
        audience,
        form: {
          enabled: audConfig.enabled,
          template_id: audConfig.template_id,
          title: audConfig.title,
          description: audConfig.description,
          thank_you_message: audConfig.thank_you_message,
          sections: audConfig.sections,
          questions: audConfig.questions,
          short_url: audConfig.short_url ?? null,
        },
      },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to load feedback form" };
  }
}

export interface SubmitFeedbackResponseInput extends RawFeedbackSubmissionInput {
  event_id: string;
  event_title?: string;
  audience: FeedbackAudience;
  honeypot?: string;
  website?: string;
  /** Optional email, UID, or ticket code used strictly to mark Option 1 merch eligibility (never stored in feedback responses). */
  claim_lookup?: string;
}

/**
 * Validates and persists a public feedback submission with strict zero-PII enforcement.
 * Also issues an unlinked Merchandise Claim Pass (Option 2) and optionally marks the attendee's
 * registration `feedback_submitted: true` (Option 1) without linking answers to identity.
 */
export async function submitFeedbackResponseAction(
  input: SubmitFeedbackResponseInput,
): Promise<{ success: boolean; responseId?: string; claimPass?: FeedbackClaimPassSummary; error?: string }> {
  try {
    // Silent honeypot drop for bots
    if ((input.honeypot && input.honeypot.trim() !== "") || (input.website && input.website.trim() !== "")) {
      return { success: true, responseId: "ignored" };
    }

    const eventId = String(input.event_id || "").trim();
    if (!isValidFeedbackEventId(eventId)) {
      return { success: false, error: "Invalid event ID." };
    }

    const audience: FeedbackAudience = input.audience === "speaker" ? "speaker" : "attendee";

    const serviceToken = await getFirestoreServiceToken();
    const [rawConfig, eventDoc] = await Promise.all([
      getFirestoreDoc("event_feedback_configs", eventId, serviceToken) as Promise<EventFeedbackConfig | null>,
      getFirestoreDoc("events", eventId, serviceToken) as Promise<Partial<FirestoreEvent> | null>,
    ]);

    if (!eventDoc && !rawConfig) {
      return { success: false, error: "Event not found." };
    }

    const config =
      rawConfig && rawConfig.attendee && rawConfig.speaker
        ? rawConfig
        : buildDefaultEventFeedbackConfig({
            id: eventId,
            title: eventDoc?.title,
            end_date: eventDoc?.end_date,
            sessions: eventDoc?.sessions,
            event_type_title: eventDoc?.event_type_title,
          });

    const audConfig = audience === "speaker" ? config.speaker : config.attendee;
    if (!audConfig.enabled) {
      return { success: false, error: "This feedback form is currently closed." };
    }

    if (input.accessibility_status !== undefined) {
      const accRes = validateAccessibilityInput({
        accessibility_status: input.accessibility_status,
        accessibility_needs: input.accessibility_needs,
        accessibility_notes: input.accessibility_notes,
      });
      if (!accRes.success) {
        return { success: false, error: accRes.error };
      }
    }
    if (input.accessibility_rating !== undefined) {
      const fbAccRes = validateFeedbackAccessibilityInput({
        accessibility_rating: input.accessibility_rating,
        accessibility_feedback: input.accessibility_feedback,
      });
      if (!fbAccRes.success) {
        return { success: false, error: fbAccRes.error };
      }
    }

    const sanitized = sanitizeFeedbackSubmissionPayload(input);

    if (!sanitized.is_anonymous) {
      if (!sanitized.contact_consent) {
        return { success: false, error: "Please confirm consent to share your name and email." };
      }
      if (!sanitized.respondent_name) {
        return { success: false, error: "Please enter your name or switch to anonymous submission." };
      }
      if (!sanitized.respondent_email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sanitized.respondent_email)) {
        return { success: false, error: "Please enter a valid email address." };
      }
    }

    for (const q of audConfig.questions) {
      if (!q.required) continue;
      const ans = sanitized.answers[q.id];
      const isEmpty =
        ans === undefined ||
        ans === null ||
        ans === "" ||
        (Array.isArray(ans) && ans.length === 0) ||
        (typeof ans === "object" && !Array.isArray(ans) && Object.keys(ans).length === 0);
      if (isEmpty) {
        return { success: false, error: `Please answer the required question: "${q.label}"` };
      }
    }

    const nowIso = new Date().toISOString();
    const responseId = `fb_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
    const authoritativeTitle = (eventDoc?.title || config.event_title || input.event_title || "").trim().slice(0, 200);

    const record: FeedbackResponse = {
      id: responseId,
      event_id: eventId,
      ...(authoritativeTitle ? { event_title: authoritativeTitle } : {}),
      audience,
      template_id: audConfig.template_id,
      is_anonymous: sanitized.is_anonymous,
      contact_consent: sanitized.contact_consent,
      ...(sanitized.respondent_name ? { respondent_name: sanitized.respondent_name } : {}),
      ...(sanitized.respondent_email ? { respondent_email: sanitized.respondent_email } : {}),
      ...(sanitized.accessibility_status !== undefined
        ? {
            accessibility_status: sanitized.accessibility_status,
            accessibility_needs: sanitized.accessibility_needs ?? [],
            ...(sanitized.accessibility_notes ? { accessibility_notes: sanitized.accessibility_notes } : {}),
          }
        : {}),
      ...(sanitized.accessibility_rating !== undefined
        ? {
            accessibility_rating: sanitized.accessibility_rating,
            ...(sanitized.accessibility_feedback ? { accessibility_feedback: sanitized.accessibility_feedback } : {}),
          }
        : {}),
      answers: sanitized.answers,
      submitted_at: nowIso,
      created_at: nowIso,
    };

    const writeRes = await patchFirestoreDocDetailed(
      "event_feedback_responses",
      responseId,
      record as unknown as Record<string, unknown>,
      false,
      serviceToken,
    );

    if (!writeRes.ok) {
      return { success: false, error: writeRes.error || "Failed to submit feedback. Please try again." };
    }

    let claimPass: FeedbackClaimPassSummary | undefined;
    if (audience === "attendee") {
      try {
        let matchedReg: FirestoreRegistration | null = null;
        const rawLookup = String(input.claim_lookup ?? "")
          .trim()
          .slice(0, 320);
        if (rawLookup) {
          const regs = await queryFirestoreDocs<FirestoreRegistration>(
            "event_registrations",
            [{ fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: eventId } } }],
            500,
            serviceToken,
          );
          const lookupLower = rawLookup.toLowerCase();
          matchedReg =
            regs.find((r) => {
              const idMatch = r.member_id === rawLookup || r.id === rawLookup;
              const emailMatch = (r.member_email || "").trim().toLowerCase() === lookupLower;
              const codeMatch = (r.attendee_code || "").trim().toLowerCase() === lookupLower;
              const ansCode =
                typeof r.answers?.attendee_code === "string" &&
                r.answers.attendee_code.trim().toLowerCase() === lookupLower;
              return idMatch || emailMatch || codeMatch || ansCode;
            }) ?? null;
        }

        if (matchedReg?.feedback_claim_code) {
          // Idempotent reuse: registered attendee already has a claim code for this event
          if (!matchedReg.feedback_submitted) {
            await patchFirestoreDocDetailed(
              "event_registrations",
              matchedReg.id,
              { feedback_submitted: true, feedback_submitted_at: nowIso },
              true,
              serviceToken,
            );
          }
          claimPass = {
            code: matchedReg.feedback_claim_code,
            event_id: eventId,
            audience,
            linked_to_ticket: true,
            created_at: matchedReg.feedback_submitted_at || nowIso,
          };
        } else {
          const claimCode = generateFeedbackClaimCode();
          const claimDoc: FeedbackClaimPass = {
            code: claimCode,
            event_id: eventId,
            audience,
            status: "unclaimed",
            ...(matchedReg ? { registration_id: matchedReg.id } : {}),
            ...(matchedReg?.member_name ? { attendee_label: matchedReg.member_name.slice(0, 150) } : {}),
            created_at: nowIso,
          };

          const claimWrite = await patchFirestoreDocDetailed(
            "event_feedback_claims",
            claimCode,
            claimDoc as unknown as Record<string, unknown>,
            false,
            serviceToken,
          );

          if (matchedReg && claimWrite.ok) {
            await patchFirestoreDocDetailed(
              "event_registrations",
              matchedReg.id,
              {
                feedback_submitted: true,
                feedback_submitted_at: nowIso,
                feedback_claim_code: claimCode,
              },
              true,
              serviceToken,
            );
          }

          if (claimWrite.ok) {
            claimPass = {
              code: claimCode,
              event_id: eventId,
              audience,
              linked_to_ticket: Boolean(matchedReg),
              created_at: nowIso,
            };
          }
        }
      } catch (claimErr) {
        console.warn("[submitFeedbackResponseAction] Non-fatal claim pass error:", claimErr);
      }
    }

    return { success: true, responseId, ...(claimPass ? { claimPass } : {}) };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to submit feedback" };
  }
}

export interface FeedbackAnalyticsResult {
  metrics: FeedbackComputedMetrics;
  responses: FeedbackResponse[];
  configs: EventFeedbackConfig[];
  events: Array<{ id: string; title: string; start_date?: string; end_date?: string; total_checked_in?: number }>;
}

/**
 * Organizer-gated analytics query across one event or all events.
 */
export async function getFeedbackAnalyticsAction(params?: {
  eventId?: string;
  audience?: FeedbackAudience | "all";
}): Promise<{ success: boolean; data?: FeedbackAnalyticsResult; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  try {
    const filters: Array<{
      fieldFilter: { field: { fieldPath: string }; op: string; value: Record<string, unknown> };
    }> = [];

    if (params?.eventId && params.eventId !== "all") {
      filters.push({
        fieldFilter: {
          field: { fieldPath: "event_id" },
          op: "EQUAL",
          value: { stringValue: params.eventId },
        },
      });
    }

    if (params?.audience && params.audience !== "all") {
      filters.push({
        fieldFilter: {
          field: { fieldPath: "audience" },
          op: "EQUAL",
          value: { stringValue: params.audience },
        },
      });
    }

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const [responses, configs, events] = await Promise.all([
      queryFirestoreDocs<FeedbackResponse>("event_feedback_responses", filters, 1000, serviceToken),
      params?.eventId && params.eventId !== "all"
        ? getFirestoreDoc("event_feedback_configs", params.eventId, serviceToken).then((doc) =>
            doc ? [{ ...(doc as unknown as EventFeedbackConfig), id: params.eventId! }] : [],
          )
        : queryFirestoreDocs<EventFeedbackConfig>("event_feedback_configs", undefined, 200, serviceToken),
      queryFirestoreDocs<FirestoreEvent>("events", undefined, 200, serviceToken, {
        selectFields: ["title", "start_date", "end_date", "total_checked_in"],
      }),
    ]);

    responses.sort((a, b) => new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime());

    const activeConfig = params?.eventId && params.eventId !== "all" ? configs[0] : configs[0];
    const targetEvent =
      params?.eventId && params.eventId !== "all" ? events.find((e) => e.id === params.eventId) : undefined;
    const totalEligible =
      params?.audience !== "speaker" && targetEvent?.total_checked_in ? targetEvent.total_checked_in : undefined;

    const metrics = computeFeedbackMetrics(responses, activeConfig ?? null, {
      audience: params?.audience && params.audience !== "all" ? params.audience : undefined,
      totalEligibleRecipients: totalEligible,
    });

    const sortedEvents = [...events].sort((a, b) => {
      const timeA = Date.parse(a.end_date || a.start_date || "") || 0;
      const timeB = Date.parse(b.end_date || b.start_date || "") || 0;
      return timeB - timeA;
    });

    return {
      success: true,
      data: {
        metrics,
        responses,
        configs,
        events: sortedEvents.map((e) => ({
          id: e.id,
          title: e.title,
          start_date: e.start_date,
          end_date: e.end_date,
          total_checked_in: e.total_checked_in,
        })),
      },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to load feedback analytics" };
  }
}

/**
 * Generates on-demand Gemini 2.5 Flash insights from anonymized feedback metrics & samples.
 */
export async function generateFeedbackAiInsightsAction(
  eventId: string,
  audience: FeedbackAudience,
): Promise<{ success: boolean; insights?: FeedbackAiInsights; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      success: false,
      error: "GEMINI_API_KEY is not configured on the server. Deterministic insights remain available.",
    };
  }

  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const config = await ensureEventFeedbackConfig(eventId, undefined, serviceToken);
    const responses = await queryFirestoreDocs<FeedbackResponse>(
      "event_feedback_responses",
      [
        {
          fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: eventId } },
        },
        {
          fieldFilter: { field: { fieldPath: "audience" }, op: "EQUAL", value: { stringValue: audience } },
        },
      ],
      undefined,
      serviceToken,
    );

    if (responses.length === 0) {
      return { success: false, error: "Cannot generate AI insights before any responses are submitted." };
    }

    const metrics = computeFeedbackMetrics(responses, config, { audience });
    const prompt = buildFeedbackAiPrompt(
      config.event_title || `Event ${eventId}`,
      audience,
      metrics,
      metrics.openTextSamples,
    );

    const gemini = await generateGeminiContent(apiKey, {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.3,
      },
    });

    if (!gemini.ok) {
      return { success: false, error: gemini.error };
    }

    const parsed = JSON.parse(gemini.text) as {
      summary?: string;
      strengths?: string[];
      improvements?: string[];
      next_event_actions?: string[];
      speaker_highlights?: string[];
      accessibility_takeaway?: string;
    };

    const insights: FeedbackAiInsights = {
      generated_at: new Date().toISOString(),
      response_count_at_generation: responses.length,
      summary: parsed.summary || "Feedback summary generated.",
      strengths: Array.isArray(parsed.strengths) ? parsed.strengths.slice(0, 5) : [],
      improvements: Array.isArray(parsed.improvements) ? parsed.improvements.slice(0, 5) : [],
      next_event_actions: Array.isArray(parsed.next_event_actions) ? parsed.next_event_actions.slice(0, 5) : [],
      speaker_highlights: Array.isArray(parsed.speaker_highlights) ? parsed.speaker_highlights.slice(0, 3) : [],
      ...(typeof parsed.accessibility_takeaway === "string" && parsed.accessibility_takeaway.trim()
        ? { accessibility_takeaway: parsed.accessibility_takeaway.trim() }
        : {}),
      model: "gemini-3.5-flash-lite",
    };

    const mergedAiInsights = {
      ...(config.ai_insights ?? {}),
      [audience]: insights,
    };

    await patchFirestoreDocDetailed(
      "event_feedback_configs",
      eventId,
      {
        ai_insights: mergedAiInsights,
        updated_at: new Date().toISOString(),
      },
      true,
      serviceToken,
    );

    revalidatePath(`/dashboard/events/${eventId}`);
    revalidatePath("/dashboard/feedback");

    return { success: true, insights };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to generate AI insights" };
  }
}

export async function sendFeedbackEmailNowAction(
  eventId: string,
  audience: FeedbackAudience,
): Promise<{ success: boolean; sentCount?: number; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const config = await ensureEventFeedbackConfig(eventId, undefined, serviceToken);
    const audConfig = config[audience];

    // Mark "sending" before dispatching
    await patchFirestoreDocDetailed(
      "event_feedback_configs",
      eventId,
      {
        [audience]: {
          ...audConfig,
          email_schedule: {
            ...audConfig.email_schedule,
            status: "sending",
            last_error: null,
          },
        },
        updated_at: new Date().toISOString(),
      },
      true,
      serviceToken,
    );

    const res = await dispatchFeedbackEmailsForConfig({ eventId, audience, config, token: serviceToken });
    revalidatePath(`/dashboard/events/${eventId}`);
    return res;
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to send feedback emails" };
  }
}

export interface VerifiedFeedbackClaimResult {
  claim: FeedbackClaimPass;
  registration?: Pick<
    FirestoreRegistration,
    | "id"
    | "member_name"
    | "member_email"
    | "attendee_code"
    | "selected_merchandise"
    | "is_merchandise_collected"
    | "merchandise_collected_at"
    | "feedback_submitted"
  > | null;
}

/**
 * Organizer-gated lookup of a one-time Feedback Merchandise Claim Pass (`FBK-XXXXXXXX`).
 */
export async function verifyFeedbackClaimPassAction(
  eventId: string,
  rawCode: string,
): Promise<{ success: boolean; data?: VerifiedFeedbackClaimResult; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  try {
    const code = parseFeedbackClaimCode(rawCode);
    if (!code) {
      return { success: false, error: "Invalid feedback claim code format." };
    }

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const doc = (await getFirestoreDoc("event_feedback_claims", code, serviceToken)) as FeedbackClaimPass | null;
    if (!doc) {
      return { success: false, error: `Feedback claim pass ${code} was not found.` };
    }
    if (doc.event_id !== eventId) {
      return { success: false, error: `Feedback pass ${code} belongs to a different event.` };
    }

    let registration: VerifiedFeedbackClaimResult["registration"] = null;
    if (doc.registration_id) {
      const regDoc = (await getFirestoreDoc(
        "event_registrations",
        doc.registration_id,
        serviceToken,
      )) as FirestoreRegistration | null;
      if (regDoc) {
        registration = {
          id: regDoc.id,
          member_name: regDoc.member_name,
          member_email: regDoc.member_email,
          attendee_code: regDoc.attendee_code,
          selected_merchandise: regDoc.selected_merchandise,
          is_merchandise_collected: regDoc.is_merchandise_collected,
          merchandise_collected_at: regDoc.merchandise_collected_at,
          feedback_submitted: regDoc.feedback_submitted,
        };
      }
    }

    return {
      success: true,
      data: {
        claim: { ...doc, code: doc.code || code },
        registration,
      },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to verify feedback claim pass." };
  }
}

/**
 * Organizer-gated atomic redemption of a Feedback Merchandise Claim Pass (`unclaimed` -> `claimed`).
 */
export async function redeemFeedbackClaimPassAction(
  eventId: string,
  rawCode: string,
): Promise<{ success: boolean; claim?: FeedbackClaimPass; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  try {
    const code = parseFeedbackClaimCode(rawCode);
    if (!code) {
      return { success: false, error: "Invalid feedback claim code format." };
    }

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const doc = (await getFirestoreDoc("event_feedback_claims", code, serviceToken)) as FeedbackClaimPass | null;
    if (!doc) {
      return { success: false, error: `Feedback claim pass ${code} was not found.` };
    }
    if (doc.event_id !== eventId) {
      return { success: false, error: `Feedback pass ${code} belongs to a different event.` };
    }

    const check = evaluateFeedbackClaimTransition(doc);
    if (!check.canClaim) {
      return { success: false, error: check.reason };
    }

    const claimedAt = new Date().toISOString();
    const claimedBy = (await getAuthenticatedSessionEmail()) ?? "organizer";

    const patchRes = await patchFirestoreDocDetailed(
      "event_feedback_claims",
      code,
      {
        status: "claimed",
        claimed_at: claimedAt,
        claimed_by_email: claimedBy,
      },
      true,
      serviceToken,
    );

    if (!patchRes.ok) {
      return { success: false, error: patchRes.error || "Failed to mark feedback pass as claimed." };
    }

    return {
      success: true,
      claim: {
        ...doc,
        code: doc.code || code,
        status: "claimed",
        claimed_at: claimedAt,
        claimed_by_email: claimedBy,
      },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to redeem feedback claim pass." };
  }
}
