"use client";

import type { ComponentType } from "react";

import { Coffee, FileText, Gift, HeartPulse, Shirt, TrainFront } from "lucide-react";

import { usePartnershipContent } from "@/lib/content/hooks";

interface InKindCategory {
  title: string;
  icon: ComponentType<{ className?: string }>;
}

const IN_KIND_CATEGORIES: InKindCategory[] = [
  { title: "Health & Medic Partner", icon: HeartPulse },
  { title: "Coffee Partner", icon: Coffee },
  { title: "Apparel Partner", icon: Shirt },
  { title: "Documentation Partner", icon: FileText },
  { title: "Merch Partner", icon: Gift },
  { title: "Transportation Partner", icon: TrainFront },
];

export function PartnershipInKind() {
  const { content } = usePartnershipContent();
  const contactEmail = content.contact?.contactEmail || content.hero?.contactEmail || "hello@gdgjakarta.org";

  return (
    <section
      id="in-kind"
      aria-labelledby="in-kind-heading"
      className="relative overflow-hidden py-16 lg:py-24"
      style={{
        backgroundColor: "var(--theme-primary)",
        color: "var(--theme-primary-foreground)",
      }}
    >
      {/* Subtle geometric facets matching the active Google theme */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-16 h-44 w-2/3 -rotate-3 opacity-35"
        style={{ backgroundColor: "var(--theme-primary-hover)" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 -right-12 h-56 w-1/2 rotate-6 opacity-45"
        style={{ backgroundColor: "var(--theme-primary-hover)" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-20 mix-blend-soft-light"
        style={{
          backgroundImage:
            "radial-gradient(currentColor 1px, transparent 1px), radial-gradient(currentColor 1px, transparent 1px)",
          backgroundSize: "12px 12px",
          backgroundPosition: "0 0, 6px 6px",
        }}
      />

      <div className="container relative mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-6xl">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Left column: copy */}
            <div className="space-y-4 lg:col-span-5">
              <p className="font-semibold text-xs uppercase tracking-[0.2em] opacity-85">Flexible Support</p>

              <h2
                id="in-kind-heading"
                className="text-3xl leading-tight tracking-tight sm:text-4xl lg:text-[2.625rem]"
              >
                <span className="font-normal">In-kind </span>
                <span className="font-extrabold">partnerships.</span>
              </h2>

              <p className="max-w-md text-sm leading-relaxed opacity-90 sm:text-base">
                Bring products or services for attendees and partners. The team will match your contribution to a
                tailored sponsorship package.
              </p>
            </div>

            {/* Right column: 3x2 partner category cards */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:col-span-7">
              {IN_KIND_CATEGORIES.map(({ title, icon: Icon }) => {
                const mailtoHref = `mailto:${contactEmail}?subject=${encodeURIComponent(
                  `[In-Kind Partnership] ${title}`,
                )}&body=${encodeURIComponent(
                  `Hi GDG Jakarta Team,\n\nWe would like to discuss contributing as a ${title} for upcoming GDG Jakarta events.\n\nCompany / Brand:\nName:\nPhone / WhatsApp:\nProposed Products or Services:\n\nThank you!`,
                )}`;

                return (
                  <a
                    key={title}
                    href={mailtoHref}
                    className="group flex min-h-28 flex-col justify-between rounded-xl bg-background p-5 text-foreground shadow-md transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    <Icon className="size-5 text-muted-foreground transition-colors group-hover:text-[var(--theme-primary)]" />
                    <span className="mt-4 font-semibold text-sm leading-snug tracking-tight">{title}</span>
                  </a>
                );
              })}
            </div>
          </div>

          {/* Bottom note */}
          <p className="mt-10 font-semibold text-xs opacity-95 sm:text-sm">
            Have another idea?{" "}
            <a
              href="#inquiry"
              className="underline decoration-current/60 underline-offset-4 transition-opacity hover:opacity-80"
            >
              Contact the partnership team
            </a>{" "}
            to discuss a creative contribution.
          </p>
        </div>
      </div>
    </section>
  );
}
