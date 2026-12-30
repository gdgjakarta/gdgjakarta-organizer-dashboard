"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import Link from "next/link";

import { AlertCircle, Check, Copy, ExternalLink, MonitorPlay, Radio, RefreshCw, Sliders } from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { buildLiveAgendaStages, normalizeEventLiveAgendaConfig } from "@/lib/events/live-agenda";
import type {
  EventLiveAgendaConfig,
  LiveAgendaBoardDefaults,
  LiveAgendaStage,
} from "@/lib/events/live-agenda-types";
import type { FirestoreEvent } from "@/lib/firestore/types";
import { cn } from "@/lib/utils";
import { getEventLiveAgendaConfigAction } from "@/server/live-agenda-actions";

import { BoardConfigPanel } from "./live-agenda/board-config-panel";
import { RunOfShowPanel } from "./live-agenda/run-of-show-panel";

type SyncStatus = "connecting" | "live" | "error";

interface LiveAgendaTabProps {
  eventId: string;
  event: FirestoreEvent;
  isExecutiveOrganizer: boolean;
}

function formatUpdatedTimestamp(iso?: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

function LiveAgendaSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-5 w-28 rounded-full" />
            </div>
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-8 w-36" />
          </div>
        </CardContent>
      </Card>

      <Skeleton className="h-9 w-80 max-w-full rounded-lg" />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="space-y-2">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-64" />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-20 w-full" />
            <div className="flex justify-end gap-2">
              <Skeleton className="h-8 w-20" />
              <Skeleton className="h-8 w-28" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="space-y-2">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-4 w-60" />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-20 w-full" />
            <div className="flex flex-wrap gap-1.5">
              <Skeleton className="h-8 w-14" />
              <Skeleton className="h-8 w-14" />
              <Skeleton className="h-8 w-20" />
              <Skeleton className="h-8 w-14" />
              <Skeleton className="h-8 w-14" />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="space-y-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </CardHeader>
        <CardContent className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-9 w-full" />
        </CardContent>
      </Card>
    </div>
  );
}

export function LiveAgendaTab({ eventId, event, isExecutiveOrganizer }: LiveAgendaTabProps) {
  const [subTab, setSubTab] = useState<"run-of-show" | "settings">("run-of-show");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [liveConfig, setLiveConfig] = useState<EventLiveAgendaConfig>(() =>
    normalizeEventLiveAgendaConfig(null, eventId),
  );
  const [defaults, setDefaults] = useState<LiveAgendaBoardDefaults>(() => ({
    eventName: event.title || "GDG Jakarta Event",
    venueMapUrl: event.venue_map_url || event.venue?.venue_map_url || null,
    venueMapCaption: null,
    feedbackUrl: `https://gdgjakarta.com/events/${encodeURIComponent(eventId)}/feedback`,
    fullAgendaUrl: `https://gdgjakarta.com/events/${encodeURIComponent(eventId)}#agenda`,
  }));
  const [loadedStages, setLoadedStages] = useState<LiveAgendaStage[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("connecting");
  const [copiedLink, setCopiedLink] = useState(false);
  const [isConfigDirty, setIsConfigDirty] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date());
  const hasRealtimeSnapshotRef = useRef(false);

  const canonicalLiveUrl = `https://gdgjakarta.com/events/${encodeURIComponent(eventId)}/live-agenda`;
  const relativeLivePath = `/events/${encodeURIComponent(eventId)}/live-agenda`;

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await getEventLiveAgendaConfigAction(eventId);
      if (!result.success || !result.config || !result.defaults) {
        setLoadError(result.error || "Failed to load live agenda configuration");
        return;
      }
      if (!hasRealtimeSnapshotRef.current) {
        setLiveConfig(result.config);
      }
      setDefaults(result.defaults);
      setLoadedStages(result.stages ?? []);
    } catch {
      setLoadError("Network error while loading live agenda configuration");
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    hasRealtimeSnapshotRef.current = false;
    void loadConfig();
  }, [loadConfig]);

  // Real-time Firestore subscription so MC controls and board settings reflect across tabs immediately.
  useEffect(() => {
    if (!eventId) return;
    let active = true;
    let unsubscribe: (() => void) | undefined;
    setSyncStatus("connecting");

    async function subscribe() {
      try {
        const { subscribeEventLiveAgenda } = await import("@/lib/firestore/client");
        if (!active) return;
        unsubscribe = subscribeEventLiveAgenda(
          eventId,
          (remoteConfig) => {
            if (!active) return;
            hasRealtimeSnapshotRef.current = true;
            setSyncStatus("live");
            setLiveConfig(remoteConfig ?? normalizeEventLiveAgendaConfig(null, eventId));
          },
          () => {
            if (!active) return;
            setSyncStatus("error");
          },
        );
      } catch {
        if (active) setSyncStatus("error");
      }
    }

    void subscribe();
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [eventId]);

  // Tick preview clock every second so Run-of-Show cards match what venue TV screens display.
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  const eventStages = useMemo(() => {
    const parsedStart = event.start_date ? new Date(event.start_date) : null;
    if (!parsedStart || Number.isNaN(parsedStart.getTime())) {
      return [];
    }
    return buildLiveAgendaStages({
      eventId,
      eventTitle: event.title || "GDG Jakarta Event",
      startDate: event.start_date,
      endDate: event.end_date,
      agenda: event.agenda,
      speakers: event.speakers,
      sessions: event.sessions,
      presentationSlides: event.presentation_slides,
      defaultSessionLocation: event.default_session_location,
    });
  }, [
    eventId,
    event.title,
    event.start_date,
    event.end_date,
    event.agenda,
    event.speakers,
    event.sessions,
    event.presentation_slides,
    event.default_session_location,
  ]);

  const resolvedStages = eventStages.length > 0 ? eventStages : loadedStages;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(canonicalLiveUrl);
      setCopiedLink(true);
      toast.success("Live board link copied to clipboard");
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error("Could not copy link to clipboard");
    }
  };

  const handlePartialConfigUpdate = useCallback((patch: Partial<EventLiveAgendaConfig>) => {
    setLiveConfig((prev) => ({
      ...prev,
      ...patch,
      event_id: eventId,
    }));
  }, [eventId]);

  const formattedUpdatedAt = formatUpdatedTimestamp(liveConfig.updated_at);

  if (loading) {
    return <LiveAgendaSkeleton />;
  }

  if (loadError) {
    return (
      <Alert variant="destructive">
        <AlertCircle />
        <AlertTitle>Unable to load live agenda controls</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          <span>{loadError}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadConfig()} className="gap-1.5">
            <RefreshCw className="size-3.5" />
            Retry
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Bar Card */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-sm">
                <MonitorPlay className="size-4 text-primary" />
                <span>Venue TV Live Agenda Board</span>
              </div>

              <Badge
                variant="outline"
                className={cn(
                  "gap-1.5 text-[11px]",
                  syncStatus === "live" &&
                    "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                  syncStatus === "connecting" && "text-muted-foreground",
                  syncStatus === "error" && "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
                )}
              >
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    syncStatus === "live" && "animate-pulse bg-emerald-500",
                    syncStatus === "connecting" && "bg-muted-foreground",
                    syncStatus === "error" && "bg-amber-500",
                  )}
                />
                {syncStatus === "live"
                  ? "Live Connected"
                  : syncStatus === "connecting"
                    ? "Connecting"
                    : "Manual Sync"}
              </Badge>
            </div>

            <p className="truncate font-mono text-muted-foreground text-xs">{canonicalLiveUrl}</p>

            {(formattedUpdatedAt || liveConfig.updated_by_name) && (
              <p className="text-[11px] text-muted-foreground">
                Last updated
                {formattedUpdatedAt ? ` ${formattedUpdatedAt} WIB` : ""}
                {liveConfig.updated_by_name ? ` by ${liveConfig.updated_by_name}` : ""}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button type="button" variant="outline" size="sm" onClick={() => void handleCopyLink()} className="gap-1.5">
              {copiedLink ? (
                <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="size-3.5" />
              )}
              {copiedLink ? "Copied" : "Copy Link"}
            </Button>
            <Button size="sm" className="gap-1.5" asChild>
              <Link href={relativeLivePath} target="_blank" rel="noopener noreferrer">
                <MonitorPlay className="size-3.5" />
                Open Live Board
                <ExternalLink className="size-3 opacity-80" />
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Sub-tabs */}
      <Tabs
        value={subTab}
        onValueChange={(value) => setSubTab(value as "run-of-show" | "settings")}
        className="space-y-4"
      >
        <div className="w-full max-w-full overflow-x-auto scrollbar-none tabs-scroll-fade pb-1">
          <TabsList className="inline-flex h-9 w-max items-center justify-start gap-1 rounded-lg bg-muted p-1 text-muted-foreground group-data-horizontal/tabs:h-9">
            <TabsTrigger value="run-of-show" className="flex-none shrink-0 gap-1.5 px-3 py-1.5 text-xs sm:text-sm">
              <Radio className="size-3.5" />
              Run-of-Show Controls
            </TabsTrigger>
            <TabsTrigger value="settings" className="flex-none shrink-0 gap-1.5 px-3 py-1.5 text-xs sm:text-sm">
              <Sliders className="size-3.5" />
              Board &amp; Track Settings
              {isConfigDirty && (
                <span
                  className="ml-0.5 size-2 rounded-full bg-amber-500"
                  title="Unsaved board settings"
                  aria-label="Unsaved changes"
                />
              )}
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="run-of-show" className="mt-0 space-y-4">
          <RunOfShowPanel
            eventId={eventId}
            stages={resolvedStages}
            config={liveConfig}
            now={now}
            onRuntimeUpdated={handlePartialConfigUpdate}
          />
        </TabsContent>

        {/* Keep mounted while hidden so unsaved config edits and navigation guard persist across sub-tab switches. */}
        <TabsContent value="settings" forceMount className="mt-0 space-y-4 data-[state=inactive]:hidden">
          <BoardConfigPanel
            eventId={eventId}
            stages={resolvedStages}
            savedConfig={liveConfig}
            defaults={defaults}
            isExecutiveOrganizer={isExecutiveOrganizer}
            onConfigSaved={handlePartialConfigUpdate}
            onDirtyChange={setIsConfigDirty}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
