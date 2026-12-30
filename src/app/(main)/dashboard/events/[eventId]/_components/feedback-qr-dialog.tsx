"use client";

import * as React from "react";

import { Check, Copy, Download, ExternalLink, ImageDown, Mic, QrCode, Users } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { FeedbackAudience } from "@/lib/firestore/types";
import { generateQrSvgDataUrl } from "@/lib/printers/qr-svg";
import { cn } from "@/lib/utils";

export function getCanonicalFeedbackUrl(eventId: string, audience: FeedbackAudience): string {
  return audience === "speaker"
    ? `https://gdgjakarta.com/events/${eventId}/feedback/speaker`
    : `https://gdgjakarta.com/events/${eventId}/feedback`;
}

export function safeGenerateQrSvgDataUrl(payload: string): string | null {
  if (!payload) return null;
  try {
    return generateQrSvgDataUrl(payload);
  } catch {
    return null;
  }
}

export async function downloadQrAsSvg(qrSvgDataUrl: string, filename: string): Promise<void> {
  const res = await fetch(qrSvgDataUrl);
  const svgText = await res.text();
  const blob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function downloadQrAsPng(qrSvgDataUrl: string, filename: string, size = 1024): Promise<void> {
  const img = new window.Image();
  img.crossOrigin = "anonymous";

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Failed to rasterize QR SVG"));
    img.src = qrSvgDataUrl;
  });

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, size, size);

  const pngUrl = canvas.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = pngUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

interface FeedbackQrDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: string;
  eventTitle: string;
  audience: FeedbackAudience;
  onAudienceChange: (audience: FeedbackAudience) => void;
  attendeeShortUrl?: string | null;
  speakerShortUrl?: string | null;
}

export function FeedbackQrDialog({
  open,
  onOpenChange,
  eventId,
  eventTitle,
  audience,
  onAudienceChange,
  attendeeShortUrl,
  speakerShortUrl,
}: FeedbackQrDialogProps) {
  const [copied, setCopied] = React.useState(false);

  const canonicalUrl = getCanonicalFeedbackUrl(eventId, audience);
  const shortUrl = audience === "speaker" ? speakerShortUrl : attendeeShortUrl;
  const preferredUrl = shortUrl?.trim() || canonicalUrl;
  const qrDataUrl = React.useMemo(() => safeGenerateQrSvgDataUrl(preferredUrl), [preferredUrl]);

  const safeSlug = React.useMemo(
    () =>
      (eventTitle || `event-${eventId}`)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 40) || `event-${eventId}`,
    [eventId, eventTitle],
  );

  const handleCopy = () => {
    void navigator.clipboard.writeText(preferredUrl);
    setCopied(true);
    toast.success(`Copied ${audience === "speaker" ? "Speaker" : "Attendee"} feedback link`);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadSvg = async () => {
    if (!qrDataUrl) return;
    try {
      await downloadQrAsSvg(qrDataUrl, `${safeSlug}-${audience}-feedback-qr.svg`);
      toast.success("Downloaded QR as SVG");
    } catch {
      toast.error("Failed to download SVG");
    }
  };

  const handleDownloadPng = async () => {
    if (!qrDataUrl) return;
    try {
      await downloadQrAsPng(qrDataUrl, `${safeSlug}-${audience}-feedback-qr.png`);
      toast.success("Downloaded QR as PNG (1024×1024)");
    } catch {
      toast.error("Failed to download PNG");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader className="items-center text-center">
          <div className="mb-2 inline-flex max-w-full flex-wrap justify-center rounded-lg border bg-muted p-1">
            <button
              type="button"
              onClick={() => onAudienceChange("attendee")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium text-xs transition-colors",
                audience === "attendee"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Users className="size-3.5" />
              Attendee Feedback
            </button>
            <button
              type="button"
              onClick={() => onAudienceChange("speaker")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium text-xs transition-colors",
                audience === "speaker"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Mic className="size-3.5" />
              Speaker Feedback
            </button>
          </div>

          <DialogTitle className="line-clamp-2 text-lg sm:text-xl">{eventTitle || `Event ${eventId}`}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center justify-center gap-2">
            <Badge variant="secondary" className="text-xs">
              {audience === "speaker" ? "Speaker Feedback Form" : "Attendee Feedback Form"}
            </Badge>
            <span>Scan to share your feedback</span>
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center gap-4 py-2">
          {qrDataUrl ? (
            <div className="rounded-2xl border border-border bg-white p-3 shadow-sm sm:p-5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt={`QR Code for ${audience} feedback`}
                className="size-48 select-none sm:size-72"
              />
            </div>
          ) : (
            <div className="flex size-48 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed bg-muted/40 p-4 text-center sm:size-72 sm:p-6">
              <QrCode className="size-10 text-muted-foreground" />
              <p className="font-medium text-foreground text-sm">URL exceeds QR capacity (106 bytes)</p>
              <p className="text-muted-foreground text-xs">
                Generate a <code className="font-mono">gdgjakarta.org</code> short link in the Feedback tab to display a
                crisp stage QR code.
              </p>
            </div>
          )}

          <div className="w-full rounded-xl border bg-muted/40 px-4 py-3 text-center">
            <p className="break-all font-bold font-mono text-base text-foreground sm:text-lg">{preferredUrl}</p>
            {shortUrl && (
              <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">Redirects to {canonicalUrl}</p>
            )}
          </div>

          <div className="flex w-full flex-wrap items-center justify-center gap-2">
            <Button type="button" variant="default" size="sm" onClick={handleCopy} className="gap-1.5">
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? "Copied" : "Copy Link"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadSvg}
              disabled={!qrDataUrl}
              className="gap-1.5"
            >
              <Download className="size-3.5" />
              Download SVG
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadPng}
              disabled={!qrDataUrl}
              className="gap-1.5"
            >
              <ImageDown className="size-3.5" />
              Download PNG
            </Button>
            <Button type="button" variant="ghost" size="sm" asChild className="gap-1.5">
              <a href={canonicalUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="size-3.5" />
                Open Form
              </a>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
