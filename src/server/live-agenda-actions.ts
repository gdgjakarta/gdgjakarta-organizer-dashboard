"use server";

import { revalidatePath } from "next/cache";

import {
  clampOffsetMinutes,
  isSafePublicHttpUrl,
  isValidLiveAgendaAnnouncementTone,
  isValidLiveAgendaStageMode,
  isValidLiveAgendaThemePreset,
  MAX_LIVE_AGENDA_STAGE_KEYS,
} from "@/lib/events/live-agenda";
import { loadEventLiveAgendaContext } from "@/lib/events/live-agenda-server";
import type {
  EventLiveAgendaConfig,
  LiveAgendaAnnouncement,
  LiveAgendaBoardDefaults,
  LiveAgendaConfigPatch,
  LiveAgendaRuntimePatch,
  LiveAgendaStage,
  LiveAgendaStageControl,
  LiveAgendaStageOverride,
} from "@/lib/events/live-agenda-types";

import {
  getAuthenticatedSessionUser,
  isAuthorizedExecutiveOrganizerSession,
  isAuthorizedOrganizerSession,
} from "./auth-guard";
import { patchFirestoreDocDetailed } from "./firestore-admin";

const DANGEROUS_OBJECT_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function sanitizeEventId(eventId: string): string | null {
  if (typeof eventId !== "string") return null;
  const trimmed = eventId.trim();
  // biome-ignore lint/suspicious/noControlCharactersInRegex: block control characters in Firestore document IDs
  if (!trimmed || trimmed.length > 128 || /[/\\]|\.\.|[\s\u0000-\u001f\u007f]/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function sanitizeOptionalText(value: unknown, maxLength: number): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

function revalidateLiveAgendaPaths(eventId: string): void {
  revalidatePath(`/events/${eventId}/live-agenda`);
  revalidatePath("/events/live-agenda");
}

async function getActorDisplayName(): Promise<string | null> {
  const user = await getAuthenticatedSessionUser();
  return user?.name?.trim().slice(0, 150) || null;
}

function validateStageControls(
  raw: unknown,
): { ok: true; value: Record<string, LiveAgendaStageControl> } | { ok: false; error: string } {
  if (!isPlainRecord(raw)) {
    return { ok: false, error: "Invalid stage_controls payload" };
  }
  const entries = Object.entries(raw);
  if (entries.length > MAX_LIVE_AGENDA_STAGE_KEYS) {
    return { ok: false, error: `stage_controls supports at most ${MAX_LIVE_AGENDA_STAGE_KEYS} stages` };
  }

  const sanitized: Record<string, LiveAgendaStageControl> = {};
  for (const [key, value] of entries) {
    if (!key || key.length > 128 || DANGEROUS_OBJECT_KEYS.has(key)) {
      return { ok: false, error: `Invalid stage key "${key.slice(0, 40)}"` };
    }
    if (!isPlainRecord(value) || !isValidLiveAgendaStageMode(value.mode)) {
      return { ok: false, error: `Invalid stage control mode for "${key}"` };
    }
    sanitized[key] = {
      mode: value.mode,
      pinned_item_id: sanitizeOptionalText(value.pinned_item_id, 160),
      offset_minutes: clampOffsetMinutes(value.offset_minutes),
      pause_message: sanitizeOptionalText(value.pause_message, 240),
    };
  }
  return { ok: true, value: sanitized };
}

function validateAnnouncement(
  raw: unknown,
): { ok: true; value: LiveAgendaAnnouncement | null } | { ok: false; error: string } {
  if (raw === null) return { ok: true, value: null };
  if (!isPlainRecord(raw)) {
    return { ok: false, error: "Invalid announcement payload" };
  }
  if (typeof raw.enabled !== "boolean") {
    return { ok: false, error: "Announcement enabled flag must be a boolean" };
  }
  if (!isValidLiveAgendaAnnouncementTone(raw.tone)) {
    return { ok: false, error: "Announcement tone must be info, warning, or urgent" };
  }
  const message = typeof raw.message === "string" ? raw.message.trim().slice(0, 240) : "";
  if (raw.enabled && message.length === 0) {
    return { ok: false, error: "Announcement message is required when enabled." };
  }
  return {
    ok: true,
    value: {
      enabled: raw.enabled,
      message,
      tone: raw.tone,
    },
  };
}

function validateStageOverrides(
  raw: unknown,
): { ok: true; value: Record<string, LiveAgendaStageOverride> } | { ok: false; error: string } {
  if (!isPlainRecord(raw)) {
    return { ok: false, error: "Invalid stage_overrides payload" };
  }
  const entries = Object.entries(raw);
  if (entries.length > MAX_LIVE_AGENDA_STAGE_KEYS) {
    return { ok: false, error: `stage_overrides supports at most ${MAX_LIVE_AGENDA_STAGE_KEYS} stages` };
  }

  const sanitized: Record<string, LiveAgendaStageOverride> = {};
  for (const [key, value] of entries) {
    if (!key || key.length > 128 || DANGEROUS_OBJECT_KEYS.has(key)) {
      return { ok: false, error: `Invalid stage key "${key.slice(0, 40)}"` };
    }
    if (!isPlainRecord(value)) {
      return { ok: false, error: `Invalid stage override for "${key}"` };
    }
    const override: LiveAgendaStageOverride = {};
    if (value.hidden !== undefined) {
      if (typeof value.hidden !== "boolean") {
        return { ok: false, error: `Stage hidden flag for "${key}" must be a boolean` };
      }
      override.hidden = value.hidden;
    }
    if (value.display_name !== undefined) {
      override.display_name = sanitizeOptionalText(value.display_name, 120);
    }
    if (value.location !== undefined) {
      override.location = sanitizeOptionalText(value.location, 160);
    }
    if (value.order !== undefined) {
      if (typeof value.order !== "number" || !Number.isFinite(value.order)) {
        return { ok: false, error: `Stage order for "${key}" must be a finite number` };
      }
      override.order = Math.max(-1000, Math.min(1000, Math.trunc(value.order)));
    }
    sanitized[key] = override;
  }
  return { ok: true, value: sanitized };
}

/** Fetches the event's normalized live agenda configuration, defaults, and resolved stages. */
export async function getEventLiveAgendaConfigAction(eventId: string): Promise<{
  success: boolean;
  config?: EventLiveAgendaConfig;
  defaults?: LiveAgendaBoardDefaults;
  stages?: LiveAgendaStage[];
  error?: string;
}> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer or team access required" };
  }
  const cleanEventId = sanitizeEventId(eventId);
  if (!cleanEventId) {
    return { success: false, error: "Invalid event ID" };
  }

  const context = await loadEventLiveAgendaContext(cleanEventId, { allowUnpublished: true });
  if (!context) {
    return { success: false, error: "Event not found" };
  }

  return {
    success: true,
    config: context.config,
    defaults: context.defaults,
    stages: context.stages,
  };
}

/**
 * Updates team-editable runtime controls (`global_offset_minutes`, `stage_controls`, `announcement`).
 * Strictly allowlists runtime keys so callers cannot overwrite organizer-only config fields.
 */
export async function updateLiveAgendaRuntimeAction(
  eventId: string,
  patch: LiveAgendaRuntimePatch,
): Promise<{ success: boolean; updated_at?: string; updated_by_name?: string | null; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer or team access required" };
  }
  const cleanEventId = sanitizeEventId(eventId);
  if (!cleanEventId) {
    return { success: false, error: "Invalid event ID" };
  }
  if (!isPlainRecord(patch)) {
    return { success: false, error: "Invalid runtime patch payload" };
  }

  const updatedAt = new Date().toISOString();
  const updatedByName = await getActorDisplayName();
  const sanitizedPatch: Record<string, unknown> = {
    event_id: cleanEventId,
    updated_at: updatedAt,
    updated_by_name: updatedByName,
  };

  if (patch.global_offset_minutes !== undefined) {
    sanitizedPatch.global_offset_minutes = clampOffsetMinutes(patch.global_offset_minutes);
  }

  if (patch.stage_controls !== undefined) {
    const validatedControls = validateStageControls(patch.stage_controls);
    if (!validatedControls.ok) {
      return { success: false, error: validatedControls.error };
    }
    sanitizedPatch.stage_controls = validatedControls.value;
  }

  if (patch.announcement !== undefined) {
    const validatedAnnouncement = validateAnnouncement(patch.announcement);
    if (!validatedAnnouncement.ok) {
      return { success: false, error: validatedAnnouncement.error };
    }
    sanitizedPatch.announcement = validatedAnnouncement.value;
  }

  // Top-level field names in updateMask replace nested maps (e.g. stage_controls) cleanly without leaving stale keys.
  const writeResult = await patchFirestoreDocDetailed("event_live_agenda", cleanEventId, sanitizedPatch, true);
  if (!writeResult.ok) {
    return { success: false, error: writeResult.error || "Failed to update live agenda runtime controls" };
  }

  revalidateLiveAgendaPaths(cleanEventId);
  return { success: true, updated_at: updatedAt, updated_by_name: updatedByName };
}

/** Resets all team-editable runtime overrides back to automatic live schedule mode. */
export async function resetLiveAgendaRuntimeAction(
  eventId: string,
): Promise<{ success: boolean; updated_at?: string; updated_by_name?: string | null; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer or team access required" };
  }
  const cleanEventId = sanitizeEventId(eventId);
  if (!cleanEventId) {
    return { success: false, error: "Invalid event ID" };
  }

  const updatedAt = new Date().toISOString();
  const updatedByName = await getActorDisplayName();
  const resetPayload: Record<string, unknown> = {
    event_id: cleanEventId,
    global_offset_minutes: 0,
    stage_controls: {},
    announcement: null,
    updated_at: updatedAt,
    updated_by_name: updatedByName,
  };

  const writeResult = await patchFirestoreDocDetailed("event_live_agenda", cleanEventId, resetPayload, true);
  if (!writeResult.ok) {
    return { success: false, error: writeResult.error || "Failed to reset live agenda controls" };
  }

  revalidateLiveAgendaPaths(cleanEventId);
  return { success: true, updated_at: updatedAt, updated_by_name: updatedByName };
}

const CONFIG_URL_FIELDS = [
  "background_image_url",
  "logo_url",
  "venue_map_url",
  "feedback_url",
  "full_agenda_url",
] as const;

const CONFIG_BOOLEAN_FIELDS = [
  "show_venue_map",
  "show_feedback",
  "show_speakers",
  "show_up_next",
  "show_stage_location",
] as const;

const CONFIG_TEXT_LIMITS = {
  venue_map_caption: 240,
  feedback_title: 120,
  feedback_subtitle: 240,
} as const;

/**
 * Saves executive-organizer-only appearance, visibility, URL, and stage override settings.
 */
export async function saveLiveAgendaConfigAction(
  eventId: string,
  configPatch: LiveAgendaConfigPatch,
): Promise<{ success: boolean; updated_at?: string; updated_by_name?: string | null; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer privileges required" };
  }
  const cleanEventId = sanitizeEventId(eventId);
  if (!cleanEventId) {
    return { success: false, error: "Invalid event ID" };
  }
  if (!isPlainRecord(configPatch)) {
    return { success: false, error: "Invalid configuration payload" };
  }

  const updatedAt = new Date().toISOString();
  const updatedByName = await getActorDisplayName();
  const sanitizedPatch: Record<string, unknown> = {
    event_id: cleanEventId,
    updated_at: updatedAt,
    updated_by_name: updatedByName,
  };

  if (configPatch.theme_preset !== undefined) {
    if (!isValidLiveAgendaThemePreset(configPatch.theme_preset)) {
      return { success: false, error: "Invalid theme preset" };
    }
    sanitizedPatch.theme_preset = configPatch.theme_preset;
  }

  for (const field of CONFIG_URL_FIELDS) {
    if (configPatch[field] === undefined) continue;
    const rawValue = configPatch[field];
    if (rawValue === null || (typeof rawValue === "string" && rawValue.trim() === "")) {
      sanitizedPatch[field] = null;
      continue;
    }
    if (typeof rawValue !== "string" || !isSafePublicHttpUrl(rawValue)) {
      return { success: false, error: `Invalid URL for ${field}: must be a valid http:// or https:// URL` };
    }
    sanitizedPatch[field] = rawValue.trim();
  }

  for (const field of CONFIG_BOOLEAN_FIELDS) {
    if (configPatch[field] === undefined) continue;
    if (typeof configPatch[field] !== "boolean") {
      return { success: false, error: `${field} must be a boolean` };
    }
    sanitizedPatch[field] = configPatch[field];
  }

  for (const [field, maxLen] of Object.entries(CONFIG_TEXT_LIMITS) as Array<
    [keyof typeof CONFIG_TEXT_LIMITS, number]
  >) {
    if (configPatch[field] === undefined) continue;
    sanitizedPatch[field] = sanitizeOptionalText(configPatch[field], maxLen);
  }

  if (configPatch.stage_overrides !== undefined) {
    const validatedOverrides = validateStageOverrides(configPatch.stage_overrides);
    if (!validatedOverrides.ok) {
      return { success: false, error: validatedOverrides.error };
    }
    sanitizedPatch.stage_overrides = validatedOverrides.value;
  }

  const writeResult = await patchFirestoreDocDetailed("event_live_agenda", cleanEventId, sanitizedPatch, true);
  if (!writeResult.ok) {
    return { success: false, error: writeResult.error || "Failed to save live agenda configuration" };
  }

  revalidateLiveAgendaPaths(cleanEventId);
  return { success: true, updated_at: updatedAt, updated_by_name: updatedByName };
}
