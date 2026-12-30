"use client";

import { useMemo } from "react";

import { isSafePublicHttpUrl } from "@/lib/events/live-agenda";
import { generateQrSvgDataUrl } from "@/lib/printers/qr-svg";
import { cn } from "@/lib/utils";

interface FeedbackColumnProps {
  eventName: string;
  feedbackUrl: string | null;
  title?: string | null;
  subtitle?: string | null;
  qrTextClass?: string;
  colClassName?: string;
}

// Theme preset qrTextClass tokens are tuned for dark scrims; map light shades to WCAG-AA equivalents on the white QR card.
const WHITE_CARD_TEXT_CLASS: Record<string, string> = {
  "text-emerald-300": "text-emerald-700",
  "text-sky-300": "text-blue-700",
  "text-slate-200": "text-slate-800",
  "text-amber-300": "text-amber-800",
};

export function FeedbackColumn({
  eventName,
  feedbackUrl,
  title,
  subtitle,
  qrTextClass,
  colClassName,
}: FeedbackColumnProps) {
  const safeFeedbackUrl = isSafePublicHttpUrl(feedbackUrl) ? feedbackUrl?.trim() || null : null;

  const qrDataUrl = useMemo(() => {
    if (!safeFeedbackUrl) return null;
    try {
      return generateQrSvgDataUrl(safeFeedbackUrl);
    } catch (error) {
      console.warn("[LiveAgenda] Failed to generate feedback QR code:", error);
      return null;
    }
  }, [safeFeedbackUrl]);

  if (!safeFeedbackUrl || !qrDataUrl) {
    return null;
  }

  const cardTextClass = (qrTextClass && WHITE_CARD_TEXT_CLASS[qrTextClass]) || "text-emerald-700";

  return (
    <section
      aria-label="Feedback form"
      className={cn(
        "flex min-w-0 flex-col items-center justify-center gap-6 text-center",
        colClassName ?? "lg:col-start-3 lg:row-start-1",
      )}
    >
      <h2 className="max-w-full text-balance break-words font-bold text-2xl text-shadow-[0_2px_16px] text-shadow-black/50 leading-tight tracking-tight">
        {title?.trim() || `Thank you for attending ${eventName || "our event"}`}
      </h2>

      <a
        href={safeFeedbackUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Open the feedback form"
        className={cn(
          "flex max-w-full flex-col items-center gap-2 rounded-2xl bg-white p-4 shadow-lg outline-none focus-visible:ring-4 focus-visible:ring-white/60",
          cardTextClass,
        )}
      >
        {/* biome-ignore lint/performance/noImgElement: Offline generated inline SVG data URI */}
        <img
          src={qrDataUrl}
          alt="QR code to the feedback form"
          width={256}
          height={256}
          className="size-48 max-w-full sm:size-64"
        />
        <span className="w-full max-w-64 break-all font-medium text-sm">
          {safeFeedbackUrl.replace(/^https?:\/\//, "")}
        </span>
      </a>

      <h3 className="max-w-full text-balance break-words font-medium text-base text-shadow-[0_2px_16px] text-shadow-black/50 text-white/90">
        {subtitle?.trim() || "Please take a moment to fill our feedback form"}
      </h3>
    </section>
  );
}
