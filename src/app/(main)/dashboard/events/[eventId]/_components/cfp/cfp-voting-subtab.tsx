"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  AlertCircle,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  Trophy,
  Vote,
} from "lucide-react";
import { toast } from "sonner";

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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import type { CfpOrganizerCommentView, CfpPublicShowcaseProposal, CfpSubmissionStatus } from "@/lib/cfp/types";
import { isCfpVotingWindowOpen } from "@/lib/cfp/validation";
import { formatFirestoreDate } from "@/lib/date-utils";
import type { FirestoreEvent } from "@/lib/firestore/types";
import {
  deleteCfpPublicCommentAction,
  getEventCfpVotingDashboardAction,
  moderateCfpPublicCommentAction,
  setCfpProposalsShowcaseAction,
  syncCfpShowcaseSnapshotsAction,
} from "@/server/cfp-voting-actions";

import { CfpVotingSubtabSkeleton } from "./cfp-skeletons";

interface ProposalMeta {
  status: string;
  avg_score: number;
  review_count: number;
}

const STATUS_LABELS: Record<CfpSubmissionStatus, string> = {
  submitted: "Submitted",
  under_review: "Under Review",
  accepted: "Accepted",
  waitlisted: "Waitlisted",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

const STATUS_STYLES: Record<CfpSubmissionStatus, string> = {
  submitted: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  under_review: "border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
  accepted: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  waitlisted: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  rejected: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  withdrawn: "border-border bg-muted text-muted-foreground",
};

interface CfpVotingSubtabProps {
  event: FirestoreEvent;
  onRefreshSubmissions?: () => void;
}

export function CfpVotingSubtab({ event, onRefreshSubmissions }: CfpVotingSubtabProps) {
  const eventId = String(event.id);
  const publicVotingUrl = `https://gdgjakarta.com/events/${eventId}/cfp/vote`;

  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showcasedProposals, setShowcasedProposals] = useState<CfpPublicShowcaseProposal[]>([]);
  const [proposalMeta, setProposalMeta] = useState<Record<string, ProposalMeta>>({});
  const [voteCounts, setVoteCounts] = useState<Record<string, number>>({});
  const [totalVotes, setTotalVotes] = useState(0);
  const [comments, setComments] = useState<CfpOrganizerCommentView[]>([]);

  const [isSyncing, setIsSyncing] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [commentProposalFilter, setCommentProposalFilter] = useState<string>("all");
  const [commentStatusFilter, setCommentStatusFilter] = useState<"all" | "visible" | "hidden">("all");
  const [hideTarget, setHideTarget] = useState<CfpOrganizerCommentView | null>(null);
  const [hideReason, setHideReason] = useState("");
  const [moderatingId, setModeratingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CfpOrganizerCommentView | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getEventCfpVotingDashboardAction(eventId);
      if (!res.success) {
        setError(res.error || "Failed to load community voting dashboard.");
        return;
      }
      setError(null);
      setShowcasedProposals(res.showcasedProposals ?? []);
      setProposalMeta(res.proposalMeta ?? {});
      setVoteCounts(res.voteCounts ?? {});
      setTotalVotes(res.totalVotes ?? 0);
      setComments(res.comments ?? []);
    } catch {
      setError("Failed to load community voting dashboard.");
    } finally {
      setLoading(false);
      setHasLoaded(true);
    }
  }, [eventId]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const votingWindow = useMemo(() => isCfpVotingWindowOpen(event.cfp_config), [event.cfp_config]);

  const votingStatusMeta = useMemo(() => {
    switch (votingWindow.state) {
      case "open":
        return {
          label: "Open",
          pillClass: "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
          dotClass: "bg-emerald-500",
        };
      case "upcoming":
        return {
          label: "Scheduled",
          pillClass: "border-blue-500/35 bg-blue-500/12 text-blue-700 dark:text-blue-300",
          dotClass: "bg-blue-500",
        };
      case "closed":
        return {
          label: "Closed",
          pillClass: "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300",
          dotClass: "bg-rose-500",
        };
      case "draft":
        return {
          label: "Draft",
          pillClass: "border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-300",
          dotClass: "bg-amber-500",
        };
      default:
        return {
          label: "Disabled",
          pillClass:
            "border-zinc-300/80 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-300",
          dotClass: "bg-zinc-400 dark:bg-zinc-500",
        };
    }
  }, [votingWindow.state]);

  const proposalTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of showcasedProposals) {
      map.set(p.id, p.title);
    }
    return map;
  }, [showcasedProposals]);

  const commentCountsByProposal = useMemo(() => {
    const map = new Map<string, { visible: number; hidden: number }>();
    for (const c of comments) {
      const current = map.get(c.submission_id) ?? { visible: 0, hidden: 0 };
      if (c.status === "hidden") {
        current.hidden += 1;
      } else {
        current.visible += 1;
      }
      map.set(c.submission_id, current);
    }
    return map;
  }, [comments]);

  const commentStats = useMemo(() => {
    let visible = 0;
    let hidden = 0;
    for (const c of comments) {
      if (c.status === "hidden") {
        hidden += 1;
      } else {
        visible += 1;
      }
    }
    return { total: comments.length, visible, hidden };
  }, [comments]);

  const leaderboard = useMemo(() => {
    return [...showcasedProposals].sort((a, b) => {
      const votesA = Object.hasOwn(voteCounts, a.id) ? voteCounts[a.id] : 0;
      const votesB = Object.hasOwn(voteCounts, b.id) ? voteCounts[b.id] : 0;
      if (votesB !== votesA) return votesB - votesA;
      return a.title.localeCompare(b.title);
    });
  }, [showcasedProposals, voteCounts]);

  const commentFilterProposals = useMemo(() => {
    const options = showcasedProposals.map((p) => ({ id: p.id, label: p.title }));
    const seen = new Set(options.map((o) => o.id));
    for (const c of comments) {
      if (!seen.has(c.submission_id)) {
        seen.add(c.submission_id);
        options.push({ id: c.submission_id, label: `Removed proposal (${c.submission_id.slice(-6)})` });
      }
    }
    return options;
  }, [showcasedProposals, comments]);

  const filteredComments = useMemo(() => {
    return comments.filter((c) => {
      if (commentProposalFilter !== "all" && c.submission_id !== commentProposalFilter) return false;
      if (commentStatusFilter !== "all" && c.status !== commentStatusFilter) return false;
      return true;
    });
  }, [comments, commentProposalFilter, commentStatusFilter]);

  const handleSyncSnapshots = async () => {
    setIsSyncing(true);
    try {
      const res = await syncCfpShowcaseSnapshotsAction(eventId);
      if (!res.success) {
        toast.error(res.error || "Failed to sync showcase snapshots.");
        return;
      }
      toast.success(`Synced ${res.syncedCount ?? 0} showcased proposal snapshot(s).`);
      await loadDashboard();
      onRefreshSubmissions?.();
    } finally {
      setIsSyncing(false);
    }
  };

  const handleRemoveFromShowcase = async (proposal: CfpPublicShowcaseProposal) => {
    setRemovingId(proposal.id);
    try {
      const res = await setCfpProposalsShowcaseAction(eventId, [proposal.id], false);
      if (!res.success) {
        toast.error(res.error || "Failed to remove proposal from showcase.");
        return;
      }
      toast.success(`Removed "${proposal.title}" from public showcase.`);
      await loadDashboard();
      onRefreshSubmissions?.();
    } finally {
      setRemovingId(null);
    }
  };

  const handleConfirmHideComment = async () => {
    if (!hideTarget) return;
    setModeratingId(hideTarget.id);
    try {
      const trimmedReason = hideReason.trim();
      const res = await moderateCfpPublicCommentAction(hideTarget.id, {
        status: "hidden",
        moderation_reason: trimmedReason || null,
      });
      if (!res.success) {
        toast.error(res.error || "Failed to hide feedback comment.");
        return;
      }
      toast.success("Feedback comment hidden from public view.");
      setHideTarget(null);
      setHideReason("");
      await loadDashboard();
      onRefreshSubmissions?.();
    } finally {
      setModeratingId(null);
    }
  };

  const handleRestoreComment = async (comment: CfpOrganizerCommentView) => {
    setModeratingId(comment.id);
    try {
      const res = await moderateCfpPublicCommentAction(comment.id, {
        status: "visible",
        moderation_reason: null,
      });
      if (!res.success) {
        toast.error(res.error || "Failed to restore feedback comment.");
        return;
      }
      toast.success("Feedback comment restored to public view.");
      await loadDashboard();
      onRefreshSubmissions?.();
    } finally {
      setModeratingId(null);
    }
  };

  const handleConfirmDeleteComment = async () => {
    if (!deleteTarget) return;
    setDeletingId(deleteTarget.id);
    try {
      const res = await deleteCfpPublicCommentAction(deleteTarget.id);
      if (!res.success) {
        toast.error(res.error || "Failed to delete feedback comment.");
        return;
      }
      toast.success("Feedback comment deleted.");
      setDeleteTarget(null);
      await loadDashboard();
      onRefreshSubmissions?.();
    } finally {
      setDeletingId(null);
    }
  };

  if (loading && !hasLoaded) {
    return <CfpVotingSubtabSkeleton />;
  }

  return (
    <div className="space-y-5">
      {/* Header / Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-card p-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Vote className="size-4 text-primary" />
            <h3 className="font-semibold text-base">Community Proposal Voting</h3>
            <Badge
              variant="outline"
              className={`gap-1.5 rounded-full px-2.5 py-0.5 font-medium text-xs ${votingStatusMeta.pillClass}`}
            >
              <span className={`inline-flex size-2 rounded-full ${votingStatusMeta.dotClass}`} />
              {votingStatusMeta.label}
            </Badge>
          </div>
          <p className="text-muted-foreground text-xs">
            Live anonymous vote tallies and member material feedback for showcased proposals.
            {votingWindow.state === "open" && !votingWindow.canViewCounts && (
              <span className="ml-1 font-medium text-foreground">
                Public vote counts are hidden until voting closes; organizer counts stay live.
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-1.5 text-xs"
            onClick={() => {
              navigator.clipboard
                .writeText(publicVotingUrl)
                .then(() => toast.success("Copied public voting link."))
                .catch(() => toast.error("Failed to copy link."));
            }}
          >
            <Copy className="size-3.5" />
            Copy Voting Link
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5 text-xs" asChild>
            <a href={`/events/${eventId}/cfp/vote`} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-3.5" />
              Preview Voting Page
            </a>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="gap-1.5 text-xs"
            disabled={isSyncing || loading}
            onClick={() => void handleSyncSnapshots()}
          >
            {isSyncing ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Sync Latest Details
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8"
            disabled={loading}
            onClick={() => void loadDashboard()}
            aria-label="Refresh voting dashboard"
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-destructive text-sm"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <div>
              <p className="font-medium">Unable to load voting analytics</p>
              <p className="text-xs opacity-90">{error}</p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="border-destructive/40 text-destructive hover:bg-destructive/10"
            onClick={() => void loadDashboard()}
          >
            Retry
          </Button>
        </div>
      )}

      {/* KPI Strip (3 cards) */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="border-border/60">
          <CardContent className="p-4">
            <p className="text-muted-foreground text-xs">Showcased Proposals</p>
            <p className="mt-1 font-bold text-2xl">{showcasedProposals.length}</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Published on public voting page</p>
          </CardContent>
        </Card>
        <Card className="border-border/60">
          <CardContent className="p-4">
            <p className="flex items-center gap-1 text-muted-foreground text-xs">
              <Vote className="size-3.5 text-primary" /> Total Anonymous Votes
            </p>
            <p className="mt-1 font-bold text-2xl text-primary">{totalVotes}</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">1 vote per authenticated member</p>
          </CardContent>
        </Card>
        <Card className="border-border/60">
          <CardContent className="p-4">
            <p className="flex items-center gap-1 text-muted-foreground text-xs">
              <MessageSquare className="size-3.5 text-emerald-500" /> Feedback Comments
            </p>
            <p className="mt-1 font-bold text-2xl">{commentStats.total}</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {commentStats.visible} visible · {commentStats.hidden} hidden
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Ranked Community Leaderboard Card */}
      <Card className="border-border/60">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Trophy className="size-4 text-amber-500" />
            Ranked Community Leaderboard
          </CardTitle>
          <CardDescription className="text-xs">
            Showcased proposals ranked by anonymous community votes alongside committee review scores.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {leaderboard.length === 0 ? (
            <Empty className="m-4 border border-border/60 py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Vote />
                </EmptyMedia>
                <EmptyTitle>No proposals showcased yet</EmptyTitle>
                <EmptyDescription>
                  Select proposals in the Submissions subtab and toggle Public Showcase to publish them on{" "}
                  <span className="font-mono text-xs">/events/{eventId}/cfp/vote</span>.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="overflow-x-auto border-border/60 border-t">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-16 text-xs">Rank</TableHead>
                    <TableHead className="text-xs">Proposal &amp; Speaker</TableHead>
                    <TableHead className="text-xs">Status &amp; Committee Score</TableHead>
                    <TableHead className="text-xs">Community Votes</TableHead>
                    <TableHead className="text-xs">Comments</TableHead>
                    <TableHead className="text-right text-xs">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {leaderboard.map((proposal, index) => {
                    const votes = Object.hasOwn(voteCounts, proposal.id) ? voteCounts[proposal.id] : 0;
                    const votePct = totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0;
                    const meta = Object.hasOwn(proposalMeta, proposal.id) ? proposalMeta[proposal.id] : undefined;
                    const statusKey = (meta?.status ?? "submitted") as CfpSubmissionStatus;
                    const statusLabel = Object.hasOwn(STATUS_LABELS, statusKey) ? STATUS_LABELS[statusKey] : statusKey;
                    const statusStyle = Object.hasOwn(STATUS_STYLES, statusKey)
                      ? STATUS_STYLES[statusKey]
                      : "border-border bg-muted text-muted-foreground";
                    const commentCounts = commentCountsByProposal.get(proposal.id) ?? { visible: 0, hidden: 0 };
                    const isRemoving = removingId === proposal.id;

                    return (
                      <TableRow key={proposal.id}>
                        <TableCell className="align-top font-semibold text-muted-foreground text-xs">
                          #{index + 1}
                        </TableCell>
                        <TableCell className="align-top">
                          <div className="min-w-[200px] max-w-md space-y-1">
                            <p className="truncate font-medium text-foreground text-sm">{proposal.title}</p>
                            <div className="flex flex-wrap items-center gap-1.5 text-muted-foreground text-xs">
                              <span>{proposal.speaker_name}</span>
                              {proposal.track && (
                                <Badge variant="secondary" className="font-normal text-[10px]">
                                  {proposal.track}
                                </Badge>
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="align-top">
                          <div className="space-y-1">
                            <Badge variant="outline" className={statusStyle}>
                              {statusLabel}
                            </Badge>
                            <div className="flex items-center gap-1 text-xs">
                              <Star
                                className={`size-3.5 ${
                                  (meta?.review_count ?? 0) > 0
                                    ? "fill-amber-400 text-amber-500"
                                    : "text-muted-foreground"
                                }`}
                              />
                              <span className="font-medium">
                                {(meta?.review_count ?? 0) > 0 ? (meta?.avg_score ?? 0).toFixed(1) : "—"}
                              </span>
                              <span className="text-muted-foreground">({meta?.review_count ?? 0})</span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="align-top">
                          <div className="min-w-[140px] space-y-1.5">
                            <div className="flex items-baseline justify-between gap-2 text-xs">
                              <span className="font-semibold text-foreground">{votes}</span>
                              <span className="text-[11px] text-muted-foreground">{votePct}% share</span>
                            </div>
                            <Progress
                              value={votePct}
                              className="h-1.5 max-w-36"
                              aria-label={`${proposal.title}: ${votePct}% vote share`}
                            />
                          </div>
                        </TableCell>
                        <TableCell className="align-top text-xs">
                          <div className="flex items-center gap-1 text-foreground">
                            <MessageSquare className="size-3.5 text-muted-foreground" />
                            <span className="font-medium">{commentCounts.visible}</span>
                            {commentCounts.hidden > 0 && (
                              <span className="text-[11px] text-muted-foreground">
                                (+{commentCounts.hidden} hidden)
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right align-top">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-xs"
                            disabled={isRemoving}
                            onClick={() => void handleRemoveFromShowcase(proposal)}
                          >
                            {isRemoving ? <Loader2 className="size-3 animate-spin" /> : <EyeOff className="size-3" />}
                            Remove
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Anonymous Material Feedback Moderation Card */}
      <Card className="border-border/60">
        <CardHeader className="space-y-3 pb-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-sm">
              <MessageSquare className="size-4 text-primary" />
              Anonymous Material Feedback Moderation
            </CardTitle>
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <ShieldCheck className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              Comments and votes are strictly anonymized. Neither voter nor commenter identities are displayed.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={commentProposalFilter} onValueChange={setCommentProposalFilter}>
              <SelectTrigger aria-label="Filter feedback by proposal" className="h-9 w-64 text-xs">
                <SelectValue placeholder="Filter by proposal" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Proposals</SelectItem>
                {commentFilterProposals.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={commentStatusFilter}
              onValueChange={(v) => setCommentStatusFilter(v as "all" | "visible" | "hidden")}
            >
              <SelectTrigger aria-label="Filter feedback by moderation status" className="h-9 w-36 text-xs">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="visible">Visible</SelectItem>
                <SelectItem value="hidden">Hidden</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {filteredComments.length === 0 ? (
            <Empty className="border border-border/60 py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <MessageSquare />
                </EmptyMedia>
                <EmptyTitle>No feedback comments found</EmptyTitle>
                <EmptyDescription>
                  {comments.length === 0
                    ? "Authenticated members can share anonymous feedback on showcased proposals once comments are enabled."
                    : "Adjust the proposal or status filters to see more comments."}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            filteredComments.map((comment) => {
              const proposalTitle = proposalTitleMap.get(comment.submission_id) ?? "Removed proposal";
              const isHidden = comment.status === "hidden";
              const isBusy = moderatingId === comment.id || deletingId === comment.id;

              return (
                <div
                  key={comment.id}
                  className={`space-y-2.5 rounded-lg border p-3.5 ${
                    isHidden ? "border-amber-500/30 bg-amber-500/5" : "border-border/60 bg-background"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Badge variant="secondary" className="max-w-xs truncate font-normal">
                        {proposalTitle}
                      </Badge>
                      <span className="font-medium text-foreground">{comment.display_label}</span>
                      <span className="text-muted-foreground">•</span>
                      <span className="text-muted-foreground">
                        {formatFirestoreDate(comment.created_at, "dd MMM yyyy, HH:mm")} WIB
                      </span>
                    </div>
                    <Badge
                      variant="outline"
                      className={
                        isHidden
                          ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                          : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      }
                    >
                      {isHidden ? "Hidden" : "Visible"}
                    </Badge>
                  </div>

                  <p className="whitespace-pre-wrap break-words text-foreground text-sm">{comment.body}</p>

                  {comment.moderation_reason && (
                    <p className="rounded-md bg-muted/60 px-2.5 py-1.5 text-muted-foreground text-xs">
                      <span className="font-medium text-foreground">Moderation reason:</span>{" "}
                      {comment.moderation_reason}
                    </p>
                  )}

                  <div className="flex items-center justify-end gap-1.5 pt-0.5">
                    {isHidden ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 px-2.5 text-xs"
                        disabled={isBusy}
                        onClick={() => void handleRestoreComment(comment)}
                      >
                        {moderatingId === comment.id ? (
                          <Loader2 className="size-3 animate-spin" />
                        ) : (
                          <Eye className="size-3" />
                        )}
                        Restore
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 px-2.5 text-xs"
                        disabled={isBusy}
                        onClick={() => {
                          setHideTarget(comment);
                          setHideReason("");
                        }}
                      >
                        <EyeOff className="size-3" />
                        Hide
                      </Button>
                    )}

                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-7 text-muted-foreground hover:text-destructive"
                      disabled={isBusy}
                      onClick={() => setDeleteTarget(comment)}
                      aria-label="Delete feedback comment"
                    >
                      {deletingId === comment.id ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="size-3.5" />
                      )}
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Hide Comment Dialog (optional moderation reason) */}
      <Dialog
        open={Boolean(hideTarget)}
        onOpenChange={(open) => {
          if (!open && !moderatingId) {
            setHideTarget(null);
            setHideReason("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hide Feedback Comment</DialogTitle>
            <DialogDescription>
              This comment will be hidden from the public voting page. You can restore it anytime.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="cfp-hide-reason" className="text-xs">
              Moderation Reason (Optional)
            </Label>
            <Textarea
              id="cfp-hide-reason"
              value={hideReason}
              onChange={(e) => setHideReason(e.target.value)}
              maxLength={500}
              placeholder="e.g., Off-topic, spam, or violates GDG Jakarta Code of Conduct"
              className="min-h-20 text-sm"
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={Boolean(moderatingId)}
              onClick={() => {
                setHideTarget(null);
                setHideReason("");
              }}
            >
              Cancel
            </Button>
            <Button type="button" disabled={Boolean(moderatingId)} onClick={() => void handleConfirmHideComment()}>
              {moderatingId ? (
                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
              ) : (
                <EyeOff className="mr-1.5 size-3.5" />
              )}
              Hide Comment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Comment Confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deletingId) {
            setDeleteTarget(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Feedback Comment?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes this anonymous community feedback comment. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(deletingId)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={Boolean(deletingId)}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmDeleteComment();
              }}
            >
              {deletingId ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null}
              Delete Comment
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
