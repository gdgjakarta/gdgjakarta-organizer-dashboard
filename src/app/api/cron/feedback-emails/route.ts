import { NextResponse } from "next/server";

import type { EventFeedbackConfig, FeedbackAudience } from "@/lib/firestore/types";
import { getServiceAccountAccessToken, isServiceAccountConfigured } from "@/lib/google-service-account";
import { dispatchFeedbackEmailsForConfig } from "@/server/feedback-service";
import { patchFirestoreDocDetailed, queryFirestoreDocs } from "@/server/firestore-admin";

export const dynamic = "force-dynamic";

const DATASTORE_SCOPE = "https://www.googleapis.com/auth/datastore";

function isAuthorizedCronRequest(req: Request): boolean {
  const apiKey =
    req.headers.get("x-api-key")?.trim() ||
    req.headers
      .get("authorization")
      ?.replace(/^Bearer\s+/i, "")
      .trim();

  const validSecret = process.env.CRON_SECRET?.trim() || process.env.N8N_WEBHOOK_API_KEY?.trim();
  if (!validSecret) {
    console.warn("[Feedback Cron] Neither CRON_SECRET nor N8N_WEBHOOK_API_KEY is configured.");
    return false;
  }

  return Boolean(apiKey && apiKey === validSecret);
}

function isDueSchedule(audConfig: EventFeedbackConfig["attendee"] | undefined, nowMs: number): boolean {
  if (!audConfig?.email_schedule?.enabled) return false;
  if (audConfig.email_schedule.status !== "scheduled") return false;
  const scheduledAt = audConfig.email_schedule.scheduled_at;
  if (!scheduledAt) return false;
  const scheduledMs = new Date(scheduledAt).getTime();
  return !Number.isNaN(scheduledMs) && scheduledMs <= nowMs;
}

export async function POST(req: Request) {
  if (!isAuthorizedCronRequest(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const token = isServiceAccountConfigured() ? await getServiceAccountAccessToken(DATASTORE_SCOPE) : undefined;
    const nowMs = Date.now();

    const [dueAttendeeConfigs, dueSpeakerConfigs] = await Promise.all([
      queryFirestoreDocs<EventFeedbackConfig>(
        "event_feedback_configs",
        [
          {
            fieldFilter: {
              field: { fieldPath: "attendee.email_schedule.status" },
              op: "EQUAL",
              value: { stringValue: "scheduled" },
            },
          },
        ],
        100,
        token,
      ),
      queryFirestoreDocs<EventFeedbackConfig>(
        "event_feedback_configs",
        [
          {
            fieldFilter: {
              field: { fieldPath: "speaker.email_schedule.status" },
              op: "EQUAL",
              value: { stringValue: "scheduled" },
            },
          },
        ],
        100,
        token,
      ),
    ]);

    const tasks: Array<{ eventId: string; audience: FeedbackAudience; config: EventFeedbackConfig }> = [];

    for (const cfg of dueAttendeeConfigs) {
      if (isDueSchedule(cfg.attendee, nowMs)) {
        tasks.push({ eventId: cfg.event_id || cfg.id, audience: "attendee", config: cfg });
      }
    }
    for (const cfg of dueSpeakerConfigs) {
      if (isDueSchedule(cfg.speaker, nowMs)) {
        tasks.push({ eventId: cfg.event_id || cfg.id, audience: "speaker", config: cfg });
      }
    }

    const results: Array<{
      eventId: string;
      audience: FeedbackAudience;
      success: boolean;
      sentCount: number;
      error?: string;
    }> = [];

    for (const task of tasks) {
      const audConfig = task.config[task.audience];
      await patchFirestoreDocDetailed(
        "event_feedback_configs",
        task.eventId,
        {
          [task.audience]: {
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
        token,
      );

      const dispatchRes = await dispatchFeedbackEmailsForConfig({
        eventId: task.eventId,
        audience: task.audience,
        config: task.config,
        token,
      });

      results.push({
        eventId: task.eventId,
        audience: task.audience,
        ...dispatchRes,
      });
    }

    return NextResponse.json({
      ok: true,
      processed: results.length,
      results,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to process scheduled feedback emails";
    console.error("[Feedback Cron] Error:", err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
