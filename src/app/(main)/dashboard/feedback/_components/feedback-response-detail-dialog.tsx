"use client";

import { Calendar, Lock, Mail, MessageSquareHeart, ShieldCheck, Star, User } from "lucide-react";

import { AccessibilityDetailBlock } from "@/components/accessibility-badge";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { CustomQuestion, EventFeedbackConfig, FeedbackResponse } from "@/lib/firestore/types";

interface FeedbackResponseDetailDialogProps {
  response: FeedbackResponse | null;
  config?: EventFeedbackConfig | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function formatSubmittedAt(iso?: string): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

function formatFallbackLabel(key: string): string {
  return key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function renderAnswerValue(
  value: string | number | string[] | Record<string, string> | undefined,
  question?: CustomQuestion,
) {
  if (value === undefined || value === null || value === "") {
    return <span className="text-muted-foreground text-xs italic">No answer provided</span>;
  }

  if (typeof value === "number") {
    const max = question?.scale_max ?? 5;
    return (
      <div className="flex items-center gap-2">
        <Badge variant="outline" className="border-primary/30 bg-primary/10 font-semibold text-primary tabular-nums">
          <Star className="mr-1 size-3 fill-current" />
          {value} / {max}
        </Badge>
      </div>
    );
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return <span className="text-muted-foreground text-xs italic">None selected</span>;
    }
    return (
      <div className="flex flex-wrap gap-1.5">
        {value.map((item) => (
          <Badge
            key={item}
            variant="secondary"
            className="h-auto max-w-full whitespace-normal break-words py-1 text-left font-normal leading-snug"
          >
            {item}
          </Badge>
        ))}
      </div>
    );
  }

  if (typeof value === "object") {
    const entries = Object.entries(value);
    if (entries.length === 0) {
      return <span className="text-muted-foreground text-xs italic">No ratings provided</span>;
    }
    return (
      <div className="divide-y rounded-lg border bg-muted/20">
        {entries.map(([rowLabel, rating]) => (
          <div key={rowLabel} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
            <span className="min-w-0 break-words font-medium text-foreground">{rowLabel}</span>
            <Badge variant="outline" className="shrink-0 font-normal tabular-nums">
              {rating}
            </Badge>
          </div>
        ))}
      </div>
    );
  }

  return <p className="whitespace-pre-wrap break-words text-foreground text-sm leading-relaxed">{String(value)}</p>;
}

export function FeedbackResponseDetailDialog({
  response,
  config,
  open,
  onOpenChange,
}: FeedbackResponseDetailDialogProps) {
  if (!response) return null;

  const isConsented = !response.is_anonymous && response.contact_consent;
  const audienceQuestions = config?.[response.audience]?.questions ?? [];

  // Build ordered question list: configured questions first, then any extra keys from answers
  const seenKeys = new Set<string>();
  const orderedEntries: Array<{
    id: string;
    label: string;
    question?: CustomQuestion;
    value: string | number | string[] | Record<string, string> | undefined;
  }> = [];

  for (const q of audienceQuestions) {
    seenKeys.add(q.id);
    if (response.answers && q.id in response.answers) {
      orderedEntries.push({
        id: q.id,
        label: q.label,
        question: q,
        value: response.answers[q.id],
      });
    }
  }

  for (const [key, val] of Object.entries(response.answers ?? {})) {
    if (seenKeys.has(key)) continue;
    orderedEntries.push({
      id: key,
      label: formatFallbackLabel(key),
      value: val,
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-4xl lg:max-w-5xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 pr-6">
            <DialogTitle className="flex items-center gap-2 font-bold text-lg">
              <MessageSquareHeart className="size-5 shrink-0 text-primary" />
              Feedback Response Details
            </DialogTitle>
            <Badge
              variant="outline"
              className={
                response.audience === "speaker"
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                  : "border-primary/30 bg-primary/10 text-primary"
              }
            >
              {response.audience === "speaker" ? "Speaker" : "Attendee"}
            </Badge>
          </div>
          <DialogDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs">
            <span className="font-medium text-foreground">{response.event_title || response.event_id}</span>
            <span className="text-muted-foreground">•</span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="size-3" />
              {formatSubmittedAt(response.submitted_at)} WIB
            </span>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 pt-2">
          {/* Contact Card: strictly rendered only when non-anonymous AND consented */}
          {isConsented ? (
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-emerald-700 text-xs uppercase tracking-wider dark:text-emerald-400">
                  <ShieldCheck className="size-4 shrink-0" />
                  Contactable Respondent
                </span>
                <Badge
                  variant="outline"
                  className="border-emerald-500/30 bg-emerald-500/10 text-emerald-600 text-xs dark:text-emerald-400"
                >
                  Contact Consented
                </Badge>
              </div>
              <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                <div className="flex min-w-0 items-center gap-2 text-foreground">
                  <User className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate font-medium">{response.respondent_name || "—"}</span>
                </div>
                <div className="flex min-w-0 items-center gap-2 text-foreground">
                  <Mail className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{response.respondent_email || "—"}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/30 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <Lock className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="font-medium text-foreground text-xs">Anonymous Submission (Zero-PII)</p>
                  <p className="text-muted-foreground text-xs">
                    Respondent chose not to share their name or email address.
                  </p>
                </div>
              </div>
              <Badge variant="outline" className="shrink-0 text-xs">
                Anonymous
              </Badge>
            </div>
          )}

          <AccessibilityDetailBlock record={response} showFeedbackRating />

          {/* Ordered Q&A List */}
          <div className="space-y-3">
            <h4 className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">
              Submitted Answers ({orderedEntries.length})
            </h4>
            {orderedEntries.length === 0 ? (
              <div className="rounded-xl border border-dashed p-6 text-center text-muted-foreground text-sm">
                No question answers recorded in this submission.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {orderedEntries.map((entry, idx) => {
                  const isWide =
                    entry.question?.type === "rating_grid" ||
                    (typeof entry.value === "object" && entry.value !== null && !Array.isArray(entry.value)) ||
                    (Array.isArray(entry.value) &&
                      (entry.value.length > 2 || entry.value.some((v) => String(v).length > 60))) ||
                    (typeof entry.value === "string" && entry.value.length > 140);
                  return (
                    <div
                      key={entry.id}
                      className={`min-w-0 space-y-2 rounded-xl border bg-card p-3.5 ${isWide ? "md:col-span-2" : ""}`}
                    >
                      <p className="font-medium text-foreground text-sm">
                        <span className="mr-1.5 text-muted-foreground tabular-nums">{idx + 1}.</span>
                        {entry.label}
                      </p>
                      <div>{renderAnswerValue(entry.value, entry.question)}</div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
