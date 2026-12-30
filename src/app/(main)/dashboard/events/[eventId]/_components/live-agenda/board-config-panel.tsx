"use client";

import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Palette,
  QrCode,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";

import { FloatingSaveBar } from "@/app/(main)/dashboard/_components/floating-save-bar";
import { UnsavedChangesDialog } from "@/components/unsaved-changes-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { isSafePublicHttpUrl, LIVE_AGENDA_THEME_PRESETS } from "@/lib/events/live-agenda";
import type {
  EventLiveAgendaConfig,
  LiveAgendaBoardDefaults,
  LiveAgendaConfigPatch,
  LiveAgendaStage,
  LiveAgendaStageOverride,
  LiveAgendaThemePreset,
} from "@/lib/events/live-agenda-types";
import { sanitizeStorageName } from "@/lib/r2/utils";
import { cn } from "@/lib/utils";
import { saveLiveAgendaConfigAction } from "@/server/live-agenda-actions";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const VALID_IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "svg"]);

type UploadField = "background_image_url" | "logo_url" | "venue_map_url";

interface ConfigDraft {
  theme_preset: LiveAgendaThemePreset;
  background_image_url: string;
  logo_url: string;
  show_venue_map: boolean;
  venue_map_url: string;
  venue_map_caption: string;
  show_feedback: boolean;
  feedback_url: string;
  feedback_title: string;
  feedback_subtitle: string;
  full_agenda_url: string;
  show_speakers: boolean;
  show_up_next: boolean;
  show_stage_location: boolean;
  stage_overrides: Record<string, LiveAgendaStageOverride>;
}

function extractConfigDraft(config: EventLiveAgendaConfig): ConfigDraft {
  const clonedOverrides: Record<string, LiveAgendaStageOverride> = {};
  if (config.stage_overrides) {
    for (const [key, value] of Object.entries(config.stage_overrides)) {
      clonedOverrides[key] = { ...value };
    }
  }
  return {
    theme_preset: config.theme_preset ?? "emerald",
    background_image_url: config.background_image_url ?? "",
    logo_url: config.logo_url ?? "",
    show_venue_map: config.show_venue_map ?? true,
    venue_map_url: config.venue_map_url ?? "",
    venue_map_caption: config.venue_map_caption ?? "",
    show_feedback: config.show_feedback ?? true,
    feedback_url: config.feedback_url ?? "",
    feedback_title: config.feedback_title ?? "",
    feedback_subtitle: config.feedback_subtitle ?? "",
    full_agenda_url: config.full_agenda_url ?? "",
    show_speakers: config.show_speakers ?? true,
    show_up_next: config.show_up_next ?? true,
    show_stage_location: config.show_stage_location ?? true,
    stage_overrides: clonedOverrides,
  };
}

function normalizeOverrideMapForComparison(
  overrides: Record<string, LiveAgendaStageOverride>,
): Record<string, LiveAgendaStageOverride> {
  const result: Record<string, LiveAgendaStageOverride> = {};
  for (const key of Object.keys(overrides).sort()) {
    const entry = overrides[key];
    if (!entry) continue;
    const normalized: LiveAgendaStageOverride = {};
    if (entry.hidden === true) normalized.hidden = true;
    const displayName = entry.display_name?.trim();
    if (displayName) normalized.display_name = displayName;
    const location = entry.location?.trim();
    if (location) normalized.location = location;
    if (typeof entry.order === "number" && Number.isFinite(entry.order)) {
      normalized.order = Math.trunc(entry.order);
    }
    if (Object.keys(normalized).length > 0) {
      result[key] = normalized;
    }
  }
  return result;
}

function serializeConfigDraft(draft: ConfigDraft): string {
  return JSON.stringify({
    theme_preset: draft.theme_preset,
    background_image_url: draft.background_image_url.trim(),
    logo_url: draft.logo_url.trim(),
    show_venue_map: draft.show_venue_map,
    venue_map_url: draft.venue_map_url.trim(),
    venue_map_caption: draft.venue_map_caption.trim(),
    show_feedback: draft.show_feedback,
    feedback_url: draft.feedback_url.trim(),
    feedback_title: draft.feedback_title.trim(),
    feedback_subtitle: draft.feedback_subtitle.trim(),
    full_agenda_url: draft.full_agenda_url.trim(),
    show_speakers: draft.show_speakers,
    show_up_next: draft.show_up_next,
    show_stage_location: draft.show_stage_location,
    stage_overrides: normalizeOverrideMapForComparison(draft.stage_overrides),
  });
}

function sortStagesWithOverrides(
  stages: LiveAgendaStage[],
  overrides: Record<string, LiveAgendaStageOverride>,
): LiveAgendaStage[] {
  return stages
    .map((stage, index) => ({ stage, index, order: overrides[stage.stageKey]?.order }))
    .sort((a, b) => {
      const aHas = typeof a.order === "number" && Number.isFinite(a.order);
      const bHas = typeof b.order === "number" && Number.isFinite(b.order);
      if (aHas && bHas) {
        const diff = (a.order as number) - (b.order as number);
        return diff !== 0 ? diff : a.index - b.index;
      }
      if (aHas) return -1;
      if (bHas) return 1;
      return a.index - b.index;
    })
    .map(({ stage }) => stage);
}

interface BoardConfigPanelProps {
  eventId: string;
  stages: LiveAgendaStage[];
  savedConfig: EventLiveAgendaConfig;
  defaults: LiveAgendaBoardDefaults;
  isExecutiveOrganizer: boolean;
  onConfigSaved: (patch: LiveAgendaConfigPatch & { updated_at?: string; updated_by_name?: string | null }) => void;
  onDirtyChange?: (isDirty: boolean) => void;
}

export function BoardConfigPanel({
  eventId,
  stages,
  savedConfig,
  defaults,
  isExecutiveOrganizer,
  onConfigSaved,
  onDirtyChange,
}: BoardConfigPanelProps) {
  const baselineDraft = useMemo(() => extractConfigDraft(savedConfig), [savedConfig]);
  const baselineJson = useMemo(() => serializeConfigDraft(baselineDraft), [baselineDraft]);

  const [draft, setDraft] = useState<ConfigDraft>(baselineDraft);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<UploadField | null>(null);
  const [hasExternalUpdate, setHasExternalUpdate] = useState(false);

  const lastBaselineJsonRef = useRef<string>(baselineJson);
  const bgInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const mapInputRef = useRef<HTMLInputElement>(null);

  const draftJson = useMemo(() => serializeConfigDraft(draft), [draft]);
  const isDirty = isExecutiveOrganizer && draftJson !== baselineJson;

  // Sync draft when Firestore config changes externally, unless the organizer has unsaved edits.
  useEffect(() => {
    if (baselineJson === lastBaselineJsonRef.current) return;
    const prevBaselineJson = lastBaselineJsonRef.current;
    lastBaselineJsonRef.current = baselineJson;
    if (draftJson === prevBaselineJson) {
      setDraft(baselineDraft);
      setHasExternalUpdate(false);
    } else if (draftJson !== baselineJson) {
      setHasExternalUpdate(true);
    } else {
      setHasExternalUpdate(false);
    }
  }, [baselineDraft, baselineJson, draftJson]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const handleDiscard = useCallback(() => {
    setDraft(baselineDraft);
    setHasExternalUpdate(false);
  }, [baselineDraft]);

  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!isExecutiveOrganizer) return false;

    const urlFields: Array<{ key: keyof ConfigDraft; label: string }> = [
      { key: "background_image_url", label: "Background image URL" },
      { key: "logo_url", label: "Logo URL" },
      { key: "venue_map_url", label: "Venue map URL" },
      { key: "feedback_url", label: "Feedback URL" },
      { key: "full_agenda_url", label: "Full agenda URL" },
    ];
    for (const { key, label } of urlFields) {
      const value = String(draft[key] ?? "").trim();
      if (value && !isSafePublicHttpUrl(value)) {
        toast.error(`${label} must start with http:// or https://`);
        return false;
      }
    }

    const sanitizedOverrides = normalizeOverrideMapForComparison(draft.stage_overrides);
    const patch: LiveAgendaConfigPatch = {
      theme_preset: draft.theme_preset,
      background_image_url: draft.background_image_url.trim() || null,
      logo_url: draft.logo_url.trim() || null,
      show_venue_map: draft.show_venue_map,
      venue_map_url: draft.venue_map_url.trim() || null,
      venue_map_caption: draft.venue_map_caption.trim() || null,
      show_feedback: draft.show_feedback,
      feedback_url: draft.feedback_url.trim() || null,
      feedback_title: draft.feedback_title.trim().slice(0, 120) || null,
      feedback_subtitle: draft.feedback_subtitle.trim().slice(0, 240) || null,
      full_agenda_url: draft.full_agenda_url.trim() || null,
      show_speakers: draft.show_speakers,
      show_up_next: draft.show_up_next,
      show_stage_location: draft.show_stage_location,
      stage_overrides: sanitizedOverrides,
    };

    setIsSaving(true);
    try {
      const result = await saveLiveAgendaConfigAction(eventId, patch);
      if (!result.success) {
        toast.error(result.error || "Failed to save board settings");
        return false;
      }
      const nextDraft = extractConfigDraft({
        ...savedConfig,
        ...patch,
      });
      lastBaselineJsonRef.current = serializeConfigDraft(nextDraft);
      setDraft(nextDraft);
      setHasExternalUpdate(false);
      onConfigSaved({
        ...patch,
        updated_at: result.updated_at,
        updated_by_name: result.updated_by_name,
      });
      toast.success("Live agenda board settings saved");
      return true;
    } catch {
      toast.error("Network error while saving board settings");
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [draft, eventId, isExecutiveOrganizer, onConfigSaved, savedConfig]);

  const {
    showPrompt: showUnsavedPrompt,
    setShowPrompt: setShowUnsavedPrompt,
    isSaving: isSavingAndLeaving,
    cancelNavigation,
    confirmDiscardAndLeave,
    confirmSaveAndLeave,
  } = useUnsavedChanges({
    hasChanges: isDirty,
    onSave: handleSave,
    onDiscard: handleDiscard,
  });

  const handleUploadImage = async (field: UploadField, event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file || !isExecutiveOrganizer) return;

    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!file.type.startsWith("image/") && !VALID_IMAGE_EXTS.has(ext)) {
      toast.error("Please select a valid image file (PNG, JPG, WebP, GIF, or SVG)");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error("Image must be 10 MB or smaller");
      return;
    }

    setUploadingField(field);
    try {
      const sanitizedName = sanitizeStorageName(`${Date.now()}-${file.name}`, false);
      const formData = new FormData();
      formData.append("prefix", `community-dashboard/live-agenda/${eventId}`);
      formData.append("file", file, sanitizedName);

      const response = await fetch("/api/media/upload", {
        method: "POST",
        body: formData,
      });
      const data = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        items?: Array<{ url?: string }>;
        error?: string;
      };
      const uploadedUrl = data.items?.[0]?.url;
      if (!response.ok || !uploadedUrl) {
        throw new Error(data.error || `Upload failed (HTTP ${response.status})`);
      }

      setDraft((prev) => ({ ...prev, [field]: uploadedUrl }));
      toast.success("Image uploaded — click Save Board Settings to publish");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload image");
    } finally {
      setUploadingField(null);
    }
  };

  const sortedStages = useMemo(
    () => sortStagesWithOverrides(stages, draft.stage_overrides),
    [stages, draft.stage_overrides],
  );

  const updateStageOverride = (stageKey: string, patch: Partial<LiveAgendaStageOverride>) => {
    setDraft((prev) => ({
      ...prev,
      stage_overrides: {
        ...prev.stage_overrides,
        [stageKey]: {
          ...prev.stage_overrides[stageKey],
          ...patch,
        },
      },
    }));
  };

  const moveStage = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= sortedStages.length) return;
    const reordered = [...sortedStages];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    setDraft((prev) => {
      const nextOverrides: Record<string, LiveAgendaStageOverride> = { ...prev.stage_overrides };
      reordered.forEach((stage, orderIdx) => {
        nextOverrides[stage.stageKey] = {
          ...nextOverrides[stage.stageKey],
          order: orderIdx,
        };
      });
      return { ...prev, stage_overrides: nextOverrides };
    });
  };

  const selectedPresetDef = LIVE_AGENDA_THEME_PRESETS[draft.theme_preset] ?? LIVE_AGENDA_THEME_PRESETS.emerald;
  const effectiveBackgroundPreview = draft.background_image_url.trim() || selectedPresetDef.defaultBackgroundUrl || "";
  const effectiveLogoPreview = draft.logo_url.trim() || selectedPresetDef.defaultLogoUrl || "";
  const effectiveVenueMapPreview = draft.venue_map_url.trim() || defaults.venueMapUrl || "";
  const disabled = !isExecutiveOrganizer || isSaving;

  return (
    <div className={cn("space-y-4", isDirty && "pb-24")}>
      {!isExecutiveOrganizer && (
        <Alert className="border-amber-500/30 bg-amber-500/5">
          <ShieldAlert className="text-amber-600 dark:text-amber-400" />
          <AlertTitle>Read-only settings</AlertTitle>
          <AlertDescription>
            Executive Organizers manage board branding, links, and track configuration. Core Team &amp; Staff can
            operate live delays, pinned sessions, and announcements in Run-of-Show Controls.
          </AlertDescription>
        </Alert>
      )}

      {hasExternalUpdate && isDirty && isExecutiveOrganizer && (
        <Alert className="border-amber-500/40 bg-amber-500/10">
          <AlertTriangle className="text-amber-600 dark:text-amber-400" />
          <AlertTitle>External changes detected</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>Another organizer updated board settings while you have unsaved edits.</span>
            <Button type="button" variant="outline" size="sm" onClick={handleDiscard} className="gap-1.5 text-xs">
              <RefreshCw className="size-3.5" />
              Load Latest
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Appearance & Branding */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Palette className="size-4 text-primary" />
            Appearance &amp; Branding
          </CardTitle>
          <CardDescription>Choose a stage screen theme preset and optional custom background or logo.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2.5">
            <Label className="text-xs">Theme Preset</Label>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {(Object.keys(LIVE_AGENDA_THEME_PRESETS) as LiveAgendaThemePreset[]).map((presetKey) => {
                const preset = LIVE_AGENDA_THEME_PRESETS[presetKey];
                const isSelected = draft.theme_preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={disabled}
                    aria-pressed={isSelected}
                    onClick={() => setDraft((prev) => ({ ...prev, theme_preset: preset.id }))}
                    className={cn(
                      "group flex flex-col overflow-hidden rounded-xl border bg-card text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
                      isSelected ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-primary/50",
                    )}
                  >
                    <div
                      className={cn(
                        "relative flex h-16 w-full items-center justify-between px-3",
                        preset.containerClass,
                      )}
                    >
                      <span className={cn("size-2.5 rounded-full", preset.accentDotClass)} />
                      <span className={cn("rounded-full px-2 py-0.5 font-semibold text-[10px]", preset.liveBadgeClass)}>
                        LIVE
                      </span>
                      {isSelected && (
                        <span className="absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                          <Check className="size-2.5" />
                        </span>
                      )}
                    </div>
                    <div className="space-y-0.5 p-2.5">
                      <p className="font-medium text-foreground text-xs">{preset.label}</p>
                      <p className="line-clamp-2 text-[11px] text-muted-foreground leading-snug">
                        {preset.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            {/* Background Image */}
            <div className="space-y-2.5">
              <Label htmlFor="live-agenda-bg-url" className="text-xs">
                Background Image URL
              </Label>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id="live-agenda-bg-url"
                  type="url"
                  disabled={disabled}
                  value={draft.background_image_url}
                  placeholder={selectedPresetDef.defaultBackgroundUrl || "https://... (optional custom backdrop)"}
                  className="min-w-0 flex-1 text-xs"
                  onChange={(e) => setDraft((prev) => ({ ...prev, background_image_url: e.target.value }))}
                />
                <input
                  ref={bgInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleUploadImage("background_image_url", e)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled || uploadingField !== null}
                  onClick={() => bgInputRef.current?.click()}
                  className="shrink-0 gap-1.5 text-xs"
                >
                  {uploadingField === "background_image_url" ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Upload className="size-3.5" />
                  )}
                  Upload
                </Button>
                {draft.background_image_url && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={disabled}
                    aria-label="Clear background image URL"
                    onClick={() => setDraft((prev) => ({ ...prev, background_image_url: "" }))}
                  >
                    <Trash2 className="size-3.5 text-muted-foreground" />
                  </Button>
                )}
              </div>
              {effectiveBackgroundPreview && isSafePublicHttpUrl(effectiveBackgroundPreview) ? (
                <div className="overflow-hidden rounded-lg border bg-muted/40">
                  <img
                    src={effectiveBackgroundPreview}
                    alt="Live agenda background preview"
                    className="h-24 w-full object-cover"
                  />
                </div>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  Uses the selected theme&apos;s gradient unless a custom image URL is provided.
                </p>
              )}
            </div>

            {/* Logo */}
            <div className="space-y-2.5">
              <Label htmlFor="live-agenda-logo-url" className="text-xs">
                Header Logo URL
              </Label>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id="live-agenda-logo-url"
                  type="url"
                  disabled={disabled}
                  value={draft.logo_url}
                  placeholder={selectedPresetDef.defaultLogoUrl || "https://... (optional PNG/SVG logo)"}
                  className="min-w-0 flex-1 text-xs"
                  onChange={(e) => setDraft((prev) => ({ ...prev, logo_url: e.target.value }))}
                />
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleUploadImage("logo_url", e)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled || uploadingField !== null}
                  onClick={() => logoInputRef.current?.click()}
                  className="shrink-0 gap-1.5 text-xs"
                >
                  {uploadingField === "logo_url" ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Upload className="size-3.5" />
                  )}
                  Upload
                </Button>
                {draft.logo_url && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={disabled}
                    aria-label="Clear logo URL"
                    onClick={() => setDraft((prev) => ({ ...prev, logo_url: "" }))}
                  >
                    <Trash2 className="size-3.5 text-muted-foreground" />
                  </Button>
                )}
              </div>
              {effectiveLogoPreview && isSafePublicHttpUrl(effectiveLogoPreview) ? (
                <div className="flex h-24 items-center justify-center rounded-lg border bg-slate-900 p-3">
                  <img
                    src={effectiveLogoPreview}
                    alt="Live agenda logo preview"
                    className="max-h-16 max-w-full object-contain"
                  />
                </div>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  Displays the event title text in the board header when no logo URL is set.
                </p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Display Options */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <SlidersHorizontal className="size-4 text-primary" />
            Display Options
          </CardTitle>
          <CardDescription>Control which session metadata appears on live agenda cards.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
            <div className="space-y-0.5">
              <Label htmlFor="live-agenda-show-speakers" className="cursor-pointer text-sm">
                Show Speakers
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Display speaker names (and role for single-speaker sessions) on active sessions.
              </p>
            </div>
            <Switch
              id="live-agenda-show-speakers"
              disabled={disabled}
              checked={draft.show_speakers}
              onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, show_speakers: checked }))}
            />
          </div>

          <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
            <div className="space-y-0.5">
              <Label htmlFor="live-agenda-show-up-next" className="cursor-pointer text-sm">
                Show &ldquo;Up Next&rdquo; Preview
              </Label>
              <p className="text-[11px] text-muted-foreground">Show the upcoming session underneath the live talk.</p>
            </div>
            <Switch
              id="live-agenda-show-up-next"
              disabled={disabled}
              checked={draft.show_up_next}
              onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, show_up_next: checked }))}
            />
          </div>

          <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
            <div className="space-y-0.5">
              <Label htmlFor="live-agenda-show-location" className="cursor-pointer text-sm">
                Show Stage / Room Location
              </Label>
              <p className="text-[11px] text-muted-foreground">Display room badges on each stage column.</p>
            </div>
            <Switch
              id="live-agenda-show-location"
              disabled={disabled}
              checked={draft.show_stage_location}
              onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, show_stage_location: checked }))}
            />
          </div>
        </CardContent>
      </Card>

      {/* Venue Map, Feedback QR & Full Agenda Overrides */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <QrCode className="size-4 text-primary" />
            Venue Map, Feedback QR &amp; Full Agenda Overrides
          </CardTitle>
          <CardDescription>
            Leave override fields blank to inherit defaults from the event, feedback settings, and short link.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Venue Map */}
          <div className="space-y-3 rounded-lg border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="size-4 text-muted-foreground" />
                <div>
                  <p className="font-medium text-sm">Venue Map Column</p>
                  <p className="text-[11px] text-muted-foreground">
                    Default: {defaults.venueMapUrl ? defaults.venueMapUrl : "None configured on event"}
                  </p>
                </div>
              </div>
              <Switch
                id="live-agenda-show-venue-map"
                aria-label="Show venue map"
                disabled={disabled}
                checked={draft.show_venue_map}
                onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, show_venue_map: checked }))}
              />
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="live-agenda-venue-map-url" className="text-xs">
                  Venue Map Image URL Override
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="live-agenda-venue-map-url"
                    type="url"
                    disabled={disabled}
                    value={draft.venue_map_url}
                    placeholder={defaults.venueMapUrl || "None configured on event"}
                    className="min-w-0 flex-1 text-xs"
                    onChange={(e) => setDraft((prev) => ({ ...prev, venue_map_url: e.target.value }))}
                  />
                  <input
                    ref={mapInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleUploadImage("venue_map_url", e)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={disabled || uploadingField !== null}
                    onClick={() => mapInputRef.current?.click()}
                    className="shrink-0 gap-1.5 text-xs"
                  >
                    {uploadingField === "venue_map_url" ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Upload className="size-3.5" />
                    )}
                    Upload
                  </Button>
                  {draft.venue_map_url && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={disabled}
                      aria-label="Clear venue map URL"
                      onClick={() => setDraft((prev) => ({ ...prev, venue_map_url: "" }))}
                    >
                      <Trash2 className="size-3.5 text-muted-foreground" />
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="live-agenda-venue-map-caption" className="text-xs">
                    Venue Map Caption
                  </Label>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {draft.venue_map_caption.length}/240
                  </span>
                </div>
                <Input
                  id="live-agenda-venue-map-caption"
                  disabled={disabled}
                  maxLength={240}
                  value={draft.venue_map_caption}
                  placeholder={defaults.venueMapCaption || "Optional venue wayfinding caption"}
                  className="text-xs"
                  onChange={(e) => setDraft((prev) => ({ ...prev, venue_map_caption: e.target.value.slice(0, 240) }))}
                />
              </div>
            </div>

            {effectiveVenueMapPreview && isSafePublicHttpUrl(effectiveVenueMapPreview) && (
              <div className="overflow-hidden rounded-md border bg-muted/40 p-1.5">
                <img
                  src={effectiveVenueMapPreview}
                  alt="Venue map preview"
                  className="max-h-32 w-auto rounded object-contain"
                />
              </div>
            )}
          </div>

          {/* Feedback QR */}
          <div className="space-y-3 rounded-lg border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <QrCode className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="font-medium text-sm">Feedback QR Column</p>
                  <p className="break-all text-[11px] text-muted-foreground">Default URL: {defaults.feedbackUrl}</p>
                </div>
              </div>
              <Switch
                className="shrink-0"
                id="live-agenda-show-feedback"
                aria-label="Show feedback column"
                disabled={disabled}
                checked={draft.show_feedback}
                onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, show_feedback: checked }))}
              />
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="live-agenda-feedback-url" className="text-xs">
                  Feedback URL Override
                </Label>
                <Input
                  id="live-agenda-feedback-url"
                  type="url"
                  disabled={disabled}
                  value={draft.feedback_url}
                  placeholder={defaults.feedbackUrl}
                  className="text-xs"
                  onChange={(e) => setDraft((prev) => ({ ...prev, feedback_url: e.target.value }))}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="live-agenda-feedback-title" className="text-xs">
                    Custom Title
                  </Label>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {draft.feedback_title.length}/120
                  </span>
                </div>
                <Input
                  id="live-agenda-feedback-title"
                  disabled={disabled}
                  maxLength={120}
                  value={draft.feedback_title}
                  placeholder="Share Your Feedback"
                  className="text-xs"
                  onChange={(e) => setDraft((prev) => ({ ...prev, feedback_title: e.target.value.slice(0, 120) }))}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="live-agenda-feedback-subtitle" className="text-xs">
                    Custom Subtitle
                  </Label>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {draft.feedback_subtitle.length}/240
                  </span>
                </div>
                <Input
                  id="live-agenda-feedback-subtitle"
                  disabled={disabled}
                  maxLength={240}
                  value={draft.feedback_subtitle}
                  placeholder="Scan the QR code to rate today's sessions."
                  className="text-xs"
                  onChange={(e) => setDraft((prev) => ({ ...prev, feedback_subtitle: e.target.value.slice(0, 240) }))}
                />
              </div>
            </div>
          </div>

          {/* Full Agenda Link */}
          <div className="space-y-1.5 rounded-lg border p-4">
            <div className="flex items-center gap-2">
              <Link2 className="size-4 text-muted-foreground" />
              <Label htmlFor="live-agenda-full-agenda-url" className="font-medium text-sm">
                Full Agenda Link Override
              </Label>
            </div>
            <p className="text-[11px] text-muted-foreground">Default URL: {defaults.fullAgendaUrl}</p>
            <Input
              id="live-agenda-full-agenda-url"
              type="url"
              disabled={disabled}
              value={draft.full_agenda_url}
              placeholder={defaults.fullAgendaUrl}
              className="mt-2 text-xs"
              onChange={(e) => setDraft((prev) => ({ ...prev, full_agenda_url: e.target.value }))}
            />
          </div>
        </CardContent>
      </Card>

      {/* Stages & Tracks */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-base">
                <Layers className="size-4 text-primary" />
                Stages &amp; Tracks
              </CardTitle>
              <CardDescription>
                Reorder columns, toggle visibility, and customize stage display names or room labels.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.dispatchEvent(new CustomEvent("gdg:switch-tab", { detail: "agenda" }))}
              className="gap-1.5 text-xs"
            >
              Edit Agenda Items
              <ExternalLink className="size-3" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {sortedStages.length === 0 ? (
            <div className="rounded-lg border border-dashed p-6 text-center text-muted-foreground text-xs">
              No agenda tracks found yet. Add agenda items or breakout sessions first.
            </div>
          ) : (
            <div className="space-y-3">
              {sortedStages.map((stage, index) => {
                const override = draft.stage_overrides[stage.stageKey] ?? {};
                const isVisible = override.hidden !== true;
                return (
                  <div
                    key={stage.id}
                    className={cn(
                      "flex flex-col gap-3 rounded-lg border p-3.5 transition-colors lg:flex-row lg:items-center",
                      !isVisible && "bg-muted/30 opacity-75",
                    )}
                  >
                    <div className="flex items-center gap-2 lg:shrink-0">
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          disabled={disabled || index === 0}
                          aria-label={`Move ${stage.name} up`}
                          onClick={() => moveStage(index, -1)}
                        >
                          <ArrowUp className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          disabled={disabled || index === sortedStages.length - 1}
                          aria-label={`Move ${stage.name} down`}
                          onClick={() => moveStage(index, 1)}
                        >
                          <ArrowDown className="size-3.5" />
                        </Button>
                      </div>

                      <div className="flex items-center gap-2 pl-1">
                        <Switch
                          id={`stage-visible-${stage.stageKey}`}
                          disabled={disabled}
                          checked={isVisible}
                          onCheckedChange={(checked) => updateStageOverride(stage.stageKey, { hidden: !checked })}
                        />
                        <Label htmlFor={`stage-visible-${stage.stageKey}`} className="cursor-pointer text-xs">
                          {isVisible ? "Shown" : "Hidden"}
                        </Label>
                      </div>
                    </div>

                    <div className="grid flex-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label htmlFor={`stage-name-${stage.stageKey}`} className="text-[11px] text-muted-foreground">
                          Display Name <span className="opacity-70">(source: {stage.name})</span>
                        </Label>
                        <Input
                          id={`stage-name-${stage.stageKey}`}
                          disabled={disabled}
                          maxLength={120}
                          value={override.display_name ?? ""}
                          placeholder={stage.name}
                          className="h-8 text-xs"
                          onChange={(e) =>
                            updateStageOverride(stage.stageKey, {
                              display_name: e.target.value.slice(0, 120) || null,
                            })
                          }
                        />
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor={`stage-loc-${stage.stageKey}`} className="text-[11px] text-muted-foreground">
                          Room / Location Override
                        </Label>
                        <Input
                          id={`stage-loc-${stage.stageKey}`}
                          disabled={disabled}
                          maxLength={160}
                          value={override.location ?? ""}
                          placeholder={stage.location || "No room set"}
                          className="h-8 text-xs"
                          onChange={(e) =>
                            updateStageOverride(stage.stageKey, {
                              location: e.target.value.slice(0, 160) || null,
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {isExecutiveOrganizer && (
        <>
          <FloatingSaveBar
            isDirty={isDirty}
            isSaving={isSaving}
            onSave={() => void handleSave()}
            onDiscard={handleDiscard}
            unsavedBadgeLabel="Unsaved Board Settings"
            saveLabel="Save Board Settings"
            savingLabel="Saving Settings..."
            helperText="Saved branding and track settings update venue screens immediately."
          />

          <UnsavedChangesDialog
            open={showUnsavedPrompt}
            onOpenChange={setShowUnsavedPrompt}
            saving={isSavingAndLeaving}
            onCancel={cancelNavigation}
            onDiscard={confirmDiscardAndLeave}
            onSave={confirmSaveAndLeave}
          />
        </>
      )}
    </div>
  );
}
