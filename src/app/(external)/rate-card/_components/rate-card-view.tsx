"use client";

import { useState } from "react";

import { ArrowUpRight, AtSign, Mail, Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { PublicRateCardData, RateCardDurationKey, RateCardProductionMode } from "@/lib/rate-card/types";

import { RateCardBarterTerms } from "./rate-card-barter-terms";
import { RateCardHero } from "./rate-card-hero";
import { RateCardPackages } from "./rate-card-packages";
import { RateCardSingleServices } from "./rate-card-single-services";

export function RateCardView({ data }: { data: PublicRateCardData }) {
  const { content, metrics } = data;
  const [duration, setDuration] = useState<RateCardDurationKey>("1_week");
  const [productionMode, setProductionMode] = useState<RateCardProductionMode>("partner_assets");

  const handlePrint = () => {
    if (typeof window !== "undefined") window.print();
  };

  const isExternalCta = content.cta.ctaUrl.startsWith("https:");

  return (
    <div className="bg-background text-foreground print:bg-white print:text-black">
      <RateCardHero content={content} metrics={metrics} onPrint={handlePrint} />

      <RateCardPackages
        packages={content.packages}
        footnote={content.packagesFootnote}
        duration={duration}
        productionMode={productionMode}
        onDurationChange={setDuration}
        onProductionModeChange={setProductionMode}
      />

      <RateCardSingleServices services={content.singleServices} duration={duration} productionMode={productionMode} />

      <RateCardBarterTerms barterProgram={content.barterProgram} terms={content.terms} />

      <section className="border-t border-border/60 bg-muted/30">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6 print:px-8 print:py-6">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold tracking-tight text-foreground">{content.cta.heading}</h2>
            <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Mail className="size-4" aria-hidden="true" />
                {content.cta.contactEmail}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <AtSign className="size-4" aria-hidden="true" />
                {content.cta.instagramHandle}
              </span>
            </div>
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
            <Button type="button" variant="outline" size="sm" onClick={handlePrint} className="print:hidden">
              <Printer className="size-4" aria-hidden="true" />
              Print / Save as PDF
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
