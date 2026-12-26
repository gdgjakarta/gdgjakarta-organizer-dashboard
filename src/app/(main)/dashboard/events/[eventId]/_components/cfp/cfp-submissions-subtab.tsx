"use client";

import { useMemo, useState, useTransition } from "react";

import {
  ArrowUpDown,
  CalendarPlus,
  CheckCircle2,
  Clock,
  EyeOff,
  Globe,
  Loader2,
  Mail,
  MessageSquare,
  Search,
  Sparkles,
  Star,
  Trash2,
  UserCheck,
  Users,
  Vote,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { AccessibilityIndicatorBadge } from "@/components/accessibility-badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CfpJoinedSubmission, CfpSubmissionStatus } from "@/lib/cfp/types";
import type { FirestoreEvent } from "@/lib/firestore/types";
import { deleteCfpSubmissionAction, promoteCfpToSpeakerAction, updateCfpDecisionAction } from "@/server/cfp-actions";
import { setCfpProposalsShowcaseAction } from "@/server/cfp-voting-actions";

import { CfpAiCurationDialog } from "./cfp-ai-curation-dialog";
import { CfpBulkEmailDialog } from "./cfp-bulk-email-dialog";
import { CfpSlotAssignmentDialog } from "./cfp-slot-assignment-dialog";

const STATUS_STYLES: Record<CfpSubmissionStatus, string> = {
  submitted: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  under_review: "border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
  accepted: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  waitlisted: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  rejected: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  withdrawn: "border-border bg-muted text-muted-foreground",
};

const STATUS_LABELS: Record<CfpSubmissionStatus, string> = {
  submitted: "Submitted",
  under_review: "Under Review",
  accepted: "Accepted",
  waitlisted: "Waitlisted",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

type SortColumn = "created_at" | "avg_score" | "title" | "votes";
type ShowcaseFilter = "all" | "showcased" | "not_showcased";

interface CfpSubmissionsSubtabProps {
  event: FirestoreEvent;
  submissions: CfpJoinedSubmission[];
  onRefresh: () => void;
}

export function CfpSubmissionsSubtab({ event, submissions, onRefresh }: CfpSubmissionsSubtabProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [trackFilter, setTrackFilter] = useState<string>("all");
  const [notifFilter, setNotifFilter] = useState<string>("all");
  const [accessibilityFilter, setAccessibilityFilter] = useState<string>("all");
  const [showcaseFilter, setShowcaseFilter] = useState<ShowcaseFilter>("all");
  const [sortBy, setSortBy] = useState<SortColumn>("created_at");
  const [sortDesc, setSortDesc] = useState<boolean>(true);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [slotTarget, setSlotTarget] = useState<CfpJoinedSubmission | null>(null);
  const [bulkEmailOpen, setBulkEmailOpen] = useState(false);
  const [aiCurationOpen, setAiCurationOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CfpJoinedSubmission | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showcaseBusyId, setShowcaseBusyId] = useState<string | null>(null);
  const [isBulkPending, startBulkTransition] = useTransition();

  const tracks = useMemo(() => {
    const set = new Set<string>();
    for (const s of submissions) {
      if (s.track) set.add(s.track);
    }
    return Array.from(set).sort();
  }, [submissions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = submissions.filter((s) => {
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (trackFilter !== "all" && s.track !== trackFilter) return false;
      if (notifFilter !== "all" && s.notification_status !== notifFilter) return false;
      if (accessibilityFilter === "has_needs" && s.identity?.accessibility_status !== "yes") return false;
      if (accessibilityFilter === "no_needs" && s.identity?.accessibility_status !== "none") return false;
      if (showcaseFilter === "showcased" && !s.showcase_for_voting) return false;
      if (showcaseFilter === "not_showcased" && s.showcase_for_voting) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        (s.identity?.speaker_name ?? s.pseudonym).toLowerCase().includes(q) ||
        (s.identity?.speaker_email ?? "").toLowerCase().includes(q) ||
        (s.track ?? "").toLowerCase().includes(q)
      );
    });
    return list.sort((a, b) => {
      const dir = sortDesc ? -1 : 1;
      if (sortBy === "avg_score") return ((a.avg_score ?? 0) - (b.avg_score ?? 0)) * dir;
      if (sortBy === "votes") return ((a.public_vote_count ?? 0) - (b.public_vote_count ?? 0)) * dir;
      if (sortBy === "title") return a.title.localeCompare(b.title) * dir;
      return (Date.parse(a.created_at) - Date.parse(b.created_at)) * dir;
    });
  }, [
    submissions,
    search,
    statusFilter,
    trackFilter,
    notifFilter,
    accessibilityFilter,
    showcaseFilter,
    sortBy,
    sortDesc,
  ]);

  const toggleSort = (col: SortColumn) => {
    if (sortBy === col) {
      setSortDesc((d) => !d);
    } else {
      setSortBy(col);
      setSortDesc(col !== "title");
    }
  };

  const selectedList = useMemo(
    () => filtered.filter((s) => selectedIds[s.id]).map((s) => s.id),
    [filtered, selectedIds],
  );

  const toggleAllVisible = (checked: boolean) => {
    if (!checked) {
      setSelectedIds({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const s of filtered) next[s.id] = true;
    setSelectedIds(next);
  };

  const handleBulkDecision = (status: "accepted" | "waitlisted" | "rejected") => {
    if (!selectedList.length) return;
    startBulkTransition(async () => {
      const results = await Promise.all(selectedList.map((id) => updateCfpDecisionAction(id, { status })));
      const okCount = results.filter((r) => r.success).length;
      if (okCount > 0) {
        toast.success(`Updated ${okCount} proposal(s) to ${STATUS_LABELS[status]}.`);
        setSelectedIds({});
        onRefresh();
      } else {
        toast.error(results[0]?.error || "Failed to update proposals.");
      }
    });
  };

  const handleBulkShowcase = (showcase: boolean) => {
    if (!selectedList.length) return;
    startBulkTransition(async () => {
      const res = await setCfpProposalsShowcaseAction(event.id, selectedList, showcase);
      if (!res.success) {
        toast.error(res.error || "Failed to update public showcase status.");
        return;
      }
      const updated = res.updatedCount ?? 0;
      const skipped = res.skippedCount ?? 0;
      const suffix = skipped > 0 ? ` (${skipped} skipped)` : "";
      if (showcase) {
        toast.success(`Added ${updated} proposal(s) to public showcase${suffix}.`);
      } else {
        toast.success(`Removed ${updated} proposal(s) from public showcase${suffix}.`);
      }
      setSelectedIds({});
      onRefresh();
    });
  };

  const handleToggleShowcase = async (sub: CfpJoinedSubmission, next: boolean) => {
    setShowcaseBusyId(sub.id);
    try {
      const res = await setCfpProposalsShowcaseAction(event.id, [sub.id], next);
      if (!res.success) {
        toast.error(res.error || "Failed to update public showcase status.");
        return;
      }
      if ((res.updatedCount ?? 0) === 0 && (res.skippedCount ?? 0) > 0) {
        toast.error("Proposal could not be updated (withdrawn or missing speaker record).");
        return;
      }
      toast.success(next ? `Added "${sub.title}" to public showcase.` : `Removed "${sub.title}" from public showcase.`);
      onRefresh();
    } finally {
      setShowcaseBusyId(null);
    }
  };

  const handlePromote = async (sub: CfpJoinedSubmission) => {
    setBusyId(sub.id);
    try {
      const res = await promoteCfpToSpeakerAction(sub.id);
      if (!res.success) {
        toast.error(res.error || "Failed to promote speaker.");
        return;
      }
      toast.success(`Promoted "${sub.title}" to Speaker Confirmation.`);
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      const res = await deleteCfpSubmissionAction(deleteTarget.id);
      if (!res.success) {
        toast.error(res.error || "Failed to delete proposal.");
        return;
      }
      toast.success("Proposal deleted.");
      setDeleteTarget(null);
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, speaker, email..."
              className="h-9 pl-8 text-sm"
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-9 w-36 text-xs">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="submitted">Submitted</SelectItem>
              <SelectItem value="under_review">Under Review</SelectItem>
              <SelectItem value="accepted">Accepted</SelectItem>
              <SelectItem value="waitlisted">Waitlisted</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
              <SelectItem value="withdrawn">Withdrawn</SelectItem>
            </SelectContent>
          </Select>
          <Select value={trackFilter} onValueChange={setTrackFilter}>
            <SelectTrigger className="h-9 w-36 text-xs">
              <SelectValue placeholder="Track" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Tracks</SelectItem>
              {tracks.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={notifFilter} onValueChange={setNotifFilter}>
            <SelectTrigger className="h-9 w-36 text-xs">
              <SelectValue placeholder="Email Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Emails</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="sent">Sent</SelectItem>
              <SelectItem value="failed">Failed</SelectItem>
            </SelectContent>
          </Select>
          <Select value={accessibilityFilter} onValueChange={setAccessibilityFilter}>
            <SelectTrigger className="h-9 w-40 text-xs">
              <SelectValue placeholder="Accessibility" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Accessibility</SelectItem>
              <SelectItem value="has_needs">Has Needs</SelectItem>
              <SelectItem value="no_needs">No Needs</SelectItem>
            </SelectContent>
          </Select>
          <Select value={showcaseFilter} onValueChange={(v) => setShowcaseFilter(v as ShowcaseFilter)}>
            <SelectTrigger aria-label="Filter by public showcase status" className="h-9 w-36 text-xs">
              <SelectValue placeholder="Showcase" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Showcase</SelectItem>
              <SelectItem value="showcased">Showcased</SelectItem>
              <SelectItem value="not_showcased">Not Showcased</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setAiCurationOpen(true)}>
            <Sparkles className="size-3.5 text-primary" />
            AI Curation
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setBulkEmailOpen(true)}>
            <Mail className="size-3.5" />
            Bulk Dispatch Emails
          </Button>
        </div>
      </div>

      {selectedList.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3.5 py-2.5 text-xs">
          <span className="font-medium">{selectedList.length} proposal(s) selected</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
              disabled={isBulkPending}
              onClick={() => handleBulkDecision("accepted")}
            >
              <CheckCircle2 className="size-3.5" />
              Accept
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 border-amber-500/40 text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
              disabled={isBulkPending}
              onClick={() => handleBulkDecision("waitlisted")}
            >
              <Clock className="size-3.5" />
              Waitlist
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 border-rose-500/40 text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
              disabled={isBulkPending}
              onClick={() => handleBulkDecision("rejected")}
            >
              <XCircle className="size-3.5" />
              Reject
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1"
              disabled={isBulkPending}
              onClick={() => handleBulkShowcase(true)}
            >
              <Globe className="size-3.5" />
              Showcase for Voting
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1"
              disabled={isBulkPending}
              onClick={() => handleBulkShowcase(false)}
            >
              <EyeOff className="size-3.5" />
              Remove from Showcase
            </Button>
            <Button
              size="sm"
              variant="default"
              className="h-7 gap-1"
              disabled={isBulkPending}
              onClick={() => setBulkEmailOpen(true)}
            >
              <Mail className="size-3.5" />
              Email Selected
            </Button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-border/60 bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  checked={filtered.length > 0 && selectedList.length === filtered.length}
                  onCheckedChange={(v) => toggleAllVisible(Boolean(v))}
                  aria-label="Select all proposals"
                />
              </TableHead>
              <TableHead className="text-xs">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 hover:text-foreground"
                  onClick={() => toggleSort("title")}
                >
                  Proposal &amp; Speaker <ArrowUpDown className="size-3" />
                </button>
              </TableHead>
              <TableHead className="text-xs">Track / Format</TableHead>
              <TableHead className="text-xs">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 hover:text-foreground"
                  onClick={() => toggleSort("avg_score")}
                >
                  Score <ArrowUpDown className="size-3" />
                </button>
              </TableHead>
              <TableHead className="text-xs">Status</TableHead>
              <TableHead className="text-xs">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 hover:text-foreground"
                  onClick={() => toggleSort("votes")}
                >
                  Public Showcase <ArrowUpDown className="size-3" />
                </button>
              </TableHead>
              <TableHead className="text-xs">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-12 text-center text-muted-foreground text-sm">
                  <Sparkles className="mx-auto mb-2 size-6 opacity-40" />
                  No CFP proposals match the current filters.
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((s) => {
                const score = s.avg_score ?? 0;
                const count = s.review_count ?? 0;
                const isBusy = busyId === s.id;
                const isShowcaseBusy = showcaseBusyId === s.id;
                const isShowcased = Boolean(s.showcase_for_voting);
                return (
                  <TableRow key={s.id}>
                    <TableCell className="align-top">
                      <Checkbox
                        checked={Boolean(selectedIds[s.id])}
                        onCheckedChange={(v) => setSelectedIds((prev) => ({ ...prev, [s.id]: Boolean(v) }))}
                        aria-label={`Select ${s.title}`}
                      />
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="min-w-[220px] max-w-md space-y-0.5">
                        <p className="truncate font-medium text-foreground">{s.title}</p>
                        <div className="flex flex-wrap items-center gap-1.5 text-muted-foreground text-xs">
                          <span>{s.identity ? s.identity.speaker_name : s.pseudonym}</span>
                          {s.identity?.speaker_company && <span>• {s.identity.speaker_company}</span>}
                          {s.identity && <AccessibilityIndicatorBadge record={s.identity} />}
                          {s.co_speakers_count ? (
                            <Badge variant="outline" className="h-4 gap-0.5 px-1 text-[10px]">
                              <Users className="size-2.5" />+{s.co_speakers_count}
                            </Badge>
                          ) : null}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="space-y-1 text-xs">
                        <Badge variant="secondary" className="font-normal">
                          {s.track || "General"}
                        </Badge>
                        <p className="text-muted-foreground">{s.format || "Session"}</p>
                      </div>
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="flex items-center gap-1 text-xs">
                        <Star
                          className={`size-3.5 ${count > 0 ? "fill-amber-400 text-amber-500" : "text-muted-foreground"}`}
                        />
                        <span className="font-medium">{count > 0 ? score.toFixed(1) : "—"}</span>
                        <span className="text-muted-foreground">({count})</span>
                      </div>
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="space-y-1">
                        <Badge variant="outline" className={STATUS_STYLES[s.status]}>
                          {STATUS_LABELS[s.status]}
                        </Badge>
                        <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                          <Mail className="size-3" />
                          <span>
                            {s.notification_status === "sent"
                              ? "Notified"
                              : s.notification_status === "failed"
                                ? "Email failed"
                                : "Email pending"}
                          </span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <Switch
                            size="sm"
                            checked={isShowcased}
                            disabled={s.status === "withdrawn" || isShowcaseBusy || isBulkPending}
                            onCheckedChange={(checked) => void handleToggleShowcase(s, checked)}
                            aria-label={`Showcase ${s.title} for community voting`}
                          />
                          {isShowcaseBusy && <Loader2 className="size-3 animate-spin text-muted-foreground" />}
                        </div>
                        {isShowcased && (
                          <div className="flex flex-wrap items-center gap-1">
                            <Badge variant="secondary" className="h-4 gap-0.5 px-1.5 font-normal text-[10px]">
                              <Vote className="size-2.5" />
                              {s.public_vote_count ?? 0}
                            </Badge>
                            <Badge variant="outline" className="h-4 gap-0.5 px-1.5 font-normal text-[10px]">
                              <MessageSquare className="size-2.5" />
                              {s.public_comment_count ?? 0}
                            </Badge>
                          </div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="flex items-center gap-1.5">
                        {s.status === "accepted" && (
                          <>
                            <Button
                              size="sm"
                              variant={s.promoted_confirmation_id ? "secondary" : "outline"}
                              className="h-7 gap-1 px-2 text-xs"
                              disabled={isBusy}
                              onClick={() => void handlePromote(s)}
                              title="Promote accepted speaker to Speaker Confirmation"
                            >
                              {isBusy ? <Loader2 className="size-3 animate-spin" /> : <UserCheck className="size-3" />}
                              {s.promoted_confirmation_id ? "Promoted" : "Promote"}
                            </Button>
                            <Button
                              size="sm"
                              variant={s.assigned_session_id ? "secondary" : "outline"}
                              className="h-7 gap-1 px-2 text-xs"
                              disabled={isBusy}
                              onClick={() => setSlotTarget(s)}
                              title="Assign to event Agenda & Live Agenda"
                            >
                              <CalendarPlus className="size-3" />
                              {s.assigned_session_id ? "Scheduled" : "Slot"}
                            </Button>
                          </>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-7 text-muted-foreground hover:text-destructive"
                          disabled={isBusy}
                          onClick={() => setDeleteTarget(s)}
                          aria-label={`Delete ${s.title}`}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <CfpSlotAssignmentDialog
        open={Boolean(slotTarget)}
        onOpenChange={(open) => !open && setSlotTarget(null)}
        event={event}
        submission={slotTarget}
        onAssigned={onRefresh}
      />

      <CfpBulkEmailDialog
        open={bulkEmailOpen}
        onOpenChange={setBulkEmailOpen}
        event={event}
        submissions={submissions}
        preselectedIds={selectedList.length > 0 ? selectedList : undefined}
        onDispatched={onRefresh}
      />

      <CfpAiCurationDialog
        open={aiCurationOpen}
        onOpenChange={setAiCurationOpen}
        event={event}
        submissions={submissions}
        onApplied={onRefresh}
      />

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete CFP Proposal?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes &ldquo;{deleteTarget?.title}&rdquo;, its speaker identity record, and all
              committee reviews. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleConfirmDelete}
            >
              Delete Proposal
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
