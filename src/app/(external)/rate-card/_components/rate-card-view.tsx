"use client";

import { useState } from "react";

import { ArrowUpRight, Mail, Printer } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { PublicRateCardData, RateCardDurationKey, RateCardProductionMode } from "@/lib/rate-card/types";

import { RateCardAudienceInsights } from "./rate-card-audience-insights";
import { RateCardBarterTerms } from "./rate-card-barter-terms";
import { RateCardHero, RateCardInstagramBadge } from "./rate-card-hero";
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
  const contactEmail = content.cta.contactEmail.trim();

  return (
    <div className="bg-background text-foreground print:bg-white print:text-black">
      <RateCardHero content={content} metrics={metrics} />

      <RateCardAudienceInsights insights={metrics.insights} />

      <RateCardPackages
        packages={content.packages}
        footnote={content.packagesFootnote}
        cta={content.cta}
        duration={duration}
        productionMode={productionMode}
        onDurationChange={setDuration}
        onProductionModeChange={setProductionMode}
      />

      <RateCardSingleServices
        services={content.singleServices}
        duration={duration}
        productionMode={productionMode}
        onDurationChange={setDuration}
        onProductionModeChange={setProductionMode}
      />

      <RateCardBarterTerms barterProgram={content.barterProgram} terms={content.terms} />

      <section className="mx-auto w-full max-w-6xl px-4 pb-16 pt-2 sm:px-6 print:px-8 print:py-6">
        <div className="relative overflow-hidden rounded-3xl border border-border/70 bg-gradient-to-br from-muted/60 via-card to-card p-6 shadow-sm sm:p-10">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -bottom-24 size-72 rounded-full bg-primary/5 blur-3xl print:hidden"
          />
          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-widest text-primary">Start a Campaign</p>
              <h2 className="break-words text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{content.cta.heading}</h2>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {contactEmail ? (
                  <Badge
                    asChild
                    variant="outline"
                    className="h-auto min-h-8 max-w-full gap-1.5 rounded-full border-border/80 bg-background/80 px-3 py-1 text-xs font-medium text-foreground shadow-xs transition-colors hover:border-border hover:bg-muted/80 hover:text-foreground"
                  >
                    <a href={`mailto:${contactEmail}`}>
                      <Mail className="size-3.5! shrink-0 text-primary" aria-hidden="true" />
                      <span className="break-all">{contactEmail}</span>
                      <ArrowUpRight
                        className="size-3! shrink-0 text-muted-foreground transition-transform group-hover/badge:translate-x-0.5 group-hover/badge:-translate-y-0.5"
                        aria-hidden="true"
                      />
                    </a>
                  </Badge>
                ) : null}
                <RateCardInstagramBadge handle={content.cta.instagramHandle} />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                asChild
                size="lg"
                className="h-auto min-h-10 max-w-full gap-2 rounded-full px-5 py-2 whitespace-normal text-center font-medium shadow-sm transition-all hover:shadow"
              >
                <a
                  href={content.cta.ctaUrl}
                  rel={isExternalCta ? "noopener noreferrer" : undefined}
                  target={isExternalCta ? "_blank" : undefined}
                >
                  <Mail className="size-4 shrink-0" aria-hidden="true" />
                  <span>{content.cta.ctaLabel}</span>
                  <ArrowUpRight
                    className="size-4 shrink-0 opacity-80 transition-transform group-hover/button:translate-x-0.5 group-hover/button:-translate-y-0.5"
                    aria-hidden="true"
                  />
                </a>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={handlePrint}
                className="h-10 max-w-full gap-2 rounded-full border-border/80 bg-background/80 px-4.5 font-medium shadow-xs transition-all hover:border-border hover:bg-muted/80 print:hidden"
              >
                <Printer
                  className="size-4 shrink-0 text-muted-foreground transition-colors group-hover/button:text-foreground"
                  aria-hidden="true"
                />
                <span>Print / Save as PDF</span>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
