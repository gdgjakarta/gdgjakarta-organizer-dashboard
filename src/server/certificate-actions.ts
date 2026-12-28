"use server";

import { revalidatePath } from "next/cache";

import {
  buildCertificateCode,
  buildCertificatePlaceholderMap,
  buildCertificateVerifyUrl,
  buildDefaultOverlayFields,
  extractGoogleFileId,
  formatCertificateDate,
  formatPresenterRoleLabel,
  isEventWrappedUpForCertificates,
  isRegistrationEligibleForAttendanceCertificate,
} from "@/lib/events/certificate-utils";
import {
  callGenerateCertificateWebhook,
  callGenerateCertificateWebhookWithMeta,
  callSendCertificateEmailWebhook,
} from "@/lib/events/certificate-webhooks";
import { buildRenderedEmailForAttendee } from "@/lib/events/email-templates";
import type {
  CertificateType,
  EventCertificateConfig,
  EventCertificateRecord,
  EventCertificateTemplateConfig,
  EventSpeakerConfirmation,
  FirestoreEvent,
  FirestoreRegistration,
} from "@/lib/firestore/types";
import { isServiceAccountConfigured } from "@/lib/google-service-account";
import {
  renderBuiltInCertificatePdf,
  renderCertificateOverlayPdf,
  stampCertificateSlotsOnPdf,
  stampVerificationBadgeOnPdf,
} from "@/lib/pdf/certificate-overlay";
import { signRawPdfBytesWithEnvP12 } from "@/lib/pdf/sign-pdf";
import { uploadMediaObject } from "@/lib/r2/client";
import { extractApiMessage } from "@/lib/utils";
import type { EventVolunteerPrivateConfig, VolunteerApplication } from "@/lib/volunteers/types";
import { resolveVolunteerEffectiveRole } from "@/lib/volunteers/validation";

import { verifyFirebaseIdToken } from "./auth-actions";
import {
  getAuthenticatedSessionEmail,
  isAuthorizedExecutiveOrganizerSession,
  isAuthorizedOrganizerSession,
} from "./auth-guard";
import { getFirestoreDoc, getFirestoreServiceToken, patchFirestoreDoc, queryFirestoreDocs } from "./firestore-admin";
import { createHash, randomBytes } from "node:crypto";

const SAFE_EVENT_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function isValidEventId(eventId?: string | null): eventId is string {
  return typeof eventId === "string" && SAFE_EVENT_ID_RE.test(eventId.trim());
}

function isAllowedBackgroundPdfUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (!host || host.startsWith(".") || host === "localhost" || /^[0-9.]+$/.test(host) || host.includes(":")) {
    return false;
  }
  const allowedHosts = new Set(["assets.gdgjakarta.org"]);
  for (const envUrl of [process.env.NEXT_PUBLIC_R2_PUBLIC_URL, process.env.R2_PUBLIC_URL]) {
    if (envUrl) {
      try {
        const envHost = new URL(envUrl).hostname.toLowerCase();
        if (envHost) allowedHosts.add(envHost);
      } catch {
        // Ignore malformed env URL
      }
    }
  }
  return allowedHosts.has(host);
}

function sanitizeSlug(input: string, maxLen = 40): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, maxLen) || "certificate"
  );
}

function sanitizeRecipientName(input?: string | null): string {
  if (!input) return "";
  return input
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

function generateCertificateToken(): string {
  return `cert_${randomBytes(16).toString("hex")}`;
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function generatePdfBytesForTemplate(params: {
  templateCfg: EventCertificateTemplateConfig;
  type: CertificateType;
  eventTitle: string;
  eventDate?: string | null;
  recipientName: string;
  role: string;
  talkTitle?: string | null;
  certificateCode: string;
  verifyUrl: string;
  skipSign?: boolean;
}): Promise<Uint8Array> {
  const { templateCfg, type } = params;
  const fileId = templateCfg.template_file_id || extractGoogleFileId(templateCfg.template_url)?.fileId;

  const rawPdfBytes = await (async (): Promise<Uint8Array> => {
    // Built-in general GDG Jakarta certificate design when no Google Slides / Google Drawing template is provided
    if (!fileId && !templateCfg.background_pdf_url) {
      return await renderBuiltInCertificatePdf({
        type,
        recipientName: params.recipientName,
        eventTitle: params.eventTitle,
        eventDate: formatCertificateDate(params.eventDate),
        role: params.role,
        talkTitle: params.talkTitle,
        certificateCode: params.certificateCode,
        issuedDate: formatCertificateDate(new Date().toISOString()),
        verifyUrl: params.verifyUrl,
        showVerificationBadge: templateCfg.show_verification_badge,
        signerName: templateCfg.signer_name,
        signerTitle: templateCfg.signer_title,
      });
    }

    if (templateCfg.engine === "google_drawing") {
      let backgroundBytes: Uint8Array;
      if (templateCfg.background_pdf_url) {
        if (!isAllowedBackgroundPdfUrl(templateCfg.background_pdf_url)) {
          throw new Error("Invalid certificate background PDF URL host. Please re-sync the Drawing background.");
        }
        const res = await fetch(templateCfg.background_pdf_url, {
          cache: "no-store",
          redirect: "error",
          signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(15_000) : undefined,
        });
        if (!res.ok) {
          throw new Error(`Failed to fetch cached Drawing background PDF (${res.status}). Re-sync background first.`);
        }
        backgroundBytes = new Uint8Array(await res.arrayBuffer());
      } else if (fileId) {
        backgroundBytes = await callGenerateCertificateWebhook({
          mode: "export_drawing_pdf",
          templateFileId: fileId,
          outputFileName: `drawing-bg-${fileId}`,
        });
      } else {
        throw new Error("Google Drawing template URL or synced background PDF is not configured.");
      }

      const fields =
        templateCfg.overlay_fields && templateCfg.overlay_fields.length > 0
          ? templateCfg.overlay_fields
          : buildDefaultOverlayFields(type);

      const placeholderMap = buildCertificatePlaceholderMap({
        recipientName: params.recipientName,
        eventName: params.eventTitle,
        eventDate: params.eventDate,
        role: params.role,
        talkTitle: params.talkTitle,
        certificateCode: params.certificateCode,
        verifyUrl: params.verifyUrl,
      });

      const values: Record<string, string> = {
        ...placeholderMap,
        recipient_name: params.recipientName,
        recipientName: params.recipientName,
        event_name: params.eventTitle,
        eventName: params.eventTitle,
        event_date: formatCertificateDate(params.eventDate),
        eventDate: formatCertificateDate(params.eventDate),
        role: params.role,
        talk_title: params.talkTitle || "",
        talkTitle: params.talkTitle || "",
        certificate_id: params.certificateCode,
        certificateId: params.certificateCode,
        certificate_code: params.certificateCode,
        certificateCode: params.certificateCode,
        issued_date: formatCertificateDate(new Date().toISOString()),
        verify_url: params.verifyUrl,
      };

      const overlaidBytes = await renderCertificateOverlayPdf({
        backgroundPdfBytes: backgroundBytes,
        fields,
        values,
        verifyUrl: params.verifyUrl,
        metadata: {
          title: `${type === "attendance" ? "Certificate of Attendance" : "Certificate of Appreciation"} - ${params.recipientName}`,
          subject: params.eventTitle,
        },
      });

      const hasExplicitBadgeField = fields.some((f) => f.key === "verification_badge");
      if (templateCfg.show_verification_badge && !hasExplicitBadgeField) {
        return await stampVerificationBadgeOnPdf({
          pdfBytes: overlaidBytes,
          verifyUrl: params.verifyUrl,
          position: templateCfg.verification_badge_position,
        });
      }
      return overlaidBytes;
    }

    // Default: google_slides via n8n
    if (!fileId) {
      throw new Error("Google Slides template URL or File ID is not configured for this certificate type.");
    }

    const replacements = buildCertificatePlaceholderMap({
      recipientName: params.recipientName,
      eventName: params.eventTitle,
      eventDate: params.eventDate,
      role: params.role,
      talkTitle: params.talkTitle,
      certificateCode: params.certificateCode,
      verifyUrl: params.verifyUrl,
    });

    const { pdfBytes: slidesPdfBytes, slots } = await callGenerateCertificateWebhookWithMeta({
      mode: "google_slides",
      templateFileId: fileId,
      outputFileName: `${type}-${sanitizeSlug(params.recipientName)}`,
      tempFolderId: templateCfg.temp_folder_id || undefined,
      replacements,
    });

    const activeSlots = slots.filter(
      (s) => s.key === "qr_code" || (s.key === "verification_badge" && templateCfg.show_verification_badge !== false),
    );
    const hasBadgeSlot = activeSlots.some((s) => s.key === "verification_badge");

    let finalSlidesPdf = slidesPdfBytes;
    if (activeSlots.length > 0) {
      finalSlidesPdf = await stampCertificateSlotsOnPdf({
        pdfBytes: finalSlidesPdf,
        verifyUrl: params.verifyUrl,
        slots: activeSlots,
      });
    }

    if (templateCfg.show_verification_badge && !hasBadgeSlot) {
      finalSlidesPdf = await stampVerificationBadgeOnPdf({
        pdfBytes: finalSlidesPdf,
        verifyUrl: params.verifyUrl,
        position: templateCfg.verification_badge_position,
      });
    }

    return finalSlidesPdf;
  })();

  if (params.skipSign) {
    return rawPdfBytes;
  }

  // Cryptographically sign with Cloudflare Worker PKCS#7 X.509 secrets (graceful hash_only fallback if unconfigured)
  const signed = await signRawPdfBytesWithEnvP12(rawPdfBytes, {
    reason: `${type === "attendance" ? "Certificate of Attendance" : "Certificate of Appreciation"} — ${params.eventTitle}`,
    signerName: templateCfg.signer_name || "GDG Jakarta",
    contactInfo: "info@gdgjakarta.org",
    location: "Jakarta, Indonesia",
  });

  return signed.pdfBytes;
}

/**
 * Organizer: Saves event certificate configuration and computes numeric release_at_millis from event.end_date.
 */
export async function saveEventCertificateConfigAction(
  eventId: string,
  config: EventCertificateConfig,
): Promise<{ success: boolean; config?: EventCertificateConfig; error?: string }> {
  try {
    if (!(await isAuthorizedOrganizerSession())) {
      return { success: false, error: "Unauthorized." };
    }

    const cleanEventId = eventId.trim();
    if (!isValidEventId(cleanEventId)) {
      return { success: false, error: "Invalid event ID." };
    }

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const eventDoc = (await getFirestoreDoc("events", cleanEventId, serviceToken)) as unknown as FirestoreEvent | null;
    if (!eventDoc) {
      return { success: false, error: "Event not found." };
    }

    const endMs = eventDoc.end_date ? Date.parse(eventDoc.end_date) : Number.NaN;
    const releaseAtMillis = Number.isFinite(endMs) ? Math.floor(endMs) : null;

    const normalizeTemplate = (tpl?: EventCertificateTemplateConfig): EventCertificateTemplateConfig | undefined => {
      if (!tpl) return undefined;
      const parsed = extractGoogleFileId(tpl.template_url || tpl.template_file_id);
      return {
        ...tpl,
        template_file_id: parsed?.fileId || tpl.template_file_id || null,
      };
    };

    const attendanceTpl = normalizeTemplate(config.attendance);
    const speakerTpl = normalizeTemplate(config.speaker);

    const normalized: EventCertificateConfig = {
      attendance: attendanceTpl
        ? {
            ...attendanceTpl,
            release_mode: config.attendance?.release_mode ?? "auto_on_event_end",
            release_at_millis: config.attendance?.release_at_millis ?? releaseAtMillis,
            released_at: config.attendance?.released_at ?? null,
            released_by_email: config.attendance?.released_by_email ?? null,
            paused: Boolean(config.attendance?.paused),
          }
        : undefined,
      speaker: speakerTpl,
      ...(eventDoc.certificate_config?.volunteer ? { volunteer: eventDoc.certificate_config.volunteer } : {}),
      updated_at: new Date().toISOString(),
    };

    const ok = await patchFirestoreDoc(
      "events",
      cleanEventId,
      {
        certificate_config: normalized,
        updated_at: new Date().toISOString(),
      },
      true,
      serviceToken,
    );

    if (!ok) {
      return { success: false, error: "Failed to save certificate configuration." };
    }

    revalidatePath(`/dashboard/events/${cleanEventId}`);
    return { success: true, config: normalized };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to save certificate configuration.") };
  }
}

/**
 * Organizer: Manually releases, pauses, or resumes attendance certificates on wrap-up.
 */
export async function triggerEventWrapUpCertificateReleaseAction(
  eventId: string,
  action: "release" | "pause" | "resume",
): Promise<{ success: boolean; config?: EventCertificateConfig; error?: string }> {
  try {
    if (!(await isAuthorizedOrganizerSession())) {
      return { success: false, error: "Unauthorized." };
    }

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const eventDoc = (await getFirestoreDoc("events", eventId, serviceToken)) as unknown as FirestoreEvent | null;
    if (!eventDoc) {
      return { success: false, error: "Event not found." };
    }

    const email = await getAuthenticatedSessionEmail();
    const existing = eventDoc.certificate_config ?? {};
    const endMs = eventDoc.end_date ? Date.parse(eventDoc.end_date) : Number.NaN;
    const prevAttendance = existing.attendance ?? {
      enabled: true,
      engine: "google_slides" as const,
      release_mode: "auto_on_event_end" as const,
      release_at_millis: Number.isFinite(endMs) ? Math.floor(endMs) : null,
    };

    const nowIso = new Date().toISOString();
    const updatedAttendance = {
      ...prevAttendance,
      enabled: true,
      release_mode: prevAttendance.release_mode ?? ("auto_on_event_end" as const),
      release_at_millis: prevAttendance.release_at_millis ?? (Number.isFinite(endMs) ? Math.floor(endMs) : null),
      released_at: action === "release" ? nowIso : (prevAttendance.released_at ?? null),
      released_by_email: action === "release" ? email || null : (prevAttendance.released_by_email ?? null),
      paused: action === "pause",
    };

    const nextConfig: EventCertificateConfig = {
      ...existing,
      attendance: updatedAttendance,
      updated_at: nowIso,
    };

    const ok = await patchFirestoreDoc(
      "events",
      eventId,
      {
        certificate_config: nextConfig,
        updated_at: nowIso,
      },
      true,
      serviceToken,
    );

    if (!ok) {
      return { success: false, error: "Failed to update wrap-up certificate release state." };
    }

    revalidatePath(`/dashboard/events/${eventId}`);
    return { success: true, config: nextConfig };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to update wrap-up release state.") };
  }
}

/**
 * Organizer: Exports a Google Drawing PDF via n8n Drive API and caches it in Cloudflare R2 for overlay mode.
 */
export async function syncDrawingBackgroundAction(
  eventId: string,
  type: CertificateType,
  templateUrl: string,
): Promise<{ success: boolean; backgroundPdfUrl?: string; backgroundPdfKey?: string; error?: string }> {
  try {
    if (!(await isAuthorizedOrganizerSession())) {
      return { success: false, error: "Unauthorized." };
    }

    const cleanEventId = eventId.trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cleanEventId)) {
      return { success: false, error: "Invalid event ID." };
    }

    const parsed = extractGoogleFileId(templateUrl);
    if (!parsed?.fileId) {
      return { success: false, error: "Please provide a valid Google Drawing URL or File ID." };
    }

    const pdfBytes = await callGenerateCertificateWebhook({
      mode: "export_drawing_pdf",
      templateFileId: parsed.fileId,
      outputFileName: `${type}-drawing-${parsed.fileId}`,
    });

    const prefix = `community-dashboard/events/${cleanEventId}/certificates/templates`;
    const fileName = `${type}-${parsed.fileId}.pdf`;
    const uploaded = await uploadMediaObject(prefix, fileName, pdfBytes, {
      contentType: "application/pdf",
      customMetadata: {
        eventId: cleanEventId,
        certificateType: type,
        templateFileId: parsed.fileId,
      },
    });

    if (!uploaded.success || !uploaded.item) {
      return { success: false, error: uploaded.error || "Failed to cache Drawing PDF in Cloudflare R2." };
    }

    return {
      success: true,
      backgroundPdfUrl: uploaded.item.url,
      backgroundPdfKey: uploaded.item.key,
    };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to sync Google Drawing background.") };
  }
}

/**
 * Organizer: Generates a preview PDF without persisting an issued record in Firestore.
 */
export async function testGenerateCertificatePreviewAction(params: {
  eventId: string;
  type: CertificateType;
  templateCfg: EventCertificateTemplateConfig;
  sampleName?: string;
  sampleRole?: string;
  sampleTalkTitle?: string;
}): Promise<{ success: boolean; pdfBase64?: string; fileName?: string; error?: string }> {
  try {
    if (!(await isAuthorizedOrganizerSession())) {
      return { success: false, error: "Unauthorized." };
    }

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const eventDoc = (await getFirestoreDoc(
      "events",
      params.eventId,
      serviceToken,
    )) as unknown as FirestoreEvent | null;
    if (!eventDoc) {
      return { success: false, error: "Event not found." };
    }

    const sampleToken = "cert_00000000000000000000000000000000";
    const pdfBytes = await generatePdfBytesForTemplate({
      templateCfg: params.templateCfg,
      type: params.type,
      eventTitle: eventDoc.title || "GDG Jakarta Event",
      eventDate: eventDoc.start_date,
      recipientName: params.sampleName?.trim() || "Veronica Putri A.",
      role:
        params.sampleRole?.trim() ||
        (params.type === "speaker" ? "Speaker" : params.type === "volunteer" ? "Volunteer" : "Attendee"),
      talkTitle: params.sampleTalkTitle?.trim() || "Building AI Agents with Gemini",
      certificateCode: buildCertificateCode(params.eventId, sampleToken),
      verifyUrl: buildCertificateVerifyUrl(sampleToken),
    });

    return {
      success: true,
      pdfBase64: Buffer.from(pdfBytes).toString("base64"),
      fileName: `Preview-${params.type === "attendance" ? "Attendance" : "Appreciation"}-${sanitizeSlug(eventDoc.title || params.eventId)}.pdf`,
    };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to generate preview certificate.") };
  }
}

/**
 * Organizer: Generates an unsigned preview PDF for a specific speaker or volunteer before issuing.
 */
export async function previewOrganizerCertificateAction(params: {
  eventId: string;
  type: "speaker" | "volunteer";
  targetId: string;
  recipientName?: string;
}): Promise<{
  success: boolean;
  pdfBase64?: string;
  defaultName?: string;
  resolvedName?: string;
  error?: string;
}> {
  try {
    if (params.type === "volunteer") {
      if (!(await isAuthorizedExecutiveOrganizerSession())) {
        return { success: false, error: "Unauthorized: Organizer access required." };
      }
    } else if (!(await isAuthorizedOrganizerSession())) {
      return { success: false, error: "Unauthorized." };
    }

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const eventDoc = (await getFirestoreDoc(
      "events",
      params.eventId,
      serviceToken,
    )) as unknown as FirestoreEvent | null;
    if (!eventDoc) {
      return { success: false, error: "Event not found." };
    }

    const templateCfg =
      params.type === "speaker" ? eventDoc.certificate_config?.speaker : eventDoc.certificate_config?.volunteer;
    if (!templateCfg?.enabled) {
      return {
        success: false,
        error:
          params.type === "speaker"
            ? "Speaker Appreciation Certificate is not enabled. Configure it in the Certificates tab first."
            : "Volunteer Appreciation Certificate is not enabled. Configure it in the Certificates tab first.",
      };
    }

    let defaultName = params.type === "speaker" ? "Speaker" : "Volunteer";
    let roleLabel = params.type === "speaker" ? "Speaker" : "Volunteer";
    let talkTitle: string | null = null;

    if (params.type === "speaker") {
      const speaker = (await getFirestoreDoc(
        "event_speaker_confirmations",
        params.targetId,
        serviceToken,
      )) as unknown as EventSpeakerConfirmation | null;
      if (!speaker || speaker.event_id !== params.eventId) {
        return { success: false, error: "Speaker confirmation record not found." };
      }
      defaultName = speaker.display_name?.trim() || speaker.full_name?.trim() || "Speaker";
      roleLabel = formatPresenterRoleLabel(speaker.presenter_role);
      talkTitle = speaker.talk_title || null;
    } else {
      const application = (await getFirestoreDoc(
        "volunteer_applications",
        params.targetId,
        serviceToken,
      )) as unknown as VolunteerApplication | null;
      if (!application || application.event_id !== params.eventId) {
        return { success: false, error: "Volunteer application record not found." };
      }
      if (application.status !== "approved") {
        return { success: false, error: "Certificates can only be issued to approved volunteers." };
      }
      defaultName = application.applicant_name?.trim() || "Volunteer";
      roleLabel = resolveVolunteerEffectiveRole(application, eventDoc.volunteer_config?.roles).roleName || "Volunteer";
    }

    const resolvedName = sanitizeRecipientName(params.recipientName) || defaultName;
    const sampleToken = "cert_00000000000000000000000000000000";
    const pdfBytes = await generatePdfBytesForTemplate({
      templateCfg,
      type: params.type,
      eventTitle: eventDoc.title || "GDG Jakarta Event",
      eventDate: eventDoc.start_date,
      recipientName: resolvedName,
      role: roleLabel,
      talkTitle,
      certificateCode: buildCertificateCode(params.eventId, sampleToken),
      verifyUrl: buildCertificateVerifyUrl(sampleToken),
      skipSign: true,
    });

    return {
      success: true,
      pdfBase64: Buffer.from(pdfBytes).toString("base64"),
      defaultName,
      resolvedName,
    };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to preview certificate.") };
  }
}

/**
 * Organizer: Lists all issued certificates for an event.
 */
export async function getEventCertificatesAction(
  eventId: string,
): Promise<{ success: boolean; certificates?: EventCertificateRecord[]; error?: string }> {
  try {
    if (!(await isAuthorizedOrganizerSession())) {
      return { success: false, error: "Unauthorized." };
    }

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const docs =
      (await queryFirestoreDocs<EventCertificateRecord>(
        "event_certificates",
        [
          {
            fieldFilter: {
              field: { fieldPath: "event_id" },
              op: "EQUAL",
              value: { stringValue: eventId },
            },
          },
        ],
        undefined,
        serviceToken,
      )) || [];

    docs.sort((a, b) => (b.issued_at_millis || 0) - (a.issued_at_millis || 0));
    return { success: true, certificates: docs };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to load issued certificates.") };
  }
}

/**
 * Organizer: Revokes or regenerates an existing issued certificate.
 */
export async function revokeOrRegenerateCertificateAction(
  eventId: string,
  certId: string,
  mode: "revoke" | "regenerate",
): Promise<{ success: boolean; certificate?: EventCertificateRecord; error?: string }> {
  try {
    if (!(await isAuthorizedOrganizerSession())) {
      return { success: false, error: "Unauthorized." };
    }

    const cleanEventId = eventId.trim();
    if (!isValidEventId(cleanEventId)) {
      return { success: false, error: "Invalid event ID." };
    }

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const existing = (await getFirestoreDoc(
      "event_certificates",
      certId,
      serviceToken,
    )) as unknown as EventCertificateRecord | null;
    if (!existing || existing.event_id !== cleanEventId) {
      return { success: false, error: "Certificate record not found." };
    }

    if (existing.certificate_type === "volunteer" && !(await isAuthorizedExecutiveOrganizerSession())) {
      return {
        success: false,
        error: "Unauthorized: Executive Organizer access required for volunteer certificates.",
      };
    }

    const nowIso = new Date().toISOString();
    if (mode === "revoke") {
      const ok = await patchFirestoreDoc(
        "event_certificates",
        certId,
        {
          status: "revoked",
          revoked_at: nowIso,
          updated_at: nowIso,
        },
        true,
        serviceToken,
      );
      if (!ok) return { success: false, error: "Failed to revoke certificate." };
      return { success: true, certificate: { ...existing, status: "revoked", revoked_at: nowIso, updated_at: nowIso } };
    }

    const eventDoc = (await getFirestoreDoc("events", cleanEventId, serviceToken)) as unknown as FirestoreEvent | null;
    if (!eventDoc) return { success: false, error: "Event not found." };

    let templateCfg = eventDoc.certificate_config?.attendance;
    if (existing.certificate_type === "speaker") {
      templateCfg = eventDoc.certificate_config?.speaker;
    } else if (existing.certificate_type === "volunteer") {
      templateCfg = eventDoc.certificate_config?.volunteer;
    }

    if (!templateCfg) {
      return { success: false, error: "Certificate template configuration is missing." };
    }

    const verifyUrl = buildCertificateVerifyUrl(existing.token);
    const certCode = existing.certificate_code || buildCertificateCode(cleanEventId, existing.token);
    const fallbackRole =
      existing.certificate_type === "speaker"
        ? "Speaker"
        : existing.certificate_type === "volunteer"
          ? "Volunteer"
          : "Attendee";
    const pdfBytes = await generatePdfBytesForTemplate({
      templateCfg,
      type: existing.certificate_type,
      eventTitle: eventDoc.title || existing.event_title,
      eventDate: eventDoc.start_date || existing.event_date,
      recipientName: existing.recipient_name,
      role: existing.presenter_role || fallbackRole,
      talkTitle: existing.talk_title,
      certificateCode: certCode,
      verifyUrl,
    });

    const folder = existing.certificate_type;
    const prefix = `community-dashboard/events/${cleanEventId}/certificates/${folder}`;
    const fileName = `${sanitizeSlug(existing.recipient_name)}-${existing.token.slice(0, 16)}-${Date.now().toString(36)}.pdf`;
    const uploaded = await uploadMediaObject(prefix, fileName, pdfBytes, {
      contentType: "application/pdf",
    });

    if (!uploaded.success || !uploaded.item) {
      return { success: false, error: uploaded.error || "Failed to upload regenerated certificate PDF." };
    }

    const patch: Partial<EventCertificateRecord> = {
      pdf_url: uploaded.item.url,
      pdf_key: uploaded.item.key,
      sha256: sha256Hex(pdfBytes),
      engine: templateCfg.engine,
      status: "active",
      revoked_at: null,
      updated_at: nowIso,
    };

    const ok = await patchFirestoreDoc(
      "event_certificates",
      certId,
      patch as Record<string, unknown>,
      true,
      serviceToken,
    );
    if (!ok) return { success: false, error: "Failed to update regenerated certificate record." };

    return { success: true, certificate: { ...existing, ...patch } };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to update certificate.") };
  }
}

/**
 * Organizer: Generates (or returns cached) Certificate of Appreciation for a confirmed speaker.
 */
export async function generateSpeakerCertificateAction(
  eventId: string,
  speakerConfirmationId: string,
  options?: { recipientNameOverride?: string; forceRegenerate?: boolean },
): Promise<{ success: boolean; certificate?: EventCertificateRecord; verifyUrl?: string; error?: string }> {
  try {
    if (!(await isAuthorizedOrganizerSession())) {
      return { success: false, error: "Unauthorized." };
    }

    const cleanEventId = eventId.trim();
    if (!isValidEventId(cleanEventId)) {
      return { success: false, error: "Invalid event ID." };
    }

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const eventDoc = (await getFirestoreDoc("events", cleanEventId, serviceToken)) as unknown as FirestoreEvent | null;
    if (!eventDoc) return { success: false, error: "Event not found." };

    const templateCfg = eventDoc.certificate_config?.speaker;
    if (!templateCfg?.enabled) {
      return {
        success: false,
        error: "Speaker Appreciation Certificate is not enabled. Configure it in the Certificates tab first.",
      };
    }

    const speaker = (await getFirestoreDoc(
      "event_speaker_confirmations",
      speakerConfirmationId,
      serviceToken,
    )) as unknown as EventSpeakerConfirmation | null;
    if (!speaker || speaker.event_id !== cleanEventId) {
      return { success: false, error: "Speaker confirmation record not found." };
    }

    const existingList =
      (await queryFirestoreDocs<EventCertificateRecord>(
        "event_certificates",
        [
          {
            fieldFilter: {
              field: { fieldPath: "event_id" },
              op: "EQUAL",
              value: { stringValue: cleanEventId },
            },
          },
          {
            fieldFilter: {
              field: { fieldPath: "speaker_confirmation_id" },
              op: "EQUAL",
              value: { stringValue: speakerConfirmationId },
            },
          },
          {
            fieldFilter: {
              field: { fieldPath: "certificate_type" },
              op: "EQUAL",
              value: { stringValue: "speaker" },
            },
          },
        ],
        undefined,
        serviceToken,
      )) || [];

    const existing = existingList.find((c) => c.status === "active");
    if (existing && !options?.forceRegenerate) {
      return {
        success: true,
        certificate: existing,
        verifyUrl: buildCertificateVerifyUrl(existing.token),
      };
    }

    const token = existing?.token || generateCertificateToken();
    const certCode = existing?.certificate_code || buildCertificateCode(cleanEventId, token);
    const verifyUrl = buildCertificateVerifyUrl(token);
    const recipientName =
      options?.recipientNameOverride?.trim() || speaker.display_name?.trim() || speaker.full_name?.trim() || "Speaker";
    const roleLabel = formatPresenterRoleLabel(speaker.presenter_role);

    const pdfBytes = await generatePdfBytesForTemplate({
      templateCfg,
      type: "speaker",
      eventTitle: eventDoc.title || "GDG Jakarta Event",
      eventDate: eventDoc.start_date,
      recipientName,
      role: roleLabel,
      talkTitle: speaker.talk_title,
      certificateCode: certCode,
      verifyUrl,
    });

    const prefix = `community-dashboard/events/${cleanEventId}/certificates/speaker`;
    const versionSuffix = options?.forceRegenerate ? `-${Date.now().toString(36)}` : "";
    const fileName = `${sanitizeSlug(recipientName)}-${token.slice(0, 16)}${versionSuffix}.pdf`;
    const uploaded = await uploadMediaObject(prefix, fileName, pdfBytes, {
      contentType: "application/pdf",
      customMetadata: {
        eventId: cleanEventId,
        certificateType: "speaker",
        speakerConfirmationId,
      },
    });

    if (!uploaded.success || !uploaded.item) {
      return { success: false, error: uploaded.error || "Failed to upload speaker certificate PDF to R2." };
    }

    const nowIso = new Date().toISOString();
    const record: EventCertificateRecord = {
      id: token,
      token,
      certificate_code: certCode,
      certificate_type: "speaker",
      event_id: cleanEventId,
      event_title: eventDoc.title || "GDG Jakarta Event",
      event_date: eventDoc.start_date || "",
      registration_id: null,
      speaker_confirmation_id: speakerConfirmationId,
      member_id: null,
      recipient_name: recipientName,
      recipient_email: (speaker.speaker_email || speaker.email || "").toLowerCase().trim(),
      presenter_role: roleLabel,
      talk_title: speaker.talk_title || null,
      engine: templateCfg.engine,
      pdf_url: uploaded.item.url,
      pdf_key: uploaded.item.key,
      sha256: sha256Hex(pdfBytes),
      status: "active",
      issued_at: existing?.issued_at || nowIso,
      issued_at_millis: existing?.issued_at_millis || Date.now(),
      revoked_at: null,
      email_status: existing?.email_status || "not_sent",
      email_sent_at: existing?.email_sent_at || null,
      email_sent_count: existing?.email_sent_count || 0,
      email_error: existing?.email_error || null,
      updated_at: nowIso,
    };

    const saved = await patchFirestoreDoc(
      "event_certificates",
      token,
      record as unknown as Record<string, unknown>,
      false,
      serviceToken,
    );
    if (!saved) {
      return { success: false, error: "Failed to save speaker certificate record in Firestore." };
    }

    return { success: true, certificate: record, verifyUrl };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to generate speaker certificate.") };
  }
}

/**
 * Organizer: Ensures speaker certificate exists, renders speaker_thank_you email with conditional highlights,
 * and dispatches via n8n /webhook/api/send-certificate-email with the PDF attached.
 */
export async function sendSpeakerAppreciationEmailAction(
  eventId: string,
  speakerConfirmationId: string,
  options?: { recipientNameOverride?: string; forceRegenerate?: boolean },
): Promise<{ success: boolean; certificate?: EventCertificateRecord; error?: string }> {
  try {
    if (!(await isAuthorizedOrganizerSession())) {
      return { success: false, error: "Unauthorized." };
    }

    const genRes = await generateSpeakerCertificateAction(eventId, speakerConfirmationId, options);
    if (!genRes.success || !genRes.certificate || !genRes.verifyUrl) {
      return { success: false, error: genRes.error || "Failed to prepare speaker certificate." };
    }

    const cert = genRes.certificate;
    const recipientEmail = (cert.recipient_email || "").trim();
    if (!recipientEmail) {
      return { success: false, error: "Speaker does not have an email address." };
    }

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const eventDoc = (await getFirestoreDoc("events", eventId, serviceToken)) as unknown as FirestoreEvent | null;
    if (!eventDoc) return { success: false, error: "Event not found." };

    const rendered = buildRenderedEmailForAttendee({
      templateKey: "speaker_thank_you",
      attendee: {
        name: cert.recipient_name,
        email: recipientEmail,
      },
      event: eventDoc,
      presenterRole: cert.presenter_role || "Speaker",
      talkTitle: cert.talk_title || undefined,
      certificateUrl: genRes.verifyUrl,
      certificateCode: cert.certificate_code || cert.token,
    });

    const attachmentFileName = `Certificate of Appreciation - ${cert.recipient_name} - ${eventDoc.title || "GDG Jakarta"}.pdf`;

    try {
      await callSendCertificateEmailWebhook({
        first_name: rendered.firstName,
        last_name: rendered.lastName,
        email: recipientEmail,
        subjectEmail: rendered.subjectEmail,
        bodyEmail: rendered.bodyEmail,
        attachmentUrl: cert.pdf_url,
        attachmentFileName,
      });

      const nowIso = new Date().toISOString();
      const nextCount = (cert.email_sent_count || 0) + 1;
      await patchFirestoreDoc(
        "event_certificates",
        cert.id,
        {
          email_status: "sent",
          email_sent_at: nowIso,
          email_sent_count: nextCount,
          email_error: null,
          updated_at: nowIso,
        },
        true,
        serviceToken,
      );

      return {
        success: true,
        certificate: {
          ...cert,
          email_status: "sent",
          email_sent_at: nowIso,
          email_sent_count: nextCount,
          email_error: null,
          updated_at: nowIso,
        },
      };
    } catch (mailErr) {
      const errMsg = extractApiMessage(mailErr, "Failed to send appreciation email.");
      const nowIso = new Date().toISOString();
      await patchFirestoreDoc(
        "event_certificates",
        cert.id,
        {
          email_status: "failed",
          email_error: errMsg,
          updated_at: nowIso,
        },
        true,
        serviceToken,
      );
      return { success: false, error: errMsg, certificate: { ...cert, email_status: "failed", email_error: errMsg } };
    }
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to send speaker appreciation email.") };
  }
}

/**
 * Executive Organizer: Generates (or returns cached) Certificate of Appreciation for an approved volunteer.
 */
export async function generateVolunteerCertificateAction(
  eventId: string,
  applicationId: string,
  options?: { recipientNameOverride?: string; forceRegenerate?: boolean },
): Promise<{ success: boolean; certificate?: EventCertificateRecord; verifyUrl?: string; error?: string }> {
  try {
    if (!(await isAuthorizedExecutiveOrganizerSession())) {
      return { success: false, error: "Unauthorized: Organizer access required." };
    }

    const cleanEventId = eventId.trim();
    if (!isValidEventId(cleanEventId)) {
      return { success: false, error: "Invalid event ID." };
    }

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const eventDoc = (await getFirestoreDoc("events", cleanEventId, serviceToken)) as unknown as FirestoreEvent | null;
    if (!eventDoc) return { success: false, error: "Event not found." };

    const templateCfg = eventDoc.certificate_config?.volunteer;
    if (!templateCfg?.enabled) {
      return {
        success: false,
        error: "Volunteer Appreciation Certificate is not enabled. Configure it in the Certificates tab first.",
      };
    }

    const application = (await getFirestoreDoc(
      "volunteer_applications",
      applicationId,
      serviceToken,
    )) as unknown as VolunteerApplication | null;
    if (!application || application.event_id !== cleanEventId) {
      return { success: false, error: "Volunteer application record not found." };
    }
    if (application.status !== "approved") {
      return { success: false, error: "Certificates can only be issued to approved volunteers." };
    }

    const existingList =
      (await queryFirestoreDocs<EventCertificateRecord>(
        "event_certificates",
        [
          {
            fieldFilter: {
              field: { fieldPath: "event_id" },
              op: "EQUAL",
              value: { stringValue: cleanEventId },
            },
          },
          {
            fieldFilter: {
              field: { fieldPath: "volunteer_application_id" },
              op: "EQUAL",
              value: { stringValue: applicationId },
            },
          },
          {
            fieldFilter: {
              field: { fieldPath: "certificate_type" },
              op: "EQUAL",
              value: { stringValue: "volunteer" },
            },
          },
        ],
        undefined,
        serviceToken,
      )) || [];

    const existing = existingList.find((c) => c.status === "active");
    if (existing && !options?.forceRegenerate) {
      return {
        success: true,
        certificate: existing,
        verifyUrl: buildCertificateVerifyUrl(existing.token),
      };
    }

    const token = existing?.token || generateCertificateToken();
    const certCode = existing?.certificate_code || buildCertificateCode(cleanEventId, token);
    const verifyUrl = buildCertificateVerifyUrl(token);
    const recipientName = options?.recipientNameOverride?.trim() || application.applicant_name.trim() || "Volunteer";
    const effectiveRole = resolveVolunteerEffectiveRole(application, eventDoc.volunteer_config?.roles);
    const roleLabel = effectiveRole.roleName || "Volunteer";

    const pdfBytes = await generatePdfBytesForTemplate({
      templateCfg,
      type: "volunteer",
      eventTitle: eventDoc.title || "GDG Jakarta Event",
      eventDate: eventDoc.start_date,
      recipientName,
      role: roleLabel,
      talkTitle: null,
      certificateCode: certCode,
      verifyUrl,
    });

    const prefix = `community-dashboard/events/${cleanEventId}/certificates/volunteer`;
    const versionSuffix = options?.forceRegenerate ? `-${Date.now().toString(36)}` : "";
    const fileName = `${sanitizeSlug(recipientName)}-${token.slice(0, 16)}${versionSuffix}.pdf`;
    const uploaded = await uploadMediaObject(prefix, fileName, pdfBytes, {
      contentType: "application/pdf",
      customMetadata: {
        eventId: cleanEventId,
        certificateType: "volunteer",
        volunteerApplicationId: applicationId,
      },
    });

    if (!uploaded.success || !uploaded.item) {
      return { success: false, error: uploaded.error || "Failed to upload volunteer certificate PDF to R2." };
    }

    const nowIso = new Date().toISOString();
    const record: EventCertificateRecord = {
      id: token,
      token,
      certificate_code: certCode,
      certificate_type: "volunteer",
      event_id: cleanEventId,
      event_title: eventDoc.title || "GDG Jakarta Event",
      event_date: eventDoc.start_date || "",
      registration_id: null,
      speaker_confirmation_id: null,
      volunteer_application_id: applicationId,
      member_id: application.applicant_uid || null,
      recipient_name: recipientName,
      recipient_email: (application.applicant_email || "").toLowerCase().trim(),
      presenter_role: roleLabel,
      talk_title: null,
      engine: templateCfg.engine,
      pdf_url: uploaded.item.url,
      pdf_key: uploaded.item.key,
      sha256: sha256Hex(pdfBytes),
      status: "active",
      issued_at: existing?.issued_at || nowIso,
      issued_at_millis: existing?.issued_at_millis || Date.now(),
      revoked_at: null,
      email_status: existing?.email_status || "not_sent",
      email_sent_at: existing?.email_sent_at || null,
      email_sent_count: existing?.email_sent_count || 0,
      email_error: existing?.email_error || null,
      updated_at: nowIso,
    };

    const saved = await patchFirestoreDoc(
      "event_certificates",
      token,
      record as unknown as Record<string, unknown>,
      false,
      serviceToken,
    );
    if (!saved) {
      return { success: false, error: "Failed to save volunteer certificate record in Firestore." };
    }

    return { success: true, certificate: record, verifyUrl };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to generate volunteer certificate.") };
  }
}

/**
 * Executive Organizer: Ensures volunteer certificate exists, renders `volunteer_appreciation` email,
 * and dispatches via n8n `/webhook/api/send-certificate-email` with the PDF attached.
 */
export async function sendVolunteerAppreciationEmailAction(
  eventId: string,
  applicationId: string,
  options?: { recipientNameOverride?: string; forceRegenerate?: boolean },
): Promise<{ success: boolean; certificate?: EventCertificateRecord; error?: string }> {
  try {
    if (!(await isAuthorizedExecutiveOrganizerSession())) {
      return { success: false, error: "Unauthorized: Organizer access required." };
    }

    const genRes = await generateVolunteerCertificateAction(eventId, applicationId, options);
    if (!genRes.success || !genRes.certificate || !genRes.verifyUrl) {
      return { success: false, error: genRes.error || "Failed to prepare volunteer certificate." };
    }

    const cert = genRes.certificate;
    const recipientEmail = (cert.recipient_email || "").trim();
    if (!recipientEmail) {
      return { success: false, error: "Volunteer does not have an email address." };
    }

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const [eventDoc, privateCfg] = await Promise.all([
      getFirestoreDoc("events", eventId, serviceToken) as unknown as Promise<FirestoreEvent | null>,
      getFirestoreDoc(
        "event_volunteer_private",
        eventId,
        serviceToken,
      ) as unknown as Promise<EventVolunteerPrivateConfig | null>,
    ]);
    if (!eventDoc) return { success: false, error: "Event not found." };

    const replyContactEmail = privateCfg?.reply_contact_email?.trim() || "info@gdgjakarta.org";
    const rendered = buildRenderedEmailForAttendee({
      templateKey: "volunteer_appreciation",
      attendee: {
        name: cert.recipient_name,
        email: recipientEmail,
      },
      event: eventDoc,
      volunteerRole: cert.presenter_role || "Volunteer",
      replyContactEmail,
      certificateUrl: genRes.verifyUrl,
      certificateCode: cert.certificate_code || cert.token,
    });

    const attachmentFileName = `Volunteer Certificate of Appreciation - ${cert.recipient_name} - ${eventDoc.title || "GDG Jakarta"}.pdf`;

    try {
      await callSendCertificateEmailWebhook({
        first_name: rendered.firstName,
        last_name: rendered.lastName,
        email: recipientEmail,
        subjectEmail: rendered.subjectEmail,
        bodyEmail: rendered.bodyEmail,
        attachmentUrl: cert.pdf_url,
        attachmentFileName,
      });

      const nowIso = new Date().toISOString();
      const nextCount = (cert.email_sent_count || 0) + 1;
      await patchFirestoreDoc(
        "event_certificates",
        cert.id,
        {
          email_status: "sent",
          email_sent_at: nowIso,
          email_sent_count: nextCount,
          email_error: null,
          updated_at: nowIso,
        },
        true,
        serviceToken,
      );

      return {
        success: true,
        certificate: {
          ...cert,
          email_status: "sent",
          email_sent_at: nowIso,
          email_sent_count: nextCount,
          email_error: null,
          updated_at: nowIso,
        },
      };
    } catch (mailErr) {
      const errMsg = extractApiMessage(mailErr, "Failed to send volunteer appreciation email.");
      const nowIso = new Date().toISOString();
      await patchFirestoreDoc(
        "event_certificates",
        cert.id,
        {
          email_status: "failed",
          email_error: errMsg,
          updated_at: nowIso,
        },
        true,
        serviceToken,
      );
      return { success: false, error: errMsg, certificate: { ...cert, email_status: "failed", email_error: errMsg } };
    }
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to send volunteer appreciation email.") };
  }
}

/**
 * Authenticated Member: Lists active Volunteer Certificates of Appreciation belonging to the signed-in user.
 */
export async function listMyVolunteerCertificatesAction(): Promise<{
  success: boolean;
  certificates: EventCertificateRecord[];
  error?: string;
}> {
  try {
    const { cookies } = await import("next/headers");
    const cookieStore = await cookies();
    const rawToken = cookieStore.get("auth_token")?.value?.trim();
    if (!rawToken) {
      return { success: false, certificates: [], error: "Authentication required." };
    }

    const verified = await verifyFirebaseIdToken(rawToken);
    if (!verified.valid || !verified.uid || verified.emailVerified !== true) {
      return { success: false, certificates: [], error: "Authentication with a verified email is required." };
    }

    const serviceToken = await getFirestoreServiceToken();
    const docs =
      (await queryFirestoreDocs<EventCertificateRecord>(
        "event_certificates",
        [
          {
            fieldFilter: {
              field: { fieldPath: "member_id" },
              op: "EQUAL",
              value: { stringValue: verified.uid },
            },
          },
          {
            fieldFilter: {
              field: { fieldPath: "certificate_type" },
              op: "EQUAL",
              value: { stringValue: "volunteer" },
            },
          },
        ],
        undefined,
        serviceToken,
      )) || [];

    const active = docs.filter((c) => c.status === "active");
    active.sort((a, b) => (b.issued_at_millis || 0) - (a.issued_at_millis || 0));
    return { success: true, certificates: active };
  } catch (err) {
    return {
      success: false,
      certificates: [],
      error: extractApiMessage(err, "Failed to load volunteer certificates."),
    };
  }
}

async function resolveAttendeeCertificateContext(params: {
  eventId: string;
  registrationId: string;
  idToken: string;
}): Promise<
  | { success: false; error: string }
  | {
      success: true;
      uid: string;
      verifiedEmail: string;
      serviceToken: string;
      eventDoc: FirestoreEvent;
      regDoc: FirestoreRegistration;
      templateCfg: EventCertificateTemplateConfig;
      existing: EventCertificateRecord | null;
    }
> {
  if (!params.idToken?.trim()) {
    return { success: false, error: "Please sign in to access your certificate." };
  }

  const eventId = params.eventId?.trim();
  const registrationId = params.registrationId?.trim();
  if (
    !isValidEventId(eventId) ||
    !registrationId ||
    registrationId === "." ||
    registrationId === ".." ||
    /[\\/]/.test(registrationId)
  ) {
    return { success: false, error: "Invalid event or registration ID." };
  }

  const verified = await verifyFirebaseIdToken(params.idToken.trim());
  if (!verified.valid || !verified.uid || !verified.email) {
    return { success: false, error: "Your session expired. Please refresh and sign in again." };
  }
  if (verified.emailVerified !== true) {
    return {
      success: false,
      error: "Please verify your email address before accessing your attendance certificate.",
    };
  }

  const verifiedEmail = verified.email.toLowerCase().trim();
  const serviceToken = await getFirestoreServiceToken();

  const [eventDoc, regDoc] = await Promise.all([
    getFirestoreDoc("events", eventId, serviceToken) as Promise<FirestoreEvent | null>,
    getFirestoreDoc("event_registrations", registrationId, serviceToken) as Promise<FirestoreRegistration | null>,
  ]);

  if (!eventDoc) {
    return { success: false, error: "Event not found." };
  }
  if (!regDoc || regDoc.event_id !== eventId) {
    return { success: false, error: "Registration record not found for this event." };
  }

  const ownsRegistration =
    regDoc.member_id === verified.uid || (regDoc.member_email || "").toLowerCase().trim() === verifiedEmail;
  if (!ownsRegistration) {
    return { success: false, error: "You are not authorized to claim a certificate for this registration." };
  }

  if (!isRegistrationEligibleForAttendanceCertificate(regDoc)) {
    return {
      success: false,
      error: "Attendance certificates are only available for attendees who checked in at the main event.",
    };
  }

  const templateCfg = eventDoc.certificate_config?.attendance;
  if (!templateCfg?.enabled || templateCfg.paused) {
    return { success: false, error: "Attendance certificates are not enabled or are currently paused for this event." };
  }

  if (!isEventWrappedUpForCertificates(eventDoc)) {
    return {
      success: false,
      error: "Attendance certificates are not yet available for this event.",
    };
  }

  // Deduplicate using server-verified registration ownership via serviceToken
  const existingList =
    (await queryFirestoreDocs<EventCertificateRecord>(
      "event_certificates",
      [
        {
          fieldFilter: {
            field: { fieldPath: "event_id" },
            op: "EQUAL",
            value: { stringValue: eventId },
          },
        },
        {
          fieldFilter: {
            field: { fieldPath: "registration_id" },
            op: "EQUAL",
            value: { stringValue: registrationId },
          },
        },
        {
          fieldFilter: {
            field: { fieldPath: "certificate_type" },
            op: "EQUAL",
            value: { stringValue: "attendance" },
          },
        },
      ],
      10,
      serviceToken,
    )) || [];

  const existing = existingList.find((c) => c.status === "active") ?? null;

  return {
    success: true,
    uid: verified.uid,
    verifiedEmail,
    serviceToken,
    eventDoc,
    regDoc,
    templateCfg,
    existing,
  };
}

/**
 * Attendee Self-Service: Generates an unsigned preview PDF before issuing an Attendance Certificate.
 * If an active certificate already exists, returns it immediately so the UI can skip confirmation.
 */
export async function previewAttendanceCertificateAction(params: {
  eventId: string;
  registrationId: string;
  idToken: string;
  recipientName?: string;
}): Promise<{
  success: boolean;
  existingCertificate?: EventCertificateRecord;
  verifyUrl?: string;
  pdfBase64?: string;
  defaultName?: string;
  resolvedName?: string;
  error?: string;
}> {
  try {
    const ctx = await resolveAttendeeCertificateContext(params);
    if (!ctx.success) {
      return { success: false, error: ctx.error };
    }

    if (ctx.existing) {
      return {
        success: true,
        existingCertificate: ctx.existing,
        verifyUrl: buildCertificateVerifyUrl(ctx.existing.token),
      };
    }

    const cleanEventId = params.eventId.trim();
    const defaultName = ctx.regDoc.member_name?.trim() || "Attendee";
    const resolvedName = sanitizeRecipientName(params.recipientName) || defaultName;
    const sampleToken = "cert_00000000000000000000000000000000";

    const pdfBytes = await generatePdfBytesForTemplate({
      templateCfg: ctx.templateCfg,
      type: "attendance",
      eventTitle: ctx.eventDoc.title || "GDG Jakarta Event",
      eventDate: ctx.eventDoc.start_date,
      recipientName: resolvedName,
      role: "Attendee",
      certificateCode: buildCertificateCode(cleanEventId, sampleToken),
      verifyUrl: buildCertificateVerifyUrl(sampleToken),
      skipSign: true,
    });

    return {
      success: true,
      pdfBase64: Buffer.from(pdfBytes).toString("base64"),
      defaultName,
      resolvedName,
    };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to preview your attendance certificate.") };
  }
}

/**
 * Attendee Self-Service: Lazily generates (or returns cached) Attendance Certificate after wrap-up.
 * Cryptographically verifies the Firebase ID token (with emailVerified) BEFORE calling n8n, R2, or writing via serviceToken.
 */
export async function claimAttendanceCertificateAction(params: {
  eventId: string;
  registrationId: string;
  idToken: string;
  recipientName?: string;
}): Promise<{ success: boolean; certificate?: EventCertificateRecord; verifyUrl?: string; error?: string }> {
  try {
    const ctx = await resolveAttendeeCertificateContext(params);
    if (!ctx.success) {
      return { success: false, error: ctx.error };
    }

    if (ctx.existing) {
      return {
        success: true,
        certificate: ctx.existing,
        verifyUrl: buildCertificateVerifyUrl(ctx.existing.token),
      };
    }

    const cleanEventId = params.eventId.trim();
    const { eventDoc, regDoc, templateCfg, serviceToken, verifiedEmail } = ctx;
    const verified = { uid: ctx.uid };
    const token = generateCertificateToken();
    const certCode = buildCertificateCode(cleanEventId, token);
    const verifyUrl = buildCertificateVerifyUrl(token);
    const recipientName = sanitizeRecipientName(params.recipientName) || regDoc.member_name?.trim() || "Attendee";

    const pdfBytes = await generatePdfBytesForTemplate({
      templateCfg,
      type: "attendance",
      eventTitle: eventDoc.title || "GDG Jakarta Event",
      eventDate: eventDoc.start_date,
      recipientName,
      role: "Attendee",
      certificateCode: certCode,
      verifyUrl,
    });

    const prefix = `community-dashboard/events/${cleanEventId}/certificates/attendance`;
    const fileName = `${sanitizeSlug(recipientName)}-${token.slice(0, 16)}.pdf`;
    const uploaded = await uploadMediaObject(prefix, fileName, pdfBytes, {
      contentType: "application/pdf",
      customMetadata: {
        eventId: cleanEventId,
        certificateType: "attendance",
        registrationId: params.registrationId,
      },
    });

    if (!uploaded.success || !uploaded.item) {
      return { success: false, error: uploaded.error || "Failed to store generated certificate." };
    }

    const nowIso = new Date().toISOString();
    const record: EventCertificateRecord = {
      id: token,
      token,
      certificate_code: certCode,
      certificate_type: "attendance",
      event_id: cleanEventId,
      event_title: eventDoc.title || "GDG Jakarta Event",
      event_date: eventDoc.start_date || "",
      registration_id: params.registrationId,
      speaker_confirmation_id: null,
      member_id: verified.uid,
      recipient_name: recipientName,
      recipient_email: verifiedEmail,
      presenter_role: "Attendee",
      talk_title: null,
      engine: templateCfg.engine,
      pdf_url: uploaded.item.url,
      pdf_key: uploaded.item.key,
      sha256: sha256Hex(pdfBytes),
      status: "active",
      issued_at: nowIso,
      issued_at_millis: Date.now(),
      revoked_at: null,
      email_status: "not_sent",
      email_sent_at: null,
      email_sent_count: 0,
      email_error: null,
      updated_at: nowIso,
    };

    const saved = await patchFirestoreDoc(
      "event_certificates",
      token,
      record as unknown as Record<string, unknown>,
      false,
      serviceToken,
    );

    if (!saved) {
      return { success: false, error: "Failed to persist your certificate record. Please try again." };
    }

    return {
      success: true,
      certificate: record,
      verifyUrl,
    };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to generate your attendance certificate.") };
  }
}

/**
 * Public: Retrieves a certificate by opaque token for /certificates/[token].
 * Strips recipient_email so private emails are never exposed publicly.
 */
export async function getPublicCertificateByTokenAction(
  token: string,
): Promise<{ success: boolean; certificate?: Omit<EventCertificateRecord, "recipient_email"> | null; error?: string }> {
  try {
    const clean = token?.trim();
    if (!clean || !/^cert_[a-f0-9]{32}$/.test(clean)) {
      return { success: false, error: "Invalid certificate link." };
    }

    const serviceToken = await getFirestoreServiceToken();
    const doc = (await getFirestoreDoc(
      "event_certificates",
      clean,
      serviceToken,
    )) as unknown as EventCertificateRecord | null;
    if (!doc) {
      return { success: true, certificate: null };
    }

    const { recipient_email: _redacted, ...publicCert } = doc;
    return { success: true, certificate: publicCert };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to verify certificate.") };
  }
}
