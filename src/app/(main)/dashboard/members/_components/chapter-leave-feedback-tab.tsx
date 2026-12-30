"use client";

import * as React from "react";

import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Mail,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingDown,
  UserMinus,
} from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { type ChapterLeaveLogEntry, LEAVE_REASON_OPTIONS } from "@/lib/unsubscribe/types";
import { cn } from "@/lib/utils";
import { fetchChapterLeaveLogsAction, liftEmailSuppressionAction } from "@/server/chapter-unsubscribe-actions";

const REASON_LABELS = new Map<string, string>(LEAVE_REASON_OPTIONS.map((opt) => [opt.code, opt.label]));

const REASON_SHORT_LABELS: Record<string, string> = {
  too_many_emails: "Too many emails",
  not_relevant: "Not relevant",
  relocated: "Relocated",
  joined_by_mistake: "Joined by mistake",
  privacy_concerns: "Privacy concerns",
  other: "Other",
};

function formatLeaveTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-GB", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getReasonLabel(code: string): string {
  return REASON_LABELS.get(code) ?? code.replace(/_/g, " ");
}

function getReasonShortLabel(code: string): string {
  return REASON_SHORT_LABELS[code] ?? getReasonLabel(code);
}

function getSourceLabel(source: string): string {
  if (source === "email_token") return "Email Link";
  if (source === "google_signin") return "Google Sign-In";
  return source;
}

function stepBadgeClass(outcome: string): string {
  switch (outcome) {
    case "deleted":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
    case "not_found":
      return "border-border bg-muted text-muted-foreground";
    case "failed":
      return "border-destructive/40 bg-destructive/10 text-destructive";
    default:
      return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400";
  }
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function LeaveFeedbackSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {["kpi-1", "kpi-2", "kpi-3"].map((id) => (
          <Card key={id}>
            <CardHeader className="space-y-2 pb-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-8 w-20" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-3.5 w-40" />
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="space-y-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-4 w-72" />
        </CardHeader>
        <CardContent className="space-y-3">
          {["bar-1", "bar-2", "bar-3", "bar-4"].map((id) => (
            <div key={id} className="space-y-1.5">
              <div className="flex justify-between">
                <Skeleton className="h-3.5 w-44" />
                <Skeleton className="h-3.5 w-16" />
              </div>
              <Skeleton className="h-2 w-full rounded-full" />
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="space-y-2">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-9 w-full max-w-md" />
        </CardHeader>
        <CardContent className="space-y-2.5">
          {["row-1", "row-2", "row-3", "row-4", "row-5"].map((id) => (
            <Skeleton key={id} className="h-12 w-full rounded-md" />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

interface ChapterLeaveFeedbackTabProps {
  onCountChange?: (count: number) => void;
}

export function ChapterLeaveFeedbackTab({ onCountChange }: ChapterLeaveFeedbackTabProps) {
  const [logs, setLogs] = React.useState<ChapterLeaveLogEntry[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = React.useState(false);

  const [searchQuery, setSearchQuery] = React.useState("");
  const [reasonFilter, setReasonFilter] = React.useState<string>("all");
  const [sourceFilter, setSourceFilter] = React.useState<string>("all");
  const [liftingHash, setLiftingHash] = React.useState<string | null>(null);

  const handleLiftSuppression = async (emailHash: string, maskedEmail: string) => {
    setLiftingHash(emailHash);
    try {
      const res = await liftEmailSuppressionAction(emailHash);
      if (res.success) {
        setLogs((prev) =>
          prev ? prev.map((item) => (item.emailHash === emailHash ? { ...item, isSuppressed: false } : item)) : prev,
        );
        toast.success("Email suppression lifted", {
          description: `${maskedEmail} can receive GDG Jakarta emails again.`,
        });
      } else {
        toast.error("Could not lift suppression", { description: res.error ?? "Please try again." });
      }
    } catch (err) {
      toast.error("Could not lift suppression", {
        description: err instanceof Error ? err.message : "Unexpected error.",
      });
    } finally {
      setLiftingHash(null);
    }
  };

  const loadLogs = React.useCallback(
    async (showToast = false) => {
      setIsRefreshing(true);
      setError(null);
      try {
        const res = await fetchChapterLeaveLogsAction();
        if (res.success && res.logs) {
          setLogs(res.logs);
          onCountChange?.(res.logs.length);
          if (showToast) {
            toast.success("Leave feedback refreshed", {
              description: `Loaded ${res.logs.length} anonymized departure record${res.logs.length === 1 ? "" : "s"}.`,
            });
          }
        } else {
          setError(res.error ?? "Could not load chapter leave feedback.");
          setLogs((prev) => prev ?? []);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unexpected error while loading leave feedback.");
        setLogs((prev) => prev ?? []);
      } finally {
        setIsRefreshing(false);
      }
    },
    [onCountChange],
  );

  React.useEffect(() => {
    void loadLogs(false);
  }, [loadLogs]);

  const metrics = React.useMemo(() => {
    const items = logs ?? [];
    const total = items.length;
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    let last30Days = 0;
    let withFailedStep = 0;

    const counts = new Map<string, number>();
    for (const opt of LEAVE_REASON_OPTIONS) {
      counts.set(opt.code, 0);
    }

    for (const item of items) {
      const ts = Date.parse(item.leftAt);
      if (Number.isFinite(ts) && ts >= thirtyDaysAgo) {
        last30Days += 1;
      }
      counts.set(item.reasonCode, (counts.get(item.reasonCode) ?? 0) + 1);

      const { bevy, firestore, firebaseAuth } = item.deletionStatus;
      if (bevy === "failed" || firestore === "failed" || firebaseAuth === "failed") {
        withFailedStep += 1;
      }
    }

    const breakdown = LEAVE_REASON_OPTIONS.map((opt) => {
      const count = counts.get(opt.code) ?? 0;
      const pct = total > 0 ? Math.round((count / total) * 100) : 0;
      return { code: opt.code, label: opt.label, count, pct };
    }).sort((a, b) => b.count - a.count);

    const topReason = breakdown[0]?.count ? breakdown[0] : null;

    return { total, last30Days, withFailedStep, breakdown, topReason };
  }, [logs]);

  const filteredLogs = React.useMemo(() => {
    const items = logs ?? [];
    const q = searchQuery.trim().toLowerCase();

    return items.filter((item) => {
      if (reasonFilter !== "all" && item.reasonCode !== reasonFilter) return false;
      if (sourceFilter !== "all" && item.source !== sourceFilter) return false;
      if (!q) return true;

      return (
        item.maskedEmail.toLowerCase().includes(q) ||
        getReasonLabel(item.reasonCode).toLowerCase().includes(q) ||
        (item.reasonDetails?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [logs, searchQuery, reasonFilter, sourceFilter]);

  const handleExportCsv = () => {
    if (filteredLogs.length === 0) {
      toast.info("No leave feedback rows to export.");
      return;
    }

    const headers = [
      "Left At (WIB)",
      "Masked Email",
      "Reason Code",
      "Reason",
      "Details",
      "Source",
      "Bevy Status",
      "Firestore Status",
      "Firebase Auth Status",
    ];
    const rows = filteredLogs.map((row) =>
      [
        formatLeaveTimestamp(row.leftAt),
        row.maskedEmail,
        row.reasonCode,
        getReasonLabel(row.reasonCode),
        row.reasonDetails ?? "",
        getSourceLabel(row.source),
        row.deletionStatus.bevy,
        row.deletionStatus.firestore,
        row.deletionStatus.firebaseAuth,
      ]
        .map((cell) => escapeCsvCell(String(cell)))
        .join(","),
    );

    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "gdg-jakarta_leave-feedback.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    toast.success(`Exported ${filteredLogs.length} leave feedback record${filteredLogs.length === 1 ? "" : "s"}`);
  };

  if (logs === null) {
    return <LeaveFeedbackSkeleton />;
  }

  return (
    <div className="space-y-6">
      {error && (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" />
          <AlertTitle>Could Not Load Leave Feedback</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <Button size="sm" variant="outline" onClick={() => void loadLogs(false)} disabled={isRefreshing}>
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="font-medium text-muted-foreground text-xs">Total Unsubscribes</CardTitle>
            <UserMinus className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="font-bold text-2xl tabular-nums">{metrics.total.toLocaleString()}</div>
            <p className="mt-1 text-muted-foreground text-xs">
              {metrics.last30Days.toLocaleString()} in the last 30 days
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="font-medium text-muted-foreground text-xs">Top Leave Reason</CardTitle>
            <TrendingDown className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="truncate font-semibold text-base">
              {metrics.topReason ? getReasonShortLabel(metrics.topReason.code) : "No data yet"}
            </div>
            <p className="mt-1 text-muted-foreground text-xs">
              {metrics.topReason
                ? `${metrics.topReason.count} response${metrics.topReason.count === 1 ? "" : "s"} (${metrics.topReason.pct}%)`
                : "Responses will appear after members unsubscribe"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="font-medium text-muted-foreground text-xs">Cleanup Health</CardTitle>
            <ShieldCheck className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2 font-bold text-2xl tabular-nums">
              {metrics.withFailedStep === 0 ? (
                <>
                  <CheckCircle2 className="size-5 text-emerald-600 dark:text-emerald-400" />
                  <span>100%</span>
                </>
              ) : (
                <span className="text-amber-600 dark:text-amber-400">
                  {metrics.total - metrics.withFailedStep}/{metrics.total}
                </span>
              )}
            </div>
            <p className="mt-1 text-muted-foreground text-xs">
              {metrics.withFailedStep === 0
                ? "All Bevy, Firestore & Auth removals clean"
                : `${metrics.withFailedStep} record${metrics.withFailedStep === 1 ? "" : "s"} had a failed step`}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Reason Breakdown */}
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">Reasons for Leaving</CardTitle>
            <CardDescription>Click any reason to filter the anonymized departure log below.</CardDescription>
          </div>
          {reasonFilter !== "all" && (
            <Button size="sm" variant="ghost" onClick={() => setReasonFilter("all")} className="h-7 text-xs">
              Clear reason filter
            </Button>
          )}
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {metrics.breakdown.map((item) => {
            const isSelected = reasonFilter === item.code;
            return (
              <button
                key={item.code}
                type="button"
                onClick={() => setReasonFilter(isSelected ? "all" : item.code)}
                className={cn(
                  "flex flex-col gap-1.5 rounded-lg border p-3 text-left transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected ? "border-primary bg-accent/40" : "border-border/70",
                )}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-foreground">{item.label}</span>
                  <span className="shrink-0 font-medium text-muted-foreground tabular-nums">
                    {item.count} ({item.pct}%)
                  </span>
                </div>
                <Progress value={item.pct} className="h-1.5" />
              </button>
            );
          })}
        </CardContent>
      </Card>

      {/* Anonymized Feedback Log Table */}
      <Card>
        <CardHeader className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <CardTitle className="text-base">
              Anonymized Leave Logs{" "}
              <span className="font-normal text-muted-foreground">({filteredLogs.length.toLocaleString()})</span>
            </CardTitle>
            <CardDescription>
              Stored without raw email PII in <code className="text-xs">chapter_leave_logs</code>.
            </CardDescription>
          </div>

          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 md:w-auto">
            <div className="relative w-full min-w-0 sm:w-56">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search email or details..."
                className="h-8 pl-8 text-xs"
              />
            </div>

            <Select value={reasonFilter} onValueChange={setReasonFilter}>
              <SelectTrigger size="sm" className="h-8 w-full min-w-[150px] text-xs sm:w-auto">
                <SelectValue placeholder="All reasons" />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="all">All reasons</SelectItem>
                {LEAVE_REASON_OPTIONS.map((opt) => (
                  <SelectItem key={opt.code} value={opt.code}>
                    {getReasonShortLabel(opt.code)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={sourceFilter} onValueChange={setSourceFilter}>
              <SelectTrigger size="sm" className="h-8 w-full min-w-[130px] text-xs sm:w-auto">
                <SelectValue placeholder="All sources" />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="all">All sources</SelectItem>
                <SelectItem value="email_token">Email Link</SelectItem>
                <SelectItem value="google_signin">Google Sign-In</SelectItem>
              </SelectContent>
            </Select>

            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCsv}
              disabled={filteredLogs.length === 0}
              className="h-8 gap-1.5 text-xs"
            >
              <Download className="size-3.5" />
              CSV
            </Button>

            <Button
              size="sm"
              variant="outline"
              onClick={() => void loadLogs(true)}
              disabled={isRefreshing}
              className="h-8 gap-1.5 text-xs"
            >
              <RefreshCw className={cn("size-3.5", isRefreshing && "animate-spin")} />
              Refresh
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          {filteredLogs.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-12 text-center">
              <Mail className="mb-3 size-8 text-muted-foreground/60" />
              <p className="font-medium text-sm">
                {metrics.total === 0 ? "No unsubscribe feedback yet" : "No matching records"}
              </p>
              <p className="mt-1 max-w-sm text-muted-foreground text-xs">
                {metrics.total === 0
                  ? "When a community member leaves via /unsubscribe, their anonymized reason and removal status will appear here."
                  : "Try adjusting your search query or clearing the active reason/source filters."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[150px]">Date (WIB)</TableHead>
                    <TableHead className="w-[170px]">Account</TableHead>
                    <TableHead className="w-[180px]">Reason</TableHead>
                    <TableHead>Additional Feedback</TableHead>
                    <TableHead className="w-[120px]">Source</TableHead>
                    <TableHead className="w-[220px]">Removal Status</TableHead>
                    <TableHead className="w-[160px]">Email Suppression</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredLogs.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="whitespace-nowrap text-muted-foreground text-xs tabular-nums">
                        {formatLeaveTimestamp(row.leftAt)}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{row.maskedEmail}</TableCell>
                      <TableCell>
                        <Badge variant="secondary" className="font-normal text-xs">
                          {getReasonShortLabel(row.reasonCode)}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-xs text-xs">
                        {row.reasonDetails ? (
                          <p className="line-clamp-3 whitespace-pre-wrap text-foreground">{row.reasonDetails}</p>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground text-xs">
                        {getSourceLabel(row.source)}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          <Badge
                            variant="outline"
                            className={cn("text-[10px]", stepBadgeClass(row.deletionStatus.bevy))}
                          >
                            Bevy: {row.deletionStatus.bevy}
                          </Badge>
                          <Badge
                            variant="outline"
                            className={cn("text-[10px]", stepBadgeClass(row.deletionStatus.firestore))}
                          >
                            DB: {row.deletionStatus.firestore}
                          </Badge>
                          <Badge
                            variant="outline"
                            className={cn("text-[10px]", stepBadgeClass(row.deletionStatus.firebaseAuth))}
                          >
                            Auth: {row.deletionStatus.firebaseAuth}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell>
                        {row.isSuppressed && row.emailHash ? (
                          <div className="flex items-center gap-1.5">
                            <Badge
                              variant="outline"
                              className="border-amber-500/30 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-400"
                            >
                              Suppressed
                            </Badge>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-6 px-2 text-[11px]"
                              disabled={liftingHash === row.emailHash}
                              onClick={() => void handleLiftSuppression(row.emailHash as string, row.maskedEmail)}
                            >
                              {liftingHash === row.emailHash ? "Lifting..." : "Lift"}
                            </Button>
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-xs">Not suppressed</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
