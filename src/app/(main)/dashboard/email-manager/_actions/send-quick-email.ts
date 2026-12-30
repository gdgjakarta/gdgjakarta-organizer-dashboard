"use server";

import { z } from "zod";

import { validateEmailRecipients } from "@/lib/email-recipients";
import { convertTemplateToCleanTokens, splitFullName } from "@/lib/events/email-templates";
import { extractApiMessage } from "@/lib/utils";
import { isAuthorizedOrganizerSession } from "@/server/auth-guard";
import { sendEmailWebhookAction } from "@/server/email-template-actions";

import { sendEmailBlast } from "./send-email-blast";

const eventDetailsSchema = z
  .object({
    formattedDate: z.string().optional(),
    formattedTime: z.string().optional(),
    venueName: z.string().optional(),
    venueAddress: z.string().optional(),
    url: z.string().optional(),
    bannerUrl: z.string().optional(),
    descriptionShort: z.string().optional(),
    isVirtual: z.boolean().optional(),
  })
  .optional();

const quickEmailTemplateShape = {
  // A single quick email does not need an event: the composer supports "No event", where the
  // template's own [[EventName]] placeholder (or the "GDG Jakarta Event" fallback) is used instead.
  eventId: z.string().optional().default(""),
  eventTitle: z.string().optional(),
  subject: z.string().min(1, "Subject is required"),
  headerUrl: z.string().optional(),
  body: z.string().min(1, "Email HTML body is required"),
  sessionTitle: z.string().optional(),
  venueGuideUrl: z.string().optional(),
  vehicleTicketUrl: z.string().optional(),
  customEventPlaceholders: z.record(z.string(), z.string()).optional(),
  eventDetails: eventDetailsSchema,
};

const quickEmailSchema = z.object({
  ...quickEmailTemplateShape,
  recipientEmail: z.union([z.string(), z.array(z.string())]).transform((val, ctx) => {
    const res = validateEmailRecipients(val, { required: true, label: "Recipient email" });
    if (!res.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: res.error || "A valid recipient email address is required",
      });
      return z.NEVER;
    }
    return res.formatted;
  }),
  cc: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .nullable()
    .transform((val, ctx) => {
      const res = validateEmailRecipients(val, { required: false, label: "CC" });
      if (!res.valid) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: res.error || "Invalid CC email address" });
        return z.NEVER;
      }
      return res.formatted || undefined;
    }),
  bcc: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .nullable()
    .transform((val, ctx) => {
      const res = validateEmailRecipients(val, { required: false, label: "BCC" });
      if (!res.valid) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: res.error || "Invalid BCC email address" });
        return z.NEVER;
      }
      return res.formatted || undefined;
    }),
  recipientName: z.string().optional(),
  customAttendeePlaceholders: z.record(z.string(), z.string()).optional(),
});

export type QuickEmailInput = z.input<typeof quickEmailSchema>;

type QuickEmailTemplate = z.output<z.ZodObject<typeof quickEmailTemplateShape>>;

const DEFAULT_ATTENDEE_PLACEHOLDERS: Record<string, string> = {
  TicketType: "Confirmed Entry Pass",
  TicketCode: "GDG-JKT-89241",
  AttendeeId: "2793132",
  CheckinStatus: "Confirmed",
  VenueTicketUrl: "https://drive.google.com/file/d/sample-venue-ticket/view",
};

const replaceToken = (input: string, key: string, value: string) => {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return input.replace(new RegExp(`\\[\\[\\s*${escaped}\\s*\\]\\]`, "gi"), value);
};

function resolveRecipientNames(email: string, name?: string) {
  const displayName = (name || "").trim() || email.split("@")[0] || "Attendee";
  const { firstName: parsedFirst, lastName: parsedLast } = splitFullName(displayName);
  return { displayName, firstName: parsedFirst || "Attendee", lastName: parsedLast || parsedFirst || "-" };
}

/** Converts legacy expressions and fills every event-level [[token]]; recipient tokens are left in place. */
function renderEventLevel(data: QuickEmailTemplate) {
  const eventName = data.eventTitle || "GDG Jakarta Event";
  const eventDate = data.eventDetails?.formattedDate || "DATE TBD";
  const eventTime = data.eventDetails?.formattedTime || "";
  const eventVenue =
    data.eventDetails?.venueName || (data.eventDetails?.isVirtual ? "Virtual / Online" : "Jakarta, Indonesia");
  const eventAddress = data.eventDetails?.venueAddress || "";
  const eventUrl = data.eventDetails?.url || "https://gdg.community.dev/gdg-jakarta/";
  const headerBannerUrl =
    data.headerUrl?.trim() ||
    data.eventDetails?.bannerUrl ||
    "https://assets.gdgjakarta.org/gdg-jakarta/email-header/gdg-jakarta-emailheaders-1244x388-blue.png";
  const eventDesc = data.eventDetails?.descriptionShort || "";
  const sessionTitle = data.sessionTitle || "Keynote: Building Production AI Agents with Gemini";
  const eventVenueUrl =
    data.venueGuideUrl ||
    data.customEventPlaceholders?.EventVenueUrl ||
    data.customEventPlaceholders?.VenueGuideUrl ||
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${eventVenue} ${eventAddress}`.trim())}`;
  const vehicleTicketUrl = (data.vehicleTicketUrl ?? data.customEventPlaceholders?.VehicleTicketUrl ?? "").trim();

  const subject = convertTemplateToCleanTokens(data.subject);
  let body = convertTemplateToCleanTokens(data.body);

  // Strip the Vehicle / Parking Pass row from template if vehicleTicketUrl is empty
  if (!vehicleTicketUrl) {
    body = body.replace(
      /<div\s+class=["']detail-row["'][^>]*>\s*<span\s+class=["']detail-icon["'][^>]*>\s*🚗\s*<\/span>[\s\S]*?\[\[\s*VehicleTicketUrl\s*\]\][\s\S]*?<\/div>\s*<\/div>/gi,
      "",
    );
  }

  const replaceEventPlaceholders = (text: string) => {
    let t = text;
    if (data.customEventPlaceholders) {
      for (const [key, val] of Object.entries(data.customEventPlaceholders)) {
        if (val !== undefined && val !== null && val !== "") {
          t = replaceToken(t, key, String(val));
        }
      }
    }
    t = replaceToken(t, "EventName", eventName);
    t = replaceToken(t, "EventDate", eventDate);
    t = replaceToken(t, "EventTime", eventTime);
    t = replaceToken(t, "EventVenue", eventVenue);
    t = replaceToken(t, "EventVenueUrl", eventVenueUrl);
    t = replaceToken(t, "VenueGuideUrl", eventVenueUrl);
    t = replaceToken(t, "EventAddress", eventAddress);
    t = replaceToken(t, "EventUrl", eventUrl);
    t = replaceToken(t, "EventBannerUrl", headerBannerUrl);
    t = replaceToken(t, "EventDescription", eventDesc);
    t = replaceToken(t, "SessionTitle", sessionTitle);
    t = replaceToken(t, "VehicleTicketUrl", vehicleTicketUrl);
    t = replaceToken(
      t,
      "SpeakerHandbookUrl",
      data.customEventPlaceholders?.SpeakerHandbookUrl || "https://gdgjakarta.com/speaker-handbook",
    );
    t = replaceToken(t, "PresenterRole", data.customEventPlaceholders?.PresenterRole || "Speaker");
    return t;
  };

  return { subject: replaceEventPlaceholders(subject), body: replaceEventPlaceholders(body), headerBannerUrl };
}

function buildRecipientTokens(
  email: string,
  name: string | undefined,
  attendeePlaceholders: Record<string, string> | undefined,
): Record<string, string> {
  const { displayName, firstName, lastName } = resolveRecipientNames(email, name);
  const tokens: Record<string, string> = {
    ...DEFAULT_ATTENDEE_PLACEHOLDERS,
    Name: displayName,
    FirstName: firstName,
    LastName: lastName,
    Email: email,
  };
  for (const [key, val] of Object.entries(attendeePlaceholders ?? {})) {
    if (val !== undefined && val !== null && !(key in DEFAULT_ATTENDEE_PLACEHOLDERS && val === "")) {
      tokens[key] = String(val);
    }
  }
  return tokens;
}

export async function sendQuickEmail(input: QuickEmailInput) {
  const parsed = quickEmailSchema.safeParse(input);
  if (!parsed.success) {
    const errorMsg = parsed.error.issues.map((i) => i.message).join(", ");
    return { success: false, error: `Invalid quick email data: ${errorMsg}` };
  }

  const { data } = parsed;

  try {
    const { firstName, lastName, displayName } = resolveRecipientNames(data.recipientEmail, data.recipientName);
    const eventLevel = renderEventLevel(data);
    const tokens = buildRecipientTokens(data.recipientEmail, data.recipientName, data.customAttendeePlaceholders);

    let cleanSubject = eventLevel.subject;
    let cleanBody = eventLevel.body;
    for (const [key, val] of Object.entries(tokens)) {
      cleanSubject = replaceToken(cleanSubject, key, val);
      cleanBody = replaceToken(cleanBody, key, val);
    }

    console.log(
      `[sendQuickEmail] Dispatching single email to ${data.recipientEmail} (${displayName}) via Send Email API...`,
    );

    const result = await sendEmailWebhookAction({
      first_name: firstName,
      last_name: lastName,
      email: data.recipientEmail,
      cc: data.cc,
      bcc: data.bcc,
      subjectEmail: cleanSubject,
      bodyEmail: cleanBody,
    });

    if (!result.success) {
      return {
        success: false,
        error: result.error ?? "Failed to dispatch quick email.",
      };
    }

    return {
      success: true,
      message: `Quick email successfully sent to ${data.recipientEmail}.`,
    };
  } catch (error) {
    console.error("[sendQuickEmail] Exception:", error);
    const cleanError = extractApiMessage(error, "An unexpected error occurred while sending the email.");
    return { success: false, error: cleanError };
  }
}

const quickEmailBulkSchema = z.object({
  ...quickEmailTemplateShape,
  audienceLabel: z.string().optional(),
  recipients: z
    .array(
      z.object({
        email: z.string().email(),
        name: z.string().optional(),
        customAttendeePlaceholders: z.record(z.string(), z.string()).optional(),
      }),
    )
    .min(1, "At least one recipient is required"),
});

export type QuickEmailBulkInput = z.input<typeof quickEmailBulkSchema>;

/**
 * Queues the same quick-email template for many recipients through the throttled Send Bulk Email API.
 * Event tokens are rendered here; per-recipient tokens are sent as row fields and filled by the n8n worker.
 */
export async function queueQuickEmailBulk(input: QuickEmailBulkInput) {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer session required." };
  }
  const parsed = quickEmailBulkSchema.safeParse(input);
  if (!parsed.success) {
    const errorMsg = parsed.error.issues.map((i) => i.message).join(", ");
    return { success: false, error: `Invalid bulk email data: ${errorMsg}` };
  }

  const { data } = parsed;
  const eventLevel = renderEventLevel(data);

  const rows = data.recipients.map((r) => {
    const email = r.email.trim().toLowerCase();
    return { email, tokens: buildRecipientTokens(email, r.name, r.customAttendeePlaceholders) };
  });

  // The worker matches [[Key]] exactly, so normalize spacing/case of every recipient token first.
  const tokenKeys = new Set(rows.flatMap((r) => Object.keys(r.tokens)));
  let subject = eventLevel.subject;
  let body = eventLevel.body;
  for (const key of tokenKeys) {
    subject = replaceToken(subject, key, `[[${key}]]`);
    body = replaceToken(body, key, `[[${key}]]`);
  }

  return sendEmailBlast({
    eventId: data.eventId,
    eventTitle: data.eventTitle,
    recipientSource: "audience",
    audienceType: "dashboard_batch",
    audienceLabel: data.audienceLabel,
    subject,
    headerUrl: eventLevel.headerBannerUrl,
    body,
    recipients: rows.map(({ email, tokens }) => ({
      ...tokens,
      email,
      name: tokens.Name,
      firstName: tokens.FirstName,
      lastName: tokens.LastName,
      ticketType: tokens.TicketType,
      status: tokens.CheckinStatus,
    })),
  });
}
