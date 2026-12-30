import { ArrowUpRight, Check, Mail } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  RATE_CARD_DURATION_KEYS,
  RATE_CARD_DURATION_LABELS,
  type RateCardCtaConfig,
  type RateCardDurationKey,
  type RateCardPackage,
  type RateCardProductionMode,
  toRateCardDeliverableItem,
} from "@/lib/rate-card/types";
import { cn, sanitizeHtml } from "@/lib/utils";

import { formatRateCardIdr, pickRateCardPrice } from "./rate-card-format";
import { RateCardPricingControls } from "./rate-card-pricing-controls";

interface RateCardPackagesProps {
  packages: RateCardPackage[];
  footnote: string;
  cta: RateCardCtaConfig;
  duration: RateCardDurationKey;
  productionMode: RateCardProductionMode;
  onDurationChange: (value: RateCardDurationKey) => void;
  onProductionModeChange: (value: RateCardProductionMode) => void;
}

export function RateCardPackages({
  packages,
  footnote,
  cta,
  duration,
  productionMode,
  onDurationChange,
  onProductionModeChange,
}: RateCardPackagesProps) {
  const activePackages = packages.filter((pkg) => pkg.isActive);
  const isExternalCta = cta.ctaUrl.startsWith("https:");

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16 print:px-8 print:py-6">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">Packages</p>
          <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Strategic Promotion Packages
          </h2>
          <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
            Choose a feed display window and whether your team supplies ready-to-post creatives or partners with GDG
            Jakarta for design &amp; production.
          </p>
        </div>

        <RateCardPricingControls
          duration={duration}
          productionMode={productionMode}
          onDurationChange={onDurationChange}
          onProductionModeChange={onProductionModeChange}
        />
      </div>

      <div className="mt-8 grid gap-5 md:grid-cols-3">
        {activePackages.map((pkg) => {
          const price = pickRateCardPrice(pkg.pricing[duration], productionMode);

          return (
            <Card
              key={pkg.id}
              className={cn(
                "relative flex flex-col overflow-hidden rounded-2xl border-border/70 bg-card transition-all",
                pkg.popular
                  ? "border-primary/50 bg-gradient-to-b from-primary/[0.04] to-card shadow-md ring-1 ring-primary/20"
                  : "shadow-xs hover:border-border",
              )}
            >
              <CardHeader className="gap-3 border-b border-border/60 pb-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-lg font-semibold tracking-tight">{pkg.name}</CardTitle>
                  {pkg.badge ? (
                    <Badge variant={pkg.popular ? "default" : "secondary"} className="rounded-full px-2.5">
                      {pkg.badge}
                    </Badge>
                  ) : null}
                </div>
                <CardDescription className="leading-relaxed">{pkg.subtitle}</CardDescription>
                <div className="pt-2">
                  <p className="break-words text-2xl font-bold tracking-tight tabular-nums text-foreground sm:text-3xl">
                    {formatRateCardIdr(price)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {RATE_CARD_DURATION_LABELS[duration]} display ·{" "}
                    {productionMode === "gdg_production" ? "GDG design & production" : "partner assets ready to post"}
                  </p>
                </div>
              </CardHeader>
              <CardContent className="flex-1 pt-5">
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  What&apos;s Included
                </p>
                <ul className="space-y-3 text-sm text-foreground/90">
                  {(() => {
                    const seen = new Map<string, number>();
                    return pkg.deliverables.map((rawDeliverable) => {
                      const item = toRateCardDeliverableItem(rawDeliverable);
                      const count = (seen.get(item.label) ?? 0) + 1;
                      seen.set(item.label, count);
                      return (
                        <li key={`${pkg.id}-${item.label}-${count}`} className="space-y-1.5">
                          <div className="flex items-start gap-2.5">
                            <span className="mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                              <Check className="size-3" aria-hidden="true" />
                            </span>
                            <span className="leading-snug">{item.label}</span>
                          </div>
                          {item.perks.length > 0 ? (
                            <ul className="ml-7 space-y-1 border-l-2 border-primary/20 pl-3 text-xs text-muted-foreground">
                              {(() => {
                                const seenPerks = new Map<string, number>();
                                return item.perks.map((perk) => {
                                  const perkCount = (seenPerks.get(perk) ?? 0) + 1;
                                  seenPerks.set(perk, perkCount);
                                  return (
                                    <li
                                      key={`${pkg.id}-${item.label}-${count}-perk-${perk}-${perkCount}`}
                                      className="flex items-start gap-1.5"
                                    >
                                      <Check className="mt-0.5 size-3 shrink-0 text-primary/70" aria-hidden="true" />
                                      <span className="leading-relaxed">{perk}</span>
                                    </li>
                                  );
                                });
                              })()}
                            </ul>
                          ) : null}
                        </li>
                      );
                    });
                  })()}
                </ul>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card className="mt-5 rounded-2xl border-dashed border-border/80 bg-muted/20 shadow-xs transition-colors hover:border-primary/40">
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-semibold tracking-tight text-foreground">Have a custom request?</h3>
              <Badge variant="outline" className="rounded-full bg-background/80 px-2.5 text-xs">
                Custom
              </Badge>
            </div>
            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
              Need a tailored campaign, multi-event sponsorship, or custom deliverables? Let&apos;s build a package
              around your goals.
            </p>
          </div>
          <Button
            asChild
            variant="outline"
            className="h-10 w-full gap-2 rounded-full border-border/80 bg-background/90 px-5 font-medium shadow-xs transition-all hover:border-border hover:bg-muted/80 sm:w-auto sm:shrink-0"
          >
            <a
              href={cta.ctaUrl}
              rel={isExternalCta ? "noopener noreferrer" : undefined}
              target={isExternalCta ? "_blank" : undefined}
            >
              <Mail className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <span>Contact Us</span>
              <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </a>
          </Button>
        </CardContent>
      </Card>

      <div
        className="prose prose-xs dark:prose-invert mt-6 max-w-none break-words rounded-xl border border-border/60 bg-muted/30 px-4 py-3 text-xs leading-relaxed text-muted-foreground [&_a]:text-primary [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-4 [&_p]:my-1 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:pl-4"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: HTML sanitized via sanitizeHtml()
        dangerouslySetInnerHTML={{ __html: sanitizeHtml(footnote) }}
      />

      {/* Full price matrix, captured in Print / Save as PDF */}
      <div className="mt-6 hidden print:block">
        <h3 className="mb-2 text-sm font-semibold text-foreground">Full price matrix</h3>
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th className="py-1.5 pr-2 font-medium">Package</th>
              {RATE_CARD_DURATION_KEYS.map((key) => (
                <th key={`${key}-partner`} className="py-1.5 pr-2 font-medium">
                  {RATE_CARD_DURATION_LABELS[key]} · Partner Assets
                </th>
              ))}
              {RATE_CARD_DURATION_KEYS.map((key) => (
                <th key={`${key}-gdg`} className="py-1.5 pr-2 font-medium">
                  {RATE_CARD_DURATION_LABELS[key]} · GDG Production
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {activePackages.map((pkg) => (
              <tr key={pkg.id} className="border-b border-border/60">
                <td className="py-1.5 pr-2 font-medium text-foreground">{pkg.name}</td>
                {RATE_CARD_DURATION_KEYS.map((key) => (
                  <td key={`${pkg.id}-${key}-partner`} className="py-1.5 pr-2 tabular-nums">
                    {formatRateCardIdr(pkg.pricing[key].readyToPostIdr)}
                  </td>
                ))}
                {RATE_CARD_DURATION_KEYS.map((key) => (
                  <td key={`${pkg.id}-${key}-gdg`} className="py-1.5 pr-2 tabular-nums">
                    {formatRateCardIdr(pkg.pricing[key].withGdgProductionIdr)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
