"use client";

import { useMemo, useState, useTransition } from "react";

import { AlertTriangle, CheckCircle2, Download, Eye, Loader2, Mail, Search, Sparkles, Wand2 } from "lucide-react";
import { toast } from "sonner";

import { AccessibilityIndicatorBadge } from "@/components/accessibility-badge";
import { Badge } from "@/components/ui/badge";
import { getAccessibilityNeedLabel, hasAccessibilityNeeds } from "@/lib/accessibility/schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type {
  EventVolunteerPrivateConfig,
  VolunteerAiRecommendation,
  VolunteerApplicantRoleBadge,
  VolunteerApplicationStatus,
  VolunteerCohortShortlist,
  VolunteerJoinedApplication,
  VolunteerRoleOption,
  VolunteerRoleQuotaStat,
} from "@/lib/volunteers/types";
import { resolveVolunteerEffectiveRole, resolveVolunteerWhatsAppLink } from "@/lib/volunteers/validation";
import { dispatchBulkVolunteerDecisionEmailsAction } from "@/server/volunteer-actions";
import { batchAnalyzeVolunteerApplicationsAiAction } from "@/server/volunteer-ai-actions";

import { VolunteerApplicantSheet } from "./volunteer-applicant-sheet";
import { VolunteerShortlistDialog } from "./volunteer-shortlist-dialog";

interface VolunteerCurationPanelProps {
  eventId: string;
  eventTitle: string;
  roles: VolunteerRoleOption[];
  privateConfig: EventVolunteerPrivateConfig;
  applications: VolunteerJoinedApplication[];
  roleStats: VolunteerRoleQuotaStat[];
  shortlist: VolunteerCohortShortlist | null;
  onShortlistUpdated: (shortlist: VolunteerCohortShortlist) => void;
  onReload: () => void;
  onOpenConfig: () => void;
}

const STATUS_BADGE_CLASS: Record<VolunteerApplicationStatus, string> = {
  submitted: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  shortlisted: "border-purple-500/30 bg-purple-500/10 text-purple-700 dark:text-purple-300",
  approved: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  waitlisted: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  rejected: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  cancelled: "border-zinc-400/40 bg-zinc-500/10 text-zinc-600 dark:text-zinc-400",
  withdrawn: "border-zinc-400/40 bg-zinc-500/10 text-zinc-600 dark:text-zinc-400",
};

const ROLE_BADGE_META: Record<VolunteerApplicantRoleBadge, { label: string; className: string }> = {
  organizer: {
    label: "Organizer",
    className: "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  core_team: {
    label: "Core Team",
    className: "border-indigo-500/35 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
  },
  member: {
    label: "Member",
    className: "border-border bg-muted/60 text-muted-foreground",
  },
};

const AI_REC_LABEL: Record<VolunteerAiRecommendation, string> = {
  strong_yes: "Strong Yes",
  yes: "Yes",
  maybe: "Maybe",
  no: "No",
};

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function VolunteerCurationPanel({
  eventId,
  eventTitle,
  roles,
  privateConfig,
  applications,
  roleStats,
  shortlist,
  onShortlistUpdated,
  onReload,
  onOpenConfig,
}: VolunteerCurationPanelProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [aiFilter, setAiFilter] = useState<string>("all");
  const [accessibilityFilter, setAccessibilityFilter] = useState<string>("all");

  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [shortlistOpen, setShortlistOpen] = useState(false);

  const [isBatchAnalyzing, startBatchAnalyze] = useTransition();
  const [isSendingBulk, startBulkEmail] = useTransition();

  const selectedApplication = useMemo(
    () => applications.find((a) => a.id === selectedAppId) ?? null,
    [applications, selectedAppId],
  );

  const unscoredCount = useMemo(
    () =>
      applications.filter(
        (a) =>
          (a.status === "submitted" || a.status === "shortlisted") && (!a.curation?.ai_input_hash || a.is_ai_stale),
      ).length,
    [applications],
  );

  const pendingEmailCount = useMemo(
    () =>
      applications.filter(
        (a) => (a.status === "approved" || a.status === "rejected") && a.notification_status !== "sent",
      ).length,
    [applications],
  );

  const approvedCount = useMemo(() => applications.filter((a) => a.status === "approved").length, [applications]);

  const filteredApplications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return applications.filter((app) => {
      if (statusFilter !== "all" && app.status !== statusFilter) return false;
      if (roleFilter !== "all") {
        const effective = resolveVolunteerEffectiveRole(app, roles);
        const matchesRole =
          app.primary_role_id === roleFilter || app.secondary_role_id === roleFilter || effective.roleId === roleFilter;
        if (!matchesRole) return false;
      }
      if (aiFilter !== "all") {
        if (aiFilter === "unscored") {
          if (app.curation?.ai_fit_score != null) return false;
        } else if (app.curation?.ai_recommended_decision !== aiFilter) {
          return false;
        }
      }
      if (accessibilityFilter === "has_needs" && !hasAccessibilityNeeds(app)) return false;
      if (accessibilityFilter === "none" && app.accessibility_status !== "none") return false;
      if (q) {
        const haystack = [
          app.applicant_name,
          app.applicant_email,
          app.domicile,
          app.institution,
          app.primary_role_name,
          app.secondary_role_name,
          app.assigned_role_name,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [applications, searchQuery, statusFilter, roleFilter, aiFilter, accessibilityFilter, roles]);

  const handleBatchAnalyze = () => {
    startBatchAnalyze(async () => {
      const res = await batchAnalyzeVolunteerApplicationsAiAction(eventId, 10);
      if (!res.success && res.error) {
        toast.error(res.error);
        return;
      }
      if (res.analyzedCount === 0) {
        toast.info("All submitted/shortlisted applications already have up-to-date AI evaluations.");
      } else {
        toast.success(`Analyzed ${res.analyzedCount} application(s) with Gemini AI.`);
      }
      onReload();
    });
  };

  const handleBulkSendEmails = () => {
    const pendingApproved = applications.filter((a) => a.status === "approved" && a.notification_status !== "sent");
    const missingWa = pendingApproved.some((a) => {
      const eff = resolveVolunteerEffectiveRole(a, roles);
      return !resolveVolunteerWhatsAppLink(privateConfig, eff.roleId);
    });
    if (missingWa) {
      toast.error("Configure a WhatsApp group link in Configuration before sending approval emails.");
      onOpenConfig();
      return;
    }

    startBulkEmail(async () => {
      const res = await dispatchBulkVolunteerDecisionEmailsAction(eventId);
      if (!res.success && res.error) {
        toast.error(res.error);
      } else {
        toast.success(`Dispatched ${res.sentCount} decision email(s).`);
      }
      onReload();
    });
  };

  const handleExportApprovedCsv = () => {
    const approved = applications.filter((a) => a.status === "approved");
    if (approved.length === 0) {
      toast.info("No approved volunteers to export yet.");
      return;
    }

    const headers = [
      "Name",
      "Email",
      "WhatsApp",
      "Assigned Role",
      "Primary Role",
      "Secondary Role",
      "Domicile",
      "Institution",
      "Community Role",
      "Email Status",
      "Curated By",
      "Accessibility Status",
      "Accessibility Needs",
      "Accessibility Notes",
    ];

    const rows = approved.map((app) => {
      const eff = resolveVolunteerEffectiveRole(app, roles);
      return [
        app.applicant_name,
        app.applicant_email,
        app.whatsapp_number,
        eff.roleName,
        app.primary_role_name,
        app.secondary_role_name || "",
        app.domicile,
        app.institution,
        ROLE_BADGE_META[app.applicant_role_badge]?.label || app.applicant_role_badge,
        app.notification_status,
        app.curation?.decision_by_name || "",
        app.accessibility_status || "",
        (app.accessibility_needs ?? []).map((n) => getAccessibilityNeedLabel(n)).join("; "),
        app.accessibility_notes || "",
      ]
        .map(escapeCsvCell)
        .join(",");
    });

    const csv = [headers.map(escapeCsvCell).join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `volunteers-approved-${eventId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${approved.length} approved volunteer(s).`);
  };

  return (
    <div className="space-y-4">
      {/* Role Quota & Headcount Tracker */}
      {roleStats.length > 0 && (
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {roleStats.map((stat) => {
            const pct = stat.quota ? Math.min(100, Math.round((stat.approved_count / stat.quota) * 100)) : 0;
            const isFull = stat.quota !== null && stat.approved_count >= stat.quota;
            return (
              <Card key={stat.role_id} className="border-border/60">
                <CardContent className="space-y-1.5 p-3">
                  <div className="flex items-start justify-between gap-1.5">
                    <p className="line-clamp-1 text-xs font-semibold" title={stat.role_name}>
                      {stat.role_name}
                    </p>
                    <Badge
                      variant="outline"
                      className={`shrink-0 px-1.5 py-0 text-[10px] ${
                        isFull
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : "border-border text-muted-foreground"
                      }`}
                    >
                      {stat.quota ? `${stat.approved_count}/${stat.quota}` : `${stat.approved_count} approved`}
                    </Badge>
                  </div>
                  {stat.quota !== null && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full transition-all ${isFull ? "bg-emerald-500" : "bg-primary"}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    {stat.primary_count} primary · {stat.shortlisted_count} shortlisted
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-1.5 text-xs"
            disabled={isBatchAnalyzing || unscoredCount === 0}
            onClick={handleBatchAnalyze}
          >
            {isBatchAnalyzing ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
            Analyze Unscored with AI
            {unscoredCount > 0 && (
              <Badge variant="secondary" className="ml-0.5 h-4 px-1.5 text-[10px]">
                {unscoredCount}
              </Badge>
            )}
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-1.5 text-xs"
            onClick={() => setShortlistOpen(true)}
          >
            <Wand2 className="size-3.5" />
            AI Smart Shortlist
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="default"
            className="gap-1.5 text-xs"
            disabled={isSendingBulk || pendingEmailCount === 0}
            onClick={handleBulkSendEmails}
          >
            {isSendingBulk ? <Loader2 className="size-3.5 animate-spin" /> : <Mail className="size-3.5" />}
            Send Pending Emails
            {pendingEmailCount > 0 && (
              <Badge variant="secondary" className="ml-0.5 h-4 px-1.5 text-[10px]">
                {pendingEmailCount}
              </Badge>
            )}
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-1.5 text-xs"
            disabled={approvedCount === 0}
            onClick={handleExportApprovedCsv}
          >
            <Download className="size-3.5" />
            Export Approved CSV
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full min-w-0 sm:min-w-[220px] sm:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, email, role, domicile, institution..."
            className="h-9 pl-8 text-xs"
          />
        </div>

        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-9 min-w-0 flex-1 text-xs sm:w-[150px] sm:flex-none">
            <SelectValue placeholder="All Statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="submitted">Submitted</SelectItem>
            <SelectItem value="shortlisted">Shortlisted</SelectItem>
            <SelectItem value="approved">Approved</SelectItem>
            <SelectItem value="waitlisted">Waitlisted</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
            <SelectItem value="withdrawn">Withdrawn</SelectItem>
          </SelectContent>
        </Select>

        <Select value={roleFilter} onValueChange={setRoleFilter}>
          <SelectTrigger className="h-9 min-w-0 flex-1 text-xs sm:w-[180px] sm:flex-none">
            <SelectValue placeholder="All Roles" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Roles</SelectItem>
            {roles.map((r) => (
              <SelectItem key={r.id} value={r.id}>
                {r.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={aiFilter} onValueChange={setAiFilter}>
          <SelectTrigger className="h-9 min-w-0 flex-1 text-xs sm:w-[160px] sm:flex-none">
            <SelectValue placeholder="All AI Scores" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All AI Signals</SelectItem>
            <SelectItem value="strong_yes">Strong Yes</SelectItem>
            <SelectItem value="yes">Yes</SelectItem>
            <SelectItem value="maybe">Maybe</SelectItem>
            <SelectItem value="no">No</SelectItem>
            <SelectItem value="unscored">Unscored</SelectItem>
          </SelectContent>
        </Select>

        <Select value={accessibilityFilter} onValueChange={setAccessibilityFilter}>
          <SelectTrigger className="h-9 min-w-0 flex-1 text-xs sm:w-[170px] sm:flex-none">
            <SelectValue placeholder="All Accessibility" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Accessibility</SelectItem>
            <SelectItem value="has_needs">Has Accessibility Needs</SelectItem>
            <SelectItem value="none">No Accessibility Needs</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Applications Table */}
      <div className="overflow-hidden rounded-xl border border-border/60 bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="text-xs">Applicant</TableHead>
              <TableHead className="text-xs">Preferred Roles</TableHead>
              <TableHead className="text-xs">Assigned Role</TableHead>
              <TableHead className="text-xs">AI Fit</TableHead>
              <TableHead className="text-xs">Curated By</TableHead>
              <TableHead className="text-xs">Status</TableHead>
              <TableHead className="text-xs">Email</TableHead>
              <TableHead className="text-right text-xs">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredApplications.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="py-10 text-center text-xs text-muted-foreground">
                  {applications.length === 0
                    ? "No volunteer applications yet."
                    : "No volunteer applications match the current filters."}
                </TableCell>
              </TableRow>
            ) : (
              filteredApplications.map((app) => {
                const roleBadge = ROLE_BADGE_META[app.applicant_role_badge] ?? ROLE_BADGE_META.member;
                return (
                  <TableRow
                    key={app.id}
                    className="cursor-pointer hover:bg-muted/40"
                    onClick={() => setSelectedAppId(app.id)}
                  >
                    <TableCell>
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-medium">{app.applicant_name}</span>
                          <Badge variant="outline" className={`px-1.5 py-0 text-[10px] ${roleBadge.className}`}>
                            {roleBadge.label}
                          </Badge>
                          <AccessibilityIndicatorBadge record={app} />
                        </div>
                        <p className="text-[11px] text-muted-foreground">{app.applicant_email}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {app.domicile} · {app.institution}
                        </p>
                      </div>
                    </TableCell>

                    <TableCell>
                      <div className="space-y-0.5 text-xs">
                        <p className="font-medium">{app.primary_role_name}</p>
                        {app.secondary_role_name && (
                          <p className="text-[11px] text-muted-foreground">2nd: {app.secondary_role_name}</p>
                        )}
                      </div>
                    </TableCell>

                    <TableCell>
                      {app.assigned_role_name ? (
                        <Badge variant="secondary" className="text-[11px]">
                          {app.assigned_role_name}
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>

                    <TableCell>
                      {app.curation?.ai_fit_score != null ? (
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge variant="outline" className="gap-1 text-[11px] font-semibold">
                            {app.curation.ai_fit_score}/100
                            {app.curation.ai_recommended_decision && (
                              <span className="font-normal text-muted-foreground">
                                · {AI_REC_LABEL[app.curation.ai_recommended_decision]}
                              </span>
                            )}
                          </Badge>
                          {app.is_ai_stale && (
                            <Badge
                              variant="outline"
                              className="gap-0.5 border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-300"
                            >
                              <AlertTriangle className="size-2.5" />
                              Stale
                            </Badge>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">Unscored</span>
                      )}
                    </TableCell>

                    <TableCell className="text-xs text-muted-foreground">
                      {app.curation?.decision_by_name || "—"}
                    </TableCell>

                    <TableCell>
                      <Badge variant="outline" className={`capitalize text-[11px] ${STATUS_BADGE_CLASS[app.status]}`}>
                        {app.status}
                      </Badge>
                    </TableCell>

                    <TableCell>
                      {app.notification_status === "sent" ? (
                        <Badge
                          variant="outline"
                          className="gap-1 border-emerald-500/30 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-300"
                        >
                          <CheckCircle2 className="size-3" />
                          Sent
                        </Badge>
                      ) : app.notification_status === "failed" ? (
                        <Badge
                          variant="outline"
                          className="border-rose-500/30 bg-rose-500/10 text-[10px] text-rose-700 dark:text-rose-300"
                          title={app.notification_error || undefined}
                        >
                          Failed
                        </Badge>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">Unsent</span>
                      )}
                    </TableCell>

                    <TableCell className="text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 gap-1 px-2 text-xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedAppId(app.id);
                        }}
                      >
                        <Eye className="size-3.5" />
                        Inspect
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <VolunteerApplicantSheet
        open={Boolean(selectedApplication)}
        onOpenChange={(open) => {
          if (!open) setSelectedAppId(null);
        }}
        eventId={eventId}
        roles={roles}
        privateConfig={privateConfig}
        application={selectedApplication}
        onUpdated={onReload}
        onOpenConfig={onOpenConfig}
      />

      <VolunteerShortlistDialog
        open={shortlistOpen}
        onOpenChange={setShortlistOpen}
        eventId={eventId}
        eventTitle={eventTitle}
        shortlist={shortlist}
        applications={applications}
        onShortlistGenerated={onShortlistUpdated}
        onApplicationsUpdated={onReload}
      />
    </div>
  );
}
