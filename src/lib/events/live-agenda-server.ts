/**
 * Server-only loaders for per-event dynamic live agenda views and Server Actions.
 * Do not import from Client Components.
 */

import { getBevyChapterEvents, getPublicEventById } from "@/lib/bevy/client";
import { getAllEventSpeakers } from "@/lib/bevy/speakers";
import type { BevyEvent } from "@/lib/bevy/types";
import type { EventFeedbackConfig } from "@/lib/firestore/types";
import { isServiceAccountConfigured } from "@/lib/google-service-account";
import { isAuthorizedTeamSession } from "@/server/auth-guard";
import { getFirestoreDoc, getFirestoreEventByIdServer, getFirestoreServiceToken } from "@/server/firestore-admin";

import { hasActualAgendaActivities } from "./agenda-unification";
import {
  buildLiveAgendaStages,
  getDateKeyInTimeZone,
  isSafePublicHttpUrl,
  normalizeEventLiveAgendaConfig,
} from "./live-agenda";
import type { ResolvedLiveAgendaEventContext } from "./live-agenda-types";

/**
 * Loads combined Bevy + Firestore event data, unified live stages, normalized
 * `event_live_agenda/{eventId}` config, and safe fallback board defaults.
 */
export async function loadEventLiveAgendaContext(
  eventId: string,
  options?: { allowUnpublished?: boolean },
): Promise<ResolvedLiveAgendaEventContext | null> {
  const cleanId = eventId.trim();
  // biome-ignore lint/suspicious/noControlCharactersInRegex: block control characters in Firestore document IDs
  if (!cleanId || cleanId.length > 128 || /[/\\]|\.\.|[\s\u0000-\u001f\u007f]/.test(cleanId)) {
    return null;
  }

  const serviceToken = isServiceAccountConfigured()
    ? await getFirestoreServiceToken().catch(() => undefined)
    : undefined;
  const [bevy, firestore, rawLiveAgenda, rawFeedbackConfig] = await Promise.all([
    getPublicEventById(cleanId).catch(() => null),
    getFirestoreEventByIdServer(cleanId).catch(() => null),
    getFirestoreDoc("event_live_agenda", cleanId, serviceToken).catch(() => null),
    getFirestoreDoc("event_feedback_configs", cleanId, serviceToken).catch(() => null),
  ]);

  if (!bevy && !firestore) {
    return null;
  }

  if (!options?.allowUnpublished && firestore) {
    const statusLower = String(firestore.status ?? "")
      .toLowerCase()
      .trim();
    const isUnpublished =
      statusLower === "draft" ||
      statusLower === "cancelled" ||
      statusLower === "canceled" ||
      firestore.is_hidden === true ||
      (firestore as { hidden?: boolean }).hidden === true ||
      firestore.is_test === true;
    if (isUnpublished && !(await isAuthorizedTeamSession())) {
      return null;
    }
  }

  const eventName = bevy?.title || firestore?.title || "GDG Jakarta Event";
  const rawStartDate = bevy?.start_date || firestore?.start_date || "";
  const startDate = rawStartDate && Number.isFinite(Date.parse(rawStartDate)) ? rawStartDate : new Date().toISOString();
  const rawEndDate = bevy?.end_date || firestore?.end_date || "";
  const endDate = rawEndDate && Number.isFinite(Date.parse(rawEndDate)) ? rawEndDate : null;

  const agenda = hasActualAgendaActivities(bevy?.agenda) ? bevy?.agenda : (firestore?.agenda ?? bevy?.agenda ?? null);

  const speakers = getAllEventSpeakers(
    bevy ?? (firestore as unknown as BevyEvent | null),
    bevy ? (firestore as unknown as Partial<BevyEvent> | null) : undefined,
  );

  const stages = buildLiveAgendaStages({
    eventId: cleanId,
    eventTitle: eventName,
    startDate,
    endDate,
    agenda,
    speakers,
    sessions: firestore?.sessions,
    presentationSlides: firestore?.presentation_slides,
    defaultSessionLocation: firestore?.default_session_location,
  });

  const config = normalizeEventLiveAgendaConfig(rawLiveAgenda, cleanId);

  const rawVenueMapUrl =
    firestore?.venue_map_url?.trim() || firestore?.venue?.venue_map_url?.trim() || bevy?.venue_map_url?.trim() || "";
  const venueMapUrl = isSafePublicHttpUrl(rawVenueMapUrl) ? rawVenueMapUrl : null;

  const venueName = (firestore?.venue?.name || bevy?.venue_name || "").trim();
  const venueCity = (firestore?.venue?.city || bevy?.venue_city || "").trim();
  const venueMapCaption = venueName ? `Find your way around ${venueName}${venueCity ? `, ${venueCity}` : ""}.` : null;

  const feedbackConfig = rawFeedbackConfig as Partial<EventFeedbackConfig> | null;
  const rawFeedbackUrl = feedbackConfig?.attendee?.short_url?.trim() || "";
  const feedbackUrl = isSafePublicHttpUrl(rawFeedbackUrl)
    ? rawFeedbackUrl
    : `https://gdgjakarta.com/events/${encodeURIComponent(cleanId)}/feedback`;

  const rawFullAgendaUrl = firestore?.live_short_url?.trim() || "";
  const fullAgendaUrl = isSafePublicHttpUrl(rawFullAgendaUrl)
    ? rawFullAgendaUrl
    : `https://gdgjakarta.com/events/${encodeURIComponent(cleanId)}#agenda`;

  return {
    eventId: cleanId,
    eventName,
    startDate,
    endDate,
    stages,
    config,
    defaults: {
      eventName,
      venueMapUrl,
      venueMapCaption,
      feedbackUrl,
      fullAgendaUrl,
    },
    initialFirestoreUpdatedAt: firestore?.updated_at ?? null,
  };
}

/**
 * Returns IDs of the nearest running or upcoming published events sharing the same start day (WIB).
 */
export async function resolveNearestLiveEventIds(): Promise<string[]> {
  const bevy = await getBevyChapterEvents(undefined, 100, 1, true, "Published");
  const today = getDateKeyInTimeZone(new Date());

  const upcoming = (bevy?.results ?? [])
    .filter((event) => Boolean(event.start_date) && Number.isFinite(Date.parse(event.start_date)))
    .map((event) => ({
      id: String(event.id),
      startDay: getDateKeyInTimeZone(event.start_date),
      endDay: getDateKeyInTimeZone(
        event.end_date && Number.isFinite(Date.parse(event.end_date)) ? event.end_date : event.start_date,
      ),
    }))
    .filter((event) => event.endDay >= today)
    .sort((a, b) => a.startDay.localeCompare(b.startDay));

  const nearestStartDay = upcoming[0]?.startDay;
  if (!nearestStartDay) return [];
  return upcoming.filter((event) => event.startDay === nearestStartDay).map((event) => event.id);
}
