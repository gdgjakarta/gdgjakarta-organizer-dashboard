"use client";

import { useMemo, useState } from "react";

import Image from "next/image";
import Link from "next/link";

import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Copy,
  Globe,
  Info,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Mic,
  Search,
  ShieldCheck,
  Users,
  Vote,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { GoogleButton } from "@/app/(main)/auth/_components/social-auth/google-button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  CfpPublicCommentView,
  CfpPublicShowcaseProposal,
  CfpVotingWindowEvaluation,
  EventCfpConfig,
} from "@/lib/cfp/types";
import { cn, getInitials } from "@/lib/utils";
import {
  castCfpPublicVoteAction,
  type PublicShowcaseEvent,
  removeCfpPublicVoteAction,
} from "@/server/cfp-voting-actions";
import { useAuthStore } from "@/stores/auth/auth-provider";

import { CfpProposalDetailSheet } from "./cfp-proposal-detail-sheet";

type SortOption = "default" | "most_voted" | "most_discussed" | "title_asc";

interface PublicCfpVoteViewProps {
  event: PublicShowcaseEvent;
  config: Omit<EventCfpConfig, "late_invite_token_hash">;
  votingWindow: CfpVotingWindowEvaluation;
  proposals: CfpPublicShowcaseProposal[];
  myVotedSubmissionId: string | null;
  myVoteProposalRemoved: boolean;
  voteCounts?: Record<string, number>;
  totalVotes?: number;
  countsUnavailable?: boolean;
  commentsBySubmission: Record<string, CfpPublicCommentView[]>;
  commentsUnavailable: boolean;
}

function safeHttpUrl(raw?: string | null): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

function formatWibDate(iso?: string | null): string {
  if (!iso) return "TBA";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(new Date(parsed));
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

function getStatusPillMeta(state: CfpVotingWindowEvaluation["state"]) {
  if (state === "open") {
    return {
      label: "Voting Open",
      icon: Vote,
      className: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    };
  }
  if (state === "upcoming") {
    return {
      label: "Opening Soon",
      icon: Clock,
      className: "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300",
    };
  }
  return {
    label: "Voting Closed — Results",
    icon: Lock,
    className: "border-border bg-muted text-muted-foreground",
  };
}

export function PublicCfpVoteView({
  event,
  config,
  votingWindow,
  proposals,
  myVotedSubmissionId,
  myVoteProposalRemoved,
  voteCounts,
  totalVotes,
  countsUnavailable = false,
  commentsBySubmission,
  commentsUnavailable,
}: PublicCfpVoteViewProps) {
  const user = useAuthStore((s) => s.user);
  const isAuthLoading = useAuthStore((s) => s.isLoading);

  const eventId = String(event.id);
  const shareUrl = `https://gdgjakarta.com/events/${eventId}/cfp/vote`;
  const callbackUrl = `/events/${eventId}/cfp/vote`;
  const pv = config.public_voting;

  const [currentVoteId, setCurrentVoteId] = useState<string | null>(myVotedSubmissionId);
  const [proposalRemovedNotice, setProposalRemovedNotice] = useState<boolean>(myVoteProposalRemoved);
  const [counts, setCounts] = useState<Record<string, number> | undefined>(voteCounts);
  const [total, setTotal] = useState<number | undefined>(totalVotes);
  const [commentsMap, setCommentsMap] = useState<Record<string, CfpPublicCommentView[]>>(commentsBySubmission);
  const [votingSubmissionId, setVotingSubmissionId] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTrack, setSelectedTrack] = useState("all");
  const [selectedLevel, setSelectedLevel] = useState("all");
  const [sortBy, setSortBy] = useState<SortOption>("default");

  const [activeProposalId, setActiveProposalId] = useState<string | null>(null);
  const [signInDialogOpen, setSignInDialogOpen] = useState(false);

  const canShowCounts = votingWindow.canViewCounts && !countsUnavailable;
  const effectiveSortBy: SortOption = sortBy === "most_voted" && !canShowCounts ? "default" : sortBy;

  const headline = pv?.headline?.trim() || `Community Proposal Voting — ${event.title}`;
  const bannerUrl = config.banner_override_url || event.banner_url || event.picture_url;
  const venueLabel = event.is_virtual
    ? "Virtual Event"
    : [event.venue?.name, event.venue?.city].filter(Boolean).join(", ") || "Jakarta, Indonesia";

  const statusMeta = getStatusPillMeta(votingWindow.state);
  const StatusIcon = statusMeta.icon;

  const tracks = useMemo(() => {
    const set = new Set<string>();
    for (const p of proposals) {
      if (p.track?.trim()) set.add(p.track.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [proposals]);

  const levels = useMemo(() => {
    const set = new Set<string>();
    for (const p of proposals) {
      if (p.level?.trim()) set.add(p.level.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [proposals]);

  const currentVotedProposal = useMemo(
    () => (currentVoteId ? (proposals.find((p) => p.id === currentVoteId) ?? null) : null),
    [currentVoteId, proposals],
  );

  const activeProposal = useMemo(
    () => (activeProposalId ? (proposals.find((p) => p.id === activeProposalId) ?? null) : null),
    [activeProposalId, proposals],
  );

  const getVoteCount = (submissionId: string): number =>
    counts && Object.hasOwn(counts, submissionId) ? counts[submissionId] : 0;

  const getCommentsFor = (submissionId: string): CfpPublicCommentView[] =>
    Object.hasOwn(commentsMap, submissionId) ? commentsMap[submissionId] : [];

  const filteredProposals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = proposals.filter((proposal) => {
      if (selectedTrack !== "all" && proposal.track?.trim() !== selectedTrack) return false;
      if (selectedLevel !== "all" && proposal.level?.trim() !== selectedLevel) return false;
      if (!q) return true;
      const inTags = proposal.tags?.some((t) => t.toLowerCase().includes(q)) ?? false;
      const inCoSpeakers = proposal.co_speakers?.some((c) => c.name.toLowerCase().includes(q)) ?? false;
      return (
        proposal.title.toLowerCase().includes(q) ||
        proposal.abstract.toLowerCase().includes(q) ||
        proposal.speaker_name.toLowerCase().includes(q) ||
        Boolean(proposal.speaker_company?.toLowerCase().includes(q)) ||
        inTags ||
        inCoSpeakers
      );
    });

    if (effectiveSortBy === "title_asc") {
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    if (effectiveSortBy === "most_discussed") {
      return [...list].sort((a, b) => {
        const countA = Object.hasOwn(commentsMap, a.id) ? commentsMap[a.id].length : 0;
        const countB = Object.hasOwn(commentsMap, b.id) ? commentsMap[b.id].length : 0;
        if (countB !== countA) return countB - countA;
        return a.title.localeCompare(b.title);
      });
    }
    if (effectiveSortBy === "most_voted" && canShowCounts) {
      return [...list].sort((a, b) => {
        const votesA = counts && Object.hasOwn(counts, a.id) ? counts[a.id] : 0;
        const votesB = counts && Object.hasOwn(counts, b.id) ? counts[b.id] : 0;
        if (votesB !== votesA) return votesB - votesA;
        return a.title.localeCompare(b.title);
      });
    }
    return list;
  }, [proposals, searchQuery, selectedTrack, selectedLevel, effectiveSortBy, canShowCounts, counts, commentsMap]);

  const hasActiveFilters = Boolean(searchQuery.trim() || selectedTrack !== "all" || selectedLevel !== "all");

  function clearFilters() {
    setSearchQuery("");
    setSelectedTrack("all");
    setSelectedLevel("all");
  }

  async function handleCopyShareLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      toast.success("Voting link copied to clipboard.");
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error("Could not copy link. Please copy it from your browser address bar.");
    }
  }

  async function handleVote(submissionId: string) {
    if (!user) {
      setSignInDialogOpen(true);
      return;
    }
    if (!votingWindow.canVote || votingSubmissionId) return;
    if (currentVoteId === submissionId) {
      setActiveProposalId(submissionId);
      return;
    }

    const wasSwitching = Boolean(currentVoteId);
    setVotingSubmissionId(submissionId);
    try {
      const res = await castCfpPublicVoteAction(eventId, submissionId);
      if (!res.success) {
        toast.error(res.error || "Failed to record your vote.");
        return;
      }
      setCurrentVoteId(res.myVotedSubmissionId ?? submissionId);
      setProposalRemovedNotice(false);
      if (canShowCounts && res.voteCounts) {
        setCounts(res.voteCounts);
        if (typeof res.totalVotes === "number") {
          setTotal(res.totalVotes);
        }
      }
      toast.success(wasSwitching ? "Vote switched anonymously." : "Vote recorded anonymously.");
    } catch {
      toast.error("Failed to record your vote. Please try again.");
    } finally {
      setVotingSubmissionId(null);
    }
  }

  async function handleRemoveVote() {
    if (!user) {
      setSignInDialogOpen(true);
      return;
    }
    if (!votingWindow.canVote || votingSubmissionId) return;

    setVotingSubmissionId("__remove__");
    try {
      const res = await removeCfpPublicVoteAction(eventId);
      if (!res.success) {
        toast.error(res.error || "Failed to remove your vote.");
        return;
      }
      setCurrentVoteId(null);
      setProposalRemovedNotice(false);
      if (canShowCounts && res.voteCounts) {
        setCounts(res.voteCounts);
        if (typeof res.totalVotes === "number") {
          setTotal(res.totalVotes);
        }
      }
      toast.success("Your vote has been removed.");
    } catch {
      toast.error("Failed to remove your vote. Please try again.");
    } finally {
      setVotingSubmissionId(null);
    }
  }

  function handleCommentCreated(submissionId: string, comment: CfpPublicCommentView) {
    setCommentsMap((prev) => {
      const existing = Object.hasOwn(prev, submissionId) ? prev[submissionId] : [];
      return { ...prev, [submissionId]: [...existing, comment] };
    });
  }

  function handleCommentDeleted(submissionId: string, commentId: string) {
    setCommentsMap((prev) => {
      const existing = Object.hasOwn(prev, submissionId) ? prev[submissionId] : [];
      return { ...prev, [submissionId]: existing.filter((c) => c.id !== commentId) };
    });
  }

  // Disabled or Draft state
  if (!votingWindow.canViewShowcase || votingWindow.state === "disabled" || votingWindow.state === "draft") {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center gap-2">
          <Button asChild variant="ghost" size="sm" className="gap-1.5 text-muted-foreground">
            <Link href={`/events/${eventId}`}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to Event
            </Link>
          </Button>
          <Button asChild variant="ghost" size="sm" className="gap-1.5 text-muted-foreground">
            <Link href={`/events/${eventId}/cfp`}>
              <Mic className="size-4" aria-hidden="true" />
              Call for Speakers
            </Link>
          </Button>
        </div>
        <Card className="border-border/70 bg-card shadow-xs">
          <CardContent className="py-14">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Vote className="size-5" aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>Community voting is not open yet</EmptyTitle>
                <EmptyDescription>
                  Proposal voting for <span className="font-medium text-foreground">{event.title}</span> is currently
                  unavailable. Check back once curated talks are published by GDG Jakarta.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <div className="flex flex-wrap justify-center gap-3 pt-1">
                  <Button asChild variant="outline">
                    <Link href={`/events/${eventId}`}>View Event Details</Link>
                  </Button>
                  <Button asChild variant="ghost">
                    <Link href={`/events/${eventId}/cfp`}>View Call for Speakers</Link>
                  </Button>
                </div>
              </EmptyContent>
            </Empty>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 md:py-8 lg:px-8">
      {/* Top Navigation */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="ghost" size="sm" className="gap-1.5 text-muted-foreground">
            <Link href={`/events/${eventId}`}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to Event
            </Link>
          </Button>
          <Button asChild variant="ghost" size="sm" className="gap-1.5 text-muted-foreground">
            <Link href={`/events/${eventId}/cfp`}>
              <Mic className="size-4" aria-hidden="true" />
              Call for Speakers
            </Link>
          </Button>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={() => void handleCopyShareLink()}
        >
          {copiedLink ? (
            <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          ) : (
            <Copy className="size-3.5" aria-hidden="true" />
          )}
          {copiedLink ? "Link Copied" : "Copy Voting Link"}
        </Button>
      </div>

      {/* Hero Banner & Status Header */}
      <header className="mb-6 space-y-5">
        <div className="relative w-full overflow-hidden rounded-2xl border border-border/50 bg-card shadow-xs">
          {bannerUrl ? (
            <div className="relative aspect-[2560/650] w-full">
              <Image
                src={bannerUrl}
                alt={headline}
                fill
                priority
                sizes="(max-width: 768px) 100vw, 1200px"
                className="object-cover"
                unoptimized={!bannerUrl.includes("res.cloudinary.com")}
              />
            </div>
          ) : (
            <div className="flex aspect-[2560/650] min-h-40 w-full flex-col items-center justify-center bg-linear-to-br from-blue-500/10 via-primary/5 to-emerald-500/10 p-6 text-center sm:min-h-0">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary sm:size-14">
                <Vote className="size-6 sm:size-7" aria-hidden="true" />
              </div>
              <p className="mt-2 max-w-full break-words font-semibold text-foreground text-sm sm:text-base">{headline}</p>
            </div>
          )}
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="gap-1.5 font-medium">
              <Calendar className="size-3 shrink-0" aria-hidden="true" />
              {formatWibDate(event.start_date)}
            </Badge>
            <Badge variant="outline" className="max-w-full whitespace-normal text-left gap-1.5">
              {event.is_virtual ? (
                <Globe className="size-3 shrink-0" aria-hidden="true" />
              ) : (
                <MapPin className="size-3 shrink-0" aria-hidden="true" />
              )}
              {venueLabel}
            </Badge>
            <Badge variant="outline" className={cn("gap-1.5 font-medium", statusMeta.className)}>
              <StatusIcon className="size-3 shrink-0" aria-hidden="true" />
              {statusMeta.label}
            </Badge>
            {votingWindow.state === "upcoming" && pv?.open_at && (
              <Badge variant="outline" className="gap-1.5">
                <Clock className="size-3 shrink-0" aria-hidden="true" />
                Opens {formatWibDateTime(pv.open_at)}
              </Badge>
            )}
            {votingWindow.state === "open" && pv?.close_at && (
              <Badge variant="outline" className="gap-1.5">
                <Clock className="size-3 shrink-0" aria-hidden="true" />
                Closes {formatWibDateTime(pv.close_at)}
              </Badge>
            )}
            {votingWindow.state === "closed" && pv?.close_at && (
              <Badge variant="outline" className="gap-1.5">
                <Clock className="size-3 shrink-0" aria-hidden="true" />
                Closed {formatWibDateTime(pv.close_at)}
              </Badge>
            )}
            {canShowCounts && typeof total === "number" && (
              <Badge variant="secondary" className="gap-1.5 font-medium tabular-nums">
                <Vote className="size-3 shrink-0" aria-hidden="true" />
                {total} anonymous {total === 1 ? "vote" : "votes"} cast
              </Badge>
            )}
            {!votingWindow.canViewCounts && (
              <Badge variant="outline" className="max-w-full whitespace-normal text-left gap-1.5 text-muted-foreground">
                <Lock className="size-3 shrink-0" aria-hidden="true" />
                Blind tally — counts revealed when voting closes
              </Badge>
            )}
          </div>

          <h1 className="break-words font-bold text-2xl tracking-tight sm:text-3xl">{headline}</h1>
          <p className="break-words text-muted-foreground text-sm">
            Hosted by <span className="font-medium text-foreground">GDG Jakarta</span> (Google Developer Group Jakarta)
            ·{" "}
            <Link href={`/events/${eventId}`} className="underline underline-offset-4 hover:text-foreground">
              {event.title}
            </Link>
          </p>

          {pv?.intro_text?.trim() && (
            <p className="max-w-3xl whitespace-pre-wrap break-words text-muted-foreground text-sm leading-relaxed">
              {pv.intro_text.trim()}
            </p>
          )}
        </div>

        {/* Rules Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/30 px-4 py-3 text-xs sm:text-sm">
          <div className="flex min-w-0 items-center gap-2 text-muted-foreground">
            <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="break-words">
              Anonymous voting · 1 vote per Google account (changeable until voting closes)
            </span>
          </div>
          <span className="shrink-0 font-medium text-foreground text-xs tabular-nums">
            {proposals.length} curated {proposals.length === 1 ? "proposal" : "proposals"}
          </span>
        </div>

        {/* Unavailable Notices */}
        {(votingWindow.canViewCounts && countsUnavailable) || commentsUnavailable ? (
          <div className="flex flex-col gap-1.5 rounded-xl border border-border/60 bg-muted/20 px-4 py-3 text-muted-foreground text-xs">
            {votingWindow.canViewCounts && countsUnavailable && (
              <p className="flex items-center gap-2">
                <Info className="size-3.5 shrink-0" aria-hidden="true" />
                {votingWindow.state === "closed"
                  ? "Final vote totals are temporarily unavailable right now. Please refresh shortly."
                  : "Live vote totals are temporarily unavailable. You can still browse and cast your vote normally."}
              </p>
            )}
            {commentsUnavailable && (
              <p className="flex items-center gap-2">
                <Info className="size-3.5 shrink-0" aria-hidden="true" />
                Feedback comments are temporarily unavailable right now. Please check back shortly.
              </p>
            )}
          </div>
        ) : null}
      </header>

      {/* Auth / Active Vote Banner */}
      <section className="mb-6" aria-label="Your voting status">
        {isAuthLoading ? (
          <div
            role="status"
            aria-label="Checking sign-in status"
            className="flex flex-col gap-3 rounded-2xl border border-border/60 bg-card p-5 sm:flex-row sm:items-center sm:justify-between"
            aria-busy="true"
          >
            <div className="space-y-2">
              <Skeleton className="h-5 w-48 max-w-full" />
              <Skeleton className="h-4 w-72 max-w-full" />
            </div>
            <Skeleton className="h-11 w-48 max-w-full rounded-lg" />
          </div>
        ) : !user ? (
          <Card className="border-border/70 bg-card shadow-2xs">
            <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1">
                <p className="font-semibold text-foreground text-sm">Sign in to vote or share feedback</p>
                <p className="max-w-2xl text-muted-foreground text-xs leading-relaxed sm:text-sm">
                  Browse all curated proposals and feedback below. Sign in with Google to cast your anonymous vote or
                  share material feedback.
                </p>
              </div>
              <GoogleButton callbackUrl={callbackUrl} className="w-full shrink-0 sm:w-auto" />
            </CardContent>
          </Card>
        ) : currentVotedProposal ? (
          <Card className="border-primary/40 bg-primary/[0.03] shadow-2xs">
            <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="min-w-0 space-y-0.5">
                <p className="flex items-center gap-1.5 font-medium text-primary text-xs uppercase tracking-wide">
                  <Check className="size-3.5 shrink-0" aria-hidden="true" />
                  Your current vote
                </p>
                <p className="truncate font-semibold text-foreground text-sm sm:text-base">
                  {currentVotedProposal.title}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setActiveProposalId(currentVotedProposal.id)}
                >
                  View
                </Button>
                {votingWindow.canVote && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={votingSubmissionId === "__remove__"}
                    onClick={() => void handleRemoveVote()}
                  >
                    {votingSubmissionId === "__remove__" ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : null}
                    Remove Vote
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ) : proposalRemovedNotice ? (
          <Card className="border-amber-500/40 bg-amber-500/10 shadow-2xs">
            <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="flex min-w-0 items-start gap-2.5">
                <AlertTriangle
                  className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300"
                  aria-hidden="true"
                />
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold text-amber-800 text-sm dark:text-amber-200">
                    Your previous selection was removed
                  </p>
                  <p className="break-words text-amber-800/90 text-xs dark:text-amber-200/90">
                    {votingWindow.canVote
                      ? "That proposal is no longer in the showcase. You can pick another proposal while voting is open."
                      : "That proposal is no longer in the showcase."}
                  </p>
                </div>
              </div>
              {votingWindow.canVote && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={votingSubmissionId === "__remove__"}
                  onClick={() => void handleRemoveVote()}
                  className="shrink-0"
                >
                  {votingSubmissionId === "__remove__" ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : null}
                  Remove Vote
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card className="border-border/70 bg-card shadow-2xs">
            <CardContent className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm sm:p-5">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Vote className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>
                  {votingWindow.canVote
                    ? "You haven't voted yet. Pick your favorite proposal below — you can switch anytime before voting closes."
                    : votingWindow.state === "upcoming"
                      ? "Preview the curated proposals below. Voting will open on schedule."
                      : "You did not cast a vote for this event."}
                </span>
              </div>
            </CardContent>
          </Card>
        )}
      </section>

      {/* Search, Filter & Sort Toolbar */}
      {proposals.length > 0 && (
        <section className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12" aria-label="Filter proposals">
          <div className="relative sm:col-span-2 lg:col-span-5">
            <Search
              className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, abstract, speaker, company, or tags..."
              className="h-9 pr-9 pl-9"
              aria-label="Search proposals"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery("")}
                className="-translate-y-1/2 absolute top-1/2 right-2.5 rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="lg:col-span-2">
            <Select value={selectedTrack} onValueChange={setSelectedTrack}>
              <SelectTrigger className="h-9 w-full" aria-label="Filter by track">
                <SelectValue placeholder="All Tracks" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Tracks</SelectItem>
                {tracks.map((track) => (
                  <SelectItem key={track} value={track}>
                    {track}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="lg:col-span-2">
            <Select value={selectedLevel} onValueChange={setSelectedLevel}>
              <SelectTrigger className="h-9 w-full" aria-label="Filter by audience level">
                <SelectValue placeholder="All Levels" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Levels</SelectItem>
                {levels.map((level) => (
                  <SelectItem key={level} value={level}>
                    {level}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <Select value={effectiveSortBy} onValueChange={(v) => setSortBy(v as SortOption)}>
              <SelectTrigger className="h-9 w-full" aria-label="Sort proposals">
                <SelectValue placeholder="Sort by" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">Default Order</SelectItem>
                {canShowCounts && <SelectItem value="most_voted">Most Voted</SelectItem>}
                <SelectItem value="most_discussed">Most Discussed</SelectItem>
                <SelectItem value="title_asc">Title A–Z</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </section>
      )}

      {/* Proposals Grid */}
      {proposals.length === 0 ? (
        <Card className="rounded-2xl border-dashed">
          <CardContent className="py-14">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Mic className="size-5" aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>No proposals showcased yet</EmptyTitle>
                <EmptyDescription>
                  GDG Jakarta organizers are still curating the proposals for community voting. Check back soon!
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/events/${eventId}`}>Back to Event Details</Link>
                </Button>
              </EmptyContent>
            </Empty>
          </CardContent>
        </Card>
      ) : filteredProposals.length === 0 ? (
        <Card className="rounded-2xl border-dashed">
          <CardContent className="py-12">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Search className="size-5" aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>No matching proposals</EmptyTitle>
                <EmptyDescription>
                  No showcased proposals match your current search or filter criteria.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
                  Clear Filters
                </Button>
              </EmptyContent>
            </Empty>
          </CardContent>
        </Card>
      ) : (
        <section aria-label="Showcased talk proposals" className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {filteredProposals.map((proposal) => {
            const isVoted = currentVoteId === proposal.id;
            const isSubmittingThis = votingSubmissionId === proposal.id;
            const speakerAvatar = safeHttpUrl(proposal.speaker_avatar_url);
            const coSpeakerCount = proposal.co_speakers?.length ?? 0;
            const commentsCount = getCommentsFor(proposal.id).length;
            const voteCount = getVoteCount(proposal.id);
            const visibleTags = proposal.tags?.slice(0, 4) ?? [];
            const extraTags = Math.max(0, (proposal.tags?.length ?? 0) - visibleTags.length);
            const voteLabel = isVoted ? "Voted" : currentVoteId ? "Switch Vote" : "Vote";

            return (
              <Card
                key={proposal.id}
                className={cn(
                  "flex h-full min-w-0 flex-col rounded-2xl border p-5 transition-shadow hover:shadow-sm",
                  isVoted ? "border-primary bg-primary/[0.02] ring-1 ring-primary/30" : "border-border/70 bg-card",
                )}
              >
                {/* Speaker Row */}
                <div className="flex items-start gap-3">
                  <Avatar size="lg" className="size-10 shrink-0">
                    {speakerAvatar && <AvatarImage src={speakerAvatar} alt={proposal.speaker_name} />}
                    <AvatarFallback className="bg-primary/10 font-semibold text-primary text-xs">
                      {getInitials(proposal.speaker_name)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate font-medium text-foreground text-sm">{proposal.speaker_name}</span>
                      {coSpeakerCount > 0 && (
                        <Badge variant="outline" className="gap-1 px-1.5 py-0 text-[10px] font-normal">
                          <Users className="size-2.5 shrink-0" aria-hidden="true" />+{coSpeakerCount} co-speaker
                          {coSpeakerCount === 1 ? "" : "s"}
                        </Badge>
                      )}
                    </div>
                    {(proposal.speaker_job_title || proposal.speaker_company) && (
                      <p className="line-clamp-1 text-muted-foreground text-xs">
                        {[proposal.speaker_job_title, proposal.speaker_company].filter(Boolean).join(" @ ")}
                      </p>
                    )}
                    {coSpeakerCount > 0 && proposal.co_speakers && (
                      <p className="line-clamp-1 text-muted-foreground text-[11px]">
                        with {proposal.co_speakers.map((co) => co.name).join(", ")}
                      </p>
                    )}
                  </div>
                </div>

                {/* Metadata Badges */}
                <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                  {proposal.track && (
                    <Badge variant="secondary" className="max-w-full whitespace-normal font-normal text-[11px]">
                      {proposal.track}
                    </Badge>
                  )}
                  {(proposal.format || proposal.duration_minutes) && (
                    <Badge variant="outline" className="max-w-full whitespace-normal font-normal text-[11px]">
                      {proposal.format || `${proposal.duration_minutes} mins`}
                    </Badge>
                  )}
                  {proposal.level && (
                    <Badge variant="outline" className="font-normal text-[11px]">
                      {proposal.level}
                    </Badge>
                  )}
                </div>

                {/* Title & Abstract */}
                <div className="mt-3 min-w-0 flex-1 space-y-2">
                  <h2 className="break-words font-semibold text-base leading-snug tracking-tight sm:text-lg">
                    <button
                      type="button"
                      onClick={() => setActiveProposalId(proposal.id)}
                      className="break-words rounded-sm text-left transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {proposal.title}
                    </button>
                  </h2>
                  <p className="line-clamp-3 break-words text-muted-foreground text-sm leading-relaxed">
                    {proposal.abstract}
                  </p>

                  {visibleTags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {visibleTags.map((tag) => (
                        <Badge key={tag} variant="outline" className="font-normal text-[10px] text-muted-foreground">
                          #{tag}
                        </Badge>
                      ))}
                      {extraTags > 0 && (
                        <Badge variant="outline" className="font-normal text-[10px] text-muted-foreground">
                          +{extraTags}
                        </Badge>
                      )}
                    </div>
                  )}
                </div>

                {/* Footer Actions */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-border/50 border-t pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {votingWindow.canVote && (
                      <Button
                        type="button"
                        size="sm"
                        variant={isVoted ? "secondary" : currentVoteId ? "outline" : "default"}
                        disabled={Boolean(votingSubmissionId)}
                        aria-pressed={isVoted}
                        onClick={() => void handleVote(proposal.id)}
                        className="gap-1.5"
                      >
                        {isSubmittingThis ? (
                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : isVoted ? (
                          <Check className="size-3.5" aria-hidden="true" />
                        ) : (
                          <Vote className="size-3.5" aria-hidden="true" />
                        )}
                        {voteLabel}
                      </Button>
                    )}

                    {canShowCounts && (
                      <Badge variant="secondary" className="h-7 gap-1 px-2.5 font-medium text-xs tabular-nums">
                        <Vote className="size-3 text-muted-foreground" aria-hidden="true" />
                        {voteCount} {voteCount === 1 ? "vote" : "votes"}
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="gap-1.5 text-muted-foreground hover:text-foreground"
                      onClick={() => setActiveProposalId(proposal.id)}
                    >
                      <MessageSquare className="size-3.5" aria-hidden="true" />
                      Feedback ({commentsUnavailable ? "—" : commentsCount})
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => setActiveProposalId(proposal.id)}>
                      View Details
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </section>
      )}

      {/* Proposal Detail & Anonymous Feedback Sheet */}
      <CfpProposalDetailSheet
        eventId={eventId}
        proposal={activeProposal}
        open={Boolean(activeProposal)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setActiveProposalId(null);
        }}
        votingWindow={votingWindow}
        isSignedIn={Boolean(user)}
        isAuthLoading={isAuthLoading}
        isVoted={Boolean(activeProposal && currentVoteId === activeProposal.id)}
        hasOtherVote={Boolean(activeProposal && currentVoteId && currentVoteId !== activeProposal.id)}
        isVoting={Boolean(
          activeProposal && (votingSubmissionId === activeProposal.id || votingSubmissionId === "__remove__"),
        )}
        canViewCounts={canShowCounts}
        voteCount={activeProposal && canShowCounts ? getVoteCount(activeProposal.id) : undefined}
        countsUnavailable={votingWindow.canViewCounts ? countsUnavailable : false}
        comments={activeProposal ? getCommentsFor(activeProposal.id) : []}
        commentsUnavailable={commentsUnavailable}
        onRequestVote={(subId) => {
          if (!user) {
            setSignInDialogOpen(true);
            return;
          }
          void handleVote(subId);
        }}
        onRequestRemoveVote={() => void handleRemoveVote()}
        onCommentCreated={handleCommentCreated}
        onCommentDeleted={handleCommentDeleted}
      />

      {/* Sign-In Dialog for Signed-Out Vote Clicks */}
      <Dialog open={signInDialogOpen} onOpenChange={setSignInDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Sign in to cast your vote</DialogTitle>
            <DialogDescription>
              Use your Google account to submit 1 anonymous vote for{" "}
              <span className="font-medium text-foreground">{event.title}</span>. Your identity is never shown publicly,
              and you can change your vote until voting closes.
            </DialogDescription>
          </DialogHeader>
          <div className="pt-2">
            <GoogleButton callbackUrl={callbackUrl} className="w-full" />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
