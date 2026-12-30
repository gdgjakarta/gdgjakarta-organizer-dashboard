"use client";

import { Accessibility, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { FeedbackAccessibilityMetrics } from "@/lib/events/feedback-metrics";

interface FeedbackAccessibilitySectionProps {
  accessibility: FeedbackAccessibilityMetrics;
  aiTakeaway?: string | null;
}

export function FeedbackAccessibilitySection({
  accessibility,
  aiTakeaway,
}: FeedbackAccessibilitySectionProps) {
  const {
    totalResponsesWithAccessibility,
    needsCount,
    needsPercent,
    preferNotToSayCount,
    noneCount,
    avgAccessibilityRating,
    avgRatingAmongNeedsRespondents,
    ratingDistribution,
    categoryCounts,
    barrierComments,
  } = accessibility;

  return (
    <Card className="rounded-xl shadow-xs">
      <CardHeader className="pb-4">
        <div className="flex items-center gap-2">
          <Accessibility className="size-5 text-primary" />
          <CardTitle className="text-lg">Accessibility &amp; Inclusion Insights</CardTitle>
        </div>
        <CardDescription>
          Aggregated accessibility ratings, accommodation categories, and anonymized barrier feedback.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* KPI Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border bg-muted/20 p-3">
            <p className="text-xs text-muted-foreground">Avg Accessibility Rating</p>
            <p className="mt-1 text-xl font-bold tabular-nums">
              {avgAccessibilityRating !== null ? `${avgAccessibilityRating} / 5` : "—"}
            </p>
          </div>
          <div className="rounded-lg border bg-muted/20 p-3">
            <p className="text-xs text-muted-foreground">Respondents with Needs</p>
            <p className="mt-1 text-xl font-bold tabular-nums">
              {needsCount}{" "}
              <span className="text-xs font-normal text-muted-foreground">({needsPercent}%)</span>
            </p>
          </div>
          <div className="rounded-lg border bg-muted/20 p-3">
            <p className="text-xs text-muted-foreground">Avg Rating (Needs Group)</p>
            <p className="mt-1 text-xl font-bold tabular-nums">
              {avgRatingAmongNeedsRespondents !== null
                ? `${avgRatingAmongNeedsRespondents} / 5`
                : "—"}
            </p>
          </div>
          <div className="rounded-lg border bg-muted/20 p-3">
            <p className="text-xs text-muted-foreground">Responses Recorded</p>
            <p className="mt-1 text-xl font-bold tabular-nums">{totalResponsesWithAccessibility}</p>
            <p className="text-[11px] text-muted-foreground">
              None: {noneCount} · Prefer not to say: {preferNotToSayCount}
            </p>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* 1-5 Rating Distribution */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Accessibility Rating Distribution (1–5)
            </p>
            <div className="space-y-2">
              {ratingDistribution.map((item) => (
                <div key={item.rating} className="flex items-center gap-3 text-xs">
                  <span className="w-8 shrink-0 font-medium tabular-nums">{item.rating} ★</span>
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${item.percentage}%` }}
                    />
                  </div>
                  <span className="w-16 shrink-0 text-right text-muted-foreground tabular-nums">
                    {item.count} ({item.percentage}%)
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Accommodation Categories */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Accommodation Categories Reported
            </p>
            {categoryCounts.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No specific accommodation categories reported yet.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {categoryCounts.map((cat) => (
                  <Badge
                    key={cat.category}
                    variant="secondary"
                    className="h-auto max-w-full gap-1.5 whitespace-normal break-words py-1 text-left text-xs"
                  >
                    <span>{cat.label}</span>
                    <span className="shrink-0 rounded bg-background/80 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">
                      {cat.count}
                    </span>
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* AI Accessibility Takeaway */}
        {aiTakeaway && (
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-3.5 text-sm">
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-primary text-xs uppercase tracking-wider">
              <Sparkles className="size-3.5" />
              AI Accessibility Takeaway
            </div>
            <p className="text-xs leading-relaxed text-foreground">{aiTakeaway}</p>
          </div>
        )}

        {/* Anonymized Barrier Comments */}
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Anonymized Barrier Comments ({barrierComments.length})
          </p>
          {barrierComments.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No barrier comments submitted yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {barrierComments.slice(0, 10).map((comment, idx) => (
                <li
                  key={`${idx}-${comment.slice(0, 20)}`}
                  className="break-words rounded-lg border bg-muted/20 px-3 py-2 text-xs text-foreground"
                >
                  {comment}
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
