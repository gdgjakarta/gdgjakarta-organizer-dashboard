"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  PauseCircle,
  RefreshCw,
  RotateCcw,
  Send,
  Unlink,
} from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import {
  type BulkEmailCampaignStatus,
  fetchBulkEmailBudgetAction,
  fetchBulkEmailCampaignStatusAction,
  retryBulkEmailCampaignAction,
  unbindBulkEmailCampaignEventAction,
} from "../_actions/bulk-email-status";
import {
  type BulkEmailDailyBudget,
  dailyBudgetsRemaining,
  dailyBudgetUsedPercent,
  isDailyCapReached,
} from "../_lib/bulk-email-budget";

const POLL_INTERVAL_MS = 30_000;
const ACTIVE_STATUSES = new Set(["queued", "sending"]);

type FoundCampaign = Extract<BulkEmailCampaignStatus, { found: true }>;

function formatTimestamp(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-GB", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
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

export function BulkEmailCampaignProgress({
  campaignId,
  eventId,
  onDismiss,
  onEventUnbound,
}: {
  campaignId: string;
  /** Bevy event currently bound to the campaign; empty when the campaign has none. */
  eventId?: string;
  onDismiss?: () => void;
  onEventUnbound?: () => void;
}) {
  const [campaign, setCampaign] = useState<FoundCampaign | null>(null);
  const [budget, setBudget] = useState<BulkEmailDailyBudget | null>(null);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [boundEventId, setBoundEventId] = useState(eventId ?? "");
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isUnbinding, setIsUnbinding] = useState(false);
  const [confirmUnbindOpen, setConfirmUnbindOpen] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [confirmRetryOpen, setConfirmRetryOpen] = useState(false);
  // Stops the 30s poll once a campaign settles, and restarts it when a retry pushes it back to `queued`.
  const [isPolling, setIsPolling] = useState(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setBoundEventId(eventId ?? "");
  }, [eventId]);

  const load = useCallback(
    async (manual: boolean) => {
      if (manual) setIsRefreshing(true);
      // The budget is decorative: when that read fails the panel still shows progress, just without
      // the daily-cap explanation.
      const [res, budgetRes] = await Promise.all([
        fetchBulkEmailCampaignStatusAction(campaignId),
        fetchBulkEmailBudgetAction(),
      ]);
      if (manual) setIsRefreshing(false);
      setIsLoading(false);

      setBudget(budgetRes.success ? budgetRes.budget : null);
      setBudgetError(budgetRes.success ? null : budgetRes.error);

      if (!res.success) {
        setError(res.error);
        return null;
      }
      setError(null);
      if (!res.status.found) {
        setNotFound(true);
        setCampaign(null);
        return null;
      }
      setNotFound(false);
      setCampaign(res.status);
      return res.status;
    },
    [campaignId],
  );

  useEffect(() => {
    if (!isPolling) return;
    let cancelled = false;

    const tick = async () => {
      const next = await load(false);
      if (cancelled) return;
      if (next && ACTIVE_STATUSES.has(next.status)) {
        timerRef.current = setTimeout(tick, POLL_INTERVAL_MS);
      } else {
        setIsPolling(false);
      }
    };

    void tick();

    return () => {
      cancelled = true;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [load, isPolling]);

  const handleUnbindEvent = useCallback(async () => {
    setIsUnbinding(true);
    const res = await unbindBulkEmailCampaignEventAction(campaignId);
    setIsUnbinding(false);

    if (!res.success) {
      toast.error("Could not detach the event", { description: res.error });
      return;
    }

    setConfirmUnbindOpen(false);
    setBoundEventId("");
    toast.success("Event detached", {
      description:
        "The campaign keeps its content and queue. Recipients not yet sent will see an empty [[EventId]] value.",
    });
    onEventUnbound?.();
  }, [campaignId, onEventUnbound]);

  const handleRetryFailed = useCallback(async () => {
    setIsRetrying(true);
    const res = await retryBulkEmailCampaignAction(campaignId);
    setIsRetrying(false);

    if (!res.success) {
      toast.error("Could not queue the retry", { description: res.error });
      return;
    }

    setConfirmRetryOpen(false);
    setIsPolling(true);
    // Optimistic: the poll below confirms it, but this hides the button immediately so a second
    // click cannot race the queue reset and get a 409 toast.
    setCampaign((prev) =>
      prev ? { ...prev, failed: 0, queued: prev.queued + prev.failed, status: "queued", completedAt: null } : prev,
    );
    toast.success("Retry queued", {
      description:
        "Failed recipients are pending again. The worker resends them over its next runs, inside the daily relay budget.",
    });
  }, [campaignId]);

  if (isLoading && !campaign) {
    return (
      <Card className="shadow-xs" aria-busy="true" aria-label="Loading campaign progress">
        <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
          <Skeleton className="h-5 w-20 rounded-full" />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-3 w-8" />
            </div>
            <Skeleton className="h-2 w-full rounded-full" />
          </div>
          <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-3 sm:gap-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex flex-col gap-2 rounded-md border p-3">
                <Skeleton className="h-3 w-12" />
                <Skeleton className="h-5 w-10" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (notFound) {
    return (
      <Alert>
        <AlertTitle>Campaign not found</AlertTitle>
        <AlertDescription>
          No queue record exists for <code className="font-mono text-xs">{campaignId}</code> yet. It can take a few
          seconds after sending.
        </AlertDescription>
      </Alert>
    );
  }

  if (error && !campaign) {
    return (
      <Alert variant="destructive">
        <AlertTriangle className="size-4" />
        <AlertTitle>Could not load campaign progress</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }

  if (!campaign) return null;

  const isActive = ACTIVE_STATUSES.has(campaign.status);
  // `paused_until` is only written by the worker and is never cleared, so a retried campaign would
  // otherwise keep claiming a quota pause that expired days ago.
  const pauseExpiresAt = campaign.pausedUntil ? new Date(campaign.pausedUntil).getTime() : 0;
  const isPaused = isActive && pauseExpiresAt > Date.now();
  const dailyCapReached = isActive && isDailyCapReached(budget);
  const badge = statusBadge(campaign.status, dailyCapReached);
  const BadgeIcon = badge.icon;
  const displayTitle =
    (boundEventId ? campaign.eventTitle : campaign.subject) || campaign.subject || "Bulk email campaign";
  const total = campaign.totalRecipients || campaign.sent + campaign.queued + campaign.failed;
  const done = campaign.sent + campaign.failed;
  const percent = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const budgetPercent = dailyBudgetUsedPercent(budget);
  const budgetsNeeded = dailyBudgetsRemaining(campaign.queued, budget);
  // The retry webhook only accepts a completed campaign; a stuck/frozen queue keeps its failures visible instead.
  const canRetryFailed = campaign.status === "completed" && campaign.failed > 0;

  let footerNote: string | null = null;
  if (campaign.completedAt) {
    footerNote = `Completed ${formatTimestamp(campaign.completedAt)}`;
  } else if (dailyCapReached) {
    footerNote = `Waiting for the 24-hour budget · checked every ${POLL_INTERVAL_MS / 1000} seconds`;
  } else if (isActive) {
    footerNote = `Updates every ${POLL_INTERVAL_MS / 1000} seconds while sending`;
  }

  return (
    <Card className="shadow-xs">
      <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <CardTitle className="flex min-w-0 items-center gap-2 text-base">
            <Mail className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{displayTitle}</span>
          </CardTitle>
          <CardDescription className="truncate text-xs">{campaign.subject}</CardDescription>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Badge variant="outline" className={cn("gap-1 border-transparent font-semibold text-xs", badge.className)}>
            {isActive && !dailyCapReached ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <BadgeIcon className="size-3" />
            )}
            {badge.label}
          </Badge>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label="Refresh campaign progress"
            onClick={() => void load(true)}
            disabled={isRefreshing}
          >
            <RefreshCw className={cn("size-4", isRefreshing && "animate-spin")} />
          </Button>
          {onDismiss ? (
            <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" onClick={onDismiss}>
              Dismiss
            </Button>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">
              {done.toLocaleString()} of {total.toLocaleString()} processed
            </span>
            <span className="font-semibold tabular-nums">{percent}%</span>
          </div>
          <Progress value={percent} className="h-2" aria-label="Campaign progress" />
        </div>

        <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-3 sm:gap-3">
          <div className="min-w-0 rounded-md border p-2.5 sm:p-3">
            <p className="text-muted-foreground text-xs">Queued</p>
            <p className="font-semibold text-base tabular-nums sm:text-lg">{campaign.queued.toLocaleString()}</p>
          </div>
          <div className="min-w-0 rounded-md border p-2.5 sm:p-3">
            <p className="text-muted-foreground text-xs">Sent</p>
            <p className="font-semibold text-base text-emerald-600 tabular-nums sm:text-lg dark:text-emerald-400">
              {campaign.sent.toLocaleString()}
            </p>
          </div>
          <div className="min-w-0 rounded-md border p-2.5 sm:p-3">
            <p className="text-muted-foreground text-xs">Failed</p>
            <p className={cn("font-semibold text-base tabular-nums sm:text-lg", campaign.failed > 0 && "text-destructive")}>
              {campaign.failed.toLocaleString()}
            </p>
          </div>
        </div>

        {isActive && budget ? (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
              <span className="text-muted-foreground">Daily relay budget (rolling 24h)</span>
              <span
                className={cn(
                  "font-semibold tabular-nums",
                  dailyCapReached ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground",
                )}
              >
                {budget.sentLast24h.toLocaleString()} / {budget.dailyCap.toLocaleString()} used
              </span>
            </div>
            <Progress
              value={budgetPercent}
              className={cn("h-1.5", dailyCapReached && "[&>[data-slot=progress-indicator]]:bg-amber-500")}
              aria-label="Daily relay budget used"
            />
          </div>
        ) : null}

        {isActive && !budget && budgetError ? (
          <p className="text-muted-foreground text-xs">
            Daily relay budget unavailable ({budgetError}). A campaign that stops at exactly 9,000 sent is paused by the
            24-hour limit, not by an error.
          </p>
        ) : null}

        {dailyCapReached && budget ? (
          <Alert className="border-amber-500/30 bg-amber-500/10">
            <PauseCircle className="size-4" />
            <AlertTitle>Paused by the 24-hour email limit</AlertTitle>
            <AlertDescription>
              <p>
                The relay allows {budget.dailyCap.toLocaleString()} blast recipients per rolling 24 hours and that
                budget is fully used right now. About 1,000 more are held back for tickets, OTPs and receipts.
              </p>
              <p>
                {budget.nextBudgetReleaseAt
                  ? `Sending resumes on its own around ${formatTimestamp(budget.nextBudgetReleaseAt)}, then keeps going at roughly the rate capacity frees up.`
                  : "Sending resumes on its own as soon as the 24-hour window frees capacity."}
              </p>
              <p>
                {campaign.queued.toLocaleString()} recipients are still queued and nothing is lost.
                {budgetsNeeded
                  ? ` Finishing the queue needs about ${budgetsNeeded} more daily budget${budgetsNeeded === 1 ? "" : "s"}.`
                  : ""}
              </p>
            </AlertDescription>
          </Alert>
        ) : null}

        {isPaused && !dailyCapReached ? (
          <Alert>
            <Clock className="size-4" />
            <AlertTitle>Paused by the SMTP daily quota</AlertTitle>
            <AlertDescription>
              Sending resumes after {formatTimestamp(campaign.pausedUntil)}. Remaining recipients stay queued and are
              not lost.
            </AlertDescription>
          </Alert>
        ) : null}

        {campaign.lastError && !isPaused && !dailyCapReached ? (
          <p className="text-muted-foreground text-xs">
            Last relay error: <span className="break-all font-mono">{campaign.lastError}</span>
          </p>
        ) : null}

        {campaign.failures.length > 0 ? (
          <div className="space-y-2">
            <p className="font-semibold text-xs">Recent failures</p>
            <ul className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2 text-xs">
              {campaign.failures.map((f) => (
                <li key={`${f.email}-${f.error}`} className="flex flex-col gap-0.5">
                  <span className="truncate font-medium">{f.email}</span>
                  <span className="truncate text-muted-foreground">{f.error || "No error message"}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground text-xs">
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="break-all">
              Campaign <span className="font-mono">{campaign.campaignId}</span>
            </span>
            <span aria-hidden="true">·</span>
            {boundEventId ? (
              <>
                <span className="break-all">
                  Event <span className="font-mono">{boundEventId}</span>
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 px-2 text-xs"
                  onClick={() => setConfirmUnbindOpen(true)}
                  disabled={isUnbinding}
                >
                  <Unlink className="size-3" />
                  Detach event
                </Button>
              </>
            ) : (
              <span>No event bound</span>
            )}
            {canRetryFailed ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => setConfirmRetryOpen(true)}
                disabled={isRetrying || isUnbinding}
              >
                {isRetrying ? <Loader2 className="size-3 animate-spin" /> : <RotateCcw className="size-3" />}
                Retry failed ({campaign.failed.toLocaleString()})
              </Button>
            ) : null}
          </span>
          <span>{footerNote}</span>
        </div>
      </CardContent>

      <AlertDialog open={confirmUnbindOpen} onOpenChange={(next) => !isUnbinding && setConfirmUnbindOpen(next)}>
        <AlertDialogContent className="data-[size=default]:max-w-[calc(100vw-1.5rem)] sm:max-w-lg data-[size=default]:sm:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-amber-500/10 text-amber-600 dark:text-amber-500">
              <Unlink />
            </AlertDialogMedia>
            <AlertDialogTitle>Detach this campaign from its event?</AlertDialogTitle>
            <AlertDialogDescription className="space-y-2.5 pt-1 text-left text-sm">
              <span className="block text-foreground">
                The campaign keeps its subject, body, audience, and queue state. Only the event link is cleared.
              </span>
              <span className="block text-muted-foreground text-xs leading-relaxed">
                Email content does not read event data except the <span className="font-mono">[[EventId]]</span> token.
                Recipients still waiting in the queue will render that token as empty, and emails already sent are
                untouched.
              </span>
              {isActive ? (
                <span className="block rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-800 text-xs leading-relaxed dark:text-amber-300">
                  This campaign is still {campaign.status}. Recipients already processed keep the event ID they were
                  sent with, so the campaign becomes mixed.
                </span>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialogCancel disabled={isUnbinding}>Cancel</AlertDialogCancel>
            <Button type="button" disabled={isUnbinding} onClick={() => void handleUnbindEvent()}>
              {isUnbinding ? <Loader2 className="size-3.5 animate-spin" /> : <Unlink className="size-3.5" />}
              Detach event
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmRetryOpen} onOpenChange={(next) => !isRetrying && setConfirmRetryOpen(next)}>
        <AlertDialogContent className="data-[size=default]:max-w-[calc(100vw-1.5rem)] sm:max-w-lg data-[size=default]:sm:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <RotateCcw />
            </AlertDialogMedia>
            <AlertDialogTitle>
              Retry {campaign.failed.toLocaleString()} failed recipient{campaign.failed === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-2.5 pt-1 text-left text-sm">
              <span className="block text-foreground">
                Every failed row goes back to pending and the campaign returns to the queue.
              </span>
              <span className="block text-muted-foreground text-xs leading-relaxed">
                Nobody who already received this email is sent it again. The throttled worker resends the retried rows
                in its next runs — about 10 at a time, every 15 minutes, inside the 9,000 per 24-hour relay budget — so
                a large backlog takes a while to clear.
              </span>
              {budget && isDailyCapReached(budget) ? (
                <span className="block rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-800 text-xs leading-relaxed dark:text-amber-300">
                  The daily relay budget is already used, so sending starts once
                  {budget.nextBudgetReleaseAt
                    ? ` about ${formatTimestamp(budget.nextBudgetReleaseAt)}`
                    : " the 24-hour window frees up"}
                  . The retry itself is still recorded now.
                </span>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialogCancel disabled={isRetrying}>Cancel</AlertDialogCancel>
            <Button type="button" disabled={isRetrying} onClick={() => void handleRetryFailed()}>
              {isRetrying ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />}
              Retry failed
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
