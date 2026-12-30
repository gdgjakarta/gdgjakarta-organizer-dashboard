"use client";

import { useState } from "react";

import { isSafePublicHttpUrl } from "@/lib/events/live-agenda";
import { cn } from "@/lib/utils";

interface VenueMapColumnProps {
  venueMapUrl: string | null;
  caption?: string | null;
  colClassName?: string;
  onImageError?: (failedUrl: string) => void;
}

export function VenueMapColumn({ venueMapUrl, caption, colClassName, onImageError }: VenueMapColumnProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const safeUrl = isSafePublicHttpUrl(venueMapUrl) ? venueMapUrl?.trim() || null : null;
  if (!safeUrl || failedUrl === safeUrl) {
    return null;
  }

  const trimmedCaption = caption?.trim();

  return (
    <section
      aria-label="Venue map"
      className={cn(
        "flex min-w-0 flex-col items-center justify-center gap-6 text-center",
        colClassName ?? "lg:col-start-1 lg:row-start-1",
      )}
    >
      <h2 className="text-balance font-bold text-2xl text-shadow-[0_2px_16px] text-shadow-black/50 leading-tight tracking-tight">
        Venue Map
      </h2>

      {/* biome-ignore lint/performance/noImgElement: Dynamic external venue map URL without next/image host limits */}
      <img
        src={safeUrl}
        alt={trimmedCaption || "Event venue map"}
        onError={() => {
          setFailedUrl(safeUrl);
          onImageError?.(safeUrl);
        }}
        className="h-auto w-64 max-w-full rounded-2xl object-contain shadow-lg sm:w-72"
      />

      {trimmedCaption ? (
        <h3 className="max-w-full text-balance break-words font-medium text-base text-shadow-[0_2px_16px] text-shadow-black/50 text-white/90">
          {trimmedCaption}
        </h3>
      ) : null}
    </section>
  );
}
