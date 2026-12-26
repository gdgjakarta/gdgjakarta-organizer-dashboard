/**
 * Shared types for the per-event dynamic live agenda feature.
 * Kept free of runtime imports so server modules, client components, and normalizers can share them cleanly.
 */

export type LiveAgendaThemePreset = "emerald" | "google-blue" | "slate" | "amber" | "devfest";

export type LiveAgendaStageMode = "auto" | "pinned" | "paused";

export type LiveAgendaAnnouncementTone = "info" | "warning" | "urgent";

export interface LiveAgendaAnnouncement {
  enabled: boolean;
  message: string;
  tone: LiveAgendaAnnouncementTone;
}

export interface LiveAgendaStageControl {
  mode: LiveAgendaStageMode;
  pinned_item_id?: string | null;
  offset_minutes?: number;
  pause_message?: string | null;
}

export interface LiveAgendaStageOverride {
  hidden?: boolean;
  display_name?: string | null;
  location?: string | null;
  order?: number;
}

export interface LiveAgendaSpeaker {
  name: string;
  role?: string;
  avatar?: string;
}

/** Serializable agenda item handed from the server page to the client view. */
export interface LiveAgendaItem {
  id: string;
  activity: string;
  /** Raw time label as organizers typed it, e.g. "09:05 WIB - 09:45 WIB". */
  time: string;
  speakers?: LiveAgendaSpeaker[];
  description?: string;
}

export interface LiveAgendaStage {
  id: string;
  /** Raw group identifier (matches `UnifiedAgendaSessionGroup.id`), used as key for controls and overrides. */
  stageKey: string;
  eventId: string;
  /** Display name without the "Track" suffix, e.g. "Conference". */
  name: string;
  location?: string;
  /** First and last event day (`YYYY-MM-DD`, WIB); agenda times only mean something on these days. */
  startDay: string;
  endDay: string;
  items: LiveAgendaItem[];
}

export type LiveAgendaEventPhase = "before" | "during" | "after";

export type LiveAgendaStatus = "live" | "upcoming" | "finished";

export interface LiveAgendaHighlight {
  item: LiveAgendaItem;
  status: LiveAgendaStatus;
  startMinutes: number;
  endMinutes: number;
}

export interface ResolvedLiveAgendaHighlight {
  item: LiveAgendaItem;
  status: LiveAgendaStatus;
  startMinutes: number | null;
  endMinutes: number | null;
  shiftedTimeLabel: string;
  isPinned?: boolean;
}

export interface ResolvedStageLiveState {
  mode: LiveAgendaStageMode;
  effectiveOffsetMinutes: number;
  current: ResolvedLiveAgendaHighlight | null;
  upNext: ResolvedLiveAgendaHighlight | null;
  pauseMessage: string | null;
}

/** Firestore document shape for `event_live_agenda/{eventId}`. */
export interface EventLiveAgendaConfig {
  // Config keys (executive organizer only)
  event_id: string;
  theme_preset?: LiveAgendaThemePreset;
  background_image_url?: string | null;
  logo_url?: string | null;
  show_venue_map?: boolean;
  venue_map_url?: string | null;
  venue_map_caption?: string | null;
  show_feedback?: boolean;
  feedback_url?: string | null;
  feedback_title?: string | null;
  feedback_subtitle?: string | null;
  full_agenda_url?: string | null;
  show_speakers?: boolean;
  show_up_next?: boolean;
  show_stage_location?: boolean;
  stage_overrides?: Record<string, LiveAgendaStageOverride>;

  // Runtime keys (team-editable)
  global_offset_minutes?: number;
  stage_controls?: Record<string, LiveAgendaStageControl>;
  announcement?: LiveAgendaAnnouncement | null;
  updated_at?: string;
  updated_by_name?: string | null;
}

export interface LiveAgendaBoardDefaults {
  eventName: string;
  venueMapUrl: string | null;
  venueMapCaption: string | null;
  feedbackUrl: string;
  fullAgendaUrl: string;
}

export interface ResolvedLiveAgendaEventContext {
  eventId: string;
  eventName: string;
  startDate: string;
  endDate?: string | null;
  stages: LiveAgendaStage[];
  config: EventLiveAgendaConfig;
  defaults: LiveAgendaBoardDefaults;
  initialFirestoreUpdatedAt?: string | null;
}

export interface LiveAgendaRuntimePatch {
  global_offset_minutes?: number;
  stage_controls?: Record<string, LiveAgendaStageControl>;
  announcement?: LiveAgendaAnnouncement | null;
}

export type LiveAgendaConfigPatch = Partial<
  Omit<
    EventLiveAgendaConfig,
    "event_id" | "global_offset_minutes" | "stage_controls" | "announcement" | "updated_at" | "updated_by_name"
  >
>;

export interface LiveAgendaThemePresetDefinition {
  id: LiveAgendaThemePreset;
  label: string;
  description: string;
  containerClass: string;
  scrimClass: string;
  liveBadgeClass: string;
  qrTextClass: string;
  accentDotClass: string;
  defaultBackgroundUrl?: string;
  defaultLogoUrl?: string;
}
