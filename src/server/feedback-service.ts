import { resolveAudienceRecipientsAction } from "@/app/(main)/dashboard/email-manager/_actions/resolve-audience-recipients";
import { sendEmailBlast } from "@/app/(main)/dashboard/email-manager/_actions/send-email-blast";
import { buildDefaultEventFeedbackConfig } from "@/lib/events/feedback-templates";
import type {
  EventFeedbackConfig,
  EventSpeakerConfirmation,
  FeedbackAudience,
  FirestoreEvent,
} from "@/lib/firestore/types";
import { createShortLinkViaProvider } from "@/lib/shortlinks/provider";
import { getFirestoreDoc, patchFirestoreDocDetailed, queryFirestoreDocs } from "@/server/firestore-admin";

const CANONICAL_BASE_URL = "https://gdgjakarta.com";

export function getFeedbackPageUrl(eventId: string, audience: FeedbackAudience): string {
  return audience === "speaker"
    ? `${CANONICAL_BASE_URL}/events/${eventId}/feedback/speaker`
    : `${CANONICAL_BASE_URL}/events/${eventId}/feedback`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildFeedbackEmailHtml(params: {
  eventTitle: string;
  audience: FeedbackAudience;
  introMessage: string;
  feedbackUrl: string;
}): string {
  const safeTitle = escapeHtml(params.eventTitle);
  const safeIntro = escapeHtml(params.introMessage).replace(/\n/g, "<br />");
  const safeUrl = escapeHtml(params.feedbackUrl);
  const ctaLabel = params.audience === "speaker" ? "Share Speaker Feedback" : "Share Event Feedback";

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1f2937; line-height: 1.6; max-width: 600px; margin: 0 auto;">
      <p style="margin: 0 0 16px;">Hi [[Name]],</p>
      <p style="margin: 0 0 20px;">${safeIntro}</p>
      <div style="margin: 24px 0;">
        <a href="${safeUrl}" style="display: inline-block; background-color: #1a73e8; color: #ffffff; text-decoration: none; font-weight: 600; padding: 12px 24px; border-radius: 8px;">
          ${ctaLabel}
        </a>
      </div>
      <p style="margin: 0 0 8px; font-size: 13px; color: #6b7280;">
        Or open this link directly: <a href="${safeUrl}" style="color: #1a73e8;">${safeUrl}</a>
      </p>
      <p style="margin: 20px 0 0; font-size: 13px; color: #6b7280;">
        Thank you for being part of <strong>GDG Jakarta</strong> (${safeTitle}).
      </p>
    </div>
  `.trim();
}

export async function tryCreateFeedbackShortLink(
  eventId: string,
  eventTitle: string,
  audience: FeedbackAudience,
): Promise<{ short_url: string; short_path: string } | null> {
  try {
    const originalURL = getFeedbackPageUrl(eventId, audience);
    const title = audience === "speaker" ? `${eventTitle} (Speaker Feedback)` : `${eventTitle} (Attendee Feedback)`;
    const link = await createShortLinkViaProvider({
      originalURL,
      title,
      tags: ["Event", "Feedback", audience === "speaker" ? "Speaker" : "Attendee"],
    });
    if (link?.shortURL) {
      return { short_url: link.shortURL, short_path: link.path };
    }
  } catch (err) {
    console.warn(`[feedback] Non-fatal: failed creating ${audience} short link for event ${eventId}:`, err);
  }
  return null;
}

/**
 * Ensures an EventFeedbackConfig document exists for the given event.
 * Auto-creates default attendee & speaker configs and non-fatally generates short links.
 * Internal server-only helper (not exposed as a Server Action).
 */
export async function ensureEventFeedbackConfig(
  eventId: string,
  eventMeta?: Partial<Pick<FirestoreEvent, "title" | "end_date" | "sessions" | "event_type_title">>,
  token?: string,
): Promise<EventFeedbackConfig> {
  const existing = (await getFirestoreDoc("event_feedback_configs", eventId, token)) as EventFeedbackConfig | null;
  if (existing && existing.attendee && existing.speaker) {
    return { ...existing, id: existing.id || eventId, event_id: existing.event_id || eventId };
  }

  let resolvedMeta = eventMeta;
  if (!resolvedMeta?.title || !resolvedMeta?.end_date) {
    const eventDoc = (await getFirestoreDoc("events", eventId, token)) as Partial<FirestoreEvent> | null;
    if (eventDoc) {
      resolvedMeta = {
        title: resolvedMeta?.title || eventDoc.title,
        end_date: resolvedMeta?.end_date ?? eventDoc.end_date,
        sessions: resolvedMeta?.sessions ?? eventDoc.sessions,
        event_type_title: resolvedMeta?.event_type_title ?? eventDoc.event_type_title,
      };
    }
  }

  const config = buildDefaultEventFeedbackConfig({
    id: eventId,
    title: resolvedMeta?.title,
    end_date: resolvedMeta?.end_date,
    sessions: resolvedMeta?.sessions,
    event_type_title: resolvedMeta?.event_type_title,
  });

  const eventLabel = resolvedMeta?.title?.trim() || `Event ${eventId}`;
  const [attendeeShort, speakerShort] = await Promise.all([
    tryCreateFeedbackShortLink(eventId, eventLabel, "attendee"),
    tryCreateFeedbackShortLink(eventId, eventLabel, "speaker"),
  ]);

  if (attendeeShort) {
    config.attendee.short_url = attendeeShort.short_url;
    config.attendee.short_path = attendeeShort.short_path;
  }
  if (speakerShort) {
    config.speaker.short_url = speakerShort.short_url;
    config.speaker.short_path = speakerShort.short_path;
  }

  const saveRes = await patchFirestoreDocDetailed(
    "event_feedback_configs",
    eventId,
    config as unknown as Record<string, unknown>,
    false,
    token,
  );
  if (!saveRes.ok) {
    console.warn(`[ensureEventFeedbackConfig] Non-fatal: failed persisting config for ${eventId}:`, saveRes.error);
  }

  return config;
}

async function resolveConfirmedSpeakerRecipients(
  eventId: string,
  token?: string,
): Promise<Array<{ name: string; email: string; firstName?: string; ticketType?: string; status?: string }>> {
  const confirmations = await queryFirestoreDocs<EventSpeakerConfirmation>(
    "event_speaker_confirmations",
    [
      {
        fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: eventId } },
      },
    ],
    200,
    token,
  );

  const seenEmails = new Set<string>();
  const recipients: Array<{ name: string; email: string; firstName?: string; ticketType?: string; status?: string }> =
    [];

  for (const c of confirmations) {
    if (c.id.startsWith("spkconf_test_")) continue;

    const email = (c.speaker_email || c.email || "").trim().toLowerCase();
    if (!email || email === "synced from event roster" || !email.includes("@")) continue;
    if (seenEmails.has(email)) continue;
    seenEmails.add(email);

    const name = c.full_name?.trim() || "Speaker";
    recipients.push({
      name,
      email,
      firstName: name.split(" ")[0] || name,
      ticketType: c.presenter_role || "Speaker",
      status: "Confirmed",
    });
  }

  return recipients;
}

/**
 * Shared server-only helper used by both manual "Send Now" and the scheduled cron endpoint.
 * Internal server-only helper (not exposed as a Server Action).
 */
export async function dispatchFeedbackEmailsForConfig(params: {
  eventId: string;
  audience: FeedbackAudience;
  config: EventFeedbackConfig;
  token?: string;
}): Promise<{ success: boolean; sentCount: number; error?: string }> {
  const { eventId, audience, config, token } = params;
  const audConfig = audience === "speaker" ? config.speaker : config.attendee;
  const schedule = audConfig.email_schedule;
  const eventTitle = config.event_title || `GDG Jakarta Event ${eventId}`;
  const feedbackUrl = audConfig.short_url || getFeedbackPageUrl(eventId, audience);

  try {
    let recipients: Array<{
      name: string;
      email: string;
      firstName?: string;
      lastName?: string;
      ticketType?: string;
      status?: string;
    }> = [];

    if (audience === "speaker" || schedule.recipient_filter === "confirmed_speakers") {
      recipients = await resolveConfirmedSpeakerRecipients(eventId, token);
    } else {
      const segment = schedule.recipient_filter === "all_registered" ? "ticket_all" : "attendees_checked_in";
      const res = await resolveAudienceRecipientsAction(eventId, segment);
      if (!res.success) {
        throw new Error(res.error || "Failed to resolve attendee recipients.");
      }
      recipients = res.recipients;
    }

    if (recipients.length === 0) {
      const emptyMsg = `No eligible ${audience} recipients found for filter "${schedule.recipient_filter}".`;
      await patchFirestoreDocDetailed(
        "event_feedback_configs",
        eventId,
        {
          [audience]: {
            ...audConfig,
            email_schedule: {
              ...schedule,
              status: "failed",
              last_error: emptyMsg,
            },
          },
          updated_at: new Date().toISOString(),
        },
        true,
        token,
      );
      return { success: false, sentCount: 0, error: emptyMsg };
    }

    const htmlBody = buildFeedbackEmailHtml({
      eventTitle,
      audience,
      introMessage: schedule.intro_message,
      feedbackUrl,
    });

    const blastRes = await sendEmailBlast({
      eventId,
      eventTitle,
      recipientSource: "audience",
      audienceType: `feedback_${audience}_${schedule.recipient_filter}`,
      audienceLabel: audience === "speaker" ? "Confirmed Speakers" : "Event Attendees",
      subject: schedule.subject,
      body: htmlBody,
      recipients,
    });

    if (!blastRes.success) {
      throw new Error(blastRes.error || "Bulk email webhook dispatch failed.");
    }

    const nowIso = new Date().toISOString();
    await patchFirestoreDocDetailed(
      "event_feedback_configs",
      eventId,
      {
        [audience]: {
          ...audConfig,
          email_schedule: {
            ...schedule,
            status: "sent",
            sent_at: nowIso,
            sent_count: recipients.length,
            last_error: null,
          },
        },
        updated_at: nowIso,
      },
      true,
      token,
    );

    return { success: true, sentCount: recipients.length };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Failed to dispatch feedback emails";
    await patchFirestoreDocDetailed(
      "event_feedback_configs",
      eventId,
      {
        [audience]: {
          ...audConfig,
          email_schedule: {
            ...schedule,
            status: "failed",
            last_error: errMsg,
          },
        },
        updated_at: new Date().toISOString(),
      },
      true,
      token,
    );
    return { success: false, sentCount: 0, error: errMsg };
  }
}
