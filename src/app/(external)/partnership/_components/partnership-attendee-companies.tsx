"use client";

import { useState } from "react";

import { Building2, ExternalLink } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { useAttendeeCompaniesContent } from "@/lib/content/hooks";
import { isSafePublicLogoUrl } from "@/lib/partnership/attendee-companies";

function resolveCompanyUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) return trimmed;
  return `https://${trimmed}`;
}

export function PartnershipAttendeeCompanies() {
  const { content, loading } = useAttendeeCompaniesContent();
  const [failedLogoIds, setFailedLogoIds] = useState<Record<string, boolean>>({});

  if (loading) {
    return (
      <section id="attendee-companies" aria-busy="true" className="border-t bg-muted/15 py-16 lg:py-20">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center space-y-3">
            <Skeleton className="mx-auto h-6 w-36 rounded-full" />
            <Skeleton className="mx-auto h-8 w-72 max-w-full" />
            <Skeleton className="mx-auto h-4 w-96 max-w-full" />
          </div>
          <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {["ac-1", "ac-2", "ac-3", "ac-4", "ac-5", "ac-6", "ac-7", "ac-8", "ac-9", "ac-10", "ac-11", "ac-12"].map(
              (id) => (
                <Skeleton key={id} className="h-20 sm:h-24 w-full rounded-xl" />
              ),
            )}
          </div>
        </div>
      </section>
    );
  }

  if (!content.enabled) return null;

  const visibleCompanies = (content.companies ?? [])
    .filter((company) => company.visible && company.name?.trim() && company.logoUrl && isSafePublicLogoUrl(company.logoUrl))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  if (visibleCompanies.length === 0) return null;

  return (
    <section id="attendee-companies" className="border-t bg-muted/15 py-16 lg:py-20">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <div
            className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1 font-medium text-xs"
            style={{
              borderColor: "var(--theme-border)",
              backgroundColor: "var(--background)",
              color: "var(--theme-text)",
            }}
          >
            <Building2 className="size-3.5" style={{ color: "var(--theme-primary)" }} />
            <span>{content.badge || "Community Reach"}</span>
          </div>

          <h2 className="mt-4 font-bold text-2xl tracking-tight sm:text-3xl text-foreground">
            {content.title || "Where Our Attendees Work"}
          </h2>
          {content.description && (
            <p className="mt-2 text-muted-foreground text-xs sm:text-sm">{content.description}</p>
          )}
        </div>

        <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {visibleCompanies.map((company) => {
            const href = resolveCompanyUrl(company.websiteUrl);
            const hasFailed = Boolean(failedLogoIds[company.id]);

            const cardContent = (
              <>
                <div className="relative flex h-12 w-full items-center justify-center sm:h-14">
                  {hasFailed ? (
                    <span className="truncate px-1 font-semibold text-xs text-muted-foreground transition-colors group-hover:text-foreground">
                      {company.name}
                    </span>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={company.logoUrl}
                      alt={company.name}
                      loading="lazy"
                      onError={() => setFailedLogoIds((prev) => ({ ...prev, [company.id]: true }))}
                      className="max-h-11 max-w-full object-contain opacity-75 grayscale filter transition-all duration-300 group-hover:scale-105 group-hover:opacity-100 group-hover:grayscale-0 sm:max-h-13"
                    />
                  )}
                </div>
                {href ? (
                  <span className="absolute top-2 right-2 text-muted-foreground/0 transition-all duration-200 group-hover:text-muted-foreground/60">
                    <ExternalLink className="size-3" />
                  </span>
                ) : null}
              </>
            );

            const cardClasses =
              "-translate-y-0.5 group relative flex h-20 w-full items-center justify-center rounded-xl border border-border/60 bg-card p-4 transition-all duration-300 hover:border-border hover:shadow-xs sm:h-24";

            if (href) {
              return (
                <a
                  key={company.id}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Visit ${company.name}`}
                  title={company.name}
                  className={cardClasses}
                >
                  {cardContent}
                </a>
              );
            }

            return (
              <div key={company.id} title={company.name} className={cardClasses}>
                {cardContent}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
