"use client";

import { Sparkles, Trophy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { usePartnershipContent } from "@/lib/content/hooks";
import { resolveStatTokens } from "@/lib/content/token-resolver";

interface LiveStatsProp {
  membersCount: number;
  eventsCount: number;
  teamCount: number;
}

interface PartnershipHeroProps {
  liveStats?: LiveStatsProp;
}

export function PartnershipHero({ liveStats }: PartnershipHeroProps = {}) {
  const { content } = usePartnershipContent();

  const formatMembers = (num: number) => {
    if (num >= 1000) {
      const k = (num / 1000).toFixed(1).replace(/\.0$/, "");
      return `${k}K+`;
    }
    return `${num}+`;
  };

  // Resolve dynamic values for stats based on Bevy metrics unless overridden manually
  const effectiveStats = content.hero.stats.map((stat) => {
    // If autoSyncMetric is set or matches default member/event stat ids
    if (liveStats) {
      if (stat.autoSyncMetric === "members" || stat.id === "stat-1") {
        return { ...stat, value: formatMembers(liveStats.membersCount) };
      }
      if (stat.autoSyncMetric === "events" || stat.id === "stat-3") {
        return { ...stat, value: `${liveStats.eventsCount}+` };
      }
      if (stat.autoSyncMetric === "team") {
        return { ...stat, value: `${liveStats.teamCount}+` };
      }
    }
    return stat;
  });

  return (
    <section className="relative overflow-hidden pt-12 pb-16 sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24">
      {/* Decorative ambient gradient backdrop */}
      <div
        className="pointer-events-none absolute -top-40 left-1/2 size-[650px] -translate-x-1/2 rounded-full opacity-35 blur-3xl"
        style={{
          background: "radial-gradient(circle, var(--theme-primary) 0%, transparent 70%)",
        }}
        aria-hidden="true"
      />

      <div className="container relative mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-4xl text-center">
          {/* Announcement Badge */}
          <div
            className="inline-flex max-w-full items-center gap-2 rounded-full border px-4 py-1.5 font-medium text-xs shadow-xs"
            style={{
              borderColor: "var(--theme-border)",
              backgroundColor: "var(--theme-bg-subtle)",
              color: "var(--theme-text)",
            }}
          >
            <Sparkles className="size-3.5 shrink-0" style={{ color: "var(--theme-primary)" }} />
            <span>{content.hero.badge || "Brand Collaboration & Sponsorship"}</span>
          </div>

          {/* Main Headline */}
          <h1 className="mt-6 break-words font-extrabold text-3xl tracking-tight sm:text-5xl lg:text-6xl lg:leading-[1.1]">
            {content.hero.title || "Empower Indonesia's Premier Developer Community"}
          </h1>

          {/* Subtitle / Objective Copy */}
          <p className="mx-auto mt-6 max-w-3xl text-foreground/80 text-base leading-relaxed sm:text-lg sm:leading-relaxed">
            {resolveStatTokens(
              content.hero.description ||
                "Connect your brand with over 10,000+ passionate software engineers, tech leads, system architects, and tech innovators in Jakarta.",
              effectiveStats,
            )}
          </p>

          <p className="mt-3 font-medium text-[var(--theme-primary)] text-sm sm:text-base">
            Let’s build something impactful together!
          </p>

          {/* Primary Hero CTA */}
          <div className="mt-8 flex justify-center">
            <Button
              asChild
              size="lg"
              className="h-12 max-w-full rounded-full px-6 font-medium text-[14px] shadow-md transition-all duration-200 hover:scale-[1.02] active:scale-95 sm:px-7"
              style={{
                backgroundColor: "var(--theme-primary)",
                color: "var(--theme-primary-foreground)",
              }}
            >
              <a href="#tiers" className="inline-flex items-center gap-2">
                <Trophy className="size-4 shrink-0" />
                <span>Explore Packages</span>
              </a>
            </Button>
          </div>
        </div>

        {/* Highlight Stats Row */}
        <div className="mt-14 flex flex-wrap items-stretch justify-center gap-3 sm:gap-4">
          {effectiveStats.map((stat, i) => (
            <div
              key={stat.id || i}
              className="flex w-[calc(50%-0.375rem)] min-w-0 max-w-[280px] flex-1 flex-col items-center justify-center rounded-2xl border p-4 text-center shadow-xs transition-all sm:w-auto sm:min-w-[140px] sm:p-5"
              style={{
                backgroundColor: "var(--theme-bg-subtle)",
                borderColor: "var(--theme-border)",
              }}
            >
              <span className="font-extrabold text-xl tracking-tight sm:text-3xl text-foreground">{stat.value}</span>
              <span className="mt-1 font-medium text-muted-foreground text-xs sm:text-sm">{stat.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
