"use client";

import type { ComponentType } from "react";

import { ArrowUpRight, Coffee, FileText, Gift, Handshake, HeartPulse, Shirt, TrainFront } from "lucide-react";

import { Button } from "@/components/ui/button";
import { usePartnershipContent } from "@/lib/content/hooks";

interface InKindCategory {
  title: string;
  subtitle: string;
  icon: ComponentType<{ className?: string }>;
}

const IN_KIND_CATEGORIES: InKindCategory[] = [
  {
    title: "Health & Medic",
    subtitle: "On-site first aid & attendee wellness",
    icon: HeartPulse,
  },
  {
    title: "Coffee & Refreshments",
    subtitle: "Barista bar & all-day developer fuel",
    icon: Coffee,
  },
  {
    title: "Official Apparel",
    subtitle: "Crew, volunteer & speaker tees",
    icon: Shirt,
  },
  {
    title: "Event Documentation",
    subtitle: "Photo, recap video & social reels",
    icon: FileText,
  },
  {
    title: "Community Merch",
    subtitle: "Swag kits, stickers & giveaways",
    icon: Gift,
  },
  {
    title: "Transportation",
    subtitle: "Speaker shuttles & event logistics",
    icon: TrainFront,
  },
];

export function PartnershipInKind() {
  const { content } = usePartnershipContent();
  const contactEmail = content.contact?.contactEmail || content.hero?.contactEmail || "hello@gdgjakarta.org";

  return (
    <section id="in-kind" aria-labelledby="in-kind-heading" className="container mx-auto px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <div
        className="relative overflow-hidden rounded-3xl border p-5 shadow-xl sm:rounded-[2.5rem] sm:p-12 lg:p-14"
        style={{
          backgroundColor: "var(--theme-bg-subtle)",
          borderColor: "var(--theme-border)",
        }}
      >
        {/* Ambient theme glow matching PartnershipDevfest & PartnershipCta */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -right-24 size-96 rounded-full opacity-25 blur-3xl"
          style={{
            background: "radial-gradient(circle, var(--theme-primary) 0%, transparent 70%)",
          }}
        />

        <div className="relative grid grid-cols-1 items-center gap-8 sm:gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left column: narrative + CTA */}
          <div className="min-w-0 space-y-5 lg:col-span-5">
            <div
              className="inline-flex max-w-full items-center gap-2 rounded-full border px-3.5 py-1 font-medium text-xs shadow-xs"
              style={{
                borderColor: "var(--theme-border)",
                backgroundColor: "var(--background)",
                color: "var(--theme-text)",
              }}
            >
              <Handshake className="size-3.5 shrink-0" style={{ color: "var(--theme-primary)" }} />
              <span>Flexible Support</span>
            </div>

            <h2
              id="in-kind-heading"
              className="break-words font-extrabold text-2xl text-foreground leading-tight tracking-tight sm:text-3xl lg:text-4xl"
            >
              In-Kind Partnerships &amp; Contributions
            </h2>

            <p className="text-foreground/80 text-sm leading-relaxed sm:text-base">
              Prefer supporting with products or services instead of cash sponsorship? Bring what your brand does best
              and we will match your contribution to a tailored sponsor package.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                asChild
                size="lg"
                className="h-auto min-h-11 max-w-full rounded-full px-6 py-2.5 whitespace-normal text-center font-semibold shadow-[var(--theme-shadow)]"
                style={{
                  backgroundColor: "var(--theme-primary)",
                  color: "var(--theme-primary-foreground)",
                }}
              >
                <a href="#inquiry">Propose an In-Kind Idea</a>
              </Button>
            </div>
          </div>

          {/* Right column: 3x2 partner category cards */}
          <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 lg:col-span-7">
            {IN_KIND_CATEGORIES.map(({ title, subtitle, icon: Icon }) => {
              const mailtoHref = `mailto:${contactEmail}?subject=${encodeURIComponent(
                `[In-Kind Partnership] ${title} Partner`,
              )}&body=${encodeURIComponent(
                `Hi GDG Jakarta Team,\n\nWe would like to discuss contributing as a ${title} Partner for upcoming GDG Jakarta events.\n\nCompany / Brand:\nName:\nPhone / WhatsApp:\nProposed Products or Services:\n\nThank you!`,
              )}`;

              return (
                <a
                  key={title}
                  href={mailtoHref}
                  className="group flex flex-col justify-between rounded-2xl border bg-background/95 p-5 shadow-xs backdrop-blur-xs transition-all duration-300 hover:-translate-y-1 hover:border-[var(--theme-primary)] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  style={{ borderColor: "var(--theme-border)" }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className="flex size-10 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-105"
                      style={{
                        backgroundColor: "var(--theme-bg-subtle)",
                        color: "var(--theme-primary)",
                      }}
                    >
                      <Icon className="size-5" />
                    </div>
                    <ArrowUpRight className="size-4 text-muted-foreground/60 transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--theme-primary)]" />
                  </div>

                  <div className="mt-4">
                    <h3 className="font-semibold text-foreground text-sm tracking-tight transition-colors group-hover:text-[var(--theme-primary)]">
                      {title}
                    </h3>
                    <p className="mt-1 text-muted-foreground text-xs leading-relaxed">{subtitle}</p>
                  </div>
                </a>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
