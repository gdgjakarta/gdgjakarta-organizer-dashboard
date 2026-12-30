import { Activity, Eye, MapPin, TrendingUp, Users } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type {
  RateCardAudienceInsights as RateCardAudienceInsightsData,
  RateCardDemographicSlice,
} from "@/lib/rate-card/types";

import { formatRateCardCount } from "./rate-card-format";

interface RateCardAudienceInsightsProps {
  insights: RateCardAudienceInsightsData | null | undefined;
}

function DemographicBreakdownCard({
  title,
  icon,
  slices,
}: {
  title: string;
  icon: React.ReactNode;
  slices: RateCardDemographicSlice[];
}) {
  if (slices.length === 0) return null;

  return (
    <Card className="rounded-2xl border-border/70 bg-card/85 shadow-xs">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold tracking-tight text-foreground">
          {icon}
          <span className="min-w-0 break-words">{title}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {slices.map((slice) => (
          <div key={slice.label} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium text-foreground/90">{slice.label}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{slice.pct.toFixed(1)}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary/80 transition-all"
                style={{ width: `${Math.min(100, Math.max(0, slice.pct))}%` }}
              />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function RateCardAudienceInsights({ insights }: RateCardAudienceInsightsProps) {
  if (!insights) return null;

  const hasPerformance =
    insights.monthlyViews !== null || insights.monthlyReach !== null || insights.engagementRatePct !== null;
  const hasDemographics = insights.age.length > 0 || insights.gender.length > 0 || insights.topCities.length > 0;

  if (!hasPerformance && !hasDemographics) return null;

  return (
    <section className="border-b border-border/60 bg-muted/20">
      <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-14 print:px-8 print:py-6">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">Audience Insights</p>
          <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            30-Day Performance &amp; Audience Profile
          </h2>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Aggregated Instagram impressions, reach, and follower demographics from the last 30 days to help you
            evaluate campaign fit.
          </p>
        </div>

        {hasPerformance ? (
          <div className="mt-7 grid gap-4 sm:grid-cols-3">
            {insights.monthlyViews !== null ? (
              <Card className="rounded-2xl border-border/70 bg-card/90 shadow-xs">
                <CardContent className="flex flex-col gap-2 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 text-xs font-medium text-muted-foreground">30-Day Views / Impressions</p>
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Eye className="size-4" aria-hidden="true" />
                    </span>
                  </div>
                  <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground sm:text-3xl">
                    {formatRateCardCount(insights.monthlyViews)}
                  </p>
                  <p className="text-xs text-muted-foreground">Total content views across Reels, Feed &amp; Stories</p>
                </CardContent>
              </Card>
            ) : null}

            {insights.monthlyReach !== null ? (
              <Card className="rounded-2xl border-border/70 bg-card/90 shadow-xs">
                <CardContent className="flex flex-col gap-2 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 text-xs font-medium text-muted-foreground">30-Day Accounts Reached</p>
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
                      <TrendingUp className="size-4" aria-hidden="true" />
                    </span>
                  </div>
                  <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground sm:text-3xl">
                    {formatRateCardCount(insights.monthlyReach)}
                  </p>
                  <p className="text-xs text-muted-foreground">Unique accounts exposed to GDG Jakarta content</p>
                </CardContent>
              </Card>
            ) : null}

            {insights.engagementRatePct !== null ? (
              <Card className="rounded-2xl border-border/70 bg-card/90 shadow-xs">
                <CardContent className="flex flex-col gap-2 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 text-xs font-medium text-muted-foreground">Engagement Rate (by Reach)</p>
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                      <Activity className="size-4" aria-hidden="true" />
                    </span>
                  </div>
                  <p className="text-2xl font-bold tracking-tight tabular-nums text-foreground sm:text-3xl">
                    {insights.engagementRatePct.toFixed(1)}%
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {insights.monthlyAccountsEngaged !== null
                      ? `${formatRateCardCount(insights.monthlyAccountsEngaged)} accounts engaged in the last 30 days`
                      : "Active community interactions per account reached"}
                  </p>
                </CardContent>
              </Card>
            ) : null}
          </div>
        ) : null}

        {hasDemographics ? (
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <DemographicBreakdownCard
              title="Age Distribution"
              icon={<Users className="size-4 text-primary" aria-hidden="true" />}
              slices={insights.age}
            />
            <DemographicBreakdownCard
              title="Gender Split"
              icon={<Users className="size-4 text-primary" aria-hidden="true" />}
              slices={insights.gender}
            />
            <DemographicBreakdownCard
              title="Top Cities"
              icon={<MapPin className="size-4 text-primary" aria-hidden="true" />}
              slices={insights.topCities}
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}
