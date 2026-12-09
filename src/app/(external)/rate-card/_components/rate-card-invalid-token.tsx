import Link from "next/link";

import { Lock, Mail } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

/**
 * Neutral restricted-access state. Deliberately does not reveal whether the link was never generated, rotated,
 * revoked, or simply mistyped.
 */
export function RateCardInvalidToken() {
  return (
    <div className="mx-auto flex min-h-[60vh] w-full max-w-xl items-center justify-center px-4 py-16">
      <Card className="w-full border-border/70">
        <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Lock className="size-6" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-semibold text-foreground">This rate card is not available</h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              The link you opened is invalid, has been rotated, or is no longer shared. Ask your GDG Jakarta contact for
              the current link.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button asChild size="sm">
              <a href="mailto:info@gdgjakarta.org?subject=GDG%20Jakarta%20Rate%20Card%20Access">
                <Mail className="size-4" aria-hidden="true" />
                Email GDG Jakarta
              </a>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/partnership">View partnership options</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
