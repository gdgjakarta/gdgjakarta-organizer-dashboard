import type { BevyAgenda, BevySpeaker } from "@/lib/bevy/types";
import type { EventPresentationSlide, EventSession } from "@/lib/firestore/types";

import { buildUnifiedAgenda } from "./agenda-unification";
import type {
  EventLiveAgendaConfig,
  LiveAgendaAnnouncement,
  LiveAgendaAnnouncementTone,
  LiveAgendaEventPhase,
  LiveAgendaHighlight,
  LiveAgendaItem,
  LiveAgendaSpeaker,
  LiveAgendaStage,
  LiveAgendaStageControl,
  LiveAgendaStageMode,
  LiveAgendaStageOverride,
  LiveAgendaStatus,
  LiveAgendaThemePreset,
  LiveAgendaThemePresetDefinition,
  ResolvedLiveAgendaHighlight,
  ResolvedStageLiveState,
} from "./live-agenda-types";

export type {
  EventLiveAgendaConfig,
  LiveAgendaAnnouncement,
  LiveAgendaAnnouncementTone,
  LiveAgendaBoardDefaults,
  LiveAgendaConfigPatch,
  LiveAgendaEventPhase,
  LiveAgendaHighlight,
  LiveAgendaItem,
  LiveAgendaRuntimePatch,
  LiveAgendaSpeaker,
  LiveAgendaStage,
  LiveAgendaStageControl,
  LiveAgendaStageMode,
  LiveAgendaStageOverride,
  LiveAgendaStatus,
  LiveAgendaThemePreset,
  LiveAgendaThemePresetDefinition,
  ResolvedLiveAgendaEventContext,
  ResolvedLiveAgendaHighlight,
  ResolvedStageLiveState,
} from "./live-agenda-types";

export const LIVE_AGENDA_TIME_ZONE = "Asia/Jakarta";
export const LIVE_AGENDA_TIME_ZONE_LABEL = "WIB";

/** Live agenda page background; applied through the `--live-agenda-bg` CSS variable. */
export const LIVE_AGENDA_BACKGROUND_URL = "https://assets.gdgjakarta.org/devfest/background.png";
export const LIVE_AGENDA_LOGO_URL = "https://assets.gdgjakarta.org/devfest/devfest-logo.png";

export const LIVE_AGENDA_VENUE_MAP_URL = "https://assets.gdgjakarta.org/devfest/instagram-post-21.png";
/** Full agenda page, linked under the live highlights. */
export const LIVE_AGENDA_FULL_AGENDA_URL = "https://gdgjakarta.org/devfest26";
export const LIVE_AGENDA_FEEDBACK_URL = "http://gdgjakarta.org/feedback";

export const MAX_LIVE_AGENDA_OFFSET_MINUTES = 180;
export const MAX_LIVE_AGENDA_STAGE_KEYS = 30;
export const MAX_LIVE_AGENDA_URL_LENGTH = 2000;

const DEFAULT_LAST_ITEM_MINUTES = 60;
const GENERIC_STAGE_TITLES = new Set(["agenda schedule", "event agenda schedule"]);
const DANGEROUS_OBJECT_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const VALID_STAGE_MODES = new Set<LiveAgendaStageMode>(["auto", "pinned", "paused"]);
const VALID_ANNOUNCEMENT_TONES = new Set<LiveAgendaAnnouncementTone>(["info", "warning", "urgent"]);

export const LIVE_AGENDA_THEME_PRESETS: Record<LiveAgendaThemePreset, LiveAgendaThemePresetDefinition> = {
  emerald: {
    id: "emerald",
    label: "Emerald",
    description: "Deep emerald gradient built for high-contrast stage screens.",
    containerClass: "bg-gradient-to-br from-emerald-950 via-slate-950 to-teal-950 text-white",
    scrimClass: "bg-slate-950/60",
    liveBadgeClass: "bg-emerald-500 text-slate-950",
    qrTextClass: "text-emerald-300",
    accentDotClass: "bg-emerald-400",
  },
  "google-blue": {
    id: "google-blue",
    label: "Google Blue",
    description: "Vibrant blue-to-sky stage backdrop matching GDG events.",
    containerClass: "bg-gradient-to-br from-blue-950 via-slate-950 to-sky-950 text-white",
    scrimClass: "bg-slate-950/60",
    liveBadgeClass: "bg-blue-500 text-white",
    qrTextClass: "text-sky-300",
    accentDotClass: "bg-blue-400",
  },
  slate: {
    id: "slate",
    label: "Slate",
    description: "Minimal neutral monochrome theme for clean projection.",
    containerClass: "bg-gradient-to-br from-slate-900 via-slate-950 to-zinc-950 text-white",
    scrimClass: "bg-slate-950/65",
    liveBadgeClass: "bg-slate-100 text-slate-950",
    qrTextClass: "text-slate-200",
    accentDotClass: "bg-slate-300",
  },
  amber: {
    id: "amber",
    label: "Amber",
    description: "Warm amber-stone stage backdrop for workshops and keynotes.",
    containerClass: "bg-gradient-to-br from-amber-950 via-stone-950 to-orange-950 text-white",
    scrimClass: "bg-stone-950/60",
    liveBadgeClass: "bg-amber-400 text-stone-950",
    qrTextClass: "text-amber-300",
    accentDotClass: "bg-amber-400",
  },
  devfest: {
    id: "devfest",
    label: "DevFest",
    description: "DevFest Jakarta artwork with default background and logo.",
    containerClass: "bg-slate-950 text-white",
    scrimClass: "bg-slate-950/55",
    liveBadgeClass: "bg-emerald-500 text-slate-950",
    qrTextClass: "text-amber-300",
    accentDotClass: "bg-amber-400",
    defaultBackgroundUrl: LIVE_AGENDA_BACKGROUND_URL,
    defaultLogoUrl: LIVE_AGENDA_LOGO_URL,
  },
};

const VALID_THEME_PRESETS = new Set<LiveAgendaThemePreset>(
  Object.keys(LIVE_AGENDA_THEME_PRESETS) as LiveAgendaThemePreset[],
);

export function isValidLiveAgendaThemePreset(value: unknown): value is LiveAgendaThemePreset {
  return typeof value === "string" && VALID_THEME_PRESETS.has(value as LiveAgendaThemePreset);
}

export function isValidLiveAgendaStageMode(value: unknown): value is LiveAgendaStageMode {
  return typeof value === "string" && VALID_STAGE_MODES.has(value as LiveAgendaStageMode);
}

export function isValidLiveAgendaAnnouncementTone(value: unknown): value is LiveAgendaAnnouncementTone {
  return typeof value === "string" && VALID_ANNOUNCEMENT_TONES.has(value as LiveAgendaAnnouncementTone);
}

/** Clamps a delay/early offset to integer minutes within `[-180, 180]`. */
export function clampOffsetMinutes(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  const rounded = Math.round(value);
  const clamped = Math.max(-MAX_LIVE_AGENDA_OFFSET_MINUTES, Math.min(MAX_LIVE_AGENDA_OFFSET_MINUTES, rounded));
  return clamped === 0 ? 0 : clamped;
}

/** Accepts only syntactically valid `http:`/`https:` URLs without embedded whitespace or control chars. */
export function isSafePublicHttpUrl(url: string | null | undefined): boolean {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > MAX_LIVE_AGENDA_URL_LENGTH) return false;
  // biome-ignore lint/suspicious/noControlCharactersInRegex: reject ASCII control chars in untrusted URLs
  if (/[\s\u0000-\u001f\u007f]/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

/** Formats minutes since midnight into `HH:MM`, wrapping cleanly modulo 1440. */
export function formatMinutesAsClock(minutes: number): string {
  const rounded = Math.round(minutes);
  const wrapped = ((rounded % 1440) + 1440) % 1440;
  const hours = String(Math.floor(wrapped / 60)).padStart(2, "0");
  const mins = String(wrapped % 60).padStart(2, "0");
  return `${hours}:${mins}`;
}

/** Formats a shifted schedule window as `"HH:MM - HH:MM WIB"`. */
export function formatShiftedTimeRange(startMinutes: number, endMinutes: number, offsetMinutes: number): string {
  return `${formatMinutesAsClock(startMinutes + offsetMinutes)} - ${formatMinutesAsClock(endMinutes + offsetMinutes)} ${LIVE_AGENDA_TIME_ZONE_LABEL}`;
}

/** Formats a signed minute offset for badge display (e.g. `"+15m delay"`, `"10m early"`, `""`). */
export function formatOffsetLabel(offsetMinutes: number): string {
  const clamped = clampOffsetMinutes(offsetMinutes);
  if (clamped === 0) return "";
  return clamped > 0 ? `+${clamped}m delay` : `${Math.abs(clamped)}m early`;
}

function readOptionalTrimmedString(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

function readOptionalSafeUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return isSafePublicHttpUrl(trimmed) ? trimmed : null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Defensively normalizes an arbitrary Firestore `event_live_agenda/{eventId}` payload. */
export function normalizeEventLiveAgendaConfig(raw: unknown, eventId: string): EventLiveAgendaConfig {
  const data = isPlainRecord(raw) ? raw : {};

  const stageControls: Record<string, LiveAgendaStageControl> = {};
  if (isPlainRecord(data.stage_controls)) {
    let count = 0;
    for (const [key, value] of Object.entries(data.stage_controls)) {
      if (count >= MAX_LIVE_AGENDA_STAGE_KEYS) break;
      if (!key || key.length > 128 || DANGEROUS_OBJECT_KEYS.has(key) || !isPlainRecord(value)) continue;
      if (!isValidLiveAgendaStageMode(value.mode)) continue;
      stageControls[key] = {
        mode: value.mode,
        pinned_item_id: readOptionalTrimmedString(value.pinned_item_id, 160),
        offset_minutes: clampOffsetMinutes(value.offset_minutes),
        pause_message: readOptionalTrimmedString(value.pause_message, 240),
      };
      count += 1;
    }
  }

  const stageOverrides: Record<string, LiveAgendaStageOverride> = {};
  if (isPlainRecord(data.stage_overrides)) {
    let count = 0;
    for (const [key, value] of Object.entries(data.stage_overrides)) {
      if (count >= MAX_LIVE_AGENDA_STAGE_KEYS) break;
      if (!key || key.length > 128 || DANGEROUS_OBJECT_KEYS.has(key) || !isPlainRecord(value)) continue;
      const override: LiveAgendaStageOverride = {};
      if (typeof value.hidden === "boolean") override.hidden = value.hidden;
      const displayName = readOptionalTrimmedString(value.display_name, 120);
      if (displayName !== null) override.display_name = displayName;
      const location = readOptionalTrimmedString(value.location, 160);
      if (location !== null) override.location = location;
      if (typeof value.order === "number" && Number.isFinite(value.order)) {
        override.order = Math.max(-1000, Math.min(1000, Math.trunc(value.order)));
      }
      stageOverrides[key] = override;
      count += 1;
    }
  }

  let announcement: LiveAgendaAnnouncement | null = null;
  if (isPlainRecord(data.announcement)) {
    const tone = isValidLiveAgendaAnnouncementTone(data.announcement.tone) ? data.announcement.tone : "info";
    const enabled = typeof data.announcement.enabled === "boolean" ? data.announcement.enabled : false;
    const message = typeof data.announcement.message === "string" ? data.announcement.message.trim().slice(0, 240) : "";
    announcement = { enabled, message, tone };
  }

  return {
    event_id: eventId,
    theme_preset: isValidLiveAgendaThemePreset(data.theme_preset) ? data.theme_preset : "emerald",
    background_image_url: readOptionalSafeUrl(data.background_image_url),
    logo_url: readOptionalSafeUrl(data.logo_url),
    show_venue_map: typeof data.show_venue_map === "boolean" ? data.show_venue_map : true,
    venue_map_url: readOptionalSafeUrl(data.venue_map_url),
    venue_map_caption: readOptionalTrimmedString(data.venue_map_caption, 240),
    show_feedback: typeof data.show_feedback === "boolean" ? data.show_feedback : true,
    feedback_url: readOptionalSafeUrl(data.feedback_url),
    feedback_title: readOptionalTrimmedString(data.feedback_title, 120),
    feedback_subtitle: readOptionalTrimmedString(data.feedback_subtitle, 240),
    full_agenda_url: readOptionalSafeUrl(data.full_agenda_url),
    show_speakers: typeof data.show_speakers === "boolean" ? data.show_speakers : true,
    show_up_next: typeof data.show_up_next === "boolean" ? data.show_up_next : true,
    show_stage_location: typeof data.show_stage_location === "boolean" ? data.show_stage_location : true,
    stage_overrides: stageOverrides,
    global_offset_minutes: clampOffsetMinutes(data.global_offset_minutes),
    stage_controls: stageControls,
    announcement,
    updated_at: typeof data.updated_at === "string" ? data.updated_at : undefined,
    updated_by_name: readOptionalTrimmedString(data.updated_by_name, 150),
  };
}

/** Filters hidden stages, applies display name/location overrides, and sorts stably by `order`. */
export function applyStageOverrides(
  stages: LiveAgendaStage[],
  overrides?: Record<string, LiveAgendaStageOverride>,
): LiveAgendaStage[] {
  if (!overrides) return [...stages];

  return stages
    .map((stage, originalIndex) => {
      const override = overrides[stage.stageKey];
      return { stage, override, originalIndex };
    })
    .filter(({ override }) => override?.hidden !== true)
    .sort((a, b) => {
      const aHasOrder = typeof a.override?.order === "number" && Number.isFinite(a.override.order);
      const bHasOrder = typeof b.override?.order === "number" && Number.isFinite(b.override.order);
      if (aHasOrder && bHasOrder) {
        const diff = (a.override!.order as number) - (b.override!.order as number);
        return diff !== 0 ? diff : a.originalIndex - b.originalIndex;
      }
      if (aHasOrder) return -1;
      if (bHasOrder) return 1;
      return a.originalIndex - b.originalIndex;
    })
    .map(({ stage, override }) => {
      const displayName = override?.display_name?.trim();
      const location = override?.location?.trim();
      return {
        ...stage,
        name: displayName || stage.name,
        ...(location ? { location } : stage.location ? { location: stage.location } : {}),
      };
    });
}

const TIME_PATTERN = /(\d{1,2})[:.](\d{2})\s*([ap]\.?m\.?)?/gi;
const ZONE_OFFSETS_FROM_WIB: Record<string, number> = { WIB: 0, WITA: 60, WIT: 120 };

function to24Hour(hour: number, minute: number, meridiem?: string): number | null {
  if (minute > 59) return null;
  let h = hour;
  if (meridiem) {
    if (h < 1 || h > 12) return null;
    const isPm = meridiem.toLowerCase().startsWith("p");
    h = (h % 12) + (isPm ? 12 : 0);
  } else if (h > 23) {
    return null;
  }
  return h * 60 + minute;
}

function zoneShiftMinutes(label: string): number {
  const match = label.match(/\b(WIB|WITA|WIT)\b/i);
  return match ? (ZONE_OFFSETS_FROM_WIB[match[1].toUpperCase()] ?? 0) : 0;
}

/**
 * Parses an organizer-typed time label ("09:05 WIB", "08:15 - 12:00", "9:00 AM – 10:30 AM")
 * into minutes since midnight in WIB. `end` is null when the label only has a start time.
 */
export function parseTimeLabel(label: string): { start: number; end: number | null } | null {
  const shift = zoneShiftMinutes(label);
  const matches = [...label.matchAll(TIME_PATTERN)];
  if (matches.length === 0) return null;

  const [first, second] = matches;
  // "9:00 - 10:00 PM": the first time borrows the meridiem of the second one.
  let start = to24Hour(Number(first[1]), Number(first[2]), first[3] ?? second?.[3]);
  if (start === null) return null;

  let end: number | null = null;
  if (second) {
    end = to24Hour(Number(second[1]), Number(second[2]), second[3]);
    // "11:00 - 1:00 PM" would otherwise make the first time land after the second one.
    if (end !== null && first[3] === undefined && second[3] && start > end) {
      start = to24Hour(Number(first[1]), Number(first[2]), "am") ?? start;
    }
  }

  return { start: start - shift, end: end === null ? null : end - shift };
}

/** Current WIB wall-clock time as minutes since midnight (fractional seconds included). */
export function getMinutesInTimeZone(date: Date, timeZone = LIVE_AGENDA_TIME_ZONE): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const read = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return read("hour") * 60 + read("minute") + read("second") / 60;
}

/** `YYYY-MM-DD` of the given instant in the live agenda time zone. */
export function getDateKeyInTimeZone(date: Date | string, timeZone = LIVE_AGENDA_TIME_ZONE): string {
  const value = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    value,
  );
}

function toStageName(title: string): string {
  return title.replace(/\s+track$/i, "").trim() || title;
}

function mapItemSpeakers(item: {
  speakers?: Array<{ name: string; role?: string; avatar?: string }>;
  speakerName?: string;
  speakerRole?: string;
  speakerAvatar?: string;
}): LiveAgendaSpeaker[] {
  if (item.speakers && item.speakers.length > 0) {
    return item.speakers
      .map((sp) => {
        const name = sp.name.trim();
        if (!name) return null;
        const role = sp.role?.trim();
        const avatar = sp.avatar?.trim();
        return {
          name,
          ...(role ? { role } : {}),
          ...(avatar ? { avatar } : {}),
        };
      })
      .filter((sp): sp is LiveAgendaSpeaker => sp !== null);
  }

  const singleName = item.speakerName?.trim();
  if (!singleName) return [];
  const role = item.speakerRole?.trim();
  const avatar = item.speakerAvatar?.trim();
  return [
    {
      name: singleName,
      ...(role ? { role } : {}),
      ...(avatar ? { avatar } : {}),
    },
  ];
}

/** Groups an event's unified agenda into stages (one per Bevy agenda day / breakout session). */
export function buildLiveAgendaStages(params: {
  eventId: string;
  eventTitle: string;
  startDate: string;
  endDate?: string | null;
  agenda?: BevyAgenda | null;
  speakers?: BevySpeaker[] | null;
  sessions?: EventSession[] | null;
  presentationSlides?: EventPresentationSlide[] | null;
  defaultSessionLocation?: string | null;
}): LiveAgendaStage[] {
  const {
    eventId,
    eventTitle,
    startDate,
    endDate,
    agenda,
    speakers,
    sessions,
    presentationSlides,
    defaultSessionLocation,
  } = params;
  const startDay = getDateKeyInTimeZone(startDate);
  const endDay = getDateKeyInTimeZone(endDate || startDate);
  const unified = buildUnifiedAgenda(agenda, speakers, sessions, presentationSlides);

  return unified.sessionGroups
    .filter((group) => group.items.length > 0 || Boolean(group.timeRange && parseTimeLabel(group.timeRange)))
    .map((group) => {
      const isGeneric = GENERIC_STAGE_TITLES.has(group.sessionTitle.trim().toLowerCase());
      const location =
        group.location?.trim() || (!unified.hasMultipleSessions ? defaultSessionLocation?.trim() || undefined : undefined);

      const items: LiveAgendaItem[] =
        group.items.length > 0
          ? group.items.map((item) => {
              const itemSpeakers = mapItemSpeakers(item);
              const description = item.description?.trim();
              return {
                id: item.id,
                activity: item.activity,
                time: item.time,
                ...(itemSpeakers.length > 0 ? { speakers: itemSpeakers } : {}),
                ...(description ? { description } : {}),
              };
            })
          : [
              {
                id: `session-item-${group.id}`,
                activity: group.sessionTitle,
                time: group.timeRange as string,
                ...(group.description?.trim() ? { description: group.description.trim() } : {}),
              },
            ];

      return {
        id: `${eventId}:${group.id}`,
        stageKey: group.id,
        eventId,
        name: toStageName(isGeneric && !unified.hasMultipleSessions ? eventTitle : group.sessionTitle),
        ...(location ? { location } : {}),
        startDay,
        endDay,
        items,
      };
    });
}

export function getEventPhase(
  stage: Pick<LiveAgendaStage, "startDay" | "endDay">,
  todayKey: string,
): LiveAgendaEventPhase {
  if (todayKey < stage.startDay) return "before";
  if (todayKey > stage.endDay) return "after";
  return "during";
}

/**
 * Picks the agenda the audience should look at for a stage: the one running right now,
 * otherwise the next one to start, otherwise the last one (everything is finished).
 */
export function getStageHighlight(
  items: LiveAgendaItem[],
  nowMinutes: number,
  phase: LiveAgendaEventPhase = "during",
): LiveAgendaHighlight | null {
  const timed = items
    .flatMap((item) => {
      const parsed = parseTimeLabel(item.time);
      return parsed ? [{ item, start: parsed.start, end: parsed.end }] : [];
    })
    .sort((a, b) => a.start - b.start);

  if (timed.length === 0) return null;

  const resolved = timed.map((entry, index) => ({
    item: entry.item,
    startMinutes: entry.start,
    // A missing end time runs until the next agenda starts.
    endMinutes: entry.end ?? timed[index + 1]?.start ?? entry.start + DEFAULT_LAST_ITEM_MINUTES,
  }));

  // Agenda times are only compared with the clock on event days: before the event nothing has
  // started yet, after it everything is over.
  if (phase === "before") return { ...resolved[0], status: "upcoming" };
  if (phase === "after") return { ...resolved[resolved.length - 1], status: "finished" };

  const live = resolved.find((r) => nowMinutes >= r.startMinutes && nowMinutes < r.endMinutes);
  if (live) return { ...live, status: "live" };

  const upcoming = resolved.find((r) => r.startMinutes > nowMinutes);
  if (upcoming) return { ...upcoming, status: "upcoming" };

  return { ...resolved[resolved.length - 1], status: "finished" };
}

/**
 * Resolves live display state for a stage applying global + per-stage minute offsets
 * and runtime overrides (`auto`, `pinned`, `paused`).
 */
export function resolveStageLiveState(params: {
  stage: LiveAgendaStage;
  nowMinutes: number;
  todayKey: string;
  globalOffsetMinutes?: number;
  control?: LiveAgendaStageControl | null;
}): ResolvedStageLiveState {
  const { stage, nowMinutes, todayKey, globalOffsetMinutes, control } = params;
  const effectiveOffsetMinutes = clampOffsetMinutes((globalOffsetMinutes ?? 0) + (control?.offset_minutes ?? 0));

  const timed = stage.items
    .flatMap((item, idx) => {
      const parsed = parseTimeLabel(item.time);
      return parsed ? [{ item, idx, start: parsed.start, end: parsed.end }] : [];
    })
    .sort((a, b) => a.start - b.start || a.idx - b.idx);

  const resolved = timed.map((entry, index) => {
    const baseEnd = entry.end ?? timed[index + 1]?.start ?? entry.start + DEFAULT_LAST_ITEM_MINUTES;
    return {
      item: entry.item,
      baseStart: entry.start,
      baseEnd,
      startMinutes: entry.start + effectiveOffsetMinutes,
      endMinutes: baseEnd + effectiveOffsetMinutes,
    };
  });

  const toHighlight = (
    entry: (typeof resolved)[number],
    status: LiveAgendaStatus,
    isPinned?: boolean,
  ): ResolvedLiveAgendaHighlight => ({
    item: entry.item,
    status,
    startMinutes: entry.startMinutes,
    endMinutes: entry.endMinutes,
    shiftedTimeLabel:
      effectiveOffsetMinutes !== 0
        ? formatShiftedTimeRange(entry.baseStart, entry.baseEnd, effectiveOffsetMinutes)
        : entry.item.time,
    ...(isPinned ? { isPinned: true } : {}),
  });

  const phase = getEventPhase(stage, todayKey);

  if (control?.mode === "paused") {
    const pauseMessage = control.pause_message?.trim() || "Session temporarily paused";
    let upNext: ResolvedLiveAgendaHighlight | null = null;
    if (resolved.length > 0) {
      if (phase === "before") {
        upNext = toHighlight(resolved[0], "upcoming");
      } else if (phase === "during") {
        const nextUpcoming = resolved.find((entry) => entry.startMinutes > nowMinutes);
        upNext = nextUpcoming ? toHighlight(nextUpcoming, "upcoming") : null;
      }
    }
    return {
      mode: "paused",
      effectiveOffsetMinutes,
      current: null,
      upNext,
      pauseMessage,
    };
  }

  if (control?.mode === "pinned" && control.pinned_item_id) {
    const pinnedItem = stage.items.find((item) => item.id === control.pinned_item_id);
    if (pinnedItem) {
      const resolvedIdx = resolved.findIndex((entry) => entry.item.id === pinnedItem.id);
      if (resolvedIdx !== -1) {
        const nextResolved = resolved[resolvedIdx + 1];
        return {
          mode: "pinned",
          effectiveOffsetMinutes,
          current: toHighlight(resolved[resolvedIdx], "live", true),
          upNext: nextResolved ? toHighlight(nextResolved, "upcoming") : null,
          pauseMessage: null,
        };
      }

      const rawIdx = stage.items.findIndex((item) => item.id === pinnedItem.id);
      const nextRawItem = stage.items[rawIdx + 1];
      let upNext: ResolvedLiveAgendaHighlight | null = null;
      if (nextRawItem) {
        const nextTimed = resolved.find((entry) => entry.item.id === nextRawItem.id);
        upNext = nextTimed
          ? toHighlight(nextTimed, "upcoming")
          : {
              item: nextRawItem,
              status: "upcoming",
              startMinutes: null,
              endMinutes: null,
              shiftedTimeLabel: nextRawItem.time,
            };
      }

      return {
        mode: "pinned",
        effectiveOffsetMinutes,
        current: {
          item: pinnedItem,
          status: "live",
          startMinutes: null,
          endMinutes: null,
          shiftedTimeLabel: pinnedItem.time,
          isPinned: true,
        },
        upNext,
        pauseMessage: null,
      };
    }
  }

  if (resolved.length === 0) {
    return {
      mode: "auto",
      effectiveOffsetMinutes,
      current: null,
      upNext: null,
      pauseMessage: null,
    };
  }

  if (phase === "before") {
    return {
      mode: "auto",
      effectiveOffsetMinutes,
      current: toHighlight(resolved[0], "upcoming"),
      upNext: null,
      pauseMessage: null,
    };
  }

  if (phase === "after") {
    return {
      mode: "auto",
      effectiveOffsetMinutes,
      current: toHighlight(resolved[resolved.length - 1], "finished"),
      upNext: null,
      pauseMessage: null,
    };
  }

  const liveIdx = resolved.findIndex((entry) => nowMinutes >= entry.startMinutes && nowMinutes < entry.endMinutes);
  if (liveIdx !== -1) {
    const nextResolved = resolved[liveIdx + 1];
    return {
      mode: "auto",
      effectiveOffsetMinutes,
      current: toHighlight(resolved[liveIdx], "live"),
      upNext: nextResolved ? toHighlight(nextResolved, "upcoming") : null,
      pauseMessage: null,
    };
  }

  const upcoming = resolved.find((entry) => entry.startMinutes > nowMinutes);
  if (upcoming) {
    return {
      mode: "auto",
      effectiveOffsetMinutes,
      current: toHighlight(upcoming, "upcoming"),
      upNext: null,
      pauseMessage: null,
    };
  }

  return {
    mode: "auto",
    effectiveOffsetMinutes,
    current: toHighlight(resolved[resolved.length - 1], "finished"),
    upNext: null,
    pauseMessage: null,
  };
}
