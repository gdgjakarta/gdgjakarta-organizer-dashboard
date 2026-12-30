"use client";

import { useState } from "react";

import Link from "next/link";

import { ArrowUpRight, CalendarX2, MapPin, Mic } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  applyStageOverrides,
  formatOffsetLabel,
  getDateKeyInTimeZone,
  getMinutesInTimeZone,
  isSafePublicHttpUrl,
  LIVE_AGENDA_TIME_ZONE,
  LIVE_AGENDA_TIME_ZONE_LABEL,
  resolveStageLiveState,
  type EventLiveAgendaConfig,
  type LiveAgendaSpeaker,
  type LiveAgendaStage,
  type LiveAgendaStatus,
  type LiveAgendaThemePresetDefinition,
} from "@/lib/events/live-agenda";
import { cn } from "@/lib/utils";

import type { ParallelLiveAgendaEvent } from "./live-agenda-view";

interface CurrentTimeColumnProps {
  now: Date | null;
  stages: LiveAgendaStage[];
  eventName: string;
  config: EventLiveAgendaConfig;
  preset: LiveAgendaThemePresetDefinition;
  fullAgendaUrl: string | null;
  parallelEvents?: ParallelLiveAgendaEvent[];
  colClassName?: string;
}

const STATUS_LABEL: Record<LiveAgendaStatus, string> = {
  live: "Happening now",
  upcoming: "Up next",
  finished: "Finished",
};

function formatClock(now: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: LIVE_AGENDA_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(now);
}

function formatDate(now: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: LIVE_AGENDA_TIME_ZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(now);
}

function stageTitle(name: string): string {
  return /track/i.test(name) ? name : `${name} Track`;
}

function formatSpeakersLine(speakers: LiveAgendaSpeaker[]): string {
  if (speakers.length === 1) {
    const [sp] = speakers;
    const role = sp.role?.trim();
    if (role && role.length <= 40) {
      return `${sp.name} · ${role}`;
    }
    return sp.name;
  }
  return speakers.map((sp) => sp.name).join(", ");
}

export function CurrentTimeColumn({
  now,
  stages,
  eventName,
  config,
  preset,
  fullAgendaUrl,
  parallelEvents,
  colClassName,
}: CurrentTimeColumnProps) {
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);

  const nowMinutes = now ? getMinutesInTimeZone(now) : null;
  const todayKey = now ? getDateKeyInTimeZone(now) : null;

  const effectiveLogoUrl =
    (isSafePublicHttpUrl(config.logo_url) ? config.logo_url?.trim() || null : null) ?? preset.defaultLogoUrl ?? null;

  const isMultiEvent = Boolean(parallelEvents && parallelEvents.length > 0);
  // Scope overrides and runtime controls to the base event in multi-event mode to prevent stageKey collisions.
  const visibleStages = isMultiEvent
    ? [
        ...applyStageOverrides(
          stages.filter((stage) => stage.eventId === config.event_id),
          config.stage_overrides,
        ),
        ...stages.filter((stage) => stage.eventId !== config.event_id),
      ]
    : applyStageOverrides(stages, config.stage_overrides);

  const globalOffsetLabel = formatOffsetLabel(config.global_offset_minutes ?? 0);

  return (
    <section
      aria-label="Current time and live agenda"
      className={cn("flex min-w-0 flex-col justify-center gap-8", colClassName ?? "lg:col-start-2 lg:row-start-1")}
    >
      <header className="flex justify-center">
        {effectiveLogoUrl && failedLogoUrl !== effectiveLogoUrl ? (
          // biome-ignore lint/performance/noImgElement: Dynamic organizer/preset logo URL without next/image host limits
          <img
            src={effectiveLogoUrl}
            alt={eventName || "GDG Jakarta"}
            onError={() => setFailedLogoUrl(effectiveLogoUrl)}
            className="h-16 w-auto max-w-full object-contain sm:h-20"
          />
        ) : (
          <div className="flex min-w-0 flex-col items-center gap-1.5 text-center text-shadow-[0_2px_16px] text-shadow-black/50">
            <p className="font-semibold text-xs text-white/80 uppercase tracking-[0.2em]">
              Google Developer Group Jakarta
            </p>
            <h1 className="max-w-full text-balance break-words font-bold text-2xl leading-tight tracking-tight sm:text-4xl">
              {eventName || "GDG Jakarta"}
            </h1>
          </div>
        )}
      </header>

      <div className="flex flex-col items-center gap-1 rounded-2xl border border-white/30 bg-white/15 p-4 text-center shadow-2xs backdrop-blur-sm sm:p-6">
        <time
          dateTime={now?.toISOString()}
          className="font-bold text-4xl tabular-nums tracking-tight min-[400px]:text-5xl sm:text-6xl"
          suppressHydrationWarning
        >
          {now ? formatClock(now) : "--:--:--"}
        </time>
        <p className="font-medium text-sm text-white/80">
          {LIVE_AGENDA_TIME_ZONE_LABEL} · {LIVE_AGENDA_TIME_ZONE}
        </p>
        <p className="min-h-5 text-white/80 text-xs">{now ? formatDate(now) : ""}</p>
        {globalOffsetLabel ? (
          <Badge className="mt-1 border-amber-300/50 bg-amber-400/25 text-amber-100 text-shadow-none">
            {globalOffsetLabel}
          </Badge>
        ) : null}
      </div>

      {visibleStages.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-white/40 border-dashed p-8 text-center">
          <div className="flex size-12 items-center justify-center rounded-xl bg-white/20 text-white">
            <CalendarX2 className="size-6" aria-hidden="true" />
          </div>
          <h2 className="font-semibold text-base">No agenda scheduled</h2>
          <p className="max-w-xs text-white/80 text-xs">
            There is no running or upcoming event with a published agenda yet. Check back closer to the event.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {visibleStages.map((stage) => {
            const belongsToConfigEvent = !isMultiEvent || stage.eventId === config.event_id;
            const control = belongsToConfigEvent ? config.stage_controls?.[stage.stageKey] : undefined;
            const state =
              nowMinutes !== null && todayKey !== null
                ? resolveStageLiveState({
                    stage,
                    nowMinutes,
                    todayKey,
                    globalOffsetMinutes: belongsToConfigEvent ? config.global_offset_minutes : 0,
                    control,
                  })
                : null;
            const stageOffsetLabel = state ? formatOffsetLabel(state.effectiveOffsetMinutes) : "";

            return (
              <article
                key={stage.id}
                className="flex flex-col gap-2 text-center text-shadow-[0_2px_16px] text-shadow-black/50"
              >
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <h2 className="font-semibold text-sm text-white/85 uppercase tracking-wider">
                    {stageTitle(stage.name)}
                  </h2>
                  {config.show_stage_location !== false && stage.location ? (
                    <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5 font-medium text-[11px] text-white/90 text-shadow-none">
                      <MapPin className="size-3 shrink-0" aria-hidden="true" />
                      <span className="max-w-48 truncate">{stage.location}</span>
                    </span>
                  ) : null}
                </div>

                {!state ? (
                  <div className="flex flex-col items-center gap-2 py-1" aria-busy="true">
                    <Skeleton className="h-7 w-3/4 rounded-lg bg-white/20" />
                    <div className="flex items-center justify-center gap-2">
                      <Skeleton className="h-5 w-24 rounded-full bg-white/20" />
                      <Skeleton className="h-4 w-28 rounded-full bg-white/20" />
                    </div>
                  </div>
                ) : state.mode === "paused" ? (
                  <>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <Badge className="border-transparent bg-amber-400 text-amber-950 text-shadow-none">Paused</Badge>
                      {stageOffsetLabel ? (
                        <Badge className="border-amber-300/50 bg-amber-400/25 text-amber-100 text-shadow-none">
                          {stageOffsetLabel}
                        </Badge>
                      ) : null}
                    </div>
                    <h3 className="text-balance break-words font-bold text-2xl leading-snug tracking-tight">
                      {state.pauseMessage || "Session temporarily paused"}
                    </h3>
                    {config.show_up_next !== false && state.upNext ? (
                      <div className="mx-auto mt-1 flex w-full max-w-md flex-col gap-0.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-center text-shadow-none backdrop-blur-xs">
                        <p className="break-words text-xs text-white/90">
                          <span className="font-semibold text-white/75 uppercase tracking-wide">Up next</span>
                          {state.upNext.shiftedTimeLabel || state.upNext.item.time ? (
                            <span className="font-semibold tabular-nums">
                              {" "}
                              · {state.upNext.shiftedTimeLabel || state.upNext.item.time}
                            </span>
                          ) : null}
                          {" — "}
                          <span className="font-medium text-white">{state.upNext.item.activity}</span>
                        </p>
                        {config.show_speakers !== false && state.upNext.item.speakers?.length ? (
                          <p className="break-words text-[11px] text-white/75">
                            {state.upNext.item.speakers.map((speaker) => speaker.name).join(", ")}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </>
                ) : state.current ? (
                  <>
                    <h3 className="text-balance break-words font-bold text-2xl leading-snug tracking-tight">
                      {state.current.item.activity}
                    </h3>
                    {config.show_speakers !== false && state.current.item.speakers?.length ? (
                      <p className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 break-words text-sm text-white/90">
                        <Mic className="size-3.5 shrink-0 text-white/75" aria-hidden="true" />
                        <span>{formatSpeakersLine(state.current.item.speakers)}</span>
                      </p>
                    ) : null}
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <Badge
                        className={cn(
                          "border-transparent text-shadow-none",
                          state.current.status === "live" ? preset.liveBadgeClass : "bg-white/20 text-white",
                        )}
                      >
                        {state.current.status === "live"
                          ? state.current.isPinned
                            ? "Pinned live"
                            : "Happening now"
                          : STATUS_LABEL[state.current.status]}
                      </Badge>
                      <span className="font-bold text-white/90 text-xs tabular-nums">
                        {state.current.shiftedTimeLabel || state.current.item.time}
                      </span>
                      {stageOffsetLabel ? (
                        <Badge className="border-amber-300/50 bg-amber-400/25 text-amber-100 text-shadow-none">
                          {stageOffsetLabel}
                        </Badge>
                      ) : null}
                    </div>
                    {config.show_up_next !== false && state.upNext ? (
                      <div className="mx-auto mt-1 flex w-full max-w-md flex-col gap-0.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-center text-shadow-none backdrop-blur-xs">
                        <p className="break-words text-xs text-white/90">
                          <span className="font-semibold text-white/75 uppercase tracking-wide">Up next</span>
                          {state.upNext.shiftedTimeLabel || state.upNext.item.time ? (
                            <span className="font-semibold tabular-nums">
                              {" "}
                              · {state.upNext.shiftedTimeLabel || state.upNext.item.time}
                            </span>
                          ) : null}
                          {" — "}
                          <span className="font-medium text-white">{state.upNext.item.activity}</span>
                        </p>
                        {config.show_speakers !== false && state.upNext.item.speakers?.length ? (
                          <p className="break-words text-[11px] text-white/75">
                            {state.upNext.item.speakers.map((speaker) => speaker.name).join(", ")}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </>
                ) : (
                  <p className="text-sm text-white/80">Schedule to be announced</p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {parallelEvents && parallelEvents.length > 0 ? (
        <div className="flex flex-col items-center gap-2 text-center text-shadow-[0_2px_16px] text-shadow-black/50">
          <p className="font-medium text-sm text-white/90">Open dedicated live board</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {parallelEvents.map((ev) => (
              <Link
                key={ev.eventId}
                href={ev.liveAgendaUrl}
                className="inline-flex items-center gap-1 rounded-full border border-white/30 bg-white/15 px-3 py-1 font-semibold text-xs text-white text-shadow-none transition-colors hover:bg-white/25 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/60"
              >
                <span className="max-w-48 truncate">{ev.eventName}</span>
                <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
              </Link>
            ))}
          </div>
          {fullAgendaUrl && isSafePublicHttpUrl(fullAgendaUrl) ? (
            <a
              href={fullAgendaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 font-semibold text-xs text-white/85 underline underline-offset-4 outline-none focus-visible:ring-4 focus-visible:ring-white/60"
            >
              {fullAgendaUrl.replace(/^https?:\/\//, "")}
            </a>
          ) : null}
        </div>
      ) : fullAgendaUrl && isSafePublicHttpUrl(fullAgendaUrl) ? (
        <div className="flex flex-col gap-1 text-center text-shadow-[0_2px_16px] text-shadow-black/50">
          <p className="font-medium text-sm text-white/90">See full agenda here</p>
          <a
            href={fullAgendaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all font-bold text-base underline underline-offset-4 outline-none focus-visible:ring-4 focus-visible:ring-white/60"
          >
            {fullAgendaUrl.replace(/^https?:\/\//, "")}
          </a>
        </div>
      ) : null}
    </section>
  );
}
