"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { AlertOctagon, AlertTriangle, Maximize, Megaphone, Minimize } from "lucide-react";

import { Button } from "@/components/ui/button";
import { getAllEventSpeakers } from "@/lib/bevy/speakers";
import type { BevyEvent } from "@/lib/bevy/types";
import { hasActualAgendaActivities } from "@/lib/events/agenda-unification";
import {
  buildLiveAgendaStages,
  isSafePublicHttpUrl,
  LIVE_AGENDA_THEME_PRESETS,
  normalizeEventLiveAgendaConfig,
  type EventLiveAgendaConfig,
  type LiveAgendaAnnouncementTone,
  type LiveAgendaBoardDefaults,
  type LiveAgendaStage,
} from "@/lib/events/live-agenda";
import { generateQrSvgDataUrl } from "@/lib/printers/qr-svg";
import { cn } from "@/lib/utils";

import { CurrentTimeColumn } from "./current-time-column";
import { FeedbackColumn } from "./feedback-column";
import { VenueMapColumn } from "./venue-map-column";

export interface ParallelLiveAgendaEvent {
  eventId: string;
  eventName: string;
  fullAgendaUrl: string;
  liveAgendaUrl: string;
}

interface LiveAgendaViewProps {
  eventId?: string;
  eventName: string;
  startDate?: string;
  endDate?: string | null;
  stages: LiveAgendaStage[];
  initialConfig: EventLiveAgendaConfig;
  defaults: LiveAgendaBoardDefaults;
  parallelEvents?: ParallelLiveAgendaEvent[];
}

const ANNOUNCEMENT_TONE_CLASS: Record<LiveAgendaAnnouncementTone, string> = {
  info: "border-sky-200/40 bg-sky-950/75 text-sky-50",
  warning: "border-amber-300/60 bg-amber-400/95 text-amber-950",
  urgent: "border-rose-300/70 bg-rose-600/95 text-white",
};

function AnnouncementIcon({ tone }: { tone: LiveAgendaAnnouncementTone }) {
  if (tone === "urgent") return <AlertOctagon className="size-4 shrink-0" aria-hidden="true" />;
  if (tone === "warning") return <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />;
  return <Megaphone className="size-4 shrink-0" aria-hidden="true" />;
}

export function LiveAgendaView({
  eventId,
  eventName,
  startDate,
  endDate,
  stages,
  initialConfig,
  defaults,
  parallelEvents,
}: LiveAgendaViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  // Null until mounted so server and client markup match; the clock fills in right after hydration.
  const [now, setNow] = useState<Date | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [config, setConfig] = useState<EventLiveAgendaConfig>(initialConfig);
  const [liveStages, setLiveStages] = useState<LiveAgendaStage[]>(stages);
  const [liveDefaults, setLiveDefaults] = useState<LiveAgendaBoardDefaults>(defaults);
  const [failedBgUrl, setFailedBgUrl] = useState<string | null>(null);
  const [failedVenueMapUrl, setFailedVenueMapUrl] = useState<string | null>(null);

  useEffect(() => {
    setConfig(initialConfig);
  }, [initialConfig]);

  useEffect(() => {
    setLiveStages(stages);
  }, [stages]);

  useEffect(() => {
    setLiveDefaults(defaults);
  }, [defaults]);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const syncFullscreen = () => setIsFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  useEffect(() => {
    if (!eventId || (parallelEvents && parallelEvents.length > 0)) return;

    let cancelled = false;
    let unsubConfig: (() => void) | undefined;
    let unsubEvent: (() => void) | undefined;

    void (async () => {
      try {
        const { subscribeEventLiveAgenda, subscribeFirestoreEventDoc } = await import("@/lib/firestore/client");
        if (cancelled) return;

        unsubConfig = subscribeEventLiveAgenda(
          eventId,
          (next) => {
            setConfig(next ?? normalizeEventLiveAgendaConfig(null, eventId));
          },
          (error) => {
            console.warn(`[LiveAgenda] Live config subscription error for ${eventId}:`, error);
          },
        );

        unsubEvent = subscribeFirestoreEventDoc(
          eventId,
          (docData) => {
            const hasDocAgenda = hasActualAgendaActivities(docData.agenda);
            const hasDocSessions = Array.isArray(docData.sessions) && docData.sessions.length > 0;
            if (hasDocAgenda || hasDocSessions) {
              const rebuilt = buildLiveAgendaStages({
                eventId,
                eventTitle: docData.title || eventName,
                startDate: docData.start_date || startDate || new Date().toISOString(),
                endDate: docData.end_date ?? endDate ?? null,
                agenda: docData.agenda ?? null,
                speakers: getAllEventSpeakers(docData as unknown as BevyEvent),
                sessions: docData.sessions,
                presentationSlides: docData.presentation_slides,
                defaultSessionLocation: docData.default_session_location,
              });
              if (rebuilt.length > 0) {
                setLiveStages((prev) => {
                  if (hasDocAgenda || prev.length === 0) return rebuilt;
                  // Keep richer Bevy-sourced items when Firestore only holds bare session shells.
                  const prevHasRichItems = prev.some((s) => s.items.some((it) => !it.id.startsWith("session-item-")));
                  const rebuiltHasRichItems = rebuilt.some((s) =>
                    s.items.some((it) => !it.id.startsWith("session-item-")),
                  );
                  return prevHasRichItems && !rebuiltHasRichItems ? prev : rebuilt;
                });
              }
            }

            setLiveDefaults((prev) => {
              const nextEventName = docData.title?.trim() || prev.eventName;
              const rawMapUrl = docData.venue_map_url?.trim() || docData.venue?.venue_map_url?.trim() || "";
              const nextVenueMapUrl =
                rawMapUrl && isSafePublicHttpUrl(rawMapUrl) ? rawMapUrl : prev.venueMapUrl;
              const venueName = docData.venue?.name?.trim() || "";
              const venueCity = docData.venue?.city?.trim() || "";
              const nextVenueMapCaption = venueName
                ? `Find your way around ${venueName}${venueCity ? `, ${venueCity}` : ""}.`
                : prev.venueMapCaption;
              const rawFullAgenda = docData.live_short_url?.trim() || "";
              const nextFullAgendaUrl =
                rawFullAgenda && isSafePublicHttpUrl(rawFullAgenda) ? rawFullAgenda : prev.fullAgendaUrl;

              return {
                ...prev,
                eventName: nextEventName,
                venueMapUrl: nextVenueMapUrl,
                venueMapCaption: nextVenueMapCaption,
                fullAgendaUrl: nextFullAgendaUrl,
              };
            });
          },
          (error) => {
            console.warn(`[LiveAgenda] Event subscription error for ${eventId}:`, error);
          },
        );
      } catch (error) {
        console.warn("[LiveAgenda] Failed to initialize live Firestore listeners:", error);
      }
    })();

    return () => {
      cancelled = true;
      unsubConfig?.();
      unsubEvent?.();
    };
  }, [eventId, eventName, startDate, endDate, parallelEvents]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await containerRef.current?.requestFullscreen();
      }
    } catch (error) {
      console.warn("[LiveAgenda] Fullscreen is not available:", error);
    }
  }, []);

  const preset = LIVE_AGENDA_THEME_PRESETS[config.theme_preset ?? "emerald"] ?? LIVE_AGENDA_THEME_PRESETS.emerald;
  const bgImageUrl =
    (isSafePublicHttpUrl(config.background_image_url) ? config.background_image_url?.trim() || null : null) ??
    preset.defaultBackgroundUrl ??
    null;

  const rawVenueMapUrl = isSafePublicHttpUrl(config.venue_map_url)
    ? config.venue_map_url?.trim() || null
    : liveDefaults.venueMapUrl;
  const effectiveVenueMapUrl =
    config.show_venue_map === false
      ? null
      : rawVenueMapUrl && isSafePublicHttpUrl(rawVenueMapUrl)
        ? rawVenueMapUrl
        : null;
  const effectiveVenueMapCaption = config.venue_map_caption?.trim() || liveDefaults.venueMapCaption;

  const rawFeedbackUrl = isSafePublicHttpUrl(config.feedback_url)
    ? config.feedback_url?.trim() || null
    : liveDefaults.feedbackUrl.trim() || null;
  const candidateFeedbackUrl =
    config.show_feedback === false
      ? null
      : rawFeedbackUrl && isSafePublicHttpUrl(rawFeedbackUrl)
        ? rawFeedbackUrl
        : null;

  // Check QR encodability upfront (Version 5 limit) so the grid collapses immediately instead of leaving an empty slot.
  const effectiveFeedbackUrl = useMemo(() => {
    if (!candidateFeedbackUrl) return null;
    try {
      generateQrSvgDataUrl(candidateFeedbackUrl);
      return candidateFeedbackUrl;
    } catch {
      return null;
    }
  }, [candidateFeedbackUrl]);

  const rawFullAgendaUrl = isSafePublicHttpUrl(config.full_agenda_url)
    ? config.full_agenda_url?.trim() || null
    : liveDefaults.fullAgendaUrl.trim() || null;
  const effectiveFullAgendaUrl =
    rawFullAgendaUrl && isSafePublicHttpUrl(rawFullAgendaUrl) ? rawFullAgendaUrl : null;

  const showVenueColumn = Boolean(effectiveVenueMapUrl && failedVenueMapUrl !== effectiveVenueMapUrl);
  const showFeedbackColumn = Boolean(effectiveFeedbackUrl);

  const gridClass =
    showVenueColumn && showFeedbackColumn
      ? "grid flex-1 grid-cols-1 gap-6 lg:grid-cols-3"
      : showVenueColumn || showFeedbackColumn
        ? "mx-auto grid w-full max-w-5xl flex-1 grid-cols-1 gap-8 lg:grid-cols-2"
        : "mx-auto grid w-full max-w-2xl flex-1 grid-cols-1 gap-6";

  const timeColClass =
    showVenueColumn && showFeedbackColumn
      ? "lg:col-start-2 lg:row-start-1"
      : showVenueColumn
        ? "lg:col-start-2 lg:row-start-1"
        : "lg:col-start-1 lg:row-start-1";

  const venueColClass = "lg:col-start-1 lg:row-start-1";
  const feedbackColClass = showVenueColumn ? "lg:col-start-3 lg:row-start-1" : "lg:col-start-2 lg:row-start-1";

  const displayEventName = parallelEvents?.length ? eventName : liveDefaults.eventName || eventName;
  const announcement = config.announcement;
  const announcementMessage = announcement?.enabled ? announcement.message.trim() : "";
  const announcementTone: LiveAgendaAnnouncementTone = announcement?.tone ?? "info";
  const isUrgentAnnouncement = announcementTone === "urgent";

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative flex flex-1 flex-col overflow-hidden",
        preset.containerClass,
        isFullscreen ? "h-screen rounded-none" : "min-h-[calc(100svh-12rem)] rounded-2xl",
      )}
    >
      {bgImageUrl && failedBgUrl !== bgImageUrl ? (
        <>
          {/* biome-ignore lint/performance/noImgElement: Dynamic organizer/preset background URL without next/image host limits */}
          <img
            src={bgImageUrl}
            alt=""
            aria-hidden="true"
            onError={() => setFailedBgUrl(bgImageUrl)}
            className="pointer-events-none absolute inset-0 size-full object-cover"
          />
          <div className={cn("pointer-events-none absolute inset-0", preset.scrimClass)} />
        </>
      ) : null}

      <Button
        type="button"
        size="icon"
        variant="ghost"
        onClick={toggleFullscreen}
        aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
        className="absolute top-4 right-4 z-20 text-white hover:bg-white/20 hover:text-white"
      >
        {isFullscreen ? <Minimize /> : <Maximize />}
      </Button>

      <div className="relative z-10 flex flex-1 flex-col gap-6 overflow-y-auto p-4 sm:p-6 md:p-10">
        {announcementMessage ? (
          <div
            role={isUrgentAnnouncement ? "alert" : "status"}
            aria-live={isUrgentAnnouncement ? "assertive" : "polite"}
            className={cn(
              "mx-auto flex w-full max-w-4xl items-center justify-center gap-2.5 rounded-xl border px-4 py-2.5 pr-12 text-center font-semibold text-sm shadow-md backdrop-blur-sm sm:pr-4",
              ANNOUNCEMENT_TONE_CLASS[announcementTone],
            )}
          >
            <AnnouncementIcon tone={announcementTone} />
            <span className="min-w-0 text-balance break-words">{announcementMessage}</span>
          </div>
        ) : null}

        <div className={gridClass}>
          <CurrentTimeColumn
            now={now}
            stages={liveStages}
            eventName={displayEventName}
            config={config}
            preset={preset}
            fullAgendaUrl={effectiveFullAgendaUrl}
            parallelEvents={parallelEvents}
            colClassName={timeColClass}
          />
          {showVenueColumn ? (
            <VenueMapColumn
              venueMapUrl={effectiveVenueMapUrl}
              caption={effectiveVenueMapCaption}
              colClassName={venueColClass}
              onImageError={setFailedVenueMapUrl}
            />
          ) : null}
          {showFeedbackColumn ? (
            <FeedbackColumn
              eventName={displayEventName}
              feedbackUrl={effectiveFeedbackUrl}
              title={config.feedback_title}
              subtitle={config.feedback_subtitle}
              qrTextClass={preset.qrTextClass}
              colClassName={feedbackColClass}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
