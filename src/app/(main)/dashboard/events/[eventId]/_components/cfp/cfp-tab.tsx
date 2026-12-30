"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  KeyRound,
  Mail,
  Megaphone,
  RefreshCw,
  Settings2,
  Star,
  Vote,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CfpJoinedSubmission, EventCfpConfig } from "@/lib/cfp/types";
import type { FirestoreEvent } from "@/lib/firestore/types";
import { getEventCfpPrivateTokenAction, listEventCfpSubmissionsAction } from "@/server/cfp-actions";

import { CfpConfigSubtab } from "./cfp-config-subtab";
import { CfpReviewWorkspace } from "./cfp-review-workspace";
import { CfpKpiSkeleton, CfpReviewWorkspaceSkeleton, CfpTableSkeleton } from "./cfp-skeletons";
import { CfpSubmissionsSubtab } from "./cfp-submissions-subtab";
import { CfpVotingSubtab } from "./cfp-voting-subtab";

interface CfpTabProps {
  eventId: string;
  event: FirestoreEvent;
  isExecutiveOrganizer: boolean;
}

export function CfpTab({ eventId, event, isExecutiveOrganizer }: CfpTabProps) {
  const [activeSubTab, setActiveSubTab] = useState<string>(isExecutiveOrganizer ? "submissions" : "review");
  const [submissions, setSubmissions] = useState<CfpJoinedSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [blindPreview, setBlindPreview] = useState<boolean>(event.cfp_config?.blind_mode ?? true);
  const [blindActive, setBlindActive] = useState<boolean>(event.cfp_config?.blind_mode ?? true);
  const [lateInviteToken, setLateInviteToken] = useState<string | null>(null);
  const [localEvent, setLocalEvent] = useState<FirestoreEvent>(event);

  useEffect(() => {
    setLocalEvent(event);
  }, [event]);

  const loadData = useCallback(
    async (opts?: { blind?: boolean }) => {
      setLoading(true);
      try {
        // Submissions subtab for Executive Organizers always needs full identity for decisions/emails
        const wantBlind =
          activeSubTab === "submissions" && isExecutiveOrganizer ? false : (opts?.blind ?? blindPreview);

        const [subRes, tokenRes] = await Promise.all([
          listEventCfpSubmissionsAction(eventId, { blindPreview: wantBlind }),
          isExecutiveOrganizer
            ? getEventCfpPrivateTokenAction(eventId)
            : Promise.resolve({ success: true, late_invite_token: null }),
        ]);

        if (subRes.success && subRes.submissions) {
          setSubmissions(subRes.submissions);
          setBlindActive(Boolean(subRes.blindActive));
        } else if (subRes.error) {
          toast.error(subRes.error);
        }

        if (tokenRes.success && tokenRes.late_invite_token !== undefined) {
          setLateInviteToken(tokenRes.late_invite_token ?? null);
        }
      } finally {
        setLoading(false);
      }
    },
    [eventId, activeSubTab, isExecutiveOrganizer, blindPreview],
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const kpis = useMemo(() => {
    const active = submissions.filter((s) => s.status !== "withdrawn");
    const underReview = active.filter((s) => s.status === "submitted" || s.status === "under_review").length;
    const accepted = active.filter((s) => s.status === "accepted").length;
    const pendingEmails = active.filter(
      (s) =>
        (s.status === "accepted" || s.status === "rejected" || s.status === "waitlisted") &&
        s.notification_status !== "sent",
    ).length;
    const showcased = active.filter((s) => s.showcase_for_voting === true).length;
    return { total: active.length, underReview, accepted, pendingEmails, showcased };
  }, [submissions]);

  const publicCfpUrl = `https://gdgjakarta.com/events/${eventId}/cfp`;
  const publicVotingUrl = `https://gdgjakarta.com/events/${eventId}/cfp/vote`;
  const lateInviteUrl = lateInviteToken ? `${publicCfpUrl}?invite=${encodeURIComponent(lateInviteToken)}` : null;

  const statusMeta = useMemo(() => {
    if (!localEvent.cfp_config?.enabled) {
      return {
        label: "Disabled",
        pillClass:
          "border-zinc-300/80 bg-zinc-100 text-zinc-700 hover:bg-zinc-200/70 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-300",
        dotClass: "bg-zinc-400 dark:bg-zinc-500",
        pulse: false,
      };
    }
    if (localEvent.cfp_config.status === "open") {
      return {
        label: "Open",
        pillClass:
          "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300",
        dotClass: "bg-emerald-500",
        pulse: true,
      };
    }
    if (localEvent.cfp_config.status === "closed") {
      return {
        label: "Closed",
        pillClass: "border-rose-500/35 bg-rose-500/10 text-rose-700 hover:bg-rose-500/20 dark:text-rose-300",
        dotClass: "bg-rose-500",
        pulse: false,
      };
    }
    return {
      label: "Draft",
      pillClass: "border-amber-500/35 bg-amber-500/12 text-amber-800 hover:bg-amber-500/20 dark:text-amber-300",
      dotClass: "bg-amber-500",
      pulse: false,
    };
  }, [localEvent.cfp_config?.enabled, localEvent.cfp_config?.status]);

  return (
    <div className="space-y-5">
      {/* Header Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-card p-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Megaphone className="size-4 text-primary" />
            <h2 className="text-base font-semibold">Call for Speakers (CFP)</h2>
            <Badge
              variant="outline"
              onClick={() => isExecutiveOrganizer && setActiveSubTab("config")}
              title={isExecutiveOrganizer ? "Click to configure CFP status" : undefined}
              className={`gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors ${statusMeta.pillClass} ${
                isExecutiveOrganizer ? "cursor-pointer" : ""
              }`}
            >
              <span className="relative flex size-2">
                {statusMeta.pulse && (
                  <span
                    className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${statusMeta.dotClass}`}
                  />
                )}
                <span className={`relative inline-flex size-2 rounded-full ${statusMeta.dotClass}`} />
              </span>
              {statusMeta.label}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Collect talk proposals, evaluate with committee reviews, and promote accepted speakers directly into the
            event lineup.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5 text-xs"
            onClick={() => {
              void navigator.clipboard.writeText(publicCfpUrl);
              toast.success("Copied public CFP link.");
            }}
          >
            <Copy className="size-3.5" />
            Copy CFP Link
          </Button>
          {isExecutiveOrganizer && lateInviteUrl && (
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5 text-xs"
              onClick={() => {
                void navigator.clipboard.writeText(lateInviteUrl);
                toast.success("Copied secret late-invite link.");
              }}
            >
              <KeyRound className="size-3.5 text-amber-600" />
              Copy Secret Invite
            </Button>
          )}
          <Button size="sm" variant="outline" className="gap-1.5 text-xs" asChild>
            <a href={`/events/${eventId}/cfp`} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-3.5" />
              Preview Page
            </a>
          </Button>
          {localEvent.cfp_config?.public_voting?.enabled && (
            <>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs"
                onClick={() => {
                  void navigator.clipboard.writeText(publicVotingUrl);
                  toast.success("Copied public voting link.");
                }}
              >
                <Copy className="size-3.5" />
                Copy Voting Link
              </Button>
              <Button size="sm" variant="outline" className="gap-1.5 text-xs" asChild>
                <a href={`/events/${eventId}/cfp/vote`} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="size-3.5" />
                  Preview Voting
                </a>
              </Button>
            </>
          )}
          <Button
            size="icon"
            variant="ghost"
            className="size-8"
            onClick={() => void loadData()}
            aria-label="Refresh CFP"
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      {loading && submissions.length === 0 ? (
        <CfpKpiSkeleton />
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card className="border-border/60">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Total Proposals</p>
              <p className="mt-1 text-2xl font-bold">{kpis.total}</p>
            </CardContent>
          </Card>
          <Card className="border-border/60">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Pending / Under Review</p>
              <p className="mt-1 text-2xl font-bold text-blue-600 dark:text-blue-400">{kpis.underReview}</p>
            </CardContent>
          </Card>
          <Card className="border-border/60">
            <CardContent className="p-4">
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <CheckCircle2 className="size-3.5 text-emerald-500" /> Accepted
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">{kpis.accepted}</p>
            </CardContent>
          </Card>
          <Card className="border-border/60">
            <CardContent className="p-4">
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <Mail className="size-3.5 text-amber-500" /> Pending Decision Emails
              </p>
              <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">{kpis.pendingEmails}</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Sub-Tabs (Core Team sees Review only; Executive Organizers see Submissions, Review, Community Voting, Config) */}
      <Tabs value={activeSubTab} onValueChange={setActiveSubTab} className="space-y-4">
        <div className="w-full max-w-full overflow-x-auto scrollbar-none tabs-scroll-fade pb-1">
          <TabsList className="inline-flex h-9 w-max items-center justify-start gap-1 rounded-lg bg-muted p-1 text-muted-foreground group-data-horizontal/tabs:h-9">
            {isExecutiveOrganizer && (
              <TabsTrigger value="submissions" className="flex-none shrink-0 gap-1.5 px-3 py-1.5 text-xs sm:text-sm">
                <ClipboardCheck className="size-4" />
                Submissions
                <Badge variant="secondary" className="ml-0.5 h-4 px-1.5 text-[10px]">
                  {kpis.total}
                </Badge>
              </TabsTrigger>
            )}
            <TabsTrigger value="review" className="flex-none shrink-0 gap-1.5 px-3 py-1.5 text-xs sm:text-sm">
              <Star className="size-4" />
              Review Workspace
            </TabsTrigger>
            {isExecutiveOrganizer && (
              <TabsTrigger value="voting" className="flex-none shrink-0 gap-1.5 px-3 py-1.5 text-xs sm:text-sm">
                <Vote className="size-4" />
                Community Voting
                {kpis.showcased > 0 && (
                  <Badge variant="secondary" className="ml-0.5 h-4 px-1.5 text-[10px]">
                    {kpis.showcased}
                  </Badge>
                )}
              </TabsTrigger>
            )}
            {isExecutiveOrganizer && (
              <TabsTrigger value="config" className="flex-none shrink-0 gap-1.5 px-3 py-1.5 text-xs sm:text-sm">
                <Settings2 className="size-4" />
                Config
              </TabsTrigger>
            )}
          </TabsList>
        </div>

        {isExecutiveOrganizer && (
          <TabsContent value="submissions">
            {loading && submissions.length === 0 ? (
              <CfpTableSkeleton />
            ) : (
              <CfpSubmissionsSubtab event={localEvent} submissions={submissions} onRefresh={() => void loadData()} />
            )}
          </TabsContent>
        )}

        <TabsContent value="review">
          {loading && submissions.length === 0 ? (
            <CfpReviewWorkspaceSkeleton />
          ) : (
            <CfpReviewWorkspace
              submissions={submissions}
              blindActive={blindActive}
              blindEnforcedByConfig={localEvent.cfp_config?.blind_mode === true}
              isExecutiveOrganizer={isExecutiveOrganizer}
              onToggleBlindPreview={(next) => {
                setBlindPreview(next);
                void loadData({ blind: next });
              }}
              onReviewSaved={() => void loadData()}
            />
          )}
        </TabsContent>

        {isExecutiveOrganizer && (
          <TabsContent value="voting">
            <CfpVotingSubtab event={localEvent} onRefreshSubmissions={() => void loadData()} />
          </TabsContent>
        )}

        {isExecutiveOrganizer && (
          <TabsContent value="config">
            <CfpConfigSubtab
              event={localEvent}
              lateInviteToken={lateInviteToken}
              onConfigSaved={(nextConfig: EventCfpConfig) => {
                setLocalEvent((prev) => ({ ...prev, cfp_config: nextConfig }));
                setBlindPreview(nextConfig.blind_mode);
              }}
              onLateInviteTokenChanged={(tok) => setLateInviteToken(tok)}
            />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
