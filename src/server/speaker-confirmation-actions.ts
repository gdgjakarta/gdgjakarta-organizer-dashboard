"use server";

import { revalidatePath } from "next/cache";

import {
  type AccessibilityFields,
  stripAccessibilityFields,
  validateAccessibilityInput,
} from "@/lib/accessibility/schema";
import {
  type BevyImageUploadResponse,
  createBevyPerson,
  getBevyPerson,
  updateBevyEvent,
  updateBevyPerson,
  uploadBevyImage,
} from "@/lib/bevy/client";
import { SPEAKER_ROLES_CONFIG, type SpeakerRoleKey } from "@/lib/bevy/speakers";
import type { BevySpeaker } from "@/lib/bevy/types";
import {
  getCleanDefaultTemplateDataForType,
  getDefaultTemplateByKey,
  interpolateTemplateHtml,
  splitFullName,
} from "@/lib/events/email-templates";
import { DEFAULT_SPEAKER_CUSTOM_SWAGS, DEFAULT_SPEAKER_HANDBOOK_MARKDOWN } from "@/lib/events/speaker-handbook";
import type {
  EventPresentationSlide,
  EventSpeakerConfig,
  EventSpeakerConfirmation,
  FirestoreEvent,
} from "@/lib/firestore/types";
import { SPEAKER_SLIDE_TEMPLATE_PRESETS } from "@/lib/firestore/types";
import { assertSafeWebhookUrl } from "@/lib/security/webhook-validator";
import { extractApiMessage } from "@/lib/utils";
import { generateGeminiContent } from "@/server/gemini";
import { type GenerateSpeakerBioCoreResult, generateSpeakerBioCore } from "@/server/speaker-ai-service";

import { isAuthorizedOrganizerSession } from "./auth-guard";
import { sendEmailDirectInternal } from "./email-template-actions";
import {
  deleteFirestoreDoc,
  getFirestoreDoc,
  getFirestoreEventByIdServer,
  getFirestoreServiceToken,
  patchFirestoreDoc,
  queryFirestoreDocs,
} from "./firestore-admin";
import { randomBytes, timingSafeEqual } from "node:crypto";

const generateToken = (prefix: string, bytes = 12) => `${prefix}_${randomBytes(bytes).toString("hex")}`;

function tokensMatch(expected?: string | null, provided?: string | null): boolean {
  const a = expected?.trim() ?? "";
  const b = provided?.trim() ?? "";
  if (!a || !b) return false;
  const bufA = Buffer.from(a, "utf-8");
  const bufB = Buffer.from(b, "utf-8");
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export type PublicEventSpeakerConfig = Omit<EventSpeakerConfig, "share_token" | "calendar_webhook_url">;

function sanitizePublicSpeakerConfig(config: EventSpeakerConfig): PublicEventSpeakerConfig {
  const { share_token: _shareToken, calendar_webhook_url: _webhookUrl, ...safe } = config;
  return safe;
}

function buildSpeakerConfirmationDocId(eventId: string | number, email: string): string {
  const sanitized = email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 75);
  return `spkconf_${String(eventId)}_${sanitized}`;
}

/**
 * Gets or initializes speaker configuration for an event.
 */
export async function getOrInitEventSpeakerConfigAction(
  eventId: string | number,
): Promise<{ success: boolean; config?: EventSpeakerConfig; error?: string }> {
  try {
    if (!(await isAuthorizedOrganizerSession())) {
      return {
        success: false,
        error: "Unauthorized: Organizer session required to access speaker configuration.",
      };
    }

    const eventDoc = await getFirestoreEventByIdServer(String(eventId));
    let config = eventDoc?.speaker_config;

    // Ensure custom_swags defaults to DEFAULT_SPEAKER_CUSTOM_SWAGS if empty or not set
    const resolvedCustomSwags =
      config?.custom_swags && config.custom_swags.length > 0 ? config.custom_swags : DEFAULT_SPEAKER_CUSTOM_SWAGS;

    if (!config?.share_token || !config?.custom_swags || config.custom_swags.length === 0) {
      config = {
        enabled: config?.enabled ?? true,
        share_token: config?.share_token || generateToken("spk", 12),
        auto_send_invitation: config?.auto_send_invitation ?? true,
        handbook_format: config?.handbook_format || "markdown",
        handbook_content: config?.handbook_content || DEFAULT_SPEAKER_HANDBOOK_MARKDOWN,
        active_slide_preset: config?.active_slide_preset || "gdg_default",
        custom_slide_template_url: config?.custom_slide_template_url,
        require_presentation_slides: config?.require_presentation_slides ?? true,
        allow_session_co_speakers: config?.allow_session_co_speakers ?? false,
        max_photo_size_mb: config?.max_photo_size_mb ?? 5,
        show_swag_section: config?.show_swag_section ?? true,
        selected_merchandise_ids: config?.selected_merchandise_ids,
        custom_swags: resolvedCustomSwags,
        updated_at: new Date().toISOString(),
      };

      const serviceToken = await getFirestoreServiceToken();
      await patchFirestoreDoc(
        "events",
        String(eventId),
        { speaker_config: config as unknown as Record<string, unknown> },
        true,
        serviceToken,
      );
      revalidatePath(`/dashboard/events/${eventId}`);
    } else {
      config = {
        ...config,
        custom_swags: resolvedCustomSwags,
      };
    }

    return { success: true, config };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to get speaker configuration.") };
  }
}

/**
 * Updates speaker configuration for an event.
 */
export async function updateEventSpeakerConfigAction(
  eventId: string | number,
  config: Partial<EventSpeakerConfig>,
): Promise<{ success: boolean; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  try {
    const existing = await getFirestoreEventByIdServer(String(eventId));
    const mergedConfig: EventSpeakerConfig = {
      enabled: config.enabled ?? existing?.speaker_config?.enabled ?? true,
      share_token: config.share_token || existing?.speaker_config?.share_token || generateToken("spk", 12),
      auto_send_invitation: config.auto_send_invitation ?? existing?.speaker_config?.auto_send_invitation ?? true,
      calendar_webhook_url: config.calendar_webhook_url ?? existing?.speaker_config?.calendar_webhook_url,
      calendar_email: config.calendar_email ?? existing?.speaker_config?.calendar_email ?? "info@gdgjakarta.org",
      auto_create_calendar_event:
        config.auto_create_calendar_event ?? existing?.speaker_config?.auto_create_calendar_event ?? true,
      calendar_invites: {
        ...(existing?.speaker_config?.calendar_invites || {}),
        ...(config.calendar_invites || {}),
      },
      handbook_format: config.handbook_format ?? existing?.speaker_config?.handbook_format ?? "markdown",
      handbook_content:
        config.handbook_content ?? existing?.speaker_config?.handbook_content ?? DEFAULT_SPEAKER_HANDBOOK_MARKDOWN,
      active_slide_preset: config.active_slide_preset ?? existing?.speaker_config?.active_slide_preset ?? "gdg_default",
      custom_slide_template_url:
        config.custom_slide_template_url ?? existing?.speaker_config?.custom_slide_template_url,
      require_presentation_slides:
        config.require_presentation_slides ?? existing?.speaker_config?.require_presentation_slides ?? true,
      allow_session_co_speakers:
        config.allow_session_co_speakers ?? existing?.speaker_config?.allow_session_co_speakers ?? false,
      max_photo_size_mb: config.max_photo_size_mb ?? existing?.speaker_config?.max_photo_size_mb ?? 5,
      show_swag_section: config.show_swag_section ?? existing?.speaker_config?.show_swag_section ?? true,
      selected_merchandise_ids: config.selected_merchandise_ids ?? existing?.speaker_config?.selected_merchandise_ids,
      custom_swags: config.custom_swags ?? existing?.speaker_config?.custom_swags ?? DEFAULT_SPEAKER_CUSTOM_SWAGS,
      updated_at: new Date().toISOString(),
    };

    const serviceToken = await getFirestoreServiceToken();
    await patchFirestoreDoc(
      "events",
      String(eventId),
      { speaker_config: mergedConfig as unknown as Record<string, unknown> },
      true,
      serviceToken,
    );
    revalidatePath(`/dashboard/events/${eventId}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to update speaker configuration.") };
  }
}

/**
 * Regenerates the shareable speaker confirmation token for an event.
 */
export async function regenerateSpeakerShareTokenAction(
  eventId: string | number,
): Promise<{ success: boolean; new_token?: string; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  try {
    const newToken = generateToken("spk", 12);
    const existing = await getFirestoreEventByIdServer(String(eventId));
    const currentConfig = existing?.speaker_config;
    const updatedConfig: EventSpeakerConfig = {
      enabled: currentConfig?.enabled ?? true,
      share_token: newToken,
      auto_send_invitation: currentConfig?.auto_send_invitation ?? true,
      calendar_webhook_url: currentConfig?.calendar_webhook_url,
      calendar_email: currentConfig?.calendar_email ?? "info@gdgjakarta.org",
      auto_create_calendar_event: currentConfig?.auto_create_calendar_event ?? true,
      calendar_invites: currentConfig?.calendar_invites,
      handbook_format: currentConfig?.handbook_format ?? "markdown",
      handbook_content: currentConfig?.handbook_content ?? DEFAULT_SPEAKER_HANDBOOK_MARKDOWN,
      active_slide_preset: currentConfig?.active_slide_preset ?? "gdg_default",
      custom_slide_template_url: currentConfig?.custom_slide_template_url,
      require_presentation_slides: currentConfig?.require_presentation_slides ?? true,
      allow_session_co_speakers: currentConfig?.allow_session_co_speakers ?? false,
      max_photo_size_mb: currentConfig?.max_photo_size_mb ?? 5,
      show_swag_section: currentConfig?.show_swag_section ?? true,
      selected_merchandise_ids: currentConfig?.selected_merchandise_ids,
      custom_swags: currentConfig?.custom_swags ?? DEFAULT_SPEAKER_CUSTOM_SWAGS,
      updated_at: new Date().toISOString(),
    };

    const serviceToken = await getFirestoreServiceToken();
    const saved = await patchFirestoreDoc(
      "events",
      String(eventId),
      { speaker_config: updatedConfig as unknown as Record<string, unknown> },
      true,
      serviceToken,
    );
    if (!saved) {
      return { success: false, error: "Failed to persist new share token to Firestore." };
    }

    revalidatePath(`/dashboard/events/${eventId}`);
    revalidatePath(`/events/${eventId}/speaker-confirmation`);
    revalidatePath(`/events/${eventId}/speaker-handbook`);
    return { success: true, new_token: newToken };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to regenerate share token.") };
  }
}

async function validateSpeakerShareTokenInternal(
  eventId: string | number,
  token: string,
): Promise<{ success: boolean; event?: FirestoreEvent; serviceToken?: string; error?: string }> {
  const serviceToken = await getFirestoreServiceToken();
  const rawEvent = await getFirestoreDoc("events", String(eventId), serviceToken);
  if (!rawEvent) {
    return { success: false, error: "Event not found." };
  }

  const speakerConfig = rawEvent.speaker_config as EventSpeakerConfig | undefined;
  if (!tokensMatch(speakerConfig?.share_token, token)) {
    return { success: false, error: "Invalid or expired speaker confirmation link." };
  }

  if (speakerConfig?.enabled !== true) {
    return { success: false, error: "Speaker confirmations are closed for this event." };
  }

  const enrichedEvent = await getFirestoreEventByIdServer(String(eventId));
  const event: FirestoreEvent = {
    ...(enrichedEvent ?? ({ id: String(eventId) } as FirestoreEvent)),
    ...rawEvent,
    id: String(eventId),
    title: (rawEvent.title as string) || enrichedEvent?.title || "",
    start_date: (rawEvent.start_date as string) || enrichedEvent?.start_date || "",
    end_date: (rawEvent.end_date as string) || enrichedEvent?.end_date || "",
    venue: (rawEvent.venue as FirestoreEvent["venue"]) || enrichedEvent?.venue,
    picture_url: (rawEvent.picture_url as string) || enrichedEvent?.picture_url,
    banner_url: (rawEvent.banner_url as string) || enrichedEvent?.banner_url,
    status: (rawEvent.status as FirestoreEvent["status"]) || enrichedEvent?.status || "Published",
    speaker_config: speakerConfig,
  };

  return { success: true, event, serviceToken };
}

/**
 * Public: Retrieves sanitized speaker configuration for an event after validating the share token.
 * Strips share_token and calendar_webhook_url before returning to the browser.
 */
export async function getPublicEventSpeakerConfigAction(
  eventId: string | number,
  shareToken: string,
): Promise<{ success: boolean; config?: PublicEventSpeakerConfig; error?: string }> {
  try {
    const val = await validateSpeakerShareTokenInternal(eventId, shareToken);
    if (!val.success || !val.event?.speaker_config) {
      return { success: false, error: val.error || "Invalid or expired speaker confirmation link." };
    }

    return {
      success: true,
      config: sanitizePublicSpeakerConfig(val.event.speaker_config),
    };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to load speaker configuration.") };
  }
}

/**
 * Validates the event share token and retrieves event speaker metadata (sanitized for client use).
 */
export async function validateSpeakerShareTokenAction(
  eventId: string | number,
  token: string,
): Promise<{ success: boolean; event?: FirestoreEvent; error?: string }> {
  try {
    const val = await validateSpeakerShareTokenInternal(eventId, token);
    if (!val.success || !val.event) {
      return { success: false, error: val.error || "Invalid or expired speaker confirmation link." };
    }

    const sanitizedEvent: FirestoreEvent = val.event.speaker_config
      ? {
          ...val.event,
          speaker_config: sanitizePublicSpeakerConfig(val.event.speaker_config) as EventSpeakerConfig,
        }
      : val.event;

    return { success: true, event: sanitizedEvent };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to validate token.") };
  }
}

/**
 * Gets all speaker confirmations for an event (organizer only).
 */
export async function getEventSpeakerConfirmationsAction(
  eventId: string | number,
): Promise<{ success: boolean; confirmations?: EventSpeakerConfirmation[]; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  try {
    const serviceToken = await getFirestoreServiceToken();
    const confirmations = await queryFirestoreDocs<EventSpeakerConfirmation>(
      "event_speaker_confirmations",
      [
        {
          fieldFilter: {
            field: { fieldPath: "event_id" },
            op: "EQUAL",
            value: { stringValue: String(eventId) },
          },
        },
      ],
      undefined,
      serviceToken,
    );

    confirmations.sort(
      (a, b) => new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime(),
    );

    // Deduplicate by speaker_email or Bevy Person ID or full name (keeping the most recently updated record)
    const seenEmails = new Set<string>();
    const seenBevyIds = new Set<number>();
    const seenNames = new Set<string>();
    const deduped: EventSpeakerConfirmation[] = [];
    for (const c of confirmations) {
      if (c.id.startsWith("spkconf_test_")) continue;
      const cleanEmail = c.speaker_email?.trim().toLowerCase();
      const hasRealEmail = cleanEmail && cleanEmail !== "synced from event roster";
      const emailKey = hasRealEmail ? cleanEmail : "";
      const bevyId = c.bevy_person_id ? Number(c.bevy_person_id) : undefined;
      const nameKey = c.full_name?.trim().toLowerCase();

      // Check if already captured by real email, bevy ID, or name
      const alreadySeen =
        (emailKey && seenEmails.has(emailKey)) ||
        (bevyId && seenBevyIds.has(bevyId)) ||
        (nameKey && seenNames.has(nameKey));

      if (!alreadySeen) {
        if (emailKey) seenEmails.add(emailKey);
        if (bevyId) seenBevyIds.add(bevyId);
        if (nameKey) seenNames.add(nameKey);
        deduped.push(c);
      }
    }

    // Also merge any existing confirmed event.speakers from the event roster
    const event = await getFirestoreEventByIdServer(String(eventId));

    // Dynamic session title, slot & slide URL lookup map from event's presentation slides, sessions, and agenda
    const slidesMap = new Map<string, { sessionTitle?: string; sessionSlot?: string; slidesUrl?: string }>();
    if (event?.presentation_slides && Array.isArray(event.presentation_slides)) {
      for (const slide of event.presentation_slides) {
        if (!slide) continue;
        const slot = slide.time_slot
          ? `${slide.time_slot}${slide.title ? ` • ${slide.title}` : ""}`
          : slide.title || undefined;
        const slideUrl = slide.slides_url?.trim() || undefined;
        const sessionTitle = slide.title?.trim() || undefined;

        // Index by speaker name
        if (slide.speaker_name) {
          const names = slide.speaker_name.split(",").map((s) => s.trim().toLowerCase());
          for (const n of names) {
            if (n) slidesMap.set(n, { sessionTitle, sessionSlot: slot, slidesUrl: slideUrl });
          }
        }
        if (slide.speakers && Array.isArray(slide.speakers)) {
          for (const spk of slide.speakers) {
            if (spk.name) {
              slidesMap.set(spk.name.trim().toLowerCase(), { sessionTitle, sessionSlot: slot, slidesUrl: slideUrl });
            }
          }
        }
      }
    }

    // Also index breakout sessions if not already covered
    if (event?.sessions && Array.isArray(event.sessions)) {
      for (const sess of event.sessions) {
        if (!sess || !sess.title) continue;
        const sessionTitle = sess.title.trim();
        const slot = sess.time_slot ? `${sess.time_slot} • ${sessionTitle}` : sessionTitle;
        const slideUrl = sess.slides_url?.trim() || undefined;

        if (sess.speaker_name) {
          const names = sess.speaker_name.split(",").map((s) => s.trim().toLowerCase());
          for (const n of names) {
            if (n && !slidesMap.has(n)) {
              slidesMap.set(n, { sessionTitle, sessionSlot: slot, slidesUrl: slideUrl });
            }
          }
        }
      }
    }

    // Also inspect agenda items to match speaker names with activity/session titles
    if (event?.agenda) {
      const days = Array.isArray(event.agenda)
        ? event.agenda
        : (
            event.agenda as {
              days?: Array<{
                title?: string;
                items?: Array<{
                  activity?: string;
                  time?: string;
                  description?: string;
                  speakers?: Array<{ name?: string }>;
                }>;
                agenda?: Array<{
                  activity?: string;
                  time?: string;
                  description?: string;
                  speakers?: Array<{ name?: string }>;
                }>;
              }>;
            }
          ).days || [];

      for (let dIdx = 0; dIdx < days.length; dIdx++) {
        const day = days[dIdx];
        const trackName = (day as { title?: string }).title?.trim() || `Track ${dIdx + 1}`;
        const items =
          (
            day as {
              items?: Array<{
                activity?: string;
                time?: string;
                description?: string;
                speakers?: Array<{ name?: string }>;
              }>;
            }
          ).items ||
          (
            day as {
              agenda?: Array<{
                activity?: string;
                time?: string;
                description?: string;
                speakers?: Array<{ name?: string }>;
              }>;
            }
          ).agenda ||
          [];
        for (const item of items) {
          const actTitle = item.activity?.trim();
          if (!actTitle) continue;
          const timeLabel = item.time ? ` (${item.time})` : "";
          const slot = `[${trackName}] ${actTitle}${timeLabel}`;

          if (item.speakers && Array.isArray(item.speakers)) {
            for (const spk of item.speakers) {
              if (spk.name) {
                const n = spk.name.trim().toLowerCase();
                const existing = slidesMap.get(n);
                if (!existing) {
                  slidesMap.set(n, { sessionTitle: actTitle, sessionSlot: slot });
                } else {
                  if (!existing.sessionTitle) existing.sessionTitle = actTitle;
                  if (!existing.sessionSlot) existing.sessionSlot = slot;
                }
              }
            }
          }
        }
      }
    }

    const rosterByPersonId = new Map<number, Record<string, unknown>>();
    const rosterByEventPersonId = new Map<number, Record<string, unknown>>();
    const rosterByName = new Map<string, Record<string, unknown>>();
    const validPresenterRoles = new Set([
      "speakers",
      "panelists",
      "moderators",
      "facilitators",
      "hosts",
      "mentors",
      "judges",
    ]);

    if (event?.speakers && Array.isArray(event.speakers)) {
      for (const rawSpk of event.speakers) {
        if (!rawSpk) continue;
        const spk = rawSpk as unknown as Record<string, unknown>;
        const spkName = (
          (spk.full_name as string) || `${(spk.first_name as string) || ""} ${(spk.last_name as string) || ""}`
        ).trim();
        const spkEmail = ((spk.email as string) || "").trim().toLowerCase();
        const rawPersonId = spk.id ? Number(spk.id) : undefined;
        const rawEventPersonId = spk.event_person_id ? Number(spk.event_person_id) : undefined;
        const spkPersonId = rawPersonId || rawEventPersonId;

        if (rawPersonId) rosterByPersonId.set(rawPersonId, spk);
        if (rawEventPersonId) rosterByEventPersonId.set(rawEventPersonId, spk);
        if (spkName) rosterByName.set(spkName.toLowerCase(), spk);

        const alreadyListed =
          (spkEmail && seenEmails.has(spkEmail)) ||
          (rawPersonId && seenBevyIds.has(rawPersonId)) ||
          (rawEventPersonId && seenBevyIds.has(rawEventPersonId)) ||
          (spkName && seenNames.has(spkName.toLowerCase()));

        if (!alreadyListed && spkName) {
          // Check if an existing saved confirmation document exists in Firestore for this speaker
          const candidateDocIds = [
            (spk as Record<string, unknown>).confirmation_id as string | undefined,
            spkEmail && spkEmail !== "synced from event roster"
              ? buildSpeakerConfirmationDocId(eventId, spkEmail)
              : undefined,
            spkPersonId ? buildSpeakerConfirmationDocId(eventId, `speaker_${spkPersonId}@gdgjakarta.org`) : undefined,
            buildSpeakerConfirmationDocId(
              eventId,
              `speaker_${encodeURIComponent(spkName.toLowerCase().replace(/\s+/g, "_"))}@gdgjakarta.org`,
            ),
          ].filter(Boolean) as string[];

          let existingConfirmedDoc: EventSpeakerConfirmation | null = null;
          for (const candId of candidateDocIds) {
            const doc = (await getFirestoreDoc(
              "event_speaker_confirmations",
              candId,
              serviceToken,
            )) as unknown as EventSpeakerConfirmation | null;
            if (doc && String(doc.event_id) === String(eventId)) {
              existingConfirmedDoc = doc;
              break;
            }
          }

          if (existingConfirmedDoc) {
            const confirmedEmail = existingConfirmedDoc.speaker_email?.trim().toLowerCase();
            if (confirmedEmail && confirmedEmail !== "synced from event roster") {
              seenEmails.add(confirmedEmail);
            }
            if (existingConfirmedDoc.bevy_person_id) {
              seenBevyIds.add(Number(existingConfirmedDoc.bevy_person_id));
            }
            if (spkPersonId) seenBevyIds.add(spkPersonId);
            if (rawEventPersonId) seenBevyIds.add(rawEventPersonId);
            seenNames.add(spkName.toLowerCase());
            deduped.push(existingConfirmedDoc);
            continue;
          }

          if (spkEmail) seenEmails.add(spkEmail);
          if (rawPersonId) seenBevyIds.add(rawPersonId);
          if (rawEventPersonId) seenBevyIds.add(rawEventPersonId);
          seenNames.add(spkName.toLowerCase());

          const pictureObj = spk.picture as { url?: string; thumbnail_url?: string } | string | undefined;
          const fallbackProfileUrl =
            (spk.picture_url as string) ||
            (typeof pictureObj === "string" ? pictureObj : pictureObj?.url || pictureObj?.thumbnail_url) ||
            (spk.avatar_url as string) ||
            "";
          const rawRole = String(spk.speaker_type || "")
            .trim()
            .toLowerCase();
          const presenterRole = (
            validPresenterRoles.has(rawRole) ? rawRole : "speakers"
          ) as EventSpeakerConfirmation["presenter_role"];

          const matchedSession = slidesMap.get(spkName.toLowerCase());
          const resolvedTalkTitle =
            (spk.talk_title as string)?.trim() || matchedSession?.sessionTitle || `${spkName}'s Session`;

          deduped.push({
            id: `roster_${eventId}_${spkPersonId || encodeURIComponent(spkName)}`,
            event_id: String(eventId),
            event_title: event.title,
            full_name: spkName,
            display_name: spkName,
            job_title: (spk.title as string) || "Speaker",
            company_institution: (spk.company as string) || "",
            speaker_email: spkEmail || "Synced from Event Roster",
            speaker_profile_url: fallbackProfileUrl,
            presenter_role: presenterRole,
            linkedin_url: (spk.linkedin_url as string) || (spk.personal_linkedin_page as string) || undefined,
            twitter_url: (spk.personal_twitter as string) || (spk.twitter_url as string) || undefined,
            company_twitter_username:
              (spk.company_twitter as string) || (spk.company_twitter_username as string) || undefined,
            talk_title: resolvedTalkTitle,
            talk_type:
              (spk.speaker_type as EventSpeakerConfirmation["talk_type"]) ||
              (spk.talk_type as EventSpeakerConfirmation["talk_type"]) ||
              "Technical Talk (45 mins)",
            talk_description: (spk.bio as string) || "",
            biography: (spk.bio as string) || "",
            bevy_person_id: spkPersonId,
            bevy_synced: true,
            bevy_synced_at: event.updated_at || event.created_at || new Date().toISOString(),
            created_at: event.created_at || new Date().toISOString(),
            updated_at: event.updated_at || new Date().toISOString(),
          });
        }
      }
    }

    // Resolve session_slot, presentation_slides_url, canonical Bevy person ID, and roster fields for all deduped records
    const cleanStr = (s?: string | null) =>
      (s || "")
        .toLowerCase()
        .replace(/['"’]/g, "")
        .replace(/[^\w\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    // Build agenda lookup list for slot binding
    const agendaSlotCandidates: Array<{ value: string; activity: string; track?: string; time?: string }> = [];
    if (event?.agenda) {
      const days = Array.isArray(event.agenda)
        ? event.agenda
        : (
            event.agenda as {
              days?: Array<{
                title?: string;
                items?: Array<{ activity?: string; time?: string }>;
                agenda?: Array<{ activity?: string; time?: string }>;
              }>;
            }
          ).days || [];
      days.forEach((day, dIdx) => {
        const trackName = (day as { title?: string }).title?.trim() || `Track ${dIdx + 1}`;
        const items =
          (day as { items?: Array<{ activity?: string; time?: string }> }).items ||
          (day as { agenda?: Array<{ activity?: string; time?: string }> }).agenda ||
          [];
        items.forEach((item) => {
          const act = item.activity?.trim();
          if (act) {
            const timeLabel = item.time ? ` (${item.time})` : "";
            agendaSlotCandidates.push({
              value: `[${trackName}] ${act}${timeLabel}`,
              activity: act,
              track: trackName,
              time: item.time,
            });
          }
        });
      });
    }

    for (const item of deduped) {
      const match = slidesMap.get(item.full_name.trim().toLowerCase());
      if (match) {
        if ((!item.talk_title || item.talk_title === `${item.full_name}'s Session`) && match.sessionTitle) {
          item.talk_title = match.sessionTitle;
        }
        if (!item.session_slot && match.sessionSlot) {
          item.session_slot = match.sessionSlot;
        }
        if (!item.presentation_slides_url && match.slidesUrl) {
          item.presentation_slides_url = match.slidesUrl;
        }
      }

      // If session_slot is still empty, map it based on which agenda item the speaker/talk title is bound with
      if (
        !item.session_slot &&
        agendaSlotCandidates.length > 0 &&
        item.talk_title &&
        item.talk_title !== `${item.full_name}'s Session`
      ) {
        const cleanTalk = cleanStr(item.talk_title);
        // 1. Exact activity match
        let foundSlot = agendaSlotCandidates.find((s) => cleanStr(s.activity) === cleanTalk);
        // 2. Exact slot value match
        if (!foundSlot) {
          foundSlot = agendaSlotCandidates.find((s) => cleanStr(s.value) === cleanTalk);
        }
        // 3. Substring match (min 6 characters)
        if (!foundSlot && cleanTalk.length >= 6) {
          foundSlot = agendaSlotCandidates.find((s) => {
            const cleanAct = cleanStr(s.activity);
            if (cleanAct.length < 6) return false;
            return cleanTalk.includes(cleanAct) || cleanAct.includes(cleanTalk);
          });
        }
        if (foundSlot) {
          item.session_slot = foundSlot.value;
        }
      }

      const rosterMatch =
        (item.bevy_person_id ? rosterByPersonId.get(Number(item.bevy_person_id)) : undefined) ||
        (item.bevy_person_id ? rosterByEventPersonId.get(Number(item.bevy_person_id)) : undefined) ||
        rosterByName.get(item.full_name.trim().toLowerCase());

      if (rosterMatch) {
        if (rosterMatch.id) {
          item.bevy_person_id = Number(rosterMatch.id);
        }
        if ((!item.job_title || item.job_title === "Speaker") && typeof rosterMatch.title === "string") {
          item.job_title = rosterMatch.title || item.job_title;
        }
        if (!item.company_institution && typeof rosterMatch.company === "string") {
          item.company_institution = rosterMatch.company;
        }
        if (!item.linkedin_url && !item.linkedin_or_social_url) {
          const li = (rosterMatch.linkedin_url as string) || (rosterMatch.personal_linkedin_page as string);
          if (li) item.linkedin_url = li;
        }
        if (!item.twitter_url) {
          const tw = (rosterMatch.personal_twitter as string) || (rosterMatch.twitter_url as string);
          if (tw) item.twitter_url = tw;
        }
        if (!item.company_twitter_username) {
          const ctw = (rosterMatch.company_twitter as string) || (rosterMatch.company_twitter_username as string);
          if (ctw) item.company_twitter_username = ctw;
        }
        if (!item.talk_description && typeof rosterMatch.bio === "string") {
          item.talk_description = rosterMatch.bio;
        }
        if (!item.biography && typeof rosterMatch.bio === "string") {
          item.biography = rosterMatch.bio;
        }
      }
    }

    // Enrich missing Bevy person profile/social fields via GET /api/person/{personId}/
    const itemsToEnrich = deduped.filter(
      (item) =>
        Boolean(item.bevy_person_id) &&
        !item.linkedin_url &&
        !item.linkedin_or_social_url &&
        !item.twitter_url &&
        !item.company_twitter_username,
    );

    if (itemsToEnrich.length > 0) {
      const personResults = await Promise.allSettled(
        itemsToEnrich.map(async (item) => ({
          item,
          res: await getBevyPerson(Number(item.bevy_person_id), eventId),
        })),
      );

      for (const settled of personResults) {
        if (settled.status !== "fulfilled") continue;
        const { item, res } = settled.value;
        if (!res.success || !res.data) continue;
        const p = res.data;
        const pPicture = typeof p.picture === "string" ? p.picture : p.picture?.url || p.picture?.thumbnail_url || "";
        const pFullName = `${p.first_name || ""} ${p.last_name || ""}`.trim();

        if (!item.full_name && pFullName) item.full_name = pFullName;
        if ((!item.job_title || item.job_title === "Speaker") && p.title) item.job_title = p.title;
        if (!item.company_institution && p.company) item.company_institution = p.company;
        if (!item.speaker_profile_url && pPicture) item.speaker_profile_url = pPicture;
        if (!item.talk_description && p.bio) item.talk_description = p.bio;
        if (!item.biography && p.bio) item.biography = p.bio;
        if (!item.linkedin_url && !item.linkedin_or_social_url && p.personal_linkedin_page) {
          item.linkedin_url = p.personal_linkedin_page;
        }
        if (!item.twitter_url && p.personal_twitter) item.twitter_url = p.personal_twitter;
        if (!item.company_twitter_username && p.company_twitter) {
          item.company_twitter_username = p.company_twitter;
        }
      }
    }

    return { success: true, confirmations: deduped };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to get speaker confirmations.") };
  }
}

export interface DeleteSpeakerConfirmationTarget {
  bevy_person_id?: number | null;
  full_name?: string;
  speaker_email?: string;
  presenter_role?: EventSpeakerConfirmation["presenter_role"];
}

function matchesRosterSpeaker(
  rawSpeaker: BevySpeaker,
  criteria: {
    confirmationId?: string;
    personId?: number;
    email?: string;
    fullName?: string;
  },
): boolean {
  const spk = rawSpeaker as unknown as Record<string, unknown>;
  if (criteria.confirmationId && spk.confirmation_id === criteria.confirmationId) {
    return true;
  }

  if (criteria.personId) {
    const rawId = spk.id ? Number(spk.id) : undefined;
    const rawEventPersonId = spk.event_person_id ? Number(spk.event_person_id) : undefined;
    if (rawId === criteria.personId || rawEventPersonId === criteria.personId) {
      return true;
    }
  }

  if (criteria.email) {
    const spkEmail = String(spk.email || "")
      .trim()
      .toLowerCase();
    if (spkEmail && spkEmail === criteria.email) {
      return true;
    }
  }

  if (criteria.fullName) {
    const spkName = (String(spk.full_name || "") || `${String(spk.first_name || "")} ${String(spk.last_name || "")}`)
      .trim()
      .toLowerCase();
    if (spkName && spkName === criteria.fullName) {
      return true;
    }
  }

  return false;
}

/**
 * Deletes a speaker confirmation, removes the speaker from the Firestore event roster,
 * and detaches them from the Bevy event presenter arrays (organizer only).
 */
export async function deleteSpeakerConfirmationAction(
  confirmationId: string,
  eventId: string | number,
  target?: DeleteSpeakerConfirmationTarget,
): Promise<{ success: boolean; bevyDetached?: boolean; bevyWarning?: string; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  try {
    const serviceToken = await getFirestoreServiceToken();
    const isSyntheticRosterRow = confirmationId.startsWith("roster_");
    let existingDoc: EventSpeakerConfirmation | null = null;

    if (!isSyntheticRosterRow) {
      existingDoc = (await getFirestoreDoc(
        "event_speaker_confirmations",
        confirmationId,
        serviceToken,
      )) as unknown as EventSpeakerConfirmation | null;

      const deleted = await deleteFirestoreDoc("event_speaker_confirmations", confirmationId, serviceToken);
      if (!deleted) {
        return { success: false, error: "Failed to delete speaker confirmation from Firestore." };
      }
    }

    // Derive matching criteria from the deleted doc, caller target, or synthetic roster_<eventId>_<key> ID
    const rosterPrefix = `roster_${String(eventId)}_`;
    const syntheticSuffix = confirmationId.startsWith(rosterPrefix) ? confirmationId.slice(rosterPrefix.length) : "";
    const syntheticNumericId = /^\d+$/.test(syntheticSuffix) ? Number(syntheticSuffix) : undefined;
    const syntheticName =
      syntheticSuffix && !syntheticNumericId
        ? (() => {
            try {
              return decodeURIComponent(syntheticSuffix).trim().toLowerCase();
            } catch {
              return syntheticSuffix.trim().toLowerCase();
            }
          })()
        : "";

    const rawEmail = (existingDoc?.speaker_email || target?.speaker_email || "").trim().toLowerCase();
    const matchCriteria = {
      confirmationId: isSyntheticRosterRow ? undefined : confirmationId,
      personId: Number(existingDoc?.bevy_person_id || target?.bevy_person_id || syntheticNumericId || 0) || undefined,
      email: rawEmail && rawEmail !== "synced from event roster" ? rawEmail : undefined,
      fullName: (existingDoc?.full_name || target?.full_name || syntheticName || "").trim().toLowerCase() || undefined,
    };

    let bevyDetached = false;
    let bevyWarning: string | undefined;

    if (matchCriteria.confirmationId || matchCriteria.personId || matchCriteria.email || matchCriteria.fullName) {
      const eventDoc = await getFirestoreEventByIdServer(String(eventId));
      if (eventDoc) {
        const roleUpdates: Partial<Record<SpeakerRoleKey, BevySpeaker[]>> = {};

        for (const role of SPEAKER_ROLES_CONFIG) {
          const currentList = eventDoc[role.key];
          if (!Array.isArray(currentList) || currentList.length === 0) continue;
          const filtered = (currentList as BevySpeaker[]).filter((spk) => !matchesRosterSpeaker(spk, matchCriteria));
          if (filtered.length !== currentList.length) {
            roleUpdates[role.key] = filtered;
          }
        }

        if (Object.keys(roleUpdates).length > 0) {
          const patched = await patchFirestoreDoc(
            "events",
            String(eventId),
            roleUpdates as unknown as Record<string, unknown>,
            true,
            serviceToken,
          );
          if (!patched) {
            return { success: false, error: "Failed to remove speaker from event roster in Firestore." };
          }

          const bevyRes = await updateBevyEvent(eventId, roleUpdates);
          if (bevyRes.success) {
            bevyDetached = true;
          } else {
            bevyWarning = bevyRes.error || "Unknown Bevy API error";
            console.warn(`[deleteSpeakerConfirmationAction] Failed detaching speaker from Bevy:`, bevyWarning);
          }
        }
      }
    }

    revalidatePath(`/dashboard/events/${eventId}`);
    revalidatePath(`/events/${eventId}`);
    return { success: true, bevyDetached, bevyWarning };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to delete speaker confirmation.") };
  }
}

export type SubmitSpeakerConfirmationInput = Omit<
  EventSpeakerConfirmation,
  "id" | "created_at" | "updated_at" | "invitation_email_sent" | "calendar_invite_sent" | "bevy_synced"
> & {
  token: string;
  confirmation_id?: string;
};

interface CalendarInviteItem {
  type: "main_event" | "agenda_slot" | "dinner";
  title: string;
  summary: string;
  description: string;
  startTime: string;
  endTime: string;
  location: string;
  locationUrl?: string;
  virtualVenueUrl?: string;
}

/**
 * Triggers n8n Google Calendar invite webhook for speaker confirmation.
 * Supports Main Event, Bound Agenda Session Slot, and Dinner / After Party invites.
 * Automatically crafts appropriate locations (venue location url, virtual venue url, or hybrid combinations).
 */
async function triggerN8nSpeakerCalendarWebhook(
  webhookUrl: string,
  payload: {
    event: FirestoreEvent;
    confirmation: EventSpeakerConfirmation;
  },
): Promise<{ success: boolean; eventId?: string; htmlLink?: string; actionTaken?: string; error?: string }> {
  try {
    const safeUrl = assertSafeWebhookUrl(webhookUrl, "https://n8n.gdgjakarta.com/webhook/api/speaker-calendar-invite");

    const apiKey =
      process.env.N8N_WEBHOOK_API_KEY ||
      process.env.EVENT_REGISTRATION_WEBHOOK_API_KEY ||
      process.env.N8N_AUTH_SECRET ||
      "";

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "User-Agent": "GDG-Jakarta-Dashboard/1.0",
    };

    if (apiKey) {
      headers["x-api-key"] = apiKey;
    }

    const { event, confirmation } = payload;
    const speakerCalConfig = event.speaker_config?.calendar_invites;

    // Resolve venue locations & urls based on event format
    const venueName = event.venue?.name || "Google Indonesia";
    const venueAddress = [event.venue?.address, event.venue?.city].filter(Boolean).join(", ");
    const venueQuery = [event.venue?.name, event.venue?.address, event.venue?.city].filter(Boolean).join(", ");
    const venueLocationUrl =
      event.google_maps_url ||
      event.venue?.google_maps_url ||
      event.venue?.url ||
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(venueQuery || venueName)}`;

    const virtualVenueUrl =
      event.join_virtual_event_url ||
      event.attendee_virtual_venue_link ||
      (event as unknown as Record<string, string>).virtual_venue_link ||
      `https://gdgjakarta.com/events/${event.id}`;

    const handbookUrl = `https://gdgjakarta.com/events/${event.id}/speaker-handbook?token=${event.speaker_config?.share_token || ""}`;

    // Compute calendar invites to send
    const invites: CalendarInviteItem[] = [];

    // 1. Main Event Invite (Default enabled unless explicitly false)
    if (speakerCalConfig?.invite_main_event !== false) {
      let mainLocation = venueLocationUrl;
      let mainDesc = `GDG Jakarta Event: ${event.title}

Speaker Session:
- Speaker: ${confirmation.full_name}
- Topic: ${confirmation.talk_title}
- Role: ${confirmation.job_title} at ${confirmation.company_institution}
- Handbook: ${handbookUrl}`;

      if (event.audience_type === "VIRTUAL") {
        mainLocation = virtualVenueUrl;
        mainDesc += `

Virtual Event Link: ${virtualVenueUrl}`;
      } else if (event.audience_type === "HYBRID") {
        mainLocation = venueLocationUrl;
        mainDesc += `

Virtual Venue Link: ${virtualVenueUrl}
Physical Venue: ${venueName} (${venueLocationUrl})`;
      } else {
        mainDesc += `

Venue: ${venueName}
Address: ${venueAddress}
Maps: ${venueLocationUrl}`;
      }

      if (speakerCalConfig?.main_event_notes?.trim()) {
        mainDesc += `

Note: ${speakerCalConfig.main_event_notes.trim()}`;
      }

      invites.push({
        type: "main_event",
        title: event.title,
        summary: event.title,
        description: mainDesc,
        startTime: event.start_date,
        endTime: event.end_date,
        location: mainLocation,
        locationUrl: venueLocationUrl,
        virtualVenueUrl: event.audience_type !== "IN_PERSON" ? virtualVenueUrl : undefined,
      });
    }

    // 2. Agenda Session Slot Invite (Follows Bevy Agenda binding or confirmation session_slot)
    if (speakerCalConfig?.invite_agenda_session !== false) {
      let agendaTime = confirmation.session_slot || event.default_session_time;
      let agendaTitle = confirmation.talk_title;
      let agendaDesc = `Speaker Session: ${confirmation.talk_title}
Speaker: ${confirmation.full_name}
Format: ${confirmation.talk_type}
Event: ${event.title}
Handbook: ${handbookUrl}`;

      if (event.agenda) {
        const days = Array.isArray(event.agenda)
          ? event.agenda
          : (
              event.agenda as {
                days?: Array<{
                  items?: Array<{ activity?: string; time?: string; description?: string }>;
                  agenda?: Array<{ activity?: string; time?: string; description?: string }>;
                }>;
              }
            ).days || [];

        for (const day of days) {
          const items =
            (day as { items?: Array<{ activity?: string; time?: string; description?: string }> }).items ||
            (day as { agenda?: Array<{ activity?: string; time?: string; description?: string }> }).agenda ||
            [];
          for (const item of items) {
            const normAct = (item.activity || "").toLowerCase();
            const normTalk = confirmation.talk_title.toLowerCase();
            const normSpeaker = confirmation.full_name.toLowerCase();
            if (
              normAct.includes(normTalk) ||
              normAct.includes(normSpeaker) ||
              (confirmation.session_slot && item.time === confirmation.session_slot)
            ) {
              if (item.time) agendaTime = item.time;
              if (item.activity) agendaTitle = item.activity;
              if (item.description)
                agendaDesc += `

Session Overview:
${item.description}`;
              break;
            }
          }
        }
      }

      if (speakerCalConfig?.agenda_session_notes?.trim()) {
        agendaDesc += `

Note: ${speakerCalConfig.agenda_session_notes.trim()}`;
      }

      let slotStartTime = event.start_date;
      let slotEndTime = event.end_date;

      if (agendaTime && /^\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}/.test(agendaTime)) {
        const [tStart, tEnd] = agendaTime.split("-").map((s) => s.trim());
        const eventDatePrefix = event.start_date.split("T")[0] || "";
        if (eventDatePrefix) {
          slotStartTime = `${eventDatePrefix}T${tStart.padStart(5, "0")}:00+07:00`;
          slotEndTime = `${eventDatePrefix}T${tEnd.padStart(5, "0")}:00+07:00`;
        }
      }

      invites.push({
        type: "agenda_slot",
        title: `${confirmation.talk_title} - ${confirmation.full_name}`,
        summary: `Stage Session: ${agendaTitle}`,
        description: agendaDesc,
        startTime: slotStartTime,
        endTime: slotEndTime,
        location: event.audience_type === "VIRTUAL" ? virtualVenueUrl : venueLocationUrl,
        locationUrl: venueLocationUrl,
        virtualVenueUrl: event.audience_type !== "IN_PERSON" ? virtualVenueUrl : undefined,
      });
    }

    // 3. Dinner / After Party Invite (Optional)
    if (speakerCalConfig?.invite_dinner && speakerCalConfig.dinner_start_time) {
      const dinnerTitle = speakerCalConfig.dinner_title || `Speakers & Organizers Dinner: ${event.title}`;
      let dinnerDesc = `Appreciation Dinner & Networking for confirmed speakers and organizers of ${event.title}.

Host: GDG Jakarta
Venue: ${speakerCalConfig.dinner_venue_name || "Dinner Venue"}
Address: ${speakerCalConfig.dinner_venue_address || ""}`;
      if (speakerCalConfig.dinner_maps_url) {
        dinnerDesc += `
Maps: ${speakerCalConfig.dinner_maps_url}`;
      }
      if (speakerCalConfig.dinner_notes?.trim()) {
        dinnerDesc += `

Note: ${speakerCalConfig.dinner_notes.trim()}`;
      }

      invites.push({
        type: "dinner",
        title: dinnerTitle,
        summary: dinnerTitle,
        description: dinnerDesc,
        startTime: speakerCalConfig.dinner_start_time,
        endTime: speakerCalConfig.dinner_end_time || speakerCalConfig.dinner_start_time,
        location:
          speakerCalConfig.dinner_maps_url ||
          speakerCalConfig.dinner_venue_address ||
          speakerCalConfig.dinner_venue_name ||
          "Dinner Location",
        locationUrl: speakerCalConfig.dinner_maps_url,
      });
    }

    const primaryInvite = invites[0] || {
      type: "main_event",
      title: event.title,
      summary: event.title,
      description: `Speaker session for ${confirmation.full_name}`,
      startTime: event.start_date,
      endTime: event.end_date,
      location: venueLocationUrl,
    };

    const res = await fetch(safeUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({
        action: "invite_speaker",
        createCalendarIfMissing: true,
        calendarId: "info@gdgjakarta.org",
        speakerEmail: confirmation.speaker_email,
        speakerName: confirmation.full_name,
        talkTitle: confirmation.talk_title,
        talkType: confirmation.talk_type,
        eventTitle: event.title,
        eventId: event.id,
        audienceType: event.audience_type || "IN_PERSON",
        sessionSlot: confirmation.session_slot || event.default_session_time,
        startTime: primaryInvite.startTime,
        endTime: primaryInvite.endTime,
        venueName,
        venueAddress,
        venueLocationUrl,
        virtualVenueUrl: event.audience_type !== "IN_PERSON" ? virtualVenueUrl : undefined,
        handbookUrl,
        invites,
        primaryInvite,
      }),
    });

    if (!res.ok) {
      let errorDetail = `Webhook returned status ${res.status}`;
      try {
        const errJson = (await res.json()) as Record<string, unknown>;
        if (typeof errJson.error === "string") {
          errorDetail = errJson.error;
        } else if (typeof errJson.message === "string") {
          errorDetail = errJson.message;
        }
      } catch {
        // ignore parse error
      }
      return { success: false, error: errorDetail };
    }

    try {
      const data = (await res.json()) as Record<string, unknown>;
      const isSuccess = data.success !== false && !data.error;
      let errorMsg: string | undefined;
      if (typeof data.error === "string") {
        errorMsg = data.error;
      } else if (!isSuccess) {
        errorMsg = "Unknown calendar automation error";
      }

      return {
        success: isSuccess,
        eventId: typeof data.eventId === "string" ? data.eventId : (data.id as string) || undefined,
        htmlLink: typeof data.htmlLink === "string" ? data.htmlLink : undefined,
        actionTaken: typeof data.actionTaken === "string" ? data.actionTaken : undefined,
        error: errorMsg,
      };
    } catch {
      return { success: true };
    }
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to execute speaker calendar invite webhook") };
  }
}

/**
 * Dispatches Speaker Invitation email using event's template.
 */
async function dispatchSpeakerInvitationEmail(
  event: FirestoreEvent,
  confirmation: EventSpeakerConfirmation,
): Promise<{ success: boolean; error?: string }> {
  try {
    const { firstName, lastName } = splitFullName(confirmation.full_name);
    const templateHtml = event.email_templates?.speaker_invitation || getDefaultTemplateByKey("speaker_invitation");
    const baseData = getCleanDefaultTemplateDataForType("speaker_invitation", event);

    const handbookUrl = `https://gdgjakarta.com/events/${event.id}/speaker-handbook?token=${event.speaker_config?.share_token || ""}`;

    const ROLE_MAP: Record<string, string> = {
      speakers: "Speaker",
      panelists: "Panelist",
      facilitators: "Facilitator",
      mentors: "Mentor",
      judges: "Judge",
      moderators: "Moderator",
      hosts: "Host",
    };
    const presenterRole = ROLE_MAP[confirmation.presenter_role || "speakers"] || "Speaker";

    const renderedHtml = interpolateTemplateHtml(templateHtml, {
      attendee: {
        name: confirmation.full_name,
        email: confirmation.speaker_email,
      },
      event: {
        headerEmailUrl: event.banner_url || event.picture_url || baseData.event.headerEmailUrl,
        eventName: event.title || baseData.event.eventName,
        eventCtaUrl: baseData.event.eventCtaUrl,
        eventChecklistItems: baseData.event.eventChecklistItems,
      },
      sessionTime: confirmation.session_slot || event.default_session_time || baseData.sessionTime,
      venueLocation: baseData.venueLocation,
      venueLocationUrl: baseData.venueLocationUrl,
      eventDate: baseData.eventDate,
      talkType: confirmation.talk_type,
      talkTitle: confirmation.talk_title,
      speakerHandbookUrl: handbookUrl,
      presenterRole,
    });

    const subject = `${presenterRole} Invitation: ${event.title || "GDG Jakarta"}`;

    const res = await sendEmailDirectInternal({
      first_name: firstName,
      last_name: lastName,
      email: confirmation.speaker_email,
      subjectEmail: subject,
      bodyEmail: renderedHtml,
    });

    return { success: res.success, error: res.error };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to render or send email") };
  }
}

/**
 * Looks up an existing speaker confirmation by email (or confirmation ID) for the given event and token.
 * Allows returning speakers to prefill and update their submitted response.
 */
export async function lookupSpeakerConfirmationByEmailAction(input: {
  event_id: string | number;
  token: string;
  speaker_email: string;
  confirmation_id?: string;
}): Promise<{ success: boolean; confirmation?: EventSpeakerConfirmation; error?: string }> {
  try {
    const val = await validateSpeakerShareTokenInternal(input.event_id, input.token);
    if (!val.success || !val.event || !val.serviceToken) {
      return { success: false, error: val.error || "Invalid speaker confirmation link." };
    }
    const { serviceToken } = val;

    const cleanEmail = input.speaker_email.trim().toLowerCase();
    if (!cleanEmail) {
      return { success: false, error: "Please enter a valid email address." };
    }

    if (input.confirmation_id) {
      const byId = (await getFirestoreDoc(
        "event_speaker_confirmations",
        input.confirmation_id,
        serviceToken,
      )) as unknown as EventSpeakerConfirmation | null;
      if (
        byId &&
        String(byId.event_id) === String(input.event_id) &&
        byId.speaker_email?.toLowerCase() === cleanEmail
      ) {
        return { success: true, confirmation: byId };
      }
    }

    const deterministicId = buildSpeakerConfirmationDocId(input.event_id, cleanEmail);
    const byDeterministic = (await getFirestoreDoc(
      "event_speaker_confirmations",
      deterministicId,
      serviceToken,
    )) as unknown as EventSpeakerConfirmation | null;
    if (byDeterministic && String(byDeterministic.event_id) === String(input.event_id)) {
      return { success: true, confirmation: byDeterministic };
    }

    // Fallback query scoped to verified event token via serviceToken
    const existingList = await queryFirestoreDocs<EventSpeakerConfirmation>(
      "event_speaker_confirmations",
      [
        {
          fieldFilter: {
            field: { fieldPath: "event_id" },
            op: "EQUAL",
            value: { stringValue: String(input.event_id) },
          },
        },
      ],
      undefined,
      serviceToken,
    );
    const matched = existingList.find((c) => c.speaker_email?.toLowerCase() === cleanEmail);
    if (matched) {
      return { success: true, confirmation: matched };
    }

    return {
      success: false,
      error: `No existing speaker confirmation found for ${cleanEmail} on this event.`,
    };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to look up speaker confirmation.") };
  }
}

/**
 * Submits or updates speaker confirmation from public form.
 */
export async function submitSpeakerConfirmationAction(
  input: SubmitSpeakerConfirmationInput,
): Promise<{ success: boolean; confirmationId?: string; isUpdate?: boolean; error?: string }> {
  try {
    const val = await validateSpeakerShareTokenInternal(input.event_id, input.token);
    if (!val.success || !val.event || !val.serviceToken) {
      return { success: false, error: val.error || "Invalid speaker confirmation link." };
    }
    const { event, serviceToken } = val;

    const accValidation = validateAccessibilityInput({
      accessibility_status: input.accessibility_status,
      accessibility_needs: input.accessibility_needs,
      accessibility_notes: input.accessibility_notes,
    });
    if (!accValidation.success) {
      return { success: false, error: accValidation.error };
    }

    const cleanEmail = input.speaker_email.trim().toLowerCase();
    const deterministicId = buildSpeakerConfirmationDocId(input.event_id, cleanEmail);

    // Check if an existing confirmation exists for this speaker (either by passed confirmation_id, deterministicId, or query)
    let existingDoc: EventSpeakerConfirmation | null = null;
    if (input.confirmation_id) {
      const doc = (await getFirestoreDoc(
        "event_speaker_confirmations",
        input.confirmation_id,
        serviceToken,
      )) as unknown as EventSpeakerConfirmation | null;
      if (doc && String(doc.event_id) === String(input.event_id) && doc.speaker_email?.toLowerCase() === cleanEmail) {
        existingDoc = doc;
      }
    }
    if (!existingDoc) {
      const doc = (await getFirestoreDoc(
        "event_speaker_confirmations",
        deterministicId,
        serviceToken,
      )) as unknown as EventSpeakerConfirmation | null;
      if (doc && String(doc.event_id) === String(input.event_id)) {
        existingDoc = doc;
      }
    }
    if (!existingDoc) {
      const existingList = await queryFirestoreDocs<EventSpeakerConfirmation>(
        "event_speaker_confirmations",
        [
          {
            fieldFilter: {
              field: { fieldPath: "event_id" },
              op: "EQUAL",
              value: { stringValue: String(input.event_id) },
            },
          },
        ],
        undefined,
        serviceToken,
      );
      existingDoc = existingList.find((c) => c.speaker_email?.toLowerCase() === cleanEmail) || null;
    }

    const isUpdate = Boolean(existingDoc);
    const confirmationId = existingDoc?.id || deterministicId;
    const now = new Date().toISOString();
    const optStr = (val: string | undefined, prev: string | undefined) => {
      const trimmed = val?.trim();
      if (trimmed) return trimmed;
      return prev !== undefined ? "" : undefined;
    };

    const record: EventSpeakerConfirmation = {
      id: confirmationId,
      event_id: String(input.event_id),
      display_name: input.display_name?.trim() || input.full_name.trim(),
      full_name: input.full_name.trim(),
      speaker_email: cleanEmail,
      whatsapp_number: optStr(input.whatsapp_number, existingDoc?.whatsapp_number),
      contact_channels: input.contact_channels?.length ? input.contact_channels : existingDoc?.contact_channels,
      job_title: input.job_title.trim(),
      company_institution: input.company_institution.trim(),
      linkedin_url: optStr(input.linkedin_url, existingDoc?.linkedin_url),
      twitter_url: optStr(input.twitter_url, existingDoc?.twitter_url),
      portfolio_url: optStr(input.portfolio_url, existingDoc?.portfolio_url),
      instagram_username: optStr(input.instagram_username, existingDoc?.instagram_username),
      company_twitter_username: optStr(input.company_twitter_username, existingDoc?.company_twitter_username),
      linkedin_or_social_url: optStr(
        input.linkedin_url?.trim() || input.linkedin_or_social_url,
        existingDoc?.linkedin_or_social_url,
      ),
      speaker_profile_url: optStr(input.speaker_profile_url, existingDoc?.speaker_profile_url),
      google_ecosystem_or_technology: input.google_ecosystem_or_technology,
      is_from_google_ecosystem: input.is_from_google_ecosystem,
      ecosystem_details: optStr(input.ecosystem_details, existingDoc?.ecosystem_details),
      presenter_role: input.presenter_role || "speakers",
      talk_type: input.talk_type,
      talk_title: input.talk_title.trim(),
      talk_description: optStr(input.talk_description, existingDoc?.talk_description),
      biography: optStr(input.biography, existingDoc?.biography),
      can_share_slides: input.can_share_slides || "Yes",
      session_slot: optStr(input.session_slot, existingDoc?.session_slot),
      presentation_slides_url: optStr(input.presentation_slides_url, existingDoc?.presentation_slides_url),
      tshirt_size: optStr(input.tshirt_size, existingDoc?.tshirt_size),
      swag_selections:
        input.swag_selections && Object.keys(input.swag_selections).length > 0
          ? input.swag_selections
          : existingDoc?.swag_selections,
      dietary_restrictions: optStr(input.dietary_restrictions, existingDoc?.dietary_restrictions),
      dietary_restrictions_list: input.dietary_restrictions_list?.length
        ? input.dietary_restrictions_list
        : existingDoc?.dietary_restrictions_list,
      accessibility_status: accValidation.data.accessibility_status,
      accessibility_needs: accValidation.data.accessibility_needs,
      accessibility_notes: accValidation.data.accessibility_notes,
      additional_inquiry: optStr(input.additional_inquiry, existingDoc?.additional_inquiry),
      bevy_person_id: input.bevy_person_id ?? existingDoc?.bevy_person_id ?? null,
      bevy_synced: Boolean(input.bevy_person_id || existingDoc?.bevy_synced),
      bevy_synced_at: input.bevy_person_id ? now : existingDoc?.bevy_synced_at,
      created_at: existingDoc?.created_at || now,
      updated_at: now,
      invitation_email_sent: existingDoc?.invitation_email_sent ?? false,
      invitation_email_sent_at: existingDoc?.invitation_email_sent_at,
      calendar_invite_sent: existingDoc?.calendar_invite_sent ?? false,
      calendar_invite_sent_at: existingDoc?.calendar_invite_sent_at,
      calendar_event_id: existingDoc?.calendar_event_id,
      calendar_event_url: existingDoc?.calendar_event_url,
    };

    // If bevy_person_id was passed or exists, update existing person on Bevy without duplicating
    if (record.bevy_person_id) {
      try {
        const { firstName, lastName } = splitFullName(record.full_name);
        const title = `${record.job_title}${record.company_institution ? ` at ${record.company_institution}` : ""}`;
        await updateBevyPerson(Number(record.bevy_person_id), event.id, {
          first_name: firstName,
          last_name: lastName,
          title,
          bio:
            record.talk_description ||
            record.biography ||
            (record.talk_title ? `Speaker for: ${record.talk_title}` : ""),
          picture: record.speaker_profile_url || undefined,
        });
      } catch (bevyUpdateErr) {
        console.warn("[submitSpeakerConfirmationAction] updateBevyPerson failed:", bevyUpdateErr);
      }
    }

    // 1. Send Email Invitation (if first time or previous email wasn't sent)
    if (!isUpdate || !existingDoc?.invitation_email_sent) {
      const emailResult = await dispatchSpeakerInvitationEmail(event, record);
      if (emailResult.success) {
        record.invitation_email_sent = true;
        record.invitation_email_sent_at = new Date().toISOString();
      } else {
        record.invitation_email_error = emailResult.error?.slice(0, 950);
      }
    }

    // 2. Trigger GCal invite webhook directly using centralized webhook API (if first time or not yet sent)
    const gcalWebhook =
      process.env.N8N_SPEAKER_CALENDAR_WEBHOOK_URL || "https://n8n.gdgjakarta.com/webhook/api/speaker-calendar-invite";

    if (gcalWebhook && (!isUpdate || !existingDoc?.calendar_invite_sent)) {
      const gcalResult = await triggerN8nSpeakerCalendarWebhook(gcalWebhook, {
        event,
        confirmation: stripAccessibilityFields(
          record as unknown as Record<string, unknown>,
        ) as unknown as EventSpeakerConfirmation,
      });
      if (gcalResult.success) {
        record.calendar_invite_sent = true;
        record.calendar_invite_sent_at = new Date().toISOString();
        if (gcalResult.eventId) {
          record.calendar_event_id = gcalResult.eventId;
        }
        if (gcalResult.htmlLink) {
          record.calendar_event_url = gcalResult.htmlLink;
        }
      } else {
        record.calendar_invite_error = gcalResult.error?.slice(0, 950);
      }
    }

    // 3. Save to Firestore
    const saved = await patchFirestoreDoc(
      "event_speaker_confirmations",
      confirmationId,
      record as unknown as Record<string, unknown>,
      true,
      serviceToken,
    );

    if (!saved) {
      console.error(
        "[submitSpeakerConfirmationAction] Failed to save confirmation document to Firestore:",
        confirmationId,
      );
      return {
        success: false,
        error: "Failed to save speaker confirmation. Please try again or contact the event organizers.",
      };
    }

    // Sync to event presenter role list (speakers, mentors, facilitators, panelists, judges, moderators, hosts)
    try {
      const roleKey = record.presenter_role || "speakers";
      const currentList = Array.isArray(event[roleKey]) ? [...(event[roleKey] as BevySpeaker[])] : [];
      const { firstName, lastName } = splitFullName(record.full_name);

      const newSpeakerObj = {
        id: record.bevy_person_id || undefined,
        confirmation_id: confirmationId,
        first_name: firstName,
        last_name: lastName,
        full_name: record.full_name,
        title: record.job_title,
        company: record.company_institution,
        bio: record.talk_description || record.biography || `Speaker for ${record.talk_title}`,
        picture: record.speaker_profile_url ? { url: record.speaker_profile_url } : undefined,
        picture_url: record.speaker_profile_url,
        speaker_type: record.talk_type,
        event_person_id: record.bevy_person_id || undefined,
      } as BevySpeaker;

      const existingIdx = currentList.findIndex(
        (s) =>
          (record.bevy_person_id && s.id === record.bevy_person_id) ||
          s.full_name?.toLowerCase() === record.full_name.toLowerCase(),
      );

      if (existingIdx >= 0) {
        currentList[existingIdx] = { ...currentList[existingIdx], ...newSpeakerObj };
      } else {
        currentList.push(newSpeakerObj);
      }

      await patchFirestoreDoc("events", String(event.id), { [roleKey]: currentList }, true, serviceToken);
      await updateBevyEvent(event.id, { [roleKey]: currentList });
    } catch (eventSyncErr) {
      console.warn("[submitSpeakerConfirmationAction] Failed updating event presenter array:", eventSyncErr);
    }

    // 4. If auto_sync_to_bevy is enabled on event config, trigger sync to Bevy people roster
    if (event.speaker_config?.auto_sync_to_bevy) {
      try {
        await syncSpeakerConfirmationToBevyAction(confirmationId, event.id);
      } catch (autoSyncErr) {
        console.warn("[submitSpeakerConfirmationAction] auto_sync_to_bevy failed:", autoSyncErr);
      }
    }

    revalidatePath(`/dashboard/events/${event.id}`);
    return { success: true, confirmationId, isUpdate };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to submit speaker confirmation.") };
  }
}

/**
 * Resends speaker invitation email manually (organizer only).
 */
export async function resendSpeakerInvitationAction(
  confirmationId: string,
  eventId: string | number,
): Promise<{ success: boolean; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  try {
    const serviceToken = await getFirestoreServiceToken();
    const rawConf = await getFirestoreDoc("event_speaker_confirmations", confirmationId, serviceToken);
    if (!rawConf) {
      return { success: false, error: "Speaker confirmation record not found." };
    }
    const confirmation = rawConf as unknown as EventSpeakerConfirmation;

    const event = await getFirestoreEventByIdServer(String(eventId));
    if (!event) {
      return { success: false, error: "Event not found." };
    }

    const emailResult = await dispatchSpeakerInvitationEmail(event, confirmation);
    if (!emailResult.success) {
      return { success: false, error: emailResult.error || "Failed to dispatch email." };
    }

    await patchFirestoreDoc(
      "event_speaker_confirmations",
      confirmationId,
      {
        invitation_email_sent: true,
        invitation_email_sent_at: new Date().toISOString(),
      },
      true,
      serviceToken,
    );

    revalidatePath(`/dashboard/events/${eventId}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to resend invitation.") };
  }
}

/**
 * Generates or regenerates talk title and talk description using Gemini (`gemini-3.5-flash-lite`).
 * Accessible from the speaker confirmation form when gated by a valid event speaker token.
 */
export async function generateSpeakerTalkWithAiAction(params: {
  eventId: string | number;
  token: string;
  topicPrompt: string;
  currentTitle?: string;
  currentDescription?: string;
  targetField?: "both" | "title" | "description";
}): Promise<{
  success: boolean;
  title?: string;
  description?: string;
  error?: string;
}> {
  try {
    const val = await validateSpeakerShareTokenAction(params.eventId, params.token);
    if (!val.success || !val.event) {
      return { success: false, error: val.error || "Invalid speaker confirmation link." };
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return {
        success: false,
        error: "GEMINI_API_KEY is not configured on the server.",
      };
    }

    const mode: "both" | "title" | "description" =
      params.targetField === "title" || params.targetField === "description" ? params.targetField : "both";
    const topicPrompt = String(params.topicPrompt ?? "")
      .trim()
      .slice(0, 1000);
    const currentTitle = String(params.currentTitle ?? "")
      .trim()
      .slice(0, 200);
    const currentDescription = String(params.currentDescription ?? "")
      .trim()
      .slice(0, 600);
    const eventTitle = String(val.event.title || "GDG Jakarta Event").trim();

    if (!topicPrompt && !currentTitle && !currentDescription) {
      return { success: false, error: "Please enter a topic or existing talk details first." };
    }

    const prompt = [
      `You are helping a speaker at "${eventTitle}" (GDG Jakarta / Google Developer Group Jakarta) craft their session title and description.`,
      `Target field to generate: "${mode}".`,
      topicPrompt ? `Speaker topic / notes: ${topicPrompt}` : "",
      currentTitle ? `Current talk title: ${currentTitle}` : "",
      currentDescription ? `Current talk description: ${currentDescription}` : "",
      "",
      "Rules:",
      "- Talk Title: crisp, compelling, technical, poster-ready (<= 100 characters). No HTML, no 'Session:' prefix, no emojis unless tasteful.",
      "- Talk Description: concise, engaging summary for event schedules and social captions (<= 280 characters, strictly <= 295 characters). Focus on what attendees will learn in this specific talk. Do NOT include event-level boilerplate like 'Join us', 'RSVP now', or 'Welcome to our event'.",
      "- Return ONLY valid JSON with keys matching the requested target:",
      mode === "both"
        ? JSON.stringify({ title: "...", description: "..." })
        : mode === "title"
          ? JSON.stringify({ title: "..." })
          : JSON.stringify({ description: "..." }),
    ]
      .filter(Boolean)
      .join("\n");

    const gemini = await generateGeminiContent(apiKey, {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.7,
      },
    });

    if (!gemini.ok) {
      return { success: false, error: gemini.error };
    }

    const parsed = JSON.parse(gemini.text) as { title?: string; description?: string };
    const cleanTitle =
      typeof parsed.title === "string"
        ? parsed.title
            .replace(/<[^>]*>/g, "")
            .replace(/^Session:\s*/i, "")
            .trim()
            .slice(0, 120)
        : undefined;

    let cleanDesc =
      typeof parsed.description === "string"
        ? parsed.description
            .replace(/<[^>]*>/g, "")
            .replace(/^(Join us for (an exciting|a)|In this event,|Welcome to our event,|RSVP now and).*?[.!?]\s*/i, "")
            .replace(/(Don't miss out|Secure your spot|See you there|RSVP today).*$/i, "")
            .trim()
        : undefined;
    if (cleanDesc && cleanDesc.length > 295) {
      cleanDesc = `${cleanDesc.slice(0, 292).trim()}...`;
    }

    if (mode === "title") {
      if (!cleanTitle) return { success: false, error: "Failed to generate talk title." };
      return { success: true, title: cleanTitle };
    }
    if (mode === "description") {
      if (!cleanDesc) return { success: false, error: "Failed to generate talk description." };
      return { success: true, description: cleanDesc };
    }

    if (!cleanTitle && !cleanDesc) {
      return { success: false, error: "Failed to generate talk details with Gemini." };
    }
    return {
      success: true,
      title: cleanTitle,
      description: cleanDesc,
    };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Error generating AI content.") };
  }
}

/**
 * Generates or regenerates a speaker biography using Google Search, LinkedIn,
 * and optional personal website content. Gated by a valid event speaker share token.
 */
export async function generateSpeakerBioWithAiAction(params: {
  eventId: string | number;
  token: string;
  fullName: string;
  websiteUrl?: string;
  linkedinUrl?: string;
  jobTitle?: string;
  company?: string;
  googleEcosystem?: string;
  githubUrl?: string;
  twitterUrl?: string;
  currentBio?: string;
}): Promise<GenerateSpeakerBioCoreResult> {
  try {
    const val = await validateSpeakerShareTokenAction(params.eventId, params.token);
    if (!val.success || !val.event) {
      return { success: false, error: val.error || "Invalid speaker confirmation link." };
    }

    return await generateSpeakerBioCore({
      eventTitle: val.event.title,
      fullName: params.fullName,
      websiteUrl: params.websiteUrl,
      linkedinUrl: params.linkedinUrl,
      jobTitle: params.jobTitle,
      company: params.company,
      googleEcosystem: params.googleEcosystem,
      githubUrl: params.githubUrl,
      twitterUrl: params.twitterUrl,
      currentBio: params.currentBio,
      maxLength: 1800,
    });
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Error generating speaker bio with AI.") };
  }
}

/**
 * Syncs speaker confirmation record to Bevy People roster (organizer only).
 */
export async function syncSpeakerConfirmationToBevyAction(
  confirmationId: string,
  eventId: string | number,
): Promise<{ success: boolean; bevy_person_id?: number; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  try {
    const serviceToken = await getFirestoreServiceToken();
    const rawConf = await getFirestoreDoc("event_speaker_confirmations", confirmationId, serviceToken);
    if (!rawConf) {
      return { success: false, error: "Speaker confirmation not found." };
    }
    const confirmation = rawConf as unknown as EventSpeakerConfirmation;

    const { firstName, lastName } = splitFullName(confirmation.full_name);
    const title = `${confirmation.job_title}${confirmation.company_institution ? ` at ${confirmation.company_institution}` : ""}`;

    if (confirmation.bevy_person_id) {
      const updateRes = await updateBevyPerson(Number(confirmation.bevy_person_id), eventId, {
        first_name: firstName,
        last_name: lastName,
        title,
        company: confirmation.company_institution || undefined,
        bio:
          confirmation.talk_description ||
          confirmation.biography ||
          (confirmation.talk_title ? `Speaker for: ${confirmation.talk_title}` : ""),
        picture: confirmation.speaker_profile_url || undefined,
        personal_twitter: cleanTwitterUsername(confirmation.twitter_url),
        company_twitter: cleanTwitterUsername(confirmation.company_twitter_username),
        personal_linkedin_page: cleanLinkedInIdentifier(
          confirmation.linkedin_url || confirmation.linkedin_or_social_url,
        ),
      });
      if (!updateRes.success) {
        return { success: false, error: updateRes.error };
      }
      return { success: true, bevy_person_id: Number(confirmation.bevy_person_id) };
    }

    const createRes = await createBevyPerson(eventId, {
      first_name: firstName,
      last_name: lastName,
      title,
      bio: confirmation.talk_title ? `Speaker for: ${confirmation.talk_title}` : "",
      picture: confirmation.speaker_profile_url || "",
    });

    if (!createRes.success || !createRes.data) {
      return { success: false, error: createRes.error || "Failed to create person in Bevy." };
    }

    const bevyPersonId = createRes.data.id;
    await patchFirestoreDoc(
      "event_speaker_confirmations",
      confirmationId,
      {
        bevy_person_id: bevyPersonId,
        bevy_synced: true,
        bevy_synced_at: new Date().toISOString(),
      },
      true,
      serviceToken,
    );

    // Sync to event presenter role list (speakers, mentors, facilitators, panelists, judges, moderators, hosts)
    try {
      const eventDoc = await getFirestoreEventByIdServer(String(eventId));
      if (eventDoc) {
        const roleKey = confirmation.presenter_role || "speakers";
        const currentList = Array.isArray(eventDoc[roleKey]) ? [...(eventDoc[roleKey] as BevySpeaker[])] : [];
        const existingIdx = currentList.findIndex(
          (s) => s.id === bevyPersonId || s.full_name?.toLowerCase() === confirmation.full_name.toLowerCase(),
        );

        const newSpeakerObj: BevySpeaker = {
          id: bevyPersonId,
          first_name: firstName,
          last_name: lastName,
          full_name: confirmation.full_name,
          title: confirmation.job_title,
          company: confirmation.company_institution,
          bio: confirmation.talk_description || confirmation.biography || `Speaker for ${confirmation.talk_title}`,
          picture: confirmation.speaker_profile_url ? { url: confirmation.speaker_profile_url } : undefined,
          picture_url: confirmation.speaker_profile_url,
          speaker_type: confirmation.talk_type,
          event_person_id: bevyPersonId,
        };

        if (existingIdx >= 0) {
          currentList[existingIdx] = { ...currentList[existingIdx], ...newSpeakerObj };
        } else {
          currentList.push(newSpeakerObj);
        }

        await patchFirestoreDoc("events", String(eventId), { [roleKey]: currentList }, true, serviceToken);
        await updateBevyEvent(eventId, { [roleKey]: currentList });
      }
    } catch (eventSyncErr) {
      console.warn("[syncSpeakerConfirmationToBevyAction] Failed updating event presenter array:", eventSyncErr);
    }

    revalidatePath(`/dashboard/events/${eventId}`);
    return { success: true, bevy_person_id: bevyPersonId };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to sync speaker to Bevy.") };
  }
}

export interface AddManualSpeakerConfirmationInput extends AccessibilityFields {
  event_id: string | number;
  full_name: string;
  display_name?: string;
  speaker_email: string;
  whatsapp_number?: string;
  contact_channels?: string[];
  job_title: string;
  company_institution: string;
  speaker_profile_url?: string;
  bevy_picture_obj?: BevyImageUploadResponse;
  talk_type: string;
  talk_title: string;
  talk_description?: string;
  session_slot?: string;
  biography?: string;
  bevy_person_id?: number | null;
  linkedin_url?: string;
  twitter_url?: string;
  company_twitter_username?: string;
  instagram_username?: string;
  portfolio_url?: string;
  presentation_slides_url?: string;
  google_ecosystem_or_technology?: string;
  is_from_google_ecosystem?: string;
  ecosystem_details?: string;
  presenter_role?: "speakers" | "mentors" | "facilitators" | "panelists" | "judges" | "moderators" | "hosts";
  can_share_slides?: "Yes" | "No";
  tshirt_size?: string;
  swag_selections?: Record<string, string>;
  dietary_restrictions?: string;
  dietary_restrictions_list?: string[];
  additional_inquiry?: string;
  send_invitation_email?: boolean;
}

/**
 * Allows organizers to manually add a confirmed speaker to the roster,
 * either by picking an existing Bevy person from Algolia search or inputting manually.
 * Enforces deduplication on email and existing confirmations.
 */
export async function addManualSpeakerConfirmationAction(
  input: AddManualSpeakerConfirmationInput,
): Promise<{ success: boolean; confirmationId?: string; error?: string }> {
  try {
    if (!(await isAuthorizedOrganizerSession())) {
      return { success: false, error: "Unauthorized: Organizer session required." };
    }

    const eventDoc = await getFirestoreEventByIdServer(String(input.event_id));
    if (!eventDoc) {
      return { success: false, error: "Event not found." };
    }

    const cleanEmail = input.speaker_email.trim().toLowerCase();
    const serviceToken = await getFirestoreServiceToken();
    const existing = await queryFirestoreDocs<EventSpeakerConfirmation>(
      "event_speaker_confirmations",
      [
        {
          fieldFilter: {
            field: { fieldPath: "event_id" },
            op: "EQUAL",
            value: { stringValue: String(input.event_id) },
          },
        },
      ],
      undefined,
      serviceToken,
    );

    const isDup = existing.some(
      (c) =>
        c.speaker_email?.toLowerCase() === cleanEmail ||
        (input.bevy_person_id && c.bevy_person_id === input.bevy_person_id),
    );
    if (isDup) {
      return {
        success: false,
        error: `A speaker profile with email ${cleanEmail} is already confirmed for this event.`,
      };
    }

    const confirmationId = buildSpeakerConfirmationDocId(input.event_id, cleanEmail);
    const now = new Date().toISOString();

    let manualAcc: AccessibilityFields = {};
    if (input.accessibility_status) {
      const accValidation = validateAccessibilityInput({
        accessibility_status: input.accessibility_status,
        accessibility_needs: input.accessibility_needs,
        accessibility_notes: input.accessibility_notes,
      });
      if (!accValidation.success) {
        return { success: false, error: accValidation.error };
      }
      manualAcc = accValidation.data;
    }

    const record: EventSpeakerConfirmation = {
      id: confirmationId,
      event_id: String(input.event_id),
      full_name: input.full_name.trim(),
      display_name: input.display_name?.trim() || input.full_name.trim(),
      speaker_email: cleanEmail,
      whatsapp_number: input.whatsapp_number?.trim() || undefined,
      contact_channels: input.contact_channels?.length ? input.contact_channels : ["Email"],
      job_title: input.job_title.trim(),
      company_institution: input.company_institution.trim(),
      speaker_profile_url: input.speaker_profile_url?.trim(),
      talk_type: input.talk_type,
      talk_title: input.talk_title.trim(),
      talk_description: input.talk_description?.trim(),
      session_slot: input.session_slot?.trim() || undefined,
      biography: input.biography?.trim(),
      linkedin_url: input.linkedin_url?.trim(),
      twitter_url: input.twitter_url?.trim(),
      company_twitter_username: input.company_twitter_username?.trim() || undefined,
      instagram_username: input.instagram_username?.trim() || undefined,
      portfolio_url: input.portfolio_url?.trim(),
      presentation_slides_url: input.presentation_slides_url?.trim() || undefined,
      google_ecosystem_or_technology: input.google_ecosystem_or_technology?.trim() || undefined,
      is_from_google_ecosystem: input.is_from_google_ecosystem,
      ecosystem_details: input.ecosystem_details?.trim(),
      presenter_role: input.presenter_role || "speakers",
      can_share_slides: input.can_share_slides || "Yes",
      tshirt_size: input.tshirt_size?.trim() || undefined,
      swag_selections: input.swag_selections,
      dietary_restrictions: input.dietary_restrictions?.trim() || undefined,
      dietary_restrictions_list: input.dietary_restrictions_list,
      ...manualAcc,
      additional_inquiry: input.additional_inquiry?.trim() || undefined,
      bevy_person_id: input.bevy_person_id || null,
      bevy_synced: Boolean(input.bevy_person_id),
      bevy_synced_at: input.bevy_person_id ? now : undefined,
      created_at: now,
      updated_at: now,
      invitation_email_sent: false,
      calendar_invite_sent: false,
    };

    // If bevy_person_id is provided, update existing Bevy person; otherwise create new person in Bevy
    if (record.bevy_person_id) {
      try {
        const { firstName, lastName } = splitFullName(record.full_name);
        const title = `${record.job_title}${record.company_institution ? ` at ${record.company_institution}` : ""}`;
        await updateBevyPerson(Number(record.bevy_person_id), input.event_id, {
          first_name: firstName,
          last_name: lastName,
          title,
          company: record.company_institution || undefined,
          bio:
            record.talk_description ||
            record.biography ||
            (record.talk_title ? `Speaker for: ${record.talk_title}` : ""),
          picture: record.speaker_profile_url || undefined,
          personal_twitter: cleanTwitterUsername(record.twitter_url),
          company_twitter: cleanTwitterUsername(record.company_twitter_username),
          personal_linkedin_page: cleanLinkedInIdentifier(record.linkedin_url),
        });
      } catch (bevyUpdateErr) {
        console.warn("[addManualSpeakerConfirmationAction] updateBevyPerson failed:", bevyUpdateErr);
      }
    } else {
      try {
        const { firstName, lastName } = splitFullName(record.full_name);
        const title = `${record.job_title}${record.company_institution ? ` at ${record.company_institution}` : ""}`;
        const createRes = await createBevyPerson(input.event_id, {
          first_name: firstName,
          last_name: lastName,
          title,
          bio:
            record.talk_description ||
            record.biography ||
            (record.talk_title ? `Speaker for: ${record.talk_title}` : ""),
          picture: record.speaker_profile_url || "",
        });
        if (createRes.success && createRes.data?.id) {
          record.bevy_person_id = createRes.data.id;
          record.bevy_synced = true;
          record.bevy_synced_at = new Date().toISOString();
        }
      } catch (bevyCreateErr) {
        console.warn("[addManualSpeakerConfirmationAction] createBevyPerson failed:", bevyCreateErr);
      }
    }

    if (input.send_invitation_email) {
      const emailResult = await dispatchSpeakerInvitationEmail(eventDoc, record);
      if (emailResult.success) {
        record.invitation_email_sent = true;
        record.invitation_email_sent_at = new Date().toISOString();
      } else {
        record.invitation_email_error = emailResult.error?.slice(0, 950);
      }
    }

    await patchFirestoreDoc(
      "event_speaker_confirmations",
      confirmationId,
      record as unknown as Record<string, unknown>,
      true,
      serviceToken,
    );

    // Sync to event presenter role list (speakers, mentors, facilitators, panelists, judges, moderators, hosts)
    try {
      const roleKey = record.presenter_role || "speakers";
      const currentList = Array.isArray(eventDoc[roleKey]) ? [...(eventDoc[roleKey] as BevySpeaker[])] : [];
      const { firstName, lastName } = splitFullName(record.full_name);

      const newSpeakerObj = {
        id: record.bevy_person_id || undefined,
        confirmation_id: confirmationId,
        first_name: firstName,
        last_name: lastName,
        full_name: record.full_name,
        title: record.job_title,
        company: record.company_institution,
        bio: record.talk_description || record.biography || `Speaker for ${record.talk_title}`,
        picture: record.speaker_profile_url ? { url: record.speaker_profile_url } : undefined,
        picture_url: record.speaker_profile_url,
        speaker_type: record.talk_type,
        event_person_id: record.bevy_person_id || undefined,
      } as BevySpeaker;

      const existingIdx = currentList.findIndex(
        (s) =>
          (record.bevy_person_id && s.id === record.bevy_person_id) ||
          s.full_name?.toLowerCase() === record.full_name.toLowerCase(),
      );

      if (existingIdx >= 0) {
        currentList[existingIdx] = { ...currentList[existingIdx], ...newSpeakerObj };
      } else {
        currentList.push(newSpeakerObj);
      }

      await patchFirestoreDoc("events", String(input.event_id), { [roleKey]: currentList }, true, serviceToken);
      await updateBevyEvent(input.event_id, { [roleKey]: currentList });
    } catch (eventSyncErr) {
      console.warn("[addManualSpeakerConfirmationAction] Failed updating event presenter array:", eventSyncErr);
    }

    revalidatePath(`/dashboard/events/${input.event_id}`);
    return { success: true, confirmationId };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to add speaker.") };
  }
}

function cleanTwitterUsername(raw?: string | null): string | undefined {
  if (!raw?.trim() || raw.trim() === "-") return undefined;
  const handle = raw
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?(twitter\.com|x\.com)\//i, "")
    .replace(/^@/, "")
    .replace(/\/.*$/, "");
  return handle || undefined;
}

function cleanLinkedInIdentifier(raw?: string | null): string | undefined {
  if (!raw?.trim() || raw.trim() === "-") return undefined;
  const clean = raw.trim();
  const match = clean.match(/linkedin\.com\/in\/([^/?#]+)/i);
  if (match) return match[1];
  const stripped = clean
    .replace(/^(https?:\/\/)?(www\.)?linkedin\.com\/in\/?/i, "")
    .replace(/^(https?:\/\/)?(www\.)?linkedin\.com\/?/i, "")
    .replace(/^in\//i, "")
    .replace(/\/.*$/, "");
  return stripped || undefined;
}

export interface UpdateSpeakerConfirmationInput extends AccessibilityFields {
  confirmation_id: string;
  event_id: string | number;
  full_name: string;
  display_name?: string;
  speaker_email: string;
  job_title: string;
  company_institution: string;
  speaker_profile_url?: string;
  bevy_picture_obj?: BevyImageUploadResponse;
  talk_type: string;
  talk_title: string;
  talk_description?: string;
  session_slot?: string;
  biography?: string;
  bevy_person_id?: number | null;
  linkedin_url?: string;
  twitter_url?: string;
  company_twitter_username?: string;
  instagram_username?: string;
  portfolio_url?: string;
  whatsapp_number?: string;
  contact_channels?: string[];
  google_ecosystem_or_technology?: string;
  is_from_google_ecosystem?: string;
  ecosystem_details?: string;
  presenter_role?: "speakers" | "mentors" | "facilitators" | "panelists" | "judges" | "moderators" | "hosts";
  presentation_slides_url?: string;
  can_share_slides?: "Yes" | "No";
  dietary_restrictions?: string;
  dietary_restrictions_list?: string[];
  tshirt_size?: string;
  swag_selections?: Record<string, string>;
  additional_inquiry?: string;
  sync_to_bevy?: boolean;
}

/**
 * Updates a speaker confirmation and seamlessly synchronizes all profile and social fields directly to Bevy.
 */
export async function updateSpeakerConfirmationAction(
  input: UpdateSpeakerConfirmationInput,
): Promise<{ success: boolean; confirmationId?: string; error?: string }> {
  try {
    if (!(await isAuthorizedOrganizerSession())) {
      return { success: false, error: "Unauthorized: Organizer privileges required." };
    }

    const eventDoc = await getFirestoreEventByIdServer(String(input.event_id));
    if (!eventDoc) {
      return { success: false, error: "Event not found." };
    }

    // Resolve candidate doc IDs to identify this speaker
    const cleanEmail = input.speaker_email?.trim().toLowerCase();
    const hasValidEmail = cleanEmail && cleanEmail !== "synced from event roster" && cleanEmail.includes("@");

    let confirmationId = input.confirmation_id;
    let rawConf: Record<string, unknown> | null = null;

    const serviceToken = await getFirestoreServiceToken();
    if (confirmationId) {
      rawConf = await getFirestoreDoc("event_speaker_confirmations", confirmationId, serviceToken);
    }

    if (!rawConf && hasValidEmail) {
      const emailDocId = buildSpeakerConfirmationDocId(input.event_id, cleanEmail);
      rawConf = await getFirestoreDoc("event_speaker_confirmations", emailDocId, serviceToken);
      if (rawConf) {
        confirmationId = emailDocId;
      }
    }

    if (!rawConf && input.bevy_person_id) {
      const fallbackPersonEmail = `speaker_${input.bevy_person_id}@gdgjakarta.org`;
      const fallbackPersonDocId = buildSpeakerConfirmationDocId(input.event_id, fallbackPersonEmail);
      rawConf = await getFirestoreDoc("event_speaker_confirmations", fallbackPersonDocId, serviceToken);
      if (rawConf) {
        confirmationId = fallbackPersonDocId;
      }
    }

    if (!rawConf) {
      const fallbackNameEmail = `speaker_${encodeURIComponent(input.full_name.trim().toLowerCase().replace(/\s+/g, "_"))}@gdgjakarta.org`;
      const fallbackNameDocId = buildSpeakerConfirmationDocId(input.event_id, fallbackNameEmail);
      rawConf = await getFirestoreDoc("event_speaker_confirmations", fallbackNameDocId, serviceToken);
      if (rawConf) {
        confirmationId = fallbackNameDocId;
      }
    }

    if (!rawConf) {
      // Lookup by event_id and bevy_person_id or email
      const existingList = await queryFirestoreDocs<EventSpeakerConfirmation>(
        "event_speaker_confirmations",
        [
          {
            fieldFilter: {
              field: { fieldPath: "event_id" },
              op: "EQUAL",
              value: { stringValue: String(input.event_id) },
            },
          },
        ],
        undefined,
        serviceToken,
      );

      const found = existingList.find(
        (c) =>
          (input.bevy_person_id && c.bevy_person_id === input.bevy_person_id) ||
          (cleanEmail && c.speaker_email?.toLowerCase() === cleanEmail) ||
          c.full_name?.toLowerCase() === input.full_name.trim().toLowerCase(),
      );

      if (found) {
        confirmationId = found.id;
        rawConf = found as unknown as Record<string, unknown>;
      } else {
        // If still not found, construct a deterministic doc ID to create/persist it
        const fallbackEmail = hasValidEmail
          ? cleanEmail
          : `speaker_${input.bevy_person_id || encodeURIComponent(input.full_name.trim())}@gdgjakarta.org`;
        confirmationId = buildSpeakerConfirmationDocId(input.event_id, fallbackEmail);
      }
    }

    const currentConf = (rawConf as unknown as EventSpeakerConfirmation) || {};

    let updatedAcc: AccessibilityFields = {
      accessibility_status: currentConf.accessibility_status,
      accessibility_needs: currentConf.accessibility_needs,
      accessibility_notes: currentConf.accessibility_notes,
    };
    if (input.accessibility_status) {
      const accValidation = validateAccessibilityInput({
        accessibility_status: input.accessibility_status,
        accessibility_needs: input.accessibility_needs,
        accessibility_notes: input.accessibility_notes,
      });
      if (!accValidation.success) {
        return { success: false, error: accValidation.error };
      }
      updatedAcc = accValidation.data;
    }

    // If the user provided a new valid email that differs from the existing document's speaker_email,
    // write to the canonical email-based doc ID (which satisfies `allow create` in firestore.rules)
    // instead of mutating `speaker_email` on the old doc (which `allow update` rejects without hasTeamAccess).
    let effectiveSpeakerEmail: string;
    if (hasValidEmail && cleanEmail !== currentConf.speaker_email?.trim().toLowerCase()) {
      confirmationId = buildSpeakerConfirmationDocId(input.event_id, cleanEmail);
      effectiveSpeakerEmail = cleanEmail;
    } else {
      effectiveSpeakerEmail = currentConf.speaker_email
        ? currentConf.speaker_email
        : hasValidEmail
          ? cleanEmail
          : `speaker_${input.bevy_person_id || encodeURIComponent(input.full_name.trim())}@gdgjakarta.org`;
    }

    const now = new Date().toISOString();
    const cleanTwitter = cleanTwitterUsername(input.twitter_url);
    const cleanCompanyTwitter = cleanTwitterUsername(input.company_twitter_username);
    const cleanLinkedIn = cleanLinkedInIdentifier(input.linkedin_url);

    // Note: Do NOT include 'event_title' in updatedConf because firestore.rules hasOnlyAllowedFields strictly forbids event_title on event_speaker_confirmations!
    const updatedConf: EventSpeakerConfirmation = {
      ...currentConf,
      id: confirmationId,
      event_id: String(input.event_id),
      created_at: currentConf.created_at || now,
      full_name: input.full_name.trim(),
      display_name: input.display_name?.trim() || input.full_name.trim(),
      speaker_email: effectiveSpeakerEmail,
      job_title: input.job_title.trim(),
      company_institution: input.company_institution.trim(),
      speaker_profile_url: input.speaker_profile_url?.trim() || undefined,
      talk_type: input.talk_type,
      talk_title: input.talk_title.trim(),
      talk_description: input.talk_description?.trim() || undefined,
      session_slot: input.session_slot?.trim() || undefined,
      biography: input.biography?.trim() || undefined,
      bevy_person_id: input.bevy_person_id ?? currentConf.bevy_person_id ?? null,
      linkedin_url: input.linkedin_url?.trim() || undefined,
      twitter_url: input.twitter_url?.trim() || undefined,
      company_twitter_username: input.company_twitter_username?.trim() || undefined,
      instagram_username: input.instagram_username?.trim() || undefined,
      portfolio_url: input.portfolio_url?.trim() || undefined,
      whatsapp_number: input.whatsapp_number?.trim() || undefined,
      contact_channels: input.contact_channels || currentConf.contact_channels,
      google_ecosystem_or_technology:
        input.google_ecosystem_or_technology?.trim() || currentConf.google_ecosystem_or_technology || undefined,
      is_from_google_ecosystem: input.is_from_google_ecosystem || currentConf.is_from_google_ecosystem,
      ecosystem_details: input.ecosystem_details?.trim() || currentConf.ecosystem_details || undefined,
      presenter_role: input.presenter_role || currentConf.presenter_role || "speakers",
      presentation_slides_url: input.presentation_slides_url?.trim() || undefined,
      can_share_slides: input.can_share_slides || currentConf.can_share_slides || "Yes",
      dietary_restrictions: input.dietary_restrictions?.trim() || currentConf.dietary_restrictions || undefined,
      dietary_restrictions_list: input.dietary_restrictions_list || currentConf.dietary_restrictions_list,
      tshirt_size: input.tshirt_size?.trim() || currentConf.tshirt_size || undefined,
      swag_selections: input.swag_selections !== undefined ? input.swag_selections : currentConf.swag_selections,
      ...updatedAcc,
      additional_inquiry: input.additional_inquiry?.trim() || currentConf.additional_inquiry || undefined,
      updated_at: now,
    };

    // If Bevy Person ID exists and sync requested, PATCH Bevy Person endpoint with all fields
    let syncedToBevy = Boolean(currentConf.bevy_synced);
    if (updatedConf.bevy_person_id && input.sync_to_bevy !== false) {
      try {
        const { firstName, lastName } = splitFullName(updatedConf.full_name);
        const title = `${updatedConf.job_title}${updatedConf.company_institution ? ` at ${updatedConf.company_institution}` : ""}`;
        const bevyPayload: Partial<import("@/lib/bevy/client").BevyPersonInput> = {
          first_name: firstName,
          last_name: lastName,
          title,
          company: updatedConf.company_institution || undefined,
          bio:
            updatedConf.talk_description ||
            updatedConf.biography ||
            (updatedConf.talk_title ? `Speaker for: ${updatedConf.talk_title}` : ""),
          ...(input.bevy_picture_obj ? { picture: input.bevy_picture_obj as unknown as string } : {}),
          personal_twitter: cleanTwitter || undefined,
          company_twitter: cleanCompanyTwitter || undefined,
          personal_linkedin_page: cleanLinkedIn || undefined,
        };

        const bevyRes = await updateBevyPerson(Number(updatedConf.bevy_person_id), input.event_id, bevyPayload);
        if (bevyRes.success) {
          syncedToBevy = true;
          updatedConf.bevy_synced = true;
          updatedConf.bevy_synced_at = now;
        } else {
          console.warn("[updateSpeakerConfirmationAction] updateBevyPerson warning:", bevyRes.error);
        }
      } catch (bevyErr) {
        console.warn("[updateSpeakerConfirmationAction] updateBevyPerson error:", bevyErr);
      }
    }

    // Persist updated confirmation to Firestore
    await patchFirestoreDoc(
      "event_speaker_confirmations",
      confirmationId,
      updatedConf as unknown as Record<string, unknown>,
      true,
      serviceToken,
    );

    // Sync to event presenter list array (speakers, mentors, panelists, etc.)
    try {
      const roleKey = updatedConf.presenter_role || "speakers";
      const currentList = Array.isArray(eventDoc[roleKey]) ? [...(eventDoc[roleKey] as BevySpeaker[])] : [];
      const { firstName, lastName } = splitFullName(updatedConf.full_name);

      const updatedSpeakerObj: BevySpeaker & { confirmation_id?: string; talk_title?: string; email?: string } = {
        id: updatedConf.bevy_person_id || undefined,
        first_name: firstName,
        last_name: lastName,
        full_name: updatedConf.full_name,
        title: updatedConf.job_title,
        company: updatedConf.company_institution,
        bio: updatedConf.talk_description || updatedConf.biography || `Speaker for ${updatedConf.talk_title}`,
        picture: updatedConf.speaker_profile_url ? { url: updatedConf.speaker_profile_url } : undefined,
        picture_url: updatedConf.speaker_profile_url,
        speaker_type: updatedConf.talk_type,
        personal_twitter: cleanTwitter || undefined,
        company_twitter: cleanCompanyTwitter || undefined,
        personal_linkedin_page: cleanLinkedIn || undefined,
        linkedin_url: updatedConf.linkedin_url || undefined,
        event_person_id: updatedConf.bevy_person_id || undefined,
        confirmation_id: confirmationId,
        talk_title: updatedConf.talk_title,
        email:
          updatedConf.speaker_email && !updatedConf.speaker_email.startsWith("speaker_")
            ? updatedConf.speaker_email
            : undefined,
      };

      const existingIdx = currentList.findIndex(
        (s) =>
          (updatedConf.bevy_person_id && Number(s.id) === Number(updatedConf.bevy_person_id)) ||
          s.full_name?.toLowerCase() === updatedConf.full_name.toLowerCase(),
      );

      if (existingIdx >= 0) {
        currentList[existingIdx] = { ...currentList[existingIdx], ...updatedSpeakerObj };
      } else {
        currentList.push(updatedSpeakerObj);
      }

      await patchFirestoreDoc("events", String(input.event_id), { [roleKey]: currentList }, true, serviceToken);
      await updateBevyEvent(input.event_id, { [roleKey]: currentList });
    } catch (eventSyncErr) {
      console.warn("[updateSpeakerConfirmationAction] Failed updating event presenter array:", eventSyncErr);
    }

    revalidatePath(`/dashboard/events/${input.event_id}`);
    return { success: true, confirmationId };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to update speaker.") };
  }
}

export interface ExistingEventSlideOption {
  id: string;
  title: string;
  url: string;
  label: string;
}

export interface OfficialSlidePresetOption {
  id: string;
  label: string;
  url: string;
  is_default?: boolean;
}

/**
 * Loads official Short.io slide templates dynamically merged with static fallbacks,
 * plus slide templates from past and existing events in Firestore.
 */
export async function getExistingEventSlideTemplateOptionsAction(currentEventId: string | number): Promise<{
  success: boolean;
  options: ExistingEventSlideOption[];
  presets: Record<string, OfficialSlidePresetOption>;
}> {
  const options: ExistingEventSlideOption[] = [];
  const presets: Record<string, OfficialSlidePresetOption> = {
    gdg_default: { ...SPEAKER_SLIDE_TEMPLATE_PRESETS.gdg_default },
    devfest26: { ...SPEAKER_SLIDE_TEMPLATE_PRESETS.devfest26 },
  };

  // 1. Fetch dynamic shortlink titles via active provider
  try {
    const { getShortlinkProvider, hasShortioCredentials } = await import("@/lib/shortlinks/env");
    const { getShortLinkByPathViaProvider } = await import("@/lib/shortlinks/provider");
    const provider = await getShortlinkProvider();
    const shouldFetch = provider === "cloudflare" || (await hasShortioCredentials());

    if (shouldFetch) {
      const [gdgSlide, devfestSpeaker, devfestSlide] = await Promise.all([
        getShortLinkByPathViaProvider("gdg-slide-template"),
        getShortLinkByPathViaProvider("devfest26-speaker-template"),
        getShortLinkByPathViaProvider("devfest26-slide-template"),
      ]);
      for (const l of [gdgSlide, devfestSpeaker, devfestSlide]) {
        if (!l || l.archived || !l.path) continue;
        if (l.path === "gdg-slide-template" && l.title?.trim()) {
          presets.gdg_default.label = l.title.trim();
          if (l.secureShortURL) presets.gdg_default.url = l.secureShortURL;
        } else if (
          (l.path === "devfest26-slide-template" || l.path === "devfest26-speaker-template") &&
          l.title?.trim()
        ) {
          presets.devfest26.label = l.title.trim();
          if (l.secureShortURL) presets.devfest26.url = l.secureShortURL;
        }
      }
    }
  } catch (shortErr) {
    console.warn("[getExistingEventSlideTemplateOptionsAction] Could not refresh shortlink titles:", shortErr);
  }

  // 2. Fetch past/existing events
  try {
    const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    if (!projectId || !apiKey) return { success: true, options, presets };

    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/events?pageSize=100&key=${apiKey}`;
    const res = await fetch(url, {
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(6000) : undefined,
    });
    if (!res.ok) return { success: true, options: [], presets };

    const data = (await res.json()) as {
      documents?: Array<{
        name: string;
        fields?: Record<
          string,
          {
            stringValue?: string;
            mapValue?: { fields?: Record<string, { stringValue?: string }> };
            arrayValue?: {
              values?: Array<{
                mapValue?: { fields?: Record<string, { stringValue?: string }> };
              }>;
            };
          }
        >;
      }>;
    };

    const docs = data.documents || [];
    for (const doc of docs) {
      const docId = doc.name.split("/").pop();
      if (String(docId) === String(currentEventId)) continue;
      const f = doc.fields || {};
      const evTitle = f.title?.stringValue || `Event #${docId}`;

      // 1. Custom slide template URL on the event's speaker_config
      const customSpeakerUrl = f.speaker_config?.mapValue?.fields?.custom_slide_template_url?.stringValue?.trim();
      if (customSpeakerUrl) {
        options.push({
          id: `event_speaker_${docId}`,
          title: evTitle,
          url: customSpeakerUrl,
          label: `${evTitle} - Custom Speaker Template`,
        });
      }

      // 2. Presentation slides
      const slides = f.presentation_slides?.arrayValue?.values;
      if (Array.isArray(slides)) {
        for (let i = 0; i < slides.length; i++) {
          const sf = slides[i].mapValue?.fields || {};
          const slideUrl = sf.slides_url?.stringValue?.trim();
          const slideTitle =
            sf.title?.stringValue?.trim() || sf.slides_title?.stringValue?.trim() || "Presentation Slide";
          if (slideUrl) {
            options.push({
              id: `event_slide_${docId}_${i}`,
              title: evTitle,
              url: slideUrl,
              label: `${evTitle} - ${slideTitle}`,
            });
          }
        }
      }
    }
  } catch (err) {
    console.error("[getExistingEventSlideTemplateOptionsAction] Error:", err);
  }
  return { success: true, options, presets };
}

/**
 * Synchronizes session slots from saved presentation slides to speaker confirmations in Firestore.
 */
export async function syncSpeakerSessionSlotsFromSlidesAction(
  eventId: string | number,
  slides: EventPresentationSlide[],
): Promise<{ success: boolean; updatedCount?: number; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  try {
    const serviceToken = await getFirestoreServiceToken();
    const existingConfirmations = await queryFirestoreDocs<EventSpeakerConfirmation>(
      "event_speaker_confirmations",
      [
        {
          fieldFilter: {
            field: { fieldPath: "event_id" },
            op: "EQUAL",
            value: { stringValue: String(eventId) },
          },
        },
      ],
      undefined,
      serviceToken,
    );

    if (!existingConfirmations || existingConfirmations.length === 0) {
      return { success: true, updatedCount: 0 };
    }

    // Map speaker names to assigned slot string and slides URL
    const speakerMap = new Map<string, { sessionSlot: string; slidesUrl?: string }>();
    for (const slide of slides) {
      if (!slide) continue;
      const slot = slide.time_slot ? `${slide.time_slot}${slide.title ? ` • ${slide.title}` : ""}` : slide.title || "";

      if (!slot) continue;

      if (slide.speaker_name) {
        const names = slide.speaker_name.split(",").map((s: string) => s.trim().toLowerCase());
        for (const n of names) {
          if (n) speakerMap.set(n, { sessionSlot: slot, slidesUrl: slide.slides_url?.trim() });
        }
      }
      if (slide.speakers && Array.isArray(slide.speakers)) {
        for (const spk of slide.speakers) {
          if (spk.name) {
            speakerMap.set(spk.name.trim().toLowerCase(), { sessionSlot: slot, slidesUrl: slide.slides_url?.trim() });
          }
        }
      }
    }

    let updatedCount = 0;
    for (const conf of existingConfirmations) {
      if (!conf.id || conf.id.startsWith("roster_")) continue;
      const match = speakerMap.get(conf.full_name?.trim().toLowerCase());
      if (match) {
        const patches: Record<string, unknown> = {};
        if (conf.session_slot !== match.sessionSlot) {
          patches.session_slot = match.sessionSlot;
        }
        if (!conf.presentation_slides_url && match.slidesUrl) {
          patches.presentation_slides_url = match.slidesUrl;
        }

        if (Object.keys(patches).length > 0) {
          patches.updated_at = new Date().toISOString();
          await patchFirestoreDoc("event_speaker_confirmations", conf.id, patches, true, serviceToken);
          updatedCount++;
        }
      }
    }

    if (updatedCount > 0) {
      revalidatePath(`/dashboard/events/${eventId}`);
    }

    return { success: true, updatedCount };
  } catch (err) {
    console.error("[syncSpeakerSessionSlotsFromSlidesAction] Error:", err);
    return { success: false, error: extractApiMessage(err, "Failed to sync speaker session slots.") };
  }
}

/**
 * Updates the speaker invitation email template for an event.
 */
export async function updateEventSpeakerEmailTemplateAction(
  eventId: string | number,
  templateHtml: string,
): Promise<{ success: boolean; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  try {
    const existing = await getFirestoreEventByIdServer(String(eventId));
    const mergedTemplates = {
      ...(existing?.email_templates || {}),
      speaker_invitation: templateHtml,
    };

    const serviceToken = await getFirestoreServiceToken();
    await patchFirestoreDoc(
      "events",
      String(eventId),
      { email_templates: mergedTemplates as unknown as Record<string, unknown> },
      true,
      serviceToken,
    );
    revalidatePath(`/dashboard/events/${eventId}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to update speaker invitation email template.") };
  }
}

export async function uploadSpeakerImageToBevyAction(formData: FormData): Promise<{
  success: boolean;
  data?: BevyImageUploadResponse | null;
  url?: string;
  error?: string;
}> {
  try {
    const file = formData.get("image");
    const eventId = formData.get("eventId")?.toString() || "";
    const container = formData.get("container")?.toString() || "events";

    if (!(file instanceof Blob) || !eventId) {
      return { success: false, error: "Image file and eventId are required." };
    }

    const res = await uploadBevyImage(file, eventId, container);
    if (!res.success || !res.data) {
      return { success: false, error: res.error || "Failed to upload image to Bevy." };
    }

    const url = res.data.url || res.data.path || res.data.thumbnail_url || "";
    return { success: true, data: res.data, url };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to upload image to Bevy.") };
  }
}

export interface PublicSpeakerEcosystemItem {
  ecosystem: string;
  details?: string;
}

/**
 * Resolves ecosystem badges (GDE / GDG / WTM / Googler) with their specific expertise or chapter
 * details for speakers of an event. Publicly callable without authentication so live event pages
 * can render badges accurately. Reads locked confirmation docs via serviceToken and exposes only badge fields.
 */
export async function getEventSpeakerEcosystemPublicAction(eventId: string | number): Promise<{
  success: boolean;
  speakers?: Record<string, PublicSpeakerEcosystemItem>;
  error?: string;
}> {
  try {
    const serviceToken = await getFirestoreServiceToken();
    const eventDoc = (await getFirestoreDoc(
      "events",
      String(eventId),
      serviceToken,
    )) as unknown as FirestoreEvent | null;
    const result: Record<string, PublicSpeakerEcosystemItem> = {};

    // 1. First, check presentation_slides roles as a fast base layer
    if (eventDoc?.presentation_slides && Array.isArray(eventDoc.presentation_slides)) {
      for (const slide of eventDoc.presentation_slides) {
        if (!slide?.speakers || !Array.isArray(slide.speakers)) continue;
        for (const spk of slide.speakers) {
          const name = spk.name?.trim()?.toLowerCase();
          const role = spk.role?.trim();
          if (!name || !role) continue;

          // Check GDE pattern e.g. "GDE Firebase & Google Workspace | Executive..."
          const gdeMatch = role.match(/\b(GDE(?:\s+[^|@]+)?)/i);
          if (gdeMatch) {
            const raw = gdeMatch[1].trim();
            const cleanDetails = raw.replace(/^GDE\s*/i, "").trim();
            result[name] = {
              ecosystem: "GDE",
              details: cleanDetails ? `GDE ${cleanDetails}` : "GDE",
            };
            continue;
          }

          // Check GDGoC / GDSC pattern e.g. "GDGoC UI Lead | ..." or "GDSC ITB Lead | ..."
          const gdscMatch = role.match(/\b(GDGoC|GDSC)(?:\s+[^|@]+)?/i);
          if (gdscMatch) {
            const raw = gdscMatch[0].trim();
            result[name] = {
              ecosystem: "GDGoC / GDSC",
              details: raw,
            };
            continue;
          }

          // Check GDG pattern e.g. "GDG Jakarta Organizer | ..."
          const gdgMatch = role.match(/\b(GDG(?:\s+[^|@]+)?)/i);
          if (gdgMatch) {
            const raw = gdgMatch[1].trim();
            result[name] = {
              ecosystem: "GDG",
              details: raw,
            };
            continue;
          }

          // Check WTM pattern
          const wtmMatch = role.match(/\b(WTM(?:\s+[^|@]+)?|Women\s+Techmakers(?:\s+[^|@]+)?)/i);
          if (wtmMatch) {
            const raw = wtmMatch[1].trim();
            result[name] = {
              ecosystem: "WTM",
              details: raw,
            };
          }
        }
      }
    }

    // 2. Second, inspect event speakers, moderators, and panelists arrays for confirmation_ids and fetch individual docs
    // via serviceToken (event_speaker_confirmations is locked to hasTeamAccess in firestore.rules)
    const allRoleArrays = [
      ...(Array.isArray(eventDoc?.speakers) ? eventDoc.speakers : []),
      ...(Array.isArray(eventDoc?.moderators) ? eventDoc.moderators : []),
      ...(Array.isArray(eventDoc?.panelists) ? eventDoc.panelists : []),
    ];

    const confIds = Array.from(
      new Set(
        allRoleArrays.map((s) => (s as { confirmation_id?: string }).confirmation_id).filter(Boolean) as string[],
      ),
    );

    if (confIds.length > 0) {
      await Promise.all(
        confIds.map(async (cid) => {
          const doc = (await getFirestoreDoc(
            "event_speaker_confirmations",
            cid,
            serviceToken,
          )) as unknown as EventSpeakerConfirmation | null;
          if (doc?.is_from_google_ecosystem && doc.is_from_google_ecosystem !== "None above") {
            const item: PublicSpeakerEcosystemItem = {
              ecosystem: doc.is_from_google_ecosystem,
              details: doc.ecosystem_details?.trim() || undefined,
            };
            if (doc.full_name) {
              result[doc.full_name.trim().toLowerCase()] = item;
            }
            if (doc.display_name) {
              result[doc.display_name.trim().toLowerCase()] = item;
            }
            if (doc.bevy_person_id) {
              result[String(doc.bevy_person_id)] = item;
            }
          }
        }),
      );
    }

    return { success: true, speakers: result };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to resolve speaker ecosystems.") };
  }
}
