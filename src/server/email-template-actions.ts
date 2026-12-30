"use server";

import { z } from "zod";

import type { BulkEmailRecipient } from "@/app/(main)/dashboard/email-manager/_actions/send-email-blast";
import { sendEmailBlast } from "@/app/(main)/dashboard/email-manager/_actions/send-email-blast";
import { validateEmailRecipients } from "@/lib/email-recipients";
import {
  adjustBodyEmailForApprovedWebhook,
  buildRenderedEmailForAttendee,
  resolveRejectedTemplateKeyForEvent,
  resolveSendEmailWebhookUrl,
  splitFullName,
} from "@/lib/events/email-templates";
import type { EmailTemplateKey, FirestoreEvent } from "@/lib/firestore/types";
import { extractApiMessage } from "@/lib/utils";

import { isAuthorizedOrganizerOrSelfEmail, isAuthorizedOrganizerSession } from "./auth-guard";

const emailListInputSchema = z.union([z.string(), z.array(z.string())]);

const requiredEmailListSchema = emailListInputSchema.transform((val, ctx) => {
  const res = validateEmailRecipients(val, { required: true, label: "Recipient email" });
  if (!res.valid) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: res.error || "Valid recipient email is required" });
    return z.NEVER;
  }
  return res.formatted;
});

const optionalEmailListSchema = emailListInputSchema
  .optional()
  .nullable()
  .transform((val, ctx) => {
    const res = validateEmailRecipients(val, { required: false, label: "Email" });
    if (!res.valid) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: res.error || "Invalid email address" });
      return z.NEVER;
    }
    return res.formatted || undefined;
  });

const sendEmailSchema = z.object({
  first_name: z.string().min(1, "First name is required"),
  last_name: z.string().min(1, "Last name is required"),
  email: requiredEmailListSchema,
  cc: optionalEmailListSchema,
  bcc: optionalEmailListSchema,
  subjectEmail: z.string().min(1, "Email subject is required"),
  bodyEmail: z.string().min(1, "Email body HTML is required"),
});

export type SendEmailInput = z.input<typeof sendEmailSchema>;

const sendInterestEmailSchema = z.object({
  first_name: z.string().min(1, "First name is required"),
  last_name: z.string().optional().default(""),
  email: requiredEmailListSchema,
  cc: optionalEmailListSchema,
  bcc: optionalEmailListSchema,
  subjectEmail: z.string().min(1, "Email subject is required"),
  bodyEmail: z.string().min(1, "Email body HTML is required"),
});

export type SendInterestEmailInput = z.input<typeof sendInterestEmailSchema>;

export interface EmailDispatchResult {
  success: boolean;
  status?: number;
  message?: string;
  error?: string;
  details?: unknown;
}

/**
 * Dispatches an email request to n8n webhook API (api/send-email).
 * Reusable for interest email and rejected templates.
 * Matches:
 * curl -X POST "https://n8n.gdgjakarta.com/webhook/api/send-email" \
 *      -H "Content-Type: application/json" \
 *      -H "x-api-key: YOUR_API_KEY_HERE" \
 *      -d '{
 *        "first_name": "Jane",
 *        "last_name": "Doe",
 *        "email": "jane.doe@example.com",
 *        "subjectEmail": "Update regarding: GDG DevFest Jakarta",
 *        "bodyEmail": "<!DOCTYPE html>..."
 *      }'
 */
export async function sendEmailDirectInternal(data: SendEmailInput): Promise<EmailDispatchResult> {
  const safeData = {
    ...data,
    first_name: data.first_name.trim() || "Attendee",
    last_name: data.last_name.trim() || data.first_name.trim() || "-",
  };

  const parsed = sendEmailSchema.safeParse(safeData);
  if (!parsed.success) {
    const errorMsg = parsed.error.issues.map((i) => i.message).join(", ");
    return { success: false, error: errorMsg };
  }

  const webhookUrl = resolveSendEmailWebhookUrl();
  const apiKey =
    process.env.N8N_WEBHOOK_API_KEY ||
    process.env.EVENT_REGISTRATION_WEBHOOK_API_KEY ||
    process.env.N8N_AUTH_SECRET ||
    "";

  console.log(`[Send Email Webhook] POST ${webhookUrl} to ${parsed.data.email}...`);

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "User-Agent": "GDG-Jakarta-Dashboard/1.0",
    };

    if (apiKey) {
      headers["x-api-key"] = apiKey;
    }

    const payload: Record<string, string> = {
      first_name: parsed.data.first_name,
      last_name: parsed.data.last_name,
      email: parsed.data.email,
      subjectEmail: parsed.data.subjectEmail,
      bodyEmail: parsed.data.bodyEmail,
    };

    if (parsed.data.cc) {
      payload.cc = parsed.data.cc;
    }
    if (parsed.data.bcc) {
      payload.bcc = parsed.data.bcc;
    }

    const response = await fetch(webhookUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const responseText = await response.text();
    let responseJson: unknown = null;
    try {
      responseJson = JSON.parse(responseText);
    } catch {
      // Non-JSON response
    }

    const bodyData = (Array.isArray(responseJson) ? responseJson[0] : responseJson) as
      | Record<string, unknown>
      | null
      | undefined;

    const hasStatusFalse =
      bodyData &&
      (bodyData.status === false ||
        bodyData.status === "false" ||
        bodyData.status === "error" ||
        bodyData.status === "failed" ||
        bodyData.success === false);

    if (!response.ok || hasStatusFalse) {
      console.error(`[Send Email Webhook] Error response (HTTP ${response.status}):`, responseText.slice(0, 500));

      const errorMessage = extractApiMessage(
        responseJson || responseText,
        `Email service returned HTTP status ${response.status}.`,
      );

      return {
        success: false,
        status: response.status,
        error: errorMessage,
        details: responseJson || responseText,
      };
    }

    console.log(`[Send Email Webhook] Succeeded for ${parsed.data.email}:`, responseText.slice(0, 200));

    const cleanSuccessMessage = extractApiMessage(responseJson || responseText, "Email sent successfully.");

    return {
      success: true,
      status: response.status,
      message: cleanSuccessMessage,
      details: responseJson,
    };
  } catch (error) {
    const isAbort = error instanceof Error && error.name === "AbortError";
    const errorMessage = isAbort
      ? "Webhook request timed out after 15 seconds."
      : extractApiMessage(error, "Failed to connect to email webhook service.");

    console.error("[Send Email Webhook] Exception:", errorMessage);

    return {
      success: false,
      error: errorMessage,
      details: error,
    };
  }
}

export async function sendEmailWebhookAction(data: SendEmailInput): Promise<EmailDispatchResult> {
  const toCheck = validateEmailRecipients(data.email, { required: true, label: "Recipient email" });
  const ccCheck = validateEmailRecipients(data.cc, { required: false, label: "CC" });
  const bccCheck = validateEmailRecipients(data.bcc, { required: false, label: "BCC" });

  // Non-organizers may only send to their own single email address without CC/BCC
  const requiresOrganizer = toCheck.emails.length !== 1 || ccCheck.emails.length > 0 || bccCheck.emails.length > 0;
  const authorized = requiresOrganizer
    ? await isAuthorizedOrganizerSession()
    : await isAuthorizedOrganizerOrSelfEmail(toCheck.emails[0]);

  if (!authorized) {
    return { success: false, error: "Unauthorized: Organizer session required." };
  }
  return sendEmailDirectInternal(data);
}

/**
 * Dispatches an interest email request to n8n webhook API.
 * Delegates to reusable sendEmailWebhookAction with guaranteed non-empty fields.
 */
export async function sendInterestEmailWebhookAction(data: SendInterestEmailInput): Promise<EmailDispatchResult> {
  const safeLastName = data.last_name?.trim() ? data.last_name.trim() : data.first_name.trim() || "-";
  return sendEmailWebhookAction({
    first_name: data.first_name.trim(),
    last_name: safeLastName,
    email: data.email,
    cc: data.cc,
    bcc: data.bcc,
    subjectEmail: data.subjectEmail,
    bodyEmail: data.bodyEmail,
  });
}

const sendTemplateEmailRequestSchema = z.object({
  eventId: z.string().min(1),
  recipientEmail: requiredEmailListSchema,
  cc: optionalEmailListSchema,
  bcc: optionalEmailListSchema,
  recipientName: z.string().min(1, "Recipient name is required"),
  subjectEmail: z.string().min(1, "Subject is required"),
  bodyEmail: z.string().min(1, "Body HTML is required"),
  templateKey: z.string().min(1),
  eventName: z.string().optional(),
  headerEmailUrl: z.string().optional(),
  actionButtonUrl: z.string().optional(),
  bevyEventId: z.string().optional(),
  bevyChapterId: z.string().optional(),
  sessionName: z.string().optional(),
  sessionCapacity: z.number().optional(),
  sessionTime: z.string().optional(),
  checkinDeadline: z.string().optional(),
  overrideSessionTime: z.string().optional(),
  overrideCheckinDeadline: z.string().optional(),
});

export type SendTemplateEmailRequestInput = z.input<typeof sendTemplateEmailRequestSchema>;

/**
 * Server Action: Dispatches constructed template email directly via request.
 * If template is 'interest' or any 'rejected_*', dispatches to /send-email.
 * Otherwise dispatches to /add-bevy-attendee or general webhook with subjectEmail and bodyEmail.
 */
export async function sendTemplateEmailRequestAction(
  data: SendTemplateEmailRequestInput,
): Promise<EmailDispatchResult> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer session required." };
  }
  const parsed = sendTemplateEmailRequestSchema.safeParse(data);
  if (!parsed.success) {
    const errorMsg = parsed.error.issues.map((i) => i.message).join(", ");
    return { success: false, error: errorMsg };
  }

  const { firstName, lastName } = splitFullName(parsed.data.recipientName);
  const safeFirstName = firstName || "Attendee";
  const safeLastName = lastName || firstName || "-";

  // If this is the registration interest, waitlisted, cancelled (by organizer or attendee), or any rejected template, use the reusable /send-email endpoint
  if (
    parsed.data.templateKey === "interest" ||
    parsed.data.templateKey === "waitlisted" ||
    parsed.data.templateKey === "paid_waitlisted" ||
    parsed.data.templateKey === "cancelled" ||
    parsed.data.templateKey === "cancelled_attendee" ||
    parsed.data.templateKey === "speaker_thank_you" ||
    parsed.data.templateKey.startsWith("rejected")
  ) {
    return await sendEmailWebhookAction({
      first_name: safeFirstName,
      last_name: safeLastName,
      email: parsed.data.recipientEmail,
      cc: parsed.data.cc,
      bcc: parsed.data.bcc,
      subjectEmail: parsed.data.subjectEmail,
      bodyEmail: parsed.data.bodyEmail,
    });
  }

  // For accepted or other templates, dispatch to add bevy attendee webhook API
  const base = (process.env.N8N_WEBHOOK_BASE_URL ?? "https://n8n.gdgjakarta.com").trim().replace(/\/+$/, "");
  const targetUrl = `${base}/webhook/api/add-bevy-attendee`;
  const apiKey =
    process.env.N8N_WEBHOOK_API_KEY ||
    process.env.EVENT_REGISTRATION_WEBHOOK_API_KEY ||
    process.env.N8N_AUTH_SECRET ||
    "";

  console.log(
    `[Send Template Email] POST ${targetUrl} (${parsed.data.templateKey}) to ${parsed.data.recipientEmail}...`,
  );

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "User-Agent": "GDG-Jakarta-Dashboard/1.0",
    };

    if (apiKey) {
      headers["x-api-key"] = apiKey;
    }

    const sessionName = parsed.data.sessionName || "Main Event";
    const sessionCapacity = parsed.data.sessionCapacity || 100;
    const bodyEmailToSend =
      parsed.data.templateKey === "accepted"
        ? adjustBodyEmailForApprovedWebhook(parsed.data.bodyEmail)
        : parsed.data.bodyEmail;

    const sessionTimeToSend =
      parsed.data.overrideSessionTime && parsed.data.overrideSessionTime.trim() !== ""
        ? parsed.data.overrideSessionTime.trim()
        : parsed.data.sessionTime;

    const checkinDeadlineToSend =
      parsed.data.overrideCheckinDeadline && parsed.data.overrideCheckinDeadline.trim() !== ""
        ? parsed.data.overrideCheckinDeadline.trim()
        : parsed.data.checkinDeadline;

    const payload = {
      email: parsed.data.recipientEmail,
      fullName: parsed.data.recipientName,
      status: parsed.data.templateKey === "accepted" ? "approved" : "rejected",
      bevyEventId: parsed.data.bevyEventId || parsed.data.eventId,
      bevyChapterId: parsed.data.bevyChapterId || process.env.BEVY_CHAPTER_ID || "642",
      sessionName,
      sessionCapacity,
      sessionTime: sessionTimeToSend,
      bevySessionTime: sessionTimeToSend,
      checkinDeadline: checkinDeadlineToSend,
      bevyCheckinDeadline: checkinDeadlineToSend,
      overrideSessionTime: parsed.data.overrideSessionTime,
      overrideCheckinDeadline: parsed.data.overrideCheckinDeadline,
      subjectEmail: parsed.data.subjectEmail,
      bodyEmail: bodyEmailToSend,
      // Optional backwards-compatible fields
      first_name: firstName,
      last_name: lastName,
      session: sessionName,
      eventName: parsed.data.eventName || "GDG Jakarta Event",
      eventHeaderEmailUrl:
        parsed.data.headerEmailUrl ||
        "https://assets.gdgjakarta.org/gdg-jakarta/email-header/gdg-jakarta-emailheaders-1244x388-blue.png",
      actionButtonUrl: parsed.data.actionButtonUrl || "https://gdg.community.dev/gdg-jakarta",
      templateKey: parsed.data.templateKey,
    };

    const response = await fetch(targetUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const responseText = await response.text();
    let responseJson: unknown = null;
    try {
      responseJson = JSON.parse(responseText);
    } catch {
      // Non-JSON response
    }

    if (!response.ok) {
      console.error(`[Send Template Email] Error response (HTTP ${response.status}):`, responseText.slice(0, 500));
      const cleanError = extractApiMessage(
        responseJson || responseText,
        `Webhook service returned HTTP status ${response.status}.`,
      );
      return {
        success: false,
        status: response.status,
        error: cleanError,
        details: responseJson || responseText,
      };
    }

    const cleanSuccess = extractApiMessage(
      responseJson || responseText,
      `Email request for "${parsed.data.recipientName}" dispatched successfully.`,
    );

    return {
      success: true,
      status: response.status,
      message: cleanSuccess,
      details: responseJson,
    };
  } catch (error) {
    const isAbort = error instanceof Error && error.name === "AbortError";
    const errorMessage = isAbort
      ? "Webhook request timed out after 15 seconds."
      : extractApiMessage(error, "Failed to connect to email webhook service.");

    console.error("[Send Template Email] Exception:", errorMessage);
    return {
      success: false,
      error: errorMessage,
      details: error,
    };
  }
}

export interface RejectAttendeeInput {
  registrationId: string;
  eventId: string;
  attendeeName: string;
  attendeeEmail: string;
  previousStatus?: string;
  isPaid?: boolean;
  invoiceNumber?: string;
  paidAmount?: string;
  sessionName?: string;
  reviewer?: {
    id?: string;
    name?: string;
    email?: string;
  };
  eventData?: FirestoreEvent;
}

export interface RejectAttendeeResult extends EmailDispatchResult {
  templateKey?: string;
}

/**
 * Server Action: Rejects an attendee and automatically sends the appropriate regret email via n8n send-email webhook.
 * Validates previous waitlist/paid state or event type:
 * - Paid waitlisted / paid attendee -> uses "rejected_paid_waitlisted" template
 * - Unpaid waitlisted attendee -> uses "rejected_waitlisted" template
 * - Hybrid event -> uses "rejected_hybrid" template
 * - Virtual event -> uses "rejected_virtual" template
 * - In-Person event -> uses "rejected_non_hybrid" template
 */
export async function rejectAttendeeAction(input: RejectAttendeeInput): Promise<RejectAttendeeResult> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer session required." };
  }
  try {
    let event: FirestoreEvent | Partial<FirestoreEvent> | undefined = input.eventData;
    if (!event) {
      const { getBevyEventById } = await import("@/lib/bevy/client");
      const fetched = await getBevyEventById(input.eventId);
      if (!fetched) {
        return { success: false, error: "Event not found." };
      }
      event = {
        id: String(fetched.id),
        title: fetched.title,
        status: (fetched.status as FirestoreEvent["status"]) ?? "Published",
        start_date: fetched.start_date ?? "",
        end_date: fetched.end_date ?? "",
        requires_approval: false,
        total_registrations: 0,
        total_approved: 0,
        total_checked_in: 0,
        banner_url: fetched.picture?.url,
        picture_url: fetched.picture?.url,
        created_at: "",
        updated_at: "",
        audience_type: fetched.audience_type,
        is_virtual: Boolean(fetched.is_virtual),
        event_type_title: fetched.event_type_title,
        venue: fetched.venue as FirestoreEvent["venue"],
        url: fetched.url,
        static_url: fetched.static_url,
      };
    }

    if (!event) {
      return { success: false, error: "Event not found." };
    }

    let templateKey: EmailTemplateKey;
    if (input.previousStatus === "paid_waitlisted" || input.isPaid) {
      templateKey = "rejected_paid_waitlisted";
    } else if (input.previousStatus === "waitlisted") {
      templateKey = "rejected_waitlisted";
    } else {
      templateKey = resolveRejectedTemplateKeyForEvent(event);
    }

    const rendered = buildRenderedEmailForAttendee({
      templateKey,
      attendee: {
        name: input.attendeeName,
        email: input.attendeeEmail,
      },
      event,
      invoiceNumber: input.invoiceNumber,
      paidAmount: input.paidAmount,
      sessionName: input.sessionName,
    });

    // 1. Dispatch rejection email to reusable n8n /send-email endpoint
    const emailResult = await sendEmailWebhookAction({
      first_name: rendered.firstName,
      last_name: rendered.lastName,
      email: input.attendeeEmail,
      subjectEmail: rendered.subjectEmail,
      bodyEmail: rendered.bodyEmail,
    });

    if (!emailResult.success) {
      console.error(`[Reject Attendee] Email dispatch failed for ${input.attendeeEmail}:`, emailResult.error);
      return {
        ...emailResult,
        templateKey,
      };
    }

    let friendlyTypeName = "In-Person";
    if (templateKey === "rejected_paid_waitlisted") {
      friendlyTypeName = "Rejected Paid Waitlisted";
    } else if (templateKey === "rejected_waitlisted") {
      friendlyTypeName = "Rejected Waitlisted";
    } else if (templateKey === "rejected_hybrid") {
      friendlyTypeName = "Hybrid";
    } else if (templateKey === "rejected_virtual") {
      friendlyTypeName = "Virtual";
    }

    return {
      success: true,
      status: emailResult.status,
      templateKey,
      message: `Applicant rejected and ${friendlyTypeName} regret email sent.`,
      details: emailResult.details,
    };
  } catch (err) {
    console.error("[Reject Attendee] Exception:", err);
    const errorMsg = extractApiMessage(err, "Failed to reject applicant.");
    return {
      success: false,
      error: errorMsg,
      details: err,
    };
  }
}

export interface ResendInterestEmailInput {
  registrationId: string;
  eventId: string;
  attendeeName: string;
  attendeeEmail: string;
  eventData?: FirestoreEvent;
}

/**
 * Server Action: Resends the interest email for an attendee whose status is pending review.
 * Dispatches via reusable n8n /send-email webhook.
 */
export async function resendInterestEmailAction(input: ResendInterestEmailInput): Promise<EmailDispatchResult> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer session required." };
  }
  try {
    let event: FirestoreEvent | Partial<FirestoreEvent> | undefined = input.eventData;
    if (!event) {
      const { getBevyEventById } = await import("@/lib/bevy/client");
      const fetched = await getBevyEventById(input.eventId);
      if (!fetched) {
        return { success: false, error: "Event not found." };
      }
      event = {
        id: String(fetched.id),
        title: fetched.title,
        status: (fetched.status as FirestoreEvent["status"]) ?? "Published",
        start_date: fetched.start_date ?? "",
        end_date: fetched.end_date ?? "",
        requires_approval: false,
        total_registrations: 0,
        total_approved: 0,
        total_checked_in: 0,
        banner_url: fetched.picture?.url,
        picture_url: fetched.picture?.url,
        created_at: "",
        updated_at: "",
        audience_type: fetched.audience_type,
        is_virtual: Boolean(fetched.is_virtual),
        event_type_title: fetched.event_type_title,
        venue: fetched.venue as FirestoreEvent["venue"],
        url: fetched.url,
        static_url: fetched.static_url,
      };
    }

    if (!event) {
      return { success: false, error: "Event not found." };
    }

    const rendered = buildRenderedEmailForAttendee({
      templateKey: "interest",
      attendee: {
        name: input.attendeeName,
        email: input.attendeeEmail,
      },
      event,
    });

    const emailResult = await sendEmailWebhookAction({
      first_name: rendered.firstName,
      last_name: rendered.lastName,
      email: input.attendeeEmail,
      subjectEmail: rendered.subjectEmail,
      bodyEmail: rendered.bodyEmail,
    });

    if (!emailResult.success) {
      console.error(`[Resend Interest Email] Failed for ${input.attendeeEmail}:`, emailResult.error);
      return emailResult;
    }

    return {
      success: true,
      status: emailResult.status,
      message: `Interest email successfully resent to ${input.attendeeName} (${input.attendeeEmail}).`,
      details: emailResult.details,
    };
  } catch (err) {
    console.error("[Resend Interest Email] Exception:", err);
    const errorMsg = extractApiMessage(err, "Failed to resend interest email.");
    return {
      success: false,
      error: errorMsg,
      details: err,
    };
  }
}

export interface CancelAttendeeEmailInput {
  registrationId: string;
  eventId: string;
  attendeeName: string;
  attendeeEmail: string;
  cancellationReason?: string;
  reviewer?: {
    id?: string;
    name?: string;
    email?: string;
  };
  eventData?: FirestoreEvent;
}

export interface CancelAttendeeEmailResult extends EmailDispatchResult {
  templateKey?: string;
}

/**
 * Server Action: Sends the registration cancellation email notification via n8n send-email webhook.
 * Informs the attendee:
 * "your registration has been cancelled by organizer and you has been remove from the event. if you change your mind, you need to re-register again"
 */
export async function sendCancelAttendeeEmailAction(
  input: CancelAttendeeEmailInput,
): Promise<CancelAttendeeEmailResult> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer session required." };
  }
  const cleanReason = (input.cancellationReason || "").trim();
  if (!cleanReason) {
    return { success: false, error: "Cancellation reason is required." };
  }
  try {
    let event: FirestoreEvent | Partial<FirestoreEvent> | undefined = input.eventData;
    if (!event) {
      const { getBevyEventById } = await import("@/lib/bevy/client");
      const fetched = await getBevyEventById(input.eventId);
      if (!fetched) {
        return { success: false, error: "Event not found." };
      }
      event = {
        id: String(fetched.id),
        title: fetched.title,
        status: (fetched.status as FirestoreEvent["status"]) ?? "Published",
        start_date: fetched.start_date ?? "",
        end_date: fetched.end_date ?? "",
        requires_approval: false,
        total_registrations: 0,
        total_approved: 0,
        total_checked_in: 0,
        banner_url: fetched.picture?.url,
        picture_url: fetched.picture?.url,
        created_at: "",
        updated_at: "",
        audience_type: fetched.audience_type,
        is_virtual: Boolean(fetched.is_virtual),
        event_type_title: fetched.event_type_title,
        venue: fetched.venue as FirestoreEvent["venue"],
        url: fetched.url,
        static_url: fetched.static_url,
      };
    }

    if (!event) {
      return { success: false, error: "Event not found." };
    }

    const templateKey = "cancelled";
    const rendered = buildRenderedEmailForAttendee({
      templateKey,
      attendee: {
        name: input.attendeeName,
        email: input.attendeeEmail,
      },
      event,
      cancellationReason: cleanReason,
    });

    const emailResult = await sendEmailWebhookAction({
      first_name: rendered.firstName,
      last_name: rendered.lastName,
      email: input.attendeeEmail,
      subjectEmail: rendered.subjectEmail,
      bodyEmail: rendered.bodyEmail,
    });

    if (!emailResult.success) {
      console.error(`[Cancel Attendee Email] Failed for ${input.attendeeEmail}:`, emailResult.error);
      return {
        ...emailResult,
        templateKey,
      };
    }

    return {
      success: true,
      status: emailResult.status,
      templateKey,
      message: `Cancellation notification sent to ${input.attendeeName} (${input.attendeeEmail}).`,
      details: emailResult.details,
    };
  } catch (err) {
    console.error("[Cancel Attendee Email] Exception:", err);
    const errorMsg = extractApiMessage(err, "Failed to send cancellation email.");
    return {
      success: false,
      error: errorMsg,
      details: err,
    };
  }
}

/**
 * Server Action: Sends the attendee self-service registration cancellation email notification via n8n send-email webhook.
 * Informs the attendee:
 * "your registration has been canceled and your registration will be removed from the event. if you change your mind, you need to reregister again"
 */
export async function sendAttendeeCancelEmailAction(
  input: CancelAttendeeEmailInput,
): Promise<CancelAttendeeEmailResult> {
  if (!(await isAuthorizedOrganizerOrSelfEmail(input.attendeeEmail))) {
    return { success: false, error: "Unauthorized: Organizer session required." };
  }
  try {
    let event: FirestoreEvent | Partial<FirestoreEvent> | undefined = input.eventData;
    if (!event) {
      const { getBevyEventById } = await import("@/lib/bevy/client");
      const fetched = await getBevyEventById(input.eventId);
      if (!fetched) {
        return { success: false, error: "Event not found." };
      }
      event = {
        id: String(fetched.id),
        title: fetched.title,
        status: (fetched.status as FirestoreEvent["status"]) ?? "Published",
        start_date: fetched.start_date ?? "",
        end_date: fetched.end_date ?? "",
        requires_approval: false,
        total_registrations: 0,
        total_approved: 0,
        total_checked_in: 0,
        banner_url: fetched.picture?.url,
        picture_url: fetched.picture?.url,
        created_at: "",
        updated_at: "",
        audience_type: fetched.audience_type,
        is_virtual: Boolean(fetched.is_virtual),
        event_type_title: fetched.event_type_title,
        venue: fetched.venue as FirestoreEvent["venue"],
        url: fetched.url,
        static_url: fetched.static_url,
      };
    }

    if (!event) {
      return { success: false, error: "Event not found." };
    }

    const templateKey = "cancelled_attendee";
    const rendered = buildRenderedEmailForAttendee({
      templateKey,
      attendee: {
        name: input.attendeeName,
        email: input.attendeeEmail,
      },
      event,
    });

    const emailResult = await sendEmailWebhookAction({
      first_name: rendered.firstName,
      last_name: rendered.lastName,
      email: input.attendeeEmail,
      subjectEmail: rendered.subjectEmail,
      bodyEmail: rendered.bodyEmail,
    });

    if (!emailResult.success) {
      console.error(`[Attendee Cancel Email] Failed for ${input.attendeeEmail}:`, emailResult.error);
      return {
        ...emailResult,
        templateKey,
      };
    }

    return {
      success: true,
      status: emailResult.status,
      templateKey,
      message: `Cancellation confirmation sent to ${input.attendeeName} (${input.attendeeEmail}).`,
      details: emailResult.details,
    };
  } catch (err) {
    console.error("[Attendee Cancel Email] Exception:", err);
    const errorMsg = extractApiMessage(err, "Failed to send cancellation confirmation email.");
    return {
      success: false,
      error: errorMsg,
      details: err,
    };
  }
}

export interface WaitlistAttendeeEmailInput {
  registrationId: string;
  eventId: string;
  attendeeName: string;
  attendeeEmail: string;
  reviewer?: {
    id?: string;
    name?: string;
    email?: string;
  };
  eventData?: FirestoreEvent;
}

export interface WaitlistAttendeeEmailResult extends EmailDispatchResult {
  templateKey?: string;
}

/**
 * Server Action: Sends the waitlist notification email via n8n send-email webhook.
 * Informs the attendee:
 * "your registration has been placed on the official event waitlist. You will be notified if a seat opens up."
 */
export async function sendWaitlistAttendeeEmailAction(
  input: WaitlistAttendeeEmailInput,
): Promise<WaitlistAttendeeEmailResult> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer session required." };
  }
  try {
    let event: FirestoreEvent | Partial<FirestoreEvent> | undefined = input.eventData;
    if (!event) {
      const { getBevyEventById } = await import("@/lib/bevy/client");
      const fetched = await getBevyEventById(input.eventId);
      if (!fetched) {
        return { success: false, error: "Event not found." };
      }
      event = {
        id: String(fetched.id),
        title: fetched.title,
        status: (fetched.status as FirestoreEvent["status"]) ?? "Published",
        start_date: fetched.start_date ?? "",
        end_date: fetched.end_date ?? "",
        requires_approval: false,
        total_registrations: 0,
        total_approved: 0,
        total_checked_in: 0,
        banner_url: fetched.picture?.url,
        picture_url: fetched.picture?.url,
        created_at: "",
        updated_at: "",
        audience_type: fetched.audience_type,
        is_virtual: Boolean(fetched.is_virtual),
        event_type_title: fetched.event_type_title,
        venue: fetched.venue as FirestoreEvent["venue"],
        url: fetched.url,
        static_url: fetched.static_url,
      };
    }

    if (!event) {
      return { success: false, error: "Event not found." };
    }

    const templateKey = "waitlisted";
    const rendered = buildRenderedEmailForAttendee({
      templateKey,
      attendee: {
        name: input.attendeeName,
        email: input.attendeeEmail,
      },
      event,
    });

    const emailResult = await sendEmailWebhookAction({
      first_name: rendered.firstName,
      last_name: rendered.lastName,
      email: input.attendeeEmail,
      subjectEmail: rendered.subjectEmail,
      bodyEmail: rendered.bodyEmail,
    });

    if (!emailResult.success) {
      console.error(`[Waitlist Attendee Email] Failed for ${input.attendeeEmail}:`, emailResult.error);
      return {
        ...emailResult,
        templateKey,
      };
    }

    return {
      success: true,
      status: emailResult.status,
      templateKey,
      message: `Waitlist notification sent to ${input.attendeeName} (${input.attendeeEmail}).`,
      details: emailResult.details,
    };
  } catch (err) {
    console.error("[Waitlist Attendee Email] Exception:", err);
    const errorMsg = extractApiMessage(err, "Failed to send waitlist email.");
    return {
      success: false,
      error: errorMsg,
      details: err,
    };
  }
}

export interface PaidWaitlistAttendeeEmailInput {
  registrationId: string;
  eventId: string;
  attendeeName: string;
  attendeeEmail: string;
  reviewer?: {
    id?: string;
    name?: string;
    email?: string;
  };
  eventData?: FirestoreEvent;
  invoiceNumber?: string;
  paidAmount?: number;
  sessionName?: string;
}

export interface PaidWaitlistAttendeeEmailResult extends EmailDispatchResult {
  templateKey?: string;
}

/**
 * Server Action: Sends the paid waitlist notification email via n8n send-email webhook.
 * Informs the attendee:
 * "payment has been received, but session capacity reached max. You are on the Paid Priority Waitlist"
 */
export async function sendPaidWaitlistAttendeeEmailAction(
  input: PaidWaitlistAttendeeEmailInput,
): Promise<PaidWaitlistAttendeeEmailResult> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer session required." };
  }
  try {
    let event: FirestoreEvent | Partial<FirestoreEvent> | undefined = input.eventData;
    if (!event) {
      const { getBevyEventById } = await import("@/lib/bevy/client");
      const fetched = await getBevyEventById(input.eventId);
      if (!fetched) {
        return { success: false, error: "Event not found." };
      }
      event = {
        id: String(fetched.id),
        title: fetched.title,
        status: (fetched.status as FirestoreEvent["status"]) ?? "Published",
        start_date: fetched.start_date ?? "",
        end_date: fetched.end_date ?? "",
        requires_approval: false,
        total_registrations: 0,
        total_approved: 0,
        total_checked_in: 0,
        banner_url: fetched.picture?.url,
        picture_url: fetched.picture?.url,
        created_at: "",
        updated_at: "",
        audience_type: fetched.audience_type,
        is_virtual: Boolean(fetched.is_virtual),
        event_type_title: fetched.event_type_title,
        venue: fetched.venue as FirestoreEvent["venue"],
        url: fetched.url,
        static_url: fetched.static_url,
      };
    }

    if (!event) {
      return { success: false, error: "Event not found." };
    }

    const templateKey = "paid_waitlisted";
    const rendered = buildRenderedEmailForAttendee({
      templateKey,
      attendee: {
        name: input.attendeeName,
        email: input.attendeeEmail,
      },
      event,
    });

    let bodyEmail = rendered.bodyEmail;
    if (input.invoiceNumber) {
      bodyEmail = bodyEmail.replaceAll("{{ invoice_number }}", input.invoiceNumber);
    }
    if (typeof input.paidAmount === "number") {
      bodyEmail = bodyEmail.replaceAll("{{ paid_amount }}", `Rp ${input.paidAmount.toLocaleString("id-ID")}`);
    }
    if (input.sessionName) {
      bodyEmail = bodyEmail.replaceAll("{{ session_name }}", input.sessionName);
    }

    const emailResult = await sendEmailWebhookAction({
      first_name: rendered.firstName,
      last_name: rendered.lastName,
      email: input.attendeeEmail,
      subjectEmail: rendered.subjectEmail,
      bodyEmail,
    });

    if (!emailResult.success) {
      console.error(`[Paid Waitlist Attendee Email] Failed for ${input.attendeeEmail}:`, emailResult.error);
      return {
        ...emailResult,
        templateKey,
      };
    }

    return {
      success: true,
      status: emailResult.status,
      templateKey,
      message: `Paid waitlist notification sent to ${input.attendeeName} (${input.attendeeEmail}).`,
      details: emailResult.details,
    };
  } catch (err) {
    console.error("[Paid Waitlist Attendee Email] Exception:", err);
    const errorMsg = extractApiMessage(err, "Failed to send paid waitlist email.");
    return {
      success: false,
      error: errorMsg,
      details: err,
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Bulk attendee notices (queued through the Send Bulk Email API)             */
/* -------------------------------------------------------------------------- */

export type AttendeeNoticeKind = "rejected" | "waitlisted" | "cancelled" | "interest";

const bulkNoticeRecipientSchema = z.object({
  registrationId: z.string().optional(),
  name: z.string().min(1, "Recipient name is required"),
  email: z.string().email("Valid recipient email is required"),
  isPaid: z.boolean().optional(),
  previousStatus: z.string().optional(),
  invoiceNumber: z.string().optional(),
  paidAmount: z.string().optional(),
  sessionName: z.string().optional(),
});

const bulkNoticeSchema = z.object({
  eventId: z.string().min(1, "Event is required"),
  kind: z.enum(["rejected", "waitlisted", "cancelled", "interest"]),
  recipients: z.array(bulkNoticeRecipientSchema).min(1, "At least one recipient is required"),
  cancellationReason: z.string().optional(),
});

export type BulkNoticeRecipient = z.input<typeof bulkNoticeRecipientSchema>;

export interface QueueAttendeeNoticeBlastInput {
  eventId: string;
  kind: AttendeeNoticeKind;
  recipients: BulkNoticeRecipient[];
  cancellationReason?: string;
  eventData?: FirestoreEvent;
}

export interface QueueAttendeeNoticeBlastResult extends EmailDispatchResult {
  campaignIds?: string[];
  queuedRecipients?: number;
  templateKeys?: string[];
}

/**
 * Sentinels substituted for the attendee identity while rendering one template for the whole batch.
 * They are swapped back into [[token]]s so the bulk worker can personalise each recipient.
 */
const BULK_SENTINELS = {
  name: "__GDG_BULK_NAME_7c41__",
  email: "__GDG_BULK_EMAIL_7c41__",
  invoiceNumber: "__GDG_BULK_INVOICE_7c41__",
  paidAmount: "__GDG_BULK_PAID_7c41__",
  sessionName: "__GDG_BULK_SESSION_7c41__",
  cancellationReason: "__GDG_BULK_REASON_7c41__",
} as const;

const BULK_TOKENS = {
  name: "[[Name]]",
  email: "[[Email]]",
  invoiceNumber: "[[InvoiceNumber]]",
  paidAmount: "[[PaidAmount]]",
  sessionName: "[[SessionName]]",
  cancellationReason: "[[CancellationReason]]",
} as const;

async function resolveEventRecord(
  eventId: string,
  eventData?: FirestoreEvent,
): Promise<Partial<FirestoreEvent> | null> {
  if (eventData) return eventData;
  const { getBevyEventById } = await import("@/lib/bevy/client");
  const fetched = await getBevyEventById(eventId);
  if (!fetched) return null;
  return {
    id: String(fetched.id),
    title: fetched.title,
    status: (fetched.status as FirestoreEvent["status"]) ?? "Published",
    start_date: fetched.start_date ?? "",
    end_date: fetched.end_date ?? "",
    requires_approval: false,
    total_registrations: 0,
    total_approved: 0,
    total_checked_in: 0,
    banner_url: fetched.picture?.url,
    picture_url: fetched.picture?.url,
    created_at: "",
    updated_at: "",
    audience_type: fetched.audience_type,
    is_virtual: Boolean(fetched.is_virtual),
    event_type_title: fetched.event_type_title,
    venue: fetched.venue as FirestoreEvent["venue"],
    url: fetched.url,
    static_url: fetched.static_url,
  };
}

/** Renders the notice once with sentinels, then turns every sentinel back into a worker token. */
function renderBulkNoticeTemplate(
  templateKey: EmailTemplateKey,
  event: Partial<FirestoreEvent>,
  options: { withCancellationReason?: boolean } = {},
): { subject: string; body: string } {
  const rendered = buildRenderedEmailForAttendee({
    templateKey,
    attendee: { name: BULK_SENTINELS.name, email: BULK_SENTINELS.email },
    event,
    invoiceNumber: BULK_SENTINELS.invoiceNumber,
    paidAmount: BULK_SENTINELS.paidAmount,
    sessionName: BULK_SENTINELS.sessionName,
    cancellationReason: options.withCancellationReason ? BULK_SENTINELS.cancellationReason : undefined,
  });

  const tokenize = (input: string) => {
    let output = input;
    for (const key of Object.keys(BULK_SENTINELS) as (keyof typeof BULK_SENTINELS)[]) {
      output = output.split(BULK_SENTINELS[key]).join(BULK_TOKENS[key]);
    }
    return output;
  };

  return { subject: tokenize(rendered.subjectEmail), body: tokenize(rendered.bodyEmail) };
}

function resolveNoticeTemplateKey(
  kind: AttendeeNoticeKind,
  recipient: z.output<typeof bulkNoticeRecipientSchema>,
  event: Partial<FirestoreEvent>,
): EmailTemplateKey {
  if (kind === "rejected") {
    if (recipient.previousStatus === "paid_waitlisted" || recipient.isPaid) return "rejected_paid_waitlisted";
    if (recipient.previousStatus === "waitlisted") return "rejected_waitlisted";
    return resolveRejectedTemplateKeyForEvent(event);
  }
  if (kind === "waitlisted") return "waitlisted";
  if (kind === "cancelled") return "cancelled";
  return "interest";
}

const NOTICE_AUDIENCE_LABELS: Record<AttendeeNoticeKind, string> = {
  rejected: "Rejected applicants",
  waitlisted: "Waitlisted applicants",
  cancelled: "Cancelled registrations",
  interest: "Pending review reminders",
};

/**
 * Server Action: queues a batch of attendee notices (reject / waitlist / cancel / interest) through the
 * throttled Send Bulk Email API instead of firing one Send Email API request per recipient.
 * Recipients are grouped by template key so each group keeps its own subject and body.
 */
export async function queueAttendeeNoticeBlastAction(
  input: QueueAttendeeNoticeBlastInput,
): Promise<QueueAttendeeNoticeBlastResult> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer session required." };
  }

  const parsed = bulkNoticeSchema.safeParse(input);
  if (!parsed.success) {
    const errorMsg = parsed.error.issues.map((i) => i.message).join(", ");
    return { success: false, error: `Invalid bulk notice data: ${errorMsg}` };
  }
  const { data } = parsed;

  const cleanReason = (data.cancellationReason || "").trim();
  if (data.kind === "cancelled" && !cleanReason) {
    return { success: false, error: "Cancellation reason is required." };
  }

  try {
    const event = await resolveEventRecord(data.eventId, input.eventData);
    if (!event) {
      return { success: false, error: "Event not found." };
    }

    const eventTitle = (event.title as string | undefined) || "GDG Jakarta Event";
    const headerUrl = event.banner_url || event.picture_url;
    const reasonHtml = cleanReason ? cleanReason.replace(/\n/g, "<br>") : "";

    const groups = new Map<EmailTemplateKey, BulkEmailRecipient[]>();
    for (const recipient of data.recipients) {
      const templateKey = resolveNoticeTemplateKey(data.kind, recipient, event);
      const { firstName, lastName } = splitFullName(recipient.name);
      const cleanEmail = recipient.email.trim().toLowerCase();
      const row: BulkEmailRecipient = {
        name: recipient.name,
        email: cleanEmail,
        firstName: firstName || "Attendee",
        lastName: lastName || firstName || "-",
        Name: recipient.name,
        Email: cleanEmail,
        FirstName: firstName || "Attendee",
        LastName: lastName || firstName || "-",
        InvoiceNumber: recipient.invoiceNumber ?? "",
        PaidAmount: recipient.paidAmount ?? "",
        SessionName: recipient.sessionName ?? "",
        CancellationReason: reasonHtml,
      };
      const existing = groups.get(templateKey);
      if (existing) {
        existing.push(row);
      } else {
        groups.set(templateKey, [row]);
      }
    }

    const campaignIds: string[] = [];
    const templateKeys: string[] = [];
    const failures: string[] = [];
    let queuedRecipients = 0;

    for (const [templateKey, recipients] of groups) {
      const { subject, body } = renderBulkNoticeTemplate(templateKey, event, {
        withCancellationReason: data.kind === "cancelled",
      });

      const result = await sendEmailBlast({
        eventId: data.eventId,
        eventTitle,
        recipientSource: "audience",
        audienceType: `dashboard_${data.kind}`,
        audienceLabel: `${NOTICE_AUDIENCE_LABELS[data.kind]} (${recipients.length})`,
        subject,
        headerUrl,
        body,
        recipients,
      });

      if (!result.success) {
        failures.push(`${templateKey}: ${result.error ?? "Failed to queue campaign."}`);
        continue;
      }
      if (result.campaignId) campaignIds.push(result.campaignId);
      templateKeys.push(templateKey);
      queuedRecipients += result.totalRecipients ?? recipients.length;
    }

    if (queuedRecipients === 0) {
      return {
        success: false,
        error: failures[0] ?? "Failed to queue the bulk email campaign.",
        details: failures,
      };
    }

    return {
      success: true,
      campaignIds,
      templateKeys,
      queuedRecipients,
      message:
        failures.length > 0
          ? `Queued ${queuedRecipients} of ${data.recipients.length} emails; ${failures.length} campaign(s) failed to queue.`
          : `Queued ${queuedRecipients} emails through the Bulk Email API.`,
      details: failures.length > 0 ? failures : undefined,
    };
  } catch (err) {
    console.error("[Queue Attendee Notice Blast] Exception:", err);
    return {
      success: false,
      error: extractApiMessage(err, "Failed to queue the bulk attendee notice."),
      details: err,
    };
  }
}
