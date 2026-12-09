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
    <section className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 print:px-8 print:py-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            Strategic Promotion Packages
          </h2>
          <p className="text-sm text-muted-foreground">
            Feed display duration: 1 week, 2 weeks, or 1 month. Pick the production mode that fits your team.
          </p>
        </div>

        <div className="flex flex-col gap-2 print:hidden">
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={duration}
            onValueChange={(value) => {
              if (value) onDurationChange(value as RateCardDurationKey);
            }}
            aria-label="Feed display duration"
          >
            {RATE_CARD_DURATION_KEYS.map((key) => (
              <ToggleGroupItem key={key} value={key} aria-label={RATE_CARD_DURATION_LABELS[key]}>
                {RATE_CARD_DURATION_LABELS[key]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={productionMode}
            onValueChange={(value) => {
              if (value) onProductionModeChange(value as RateCardProductionMode);
            }}
            aria-label="Production mode"
          >
            <ToggleGroupItem value="partner_assets">Partner Assets</ToggleGroupItem>
            <ToggleGroupItem value="gdg_production">+ GDG Design &amp; Production</ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {activePackages.map((pkg) => {
          const price = pickRateCardPrice(pkg.pricing[duration], productionMode);

          return (
            <Card
              key={pkg.id}
              className={cn(
                "flex flex-col border-border/70",
                pkg.popular && "border-primary/40 shadow-sm ring-1 ring-primary/20",
              )}
            >
              <CardHeader className="gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base">{pkg.name}</CardTitle>
                  {pkg.badge ? <Badge variant={pkg.popular ? "default" : "secondary"}>{pkg.badge}</Badge> : null}
                </div>
                <CardDescription>{pkg.subtitle}</CardDescription>
                <div className="pt-1">
                  <p className="text-2xl font-semibold tabular-nums text-foreground">{formatRateCardIdr(price)}</p>
                  <p className="text-xs text-muted-foreground">
                    {RATE_CARD_DURATION_LABELS[duration]} display ·{" "}
                    {productionMode === "gdg_production" ? "GDG design & production" : "partner assets ready to post"}
                  </p>
                </div>
              </CardHeader>
              <CardContent className="flex-1">
                <ul className="space-y-2 text-sm text-muted-foreground">
                  {(() => {
                    const seen = new Map<string, number>();
                    return pkg.deliverables.map((rawDeliverable) => {
                      const item = toRateCardDeliverableItem(rawDeliverable);
                      const count = (seen.get(item.label) ?? 0) + 1;
                      seen.set(item.label, count);
                      return (
                        <li key={`${pkg.id}-${item.label}-${count}`} className="space-y-1">
                          <div className="flex gap-2">
                            <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                            <span>{item.label}</span>
                          </div>
                          {item.perks.length > 0 ? (
                            <ul className="ml-6 space-y-1 border-l border-border/60 pl-2.5 text-xs text-muted-foreground">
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
                                      <Check className="mt-0.5 size-3 shrink-0 text-primary/80" aria-hidden="true" />
                                      <span>{perk}</span>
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
        className="prose prose-xs dark:prose-invert mt-4 max-w-none text-xs leading-relaxed text-muted-foreground [&_a]:text-primary [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-4 [&_p]:my-1 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:pl-4"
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
