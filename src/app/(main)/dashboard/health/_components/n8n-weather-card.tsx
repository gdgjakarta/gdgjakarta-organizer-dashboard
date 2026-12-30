"use client";

import { CloudOff, CloudRain, CloudSun, ExternalLink, type LucideIcon, RefreshCw, Sun } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { N8nExecutionHealth, N8nWeatherCondition } from "@/lib/system-health/types";
import { cn } from "@/lib/utils";

interface N8nWeatherCardProps {
  health: N8nExecutionHealth;
  onRefresh: () => void | Promise<void>;
  isRefreshing?: boolean;
}

function formatCheckedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

const WEATHER_STYLES: Record<
  N8nWeatherCondition,
  {
    icon: LucideIcon;
    iconClass: string;
    iconBadgeClass: string;
    cardClass?: string;
  }
> = {
  bright: {
    icon: Sun,
    iconClass: "text-emerald-600 dark:text-emerald-400",
    iconBadgeClass: "border-emerald-500/30 bg-emerald-500/10",
  },
  cloudy: {
    icon: CloudSun,
    iconClass: "text-amber-600 dark:text-amber-400",
    iconBadgeClass: "border-amber-500/30 bg-amber-500/10",
  },
  rainy: {
    icon: CloudRain,
    iconClass: "text-destructive",
    iconBadgeClass: "border-destructive/40 bg-destructive/10",
    cardClass: "border-destructive/30 bg-destructive/5",
  },
  unconfigured: {
    icon: CloudOff,
    iconClass: "text-muted-foreground",
    iconBadgeClass: "border-border bg-muted/50",
    cardClass: "bg-muted/20",
  },
};

/**
 * Displays recent non-manual n8n execution health as a weather summary card.
 */
export function N8nWeatherCard({ health, onRefresh, isRefreshing = false }: N8nWeatherCardProps) {
  const style = WEATHER_STYLES[health.weather];
  const WeatherIcon = style.icon;
  const showCounts = health.configured && health.reachable;
  const hasFailures = showCounts && health.counts.failed > 0;
  const subtitle = !health.reachable && health.error ? health.error : health.reason;
  const formattedCheckedAt = formatCheckedAt(health.checkedAt);

  return (
    <Card className={cn("border-border/70", style.cardClass)}>
      <CardHeader className="pb-2">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={`Weather status: ${health.label}`}
                    className={cn(
                      "inline-flex size-7 shrink-0 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      style.iconBadgeClass,
                    )}
                  >
                    <WeatherIcon className={cn("size-4 shrink-0", style.iconClass)} aria-hidden="true" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top">{health.label}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
            <CardTitle className="font-semibold text-sm">n8n Executions Weather</CardTitle>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 text-xs"
              disabled={isRefreshing}
              onClick={() => void onRefresh()}
            >
              <RefreshCw className={cn("size-3", isRefreshing && "animate-spin")} aria-hidden="true" />
              <span>{isRefreshing ? "Fetching..." : "Fetch Latest"}</span>
            </Button>
            <Button variant="outline" size="sm" className="h-7 gap-1.5 text-xs" asChild>
              <a href={health.executionsUrl} target="_blank" rel="noopener noreferrer">
                <span>Open n8n Executions</span>
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            </Button>
          </div>
        </div>
        <CardDescription className="text-xs">
          {!health.configured ? (
            <>
              Set <code className="font-mono text-[11px]">N8N_API_KEY</code> in environment secrets to enable live n8n
              execution weather.
            </>
          ) : (
            subtitle
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-md border border-border/60 bg-muted/40 px-2.5 py-1 text-xs">
            <span className="text-muted-foreground">Success Rate</span>
            <span className="font-mono font-semibold tabular-nums">
              {showCounts && health.successRate !== null ? `${health.successRate}%` : "—"}
            </span>
          </div>
          <div className="flex items-center gap-1.5 rounded-md border border-border/60 bg-muted/40 px-2.5 py-1 text-xs">
            <span className="text-muted-foreground">Succeeded</span>
            <span className="font-mono font-semibold tabular-nums">{showCounts ? health.counts.succeeded : "—"}</span>
          </div>
          <div
            className={cn(
              "flex items-center gap-1.5 rounded-md border border-border/60 bg-muted/40 px-2.5 py-1 text-xs",
              hasFailures && "border-destructive/30 bg-destructive/10 text-destructive",
            )}
          >
            <span className={hasFailures ? "text-destructive" : "text-muted-foreground"}>Failed</span>
            <span className="font-mono font-semibold tabular-nums">{showCounts ? health.counts.failed : "—"}</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-md border border-border/60 bg-muted/40 px-2.5 py-1 text-xs">
            <span className="text-muted-foreground">Running</span>
            <span className="font-mono font-semibold tabular-nums">{showCounts ? health.counts.running : "—"}</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-md border border-border/60 bg-muted/40 px-2.5 py-1 text-xs">
            <span className="text-muted-foreground">Waiting</span>
            <span className="font-mono font-semibold tabular-nums">{showCounts ? health.counts.waiting : "—"}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground sm:ml-auto">
            <span>
              Last updated{" "}
              <time dateTime={health.checkedAt} suppressHydrationWarning>
                {formattedCheckedAt}
              </time>
            </span>
            {showCounts && <span>· Window: {health.sampleSize} runs</span>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
