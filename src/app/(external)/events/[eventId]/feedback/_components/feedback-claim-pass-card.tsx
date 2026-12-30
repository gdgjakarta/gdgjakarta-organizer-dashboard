"use client";

import { useEffect, useMemo, useState } from "react";

import { Check, CheckCircle2, Clock, Copy, QrCode, ShieldCheck, Ticket } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { FeedbackClaimPassSummary } from "@/lib/events/feedback-claims";
import { generateQrSvgDataUrl } from "@/lib/printers/qr-svg";

interface FeedbackClaimPassCardProps {
  eventTitle: string;
  claimPass: FeedbackClaimPassSummary;
}

function formatWibClock(now: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).format(now);
}

export function FeedbackClaimPassCard({ eventTitle, claimPass }: FeedbackClaimPassCardProps) {
  const [now, setNow] = useState<Date>(() => new Date());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const qrDataUrl = useMemo(() => generateQrSvgDataUrl(claimPass.code), [claimPass.code]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(claimPass.code);
      setCopied(true);
      toast.success(`Copied claim code ${claimPass.code}`);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Failed to copy claim code.");
    }
  };

  return (
    <Card className="border-emerald-500/30 bg-emerald-500/5 text-left shadow-xs">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <QrCode className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <CardTitle className="break-words text-base">Merchandise Claim Pass</CardTitle>
          </div>
          <Badge
            variant="outline"
            className="gap-1 border-emerald-500/30 bg-emerald-500/10 text-emerald-700 text-xs dark:text-emerald-400"
          >
            <Clock className="size-3 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">{formatWibClock(now)} WIB</span>
          </Badge>
        </div>
        <CardDescription className="text-xs">
          Show this pass at the {eventTitle} merchandise booth to claim your item.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-col items-center gap-3 rounded-xl border bg-card p-4">
          {qrDataUrl ? (
            <div className="max-w-full rounded-xl border border-border bg-white p-3 shadow-2xs">
              {/* biome-ignore lint/performance/noImgElement: Data URI SVG QR rendered locally */}
              <img
                src={qrDataUrl}
                alt={`Merchandise claim QR ${claimPass.code}`}
                className="size-40 max-w-full select-none"
              />
            </div>
          ) : null}

          <div className="flex max-w-full flex-wrap items-center justify-center gap-2">
            <code className="max-w-full break-all rounded-md border bg-muted/50 px-3 py-1 font-bold font-mono text-base tracking-wider text-foreground">
              {claimPass.code}
            </code>
            <Button type="button" size="sm" variant="outline" onClick={() => void handleCopyCode()} className="gap-1.5">
              {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {claimPass.linked_to_ticket ? (
              <Badge
                variant="outline"
                className="gap-1 border-emerald-500/30 bg-emerald-500/10 text-emerald-700 text-xs dark:text-emerald-400"
              >
                <Ticket className="size-3" aria-hidden="true" />
                Linked to Event Ticket
              </Badge>
            ) : (
              <Badge variant="outline" className="gap-1 text-xs">
                <CheckCircle2 className="size-3 text-emerald-600" aria-hidden="true" />
                One-Time Booth Pass
              </Badge>
            )}
            <Badge variant="outline" className="gap-1 text-muted-foreground text-xs">
              <ShieldCheck className="size-3" aria-hidden="true" />
              Unlinked from Answers
            </Badge>
          </div>

          {claimPass.linked_to_ticket ? (
            <p className="text-center text-muted-foreground text-xs">
              Your Event Ticket QR also shows <strong>Feedback Completed</strong> — you can scan either one at the
              booth.
            </p>
          ) : (
            <p className="text-center text-muted-foreground text-xs">
              Valid for 1 scan at the merchandise booth. Saved on this device if you close the tab.
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
