import { DEFAULT_COMBINED_QUESTIONS } from "@/lib/events/registration-defaults";
import type { CustomQuestion, FirestoreRegistration } from "@/lib/firestore/types";
import { DEFAULT_LABEL_TEMPLATE, renderLabelTemplate } from "@/lib/printers/templates";
import type { PrinterConfig, PrintJob } from "@/lib/printers/types";

/**
 * Pure badge-job builders shared by the browser enqueue path (`checkin-auto-print.ts`) and the server-side
 * check-in webhook (`/api/printers/checkin-badge`).
 *
 * Nothing here may import a `"use client"` module, because the API route imports these functions on the server.
 */

function getAnswerDisplay(
  reg: FirestoreRegistration,
  keys: string[],
  questions?: CustomQuestion[],
  labelKeywords?: string[],
): string {
  if (!reg.answers) return "";
  for (const key of keys) {
    const val = reg.answers[key];
    if (Array.isArray(val) && val.length > 0) return val.join(", ");
    if (typeof val === "string" && val.trim()) return val.trim();
  }
  if (labelKeywords && labelKeywords.length > 0) {
    for (const [qId, val] of Object.entries(reg.answers)) {
      if (qId === "session_id" || qId === "session_title" || qId === "session" || qId === "bevy_user_id") continue;
      const strVal = Array.isArray(val) ? val.join(", ") : typeof val === "string" ? val.trim() : "";
      if (!strVal) continue;
      const customLabel = questions?.find((q) => q.id.toLowerCase() === qId.toLowerCase())?.label ?? "";
      const defaultLabel =
        DEFAULT_COMBINED_QUESTIONS.find((q) => q.id.toLowerCase() === qId.toLowerCase())?.label ?? "";
      const haystack = `${qId} ${customLabel} ${defaultLabel}`.toLowerCase();
      if (labelKeywords.some((kw) => haystack.includes(kw))) {
        return strVal;
      }
    }
  }
  return "";
}

export function getRegistrantOrg(reg: FirestoreRegistration, questions?: CustomQuestion[]): string {
  return getAnswerDisplay(
    reg,
    [
      "company_or_institution",
      "institution",
      "company",
      "organization",
      "university",
      "company_name",
      "institution_name",
      "school",
      "instansi",
      "kampus",
      "perusahaan",
    ],
    questions,
    [
      "institution",
      "company",
      "organization",
      "university",
      "school",
      "employer",
      "instansi",
      "kampus",
      "perusahaan",
      "universitas",
    ],
  );
}

export function getRegistrantRole(reg: FirestoreRegistration, questions?: CustomQuestion[]): string {
  return getAnswerDisplay(
    reg,
    [
      "role_or_title",
      "job_title",
      "current_role",
      "job_role",
      "role",
      "position",
      "occupation",
      "profession",
      "pekerjaan",
      "jabatan",
      "persona_description",
      "title",
    ],
    questions,
    ["role", "title", "position", "occupation", "job", "profession", "pekerjaan", "jabatan"],
  );
}

/** Deterministic id so concurrent callers (browser watcher + server webhook) never enqueue duplicate labels. */
export function buildDeterministicCheckInJobId(eventId: string | number, registrationId: string): string {
  const cleanEvent = String(eventId).replace(/[^a-zA-Z0-9_-]/g, "_");
  const cleanReg = String(registrationId).replace(/[^a-zA-Z0-9_-]/g, "_");
  return `job_${cleanEvent}_${cleanReg}`;
}

/** Per-event `printer_config` wins over the system `system_settings/printer` document, field by field. */
export function resolvePrinterSettings(
  eventConfig?: Partial<PrinterConfig> | null,
  systemConfig?: Partial<PrinterConfig> | null,
) {
  return {
    templateHtml: eventConfig?.template_html || systemConfig?.template_html || DEFAULT_LABEL_TEMPLATE,
    widthMm: eventConfig?.paper_width_mm ?? systemConfig?.paper_width_mm ?? 50,
    heightMm: eventConfig?.paper_height_mm ?? systemConfig?.paper_height_mm ?? 30,
    orientation: eventConfig?.orientation ?? systemConfig?.orientation ?? "landscape",
  };
}

/** True when auto-print should run for this event, honouring `enabled: false` and `auto_print_on_checkin`. */
export function shouldAutoPrintOnCheckIn(
  eventConfig?: Partial<PrinterConfig> | null,
  systemConfig?: Partial<PrinterConfig> | null,
): boolean {
  if (eventConfig && eventConfig.enabled === false) return false;
  if (!eventConfig && systemConfig && systemConfig.enabled === false) return false;
  return eventConfig?.auto_print_on_checkin ?? systemConfig?.auto_print_on_checkin ?? false;
}

export interface BadgeJobFieldsParams {
  eventId: string;
  eventTitle?: string;
  registration: FirestoreRegistration;
  /** The registration's own event `printer_config`. */
  eventConfig?: Partial<PrinterConfig> | null;
  /** `system_settings/printer`. */
  systemConfig?: Partial<PrinterConfig> | null;
  questions?: CustomQuestion[];
  attendeeIdOverride?: string | number | null;
  triggeredBy?: { name?: string; email?: string };
}

export type BadgeJobFields = Omit<PrintJob, "id" | "status" | "created_at">;

/**
 * Builds the exact `print_jobs` payload (including `rendered_html`) for one checked-in attendee.
 * Shared by the browser and the server so both produce identical badges.
 */
export function buildBadgeJobFields({
  eventId,
  eventTitle,
  registration,
  eventConfig,
  systemConfig,
  questions,
  attendeeIdOverride,
  triggeredBy,
}: BadgeJobFieldsParams): BadgeJobFields {
  const { templateHtml, widthMm, heightMm, orientation } = resolvePrinterSettings(eventConfig, systemConfig);

  const finalAttendeeId = attendeeIdOverride || registration.bevy_attendee_id || registration.id;
  const resolvedRole = getRegistrantRole(registration, questions) || "Participant";
  const resolvedCompany = getRegistrantOrg(registration, questions) || "GDG Community";
  const resolvedTicketCode = registration.attendee_code || `#${finalAttendeeId}`;
  const resolvedTicketType =
    registration.ticket_type === "free"
      ? "Free RSVP"
      : registration.ticket_type === "commitment_fee"
        ? "Commitment Fee"
        : registration.ticket_type === "paid" || registration.ticket_price
          ? "Paid Pass"
          : "Paid Pass";
  const resolvedTicketName = registration.ticket_name || registration.ticket_tier || "Regular";
  const qrPayload = `${eventId}:${finalAttendeeId}`;
  const attendeeName = String(
    registration.member_name ||
      registration.answers?.full_name ||
      registration.answers?.["Full Name"] ||
      registration.answers?.Name ||
      registration.member_email ||
      "Attendee",
  );

  const renderedHtml = renderLabelTemplate(templateHtml, {
    name: attendeeName,
    email: registration.member_email || undefined,
    title: resolvedRole,
    company: resolvedCompany,
    ticketType: resolvedTicketType,
    ticketName: resolvedTicketName,
    sessionTrack:
      (registration.answers?.session_title as string) ||
      (registration.answers?.Session as string) ||
      (registration.answers?.session as string) ||
      registration.session_title ||
      undefined,
    eventTitle: eventTitle || `Event #${eventId}`,
    eventId,
    attendeeId: finalAttendeeId,
    ticketCode: resolvedTicketCode,
    attendeeCode: resolvedTicketCode,
    qrPayload,
    answers: registration.answers || {},
  });

  return {
    event_id: String(eventId),
    attendee_id: finalAttendeeId,
    registration_id: registration.id,
    member_name: attendeeName,
    member_title: resolvedRole,
    member_company: resolvedCompany,
    qr_payload: qrPayload,
    rendered_html: renderedHtml,
    paper_width_mm: widthMm,
    paper_height_mm: heightMm,
    orientation,
    job_type: "badge",
    ...(triggeredBy?.name ? { triggered_by_name: triggeredBy.name } : {}),
    ...(triggeredBy?.email ? { triggered_by_email: triggeredBy.email } : {}),
  };
}
