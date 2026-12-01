import { type NextRequest, NextResponse } from "next/server";

import { z } from "zod";

import type { CustomQuestion, FirestoreRegistration } from "@/lib/firestore/types";
import { getServiceAccountAccessToken, isServiceAccountConfigured } from "@/lib/google-service-account";
import {
  buildBadgeJobFields,
  buildDeterministicCheckInJobId,
  shouldAutoPrintOnCheckIn,
} from "@/lib/printers/badge-job";
import type { PrinterConfig } from "@/lib/printers/types";
import {
  createFirestoreDocAsService,
  getFirestoreDocAsService,
  queryFirestoreDocsAsService,
  type ServiceQueryFilter,
  setFirestoreDocAsService,
} from "@/server/firestore-service";

const DATASTORE_SCOPE = "https://www.googleapis.com/auth/datastore";

function isAuthorized(req: Request): boolean {
  const apiKey =
    req.headers.get("x-api-key") ||
    req.headers
      .get("authorization")
      ?.replace(/^Bearer\s+/i, "")
      .trim();

  const validSecret =
    process.env.PRINT_WEBHOOK_SECRET?.trim() ||
    process.env.N8N_WEBHOOK_API_KEY?.trim() ||
    process.env.N8N_AUTH_SECRET?.trim();

  if (!validSecret) {
    console.warn("[Check-In Badge Webhook] No PRINT_WEBHOOK_SECRET or N8N_WEBHOOK_API_KEY set.");
    return false;
  }

  return apiKey === validSecret;
}

const bodySchema = z.object({
  event_id: z.union([z.string(), z.number()]),
  registration_id: z.string().min(1).optional(),
  attendee_id: z.union([z.string(), z.number()]).optional(),
  ticket_id: z.string().optional(),
  /** Signed-in organizer who performed the check-in; shown as "Triggered by" on the print queue. */
  organizer_name: z.string().optional(),
  organizer_email: z.string().optional(),
  /** Manual reprint: skip the auto-print / enabled guards. */
  force: z.boolean().optional(),
  /** Render and return the job payload without writing it (verification only, prints nothing). */
  dry_run: z.boolean().optional(),
});

type FirestoreDoc = Record<string, unknown>;

function eventFilter(eventId: string): ServiceQueryFilter {
  return {
    fieldFilter: {
      field: { fieldPath: "event_id" },
      op: "EQUAL",
      value: { stringValue: eventId },
    },
  };
}

async function findRegistration(
  eventId: string,
  body: z.infer<typeof bodySchema>,
  token: string,
): Promise<{ id: string; data: FirestoreDoc } | null> {
  if (body.registration_id) {
    const doc = await getFirestoreDocAsService("event_registrations", body.registration_id, token);
    return doc ? { id: body.registration_id, data: doc } : null;
  }

  if (body.attendee_id !== undefined && body.attendee_id !== null && String(body.attendee_id).trim() !== "") {
    const attendeeNumeric = Number(body.attendee_id);
    const found = await queryFirestoreDocsAsService(
      "event_registrations",
      [
        eventFilter(eventId),
        {
          fieldFilter: {
            field: { fieldPath: "bevy_attendee_id" },
            op: "EQUAL",
            value: Number.isFinite(attendeeNumeric)
              ? { integerValue: String(attendeeNumeric) }
              : { stringValue: String(body.attendee_id) },
          },
        },
      ],
      1,
      token,
    );
    if (found.length > 0) {
      return { id: String(found[0].id ?? ""), data: found[0] };
    }
  }

  if (body.ticket_id?.trim()) {
    const found = await queryFirestoreDocsAsService(
      "event_registrations",
      [
        eventFilter(eventId),
        {
          fieldFilter: {
            field: { fieldPath: "attendee_code" },
            op: "EQUAL",
            value: { stringValue: body.ticket_id.trim() },
          },
        },
      ],
      1,
      token,
    );
    if (found.length > 0) {
      return { id: String(found[0].id ?? ""), data: found[0] };
    }
  }

  return null;
}

/**
 * Server-side check-in auto-print, called by n8n right after a Bevy check-in is written to Firestore.
 *
 * The browser Print Station watcher can only enqueue while a dashboard tab is open on a bundle that knows about the
 * event, so external check-ins were silently dropped. This endpoint renders the badge with the same template engine as
 * the dashboard and writes `print_jobs/{job_<eventId>_<registrationId>}`, which any running Print Station claims.
 *
 * Auth: `x-api-key` shared secret. Firestore access uses a service account, because creating `print_jobs` requires
 * team auth and n8n has no end-user session.
 */
export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  if (!isServiceAccountConfigured()) {
    return NextResponse.json({ ok: false, error: "FIREBASE_SERVICE_ACCOUNT_JSON is not configured." }, { status: 503 });
  }

  let parsed: z.infer<typeof bodySchema>;
  try {
    parsed = bodySchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Invalid payload" },
      { status: 400 },
    );
  }

  const eventId = String(parsed.event_id);

  try {
    const token = await getServiceAccountAccessToken(DATASTORE_SCOPE);

    const registration = await findRegistration(eventId, parsed, token);
    if (!registration?.id) {
      return NextResponse.json({ ok: false, error: "Registration not found" }, { status: 404 });
    }

    const [eventDoc, systemDoc] = await Promise.all([
      getFirestoreDocAsService("events", eventId, token),
      getFirestoreDocAsService("system_settings", "printer", token),
    ]);

    const eventConfig = (eventDoc?.printer_config ?? null) as Partial<PrinterConfig> | null;
    const systemConfig = (systemDoc ?? null) as Partial<PrinterConfig> | null;

    if (!parsed.force && !shouldAutoPrintOnCheckIn(eventConfig, systemConfig)) {
      return NextResponse.json({ ok: true, enqueued: false, reason: "auto-print disabled" });
    }

    const registrationEntity = {
      ...registration.data,
      id: registration.id,
    } as unknown as FirestoreRegistration;

    const jobId = buildDeterministicCheckInJobId(eventId, registration.id);
    const existing = await getFirestoreDocAsService("print_jobs", jobId, token);
    const alreadyQueued = Boolean(existing && ["pending", "printing", "completed"].includes(String(existing.status)));

    const fields = buildBadgeJobFields({
      eventId,
      eventTitle: typeof eventDoc?.title === "string" ? eventDoc.title : undefined,
      registration: registrationEntity,
      eventConfig,
      systemConfig,
      questions: Array.isArray(eventDoc?.custom_questions)
        ? (eventDoc?.custom_questions as CustomQuestion[])
        : undefined,
      attendeeIdOverride: parsed.attendee_id ?? null,
      // The app sends the organizer who scanned the attendee, so the queue shows a real person rather than the sync.
      triggeredBy: {
        name: parsed.organizer_name?.trim() || "Check-in (KawalEvent App)",
        email: parsed.organizer_email?.trim() || undefined,
      },
    });

    const job = {
      ...fields,
      id: jobId,
      status: "pending",
      created_at: new Date().toISOString(),
    };

    if (parsed.dry_run) {
      return NextResponse.json({ ok: true, enqueued: false, dryRun: true, jobId, alreadyQueued, job });
    }

    if (alreadyQueued) {
      return NextResponse.json({ ok: true, enqueued: false, jobId, reason: "already queued" });
    }

    // Conditional create: if the browser watcher enqueued the same deterministic id a millisecond earlier, we must not
    // overwrite a job the print station may already be printing. `force` is the only intentional overwrite.
    const created = parsed.force
      ? await setFirestoreDocAsService("print_jobs", jobId, job, token).then(() => true)
      : await createFirestoreDocAsService("print_jobs", jobId, job, token);

    if (!created) {
      return NextResponse.json({ ok: true, enqueued: false, jobId, reason: "already queued" });
    }
    return NextResponse.json({ ok: true, enqueued: true, jobId });
  } catch (err) {
    console.error("[Check-In Badge Webhook] error:", err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Unexpected error" },
      { status: 500 },
    );
  }
}
