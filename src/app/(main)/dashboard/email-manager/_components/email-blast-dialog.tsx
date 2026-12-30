"use client";

import { useState } from "react";

import { Mail, Maximize2, Minimize2, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

import { EmailBlastForm } from "./email-blast-form";

interface EmailBlastDialogProps {
  trigger?: React.ReactNode;
}

export function EmailBlastDialog({ trigger }: EmailBlastDialogProps) {
  const [open, setOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button className="gap-2 shadow-xs">
            <Send className="size-4" />
            Email Blast
          </Button>
        )}
      </DialogTrigger>
      <DialogContent
        className={cn(
          "overflow-y-auto p-0 transition-all duration-200",
          isExpanded
            ? "h-[95dvh] max-h-[95dvh] w-[95vw] max-w-[95vw] sm:max-w-[95vw]"
            : "max-h-[90dvh] sm:max-w-5xl",
        )}
      >
        <div className="border-b bg-muted/30 p-4 sm:p-6">
          <DialogHeader className="pr-8">
            <div className="flex min-w-0 items-center justify-between gap-2 sm:gap-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Mail className="size-5" />
                </div>
                <div className="min-w-0">
                  <DialogTitle className="text-lg sm:text-xl">Email Composer</DialogTitle>
                  <DialogDescription className="text-xs">
                    Compose and dispatch single quick emails or bulk campaigns using Bevy event audiences or Google
                    Sheets.
                  </DialogDescription>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setIsExpanded(!isExpanded)}
                className="mr-1 shrink-0 text-muted-foreground hover:text-foreground sm:mr-2"
                title={isExpanded ? "Collapse modal size" : "Expand modal size"}
              >
                {isExpanded ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
                <span className="sr-only">{isExpanded ? "Collapse modal size" : "Expand modal size"}</span>
              </Button>
            </div>
          </DialogHeader>
        </div>
        <div className="p-4 sm:p-6">
          <EmailBlastForm showHeader={false} onSuccess={() => setOpen(false)} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
