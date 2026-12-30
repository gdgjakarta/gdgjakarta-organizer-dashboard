"use client";

import { useState } from "react";

import { Check, Plus, Trash2, X } from "lucide-react";

import { HtmlEditText } from "@/components/html-edit-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  RATE_CARD_DURATION_KEYS,
  RATE_CARD_DURATION_LABELS,
  type RateCardContent,
  type RateCardDeliverable,
  type RateCardDurationKey,
  type RateCardPackage,
  toRateCardDeliverableItem,
} from "@/lib/rate-card/types";

import { RateCardCollapsibleCard } from "./rate-card-collapsible-card";
import { PricePairInputs } from "./rate-card-price-inputs";

interface RateCardPackagesTabProps {
  content: RateCardContent;
  onChange: (next: RateCardContent) => void;
}

function createEmptyPackage(index: number): RateCardPackage {
  const pair = { readyToPostIdr: 0, withGdgProductionIdr: 0 };
  return {
    id: `tier-${Date.now()}-${index}`,
    name: `Tier ${index + 1}`,
    subtitle: "",
    deliverables: [],
    pricing: { "1_week": pair, "2_weeks": pair, "1_month": pair },
    isActive: true,
  };
}

export function RateCardPackagesTab({ content, onChange }: RateCardPackagesTabProps) {
  const [lastAddedId, setLastAddedId] = useState<string | null>(null);

  const patchPackage = (index: number, patch: Partial<RateCardPackage>) => {
    const packages = content.packages.map((pkg, idx) => (idx === index ? { ...pkg, ...patch } : pkg));
    onChange({ ...content, packages });
  };

  const patchPricing = (
    index: number,
    duration: RateCardDurationKey,
    pair: RateCardPackage["pricing"][RateCardDurationKey],
  ) => {
    const packages = content.packages.map((pkg, idx) =>
      idx === index ? { ...pkg, pricing: { ...pkg.pricing, [duration]: pair } } : pkg,
    );
    onChange({ ...content, packages });
  };

  const patchDeliverables = (pkgIndex: number, deliverables: RateCardDeliverable[]) =>
    patchPackage(pkgIndex, { deliverables });

  const serializeDeliverable = (label: string, perks: string[]): RateCardDeliverable =>
    perks.length > 0 ? { label, perks } : label;

  const updateDeliverableLabel = (pkgIndex: number, itemIndex: number, label: string) => {
    const current = content.packages[pkgIndex]?.deliverables ?? [];
    const next = current.map((entry, idx) => {
      if (idx !== itemIndex) return entry;
      const normalized = toRateCardDeliverableItem(entry);
      return serializeDeliverable(label, normalized.perks);
    });
    patchDeliverables(pkgIndex, next);
  };

  const addDeliverable = (pkgIndex: number) => {
    const current = content.packages[pkgIndex]?.deliverables ?? [];
    if (current.length >= 12) return;
    patchDeliverables(pkgIndex, [...current, ""]);
  };

  const removeDeliverable = (pkgIndex: number, itemIndex: number) => {
    const current = content.packages[pkgIndex]?.deliverables ?? [];
    patchDeliverables(
      pkgIndex,
      current.filter((_, idx) => idx !== itemIndex),
    );
  };

  const addPerk = (pkgIndex: number, itemIndex: number) => {
    const current = content.packages[pkgIndex]?.deliverables ?? [];
    const next = current.map((entry, idx) => {
      if (idx !== itemIndex) return entry;
      const normalized = toRateCardDeliverableItem(entry);
      if (normalized.perks.length >= 12) return entry;
      return { label: normalized.label, perks: [...normalized.perks, ""] };
    });
    patchDeliverables(pkgIndex, next);
  };

  const updatePerk = (pkgIndex: number, itemIndex: number, perkIndex: number, value: string) => {
    const current = content.packages[pkgIndex]?.deliverables ?? [];
    const next = current.map((entry, idx) => {
      if (idx !== itemIndex) return entry;
      const normalized = toRateCardDeliverableItem(entry);
      const perks = normalized.perks.map((perk, pIdx) => (pIdx === perkIndex ? value : perk));
      return { label: normalized.label, perks };
    });
    patchDeliverables(pkgIndex, next);
  };

  const removePerk = (pkgIndex: number, itemIndex: number, perkIndex: number) => {
    const current = content.packages[pkgIndex]?.deliverables ?? [];
    const next = current.map((entry, idx) => {
      if (idx !== itemIndex) return entry;
      const normalized = toRateCardDeliverableItem(entry);
      const perks = normalized.perks.filter((_, pIdx) => pIdx !== perkIndex);
      return serializeDeliverable(normalized.label, perks);
    });
    patchDeliverables(pkgIndex, next);
  };

  const removePackage = (index: number) => {
    onChange({ ...content, packages: content.packages.filter((_, idx) => idx !== index) });
  };

  const addPackage = () => {
    const nextPkg = createEmptyPackage(content.packages.length);
    setLastAddedId(nextPkg.id);
    onChange({ ...content, packages: [...content.packages, nextPkg] });
  };

  return (
    <div className="space-y-4">
      <Card className="border-border/70">
        <CardHeader className="gap-1">
          <CardTitle className="text-base">Pricing Footnote</CardTitle>
          <CardDescription>Explains the difference between partner assets and GDG production.</CardDescription>
        </CardHeader>
        <CardContent>
          <HtmlEditText
            value={content.packagesFootnote}
            onChange={(packagesFootnote) => onChange({ ...content, packagesFootnote })}
            placeholder="Explain the difference between partner assets and GDG production..."
            minHeight="min-h-[88px]"
          />
        </CardContent>
      </Card>

      {content.packages.map((pkg, index) => (
        <RateCardCollapsibleCard
          key={pkg.id}
          title={pkg.name || "Untitled package"}
          description={`Package ${index + 1} of ${content.packages.length}`}
          defaultOpen={pkg.id === lastAddedId}
          badges={
            <>
              {pkg.popular ? <Badge variant="default">Recommended</Badge> : null}
              {!pkg.isActive ? <Badge variant="outline">Hidden</Badge> : null}
            </>
          }
          onRemove={() => removePackage(index)}
        >
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={`pkg-${index}-name`}>Name</Label>
                <Input
                  id={`pkg-${index}-name`}
                  value={pkg.name}
                  maxLength={80}
                  onChange={(event) => patchPackage(index, { name: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`pkg-${index}-subtitle`}>Subtitle</Label>
                <Input
                  id={`pkg-${index}-subtitle`}
                  value={pkg.subtitle}
                  maxLength={160}
                  onChange={(event) => patchPackage(index, { subtitle: event.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`pkg-${index}-badge`}>Badge (optional)</Label>
                <Input
                  id={`pkg-${index}-badge`}
                  value={pkg.badge ?? ""}
                  maxLength={40}
                  onChange={(event) => patchPackage(index, { badge: event.target.value })}
                />
              </div>
              <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
                <div className="flex items-center gap-2">
                  <Switch
                    id={`pkg-${index}-active`}
                    checked={pkg.isActive}
                    onCheckedChange={(checked) => patchPackage(index, { isActive: checked })}
                  />
                  <Label htmlFor={`pkg-${index}-active`} className="text-sm">
                    Visible
                  </Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    id={`pkg-${index}-popular`}
                    checked={Boolean(pkg.popular)}
                    onCheckedChange={(checked) => patchPackage(index, { popular: checked })}
                  />
                  <Label htmlFor={`pkg-${index}-popular`} className="text-sm">
                    Recommended
                  </Label>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label>Deliverables &amp; Perks</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pkg.deliverables.length >= 12}
                  onClick={() => addDeliverable(index)}
                >
                  <Plus className="size-3.5" />
                  Add deliverable
                </Button>
              </div>

              {pkg.deliverables.length === 0 ? (
                <div className="rounded-md border border-dashed border-border/70 px-3 py-4 text-center text-xs text-muted-foreground">
                  No deliverables yet. Add an item above to list what partners receive in this tier.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {pkg.deliverables.map((entry, itemIndex) => {
                    const item = toRateCardDeliverableItem(entry);
                    return (
                      <div
                        // biome-ignore lint/suspicious/noArrayIndexKey: controlled string-array inputs require positional key to preserve focus while typing
                        key={`${pkg.id}-deliv-${itemIndex}`}
                        className="space-y-2 rounded-md border border-border/70 bg-muted/20 p-3"
                      >
                        <div className="flex items-center gap-2">
                          <Input
                            id={`pkg-${index}-deliverable-${itemIndex}`}
                            value={item.label}
                            placeholder="e.g. 2x Instagram Story"
                            className="min-w-0 flex-1"
                            onChange={(event) => updateDeliverableLabel(index, itemIndex, event.target.value)}
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            className="shrink-0"
                            aria-label={`Remove deliverable ${itemIndex + 1}`}
                            onClick={() => removeDeliverable(index, itemIndex)}
                          >
                            <Trash2 className="size-4 text-destructive" />
                          </Button>
                        </div>

                        <div className="space-y-1.5 border-l border-border/70 pl-3">
                          {item.perks.map((perk, perkIndex) => (
                            <div
                              // biome-ignore lint/suspicious/noArrayIndexKey: controlled string-array inputs require positional key to preserve focus while typing
                              key={`${pkg.id}-deliv-${itemIndex}-perk-${perkIndex}`}
                              className="flex items-center gap-1.5"
                            >
                              <Check className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                              <Input
                                className="h-8 text-xs"
                                value={perk}
                                placeholder="Sub-item perk (e.g. Link Sticker on D-3)"
                                onChange={(event) => updatePerk(index, itemIndex, perkIndex, event.target.value)}
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                className="size-7 shrink-0"
                                aria-label={`Remove perk ${perkIndex + 1}`}
                                onClick={() => removePerk(index, itemIndex, perkIndex)}
                              >
                                <X className="size-3.5 text-muted-foreground" />
                              </Button>
                            </div>
                          ))}
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                            disabled={item.perks.length >= 12}
                            onClick={() => addPerk(index, itemIndex)}
                          >
                            <Plus className="size-3" />
                            Add perk
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid gap-3 lg:grid-cols-3">
              {RATE_CARD_DURATION_KEYS.map((duration) => (
                <div key={duration} className="space-y-2 rounded-md border border-border/70 p-3">
                  <p className="text-xs font-medium text-foreground">{RATE_CARD_DURATION_LABELS[duration]} display</p>
                  <PricePairInputs
                    idPrefix={`pkg-${index}-${duration}`}
                    value={pkg.pricing[duration]}
                    onChange={(pair) => patchPricing(index, duration, pair)}
                  />
                </div>
              ))}
            </div>
          </div>
        </RateCardCollapsibleCard>
      ))}

      <Button type="button" variant="outline" onClick={addPackage} className="w-full">
        <Plus className="size-4" aria-hidden="true" />
        Add Package
      </Button>
    </div>
  );
}
