"use client";

import { useTransition } from "react";

import { Camera, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { describeRateCardMetricsSource } from "@/lib/rate-card/metrics";
import type { RateCardMetricsOverride, RateCardResolvedMetrics } from "@/lib/rate-card/types";
import { syncRateCardMetricsAction } from "@/server/rate-card-actions";

interface RateCardInstagramMetricsCardProps {
  metrics: RateCardResolvedMetrics;
  override: RateCardMetricsOverride;
  instagramConfigured: boolean;
  onMetricsChange: (metrics: RateCardResolvedMetrics) => void;
  onOverrideChange: (override: RateCardMetricsOverride) => void;
}

export function RateCardInstagramMetricsCard({
  metrics,
  override,
  instagramConfigured,
  onMetricsChange,
  onOverrideChange,
}: RateCardInstagramMetricsCardProps) {
  const [isSyncing, startSyncing] = useTransition();

  const isManual = override.mode === "manual";

  const handleSync = () =>
    startSyncing(async () => {
      const res = await syncRateCardMetricsAction();
      if (!res.success) {
        toast.error(res.error || "Failed to sync Instagram metrics.");
        return;
      }
      onMetricsChange(res.metrics);
      toast.success("Instagram metrics synced from Meta.");
    });

  const handleToggleManual = (checked: boolean) => {
    onOverrideChange({
      ...override,
      mode: checked ? "manual" : "auto",
      followersCountOverride: checked ? (override.followersCountOverride ?? metrics.followersCount) : null,
      avgOrganicReelsViewsOverride: checked
        ? (override.avgOrganicReelsViewsOverride ?? metrics.avgOrganicReelsViews)
        : null,
    });
  };

  const syncedLabel = metrics.lastSyncedAt
    ? new Date(metrics.lastSyncedAt).toLocaleString("en-GB", {
        timeZone: "Asia/Jakarta",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : null;

  const syncStatusLabel = (() => {
    if (!instagramConfigured) return "Meta API is not configured on this environment";
    if (syncedLabel) return `Last synced ${syncedLabel} WIB`;
    return "Not synced yet";
  })();

  return (
    <Card className="flex flex-col border-border/70">
      <CardHeader className="gap-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Camera className="size-4 text-muted-foreground" aria-hidden="true" />
            Instagram Reach
          </CardTitle>
          <Badge variant={isManual ? "secondary" : "outline"}>{describeRateCardMetricsSource(metrics.source)}</Badge>
        </div>
        <CardDescription>
          Followers and average organic Reels views are pulled from the Meta Graph API and cached for 6 hours.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
          <div className="min-w-0 rounded-md border border-border/70 bg-muted/40 p-3">
            <p className="text-xs text-muted-foreground">Followers</p>
            <p className="break-words text-xl font-semibold tabular-nums text-foreground">
              {new Intl.NumberFormat("en-US").format(metrics.followersCount)}
            </p>
          </div>
          <div className="min-w-0 rounded-md border border-border/70 bg-muted/40 p-3">
            <p className="text-xs text-muted-foreground">Avg. Organic Reels Views</p>
            <p className="break-words text-xl font-semibold tabular-nums text-foreground">
              {new Intl.NumberFormat("en-US").format(metrics.avgOrganicReelsViews)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleSync}
            disabled={isSyncing || !instagramConfigured}
          >
            {isSyncing ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="size-4" aria-hidden="true" />
            )}
            Sync from Meta
          </Button>
          <span className="text-[11px] text-muted-foreground">{syncStatusLabel}</span>
        </div>

        <div className="mt-auto flex items-center justify-between gap-3 rounded-md border border-border/70 p-3">
          <div className="min-w-0 space-y-0.5">
            <Label htmlFor="rate-card-manual-metrics" className="text-sm">
              Manual override
            </Label>
            <p className="text-xs text-muted-foreground">
              Pin the published numbers when Meta is unavailable or you need a fixed figure.
            </p>
          </div>
          <Switch
            id="rate-card-manual-metrics"
            className="shrink-0"
            checked={isManual}
            onCheckedChange={handleToggleManual}
          />
        </div>

        {isManual ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="rate-card-followers-override" className="text-xs">
                Followers
              </Label>
              <Input
                id="rate-card-followers-override"
                type="number"
                min={0}
                value={override.followersCountOverride ?? ""}
                onChange={(event) =>
                  onOverrideChange({
                    ...override,
                    followersCountOverride: event.target.value === "" ? null : Number(event.target.value),
                  })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rate-card-reels-override" className="text-xs">
                Avg. Organic Reels Views
              </Label>
              <Input
                id="rate-card-reels-override"
                type="number"
                min={0}
                value={override.avgOrganicReelsViewsOverride ?? ""}
                onChange={(event) =>
                  onOverrideChange({
                    ...override,
                    avgOrganicReelsViewsOverride: event.target.value === "" ? null : Number(event.target.value),
                  })
                }
              />
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
