import { AlertTriangle, Handshake } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { RateCardBarterProgram, RateCardTerm } from "@/lib/rate-card/types";
import { sanitizeHtml, stripHtml } from "@/lib/utils";

interface RateCardBarterTermsProps {
  barterProgram: RateCardBarterProgram;
  terms: RateCardTerm[];
}

export function RateCardBarterTerms({ barterProgram, terms }: RateCardBarterTermsProps) {
  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 print:px-8 print:py-6">
      {barterProgram.enabled ? (
        <Card className="border-primary/30 bg-primary/5">
          <CardContent className="flex flex-col gap-2 p-5 sm:flex-row sm:items-start sm:gap-4">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Handshake className="size-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-foreground">{barterProgram.title}</h2>
              <div
                className="prose prose-sm dark:prose-invert max-w-none leading-relaxed text-muted-foreground [&_a]:text-primary [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:pl-5"
                // biome-ignore lint/security/noDangerouslySetInnerHtml: HTML sanitized via sanitizeHtml()
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(barterProgram.description) }}
              />
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="mt-8 space-y-1">
        <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
          Terms, Collaboration Guidelines &amp; Consequences
        </h2>
        <p className="text-sm text-muted-foreground">These terms apply to every package and single service above.</p>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {terms.map((term, index) => (
          <Card key={term.id} className="break-inside-avoid border-border/70">
            <CardHeader className="gap-1 pb-2">
              <div className="flex items-center gap-2">
                <span className="flex size-6 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums text-foreground">
                  {index + 1}
                </span>
                <CardTitle className="text-sm">{term.title}</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              <div
                className="prose prose-sm dark:prose-invert max-w-none leading-relaxed text-muted-foreground [&_a]:text-primary [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:pl-5"
                // biome-ignore lint/security/noDangerouslySetInnerHtml: HTML sanitized via sanitizeHtml()
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(term.body) }}
              />
              {term.consequence && stripHtml(term.consequence).trim() ? (
                <div className="flex gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 space-y-0.5">
                    <span className="font-semibold">Consequence:</span>
                    <div
                      className="prose prose-xs dark:prose-invert max-w-none text-xs leading-relaxed text-amber-800 dark:text-amber-200 [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-4 [&_p]:my-0.5 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-4"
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
