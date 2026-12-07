"use server";

import { revalidatePath } from "next/cache";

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
  FeedbackResponse,
  FirestoreEvent,
} from "@/lib/firestore/types";
import { isAuthorizedOrganizerSession } from "@/server/auth-guard";
import {
  dispatchFeedbackEmailsForConfig,
  ensureEventFeedbackConfig,
  tryCreateFeedbackShortLink,
} from "@/server/feedback-service";
import { getFirestoreDoc, patchFirestoreDocDetailed, queryFirestoreDocs } from "@/server/firestore-admin";

export async function ensureEventFeedbackConfigAction(
  eventId: string,
): Promise<{ success: boolean; config?: EventFeedbackConfig; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }
  try {
    const config = await ensureEventFeedbackConfig(eventId);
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
    const config = await ensureEventFeedbackConfig(eventId);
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
    const existing = await ensureEventFeedbackConfig(eventId);
    const eventDoc = (await getFirestoreDoc("events", eventId)) as Partial<FirestoreEvent> | null;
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

/**
 * Fetches public-safe feedback form configuration for an event.
 * Never exposes email_schedule or ai_insights.
 */
export async function getPublicFeedbackFormAction(
  eventId: string,
  audience: FeedbackAudience,
): Promise<{ success: boolean; data?: PublicFeedbackFormPayload; error?: string }> {
  try {
    const [rawConfig, eventDoc] = await Promise.all([
      getFirestoreDoc("event_feedback_configs", eventId) as Promise<EventFeedbackConfig | null>,
      getFirestoreDoc("events", eventId) as Promise<Partial<FirestoreEvent> | null>,
    ]);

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

    return {
      success: true,
      data: {
        event: {
          id: eventId,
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
}

/**
 * Validates and persists a public feedback submission with strict zero-PII enforcement.
 */
export async function submitFeedbackResponseAction(
  input: SubmitFeedbackResponseInput,
): Promise<{ success: boolean; responseId?: string; error?: string }> {
  try {
    // Silent honeypot drop for bots
    if ((input.honeypot && input.honeypot.trim() !== "") || (input.website && input.website.trim() !== "")) {
      return { success: true, responseId: "ignored" };
    }

    const eventId = String(input.event_id || "").trim();
    if (!eventId) {
      return { success: false, error: "Missing event ID." };
    }

    const audience: FeedbackAudience = input.audience === "speaker" ? "speaker" : "attendee";

    const [rawConfig, eventDoc] = await Promise.all([
      getFirestoreDoc("event_feedback_configs", eventId) as Promise<EventFeedbackConfig | null>,
      getFirestoreDoc("events", eventId) as Promise<Partial<FirestoreEvent> | null>,
    ]);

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
      answers: sanitized.answers,
      submitted_at: nowIso,
      created_at: nowIso,
    };

    const writeRes = await patchFirestoreDocDetailed(
      "event_feedback_responses",
      responseId,
      record as unknown as Record<string, unknown>,
      false,
    );

    if (!writeRes.ok) {
      return { success: false, error: writeRes.error || "Failed to submit feedback. Please try again." };
    }

    return { success: true, responseId };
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

    const [responses, configs, events] = await Promise.all([
      queryFirestoreDocs<FeedbackResponse>("event_feedback_responses", filters, 1000),
      params?.eventId && params.eventId !== "all"
        ? getFirestoreDoc("event_feedback_configs", params.eventId).then((doc) =>
            doc ? [{ ...(doc as unknown as EventFeedbackConfig), id: params.eventId! }] : [],
          )
        : queryFirestoreDocs<EventFeedbackConfig>("event_feedback_configs", undefined, 200),
      queryFirestoreDocs<FirestoreEvent>("events", undefined, 200, undefined, {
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
    const config = await ensureEventFeedbackConfig(eventId);
    const responses = await queryFirestoreDocs<FeedbackResponse>("event_feedback_responses", [
      {
        fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: eventId } },
      },
      {
        fieldFilter: { field: { fieldPath: "audience" }, op: "EQUAL", value: { stringValue: audience } },
      },
    ]);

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

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.3,
        },
      }),
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(25_000) : undefined,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return { success: false, error: `Gemini API returned ${res.status}: ${errText.slice(0, 200)}` };
    }

    const payload = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return { success: false, error: "Gemini API returned an empty response." };
    }

    const parsed = JSON.parse(rawText) as {
      summary?: string;
      strengths?: string[];
      improvements?: string[];
      next_event_actions?: string[];
      speaker_highlights?: string[];
    };

    const insights: FeedbackAiInsights = {
      generated_at: new Date().toISOString(),
      response_count_at_generation: responses.length,
      summary: parsed.summary || "Feedback summary generated.",
      strengths: Array.isArray(parsed.strengths) ? parsed.strengths.slice(0, 5) : [],
      improvements: Array.isArray(parsed.improvements) ? parsed.improvements.slice(0, 5) : [],
      next_event_actions: Array.isArray(parsed.next_event_actions) ? parsed.next_event_actions.slice(0, 5) : [],
      speaker_highlights: Array.isArray(parsed.speaker_highlights) ? parsed.speaker_highlights.slice(0, 3) : [],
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
    const config = await ensureEventFeedbackConfig(eventId);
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
    );

    const res = await dispatchFeedbackEmailsForConfig({ eventId, audience, config });
    revalidatePath(`/dashboard/events/${eventId}`);
    return res;
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Failed to send feedback emails" };
  }
}
