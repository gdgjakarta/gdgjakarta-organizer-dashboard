"use client";

import * as React from "react";

import { Check, Copy, ImageDown, Maximize2, Mic, QrCode, Users } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import type { EventFeedbackConfig, FeedbackAudience } from "@/lib/firestore/types";
import { cn } from "@/lib/utils";
import { ensureEventFeedbackConfigAction } from "@/server/feedback-actions";

import {
  downloadQrAsPng,
  FeedbackQrDialog,
  getCanonicalFeedbackUrl,
  safeGenerateQrSvgDataUrl,
} from "./feedback-qr-dialog";

interface EventFeedbackLinkButtonProps {
  event: {
    id: string;
    title: string;
  };
  isOrganizer?: boolean;
}

export function EventFeedbackLinkButton({ event, isOrganizer = true }: EventFeedbackLinkButtonProps) {
  const [open, setOpen] = React.useState(false);
  const [presentOpen, setPresentOpen] = React.useState(false);
  const [audience, setAudience] = React.useState<FeedbackAudience>("attendee");
  const [config, setConfig] = React.useState<EventFeedbackConfig | null>(null);
  const [isLoading, setIsLoading] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    if (!isOrganizer || !open || config) return;
    let active = true;
    setIsLoading(true);
    void ensureEventFeedbackConfigAction(event.id)
      .then((res) => {
        if (active && res.success && res.config) {
          setConfig(res.config);
        }
      })
      .catch((err) => {
        console.warn("[EventFeedbackLinkButton] Failed to load feedback config:", err);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOrganizer, open, config, event.id]);

  if (!isOrganizer) return null;

  const canonicalUrl = getCanonicalFeedbackUrl(event.id, audience);
  const shortUrl = audience === "speaker" ? config?.speaker?.short_url : config?.attendee?.short_url;
  const preferredUrl = shortUrl?.trim() || canonicalUrl;
  const qrDataUrl = safeGenerateQrSvgDataUrl(preferredUrl);

  const handleCopy = () => {
    void navigator.clipboard.writeText(preferredUrl);
    setCopied(true);
    toast.success(`Copied ${audience === "speaker" ? "Speaker" : "Attendee"} feedback link`);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadPng = async () => {
    if (!qrDataUrl) return;
    try {
      await downloadQrAsPng(qrDataUrl, `event-${event.id}-${audience}-feedback-qr.png`);
      toast.success("Downloaded QR as PNG");
    } catch {
      toast.error("Failed to download PNG");
    }
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="gap-1.5">
            <QrCode className="size-3.5 text-primary" />
            <span className="hidden sm:inline">Feedback QR</span>
            <span className="sm:hidden">QR</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[min(20rem,calc(100vw-2rem))] space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-foreground text-xs">Feedback Form QR</span>
            <div className="inline-flex rounded-md border bg-muted p-0.5">
              <button
                type="button"
                onClick={() => setAudience("attendee")}
                className={cn(
                  "inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-[11px] transition-colors",
                  audience === "attendee"
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Users className="size-3" />
                Attendee
              </button>
              <button
                type="button"
                onClick={() => setAudience("speaker")}
                className={cn(
                  "inline-flex items-center gap-1 rounded px-2 py-1 font-medium text-[11px] transition-colors",
                  audience === "speaker"
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Mic className="size-3" />
                Speaker
              </button>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center rounded-xl border bg-muted/30 p-3">
            {isLoading ? (
              <Skeleton className="size-40 rounded-lg" aria-busy="true" />
            ) : qrDataUrl ? (
              <div className="rounded-lg border bg-white p-2.5 shadow-2xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrDataUrl} alt={`${audience} feedback QR`} className="size-36 select-none" />
              </div>
            ) : (
              <div className="flex size-40 flex-col items-center justify-center gap-1.5 text-center text-muted-foreground text-xs">
                <QrCode className="size-6" />
                <span>Generate a short link in the Feedback tab to render QR.</span>
              </div>
            )}
          </div>

          <div className="rounded-md border bg-muted/40 px-2.5 py-2">
            <p className="truncate font-mono text-[11px] text-foreground" title={preferredUrl}>
              {preferredUrl}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handleCopy} className="flex-1 gap-1.5 text-xs">
              {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
              {copied ? "Copied" : "Copy Link"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadPng}
              disabled={!qrDataUrl || isLoading}
              className="flex-1 gap-1.5 text-xs"
            >
              <ImageDown className="size-3.5" />
              Download PNG
            </Button>
          </div>

          <Button
            type="button"
            size="sm"
            className="w-full gap-1.5 text-xs"
            onClick={() => {
              setOpen(false);
              setPresentOpen(true);
            }}
          >
            <Maximize2 className="size-3.5" />
            Present QR
          </Button>
        </PopoverContent>
      </Popover>

      <FeedbackQrDialog
        open={presentOpen}
        onOpenChange={setPresentOpen}
        eventId={event.id}
        eventTitle={event.title}
        audience={audience}
        onAudienceChange={setAudience}
        attendeeShortUrl={config?.attendee?.short_url}
        speakerShortUrl={config?.speaker?.short_url}
      />
    </>
  );
}
