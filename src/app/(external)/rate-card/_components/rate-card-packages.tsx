import { Check } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  RATE_CARD_DURATION_KEYS,
  RATE_CARD_DURATION_LABELS,
  type RateCardDurationKey,
  type RateCardPackage,
  type RateCardProductionMode,
  toRateCardDeliverableItem,
} from "@/lib/rate-card/types";
import { cn, sanitizeHtml } from "@/lib/utils";

import { formatRateCardIdr, pickRateCardPrice } from "./rate-card-format";

interface RateCardPackagesProps {
  packages: RateCardPackage[];
  footnote: string;
  duration: RateCardDurationKey;
  productionMode: RateCardProductionMode;
  onDurationChange: (value: RateCardDurationKey) => void;
  onProductionModeChange: (value: RateCardProductionMode) => void;
}

export function RateCardPackages({
  packages,
  footnote,
  duration,
  productionMode,
  onDurationChange,
  onProductionModeChange,
}: RateCardPackagesProps) {
  const activePackages = packages.filter((pkg) => pkg.isActive);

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

        <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-muted/40 p-3 sm:flex-row sm:items-end sm:gap-4 print:hidden">
          <div className="space-y-1.5">
            <p className="px-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Display Duration
            </p>
            <ToggleGroup
              type="single"
              size="sm"
              variant="outline"
              value={duration}
              onValueChange={(value) => {
                if (value) onDurationChange(value as RateCardDurationKey);
              }}
              aria-label="Feed display duration"
              className="bg-background shadow-xs"
            >
              {RATE_CARD_DURATION_KEYS.map((key) => (
                <ToggleGroupItem key={key} value={key} aria-label={RATE_CARD_DURATION_LABELS[key]} className="px-3">
                  {RATE_CARD_DURATION_LABELS[key]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <div className="space-y-1.5">
            <p className="px-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Production Mode
            </p>
            <ToggleGroup
              type="single"
              size="sm"
              variant="outline"
              value={productionMode}
              onValueChange={(value) => {
                if (value) onProductionModeChange(value as RateCardProductionMode);
              }}
              aria-label="Production mode"
              className="bg-background shadow-xs"
            >
              <ToggleGroupItem value="partner_assets" className="px-3">
                Partner Assets
              </ToggleGroupItem>
              <ToggleGroupItem value="gdg_production" className="px-3">
                + GDG Production
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>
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
              {pkg.popular ? <div aria-hidden="true" className="h-1 w-full bg-primary" /> : null}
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
                  <p className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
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

      <div
        className="prose prose-xs dark:prose-invert mt-6 max-w-none rounded-xl border border-border/60 bg-muted/30 px-4 py-3 text-xs leading-relaxed text-muted-foreground [&_a]:text-primary [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-4 [&_p]:my-1 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:pl-4"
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
