"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Loader2,
  MapPin,
  Megaphone,
  PauseCircle,
  Pin,
  Play,
  Radio,
  RotateCcw,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  applyStageOverrides,
  clampOffsetMinutes,
  formatOffsetLabel,
  getDateKeyInTimeZone,
  getMinutesInTimeZone,
  resolveStageLiveState,
} from "@/lib/events/live-agenda";
import type {
  EventLiveAgendaConfig,
  LiveAgendaAnnouncement,
  LiveAgendaAnnouncementTone,
  LiveAgendaRuntimePatch,
  LiveAgendaStage,
  LiveAgendaStageControl,
  LiveAgendaStageMode,
} from "@/lib/events/live-agenda-types";
import { cn } from "@/lib/utils";
import { resetLiveAgendaRuntimeAction, updateLiveAgendaRuntimeAction } from "@/server/live-agenda-actions";

const GLOBAL_NUDGE_DELTAS = [-15, -10, -5] as const;
const GLOBAL_POSITIVE_DELTAS = [5, 10, 15, 30] as const;
const STAGE_OFFSET_STEPS = [-10, -5, 0, 5, 10, 15] as const;
const MAX_MESSAGE_LENGTH = 240;

const TONE_META: Record<LiveAgendaAnnouncementTone, { label: string; className: string; icon: typeof Info }> = {
  info: {
    label: "Info",
    className: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
    icon: Info,
  },
  warning: {
    label: "Warning",
    className: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    icon: AlertTriangle,
  },
  urgent: {
    label: "Urgent",
    className: "border-destructive/30 bg-destructive/10 text-destructive",
    icon: Radio,
  },
};

interface RunOfShowPanelProps {
  eventId: string;
  stages: LiveAgendaStage[];
  config: EventLiveAgendaConfig;
  now: Date;
  onRuntimeUpdated: (patch: Partial<EventLiveAgendaConfig>) => void;
}

function formatOffsetStatus(offsetMinutes: number): string {
  const clamped = clampOffsetMinutes(offsetMinutes);
  if (clamped === 0) return "On Time (0m)";
  return clamped > 0 ? `+${clamped}m delay` : `${Math.abs(clamped)}m early`;
}

function formatStageHeading(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "Stage Track";
  return /\btrack$/i.test(trimmed) ? trimmed : `${trimmed} Track`;
}

function isDefaultStageControl(control: LiveAgendaStageControl): boolean {
  return (
    control.mode === "auto" &&
    clampOffsetMinutes(control.offset_minutes ?? 0) === 0 &&
    !control.pinned_item_id &&
    !control.pause_message
  );
}

export function RunOfShowPanel({ eventId, stages, config, now, onRuntimeUpdated }: RunOfShowPanelProps) {
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);

  // Keep announcement draft insulated from unrelated live snapshot ticks while editing.
  const [announcementEnabled, setAnnouncementEnabled] = useState<boolean>(config.announcement?.enabled ?? false);
  const [announcementTone, setAnnouncementTone] = useState<LiveAgendaAnnouncementTone>(
    config.announcement?.tone ?? "info",
  );
  const [announcementMessage, setAnnouncementMessage] = useState<string>(config.announcement?.message ?? "");
  const announcementDirtyRef = useRef(false);

  // Per-stage custom pause message drafts keyed by stageKey.
  const [pauseDrafts, setPauseDrafts] = useState<Record<string, string>>({});
  const dirtyPauseStagesRef = useRef<Set<string>>(new Set());

  const serverAnnouncement = config.announcement;
  useEffect(() => {
    if (announcementDirtyRef.current) return;
    setAnnouncementEnabled(serverAnnouncement?.enabled ?? false);
    setAnnouncementTone(serverAnnouncement?.tone ?? "info");
    setAnnouncementMessage(serverAnnouncement?.message ?? "");
  }, [serverAnnouncement]);

  useEffect(() => {
    const controls = config.stage_controls ?? {};
    setPauseDrafts((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const stage of stages) {
        if (dirtyPauseStagesRef.current.has(stage.stageKey)) continue;
        const incoming = controls[stage.stageKey]?.pause_message ?? "";
        if (next[stage.stageKey] !== incoming) {
          next[stage.stageKey] = incoming;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [config.stage_controls, stages]);

  const visibleStages = useMemo(
    () => applyStageOverrides(stages, config.stage_overrides),
    [stages, config.stage_overrides],
  );

  const globalOffset = clampOffsetMinutes(config.global_offset_minutes ?? 0);
  const nowMinutes = getMinutesInTimeZone(now);
  const todayKey = getDateKeyInTimeZone(now);
  const activeControls = config.stage_controls ?? {};

  const hasAnyActiveOverride = useMemo(() => {
    if (globalOffset !== 0) return true;
    if (config.announcement?.enabled || config.announcement?.message) return true;
    return Object.values(activeControls).some((control) => !isDefaultStageControl(control));
  }, [globalOffset, config.announcement, activeControls]);

  const applyRuntimePatch = async (
    key: string,
    patch: LiveAgendaRuntimePatch,
    successMessage: string,
  ): Promise<boolean> => {
    setPendingKey(key);
    try {
      const result = await updateLiveAgendaRuntimeAction(eventId, patch);
      if (!result.success) {
        toast.error(result.error || "Failed to update live agenda controls");
        return false;
      }
      onRuntimeUpdated({
        ...patch,
        updated_at: result.updated_at,
        updated_by_name: result.updated_by_name,
      });
      toast.success(successMessage);
      return true;
    } catch {
      toast.error("Network error while updating live agenda controls");
      return false;
    } finally {
      setPendingKey(null);
    }
  };

  const handleBroadcastAnnouncement = async () => {
    const trimmed = announcementMessage.trim().slice(0, MAX_MESSAGE_LENGTH);
    if (announcementEnabled && !trimmed) {
      toast.error("Enter an announcement message before broadcasting");
      return;
    }
    const payload: LiveAgendaAnnouncement = {
      enabled: announcementEnabled,
      tone: announcementTone,
      message: trimmed,
    };
    const ok = await applyRuntimePatch(
      "announcement",
      { announcement: payload },
      payload.enabled ? "Announcement broadcast to live screens" : "Announcement updated (hidden)",
    );
    if (ok) {
      announcementDirtyRef.current = false;
      setAnnouncementMessage(trimmed);
    }
  };

  const handleClearAnnouncement = async () => {
    const ok = await applyRuntimePatch(
      "clear-announcement",
      { announcement: null },
      "Announcement cleared from live screens",
    );
    if (ok) {
      announcementDirtyRef.current = false;
      setAnnouncementEnabled(false);
      setAnnouncementMessage("");
    }
  };

  const handleSetGlobalOffset = async (nextOffset: number) => {
    const clamped = clampOffsetMinutes(nextOffset);
    await applyRuntimePatch(
      "global-offset",
      { global_offset_minutes: clamped },
      clamped === 0 ? "Global schedule reset to On Time" : `Global schedule set to ${formatOffsetStatus(clamped)}`,
    );
  };

  const handleResetAll = async () => {
    setPendingKey("reset-all");
    try {
      const result = await resetLiveAgendaRuntimeAction(eventId);
      if (!result.success) {
        toast.error(result.error || "Failed to reset live agenda controls");
        return;
      }
      announcementDirtyRef.current = false;
      dirtyPauseStagesRef.current.clear();
      setAnnouncementEnabled(false);
      setAnnouncementMessage("");
      setPauseDrafts({});
      onRuntimeUpdated({
        global_offset_minutes: 0,
        stage_controls: {},
        announcement: null,
        updated_at: result.updated_at,
        updated_by_name: result.updated_by_name,
      });
      setResetDialogOpen(false);
      toast.success("All live overrides reset to automatic schedule");
    } catch {
      toast.error("Network error while resetting live agenda controls");
    } finally {
      setPendingKey(null);
    }
  };

  const updateStageControl = async (
    stageKey: string,
    stageName: string,
    nextControl: LiveAgendaStageControl,
    description: string,
  ): Promise<boolean> => {
    const merged: Record<string, LiveAgendaStageControl> = { ...activeControls };
    if (isDefaultStageControl(nextControl)) {
      delete merged[stageKey];
    } else {
      merged[stageKey] = nextControl;
    }
    return applyRuntimePatch(`stage:${stageKey}`, { stage_controls: merged }, `${stageName}: ${description}`);
  };

  const isBannerLive = Boolean(config.announcement?.enabled && config.announcement.message.trim());
  const activeToneMeta = TONE_META[announcementTone];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Live Announcement Banner */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Megaphone className="size-4 text-primary" />
                  Live Announcement Banner
                </CardTitle>
                <CardDescription>Broadcast an instant alert banner across all venue TV screens.</CardDescription>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  "text-xs",
                  isBannerLive
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "text-muted-foreground",
                )}
              >
                {isBannerLive ? "Live on Screens" : "Hidden"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Switch
                  id="live-agenda-announcement-enabled"
                  checked={announcementEnabled}
                  onCheckedChange={(checked) => {
                    announcementDirtyRef.current = true;
                    setAnnouncementEnabled(checked);
                  }}
                />
                <Label htmlFor="live-agenda-announcement-enabled" className="cursor-pointer text-sm">
                  Show banner on screens
                </Label>
              </div>

              <div className="flex items-center gap-2">
                <Label htmlFor="live-agenda-announcement-tone" className="text-muted-foreground text-xs">
                  Tone
                </Label>
                <Select
                  value={announcementTone}
                  onValueChange={(value) => {
                    announcementDirtyRef.current = true;
                    setAnnouncementTone(value as LiveAgendaAnnouncementTone);
                  }}
                >
                  <SelectTrigger id="live-agenda-announcement-tone" size="sm" className="w-32">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(TONE_META) as LiveAgendaAnnouncementTone[]).map((tone) => (
                      <SelectItem key={tone} value={tone}>
                        {TONE_META[tone].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="live-agenda-announcement-message" className="text-xs">
                  Message
                </Label>
                <span className={cn("text-[11px] tabular-nums", announcementMessage.length >= MAX_MESSAGE_LENGTH ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
                  {announcementMessage.length}/{MAX_MESSAGE_LENGTH}
                </span>
              </div>
              <Textarea
                id="live-agenda-announcement-message"
                value={announcementMessage}
                maxLength={MAX_MESSAGE_LENGTH}
                placeholder="e.g. Lunch is now served in the Main Hall. Afternoon tracks resume at 13:30 WIB."
                className="min-h-20 resize-y text-sm"
                onChange={(e) => {
                  announcementDirtyRef.current = true;
                  setAnnouncementMessage(e.target.value.slice(0, MAX_MESSAGE_LENGTH));
                }}
              />
            </div>

            {announcementEnabled && announcementMessage.trim() && (
              <div className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-xs", activeToneMeta.className)}>
                <activeToneMeta.icon className="size-3.5 shrink-0" />
                <span className="line-clamp-2 font-medium">{announcementMessage.trim()}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pendingKey !== null || (!config.announcement && !announcementMessage.trim() && !announcementEnabled)}
                onClick={() => void handleClearAnnouncement()}
                className="gap-1.5"
              >
                {pendingKey === "clear-announcement" ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Trash2 className="size-3.5" />
                )}
                Clear
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={pendingKey !== null || (announcementEnabled && !announcementMessage.trim())}
                onClick={() => void handleBroadcastAnnouncement()}
                className="gap-1.5"
              >
                {pendingKey === "announcement" ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Send className="size-3.5" />
                )}
                Broadcast
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Global Schedule Offset */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Clock className="size-4 text-primary" />
                  Global Schedule Offset
                </CardTitle>
                <CardDescription>Shift every track forward or backward together in real time.</CardDescription>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  "tabular-nums text-xs",
                  globalOffset > 0 && "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
                  globalOffset < 0 && "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
                  globalOffset === 0 && "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                )}
              >
                {formatOffsetStatus(globalOffset)}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border bg-muted/30 p-4 text-center">
              <p className="font-medium text-muted-foreground text-xs uppercase tracking-wider">Current Global Shift</p>
              <p className="mt-1 font-bold text-2xl tabular-nums tracking-tight">{formatOffsetStatus(globalOffset)}</p>
              <p className="mt-1 text-muted-foreground text-xs">
                Applied across all tracks before individual stage offsets (range: -180m to +180m).
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {GLOBAL_NUDGE_DELTAS.map((delta) => (
                <Button
                  key={delta}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pendingKey !== null}
                  onClick={() => void handleSetGlobalOffset(globalOffset + delta)}
                  className="tabular-nums text-xs"
                >
                  {delta}m
                </Button>
              ))}
              <Button
                type="button"
                variant={globalOffset === 0 ? "secondary" : "default"}
                size="sm"
                disabled={pendingKey !== null || globalOffset === 0}
                onClick={() => void handleSetGlobalOffset(0)}
                className="text-xs"
              >
                {pendingKey === "global-offset" && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                On Time
              </Button>
              {GLOBAL_POSITIVE_DELTAS.map((delta) => (
                <Button
                  key={delta}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pendingKey !== null}
                  onClick={() => void handleSetGlobalOffset(globalOffset + delta)}
                  className="tabular-nums text-xs"
                >
                  +{delta}m
                </Button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 border-t pt-3">
              <span className="text-muted-foreground text-xs">
                Restore all tracks, offsets, pins, and announcements to schedule.
              </span>
              <AlertDialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
                <AlertDialogTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={pendingKey !== null || !hasAnyActiveOverride}
                    className="shrink-0 gap-1.5 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    {pendingKey === "reset-all" ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="size-3.5" />
                    )}
                    Reset All Live Overrides
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Reset all live overrides?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This immediately clears the global schedule offset, unpins or resumes every track, resets
                      per-stage delays, and hides any active announcement banner on venue screens.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel disabled={pendingKey === "reset-all"}>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      variant="destructive"
                      disabled={pendingKey === "reset-all"}
                      onClick={(e) => {
                        e.preventDefault();
                        void handleResetAll();
                      }}
                    >
                      {pendingKey === "reset-all" ? (
                        <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="mr-1.5 size-3.5" />
                      )}
                      Reset Everything
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Per-Stage Live Controls */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-base">Per-Stage Live Controls</h3>
            <p className="text-muted-foreground text-xs">
              Override individual tracks without affecting other rooms. Changes push immediately.
            </p>
          </div>
          <Badge variant="outline" className="text-xs tabular-nums">
            {visibleStages.length} {visibleStages.length === 1 ? "Visible Stage" : "Visible Stages"}
          </Badge>
        </div>

        {visibleStages.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              <div className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Clock className="size-5" />
              </div>
              <div className="space-y-1">
                <p className="font-medium text-sm">No visible agenda tracks</p>
                <p className="max-w-md text-muted-foreground text-xs">
                  Add schedule items in the Agenda tab or unhide tracks in Board &amp; Track Settings to control live
                  screens here.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => window.dispatchEvent(new CustomEvent("gdg:switch-tab", { detail: "agenda" }))}
              >
                Go to Agenda Tab
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {visibleStages.map((stage) => {
              const control: LiveAgendaStageControl = activeControls[stage.stageKey] ?? {
                mode: "auto",
                offset_minutes: 0,
                pinned_item_id: null,
                pause_message: null,
              };
              const stageOffset = clampOffsetMinutes(control.offset_minutes ?? 0);
              const liveState = resolveStageLiveState({
                stage,
                nowMinutes,
                todayKey,
                globalOffsetMinutes: globalOffset,
                control,
              });
              const stagePending = pendingKey === `stage:${stage.stageKey}`;
              const combinedOffsetBadge = formatOffsetLabel(liveState.effectiveOffsetMinutes);

              const statusBadgeMeta = (() => {
                if (liveState.mode === "paused") {
                  return {
                    label: "Paused",
                    className: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
                  };
                }
                if (liveState.mode === "pinned") {
                  return {
                    label: "Pinned live",
                    className: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
                  };
                }
                if (liveState.current?.status === "live") {
                  return {
                    label: "Happening now",
                    className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                  };
                }
                if (liveState.current?.status === "upcoming") {
                  return {
                    label: "Up next",
                    className: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
                  };
                }
                if (liveState.current?.status === "finished") {
                  return {
                    label: "Finished",
                    className: "border-border bg-muted text-muted-foreground",
                  };
                }
                return {
                  label: "No timed sessions",
                  className: "border-border bg-muted text-muted-foreground",
                };
              })();

              const pinnedIdx =
                control.mode === "pinned" && control.pinned_item_id
                  ? stage.items.findIndex((item) => item.id === control.pinned_item_id)
                  : -1;
              const prevItem = pinnedIdx > 0 ? stage.items[pinnedIdx - 1] : null;
              const nextItem = pinnedIdx >= 0 && pinnedIdx < stage.items.length - 1 ? stage.items[pinnedIdx + 1] : null;
              const currentSpeakers = liveState.current?.item.speakers?.map((sp) => sp.name).join(", ");
              const pauseDraftValue = pauseDrafts[stage.stageKey] ?? control.pause_message ?? "";

              const handleModeSelect = (nextMode: LiveAgendaStageMode) => {
                if (nextMode === "auto") {
                  void updateStageControl(
                    stage.stageKey,
                    stage.name,
                    {
                      mode: "auto",
                      pinned_item_id: null,
                      offset_minutes: stageOffset,
                      pause_message: null,
                    },
                    "switched to Auto schedule",
                  );
                  return;
                }
                if (nextMode === "pinned") {
                  const targetItemId =
                    control.pinned_item_id || liveState.current?.item.id || stage.items[0]?.id || null;
                  if (!targetItemId) {
                    toast.error("This stage has no agenda items to pin");
                    return;
                  }
                  void updateStageControl(
                    stage.stageKey,
                    stage.name,
                    {
                      mode: "pinned",
                      pinned_item_id: targetItemId,
                      offset_minutes: stageOffset,
                      pause_message: null,
                    },
                    "pinned session live",
                  );
                  return;
                }
                const message = pauseDraftValue.trim().slice(0, MAX_MESSAGE_LENGTH) || null;
                void updateStageControl(
                  stage.stageKey,
                  stage.name,
                  {
                    mode: "paused",
                    pinned_item_id: null,
                    offset_minutes: stageOffset,
                    pause_message: message,
                  },
                  "paused stage screen",
                );
              };

              return (
                <Card key={stage.id} className="flex flex-col">
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                          <span className="truncate">{formatStageHeading(stage.name)}</span>
                          {stagePending && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
                        </CardTitle>
                        {stage.location && (
                          <p className="inline-flex items-center gap-1 text-muted-foreground text-xs">
                            <MapPin className="size-3 shrink-0" />
                            <span>{stage.location}</span>
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {combinedOffsetBadge && (
                          <Badge
                            variant="outline"
                            className={cn(
                              "tabular-nums text-[11px]",
                              liveState.effectiveOffsetMinutes > 0
                                ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                                : "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
                            )}
                          >
                            {combinedOffsetBadge}
                          </Badge>
                        )}
                        <Badge variant="outline" className={cn("text-[11px]", statusBadgeMeta.className)}>
                          {statusBadgeMeta.label}
                        </Badge>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="flex flex-1 flex-col gap-4">
                    {/* Live Preview Readout */}
                    <div className="space-y-1.5 rounded-lg border bg-muted/30 p-3">
                      <p className="font-semibold text-sm leading-snug">
                        {liveState.mode === "paused"
                          ? liveState.pauseMessage || "Session temporarily paused"
                          : liveState.current?.item.activity || "No active session"}
                      </p>

                      {liveState.mode !== "paused" && currentSpeakers && (
                        <p className="text-muted-foreground text-xs">{currentSpeakers}</p>
                      )}

                      {liveState.mode !== "paused" && liveState.current?.shiftedTimeLabel && (
                        <p className="font-medium text-muted-foreground text-xs tabular-nums">
                          {liveState.current.shiftedTimeLabel}
                        </p>
                      )}

                      {liveState.upNext && (
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 border-t pt-2 text-muted-foreground text-xs">
                          <span className="font-medium text-foreground/80">Up next:</span>
                          <span className="truncate">{liveState.upNext.item.activity}</span>
                          <span className="tabular-nums opacity-80">({liveState.upNext.shiftedTimeLabel})</span>
                        </div>
                      )}
                    </div>

                    {/* Mode Selector */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-muted-foreground text-xs">Stage Mode</span>
                        {control.mode === "auto" && stage.items.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {liveState.current?.item && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={pendingKey !== null}
                                onClick={() =>
                                  void updateStageControl(
                                    stage.stageKey,
                                    stage.name,
                                    {
                                      mode: "pinned",
                                      pinned_item_id: liveState.current!.item.id,
                                      offset_minutes: stageOffset,
                                      pause_message: null,
                                    },
                                    "pinned current session",
                                  )
                                }
                                className="h-6 px-2 text-[11px]"
                              >
                                <Pin className="mr-1 size-3" />
                                Pin Current
                              </Button>
                            )}
                            {liveState.upNext?.item && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={pendingKey !== null}
                                onClick={() =>
                                  void updateStageControl(
                                    stage.stageKey,
                                    stage.name,
                                    {
                                      mode: "pinned",
                                      pinned_item_id: liveState.upNext!.item.id,
                                      offset_minutes: stageOffset,
                                      pause_message: null,
                                    },
                                    "pinned next session",
                                  )
                                }
                                className="h-6 px-2 text-[11px]"
                              >
                                <Pin className="mr-1 size-3" />
                                Pin Next
                              </Button>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5 rounded-lg bg-muted p-1 sm:grid sm:grid-cols-3">
                        <Button
                          type="button"
                          variant={control.mode === "auto" ? "default" : "ghost"}
                          size="sm"
                          disabled={pendingKey !== null}
                          onClick={() => handleModeSelect("auto")}
                          className="h-8 flex-1 gap-1.5 text-xs"
                        >
                          <Play className="size-3.5 shrink-0" />
                          Auto
                        </Button>
                        <Button
                          type="button"
                          variant={control.mode === "pinned" ? "default" : "ghost"}
                          size="sm"
                          disabled={pendingKey !== null || stage.items.length === 0}
                          onClick={() => handleModeSelect("pinned")}
                          className="h-8 flex-1 gap-1.5 text-xs"
                        >
                          <Pin className="size-3.5 shrink-0" />
                          Pin Session
                        </Button>
                        <Button
                          type="button"
                          variant={control.mode === "paused" ? "default" : "ghost"}
                          size="sm"
                          disabled={pendingKey !== null}
                          onClick={() => handleModeSelect("paused")}
                          className="h-8 flex-1 gap-1.5 text-xs"
                        >
                          <PauseCircle className="size-3.5 shrink-0" />
                          Pause / Hold
                        </Button>
                      </div>
                    </div>

                    {/* Pin Session Controls */}
                    {control.mode === "pinned" && stage.items.length > 0 && (
                      <div className="space-y-2 rounded-lg border border-sky-500/20 bg-sky-500/5 p-3">
                        <Label htmlFor={`pin-select-${stage.stageKey}`} className="text-xs">
                          Pinned session
                        </Label>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                          <Select
                            value={control.pinned_item_id || stage.items[0]?.id}
                            disabled={pendingKey !== null}
                            onValueChange={(value) =>
                              void updateStageControl(
                                stage.stageKey,
                                stage.name,
                                {
                                  mode: "pinned",
                                  pinned_item_id: value,
                                  offset_minutes: stageOffset,
                                  pause_message: null,
                                },
                                "updated pinned session",
                              )
                            }
                          >
                            <SelectTrigger id={`pin-select-${stage.stageKey}`} className="w-full flex-1 bg-background text-xs">
                              <SelectValue placeholder="Choose session" />
                            </SelectTrigger>
                            <SelectContent>
                              {stage.items.map((item) => (
                                <SelectItem key={item.id} value={item.id}>
                                  <span className="tabular-nums text-muted-foreground">{item.time}</span>
                                  <span>— {item.activity}</span>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={pendingKey !== null || !prevItem}
                              onClick={() =>
                                prevItem &&
                                void updateStageControl(
                                  stage.stageKey,
                                  stage.name,
                                  {
                                    mode: "pinned",
                                    pinned_item_id: prevItem.id,
                                    offset_minutes: stageOffset,
                                    pause_message: null,
                                  },
                                  "pinned previous session",
                                )
                              }
                              className="h-8 gap-1 text-xs"
                            >
                              <ChevronLeft className="size-3.5" />
                              Prev
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={pendingKey !== null || !nextItem}
                              onClick={() =>
                                nextItem &&
                                void updateStageControl(
                                  stage.stageKey,
                                  stage.name,
                                  {
                                    mode: "pinned",
                                    pinned_item_id: nextItem.id,
                                    offset_minutes: stageOffset,
                                    pause_message: null,
                                  },
                                  "pinned next session",
                                )
                              }
                              className="h-8 gap-1 text-xs"
                            >
                              Next
                              <ChevronRight className="size-3.5" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Pause / Hold Message Controls */}
                    {control.mode === "paused" && (
                      <div className="space-y-2 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <Label htmlFor={`pause-msg-${stage.stageKey}`} className="text-xs">
                            Pause / Hold Message
                          </Label>
                          <span className="text-[11px] text-muted-foreground tabular-nums">
                            {pauseDraftValue.length}/{MAX_MESSAGE_LENGTH}
                          </span>
                        </div>
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <Input
                            id={`pause-msg-${stage.stageKey}`}
                            value={pauseDraftValue}
                            maxLength={MAX_MESSAGE_LENGTH}
                            placeholder="Session temporarily paused — resuming shortly"
                            className="flex-1 bg-background text-xs"
                            onChange={(e) => {
                              dirtyPauseStagesRef.current.add(stage.stageKey);
                              setPauseDrafts((prev) => ({
                                ...prev,
                                [stage.stageKey]: e.target.value.slice(0, MAX_MESSAGE_LENGTH),
                              }));
                            }}
                          />
                          <Button
                            type="button"
                            size="sm"
                            disabled={pendingKey !== null}
                            onClick={() => {
                              const cleaned = pauseDraftValue.trim().slice(0, MAX_MESSAGE_LENGTH) || null;
                              void updateStageControl(
                                stage.stageKey,
                                stage.name,
                                {
                                  mode: "paused",
                                  pinned_item_id: null,
                                  offset_minutes: stageOffset,
                                  pause_message: cleaned,
                                },
                                "updated pause message",
                              ).then((ok) => {
                                if (ok) {
                                  dirtyPauseStagesRef.current.delete(stage.stageKey);
                                  setPauseDrafts((prev) => ({
                                    ...prev,
                                    [stage.stageKey]: cleaned ?? "",
                                  }));
                                }
                              });
                            }}
                            className="h-8 shrink-0 text-xs"
                          >
                            Apply Message
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Per-Stage Offset Controls */}
                    <div className="mt-auto space-y-2 border-t pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-muted-foreground">Stage Offset</span>
                        <span className="text-muted-foreground tabular-nums">
                          Stage: <strong className="text-foreground">{stageOffset > 0 ? `+${stageOffset}m` : `${stageOffset}m`}</strong>
                          {" • "}
                          Effective:{" "}
                          <strong className="text-foreground">
                            {liveState.effectiveOffsetMinutes > 0
                              ? `+${liveState.effectiveOffsetMinutes}m`
                              : `${liveState.effectiveOffsetMinutes}m`}
                          </strong>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {STAGE_OFFSET_STEPS.map((step) => {
                          const isZero = step === 0;
                          const nextOffset = isZero ? 0 : clampOffsetMinutes(stageOffset + step);
                          const isDisabled = pendingKey !== null || (isZero && stageOffset === 0);
                          return (
                            <Button
                              key={step}
                              type="button"
                              variant={isZero && stageOffset === 0 ? "secondary" : "outline"}
                              size="sm"
                              disabled={isDisabled}
                              onClick={() =>
                                void updateStageControl(
                                  stage.stageKey,
                                  stage.name,
                                  {
                                    ...control,
                                    offset_minutes: nextOffset,
                                  },
                                  nextOffset === 0
                                    ? "reset stage offset to 0m"
                                    : `stage offset set to ${nextOffset > 0 ? `+${nextOffset}m` : `${nextOffset}m`}`,
                                )
                              }
                              className="h-7 px-2.5 text-xs tabular-nums"
                            >
                              {isZero ? "0m" : step > 0 ? `+${step}m` : `${step}m`}
                            </Button>
                          );
                        })}

                        {!isDefaultStageControl(control) && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={pendingKey !== null}
                            onClick={() => {
                              dirtyPauseStagesRef.current.delete(stage.stageKey);
                              setPauseDrafts((prev) => ({ ...prev, [stage.stageKey]: "" }));
                              void updateStageControl(
                                stage.stageKey,
                                stage.name,
                                { mode: "auto", offset_minutes: 0, pinned_item_id: null, pause_message: null },
                                "reset to auto schedule",
                              );
                            }}
                            className="ml-auto h-7 gap-1 px-2 text-muted-foreground text-xs hover:text-foreground"
                          >
                            <XCircle className="size-3.5" />
                            Reset Stage
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
