import { BEVY_CONFIG } from "@/config/bevy-config";
import { generateBundleFriendVouchers } from "@/lib/events/bundle-voucher-generator";
import {
  getDefaultTemplateByKey,
  getDefaultTemplateData,
  interpolateTemplateHtml,
  interpolateTemplateSubject,
} from "@/lib/events/email-templates";
import type { FirestoreEvent, FirestoreRegistration } from "@/lib/firestore/types";
import { assertSafeWebhookUrl } from "@/lib/security/webhook-validator";

export interface ApprovedAttendeeWebhookPayload {
  email: string;
  fullName: string;
  status: "approved" | "ACCEPTED" | string;
  bevyEventId: string;
  bevyChapterId: string;
  sessionName: string;
  sessionCapacity: number;
  subjectEmail: string;
  bodyEmail: string;

  // Additional secondary fields for backward compatibility
  session?: string;
  eventName?: string;
  eventHeaderEmailUrl?: string;
  actionButtonUrl?: string;
  bevyEventDate?: string;
  bevyEventLocation?: string;
  bevyEventLocationUrl?: string;
  checkinDeadline?: string;
}

export interface ApproveAttendeeWebhookResult {
  success: boolean;
  status?: number;
  message?: string;
  error?: string;
  details?: unknown;
}

/**
 * Resolves sessionName and sessionCapacity from registration and event data.
 * - sessionName: queried by n8n Check Capacity API against Bevy
 * - sessionCapacity: validated by n8n Validate Capacity node
 */
export function resolveSessionInfo(
  registration: Partial<FirestoreRegistration>,
  event?: FirestoreEvent,
): { sessionName: string; sessionCapacity: number } {
  const rawSession =
    registration.session_title ??
    (registration.answers?.Session as string | undefined) ??
    (registration.answers?.session as string | undefined) ??
    "";

  let sessionName = event?.default_session_name?.trim() || "Main Event";
  if (rawSession && typeof rawSession === "string") {
    const cleaned = rawSession.split(",")[0].trim();
    if (cleaned) {
      sessionName = cleaned;
    }
  } else if (event?.sessions && event.sessions.length > 0) {
    sessionName = event.sessions[0].title.trim() || event?.default_session_name?.trim() || "Main Event";
  }

  let sessionCapacity = 100;

  // 1. Check matching session from event
  const matchedSession = event?.sessions?.find((s) => {
    if (registration.session_id && s.id === registration.session_id) return true;
    const sTitle = s.title.toLowerCase();
    const target = sessionName.toLowerCase();
    return sTitle === target || target.includes(sTitle) || sTitle.includes(target);
  });

  if (matchedSession && typeof matchedSession.capacity === "number" && matchedSession.capacity > 0) {
    sessionCapacity = matchedSession.capacity;
  } else {
    // 2. Check matching ticket tier from event
    const matchedTicket = event?.tickets?.find((t) => {
      if (registration.ticket_id && t.id === registration.ticket_id) return true;
      const tName = t.name.toLowerCase();
      const target = sessionName.toLowerCase();
      return tName === target || target.includes(tName) || tName.includes(target);
    });

    if (matchedTicket && typeof matchedTicket.capacity === "number" && matchedTicket.capacity > 0) {
      sessionCapacity = matchedTicket.capacity;
    } else if (typeof event?.max_attendees === "number" && event.max_attendees > 0) {
      sessionCapacity = event.max_attendees;
    }
  }

  return { sessionName, sessionCapacity };
}

/**
 * Builds the approved attendee webhook payload using the event and attendee registration objects.
 * Matches n8n webhook API specification:
 * POST /webhook/api/add-bevy-attendee
 *
 * All actual data is interpolated into bodyEmail, with the QR Code and Attendee Ref Code preserved
 * so n8n's "Generate QR Code" and "Add Bevy Attendee API" nodes can replace them dynamically.
 */
export function buildApprovedAttendeePayload(
  registration: FirestoreRegistration,
  event?: FirestoreEvent,
): ApprovedAttendeeWebhookPayload {
  const email = (registration.member_email || "").trim();
  const fullName = (registration.member_name || "").trim();

  const eventName = (event?.title ?? registration.event_title).trim();

  const defaultHeader =
    "https://assets.gdgjakarta.org/gdg-jakarta/email-header/gdg-jakarta-emailheaders-1244x388-blue.png";
  const eventHeaderEmailUrl =
    event?.banner_url ??
    event?.picture_url ??
    registration.event_banner_url ??
    registration.event_picture_url ??
    defaultHeader;

  const chapterSlug = process.env.BEVY_CHAPTER_SLUG ?? BEVY_CONFIG.chapterSlug ?? "gdg-jakarta";
  const bevyEventId = String(event?.id ?? registration.event_id);
  const defaultActionUrl = `https://gdg.community.dev/${chapterSlug}`;
  const actionButtonUrl =
    event?.url ??
    event?.static_url ??
    (bevyEventId
      ? `https://gdg.community.dev/events/details/google-gdg-${chapterSlug}/?event=${bevyEventId}`
      : defaultActionUrl);

  const eventChapter = event as { chapter?: { id?: string | number }; chapter_id?: string | number } | undefined;
  const bevyChapterId = String(
    eventChapter?.chapter?.id ??
      eventChapter?.chapter_id ??
      process.env.BEVY_CHAPTER_ID ??
      BEVY_CONFIG.chapterId ??
      "642",
  );

  let bevyEventDate = "Saturday, October 24, 2026";
  const rawDate = event?.start_date;
  if (rawDate) {
    try {
      const parsedDate = new Date(rawDate);
      if (!Number.isNaN(parsedDate.getTime())) {
        bevyEventDate = parsedDate.toLocaleDateString("en-US", {
          weekday: "long",
          month: "long",
          day: "numeric",
          year: "numeric",
        });
      }
    } catch {
      // keep fallback
    }
  }

  const venueParts = [event?.venue?.name, event?.venue?.address, event?.venue?.city].filter(Boolean);
  let location = event?.venue?.name;
  if (!location) {
    if (venueParts.length > 0) {
      location = venueParts.join(", ");
    } else {
      location = event?.is_virtual ? "Virtual / Online Event" : "Google Office Jakarta";
    }
  }

  const bevyEventLocation = location;
  const bevyEventLocationUrl = event?.is_virtual
    ? actionButtonUrl
    : `https://maps.google.com/?q=${encodeURIComponent(location)}`;

  // Resolve session name and session capacity
  const { sessionName, sessionCapacity } = resolveSessionInfo(registration, event);

  // Construct subjectEmail and bodyEmail with actual template data
  let subjectEmail = `Your Official Ticket: ${eventName}`;
  let bodyEmail = `<!DOCTYPE html><html><body><h2>Hi ${fullName},</h2><p>Your ticket is confirmed!</p></body></html>`;
  let checkinDeadline = "10:30 WIB";

  try {
    const rawHtml = event?.email_templates?.accepted ?? getDefaultTemplateByKey("accepted");
    const rawSubject =
      event?.email_templates?.accepted_subject ??
      "Your Official Ticket & Reminders: {{ $('bevy-config').item.json.bevyEventName }}";

    const simulatedData = getDefaultTemplateData(
      event ?? {
        id: bevyEventId,
        title: eventName,
        requires_approval: false,
        total_registrations: 0,
        total_approved: 0,
        total_checked_in: 0,
        start_date: "",
        end_date: "",
        created_at: "",
        updated_at: "",
        status: "Published",
      },
    );

    simulatedData.attendee = {
      name: fullName,
      email,
    };
    simulatedData.event.eventName = eventName;
    simulatedData.event.headerEmailUrl = eventHeaderEmailUrl;
    // For bundle friend pass claim links, prefer direct internal site event URL if available
    const appBaseUrl = (
      process.env.NEXT_PUBLIC_APP_URL ||
      (typeof window !== "undefined" ? window.location.origin : "") ||
      "https://gdgjakarta.org"
    ).replace(/\/+$/, "");
    const directEventClaimUrl = bevyEventId ? `${appBaseUrl}/events/${bevyEventId}` : actionButtonUrl;
    simulatedData.event.eventCtaUrl = directEventClaimUrl || actionButtonUrl;
    simulatedData.venueLocation = bevyEventLocation;
    simulatedData.venueLocationUrl = bevyEventLocationUrl;
    simulatedData.eventDate = bevyEventDate;
    simulatedData.attendeeId = String(registration.bevy_attendee_id || registration.id);
    if (registration.attendee_code) {
      simulatedData.attendeeCode = registration.attendee_code;
    }
    if (registration.bundle_name) {
      simulatedData.bundleName = registration.bundle_name;
    }
    if (Array.isArray(registration.bundle_vouchers) && registration.bundle_vouchers.length > 0) {
      simulatedData.bundleVouchers = registration.bundle_vouchers;
    } else if ((registration.bundle_id || registration.bundle_name) && event?.bundles) {
      // Auto-fallback: If registrant bought a multi-ticket bundle but bundle_vouchers array hasn't been persisted yet
      const matchingBundle = event.bundles.find(
        (b) =>
          (registration.bundle_id && b.id === registration.bundle_id) ||
          (registration.bundle_name && b.name.toLowerCase() === registration.bundle_name.toLowerCase()),
      );
      if (matchingBundle && (matchingBundle.ticket_quantity ?? 1) > 1 && matchingBundle.generate_vouchers !== false) {
        try {
          const matchingTicketTier = event.tickets?.find((t) => t.id === matchingBundle.ticket_id);
          const generated = generateBundleFriendVouchers({
            bundle: matchingBundle,
            buyerRegistrationId: registration.id,
            buyerMemberId: registration.member_id || "",
            buyerName: fullName,
            buyerEmail: email,
            ticketTier: matchingTicketTier,
            eventStartDate: event.start_date,
          });
          if (generated.registrationVouchers.length > 0) {
            simulatedData.bundleVouchers = generated.registrationVouchers;
            if (!simulatedData.bundleName) {
              simulatedData.bundleName = matchingBundle.name;
            }
          }
        } catch (genErr) {
          console.warn("[buildApprovedAttendeePayload] Failed auto-generating bundle vouchers for email:", genErr);
        }
      }
    }

    // If registrant is associated with a specific session that has a time slot, use it;
    // otherwise preserve the configured sessionTime from the event template data
    const matchedSession = event?.sessions?.find((s) => {
      if (registration.session_id && s.id === registration.session_id) return true;
      const sTitle = s.title.toLowerCase();
      const target = sessionName.toLowerCase();
      return sTitle === target || target.includes(sTitle) || sTitle.includes(target);
    });

    const overrideSessionTime = simulatedData.overrideSessionTime?.trim();
    const overrideCheckinDeadline = simulatedData.overrideCheckinDeadline?.trim();

    if (overrideSessionTime) {
      simulatedData.sessionTime = overrideSessionTime;
    } else if (matchedSession?.time_slot) {
      simulatedData.sessionTime = matchedSession.time_slot;
    } else if (event?.default_session_time) {
      simulatedData.sessionTime = event.default_session_time;
    }

    if (overrideCheckinDeadline) {
      simulatedData.checkinDeadline = overrideCheckinDeadline;
    } else if (matchedSession?.checkin_deadline) {
      simulatedData.checkinDeadline = matchedSession.checkin_deadline;
    } else if (event?.default_session_checkin_deadline) {
      simulatedData.checkinDeadline = event.default_session_checkin_deadline;
    }

    // Actual interpolated data, preserving QR Code expression tag for n8n workflow
    bodyEmail = interpolateTemplateHtml(rawHtml, simulatedData, { preserveQrCodeTag: true });
    subjectEmail = interpolateTemplateSubject(rawSubject, simulatedData);
    checkinDeadline = simulatedData.checkinDeadline ?? "10:30 WIB";
  } catch (err) {
    console.warn("[buildApprovedAttendeePayload] Failed to construct email template:", err);
  }

  return {
    email,
    fullName,
    status: "approved",
    bevyEventId,
    bevyChapterId,
    sessionName,
    sessionCapacity,
    subjectEmail,
    bodyEmail,
    session: sessionName,
    eventName,
    eventHeaderEmailUrl,
    actionButtonUrl,
    bevyEventDate,
    bevyEventLocation,
    bevyEventLocationUrl,
    checkinDeadline,
  };
}

/**
 * Resolves the add bevy attendee webhook URL from a base URL or fallback.
 * Gracefully handles base URLs ending in /webhook/api, /api, /webhook, or bare domain.
 */
export function resolveAddBevyAttendeeWebhookUrl(baseUrl?: string): string {
  const defaultFallback = "https://n8n.gdgjakarta.com/webhook/api/add-bevy-attendee";
  const safeBase = baseUrl ? assertSafeWebhookUrl(baseUrl, "") : "";
  const raw = (safeBase || "https://n8n.gdgjakarta.com").trim().replace(/\/+$/, "");

  let targetUrl = "";
  if (
    raw.endsWith("/webhook/api/add-bevy-attendee") ||
    raw.endsWith("/add-bevy-attendee") ||
    raw.endsWith("/webhook/api/approved-attendee") ||
    raw.endsWith("/approved-attendee")
  ) {
    targetUrl = raw;
  } else if (raw.endsWith("/webhook/api")) {
    targetUrl = `${raw}/add-bevy-attendee`;
  } else if (raw.endsWith("/webhook")) {
    targetUrl = `${raw}/api/add-bevy-attendee`;
  } else if (raw.endsWith("/api")) {
    targetUrl = `${raw.slice(0, -4)}/webhook/api/add-bevy-attendee`;
  } else {
    targetUrl = `${raw}/webhook/api/add-bevy-attendee`;
  }
  return assertSafeWebhookUrl(targetUrl, defaultFallback);
}

export const resolveApprovedAttendeeWebhookUrl = resolveAddBevyAttendeeWebhookUrl;
