"use client";

import { type FormEvent, useState } from "react";

import {
  Check,
  Clock,
  ExternalLink,
  Globe,
  Info,
  Loader2,
  Lock,
  MessageSquare,
  Send,
  Trash2,
  User,
  Users,
  Vote,
} from "lucide-react";
import { siGithub } from "simple-icons";
import { toast } from "sonner";

import { GoogleButton } from "@/app/(main)/auth/_components/social-auth/google-button";
import { SimpleIcon } from "@/components/simple-icon";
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
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { CfpPublicCommentView, CfpPublicShowcaseProposal, CfpVotingWindowEvaluation } from "@/lib/cfp/types";
import { cn, getInitials } from "@/lib/utils";
import { createCfpPublicCommentAction, deleteOwnCfpPublicCommentAction } from "@/server/cfp-voting-actions";

const MIN_COMMENT_LENGTH = 5;
const MAX_COMMENT_LENGTH = 1500;

interface CfpProposalDetailSheetProps {
  eventId: string;
  proposal: CfpPublicShowcaseProposal | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  votingWindow: CfpVotingWindowEvaluation;
  isSignedIn: boolean;
  isAuthLoading: boolean;
  isVoted: boolean;
  hasOtherVote: boolean;
  isVoting: boolean;
  canViewCounts: boolean;
  voteCount?: number;
  countsUnavailable?: boolean;
  comments: CfpPublicCommentView[];
  commentsUnavailable: boolean;
  onRequestVote: (submissionId: string) => void;
  onRequestRemoveVote: () => void;
  onCommentCreated: (submissionId: string, comment: CfpPublicCommentView) => void;
  onCommentDeleted: (submissionId: string, commentId: string) => void;
}

function safeHttpUrl(raw?: string | null): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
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

function getEcosystemBadgeClass(ecosystem: string): string {
  const eco = ecosystem.toLowerCase();
  if (eco.includes("gde") || eco.includes("developer expert")) {
    return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300";
  }
  if (eco.includes("googler") || eco.includes("google employee")) {
    return "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300";
  }
  if (eco.includes("wtm") || eco.includes("women techmakers")) {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  }
  if (eco.includes("gdgoc") || eco.includes("gdsc") || eco.includes("developer student")) {
    return "border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300";
  }
  if (eco.includes("gdg") || eco.includes("developer group")) {
    return "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300";
  }
  return "border-border bg-secondary text-secondary-foreground";
}

function XIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 24.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

export function CfpProposalDetailSheet({
  eventId,
  proposal,
  open,
  onOpenChange,
  votingWindow,
  isSignedIn,
  isAuthLoading,
  isVoted,
  hasOtherVote,
  isVoting,
  canViewCounts,
  voteCount,
  countsUnavailable,
  comments,
  commentsUnavailable,
  onRequestVote,
  onRequestRemoveVote,
  onCommentCreated,
  onCommentDeleted,
}: CfpProposalDetailSheetProps) {
  const [trackedProposalId, setTrackedProposalId] = useState<string | null>(proposal?.id ?? null);
  const [commentBody, setCommentBody] = useState("");
  const [commentError, setCommentError] = useState<string | null>(null);
  const [isPostingComment, setIsPostingComment] = useState(false);
  const [pendingDeleteCommentId, setPendingDeleteCommentId] = useState<string | null>(null);
  const [isDeletingComment, setIsDeletingComment] = useState(false);

  if ((proposal?.id ?? null) !== trackedProposalId) {
    setTrackedProposalId(proposal?.id ?? null);
    setCommentBody("");
    setCommentError(null);
    setPendingDeleteCommentId(null);
  }

  const trimmedLength = commentBody.trim().length;
  const callbackUrl = `/events/${eventId}/cfp/vote`;

  async function handleSubmitComment(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!proposal || !votingWindow.canComment) return;

    const trimmed = commentBody.trim();
    if (trimmed.length < MIN_COMMENT_LENGTH) {
      setCommentError(`Please enter at least ${MIN_COMMENT_LENGTH} characters.`);
      return;
    }
    if (trimmed.length > MAX_COMMENT_LENGTH) {
      setCommentError(`Feedback must be ${MAX_COMMENT_LENGTH.toLocaleString()} characters or fewer.`);
      return;
    }

    setCommentError(null);
    setIsPostingComment(true);
    try {
      const res = await createCfpPublicCommentAction({
        event_id: eventId,
        submission_id: proposal.id,
        body: trimmed,
      });
      if (!res.success || !res.comment) {
        const message = res.error || "Failed to post your feedback comment.";
        setCommentError(message);
        toast.error(message);
        return;
      }
      onCommentCreated(proposal.id, res.comment);
      setCommentBody("");
      toast.success("Feedback posted anonymously.");
    } catch {
      const message = "Failed to post your feedback comment. Please try again.";
      setCommentError(message);
      toast.error(message);
    } finally {
      setIsPostingComment(false);
    }
  }

  async function handleConfirmDeleteComment() {
    if (!proposal || !pendingDeleteCommentId) return;
    setIsDeletingComment(true);
    try {
      const res = await deleteOwnCfpPublicCommentAction(pendingDeleteCommentId);
      if (!res.success) {
        toast.error(res.error || "Failed to delete your comment.");
        return;
      }
      onCommentDeleted(proposal.id, pendingDeleteCommentId);
      setPendingDeleteCommentId(null);
      toast.success("Feedback comment deleted.");
    } catch {
      toast.error("Failed to delete your comment. Please try again.");
    } finally {
      setIsDeletingComment(false);
    }
  }

  const slidesUrl = safeHttpUrl(proposal?.slides_url);
  const speakerAvatarUrl = safeHttpUrl(proposal?.speaker_avatar_url);
  const linkedinUrl = safeHttpUrl(proposal?.speaker_linkedin_url);
  const twitterUrl = safeHttpUrl(proposal?.speaker_twitter_url);
  const githubUrl = safeHttpUrl(proposal?.speaker_github_url);
  const portfolioUrl = safeHttpUrl(proposal?.speaker_portfolio_url);
  const hasSocialLinks = Boolean(linkedinUrl || twitterUrl || githubUrl || portfolioUrl);

  const voteActionLabel = isVoted ? "Voted" : hasOtherVote ? "Switch Vote" : "Vote";

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className="flex h-full w-full max-w-full flex-col gap-0 p-0 sm:max-w-xl lg:max-w-2xl"
        >
          {proposal ? (
            <>
              <SheetHeader className="shrink-0 space-y-2.5 border-border/60 border-b px-5 py-4 pr-12 sm:px-6">
                <div className="flex flex-wrap items-center gap-1.5">
                  {proposal.track && (
                    <Badge variant="secondary" className="max-w-full whitespace-normal font-normal text-xs">
                      {proposal.track}
                    </Badge>
                  )}
                  {proposal.format && (
                    <Badge variant="outline" className="max-w-full whitespace-normal font-normal text-xs">
                      {proposal.format}
                    </Badge>
                  )}
                  {proposal.duration_minutes ? (
                    <Badge variant="outline" className="gap-1 font-normal text-xs">
                      <Clock className="size-3 shrink-0" aria-hidden="true" />
                      {proposal.duration_minutes} mins
                    </Badge>
                  ) : null}
                  {proposal.level && (
                    <Badge variant="outline" className="font-normal text-xs">
                      {proposal.level}
                    </Badge>
                  )}
                  {proposal.language && (
                    <Badge variant="outline" className="font-normal text-xs">
                      {proposal.language}
                    </Badge>
                  )}
                </div>
                <SheetTitle className="break-words text-left font-bold text-lg leading-snug sm:text-xl">
                  {proposal.title}
                </SheetTitle>
                <SheetDescription className="break-words text-left text-xs sm:text-sm">
                  by <span className="font-medium text-foreground">{proposal.speaker_name}</span>
                  {proposal.speaker_company ? ` · ${proposal.speaker_company}` : ""}
                  {proposal.co_speakers && proposal.co_speakers.length > 0
                    ? ` + ${proposal.co_speakers.map((co) => co.name).join(", ")}`
                    : ""}
                </SheetDescription>
              </SheetHeader>

              <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
                {/* Inline Vote Action Bar */}
                <div
                  className={cn(
                    "flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between",
                    isVoted ? "border-primary/40 bg-primary/5" : "border-border/70 bg-muted/20",
                  )}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {canViewCounts && !countsUnavailable && typeof voteCount === "number" ? (
                        <span className="font-semibold text-foreground text-sm tabular-nums">
                          {voteCount} {voteCount === 1 ? "vote" : "votes"}
                        </span>
                      ) : null}
                      {!canViewCounts && (
                        <span className="inline-flex items-center gap-1 text-muted-foreground text-xs">
                          <Lock className="size-3 shrink-0" aria-hidden="true" />
                          Blind tally — counts revealed when voting closes
                        </span>
                      )}
                      {canViewCounts && countsUnavailable && (
                        <span className="inline-flex items-center gap-1 text-muted-foreground text-xs">
                          <Info className="size-3 shrink-0" aria-hidden="true" />
                          Vote count temporarily unavailable
                        </span>
                      )}
                      {isVoted && (
                        <Badge variant="outline" className="border-primary/40 bg-primary/10 text-primary text-xs">
                          <Check className="mr-1 size-3 shrink-0" aria-hidden="true" />
                          Your current vote
                        </Badge>
                      )}
                    </div>
                    <p className="text-muted-foreground text-xs">
                      {votingWindow.canVote
                        ? "Anonymous · 1 vote per Google account (changeable until voting closes)."
                        : votingWindow.state === "upcoming"
                          ? "Voting has not started yet."
                          : "Voting has closed for this event."}
                    </p>
                  </div>

                  {votingWindow.canVote && (
                    <div className="flex flex-wrap items-center gap-2">
                      {isVoted ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isVoting}
                          onClick={onRequestRemoveVote}
                        >
                          {isVoting ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null}
                          Remove Vote
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isVoting}
                          onClick={() => onRequestVote(proposal.id)}
                          className="gap-1.5"
                        >
                          {isVoting ? (
                            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Vote className="size-3.5" aria-hidden="true" />
                          )}
                          {voteActionLabel}
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                {/* Abstract */}
                <section className="space-y-2" aria-labelledby="proposal-abstract-heading">
                  <h3 id="proposal-abstract-heading" className="font-semibold text-foreground text-sm tracking-tight">
                    Abstract
                  </h3>
                  <p className="whitespace-pre-wrap break-words text-foreground/90 text-sm leading-relaxed">
                    {proposal.abstract}
                  </p>
                </section>

                {/* Session Outline */}
                {proposal.outline?.trim() && (
                  <section className="space-y-2" aria-labelledby="proposal-outline-heading">
                    <h3 id="proposal-outline-heading" className="font-semibold text-foreground text-sm tracking-tight">
                      Session Outline
                    </h3>
                    <div className="whitespace-pre-wrap break-words rounded-xl border border-border/60 bg-muted/20 p-4 text-muted-foreground text-sm leading-relaxed">
                      {proposal.outline.trim()}
                    </div>
                  </section>
                )}

                {/* Reference Slides URL */}
                {slidesUrl && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="h-auto min-h-8 max-w-full whitespace-normal gap-1.5 py-1.5 text-left"
                    >
                      <a href={slidesUrl} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                        View Reference Slides / Materials
                      </a>
                    </Button>
                  </div>
                )}

                {/* Tags */}
                {proposal.tags && proposal.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {proposal.tags.map((tag) => (
                      <Badge
                        key={tag}
                        variant="secondary"
                        className="max-w-full break-words whitespace-normal font-normal text-xs"
                      >
                        #{tag}
                      </Badge>
                    ))}
                  </div>
                )}

                {/* Public Speaker Profile(s) */}
                <section
                  className="space-y-3 border-border/60 border-t pt-5"
                  aria-labelledby="proposal-speakers-heading"
                >
                  <h3
                    id="proposal-speakers-heading"
                    className="flex items-center gap-2 font-semibold text-foreground text-sm tracking-tight"
                  >
                    <Users className="size-4 shrink-0 text-primary" aria-hidden="true" />
                    {proposal.co_speakers && proposal.co_speakers.length > 0 ? "Speakers" : "Speaker"}
                  </h3>

                  {/* Primary speaker */}
                  <div className="space-y-3 rounded-xl border border-border/70 bg-card p-4">
                    <div className="flex items-start gap-3.5">
                      <Avatar size="lg" className="size-12 shrink-0">
                        {speakerAvatarUrl && <AvatarImage src={speakerAvatarUrl} alt={proposal.speaker_name} />}
                        <AvatarFallback className="bg-primary/10 font-semibold text-primary text-sm">
                          {getInitials(proposal.speaker_name)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="break-words font-semibold text-foreground text-sm">{proposal.speaker_name}</p>
                          {proposal.speaker_google_ecosystem && (
                            <>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "max-w-full whitespace-normal text-[10px]",
                                  getEcosystemBadgeClass(proposal.speaker_google_ecosystem),
                                )}
                              >
                                {proposal.speaker_google_ecosystem}
                              </Badge>
                              {proposal.speaker_google_ecosystem_details && (
                                <span className="break-words text-[11px] text-muted-foreground">
                                  ({proposal.speaker_google_ecosystem_details})
                                </span>
                              )}
                            </>
                          )}
                        </div>
                        {(proposal.speaker_job_title || proposal.speaker_company) && (
                          <p className="break-words text-muted-foreground text-xs">
                            {[proposal.speaker_job_title, proposal.speaker_company].filter(Boolean).join(" @ ")}
                          </p>
                        )}
                        {hasSocialLinks && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {linkedinUrl && (
                              <a
                                href={linkedinUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`${proposal.speaker_name} on LinkedIn`}
                                title="LinkedIn"
                                className="inline-flex size-7 items-center justify-center rounded-lg border border-border/60 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <span className="font-bold text-[11px] leading-none">in</span>
                              </a>
                            )}
                            {twitterUrl && (
                              <a
                                href={twitterUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`${proposal.speaker_name} on X`}
                                title="X / Twitter"
                                className="inline-flex size-7 items-center justify-center rounded-lg border border-border/60 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <XIcon className="size-3" />
                              </a>
                            )}
                            {githubUrl && (
                              <a
                                href={githubUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`${proposal.speaker_name} on GitHub`}
                                title="GitHub"
                                className="inline-flex size-7 items-center justify-center rounded-lg border border-border/60 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <SimpleIcon icon={siGithub} className="size-3.5 fill-current" aria-hidden="true" />
                              </a>
                            )}
                            {portfolioUrl && (
                              <a
                                href={portfolioUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`${proposal.speaker_name} portfolio website`}
                                title="Portfolio / Website"
                                className="inline-flex size-7 items-center justify-center rounded-lg border border-border/60 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <Globe className="size-3.5" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {proposal.speaker_bio?.trim() && (
                      <p className="whitespace-pre-wrap break-words text-muted-foreground text-xs leading-relaxed sm:text-sm">
                        {proposal.speaker_bio.trim()}
                      </p>
                    )}
                  </div>

                  {/* Co-speakers */}
                  {proposal.co_speakers?.map((co, idx) => {
                    const coAvatarUrl = safeHttpUrl(co.avatar_url);
                    return (
                      <div
                        key={`${co.name}-${idx}`}
                        className="space-y-2.5 rounded-xl border border-border/70 bg-muted/15 p-4"
                      >
                        <div className="flex items-start gap-3">
                          <Avatar className="size-10 shrink-0">
                            {coAvatarUrl && <AvatarImage src={coAvatarUrl} alt={co.name} />}
                            <AvatarFallback className="bg-muted font-semibold text-muted-foreground text-xs">
                              {getInitials(co.name)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="break-words font-medium text-foreground text-sm">{co.name}</p>
                              <Badge variant="outline" className="text-[10px]">
                                Co-speaker
                              </Badge>
                            </div>
                            {(co.job_title || co.company) && (
                              <p className="break-words text-muted-foreground text-xs">
                                {[co.job_title, co.company].filter(Boolean).join(" @ ")}
                              </p>
                            )}
                          </div>
                        </div>
                        {co.bio?.trim() && (
                          <p className="whitespace-pre-wrap break-words text-muted-foreground text-xs leading-relaxed">
                            {co.bio.trim()}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </section>

                {/* Anonymous Material Feedback Section */}
                <section
                  className="space-y-4 border-border/60 border-t pt-5"
                  aria-labelledby="proposal-feedback-heading"
                >
                  <div className="space-y-1">
                    <h3
                      id="proposal-feedback-heading"
                      className="flex flex-wrap items-center gap-2 font-semibold text-foreground text-sm tracking-tight"
                    >
                      <MessageSquare className="size-4 shrink-0 text-primary" aria-hidden="true" />
                      Anonymous Material Feedback
                      <Badge variant="secondary" className="text-xs tabular-nums">
                        {commentsUnavailable ? "—" : comments.length}
                      </Badge>
                    </h3>
                    <p className="text-muted-foreground text-xs leading-relaxed">
                      Share constructive feedback or suggestions on the talk materials &amp; outline. All comments are
                      posted anonymously as <span className="font-medium text-foreground">Community Member</span>.
                    </p>
                  </div>

                  {commentsUnavailable ? (
                    <div className="flex items-start gap-2 rounded-xl border border-border/60 bg-muted/30 p-3.5 text-muted-foreground text-xs">
                      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      <span>Feedback comments are temporarily unavailable. Please check back shortly.</span>
                    </div>
                  ) : comments.length > 0 ? (
                    <ul className="space-y-3">
                      {comments.map((comment) => (
                        <li key={comment.id} className="space-y-2 rounded-xl border border-border/70 bg-muted/20 p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                              <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-border/60 bg-background px-2 py-0.5 font-medium text-foreground text-xs">
                                <User className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                                <span className="truncate">{comment.display_label}</span>
                              </span>
                              {comment.is_mine && (
                                <Badge variant="secondary" className="text-[10px]">
                                  Your comment
                                </Badge>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] text-muted-foreground">
                                {formatWibDateTime(comment.created_at)}
                              </span>
                              {comment.is_mine && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  aria-label="Delete your feedback comment"
                                  className="text-muted-foreground hover:text-destructive"
                                  onClick={() => setPendingDeleteCommentId(comment.id)}
                                >
                                  <Trash2 className="size-3.5" aria-hidden="true" />
                                </Button>
                              )}
                            </div>
                          </div>
                          <p className="whitespace-pre-wrap break-words text-foreground/90 text-sm leading-relaxed">
                            {comment.body}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="rounded-xl border border-border/60 border-dashed bg-muted/15 px-4 py-6 text-center text-muted-foreground text-xs">
                      No feedback yet. Share constructive suggestions on the abstract, outline, or pacing.
                    </div>
                  )}

                  {/* Comment Composer */}
                  {votingWindow.canComment ? (
                    isAuthLoading ? (
                      <Skeleton
                        role="status"
                        aria-label="Checking sign-in status"
                        className="h-24 w-full rounded-xl"
                        aria-busy="true"
                      />
                    ) : !isSignedIn ? (
                      <div className="space-y-3 rounded-xl border border-border/70 bg-card p-4">
                        <p className="text-muted-foreground text-xs leading-relaxed">
                          Sign in with Google to leave anonymous feedback on this proposal&apos;s materials and outline.
                          Your name and email are never displayed publicly.
                        </p>
                        <GoogleButton callbackUrl={callbackUrl} className="w-full sm:w-auto" />
                      </div>
                    ) : (
                      <form
                        onSubmit={(e) => void handleSubmitComment(e)}
                        className="space-y-3 rounded-xl border border-border/70 bg-card p-4"
                      >
                        <div className="space-y-1.5">
                          <Label htmlFor="cfp-feedback-body" className="text-xs">
                            Post anonymous feedback
                          </Label>
                          <Textarea
                            id="cfp-feedback-body"
                            value={commentBody}
                            onChange={(e) => {
                              setCommentBody(e.target.value);
                              if (commentError) setCommentError(null);
                            }}
                            placeholder="Share feedback on the abstract, outline, pacing, or takeaways..."
                            rows={3}
                            maxLength={MAX_COMMENT_LENGTH}
                            disabled={isPostingComment}
                            aria-invalid={Boolean(commentError)}
                            aria-describedby="cfp-feedback-meta"
                          />
                          <div
                            id="cfp-feedback-meta"
                            className="flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            {commentError ? (
                              <span role="alert" className="text-destructive">
                                {commentError}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">
                                Min {MIN_COMMENT_LENGTH} characters · Displayed as Community Member
                              </span>
                            )}
                            <span
                              className={cn(
                                "ml-auto tabular-nums",
                                trimmedLength > MAX_COMMENT_LENGTH ? "text-destructive" : "text-muted-foreground",
                              )}
                            >
                              {trimmedLength} / {MAX_COMMENT_LENGTH}
                            </span>
                          </div>
                        </div>
                        <div className="flex justify-end">
                          <Button
                            type="submit"
                            size="sm"
                            disabled={isPostingComment || trimmedLength < MIN_COMMENT_LENGTH}
                            className="gap-1.5"
                          >
                            {isPostingComment ? (
                              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Send className="size-3.5" aria-hidden="true" />
                            )}
                            Post Anonymously
                          </Button>
                        </div>
                      </form>
                    )
                  ) : (
                    <div className="flex items-start gap-2 rounded-xl border border-border/60 bg-muted/20 px-4 py-3 text-muted-foreground text-xs">
                      <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {votingWindow.state === "upcoming"
                          ? "Comments open when voting starts."
                          : "Feedback comments are closed for this event."}
                      </span>
                    </div>
                  )}
                </section>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={Boolean(pendingDeleteCommentId)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !isDeletingComment) setPendingDeleteCommentId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete feedback comment?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes your anonymous feedback comment from this proposal.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeletingComment}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isDeletingComment}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmDeleteComment();
              }}
            >
              {isDeletingComment ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null}
              Delete Comment
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
