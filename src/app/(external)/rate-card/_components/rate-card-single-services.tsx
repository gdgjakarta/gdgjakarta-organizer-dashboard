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
    <section className="border-y border-border/60 bg-muted/20">
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 print:px-8 print:py-6">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            Single Services (A La Carte)
          </h2>
          <p className="text-sm text-muted-foreground">
            One-off placements for teams that only need a specific channel or format.
          </p>
        </div>

        <div className="mt-6 grid gap-3">
          {activeServices.map((service) => {
            const isFlat = service.pricingMode === "flat";
            const pricePair = isFlat ? service.flatPricing : service.pricing?.[duration];
            const price = pickRateCardPrice(pricePair, productionMode);

            return (
              <Card key={service.id} className="border-border/70">
                <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-foreground">{service.name}</h3>
                      <Badge variant="outline" className="text-[10px] uppercase tracking-wide">
                        {isFlat ? "Flat rate" : RATE_CARD_DURATION_LABELS[duration]}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{service.specifications}</p>
                  </div>
                  <div className="sm:text-right">
                    <p className="text-lg font-semibold tabular-nums text-foreground">{formatRateCardIdr(price)}</p>
                    <p className="text-[11px] text-muted-foreground">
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
