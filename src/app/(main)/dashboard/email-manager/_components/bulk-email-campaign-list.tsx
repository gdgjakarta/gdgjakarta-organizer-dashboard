"use client";

import { useCallback, useEffect, useState } from "react";

import { AlertTriangle, CheckCircle2, Clock, Mail, PauseCircle, RefreshCw, Send } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import {
  type BulkEmailCampaignSummary,
  fetchBulkEmailBudgetAction,
  fetchBulkEmailCampaignListAction,
} from "../_actions/bulk-email-status";
import { type BulkEmailDailyBudget, dailyBudgetUsedPercent, isDailyCapReached } from "../_lib/bulk-email-budget";
import { AUDIENCE_OPTIONS } from "../_types/audience";
import { BulkEmailCampaignProgress } from "./bulk-email-campaign-progress";

function audienceDisplayLabel(audienceLabel: string): string {
  if (!audienceLabel) return "Custom list";
  const match = AUDIENCE_OPTIONS.find((option) => option.id === audienceLabel);
  return match?.label ?? audienceLabel.replace(/_/g, " ");
}

function formatTimestamp(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-GB", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
}

/**
 * Campaigns with no event are labelled by their subject, the same way the ingest stores a
 * no-event campaign's title. Campaigns bound to an event keep the event title.
 */
function campaignDisplayTitle(campaign: BulkEmailCampaignSummary): string {
  if (campaign.eventId) return campaign.eventTitle || campaign.subject || "Bulk email campaign";
  return campaign.subject || campaign.eventTitle || "Bulk email campaign";
}

function statusBadge(status: string, dailyCapReached = false) {
  if (dailyCapReached) {
    return {
      label: "Daily cap reached",
      className: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
      icon: PauseCircle,
    };
  }
  switch (status) {
    case "queued":
      return { label: "Queued", className: "bg-muted text-muted-foreground", icon: Clock };
    case "sending":
      return { label: "Sending", className: "bg-blue-500/15 text-blue-700 dark:text-blue-300", icon: Send };
    case "completed":
      return {
        label: "Completed",
        className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
        icon: CheckCircle2,
      };
    default:
      return { label: status, className: "bg-muted text-muted-foreground", icon: Mail };
  }
}

export function BulkEmailCampaignList() {
  const [campaigns, setCampaigns] = useState<BulkEmailCampaignSummary[] | null>(null);
  const [budget, setBudget] = useState<BulkEmailDailyBudget | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsRefreshing(true);
    const [res, budgetRes] = await Promise.all([fetchBulkEmailCampaignListAction(), fetchBulkEmailBudgetAction()]);
    setIsRefreshing(false);
    setBudget(budgetRes.success ? budgetRes.budget : null);
    if (!res.success) {
      setError(res.error);
      return;
    }
    setError(null);
    setCampaigns(res.campaigns);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (selectedId) {
    const selectedCampaign = campaigns?.find((c) => c.campaignId === selectedId);
    return (
      <div className="space-y-4">
        <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" onClick={() => setSelectedId(null)}>
          ← Back to all campaigns
        </Button>
        <BulkEmailCampaignProgress
          campaignId={selectedId}
          eventId={selectedCampaign?.eventId}
          onEventUnbound={() => {
            setCampaigns((prev) =>
              prev ? prev.map((c) => (c.campaignId === selectedId ? { ...c, eventId: "" } : c)) : prev,
            );
          }}
        />
      </div>
    );
  }

  return (
    <Card className="shadow-xs">
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div className="flex min-w-0 flex-col gap-1">
          <CardTitle className="text-base">Bulk email campaigns</CardTitle>
          <CardDescription className="text-xs">
            Newest first. Select a campaign to see its queue, sent and failed counts, and worker state.
          </CardDescription>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 shrink-0"
          aria-label="Refresh campaigns"
          onClick={() => void load()}
          disabled={isRefreshing}
        >
          <RefreshCw className={cn("size-4", isRefreshing && "animate-spin")} />
        </Button>
      </CardHeader>

      <CardContent className="space-y-2">
        {error ? (
          <Alert variant="destructive">
            <AlertTriangle className="size-4" />
            <AlertTitle>Could not load campaigns</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {!error && campaigns === null ? (
          <div className="space-y-2" role="status" aria-busy="true" aria-label="Loading campaigns">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex flex-col gap-3 rounded-md border p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <Skeleton className="h-4 w-2/5" />
                    <Skeleton className="h-3 w-3/5" />
                  </div>
                  <Skeleton className="h-5 w-20 rounded-full" />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-5 w-28 rounded-full" />
                  <Skeleton className="h-3 w-36" />
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {campaigns !== null && campaigns.length === 0 ? (
          <p className="py-10 text-center text-muted-foreground text-sm">No bulk campaigns have been sent yet.</p>
        ) : null}

        {campaigns?.map((c) => {
          const isActiveCampaign = c.status === "queued" || c.status === "sending";
          const dailyCapReached = isActiveCampaign && isDailyCapReached(budget);
          const badge = statusBadge(c.status, dailyCapReached);
          const BadgeIcon = badge.icon;
          const isPaused =
            isActiveCampaign && Boolean(c.pausedUntil) && new Date(c.pausedUntil as string).getTime() > Date.now();

          let pauseNote: string | null = null;
          if (dailyCapReached) {
            const resumeSuffix = budget?.nextBudgetReleaseAt
              ? ` · resumes ${formatTimestamp(budget.nextBudgetReleaseAt)}`
              : "";
            pauseNote = `Paused by the 24h cap${resumeSuffix}`;
          } else if (isPaused) {
            pauseNote = "Paused by SMTP quota";
          }
          return (
            <button
              key={c.campaignId}
              type="button"
              onClick={() => setSelectedId(c.campaignId)}
              className="flex w-full flex-col gap-2 rounded-md border p-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex flex-col items-start justify-between gap-2 sm:flex-row sm:gap-3">
                <div className="w-full min-w-0">
                  <p className="truncate font-medium text-sm">{campaignDisplayTitle(c)}</p>
                  <p className="truncate text-muted-foreground text-xs">{c.subject}</p>
                </div>
                <Badge
                  variant="outline"
                  className={cn("shrink-0 gap-1 border-transparent font-semibold text-xs", badge.className)}
                >
                  <BadgeIcon className="size-3" />
                  {badge.label}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground text-xs">
                <span>{c.totalRecipients.toLocaleString()} recipients</span>
                <Badge variant="secondary" className="font-medium text-[11px]">
                  {audienceDisplayLabel(c.audienceLabel)}
                </Badge>
                <span>Created {formatTimestamp(c.createdAt)}</span>
                {pauseNote ? <span className="text-amber-600 dark:text-amber-400">{pauseNote}</span> : null}
                {c.completedAt ? <span>Completed {formatTimestamp(c.completedAt)}</span> : null}
              </div>
            </button>
          );
        })}

        {budget ? (
          <div className="space-y-1.5 border-t pt-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
              <span className="text-muted-foreground">Daily relay budget (rolling 24h)</span>
              <span
                className={cn(
                  "font-semibold tabular-nums",
                  isDailyCapReached(budget) ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground",
                )}
              >
                {budget.sentLast24h.toLocaleString()} / {budget.dailyCap.toLocaleString()} used
                {isDailyCapReached(budget) && budget.nextBudgetReleaseAt
                  ? ` · resumes ${formatTimestamp(budget.nextBudgetReleaseAt)}`
                  : ""}
              </span>
            </div>
            <Progress
              value={dailyBudgetUsedPercent(budget)}
              className={cn("h-1.5", isDailyCapReached(budget) && "[&>[data-slot=progress-indicator]]:bg-amber-500")}
              aria-label="Daily relay budget used"
            />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
