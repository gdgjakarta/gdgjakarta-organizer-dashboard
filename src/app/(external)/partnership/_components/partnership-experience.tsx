"use client";

import { type ComponentType, useEffect, useRef, useState } from "react";

import { Camera, Laptop, Megaphone, Mic, Presentation, Sparkles, Store, Users, Wrench } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { DEFAULT_PARTNERSHIP_CONTENT } from "@/lib/content/defaults";
import { usePartnershipContent } from "@/lib/content/hooks";
import type { PartnershipBrandVisibilityPhoto } from "@/lib/content/types";
import { cn } from "@/lib/utils";

const EXPERIENCE_ICON_MAP: Record<string, ComponentType<{ className?: string }>> = {
  Mic,
  Wrench,
  Megaphone,
  Users,
  Presentation,
  Store,
  Laptop,
  Camera,
  Sparkles,
};

const PHOTO_FALLBACK_ICONS = [Mic, Megaphone, Wrench, Store, Users];

function ActivityCard({ photo, index }: { photo: PartnershipBrandVisibilityPhoto; index: number }) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const hasImage = Boolean(photo.imageUrl?.trim()) && !failed;
  const FallbackIcon = PHOTO_FALLBACK_ICONS[index % PHOTO_FALLBACK_ICONS.length];

  // Handle cached images that already finished loading before React hydrated
  useEffect(() => {
    const img = imgRef.current;
    if (img?.complete) {
      if (img.naturalWidth > 0) setLoaded(true);
      else setFailed(true);
    }
  }, []);

  return (
    <div
      className="group relative aspect-[4/3] overflow-hidden rounded-2xl border bg-card shadow-xs transition-all duration-300 hover:-translate-y-0.5 hover:border-[var(--theme-primary)] hover:shadow-md"
      style={{ borderColor: "var(--theme-border)" }}
      aria-busy={hasImage && !loaded}
    >
      {hasImage ? (
        <>
          {!loaded && <Skeleton className="absolute inset-0 size-full rounded-none" />}
          <img
            ref={imgRef}
            src={photo.imageUrl}
            alt={photo.alt || photo.label}
            loading="lazy"
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
            className={cn(
              "size-full object-cover transition-all duration-500 group-hover:scale-105",
              loaded ? "opacity-100" : "opacity-0",
            )}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/55 via-black/15 to-transparent"
          />
        </>
      ) : (
        <div
          className="flex size-full flex-col items-center justify-center gap-2 p-5 text-center"
          style={{
            background: "radial-gradient(circle at 75% 20%, var(--theme-bg-subtle) 0%, transparent 70%)",
          }}
        >
          <div
            className="flex size-11 items-center justify-center rounded-xl border bg-background/85 shadow-xs"
            style={{ borderColor: "var(--theme-border)", color: "var(--theme-primary)" }}
          >
            <FallbackIcon className="size-5" />
          </div>
          {photo.alt && <span className="max-w-[180px] text-muted-foreground text-xs leading-snug">{photo.alt}</span>}
        </div>
      )}

      {photo.label && (
        <span className="absolute bottom-3 left-3 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full bg-background/95 px-3 py-1 font-semibold text-foreground text-xs shadow-sm ring-1 ring-border/60 backdrop-blur-xs">
          <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: "var(--theme-primary)" }} />
          <span className="truncate">{photo.label}</span>
        </span>
      )}
    </div>
  );
}

function ExperienceSkeleton() {
  return (
    <section aria-busy="true" className="container mx-auto px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <div className="mx-auto flex max-w-3xl flex-col items-center gap-3">
        <Skeleton className="h-7 w-44 rounded-full" />
        <Skeleton className="h-10 w-96 max-w-full rounded-xl" />
        <Skeleton className="h-5 w-full max-w-xl rounded-lg" />
      </div>
      <div className="mt-10 grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-28 rounded-2xl" />
        ))}
      </div>
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="aspect-[4/3] rounded-2xl" />
        ))}
      </div>
    </section>
  );
}

export function PartnershipExperience() {
  const { content, loading } = usePartnershipContent();
  const experience = content.experience ?? DEFAULT_PARTNERSHIP_CONTENT.experience;

  if (loading) return <ExperienceSkeleton />;
  if (!experience || experience.visible === false) return null;

  const formats = experience.formats ?? [];
  const photos = (experience.photos ?? []).filter((p) => p.imageUrl?.trim() || p.label?.trim());

  return (
    <section
      id="experience"
      aria-labelledby="experience-heading"
      className="container mx-auto px-4 py-12 sm:px-6 lg:px-8 lg:py-16"
    >
      <div className="mx-auto max-w-3xl text-center">
        {experience.eyebrow && (
          <div
            className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1 font-medium text-xs"
            style={{
              borderColor: "var(--theme-border)",
              backgroundColor: "var(--theme-bg-subtle)",
              color: "var(--theme-text)",
            }}
          >
            <Sparkles className="size-3.5" style={{ color: "var(--theme-primary)" }} />
            <span>{experience.eyebrow}</span>
          </div>
        )}

        <h2 id="experience-heading" className="mt-4 font-bold text-2xl text-foreground tracking-tight sm:text-4xl">
          {experience.heading}
        </h2>

        {experience.description && (
          <p className="mt-3 text-muted-foreground text-sm leading-relaxed sm:text-base">{experience.description}</p>
        )}
      </div>

      {formats.length > 0 && (
        <div className="mt-10 grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
          {formats.map((format, idx) => {
            const Icon = EXPERIENCE_ICON_MAP[format.iconName] || Sparkles;
            return (
              <div
                key={format.id || idx}
                className="group flex flex-col items-center rounded-2xl border bg-card p-4 text-center shadow-xs transition-all duration-300 hover:-translate-y-0.5 hover:border-[var(--theme-primary)] hover:shadow-md"
                style={{ borderColor: "var(--theme-border)" }}
              >
                <div
                  className="flex size-10 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-105"
                  style={{
                    backgroundColor: "var(--theme-bg-subtle)",
                    color: "var(--theme-primary)",
                  }}
                >
                  <Icon className="size-5" />
                </div>
                <span className="mt-3 font-semibold text-foreground text-sm tracking-tight">{format.label}</span>
                {format.tag && <span className="mt-0.5 text-[11px] text-muted-foreground">{format.tag}</span>}
              </div>
            );
          })}
        </div>
      )}

      {photos.length > 0 && (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
          {photos.map((photo, idx) => (
            <ActivityCard key={photo.id || idx} photo={photo} index={idx} />
          ))}
        </div>
      )}
    </section>
  );
}
