"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  Check,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  MessageSquare,
  Search,
  Sparkles,
  Star,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { AccessibilityDetailBlock } from "@/components/accessibility-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { CfpAiConsensus, CfpAiReviewSummary, CfpJoinedSubmission } from "@/lib/cfp/types";
import { summarizeCfpProposalReviewsAction, upsertCfpReviewAction } from "@/server/cfp-actions";

const CONSENSUS_META: Record<CfpAiConsensus, { label: string; className: string }> = {
  strong_accept: {
    label: "Strong Accept",
    className: "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  },
  lean_accept: {
    label: "Lean Accept",
    className: "border-blue-500/35 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  },
  split: {
    label: "Split Opinion",
    className: "border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-300",
  },
  lean_reject: {
    label: "Lean Reject",
    className: "border-orange-500/35 bg-orange-500/10 text-orange-700 dark:text-orange-300",
  },
  strong_reject: {
    label: "Strong Reject",
    className: "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  },
};

interface CfpReviewWorkspaceProps {
  submissions: CfpJoinedSubmission[];
  blindActive: boolean;
  blindEnforcedByConfig: boolean;
  isExecutiveOrganizer: boolean;
  onToggleBlindPreview: (blind: boolean) => void;
  onReviewSaved: () => void;
}

export function CfpReviewWorkspace({
  submissions,
  blindActive,
  blindEnforcedByConfig,
  isExecutiveOrganizer,
  onToggleBlindPreview,
  onReviewSaved,
}: CfpReviewWorkspaceProps) {
  const [search, setSearch] = useState("");
  const [onlyUnreviewed, setOnlyUnreviewed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(submissions[0]?.id ?? null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [score, setScore] = useState<number>(0);
  const [comment, setComment] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [aiSummaries, setAiSummaries] = useState<Record<string, CfpAiReviewSummary>>({});
  const [aiLoadingId, setAiLoadingId] = useState<string | null>(null);

  const queue = useMemo(() => {
    const q = search.trim().toLowerCase();
    return submissions.filter((s) => {
      if (s.status === "withdrawn") return false;
      if (onlyUnreviewed && s.my_review) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        (s.track ?? "").toLowerCase().includes(q) ||
        (s.identity?.speaker_name ?? s.pseudonym).toLowerCase().includes(q)
      );
    });
  }, [submissions, search, onlyUnreviewed]);

  const activeIndex = useMemo(() => {
    if (!queue.length) return -1;
    const idx = queue.findIndex((s) => s.id === selectedId);
    return idx >= 0 ? idx : 0;
  }, [queue, selectedId]);

  const active = activeIndex >= 0 ? queue[activeIndex] : null;

  useEffect(() => {
    if (!active) {
      setScore(0);
      setComment("");
      return;
    }
    setScore(active.my_review?.score ?? 0);
    setComment(active.my_review?.comment ?? "");
    setSavedNotice(false);
  }, [active]);

  const saveReview = useCallback(
    async (nextScore: number, nextComment: string) => {
      if (!active || nextScore < 1 || nextScore > 5) return;
      setSaving(true);
      setSavedNotice(false);
      try {
        const res = await upsertCfpReviewAction(active.id, {
          score: nextScore,
          comment: nextComment.trim() || null,
        });
        if (!res.success) {
          toast.error(res.error || "Failed to save review.");
          return;
        }
        setSavedNotice(true);
        onReviewSaved();
      } finally {
        setSaving(false);
      }
    },
    [active, onReviewSaved],
  );

  // Keyboard shortcuts: J / ArrowDown (next), K / ArrowUp (prev), 1-5 (rate immediately)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!queue.length) return;

      if (e.key === "j" || e.key === "J" || e.key === "ArrowDown") {
        e.preventDefault();
        const nextIdx = Math.min(queue.length - 1, activeIndex + 1);
        setSelectedId(queue[nextIdx].id);
      } else if (e.key === "k" || e.key === "K" || e.key === "ArrowUp") {
        e.preventDefault();
        const prevIdx = Math.max(0, activeIndex - 1);
        setSelectedId(queue[prevIdx].id);
      } else if (/^[1-5]$/.test(e.key) && active) {
        e.preventDefault();
        const num = Number(e.key);
        setScore(num);
        void saveReview(num, comment);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [queue, activeIndex, active, comment, saveReview]);

  const detailContent = active ? (
    <div className="space-y-5 p-4 sm:p-5">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{active.track || "General"}</Badge>
          {active.format && <Badge variant="outline">{active.format}</Badge>}
          {active.level && <Badge variant="outline">{active.level}</Badge>}
          {active.language && <Badge variant="outline">{active.language}</Badge>}
        </div>
        <h3 className="text-lg font-semibold text-foreground">{active.title}</h3>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {blindActive || !active.identity ? (
            <Badge
              variant="outline"
              className="gap-1 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
            >
              <EyeOff className="size-3" />
              Anonymous {active.pseudonym}
            </Badge>
          ) : (
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <span>
                <strong className="text-foreground">{active.identity.speaker_name}</strong>
                {active.identity.speaker_job_title ? ` — ${active.identity.speaker_job_title}` : ""}
                {active.identity.speaker_company ? ` @ ${active.identity.speaker_company}` : ""}
              </span>
              {active.identity.speaker_google_ecosystem && (
                <Badge variant="outline" className="text-[10px]">
                  {active.identity.speaker_google_ecosystem}
                </Badge>
              )}
              {active.identity.speaker_google_ecosystem && active.identity.speaker_google_ecosystem_details && (
                <span className="text-[11px] text-muted-foreground">
                  ({active.identity.speaker_google_ecosystem_details})
                </span>
              )}
            </span>
          )}
          {active.co_speakers_count ? (
            <Badge variant="outline" className="gap-1 text-[11px]">
              <Users className="size-3" />+{active.co_speakers_count} co-speaker(s)
            </Badge>
          ) : null}
        </div>
      </div>

      <div className="space-y-1.5">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Abstract</h4>
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">{active.abstract}</p>
      </div>

      {active.outline && (
        <div className="space-y-1.5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Session Outline</h4>
          <p className="whitespace-pre-wrap rounded-lg border border-border/60 bg-muted/30 p-3 text-sm leading-relaxed">
            {active.outline}
          </p>
        </div>
      )}

      {active.slides_url && (
        <a
          href={active.slides_url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
        >
          <ExternalLink className="size-3.5" />
          Open Slides / Reference Link
        </a>
      )}

      {!blindActive && active.identity?.speaker_bio && (
        <div className="space-y-1.5 rounded-lg border border-border/60 bg-muted/20 p-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Speaker Bio</h4>
          <p className="text-xs leading-relaxed text-muted-foreground">{active.identity.speaker_bio}</p>
        </div>
      )}

      {!blindActive && isExecutiveOrganizer && active.identity && (
        <AccessibilityDetailBlock record={active.identity} />
      )}

      {/* Scoring & Private Notes */}
      <Card className="border-primary/20 bg-card">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-semibold">Your Evaluation</CardTitle>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              {saving && (
                <span className="inline-flex items-center gap-1">
                  <Loader2 className="size-3 animate-spin" /> Saving...
                </span>
              )}
              {savedNotice && !saving && (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <Check className="size-3.5" /> Saved
                </span>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <ToggleGroup
            type="single"
            value={score ? String(score) : ""}
            onValueChange={(val) => {
              if (!val) return;
              const num = Number(val);
              setScore(num);
              void saveReview(num, comment);
            }}
            className="justify-start gap-1.5"
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <ToggleGroupItem
                key={n}
                value={String(n)}
                variant="outline"
                className="h-9 gap-1 px-3 data-[state=on]:border-amber-500 data-[state=on]:bg-amber-500/15 data-[state=on]:text-amber-700 dark:data-[state=on]:text-amber-300"
              >
                <Star className={`size-3.5 ${score >= n ? "fill-amber-400 text-amber-500" : ""}`} />
                {n}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <Textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && score >= 1) {
                e.preventDefault();
                void saveReview(score, comment);
              }
            }}
            placeholder="Private committee notes (never visible to speakers)..."
            rows={3}
            className="text-sm"
          />

          <div className="flex items-center justify-between">
            <span className="text-[11px] text-muted-foreground">
              Press <Kbd>⌘</Kbd>+<Kbd>↵</Kbd> to save notes
            </span>
            <Button size="sm" disabled={saving || score < 1} onClick={() => void saveReview(score, comment)}>
              {saving && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
              Save Review
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* AI Review Summarization */}
      <Card className="border-border/60 bg-muted/15">
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
          <CardTitle className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="size-4 text-primary" />
            AI Review Summary
          </CardTitle>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1.5 text-xs"
            disabled={aiLoadingId === active.id}
            onClick={async () => {
              setAiLoadingId(active.id);
              try {
                const res = await summarizeCfpProposalReviewsAction(active.id);
                if (!res.success || !res.summary) {
                  toast.error(res.error || "Failed to generate AI summary.");
                  return;
                }
                const generated = res.summary;
                setAiSummaries((prev) => ({ ...prev, [active.id]: generated }));
              } finally {
                setAiLoadingId((cur) => (cur === active.id ? null : cur));
              }
            }}
          >
            {aiLoadingId === active.id ? <Loader2 className="size-3 animate-spin" /> : <Sparkles className="size-3" />}
            {aiSummaries[active.id] ? "Refresh Summary" : "Summarize with AI"}
          </Button>
        </CardHeader>
        <CardContent className="space-y-2.5 text-xs">
          {aiLoadingId === active.id ? (
            <div role="status" aria-busy="true" aria-label="Generating AI review summary" className="space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ) : aiSummaries[active.id] ? (
            (() => {
              const s = aiSummaries[active.id];
              const meta = CONSENSUS_META[s.consensus];
              return (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className={meta.className}>
                      {meta.label}
                    </Badge>
                    <Badge variant="secondary" className="capitalize">
                      Suggested: {s.suggested_decision}
                    </Badge>
                  </div>
                  <p className="leading-relaxed text-foreground/90">{s.summary}</p>
                  {s.strengths.length > 0 && (
                    <div>
                      <p className="font-medium text-emerald-700 dark:text-emerald-400">Strengths</p>
                      <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-muted-foreground">
                        {s.strengths.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {s.concerns.length > 0 && (
                    <div>
                      <p className="font-medium text-amber-700 dark:text-amber-400">Concerns</p>
                      <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-muted-foreground">
                        {s.concerns.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <p className="rounded-md bg-muted/50 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                    <strong>Rationale:</strong> {s.rationale}
                  </p>
                </div>
              );
            })()
          ) : (
            <p className="text-muted-foreground">
              Click <strong>Summarize with AI</strong> to synthesize committee scores, strengths, concerns, and a
              suggested curation decision (blind-mode safe — zero speaker PII sent).
            </p>
          )}
        </CardContent>
      </Card>

      {/* Other Committee Reviews */}
      {active.reviews && active.reviews.length > 0 && (
        <div className="space-y-2">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <MessageSquare className="size-3.5" />
            Committee Reviews ({active.reviews.length}) — Avg {(active.avg_score ?? 0).toFixed(1)}/5
          </h4>
          <div className="space-y-2">
            {active.reviews.map((rev) => (
              <div key={rev.id} className="rounded-lg border border-border/60 bg-muted/20 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-foreground">{rev.reviewer_name}</span>
                  <Badge variant="secondary" className="gap-1">
                    <Star className="size-3 fill-amber-400 text-amber-500" />
                    {rev.score}/5
                  </Badge>
                </div>
                {rev.comment && <p className="mt-1.5 text-muted-foreground">{rev.comment}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  ) : (
    <div className="flex h-64 flex-col items-center justify-center p-6 text-center text-sm text-muted-foreground">
      <CheckCircle2 className="mb-2 size-8 text-emerald-500/60" />
      <p className="font-medium text-foreground">All caught up!</p>
      <p className="text-xs">No proposals left in this review queue.</p>
    </div>
  );

  return (
    <div className="space-y-3">
      {/* Review Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-card px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Switch id="cfp-unreviewed-only" checked={onlyUnreviewed} onCheckedChange={setOnlyUnreviewed} />
            <label htmlFor="cfp-unreviewed-only" className="cursor-pointer text-xs font-medium">
              Unreviewed only
            </label>
          </div>

          <div className="flex items-center gap-2">
            {isExecutiveOrganizer ? (
              <>
                <Switch id="cfp-blind-preview" checked={blindActive} onCheckedChange={onToggleBlindPreview} />
                <label
                  htmlFor="cfp-blind-preview"
                  className="flex cursor-pointer items-center gap-1 text-xs font-medium"
                >
                  {blindActive ? <EyeOff className="size-3.5 text-amber-600" /> : <Eye className="size-3.5" />}
                  Blind Mode {blindActive ? "ON" : "OFF"}
                </label>
              </>
            ) : (
              blindEnforcedByConfig && (
                <Badge
                  variant="outline"
                  className="gap-1 border-amber-500/40 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300"
                >
                  <EyeOff className="size-3" />
                  Blind Review Enforced
                </Badge>
              )
            )}
          </div>
        </div>

        <div className="hidden items-center gap-2 text-xs text-muted-foreground lg:flex">
          <KbdGroup>
            <Kbd>J</Kbd>/<Kbd>K</Kbd> Navigate
          </KbdGroup>
          <span>•</span>
          <KbdGroup>
            <Kbd>1</Kbd>–<Kbd>5</Kbd> Rate
          </KbdGroup>
        </div>
      </div>

      {/* Desktop Split-Pane */}
      <div className="hidden h-[640px] overflow-hidden rounded-xl border border-border/60 bg-card lg:block">
        <ResizablePanelGroup orientation="horizontal">
          <ResizablePanel defaultSize={35} minSize={25}>
            <div className="flex h-full flex-col border-r border-border/60">
              <div className="border-b border-border/60 p-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter queue..."
                    className="h-8 pl-8 text-xs"
                  />
                </div>
              </div>
              <ScrollArea className="flex-1">
                <div className="divide-y divide-border/50">
                  {queue.map((item) => {
                    const isSelected = active?.id === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        className={`w-full space-y-1 p-3 text-left transition-colors hover:bg-muted/50 ${
                          isSelected ? "bg-primary/10" : ""
                        }`}
                      >
                        <p className="line-clamp-2 text-sm font-medium text-foreground">{item.title}</p>
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span className="truncate">
                            {item.identity ? item.identity.speaker_name : item.pseudonym}
                          </span>
                          {item.my_review ? (
                            <Badge variant="secondary" className="h-5 gap-0.5 px-1.5 text-[10px]">
                              <Star className="size-2.5 fill-amber-400 text-amber-500" />
                              {item.my_review.score}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                              New
                            </Badge>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </ScrollArea>
            </div>
          </ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel defaultSize={65} minSize={45}>
            <ScrollArea className="h-full">{detailContent}</ScrollArea>
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>

      {/* Mobile Queue + Drawer */}
      <div className="space-y-2 lg:hidden">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter queue..."
          className="h-9 text-sm"
        />
        <div className="divide-y divide-border/60 rounded-xl border border-border/60 bg-card">
          {queue.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSelectedId(item.id);
                setMobileDrawerOpen(true);
              }}
              className="flex w-full items-center justify-between gap-3 p-3.5 text-left"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{item.title}</p>
                <p className="text-xs text-muted-foreground">
                  {item.identity ? item.identity.speaker_name : item.pseudonym} • {item.track || "General"}
                </p>
              </div>
              {item.my_review ? (
                <Badge variant="secondary" className="gap-0.5">
                  <Star className="size-3 fill-amber-400 text-amber-500" />
                  {item.my_review.score}
                </Badge>
              ) : (
                <Badge variant="outline">Review</Badge>
              )}
            </button>
          ))}
        </div>

        <Drawer open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
          <DrawerContent className="max-h-[88vh]">
            <DrawerHeader className="sr-only">
              <DrawerTitle>{active?.title ?? "Review Proposal"}</DrawerTitle>
            </DrawerHeader>
            <div className="overflow-y-auto">{detailContent}</div>
          </DrawerContent>
        </Drawer>
      </div>
    </div>
  );
}
