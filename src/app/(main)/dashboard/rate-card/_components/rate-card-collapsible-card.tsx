"use client";

import { type ReactNode, useEffect, useState } from "react";

import { ChevronDown, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

interface RateCardCollapsibleCardProps {
  title: string;
  description: string;
  badges?: ReactNode;
  defaultOpen?: boolean;
  onRemove: () => void;
  children: ReactNode;
}

export function RateCardCollapsibleCard({
  title,
  description,
  badges,
  defaultOpen = false,
  onRemove,
  children,
}: RateCardCollapsibleCardProps) {
  const [open, setOpen] = useState(defaultOpen);

  useEffect(() => {
    if (defaultOpen) setOpen(true);
  }, [defaultOpen]);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <Card className="border-border/70">
        <CardHeader className="gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-left transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronDown
                  className={cn(
                    "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
                    open ? "rotate-0" : "-rotate-90",
                  )}
                  aria-hidden="true"
                />
                <CardTitle className="min-w-0 truncate text-base">{title}</CardTitle>
                {badges}
              </button>
            </CollapsibleTrigger>
            <Button type="button" variant="ghost" size="sm" className="shrink-0 text-destructive" onClick={onRemove}>
              <Trash2 className="size-4" aria-hidden="true" />
              Remove
            </Button>
          </div>
          <CardDescription className="pl-6">{description}</CardDescription>
        </CardHeader>
        <CollapsibleContent>
          <CardContent className="space-y-4 pt-0">{children}</CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
