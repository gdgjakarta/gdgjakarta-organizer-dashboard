"use client";

import { useState } from "react";

import { Plus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  RATE_CARD_DURATION_KEYS,
  RATE_CARD_DURATION_LABELS,
  type RateCardContent,
  type RateCardDurationKey,
  type RateCardSingleService,
} from "@/lib/rate-card/types";

import { RateCardCollapsibleCard } from "./rate-card-collapsible-card";
import { PricePairInputs } from "./rate-card-price-inputs";

interface RateCardServicesTabProps {
  content: RateCardContent;
  onChange: (next: RateCardContent) => void;
}

function createEmptyService(index: number): RateCardSingleService {
  const pair = { readyToPostIdr: 0, withGdgProductionIdr: 0 };
  return {
    id: `service-${Date.now()}-${index}`,
    name: `Service ${index + 1}`,
    specifications: "",
    pricingMode: "flat",
    flatPricing: pair,
    isActive: true,
  };
}

export function RateCardServicesTab({ content, onChange }: RateCardServicesTabProps) {
  const [lastAddedId, setLastAddedId] = useState<string | null>(null);

  const patchService = (index: number, patch: Partial<RateCardSingleService>) => {
    const singleServices = content.singleServices.map((service, idx) =>
      idx === index ? { ...service, ...patch } : service,
    );
    onChange({ ...content, singleServices });
  };

  const patchDurationPricing = (
    index: number,
    duration: RateCardDurationKey,
    pair: { readyToPostIdr: number; withGdgProductionIdr: number },
  ) => {
    const singleServices = content.singleServices.map((service, idx) => {
      if (idx !== index) return service;
      const pricing = service.pricing ?? {
        "1_week": pair,
        "2_weeks": pair,
        "1_month": pair,
      };
      return { ...service, pricing: { ...pricing, [duration]: pair } };
    });
    onChange({ ...content, singleServices });
  };

  const removeService = (index: number) => {
    onChange({ ...content, singleServices: content.singleServices.filter((_, idx) => idx !== index) });
  };

  const addService = () => {
    const nextService = createEmptyService(content.singleServices.length);
    setLastAddedId(nextService.id);
    onChange({
      ...content,
      singleServices: [...content.singleServices, nextService],
    });
  };

  return (
    <div className="space-y-4">
      {content.singleServices.map((service, index) => (
        <RateCardCollapsibleCard
          key={service.id}
          title={service.name || "Untitled service"}
          description={`Service ${index + 1} of ${content.singleServices.length}`}
          defaultOpen={service.id === lastAddedId}
          badges={
            <>
              <Badge variant="outline">{service.pricingMode === "flat" ? "Flat rate" : "Per duration"}</Badge>
              {!service.isActive ? <Badge variant="outline">Hidden</Badge> : null}
            </>
          }
          onRemove={() => removeService(index)}
        >
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={`service-${index}-name`}>Name</Label>
                <Input
                  id={`service-${index}-name`}
                  value={service.name}
                  maxLength={80}
                  onChange={(event) => patchService(index, { name: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`service-${index}-specs`}>Specifications</Label>
                <Input
                  id={`service-${index}-specs`}
                  value={service.specifications}
                  maxLength={240}
                  onChange={(event) => patchService(index, { specifications: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`service-${index}-mode`}>Pricing mode</Label>
                <Select
                  value={service.pricingMode}
                  onValueChange={(value) => {
                    const pricingMode = value === "duration" ? "duration" : "flat";
                    const emptyPair = { readyToPostIdr: 0, withGdgProductionIdr: 0 };
                    patchService(index, {
                      pricingMode,
                      pricing:
                        pricingMode === "duration"
                          ? (service.pricing ?? {
                              "1_week": { ...emptyPair },
                              "2_weeks": { ...emptyPair },
                              "1_month": { ...emptyPair },
                            })
                          : undefined,
                      flatPricing: pricingMode === "flat" ? (service.flatPricing ?? { ...emptyPair }) : undefined,
                    });
                  }}
                >
                  <SelectTrigger id={`service-${index}-mode`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="duration">Per duration (1 week / 2 weeks / 1 month)</SelectItem>
                    <SelectItem value="flat">Flat rate</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`service-${index}-production-label`}>Production column label (optional)</Label>
                <Input
                  id={`service-${index}-production-label`}
                  value={service.productionLabel ?? ""}
                  maxLength={80}
                  onChange={(event) => patchService(index, { productionLabel: event.target.value })}
                />
              </div>
              <div className="flex items-center gap-2 sm:col-span-2">
                <Switch
                  id={`service-${index}-active`}
                  checked={service.isActive}
                  onCheckedChange={(checked) => patchService(index, { isActive: checked })}
                />
                <Label htmlFor={`service-${index}-active`} className="text-sm">
                  Visible on the public page
                </Label>
              </div>
            </div>

            {service.pricingMode === "flat" ? (
              <div className="space-y-2 rounded-md border border-border/70 p-3">
                <p className="text-xs font-medium text-foreground">Flat rate</p>
                <PricePairInputs
                  idPrefix={`service-${index}-flat`}
                  value={service.flatPricing ?? { readyToPostIdr: 0, withGdgProductionIdr: 0 }}
                  onChange={(pair) => patchService(index, { flatPricing: pair })}
                  productionLabel={service.productionLabel}
                />
              </div>
            ) : (
              <div className="grid gap-3 lg:grid-cols-3">
                {RATE_CARD_DURATION_KEYS.map((duration) => (
                  <div key={duration} className="space-y-2 rounded-md border border-border/70 p-3">
                    <p className="text-xs font-medium text-foreground">{RATE_CARD_DURATION_LABELS[duration]} display</p>
                    <PricePairInputs
                      idPrefix={`service-${index}-${duration}`}
                      value={service.pricing?.[duration] ?? { readyToPostIdr: 0, withGdgProductionIdr: 0 }}
                      onChange={(pair) => patchDurationPricing(index, duration, pair)}
                      productionLabel={service.productionLabel}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </RateCardCollapsibleCard>
      ))}

      <Button type="button" variant="outline" onClick={addService} className="w-full">
        <Plus className="size-4" aria-hidden="true" />
        Add Single Service
      </Button>
    </div>
  );
}
