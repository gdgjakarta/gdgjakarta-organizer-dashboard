import { ArrowUpRight, Globe, Mail, PlayCircle, Printer, Sparkles, Users } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { describeRateCardMetricsSource } from "@/lib/rate-card/metrics";
import type { RateCardContent, RateCardResolvedMetrics } from "@/lib/rate-card/types";
import { sanitizeHtml } from "@/lib/utils";

import { formatRateCardCount, formatRateCardSyncedAt } from "./rate-card-format";

export function RateCardInstagramBadge({ handle }: { handle: string }) {
  const igHandle = handle.trim().replace(/^@+/, "");
  if (!igHandle) return null;

  return (
    <Badge
      asChild
      variant="outline"
      className="h-8 gap-1.5 rounded-full border-border/80 bg-background/80 px-3 text-xs font-medium text-foreground shadow-xs transition-colors hover:border-border hover:bg-muted/80 hover:text-foreground"
    >
      <a href={`https://instagram.com/${encodeURIComponent(igHandle)}`} target="_blank" rel="noopener noreferrer">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          className="size-3.5! text-pink-600 dark:text-pink-400"
          aria-hidden="true"
        >
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
        </svg>
        <span>@{igHandle}</span>
        <ArrowUpRight
          className="size-3! text-muted-foreground transition-transform group-hover/badge:translate-x-0.5 group-hover/badge:-translate-y-0.5"
          aria-hidden="true"
        />
      </a>
    </Badge>
  );
}

interface RateCardHeroProps {
  content: RateCardContent;
  metrics: RateCardResolvedMetrics;
  onPrint: () => void;
}

export function RateCardHero({ content, metrics, onPrint }: RateCardHeroProps) {
  const syncedAt = formatRateCardSyncedAt(metrics.lastSyncedAt);
  const isExternalCta = content.cta.ctaUrl.startsWith("https:");
  const hasIgHandle = content.cta.instagramHandle.trim().replace(/^@+/, "").length > 0;

  return (
    <section className="relative overflow-hidden border-b border-border/60 bg-gradient-to-b from-muted/50 via-background to-background">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 right-0 size-96 rounded-full bg-primary/5 blur-3xl print:hidden"
      />
      <div className="relative mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16 print:px-8 print:py-6">
        {/* Print-only masthead */}
        <div className="mb-6 hidden items-center justify-between border-b border-border pb-3 print:flex">
          <div>
            <p className="text-lg font-semibold text-foreground">GDG Jakarta</p>
            <p className="text-xs text-muted-foreground">Google Developer Group Jakarta</p>
          </div>
          <p className="text-xs text-muted-foreground">{content.header.updatedLabel}</p>
        </div>

        <div className="flex flex-col gap-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="secondary"
                className="h-6 gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 text-primary"
              >
                <Sparkles className="size-3.5" aria-hidden="true" />
                {content.header.badge}
              </Badge>
              <Badge variant="outline" className="h-6 rounded-full bg-background/80 px-3">
                {content.header.audienceLabel}
              </Badge>
            </div>
            <Badge variant="outline" className="h-6 rounded-full bg-background/60 px-3 text-muted-foreground">
              {content.header.updatedLabel}
            </Badge>
          </div>

          <div className="flex flex-col gap-4">
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              Google Developer Group Jakarta
            </p>
            <h1 className="max-w-3xl text-3xl font-bold tracking-tight text-foreground sm:text-5xl sm:leading-[1.1]">
              {content.header.title}
            </h1>
            <div
              className="prose prose-sm dark:prose-invert max-w-2xl leading-relaxed text-muted-foreground sm:text-base [&_a]:text-primary [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:pl-5"
              // biome-ignore lint/security/noDangerouslySetInnerHtml: HTML sanitized via sanitizeHtml()
              dangerouslySetInnerHTML={{ __html: sanitizeHtml(content.header.subtitle) }}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="rounded-2xl border-border/70 bg-card/80 shadow-xs transition-colors hover:border-border">
              <CardContent className="flex flex-col gap-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-muted-foreground">Instagram Followers</p>
                  <span className="flex size-8 items-center justify-center rounded-xl bg-pink-500/10 text-pink-600 dark:text-pink-400">
                    <Users className="size-4" aria-hidden="true" />
                  </span>
                </div>
                <div className="space-y-1">
                  <p className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
                    {formatRateCardCount(metrics.followersCount)}
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {content.metricsOverride.followersCaption}
                  </p>
                </div>
              </CardContent>
            </Card>
            <Card className="rounded-2xl border-border/70 bg-card/80 shadow-xs transition-colors hover:border-border">
              <CardContent className="flex flex-col gap-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-muted-foreground">Avg. Organic Reels Views</p>
                  <span className="flex size-8 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
                    <PlayCircle className="size-4" aria-hidden="true" />
                  </span>
                </div>
                <div className="space-y-1">
                  <p className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
                    {formatRateCardCount(metrics.avgOrganicReelsViews)}
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {content.metricsOverride.reelsCaption}
                  </p>
                </div>
              </CardContent>
            </Card>
            <Card className="rounded-2xl border-border/70 bg-card/80 shadow-xs transition-colors hover:border-border">
              <CardContent className="flex flex-col gap-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-muted-foreground">{content.metricsOverride.ecosystemLabel}</p>
                  <span className="flex size-8 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    <Globe className="size-4" aria-hidden="true" />
                  </span>
                </div>
                <div className="space-y-1">
                  <p className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                    {content.metricsOverride.ecosystemValue}
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {content.metricsOverride.ecosystemCaption}
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                asChild
                size="lg"
                className="h-10 gap-2 rounded-full px-5 font-medium shadow-sm transition-all hover:shadow"
              >
                <a
                  href={content.cta.ctaUrl}
                  rel={isExternalCta ? "noopener noreferrer" : undefined}
                  target={isExternalCta ? "_blank" : undefined}
                >
                  <Mail className="size-4" aria-hidden="true" />
                  <span>{content.cta.ctaLabel}</span>
                  <ArrowUpRight
                    className="size-4 opacity-80 transition-transform group-hover/button:translate-x-0.5 group-hover/button:-translate-y-0.5"
                    aria-hidden="true"
                  />
                </a>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={onPrint}
                className="h-10 gap-2 rounded-full border-border/80 bg-background/80 px-4.5 font-medium shadow-xs transition-all hover:border-border hover:bg-muted/80 print:hidden"
              >
                <Printer
                  className="size-4 text-muted-foreground transition-colors group-hover/button:text-foreground"
                  aria-hidden="true"
                />
                <span>Print / Save as PDF</span>
              </Button>
              {hasIgHandle ? (
                <>
                  <span className="mx-0.5 hidden h-5 w-px bg-border/70 sm:block print:hidden" aria-hidden="true" />
                  <RateCardInstagramBadge handle={content.cta.instagramHandle} />
                </>
              ) : null}
            </div>

            <p className="text-xs text-muted-foreground/80">
              {describeRateCardMetricsSource(metrics.source)}
              {syncedAt ? ` · ${syncedAt}` : ""}
              {metrics.source === "meta_cached" ? " · refreshed every 6 hours" : ""}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
