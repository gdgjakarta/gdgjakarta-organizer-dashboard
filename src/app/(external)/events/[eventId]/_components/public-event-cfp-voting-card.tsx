"use client";

import { useMemo } from "react";

import Link from "next/link";

import { ArrowRight, CalendarClock, Clock, Lock, Vote } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { EventCfpConfig } from "@/lib/cfp/types";
import { isCfpVotingWindowOpen } from "@/lib/cfp/validation";
import { cn } from "@/lib/utils";

interface PublicEventCfpVotingCardProps {
  eventId: string;
  cfpConfig?: Omit<EventCfpConfig, "late_invite_token_hash"> | null;
  showSchedule?: boolean;
}

function formatWibDateTime(iso?: string | null): string {
  if (!iso) return "";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  const formatted = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).format(new Date(parsed));
  return `${formatted} WIB`;
}

export function PublicEventCfpVotingCard({ eventId, cfpConfig, showSchedule = true }: PublicEventCfpVotingCardProps) {
  const votingWindow = useMemo(() => isCfpVotingWindowOpen(cfpConfig), [cfpConfig]);

  if (
    !cfpConfig?.enabled ||
    votingWindow.state === "disabled" ||
    votingWindow.state === "draft" ||
    !votingWindow.canViewShowcase
  ) {
    return null;
  }

  const pv = cfpConfig.public_voting;

  const statusBadge =
    votingWindow.state === "open"
      ? {
          label: "Voting Open",
          icon: Vote,
          className: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
        }
      : votingWindow.state === "upcoming"
        ? {
            label: "Opening Soon",
            icon: Clock,
            className: "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300",
          }
        : {
            label: "Results Live",
            icon: Lock,
            className: "border-border bg-muted text-muted-foreground",
          };

  const StatusIcon = statusBadge.icon;

  const ctaLabel =
    votingWindow.state === "open"
      ? "Vote on Proposals"
      : votingWindow.state === "upcoming"
        ? "Preview Showcase"
        : "View Voting Results";

  const introText = pv?.intro_text?.trim();

  return (
    <Card className="border-primary/25 bg-linear-to-br from-primary/5 via-card to-card shadow-xs">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-start gap-2 sm:items-center">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Vote className="size-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <CardTitle className="break-words text-base">Community Proposal Voting</CardTitle>
              <CardDescription className="break-words text-xs">
                {pv?.headline?.trim() || "Vote on curated talk proposals for GDG Jakarta"}
              </CardDescription>
            </div>
          </div>

          <Badge variant="outline" className={cn("shrink-0 gap-1 text-xs", statusBadge.className)}>
            <StatusIcon className="size-3" aria-hidden="true" />
            {statusBadge.label}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {introText && <p className="line-clamp-2 break-words text-muted-foreground text-xs leading-relaxed">{introText}</p>}

        <div
          className={cn(
            "flex flex-col gap-3 border-border/50 border-t pt-3 sm:flex-row sm:items-center",
            showSchedule ? "sm:justify-between" : "sm:justify-end",
          )}
        >
          {showSchedule && (
            <div className="flex flex-wrap items-center gap-3 text-muted-foreground text-xs">
              {votingWindow.state === "upcoming" && pv?.open_at && (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClock className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                  Opens {formatWibDateTime(pv.open_at)}
                </span>
              )}
              {votingWindow.state !== "upcoming" && pv?.close_at && (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClock className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                  {votingWindow.canVote ? "Closes:" : "Closed:"} {formatWibDateTime(pv.close_at)}
                </span>
              )}
              {!pv?.close_at && !pv?.open_at && (
                <span>1 anonymous vote per Google account. Share feedback on talk outlines.</span>
              )}
            </div>
          )}

          <Button
            asChild
            size="sm"
            variant={votingWindow.canVote ? "default" : "outline"}
            className="max-w-full gap-1.5 self-start sm:self-auto"
          >
            <Link href={`/events/${eventId}/cfp/vote`}>
              {ctaLabel}
              <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
