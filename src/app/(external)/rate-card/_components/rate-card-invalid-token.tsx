import Link from "next/link";

import { ArrowUpRight, Lock, Mail } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

/**
 * Neutral restricted-access state. Deliberately does not reveal whether the link was never generated, rotated,
 * revoked, or simply mistyped.
 */
export function RateCardInvalidToken() {
  return (
    <div className="mx-auto flex min-h-[65vh] w-full max-w-xl items-center justify-center px-4 py-16">
      <Card className="w-full rounded-3xl border-border/70 bg-gradient-to-b from-muted/30 to-card shadow-sm">
        <CardContent className="flex flex-col items-center gap-5 p-6 text-center sm:p-10">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground ring-1 ring-border/70">
            <Lock className="size-6" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Google Developer Group Jakarta
            </p>
            <h1 className="text-xl font-bold tracking-tight text-foreground">This rate card is not available</h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              The link you opened is invalid, has been rotated, or is no longer shared. Ask your GDG Jakarta contact for
              the current link.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <Button asChild size="lg" className="h-10 max-w-full gap-2 rounded-full px-5 font-medium shadow-sm">
              <a href="mailto:info@gdgjakarta.org?subject=GDG%20Jakarta%20Rate%20Card%20Access">
                <Mail className="size-4 shrink-0" aria-hidden="true" />
                <span>Email GDG Jakarta</span>
                <ArrowUpRight className="size-4 shrink-0 opacity-80" aria-hidden="true" />
              </a>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="h-10 max-w-full rounded-full border-border/80 bg-background/80 px-5 font-medium shadow-xs"
            >
              <Link href="/partnership">View partnership options</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
