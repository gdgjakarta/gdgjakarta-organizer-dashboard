import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  RATE_CARD_DURATION_KEYS,
  RATE_CARD_DURATION_LABELS,
  type RateCardDurationKey,
  type RateCardProductionMode,
  type RateCardSingleService,
} from "@/lib/rate-card/types";

import { formatRateCardIdr, pickRateCardPrice } from "./rate-card-format";

interface RateCardSingleServicesProps {
  services: RateCardSingleService[];
  duration: RateCardDurationKey;
  productionMode: RateCardProductionMode;
}

export function RateCardSingleServices({ services, duration, productionMode }: RateCardSingleServicesProps) {
  const activeServices = services.filter((service) => service.isActive);

  return (
    <section className="border-y border-border/60 bg-muted/25">
      <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16 print:px-8 print:py-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">A La Carte</p>
            <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Single Services</h2>
            <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
              One-off placements for teams that only need a specific channel or format.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 print:hidden">
            <Badge variant="outline" className="h-6 rounded-full bg-background/80 px-2.5 text-xs">
              {RATE_CARD_DURATION_LABELS[duration]}
            </Badge>
            <Badge variant="outline" className="h-6 rounded-full bg-background/80 px-2.5 text-xs text-muted-foreground">
              {productionMode === "gdg_production" ? "GDG Design & Production" : "Partner Assets"}
            </Badge>
          </div>
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {activeServices.map((service) => {
            const isFlat = service.pricingMode === "flat";
            const pricePair = isFlat ? service.flatPricing : service.pricing?.[duration];
            const price = pickRateCardPrice(pricePair, productionMode);

            return (
              <Card
                key={service.id}
                className="rounded-2xl border-border/70 bg-card/90 shadow-xs transition-all hover:border-border"
              >
                <CardContent className="flex h-full flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold tracking-tight text-foreground">{service.name}</h3>
                      <Badge
                        variant={isFlat ? "secondary" : "outline"}
                        className="rounded-full px-2 text-[10px] uppercase tracking-wider"
                      >
                        {isFlat ? "Flat rate" : RATE_CARD_DURATION_LABELS[duration]}
                      </Badge>
                    </div>
                    <p className="text-sm leading-relaxed text-muted-foreground">{service.specifications}</p>
                  </div>
                  <div className="shrink-0 border-t border-border/60 pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5 sm:text-right">
                    <p className="text-xl font-bold tracking-tight tabular-nums text-foreground">
                      {formatRateCardIdr(price)}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {productionMode === "gdg_production"
                        ? (service.productionLabel ?? "GDG design & production")
                        : "Partner assets ready to post"}
                    </p>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <div className="mt-6 hidden print:block">
          <h3 className="mb-2 text-sm font-semibold text-foreground">Single service price matrix</h3>
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="py-1.5 pr-2 font-medium">Service</th>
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
              {activeServices.map((service) => (
                <tr key={service.id} className="border-b border-border/60">
                  <td className="py-1.5 pr-2 font-medium text-foreground">{service.name}</td>
                  {RATE_CARD_DURATION_KEYS.map((key) => {
                    const pair = service.pricingMode === "flat" ? service.flatPricing : service.pricing?.[key];
                    return (
                      <td key={`${service.id}-${key}-partner`} className="py-1.5 pr-2 tabular-nums">
                        {pair ? formatRateCardIdr(pair.readyToPostIdr) : "—"}
                      </td>
                    );
                  })}
                  {RATE_CARD_DURATION_KEYS.map((key) => {
                    const pair = service.pricingMode === "flat" ? service.flatPricing : service.pricing?.[key];
                    return (
                      <td key={`${service.id}-${key}-gdg`} className="py-1.5 pr-2 tabular-nums">
                        {pair ? formatRateCardIdr(pair.withGdgProductionIdr) : "—"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
