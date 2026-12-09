import { ArrowUpRight, AtSign, Mail, Printer, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { describeRateCardMetricsSource } from "@/lib/rate-card/metrics";
import type { RateCardContent, RateCardResolvedMetrics } from "@/lib/rate-card/types";
import { sanitizeHtml } from "@/lib/utils";

import { formatRateCardCount, formatRateCardSyncedAt } from "./rate-card-format";

interface RateCardHeroProps {
  content: RateCardContent;
  metrics: RateCardResolvedMetrics;
  onPrint: () => void;
}

export function RateCardHero({ content, metrics, onPrint }: RateCardHeroProps) {
  const syncedAt = formatRateCardSyncedAt(metrics.lastSyncedAt);
  const isExternalCta = content.cta.ctaUrl.startsWith("https:");

  return (
    <section className="border-b border-border/60 bg-gradient-to-b from-muted/40 to-background">
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 print:px-8 print:py-6">
        {/* Print-only masthead */}
        <div className="mb-6 hidden items-center justify-between border-b border-border pb-3 print:flex">
          <div>
            <p className="text-lg font-semibold text-foreground">GDG Jakarta</p>
            <p className="text-xs text-muted-foreground">Google Developer Group Jakarta</p>
          </div>
          <p className="text-xs text-muted-foreground">{content.header.updatedLabel}</p>
        </div>

        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="gap-1.5">
              <Sparkles className="size-3.5" aria-hidden="true" />
              {content.header.badge}
            </Badge>
            <Badge variant="outline">{content.header.audienceLabel}</Badge>
            <Badge variant="outline" className="text-muted-foreground">
              {content.header.updatedLabel}
            </Badge>
          </div>

          <div className="flex flex-col gap-3">
            <p className="text-sm font-medium text-muted-foreground">Google Developer Group Jakarta</p>
            <h1 className="max-w-3xl text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              {content.header.title}
            </h1>
            <div
              className="prose prose-sm dark:prose-invert max-w-2xl leading-relaxed text-muted-foreground sm:text-base [&_a]:text-primary [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:pl-5"
              // biome-ignore lint/security/noDangerouslySetInnerHtml: HTML sanitized via sanitizeHtml()
              dangerouslySetInnerHTML={{ __html: sanitizeHtml(content.header.subtitle) }}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Card className="border-border/70">
              <CardContent className="flex flex-col gap-1 p-4">
                <p className="text-xs font-medium text-muted-foreground">Instagram Followers</p>
                <p className="text-2xl font-semibold tabular-nums text-foreground">
                  {formatRateCardCount(metrics.followersCount)}
                </p>
                <p className="text-xs text-muted-foreground">{content.metricsOverride.followersCaption}</p>
              </CardContent>
            </Card>
            <Card className="border-border/70">
              <CardContent className="flex flex-col gap-1 p-4">
                <p className="text-xs font-medium text-muted-foreground">Avg. Organic Reels Views</p>
                <p className="text-2xl font-semibold tabular-nums text-foreground">
                  {formatRateCardCount(metrics.avgOrganicReelsViews)}
                </p>
                <p className="text-xs text-muted-foreground">{content.metricsOverride.reelsCaption}</p>
              </CardContent>
            </Card>
            <Card className="border-border/70">
              <CardContent className="flex flex-col gap-1 p-4">
                <p className="text-xs font-medium text-muted-foreground">{content.metricsOverride.ecosystemLabel}</p>
                <p className="text-2xl font-semibold text-foreground">{content.metricsOverride.ecosystemValue}</p>
                <p className="text-xs text-muted-foreground">{content.metricsOverride.ecosystemCaption}</p>
              </CardContent>
            </Card>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button asChild size="sm">
              <a
                href={content.cta.ctaUrl}
                rel={isExternalCta ? "noopener noreferrer" : undefined}
                target={isExternalCta ? "_blank" : undefined}
              >
                <Mail className="size-4" aria-hidden="true" />
                {content.cta.ctaLabel}
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </a>
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={onPrint} className="print:hidden">
              <Printer className="size-4" aria-hidden="true" />
              Print / Save as PDF
            </Button>
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <AtSign className="size-3.5" aria-hidden="true" />
              {content.cta.instagramHandle}
            </span>
          </div>

          <p className="text-[11px] text-muted-foreground">
            {describeRateCardMetricsSource(metrics.source)}
            {syncedAt ? ` · ${syncedAt}` : ""}
            {metrics.source === "meta_cached" ? " · refreshed every 6 hours" : ""}
          </p>
        </div>
      </div>
    </section>
  );
}
