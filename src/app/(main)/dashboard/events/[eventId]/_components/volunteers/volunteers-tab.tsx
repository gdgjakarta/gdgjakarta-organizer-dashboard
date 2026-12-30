"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  Award,
  CheckCircle2,
  ClipboardList,
  Copy,
  ExternalLink,
  HeartHandshake,
  Mail,
  RefreshCw,
  Settings2,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { FirestoreEvent } from "@/lib/firestore/types";
import { createDefaultVolunteerConfig } from "@/lib/volunteers/defaults";
import type {
  EventVolunteerConfig,
  EventVolunteerPrivateConfig,
  VolunteerCohortShortlist,
  VolunteerJoinedApplication,
  VolunteerRoleQuotaStat,
} from "@/lib/volunteers/types";
import { getOrganizerVolunteerConfigAction, listEventVolunteerApplicationsAction } from "@/server/volunteer-actions";

import { VolunteerAppreciationPanel } from "./volunteer-appreciation-panel";
import { VolunteerConfigPanel } from "./volunteer-config-panel";
import { VolunteerCurationPanel } from "./volunteer-curation-panel";

interface VolunteersTabProps {
  eventId: string;
  event: FirestoreEvent;
}

function VolunteersLoadingSkeleton() {
  return (
    <div role="status" className="space-y-4" aria-busy="true" aria-label="Loading volunteer dashboard">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className="border-border/60">
            <CardContent className="space-y-2 p-4">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-7 w-14" />
              <Skeleton className="h-3 w-32" />
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="rounded-xl border border-border/60">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-border/50 px-4 py-3.5 last:border-b-0">
            <Skeleton className="size-8 rounded-full" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-4 w-56" />
              <Skeleton className="h-3 w-40" />
            </div>
            <Skeleton className="h-5 w-24 rounded-full" />
            <Skeleton className="h-5 w-16 rounded-full" />
            <Skeleton className="h-8 w-20 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function VolunteersTab({ eventId, event }: VolunteersTabProps) {
  const [activeSubTab, setActiveSubTab] = useState<"curation" | "config" | "appreciation">("curation");
  const [applications, setApplications] = useState<VolunteerJoinedApplication[]>([]);
  const [roleStats, setRoleStats] = useState<VolunteerRoleQuotaStat[]>([]);
  const [shortlist, setShortlist] = useState<VolunteerCohortShortlist | null>(null);
  const [publicConfig, setPublicConfig] = useState<EventVolunteerConfig>(
    () => event.volunteer_config ?? createDefaultVolunteerConfig(event.title),
  );
  const [privateConfig, setPrivateConfig] = useState<EventVolunteerPrivateConfig>(() => ({
    event_id: eventId,
    whatsapp_group_link: "",
    role_whatsapp_links: {},
    reply_contact_email: "info@gdgjakarta.org",
    late_invite_token: null,
    updated_at: new Date().toISOString(),
  }));
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const [appsRes, cfgRes] = await Promise.all([
          listEventVolunteerApplicationsAction(eventId),
          getOrganizerVolunteerConfigAction(eventId),
        ]);

        if (appsRes.success) {
          setApplications(appsRes.applications);
          setRoleStats(appsRes.roleStats);
          setShortlist(appsRes.shortlist);
        } else if (appsRes.error) {
          toast.error(appsRes.error);
        }

        if (cfgRes.success && cfgRes.publicConfig) {
          setPublicConfig(cfgRes.publicConfig);
          if (cfgRes.privateConfig) {
            setPrivateConfig(cfgRes.privateConfig);
          }
        } else if (cfgRes.error) {
          toast.error(cfgRes.error);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [eventId],
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const kpis = useMemo(() => {
    const active = applications.filter((a) => a.status !== "cancelled" && a.status !== "withdrawn");
    const pendingReview = active.filter((a) => a.status === "submitted" || a.status === "shortlisted").length;
    const approved = active.filter((a) => a.status === "approved").length;
    const pendingEmails = active.filter(
      (a) => (a.status === "approved" || a.status === "rejected") && a.notification_status !== "sent",
    ).length;
    return { total: active.length, pendingReview, approved, pendingEmails };
  }, [applications]);

  const publicVolunteerUrl = `https://gdgjakarta.com/events/${eventId}/volunteer`;

  const statusMeta = useMemo(() => {
    if (!publicConfig.enabled) {
      return {
        label: "Disabled",
        pillClass:
          "border-zinc-300/80 bg-zinc-100 text-zinc-700 hover:bg-zinc-200/70 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-300",
        dotClass: "bg-zinc-400 dark:bg-zinc-500",
        pulse: false,
      };
    }
    if (publicConfig.status === "open") {
      return {
        label: "Open",
        pillClass:
          "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300",
        dotClass: "bg-emerald-500",
        pulse: true,
      };
    }
    if (publicConfig.status === "closed") {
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
  }, [publicConfig.enabled, publicConfig.status]);

  return (
    <div className="space-y-5">
      {/* Header Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-card p-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <HeartHandshake className="size-4 text-primary" />
            <h2 className="text-base font-semibold">Call for Volunteers</h2>
            <Badge
              variant="outline"
              onClick={() => setActiveSubTab("config")}
              title="Click to configure volunteer recruitment"
              className={`cursor-pointer gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors ${statusMeta.pillClass}`}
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
            Curate volunteer crew applications, assign event roles, run AI evaluations, and dispatch WhatsApp onboarding
            emails.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs"
            onClick={() => {
              void navigator.clipboard.writeText(publicVolunteerUrl);
              toast.success("Copied public volunteer application URL.");
            }}
          >
            <Copy className="size-3.5" />
            Copy Volunteer URL
          </Button>
          <Button type="button" variant="outline" size="sm" className="gap-1.5 text-xs" asChild>
            <a href={publicVolunteerUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-3.5" />
              Public Page
            </a>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-1.5 text-xs"
            onClick={() => void loadData(true)}
            disabled={loading || refreshing}
          >
            <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* KPI Row */}
      {loading ? (
        <VolunteersLoadingSkeleton />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="border-border/60">
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Active Applications</span>
                  <Users className="size-3.5 text-primary" />
                </div>
                <p className="mt-1 text-2xl font-bold">{kpis.total}</p>
                <p className="text-[11px] text-muted-foreground">Excludes cancelled &amp; withdrawn</p>
              </CardContent>
            </Card>
            <Card className="border-border/60">
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Pending Review</span>
                  <ClipboardList className="size-3.5 text-amber-500" />
                </div>
                <p className="mt-1 text-2xl font-bold">{kpis.pendingReview}</p>
                <p className="text-[11px] text-muted-foreground">Submitted or shortlisted</p>
              </CardContent>
            </Card>
            <Card className="border-border/60">
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Approved Crew</span>
                  <CheckCircle2 className="size-3.5 text-emerald-500" />
                </div>
                <p className="mt-1 text-2xl font-bold">{kpis.approved}</p>
                <p className="text-[11px] text-muted-foreground">Confirmed event volunteers</p>
              </CardContent>
            </Card>
            <Card className="border-border/60">
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Pending Emails</span>
                  <Mail className="size-3.5 text-blue-500" />
                </div>
                <p className="mt-1 text-2xl font-bold">{kpis.pendingEmails}</p>
                <p className="text-[11px] text-muted-foreground">Approved/rejected not yet emailed</p>
              </CardContent>
            </Card>
          </div>

          <Tabs
            value={activeSubTab}
            onValueChange={(v) => setActiveSubTab(v as "curation" | "config" | "appreciation")}
            className="space-y-4"
          >
            <div className="w-full max-w-full overflow-x-auto scrollbar-none tabs-scroll-fade pb-1">
              <TabsList className="inline-flex h-9 w-max items-center justify-start gap-1 rounded-lg bg-muted p-1 text-muted-foreground group-data-horizontal/tabs:h-9">
                <TabsTrigger value="curation" className="flex-none shrink-0 gap-1.5 px-3 py-1.5 text-xs sm:text-sm">
                  <Users className="size-3.5" />
                  Curation
                  {kpis.total > 0 && (
                    <Badge variant="secondary" className="ml-0.5 h-4 px-1.5 text-[10px]">
                      {kpis.total}
                    </Badge>
                  )}
                </TabsTrigger>
                <TabsTrigger value="appreciation" className="flex-none shrink-0 gap-1.5 px-3 py-1.5 text-xs sm:text-sm">
                  <Award className="size-3.5" />
                  Appreciation &amp; Certificates
                  {kpis.approved > 0 && (
                    <Badge variant="secondary" className="ml-0.5 h-4 px-1.5 text-[10px]">
                      {kpis.approved}
                    </Badge>
                  )}
                </TabsTrigger>
                <TabsTrigger value="config" className="flex-none shrink-0 gap-1.5 px-3 py-1.5 text-xs sm:text-sm">
                  <Settings2 className="size-3.5" />
                  Configuration
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="curation" className="space-y-4">
              <VolunteerCurationPanel
                eventId={eventId}
                eventTitle={event.title}
                roles={publicConfig.roles}
                privateConfig={privateConfig}
                applications={applications}
                roleStats={roleStats}
                shortlist={shortlist}
                onShortlistUpdated={setShortlist}
                onReload={() => void loadData(true)}
                onOpenConfig={() => setActiveSubTab("config")}
              />
            </TabsContent>

            <TabsContent value="appreciation" className="space-y-4">
              <VolunteerAppreciationPanel event={event} roles={publicConfig.roles} applications={applications} />
            </TabsContent>

            <TabsContent value="config" className="space-y-4">
              <VolunteerConfigPanel
                eventId={eventId}
                eventTitle={event.title}
                publicConfig={publicConfig}
                privateConfig={privateConfig}
                onConfigSaved={(nextPub, nextPriv) => {
                  setPublicConfig(nextPub);
                  setPrivateConfig(nextPriv);
                  void loadData(true);
                }}
                onPrivateTokenChanged={(token) => {
                  setPrivateConfig((prev) => ({ ...prev, late_invite_token: token }));
                }}
              />
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
