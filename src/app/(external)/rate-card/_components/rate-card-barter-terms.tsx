import { AlertTriangle, Handshake } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { RateCardBarterProgram, RateCardTerm } from "@/lib/rate-card/types";
import { sanitizeHtml, stripHtml } from "@/lib/utils";

interface RateCardBarterTermsProps {
  barterProgram: RateCardBarterProgram;
  terms: RateCardTerm[];
}

export function RateCardBarterTerms({ barterProgram, terms }: RateCardBarterTermsProps) {
  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16 print:px-8 print:py-6">
      {barterProgram.enabled ? (
        <Card className="overflow-hidden rounded-2xl border-primary/25 bg-gradient-to-br from-primary/[0.06] via-card to-card shadow-xs">
          <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-start sm:gap-5">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20">
              <Handshake className="size-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-2">
              <Badge
                variant="secondary"
                className="h-5 rounded-full border border-primary/20 bg-primary/10 px-2.5 text-[11px] text-primary"
              >
                Community Collaboration
              </Badge>
              <h2 className="break-words text-lg font-semibold tracking-tight text-foreground">{barterProgram.title}</h2>
              <div
                className="prose prose-sm dark:prose-invert max-w-none break-words leading-relaxed text-muted-foreground [&_a]:text-primary [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:pl-5"
                // biome-ignore lint/security/noDangerouslySetInnerHtml: HTML sanitized via sanitizeHtml()
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(barterProgram.description) }}
              />
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="mt-12 space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">Guidelines</p>
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Terms, Collaboration Guidelines &amp; Consequences
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          These terms apply to every package and single service above.
        </p>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {terms.map((term, index) => (
          <Card
            key={term.id}
            className="break-inside-avoid rounded-2xl border-border/70 bg-card/90 shadow-xs transition-colors hover:border-border"
          >
            <CardHeader className="gap-1 pb-2">
              <div className="flex items-center gap-2.5">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 font-mono text-xs font-semibold tabular-nums text-primary">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <CardTitle className="min-w-0 break-words text-base font-semibold tracking-tight">{term.title}</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div
                className="prose prose-sm dark:prose-invert max-w-none break-words leading-relaxed text-muted-foreground [&_a]:text-primary [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:pl-5"
                // biome-ignore lint/security/noDangerouslySetInnerHtml: HTML sanitized via sanitizeHtml()
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(term.body) }}
              />
              {term.consequence && stripHtml(term.consequence).trim() ? (
                <div className="flex gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 space-y-0.5">
                    <span className="font-semibold">Consequence:</span>
                    <div
                      className="prose prose-xs dark:prose-invert max-w-none break-words text-xs leading-relaxed text-amber-800 dark:text-amber-200 [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-4 [&_p]:my-0.5 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-4"
                      // biome-ignore lint/security/noDangerouslySetInnerHtml: HTML sanitized via sanitizeHtml()
                      dangerouslySetInnerHTML={{ __html: sanitizeHtml(term.consequence) }}
                    />
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
