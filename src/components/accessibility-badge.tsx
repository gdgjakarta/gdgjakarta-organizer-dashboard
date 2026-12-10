"use client";

import * as React from "react";
import { Accessibility, Star } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  formatAccessibilitySummary,
  getAccessibilityNeedLabel,
  hasAccessibilityNeeds,
  type AccessibilityFields,
  type FeedbackAccessibilityFields,
} from "@/lib/accessibility/schema";

export function AccessibilityIndicatorBadge({
  record,
  className,
}: {
  record?: AccessibilityFields | null;
  className?: string;
}) {
  if (!hasAccessibilityNeeds(record)) {
    return null;
  }

  const summary = formatAccessibilitySummary(record);

  return (
    <Badge
      variant="secondary"
      title={summary}
      className={className}
    >
      <Accessibility className="size-3" />
      <span>Accessibility</span>
    </Badge>
  );
}

export function AccessibilityDetailBlock({
  record,
  showFeedbackRating = false,
}: {
  record?: (AccessibilityFields & FeedbackAccessibilityFields) | null;
  showFeedbackRating?: boolean;
}) {
  const status = record?.accessibility_status;
  const needs = record?.accessibility_needs ?? [];
  const notes = record?.accessibility_notes?.trim();
  const rating = record?.accessibility_rating;
  const feedback = record?.accessibility_feedback?.trim();

  if (
    !status &&
    (!showFeedbackRating || (rating === undefined && !feedback))
  ) {
    return null;
  }

  const statusLabel =
    status === "yes"
      ? "Yes, accessibility needs requested"
      : status === "none"
        ? "No accessibility needs"
        : status === "prefer_not_to_say"
          ? "Prefer not to say"
          : "Not specified";

  return (
    <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3 text-sm">
      <div className="flex items-center gap-2 font-medium text-foreground">
        <Accessibility className="size-4 text-muted-foreground" />
        <span>Accessibility Support</span>
      </div>

      {status && (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">{statusLabel}</p>
          {status === "yes" && needs.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {needs.map((need) => (
                <Badge key={need} variant="outline" className="text-xs">
                  {getAccessibilityNeedLabel(need)}
                </Badge>
              ))}
            </div>
          )}
          {status === "yes" && notes && (
            <p className="rounded-md bg-background/60 px-2.5 py-1.5 text-xs text-foreground">
              {notes}
            </p>
          )}
        </div>
      )}

      {showFeedbackRating && (rating !== undefined || feedback) && (
        <div className="space-y-1 border-t border-border pt-2">
          {rating !== undefined && (
            <div className="flex items-center gap-1.5 text-xs text-foreground">
              <Star className="size-3.5 fill-amber-400 text-amber-400" />
              <span className="font-medium">
                Accessibility rating: {rating}/5
              </span>
            </div>
          )}
          {feedback && (
            <p className="text-xs text-muted-foreground">{feedback}</p>
          )}
        </div>
      )}
    </div>
  );
}
