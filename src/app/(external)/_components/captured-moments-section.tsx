"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import Image from "next/image";

import { Camera, ChevronLeft, ChevronRight, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useCapturedMomentsContent } from "@/lib/content/hooks";
import { cn } from "@/lib/utils";

export function CapturedMomentsSection() {
  const { content, loading } = useCapturedMomentsContent();
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [loadedIds, setLoadedIds] = useState<Record<string, boolean>>({});
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const photos = content.photos ?? [];
  const activePhoto = activeIndex !== null ? (photos[activeIndex] ?? null) : null;

  const scrollStrip = (direction: -1 | 1) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distance = Math.max(320, Math.round(el.clientWidth * 0.75));
    el.scrollBy({ left: direction * distance, behavior: "smooth" });
  };

  const showPrev = useCallback(() => {
    setActiveIndex((prev) => {
      if (prev === null || photos.length === 0) return null;
      return (prev - 1 + photos.length) % photos.length;
    });
  }, [photos.length]);

  const showNext = useCallback(() => {
    setActiveIndex((prev) => {
      if (prev === null || photos.length === 0) return null;
      return (prev + 1) % photos.length;
    });
  }, [photos.length]);

  useEffect(() => {
    if (activeIndex === null) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        showPrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        showNext();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeIndex, showPrev, showNext]);

  if (loading) {
    return (
      <section
        id="captured-moments"
        aria-busy="true"
        aria-label="Loading captured moments"
        className="border-t py-16 lg:py-24"
        style={{ borderColor: "var(--theme-border)" }}
      >
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-3">
              <Skeleton className="h-6 w-36 rounded-full" />
              <Skeleton className="h-10 w-64 sm:h-12 sm:w-80" />
              <Skeleton className="h-4 w-full max-w-xl" />
            </div>
            <div className="hidden gap-2 sm:flex">
              <Skeleton className="size-10 rounded-full" />
              <Skeleton className="size-10 rounded-full" />
            </div>
          </div>

          <div className="flex gap-5 overflow-hidden">
            {["moment-sk-1", "moment-sk-2", "moment-sk-3", "moment-sk-4"].map((id) => (
              <Skeleton key={id} className="aspect-[4/3] w-[82vw] shrink-0 rounded-2xl sm:w-[360px] lg:w-[400px]" />
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (!content.enabled || photos.length === 0) {
    return null;
  }

  return (
    <section
      id="captured-moments"
      className="relative overflow-hidden border-t py-16 transition-colors duration-500 lg:py-24"
      style={{
        borderColor: "var(--theme-border)",
        backgroundColor: "var(--background)",
      }}
    >
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="mb-10 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <div
              className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1 font-medium text-xs"
              style={{
                borderColor: "var(--theme-border)",
                backgroundColor: "var(--theme-bg-subtle)",
                color: "var(--theme-text)",
              }}
            >
              <Camera className="size-3.5" style={{ color: "var(--theme-primary)" }} />
              <span>{content.badge || "Community Gallery"}</span>
            </div>

            <h2 className="mt-4 font-medium text-3xl tracking-tight sm:text-4xl lg:text-5xl">
              {content.title || "Captured Moments"}
            </h2>

            {content.description && (
              <p className="mt-3 text-muted-foreground text-sm leading-relaxed sm:text-base">{content.description}</p>
            )}
          </div>

          {/* Desktop Scroll Controls */}
          {photos.length > 2 && (
            <div className="hidden items-center gap-2 sm:flex">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => scrollStrip(-1)}
                aria-label="Scroll gallery left"
                className="size-10 rounded-full border-[var(--theme-border)] hover:border-[var(--theme-primary)]"
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => scrollStrip(1)}
                aria-label="Scroll gallery right"
                className="size-10 rounded-full border-[var(--theme-border)] hover:border-[var(--theme-primary)]"
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Full-bleed Horizontal Snap-Scrolling Strip */}
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div
          ref={scrollContainerRef}
          className="scrollbar-none tabs-scroll-fade flex snap-x snap-mandatory gap-5 overflow-x-auto pb-4"
        >
          {photos.map((photo, index) => {
            const isLoaded = Boolean(loadedIds[photo.id]);
            return (
              <button
                key={photo.id}
                type="button"
                onClick={() => setActiveIndex(index)}
                aria-label={`View photo: ${photo.title || `Captured moment ${index + 1}`}`}
                className="group relative aspect-[4/3] w-[82vw] shrink-0 snap-start overflow-hidden rounded-2xl border bg-muted text-left transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-primary)] focus-visible:ring-offset-2 sm:w-[360px] lg:w-[400px]"
                style={{ borderColor: "var(--theme-border)" }}
              >
                {!isLoaded && <Skeleton className="absolute inset-0 size-full rounded-none" />}
                <Image
                  src={photo.imageUrl}
                  alt={photo.title || "GDG Jakarta community activity"}
                  fill
                  sizes="(max-width: 640px) 82vw, (max-width: 1024px) 360px, 400px"
                  className={cn(
                    "object-cover grayscale transition-all duration-500 ease-out group-hover:scale-105 group-hover:grayscale-0 group-focus-visible:scale-105 group-focus-visible:grayscale-0",
                    isLoaded ? "opacity-100" : "opacity-0",
                  )}
                  onLoad={() => setLoadedIds((prev) => ({ ...prev, [photo.id]: true }))}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Full-Screen Lightbox Dialog */}
      <Dialog open={activeIndex !== null} onOpenChange={(open) => !open && setActiveIndex(null)}>
        <DialogContent
          showCloseButton={false}
          className="max-h-[90dvh] max-w-[95vw] overflow-y-auto border-white/10 bg-black/90 p-0 text-white shadow-2xl backdrop-blur-md sm:max-w-5xl"
        >
          <DialogTitle className="sr-only">{activePhoto?.title || "Captured Moment"}</DialogTitle>
          <DialogDescription className="sr-only">
            {activePhoto?.caption || "GDG Jakarta community activity photo"}
          </DialogDescription>

          {activePhoto && (
            <div className="relative flex min-w-0 flex-col">
              {/* Top Controls */}
              <div className="absolute top-3 right-3 left-3 z-20 flex items-center justify-between">
                <span className="rounded-full bg-black/60 px-3 py-1 font-medium text-white/80 text-xs backdrop-blur-sm">
                  {(activeIndex ?? 0) + 1} / {photos.length}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveIndex(null)}
                  aria-label="Close lightbox"
                  className="flex size-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-white/20"
                >
                  <X className="size-4" />
                </button>
              </div>

              {/* Main Image */}
              <div className="relative aspect-[4/3] max-h-[65dvh] w-full overflow-hidden rounded-t-lg bg-black sm:max-h-[75dvh]">
                <Image
                  src={activePhoto.imageUrl}
                  alt={activePhoto.title || "Captured moment"}
                  fill
                  sizes="95vw"
                  className="object-contain"
                  priority
                />

                {photos.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={showPrev}
                      aria-label="Previous photo"
                      className="absolute top-1/2 left-3 z-20 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-white/20"
                    >
                      <ChevronLeft className="size-5" />
                    </button>
                    <button
                      type="button"
                      onClick={showNext}
                      aria-label="Next photo"
                      className="absolute top-1/2 right-3 z-20 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-white/20"
                    >
                      <ChevronRight className="size-5" />
                    </button>
                  </>
                )}
              </div>

              {/* Bottom-left Caption Bar */}
              <div className="flex flex-col gap-1 border-t border-white/10 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="break-words font-medium text-base text-white">{activePhoto.title || "Community Moment"}</p>
                    {activePhoto.eventName && (
                      <span className="max-w-full rounded-full bg-white/15 px-2.5 py-0.5 font-medium text-white/90 text-xs">
                        {activePhoto.eventName}
                      </span>
                    )}
                  </div>
                  {activePhoto.caption && <p className="mt-1 break-words text-sm text-white/75">{activePhoto.caption}</p>}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
