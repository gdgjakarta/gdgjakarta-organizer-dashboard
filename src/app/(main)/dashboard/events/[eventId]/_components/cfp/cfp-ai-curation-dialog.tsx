"use client";

import { useMemo, useState, useTransition } from "react";

import { Check, CheckCircle2, Clock, Loader2, Sparkles, Star, XCircle } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import type { CfpAiCurationItem, CfpAiCurationResult, CfpJoinedSubmission } from "@/lib/cfp/types";
import type { FirestoreEvent } from "@/lib/firestore/types";
import { generateCfpCurationRecommendationsAction, updateCfpDecisionAction } from "@/server/cfp-actions";

const REC_STATUS_STYLES: Record<CfpAiCurationItem["recommended_status"], string> = {
  accepted: "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  waitlisted: "border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-300",
  rejected: "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300",
};

const CONFIDENCE_STYLES: Record<CfpAiCurationItem["confidence"], string> = {
  high: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  medium: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  low: "border-border bg-muted text-muted-foreground",
};

interface CfpAiCurationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  event: FirestoreEvent;
  submissions: CfpJoinedSubmission[];
  onApplied: () => void;
}

export function CfpAiCurationDialog({ open, onOpenChange, event, submissions, onApplied }: CfpAiCurationDialogProps) {
  const activeCount = useMemo(() => submissions.filter((s) => s.status !== "withdrawn").length, [submissions]);
  const [targetSlots, setTargetSlots] = useState<string>(String(Math.min(8, Math.max(1, activeCount))));
  const [curation, setCuration] = useState<CfpAiCurationResult | null>(null);
  const [appliedIds, setAppliedIds] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isGenerating, startGenerating] = useTransition();
  const [isApplyingAll, startApplyingAll] = useTransition();

  const subMap = useMemo(() => new Map(submissions.map((s) => [s.id, s])), [submissions]);

  const handleGenerate = () => {
    startGenerating(async () => {
      const res = await generateCfpCurationRecommendationsAction(event.id, {
        targetSlots: Number(targetSlots) || 8,
      });
      if (!res.success || !res.curation) {
        toast.error(res.error || "Failed to generate AI curation recommendations.");
        return;
      }
      setCuration(res.curation);
      setAppliedIds({});
    });
  };

  const handleApplyOne = async (item: CfpAiCurationItem) => {
    setBusyId(item.submission_id);
    try {
      const res = await updateCfpDecisionAction(item.submission_id, {
        status: item.recommended_status,
        decision_notes: `AI Curation (${item.confidence}): ${item.reason}`,
      });
      if (!res.success) {
        toast.error(res.error || "Failed to apply decision.");
        return;
      }
      setAppliedIds((prev) => ({ ...prev, [item.submission_id]: true }));
      toast.success(`Marked as ${item.recommended_status}.`);
      onApplied();
    } finally {
      setBusyId(null);
    }
  };

  const handleApplyAll = () => {
    if (!curation?.recommendations.length) return;
    const pending = curation.recommendations.filter((r) => {
      const current = subMap.get(r.submission_id);
      return current && current.status !== r.recommended_status && !appliedIds[r.submission_id];
    });
    if (!pending.length) {
      toast.info("All recommendations already match current statuses.");
      return;
    }
    startApplyingAll(async () => {
      const results = await Promise.all(
        pending.map(async (item) => {
          const res = await updateCfpDecisionAction(item.submission_id, {
            status: item.recommended_status,
            decision_notes: `AI Curation (${item.confidence}): ${item.reason}`,
          });
          return { id: item.submission_id, ok: res.success };
        }),
      );
      const okIds = results.filter((r) => r.ok).map((r) => r.id);
      if (okIds.length > 0) {
        setAppliedIds((prev) => {
          const next = { ...prev };
          for (const id of okIds) next[id] = true;
          return next;
        });
        toast.success(`Applied AI recommendations to ${okIds.length} proposal(s).`);
        onApplied();
      } else {
        toast.error("Failed to apply recommendations.");
      }
    });
  };

  const counts = useMemo(() => {
    if (!curation) return { accepted: 0, waitlisted: 0, rejected: 0 };
    return curation.recommendations.reduce(
      (acc, r) => {
        acc[r.recommended_status] += 1;
        return acc;
      },
      { accepted: 0, waitlisted: 0, rejected: 0 },
    );
  }, [curation]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] flex-col sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            AI Recommendation for Curation
          </DialogTitle>
          <DialogDescription>
            Analyzes anonymized proposals and committee reviews to suggest a balanced lineup across tracks and audience
            levels. Speaker PII is never sent to AI.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border/60 bg-muted/20 p-3">
          <div className="space-y-1">
            <Label htmlFor="cfp-ai-target-slots" className="text-xs">
              Target Accepted Slots
            </Label>
            <Input
              id="cfp-ai-target-slots"
              type="number"
              min={1}
              max={Math.max(1, activeCount)}
              value={targetSlots}
              onChange={(e) => setTargetSlots(e.target.value)}
              className="h-8 w-28 text-xs"
            />
          </div>
          <Button size="sm" onClick={handleGenerate} disabled={isGenerating || activeCount === 0} className="gap-1.5">
            {isGenerating ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
            {curation ? "Regenerate" : "Generate Recommendations"}
          </Button>
          <span className="text-xs text-muted-foreground">{activeCount} active proposal(s) in pool</span>
        </div>

        <ScrollArea className="min-h-0 flex-1 pr-2">
          {isGenerating ? (
            <div
              role="status"
              aria-busy="true"
              aria-label="Generating AI curation recommendations"
              className="space-y-3 py-2"
            >
              <Skeleton className="h-20 w-full rounded-xl" />
              <Skeleton className="h-16 w-full rounded-xl" />
              <Skeleton className="h-16 w-full rounded-xl" />
              <Skeleton className="h-16 w-full rounded-xl" />
            </div>
          ) : !curation ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
              <Sparkles className="mb-2 size-7 opacity-40" />
              <p className="font-medium text-foreground">Ready to analyze your CFP lineup</p>
              <p className="mt-1 max-w-md text-xs">
                Set your target number of accepted talks and click Generate Recommendations. You can apply suggestions
                individually or in bulk.
              </p>
            </div>
          ) : (
            <div className="space-y-4 py-2">
              <div className="space-y-2 rounded-xl border border-primary/20 bg-primary/5 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-primary">Executive Summary</span>
                  <div className="flex items-center gap-1.5 text-xs">
                    <Badge variant="outline" className={REC_STATUS_STYLES.accepted}>
                      <CheckCircle2 className="mr-1 size-3" /> {counts.accepted} Accept
                    </Badge>
                    <Badge variant="outline" className={REC_STATUS_STYLES.waitlisted}>
                      <Clock className="mr-1 size-3" /> {counts.waitlisted} Waitlist
                    </Badge>
                    <Badge variant="outline" className={REC_STATUS_STYLES.rejected}>
                      <XCircle className="mr-1 size-3" /> {counts.rejected} Reject
                    </Badge>
                  </div>
                </div>
                <p className="text-sm leading-relaxed text-foreground/90">{curation.executive_summary}</p>
                {curation.track_balance_notes.length > 0 && (
                  <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                    {curation.track_balance_notes.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2">
                {curation.recommendations.map((rec) => {
                  const sub = subMap.get(rec.submission_id);
                  if (!sub) return null;
                  const alreadyMatches = sub.status === rec.recommended_status || appliedIds[rec.submission_id];
                  const isBusy = busyId === rec.submission_id;

                  return (
                    <div
                      key={rec.submission_id}
                      className="flex flex-col justify-between gap-2.5 rounded-xl border border-border/60 bg-card p-3 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant="outline"
                            className={`capitalize ${REC_STATUS_STYLES[rec.recommended_status]}`}
                          >
                            {rec.recommended_status}
                          </Badge>
                          <Badge
                            variant="outline"
                            className={`text-[10px] capitalize ${CONFIDENCE_STYLES[rec.confidence]}`}
                          >
                            {rec.confidence} confidence
                          </Badge>
                          <Badge variant="secondary" className="text-[10px] font-normal">
                            {sub.track || "General"}
                          </Badge>
                          <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground">
                            <Star className="size-3 fill-amber-400 text-amber-500" />
                            {(sub.avg_score ?? 0).toFixed(1)} ({sub.review_count ?? 0})
                          </span>
                        </div>
                        <p className="truncate text-sm font-medium text-foreground">{sub.title}</p>
                        <p className="text-xs text-muted-foreground">{rec.reason}</p>
                      </div>

                      <Button
                        size="sm"
                        variant={alreadyMatches ? "secondary" : "outline"}
                        className="h-7 shrink-0 gap-1 text-xs"
                        disabled={alreadyMatches || isBusy || isApplyingAll}
                        onClick={() => void handleApplyOne(rec)}
                      >
                        {isBusy ? (
                          <Loader2 className="size-3 animate-spin" />
                        ) : alreadyMatches ? (
                          <Check className="size-3 text-emerald-600" />
                        ) : null}
                        {alreadyMatches ? "Applied" : "Apply"}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </ScrollArea>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {curation && curation.recommendations.length > 0 && (
            <Button onClick={handleApplyAll} disabled={isApplyingAll} className="gap-1.5">
              {isApplyingAll ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />}
              Apply All Recommended
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
