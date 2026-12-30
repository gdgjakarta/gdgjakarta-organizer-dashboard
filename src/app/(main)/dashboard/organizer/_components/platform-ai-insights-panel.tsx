"use client";

import { useState } from "react";

import { AlertTriangle, Check, Copy, Handshake, Lightbulb, RefreshCw, Sparkles, TrendingUp, X } from "lucide-react";
import { toast } from "sonner";

import { Shimmer } from "@/components/shimmer";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PlatformAnalyticsAiInsights } from "@/server/analytics-ai-actions";

interface PlatformAiInsightsPanelProps {
  insights: PlatformAnalyticsAiInsights | null;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
  onClose: () => void;
}

function formatWibTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(d);
}

export function PlatformAiInsightsPanel({
  insights,
  isLoading,
  error,
  onRefresh,
  onClose,
}: PlatformAiInsightsPanelProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!insights) return;
    const lines = [
      `# GDG Jakarta Platform & Community AI Insights`,
      `Scope: ${insights.scope_label} | Period: ${insights.filter_label}`,
      "",
      `## Executive Summary`,
      insights.executive_summary,
      "",
      ...(insights.key_wins.length > 0 ? ["## Key Wins", ...insights.key_wins.map((w) => `- ${w}`), ""] : []),
      ...(insights.watchouts.length > 0 ? ["## Watchouts", ...insights.watchouts.map((w) => `- ${w}`), ""] : []),
      ...(insights.recommended_actions.length > 0
        ? ["## Recommended Actions", ...insights.recommended_actions.map((a) => `- ${a}`), ""]
        : []),
      ...(insights.sponsor_pitch_angle ? ["## Sponsor Pitch Angle", insights.sponsor_pitch_angle] : []),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      toast.success("Copied AI insights to clipboard!");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Failed to copy AI insights.");
    }
  };

  if (isLoading) {
    return (
      <Card
        className="mb-4 border-primary/20 bg-primary/5"
        role="status"
        aria-busy="true"
        aria-label="Generating AI insights"
      >
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <Sparkles className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <Shimmer className="h-4 w-48 max-w-full rounded" />
            </div>
            <Shimmer className="h-6 w-20 shrink-0 rounded" />
          </div>
          <Shimmer className="mt-1 h-3 w-72 max-w-full rounded" />
        </CardHeader>
        <CardContent className="space-y-3">
          <Shimmer className="h-12 w-full rounded-lg" />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Shimmer className="h-28 rounded-lg" />
            <Shimmer className="h-28 rounded-lg" />
            <Shimmer className="h-28 rounded-lg" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive" className="mb-4">
        <AlertTriangle className="size-4" />
        <AlertTitle className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
          <span>Unable to Generate AI Insights</span>
          <div className="flex items-center gap-1">
            <Button type="button" size="xs" variant="outline" onClick={onRefresh}>
              Retry
            </Button>
            <Button type="button" size="icon-xs" variant="ghost" onClick={onClose} aria-label="Dismiss error">
              <X className="size-3.5" />
            </Button>
          </div>
        </AlertTitle>
        <AlertDescription className="text-xs">{error}</AlertDescription>
      </Alert>
    );
  }

  if (!insights) return null;

  return (
    <Card className="mb-4 border-primary/20 bg-primary/5 shadow-2xs">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Sparkles className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <CardTitle className="text-sm font-semibold">AI Insights</CardTitle>
              <Badge variant="secondary" className="text-[11px]">
                {insights.scope_label}
              </Badge>
              <Badge variant="outline" className="text-[11px]">
                {insights.filter_label}
              </Badge>
            </div>
            <CardDescription className="text-[11px]">
              Generated with {insights.model} · {formatWibTimestamp(insights.generated_at)} WIB · Zero-PII aggregate
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <Button type="button" size="xs" variant="outline" onClick={() => void handleCopy()} className="gap-1">
              {copied ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </Button>
            <Button type="button" size="xs" variant="outline" onClick={onRefresh} className="gap-1">
              <RefreshCw className="size-3" />
              <span>Refresh</span>
            </Button>
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              onClick={onClose}
              aria-label="Close AI insights"
              title="Close AI insights"
            >
              <X className="size-3.5" />
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        <p className="rounded-lg border bg-card p-3 text-xs leading-relaxed text-foreground">
          {insights.executive_summary}
        </p>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-lg border bg-card p-3">
            <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-xs text-emerald-600 dark:text-emerald-400">
              <TrendingUp className="size-3.5" aria-hidden="true" />
              <span>Key Wins</span>
            </div>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              {insights.key_wins.map((item) => (
                <li key={item} className="flex gap-1.5">
                  <span className="mt-1 size-1 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-lg border bg-card p-3">
            <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-xs text-amber-600 dark:text-amber-400">
              <AlertTriangle className="size-3.5" aria-hidden="true" />
              <span>Watchouts</span>
            </div>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              {insights.watchouts.map((item) => (
                <li key={item} className="flex gap-1.5">
                  <span className="mt-1 size-1 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-lg border bg-card p-3">
            <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-xs text-blue-600 dark:text-blue-400">
              <Lightbulb className="size-3.5" aria-hidden="true" />
              <span>Recommended Actions</span>
            </div>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              {insights.recommended_actions.map((item) => (
                <li key={item} className="flex gap-1.5">
                  <span className="mt-1 size-1 shrink-0 rounded-full bg-blue-500" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {insights.sponsor_pitch_angle ? (
          <div className="flex items-start gap-2 rounded-lg border bg-card p-3 text-xs">
            <Handshake className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <span className="font-semibold text-foreground">Sponsor Pitch Angle: </span>
              <span className="text-muted-foreground">{insights.sponsor_pitch_angle}</span>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
