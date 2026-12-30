"use client";

import { useEffect, useState } from "react";

import { Bot, Cpu, Sparkles, Users } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { usePartnershipContent } from "@/lib/content/hooks";
import { type EventTokenContext, hasEventTokens, resolveEventTokens } from "@/lib/content/token-resolver";
import type { AllTimeParticipantDemographics, DemographicSubItem } from "@/lib/partnership/participant-demographics";
import { fetchBevyEventDetailForSpotlightAction } from "@/server/bevy-actions";

interface PartnershipDevfestProps {
  demographics?: AllTimeParticipantDemographics | null;
  liveStats?: {
    membersCount: number;
    eventsCount: number;
    teamCount: number;
  };
  allTimeTracks?: string[];
}

function formatCompactCount(num: number): string {
  if (num >= 1000) {
    const k = (num / 1000).toFixed(1).replace(/\.0$/, "");
    return `${k}K+`;
  }
  return `${num.toLocaleString()}+`;
}

function formatSubcategories(items: DemographicSubItem[], fallback: string): string {
  const visible = items.filter((item) => item.pct > 0);
  if (visible.length === 0) return fallback;
  return visible
    .map((item) => `${item.label} (${item.pct % 1 === 0 ? item.pct.toFixed(0) : item.pct.toFixed(1)}%)`)
    .join(", ");
}

function formatPct(pct: number): string {
  return `${pct.toFixed(1)}%`;
}

export function PartnershipDevfest({ demographics, liveStats, allTimeTracks = [] }: PartnershipDevfestProps) {
  const { content, loading: contentLoading } = usePartnershipContent();
  const { devfest } = content;
  const [eventContext, setEventContext] = useState<EventTokenContext | undefined>(undefined);
  const [eventLoading, setEventLoading] = useState(true);

  useEffect(() => {
    if (contentLoading) return;
    if (!devfest.eventId) {
      setEventContext({
        title: devfest.title || "Featured Event",
        formattedDate: "Coming Soon",
        formattedHours: "Full Day",
        venueName: "Jakarta, Indonesia",
        totalCapacity: "TBA",
      });
      setEventLoading(false);
      return;
    }
    let isCancelled = false;
    setEventLoading(true);
    fetchBevyEventDetailForSpotlightAction(devfest.eventId)
      .then((res) => {
        if (isCancelled) return;
        if (res.success && res.data) {
          setEventContext({
            title: res.data.title || devfest.title || "Featured Event",
            formattedDate: res.data.formattedDate || "Coming Soon",
            formattedHours: res.data.formattedHours || "Full Day",
            venueName: res.data.venueName || "Jakarta, Indonesia",
            venueAddress: res.data.venueAddress || res.data.venueName || "Jakarta, Indonesia",
            totalCapacity: res.data.totalCapacity || "TBA",
            totalAttendees: res.data.totalAttendees || "TBA",
          });
        } else {
          setEventContext({
            title: devfest.title || "Featured Event",
            formattedDate: "Coming Soon",
            formattedHours: "Full Day",
            venueName: "Jakarta, Indonesia",
            totalCapacity: "TBA",
          });
        }
      })
      .catch((err) => {
        console.warn("[PartnershipDevfest] Failed to fetch spotlight event details:", err);
        if (!isCancelled) {
          setEventContext({
            title: devfest.title || "Featured Event",
            formattedDate: "Coming Soon",
            formattedHours: "Full Day",
            venueName: "Jakarta, Indonesia",
            totalCapacity: "TBA",
          });
        }
      })
      .finally(() => {
        if (!isCancelled) setEventLoading(false);
      });
    return () => {
      isCancelled = true;
    };
  }, [contentLoading, devfest.eventId, devfest.title]);

  const isResolvingTokens = contentLoading || eventLoading;

  if (devfest.visible === false) {
    return null;
  }

  const hasLiveDemographics = Boolean(demographics && demographics.classifiedParticipants > 0);
  const engPct = hasLiveDemographics ? demographics!.engineering.pct : 53.6;
  const crossPct = hasLiveDemographics ? demographics!.crossDisciplinary.pct : 33.1;
  const studentPct = hasLiveDemographics ? demographics!.student.pct : 13.3;

  const engSubtitle = hasLiveDemographics
    ? formatSubcategories(
        demographics!.engineering.topSubcategories,
        "Software engineers, fullstack, backend, frontend, mobile, AI/data, and cloud builders",
      )
    : "Web (10.8%), Fullstack (7.5%), SE (7.4%), AI & Data (6.7%), Mobile (6.7%), Backend (6.3%), Frontend (5%)";

  const crossSubtitle = hasLiveDemographics
    ? formatSubcategories(
        demographics!.crossDisciplinary.topSubcategories,
        "Product Managers, Founders, QA Engineers, UI/UX Designers, and Tech Leaders",
      )
    : "Product Managers, Founders, QA Engineers, and UI/UX Designers (3.2%)";

  const studentSubtitle = hasLiveDemographics
    ? formatSubcategories(
        demographics!.student.topSubcategories,
        "Aspiring builders paired with experienced mentors to fast-track production skills",
      )
    : "Aspiring builders paired with experienced mentors to fast-track production skills";

  const showExperiencedSummary =
    hasLiveDemographics &&
    demographics!.experiencedPractitionerPct !== null &&
    demographics!.experienceRespondedCount >= 20;

  const isFeaturedEventEmpty = !devfest.eventId && !devfest.title?.trim() && !devfest.description?.trim();
  const eventsCount = liveStats?.eventsCount ?? 121;
  const membersCount = liveStats?.membersCount ?? 17878;

  const allTimeHighlights = [
    { id: "alltime-events", value: `${eventsCount.toLocaleString()}+`, label: "All-Time Events Hosted" },
    { id: "alltime-members", value: formatCompactCount(membersCount), label: "GDG Jakarta Members" },
    ...(hasLiveDemographics && demographics!.uniqueParticipants > 0
      ? [
          {
            id: "alltime-participants",
            value: demographics!.uniqueParticipants.toLocaleString(),
            label: `Unique Participants (${demographics!.eventsCount} Analyzed Events)`,
          },
        ]
      : []),
    ...(showExperiencedSummary
      ? [
          {
            id: "alltime-experienced",
            value: `${demographics!.experiencedPractitionerPct!.toFixed(1)}%`,
            label: "Experienced Practitioners (1+ YOE)",
          },
        ]
      : []),
  ];

  const displayBadge =
    devfest.badge?.trim() || (isFeaturedEventEmpty ? "All-Time Community Track Record" : "Featured Event");
  const displayTitle =
    devfest.title?.trim() || (isFeaturedEventEmpty ? "GDG Jakarta All-Time Events" : "Featured Event");
  const displayDescription =
    devfest.description?.trim() ||
    (isFeaturedEventEmpty
      ? `Across ${eventsCount.toLocaleString()}+ published community events and ${formatCompactCount(membersCount)} chapter members, Google Developer Group (GDG) Jakarta connects software engineers, tech leads, and builders across Indonesia through meetups, hands-on workshops, and annual flagship conferences.`
      : "Our marquee annual developer conference organized by Google Developer Group (GDG) Jakarta.");

  const customHighlights = (devfest.highlights ?? []).filter((h) => h.value?.trim() || h.label?.trim());
  const effectiveHighlights =
    customHighlights.length > 0 ? customHighlights : isFeaturedEventEmpty ? allTimeHighlights : [];

  const customTracks = (devfest.tracks ?? []).map((t) => t.trim()).filter(Boolean);
  const effectiveTracks = customTracks.length > 0 ? customTracks : isFeaturedEventEmpty ? allTimeTracks : [];

  return (
    <section id="featured-event" className="container mx-auto px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
      <div
        className="relative overflow-hidden rounded-3xl border p-5 sm:rounded-[2.5rem] sm:p-12 lg:p-16 shadow-xl"
        style={{
          backgroundColor: "var(--theme-bg-subtle)",
          borderColor: "var(--theme-border)",
        }}
      >
        {/* Ambient Top Glow */}
        <div
          className="pointer-events-none absolute -top-32 right-0 size-96 rounded-full opacity-25 blur-3xl"
          style={{
            background: "radial-gradient(circle, var(--theme-primary) 0%, transparent 70%)",
          }}
          aria-hidden="true"
        />

        <div className="relative grid grid-cols-1 gap-10 sm:gap-12 lg:grid-cols-12 lg:items-center">
          {/* Left Column: Featured Event Narrative */}
          <div className="min-w-0 lg:col-span-7 space-y-6">
            <div
              className="inline-flex max-w-full items-center gap-2 rounded-full border px-3.5 py-1 font-medium text-xs shadow-xs"
              style={{
                borderColor: "var(--theme-border)",
                backgroundColor: "var(--background)",
                color: "var(--theme-text)",
              }}
            >
              <Sparkles className="size-3.5 shrink-0" style={{ color: "var(--theme-primary)" }} />
              <span>{displayBadge}</span>
            </div>

            <h2 className="break-words font-extrabold text-2xl tracking-tight sm:text-4xl lg:text-5xl leading-tight">
              {displayTitle}
            </h2>

            <p className="text-foreground/80 text-sm sm:text-base leading-relaxed">{displayDescription}</p>

            {/* Dynamic Highlights (hidden when empty on configured event; shows all-time actuals when featured event is empty) */}
            {effectiveHighlights.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                {effectiveHighlights.map((h, i) => {
                  const valuePending = isResolvingTokens && hasEventTokens(h.value);
                  const labelPending = isResolvingTokens && hasEventTokens(h.label);
                  return (
                    <div
                      key={h.id || i}
                      className="rounded-xl border bg-background/80 p-4 backdrop-blur-xs"
                      aria-busy={valuePending || labelPending || undefined}
                    >
                      <div className="flex items-center gap-2.5 font-bold text-foreground text-sm">
                        <Cpu className="size-4 shrink-0 text-[var(--theme-primary)]" />
                        {valuePending ? (
                          <Skeleton className="h-4 w-32 max-w-full" />
                        ) : (
                          <span>{resolveEventTokens(h.value, eventContext)}</span>
                        )}
                      </div>
                      {labelPending ? (
                        <Skeleton className="mt-1.5 h-3.5 w-24 max-w-full" />
                      ) : (
                        <p className="mt-1 text-muted-foreground text-xs leading-relaxed">
                          {resolveEventTokens(h.label, eventContext)}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Focus Tracks Pill Grid */}
            {effectiveTracks.length > 0 && (
              <div className="pt-2">
                <span className="font-semibold text-foreground text-xs uppercase tracking-wider block mb-3">
                  {devfest.title?.trim()
                    ? `${devfest.title.trim()} Technology Tracks:`
                    : "GDG Jakarta All-Time Technology Tracks:"}
                </span>
                <div className="flex flex-wrap gap-2">
                  {effectiveTracks.map((track, idx) => (
                    <span
                      key={idx}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-medium"
                    >
                      <Bot className="size-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                      <span>{track}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: All-Time Audience Breakdown Card */}
          <div className="min-w-0 lg:col-span-5">
            <div className="rounded-2xl border bg-background p-5 sm:p-8 shadow-md space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-4">
                <div className="flex min-w-0 items-center gap-2">
                  <Users className="size-5 shrink-0 text-[var(--theme-primary)]" />
                  <h3 className="font-bold text-foreground text-base">Participant Demographics</h3>
                </div>
                <span className="text-muted-foreground text-xs shrink-0">
                  {hasLiveDemographics ? "All-Time Actuals" : "All-Time Breakdown"}
                </span>
              </div>

              {/* Progress bars for demographics */}
              <div className="space-y-4">
                <div>
                  <div className="flex justify-between gap-2 text-xs font-medium mb-1">
                    <span className="min-w-0 text-foreground">Engineering Density</span>
                    <span className="shrink-0 font-bold text-[var(--theme-primary)]">{formatPct(engPct)}</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--theme-primary)]"
                      style={{ width: `${Math.min(100, Math.max(0, engPct))}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">{engSubtitle}</p>
                </div>

                <div>
                  <div className="flex justify-between gap-2 text-xs font-medium mb-1">
                    <span className="min-w-0 text-foreground">Cross-Disciplinary Blend</span>
                    <span className="shrink-0 font-bold text-emerald-600 dark:text-emerald-400">{formatPct(crossPct)}</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400"
                      style={{ width: `${Math.min(100, Math.max(0, crossPct))}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">{crossSubtitle}</p>
                </div>

                <div>
                  <div className="flex justify-between gap-2 text-xs font-medium mb-1">
                    <span className="min-w-0 text-foreground">Student Potential & Mentorship</span>
                    <span className="shrink-0 font-bold text-amber-500">{formatPct(studentPct)}</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-amber-500"
                      style={{ width: `${Math.min(100, Math.max(0, studentPct))}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">{studentSubtitle}</p>
                </div>
              </div>

              <div className="rounded-xl border border-dashed p-4 text-center">
                {hasLiveDemographics ? (
                  <>
                    <span className="font-semibold text-xs text-foreground block">
                      {showExperiencedSummary
                        ? `${formatPct(demographics!.experiencedPractitionerPct!)} Experienced Practitioners (1+ YOE)`
                        : "All-Time Participant Profile"}
                    </span>
                    <span className="text-muted-foreground text-[11px] mt-0.5 block">
                      Aggregated from {demographics!.uniqueParticipants.toLocaleString()} unique participants across{" "}
                      {demographics!.eventsCount > 0
                        ? `${demographics!.eventsCount.toLocaleString()} GDG Jakarta events`
                        : "all GDG Jakarta events"}{" "}
                      (all time).
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-semibold text-xs text-foreground block">
                      Practitioner-Led Developer Community
                    </span>
                    <span className="text-muted-foreground text-[11px] mt-0.5 block">
                      Aggregated across all GDG Jakarta events — from hands-on workshops to annual conferences.
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export const PartnershipFeaturedEvent = PartnershipDevfest;
