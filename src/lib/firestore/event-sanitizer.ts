import { sanitizePublicCfpConfig } from "@/lib/cfp/validation";
import type { FirestoreEvent } from "@/lib/firestore/types";
import { sanitizePublicVolunteerConfig } from "@/lib/volunteers/validation";

/**
 * Strips private, operational, and secret fields from a Firestore event document
 * before returning it to unauthenticated or non-team clients.
 * Virtual venue join links are withheld unless the caller is authorized to see them.
 * Operational printer configuration is withheld unless `includeOperationalConfig` is true.
 */
export function sanitizePublicEventForClient(
  event: FirestoreEvent,
  opts?: { includeVirtualLinks?: boolean; includeOperationalConfig?: boolean },
): FirestoreEvent {
  const {
    vouchers: _vouchers,
    webhook_url: _webhookUrl,
    payment_webhook_url: _paymentWebhookUrl,
    email_templates: _emailTemplates,
    drive_workspace: _driveWorkspace,
    registration_late_invite_token_hash: _regInviteHash,
    speaker_config: rawSpeakerConfig,
    sponsor_config: rawSponsorConfig,
    volunteer_config: rawVolunteerConfig,
    cfp_config: rawCfpConfig,
    certificate_config: rawCertificateConfig,
    ...rest
  } = event as FirestoreEvent & Record<string, unknown>;

  // Strip untyped legacy/extra secret aliases if present on raw documents
  delete rest.cfp_late_invite_token_hash;
  delete rest.volunteer_late_invite_token_hash;
  delete rest.internal_notes;
  delete rest.private_notes;
  delete rest.bevy_sync_metadata;

  if (!opts?.includeOperationalConfig) {
    delete rest.printer_config;
  }

  if (!opts?.includeVirtualLinks) {
    delete rest.attendee_virtual_venue_link;
    delete rest.join_virtual_event_url;
    delete rest.virtual_event_instructions;
    delete rest.virtual_url;
    delete rest.meeting_url;
    delete rest.stream_url;
    delete rest.join_url;
    delete rest.online_event_url;
    if (rest.venue && typeof rest.venue === "object") {
      const safeVenue = { ...(rest.venue as Record<string, unknown>) };
      delete safeVenue.meeting_url;
      delete safeVenue.virtual_url;
      rest.venue = safeVenue;
    }
  }

  let sanitizedSpeakerConfig: FirestoreEvent["speaker_config"];
  if (rawSpeakerConfig && typeof rawSpeakerConfig === "object") {
    const {
      share_token: _shareToken,
      calendar_webhook_url: _calendarWebhook,
      webhook_url: _speakerWebhook,
      ...safeSpeaker
    } = rawSpeakerConfig as NonNullable<FirestoreEvent["speaker_config"]> & { webhook_url?: unknown };
    sanitizedSpeakerConfig = {
      ...safeSpeaker,
      share_token: "",
    };
  }

  let sanitizedSponsorConfig: FirestoreEvent["sponsor_config"];
  if (rawSponsorConfig && typeof rawSponsorConfig === "object") {
    const {
      share_token: _shareToken,
      webhook_url: _sponsorWebhook,
      private_notes: _privateNotes,
      ...safeSponsor
    } = rawSponsorConfig as NonNullable<FirestoreEvent["sponsor_config"]> & {
      webhook_url?: unknown;
      private_notes?: unknown;
    };
    sanitizedSponsorConfig = {
      ...safeSponsor,
      share_token: "",
    };
  }

  let sanitizedVolunteerConfig: FirestoreEvent["volunteer_config"];
  if (rawVolunteerConfig && typeof rawVolunteerConfig === "object") {
    const cleaned = sanitizePublicVolunteerConfig(rawVolunteerConfig) as Record<string, unknown>;
    delete cleaned.late_invite_token_hash;
    delete cleaned.webhook_url;
    delete cleaned.internal_notes;
    sanitizedVolunteerConfig = cleaned as unknown as FirestoreEvent["volunteer_config"];
  }

  let sanitizedCfpConfig: FirestoreEvent["cfp_config"];
  if (rawCfpConfig && typeof rawCfpConfig === "object") {
    const cleaned = sanitizePublicCfpConfig(rawCfpConfig) as Record<string, unknown>;
    delete cleaned.late_invite_token_hash;
    delete cleaned.webhook_url;
    delete cleaned.internal_notes;
    sanitizedCfpConfig = cleaned as unknown as FirestoreEvent["cfp_config"];
  }

  let sanitizedCertificateConfig: FirestoreEvent["certificate_config"];
  if (rawCertificateConfig && typeof rawCertificateConfig === "object") {
    const certCfg = rawCertificateConfig as NonNullable<FirestoreEvent["certificate_config"]>;
    const projected: Record<string, { enabled: boolean }> = {};
    if (certCfg.attendance && typeof certCfg.attendance === "object") {
      projected.attendance = { enabled: Boolean(certCfg.attendance.enabled) };
    }
    if (certCfg.speaker && typeof certCfg.speaker === "object") {
      projected.speaker = { enabled: Boolean(certCfg.speaker.enabled) };
    }
    if (Object.keys(projected).length > 0) {
      sanitizedCertificateConfig = projected as unknown as FirestoreEvent["certificate_config"];
    }
  }

  return {
    ...rest,
    ...(sanitizedSpeakerConfig ? { speaker_config: sanitizedSpeakerConfig } : {}),
    ...(sanitizedSponsorConfig ? { sponsor_config: sanitizedSponsorConfig } : {}),
    ...(sanitizedVolunteerConfig ? { volunteer_config: sanitizedVolunteerConfig } : {}),
    ...(sanitizedCfpConfig ? { cfp_config: sanitizedCfpConfig } : {}),
    ...(sanitizedCertificateConfig ? { certificate_config: sanitizedCertificateConfig } : {}),
  } as FirestoreEvent;
}
