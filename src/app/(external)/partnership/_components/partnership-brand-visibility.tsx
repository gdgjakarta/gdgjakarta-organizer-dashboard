"use client";

import { useEffect, useRef, useState } from "react";

import { Camera, Check, ImageIcon, Megaphone, MonitorPlay, Presentation, Shirt, Sparkles, Store } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { DEFAULT_PARTNERSHIP_CONTENT } from "@/lib/content/defaults";
import { usePartnershipContent } from "@/lib/content/hooks";
import type { PartnershipBrandVisibilityPhoto } from "@/lib/content/types";
import { cn } from "@/lib/utils";

const GROUP_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Megaphone,
  MonitorPlay,
  Presentation,
  Sparkles,
  Camera,
};

const PHOTO_FALLBACK_ICONS = [Presentation, Shirt, Store, ImageIcon];

function VisibilityPhotoCard({
  photo,
  index,
  matchAspect,
}: {
  photo: PartnershipBrandVisibilityPhoto;
  index: number;
  matchAspect: boolean;
}) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const hasImage = Boolean(photo.imageUrl?.trim()) && !failed;
  const FallbackIcon = PHOTO_FALLBACK_ICONS[index % PHOTO_FALLBACK_ICONS.length];
  const indexLabel = String(index + 1).padStart(2, "0");

  useEffect(() => {
    const img = imgRef.current;
    if (img?.complete) {
      if (img.naturalWidth > 0) setLoaded(true);
      else setFailed(true);
    }
  }, []);

  if (hasImage) {
    return (
      <div
        className="group relative aspect-[16/10] overflow-hidden rounded-2xl border bg-card shadow-xs transition-all duration-300 hover:-translate-y-0.5 hover:border-[var(--theme-primary)] hover:shadow-md"
        style={{ borderColor: "var(--theme-border)" }}
        aria-busy={!loaded}
      >
        {!loaded && <Skeleton className="absolute inset-0 size-full rounded-none" />}
        <img
          ref={imgRef}
          src={photo.imageUrl}
          alt={photo.alt || photo.label}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={cn(
            "size-full object-cover transition-all duration-500 group-hover:scale-[1.03]",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent"
          aria-hidden="true"
        />

        <span className="absolute top-3.5 left-3.5 rounded-full bg-background/90 px-2.5 py-0.5 font-mono font-semibold text-[11px] text-foreground tabular-nums shadow-xs ring-1 ring-border/50 backdrop-blur-xs">
          {indexLabel}
        </span>

        {(photo.label || photo.alt) && (
          <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5">
            {photo.label && <p className="font-semibold text-base text-white leading-snug">{photo.label}</p>}
            {photo.alt && <p className="mt-1 line-clamp-2 text-white/80 text-xs leading-relaxed">{photo.alt}</p>}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "group relative flex flex-col justify-between overflow-hidden rounded-2xl border bg-card p-5 shadow-xs transition-all duration-300 hover:-translate-y-0.5 hover:border-[var(--theme-primary)] hover:shadow-md sm:p-6",
        matchAspect ? "aspect-[16/10]" : "min-h-[168px]",
      )}
      style={{
        borderColor: "var(--theme-border)",
        backgroundImage: "radial-gradient(circle at 100% 0%, var(--theme-bg-subtle) 0%, transparent 65%)",
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div
          className="flex size-10 shrink-0 items-center justify-center rounded-xl border bg-background/90 shadow-xs transition-colors group-hover:border-[var(--theme-primary)]"
          style={{
            borderColor: "var(--theme-border)",
            color: "var(--theme-primary)",
          }}
        >
          <FallbackIcon className="size-5" />
        </div>
        <span className="font-mono font-medium text-muted-foreground/70 text-xs tabular-nums">{indexLabel}</span>
      </div>

      <div className="mt-6">
        {photo.label && <h4 className="font-semibold text-base text-foreground tracking-tight">{photo.label}</h4>}
        {photo.alt && <p className="mt-1 text-muted-foreground text-xs leading-relaxed sm:text-sm">{photo.alt}</p>}
      </div>
    </div>
  );
}

function BrandVisibilitySkeleton() {
  return (
    <section id="brand-visibility" aria-busy="true" className="container mx-auto px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <div className="mx-auto flex max-w-3xl flex-col items-center gap-3 text-center">
        <Skeleton className="h-7 w-64 max-w-full rounded-full" />
        <Skeleton className="h-10 w-80 max-w-full rounded-xl" />
        <Skeleton className="h-5 w-full max-w-xl rounded-lg" />
      </div>

      <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2">
        {[0, 1].map((col) => (
          <div
            key={col}
            className="overflow-hidden rounded-2xl border bg-card"
            style={{ borderColor: "var(--theme-border)" }}
          >
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-4 sm:px-6"
              style={{ borderColor: "var(--theme-border)" }}
            >
              <div className="flex min-w-0 items-center gap-3">
                <Skeleton className="size-9 shrink-0 rounded-xl" />
                <Skeleton className="h-5 w-32 max-w-full rounded-lg" />
              </div>
              <Skeleton className="h-5 w-20 shrink-0 rounded-full" />
            </div>
            <div className="divide-y divide-border/50 px-4 sm:px-6">
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex items-center gap-3 py-3.5">
                  <Skeleton className="size-5 shrink-0 rounded-full" />
                  <Skeleton className="h-4 w-44 max-w-full rounded-md" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((card) => (
          <Skeleton key={card} className="h-44 w-full rounded-2xl" />
        ))}
      </div>
    </section>
  );
}

export function PartnershipBrandVisibility() {
  const { content, loading } = usePartnershipContent();
  const visibility = content.brandVisibility ?? DEFAULT_PARTNERSHIP_CONTENT.brandVisibility;

  if (loading) {
    return <BrandVisibilitySkeleton />;
  }

  if (!visibility || visibility.visible === false) {
    return null;
  }

  const groups = visibility.groups?.length ? visibility.groups : [];
  const photos = visibility.photos?.length ? visibility.photos : [];
  const hasAnyPhotoImage = photos.some((p) => Boolean(p.imageUrl?.trim()));

  return (
    <section
      id="brand-visibility"
      aria-labelledby="brand-visibility-heading"
      className="container mx-auto px-4 py-12 sm:px-6 lg:px-8 lg:py-16"
    >
      <div className="mx-auto max-w-3xl text-center">
        {visibility.eyebrow && (
          <div
            className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1 font-medium text-xs"
            style={{
              borderColor: "var(--theme-border)",
              backgroundColor: "var(--theme-bg-subtle)",
              color: "var(--theme-text)",
            }}
          >
            <Sparkles className="size-3.5" style={{ color: "var(--theme-primary)" }} />
            <span>{visibility.eyebrow}</span>
          </div>
        )}

        <h2
          id="brand-visibility-heading"
          className="mt-4 font-bold text-2xl text-foreground tracking-tight sm:text-4xl"
        >
          {visibility.heading}
          {visibility.headingAccent && (
            <>
              {" "}
              <span style={{ color: "var(--theme-primary)" }}>{visibility.headingAccent}</span>
            </>
          )}
        </h2>

        {visibility.description && (
          <p className="mt-3 text-muted-foreground text-sm leading-relaxed sm:text-base">{visibility.description}</p>
        )}
      </div>

      {groups.length > 0 && (
        <div className={cn("mt-10 grid grid-cols-1 gap-5", groups.length > 1 && "md:grid-cols-2")}>
          {groups.map((group, idx) => {
            const Icon = GROUP_ICON_MAP[group.iconName] || Megaphone;
            const items = (group.items ?? []).map((item) => item.trim()).filter(Boolean);

            return (
              <div
                key={group.id || group.title || idx}
                className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-xs transition-colors duration-200 hover:border-[var(--theme-primary)]"
                style={{ borderColor: "var(--theme-border)" }}
              >
                <div
                  className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-4 sm:gap-3 sm:px-6"
                  style={{
                    borderColor: "var(--theme-border)",
                    backgroundColor: "var(--theme-bg-subtle)",
                  }}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className="flex size-9 shrink-0 items-center justify-center rounded-xl border bg-background shadow-2xs"
                      style={{
                        borderColor: "var(--theme-border)",
                        color: "var(--theme-primary)",
                      }}
                    >
                      <Icon className="size-4" />
                    </div>
                    <h3 className="min-w-0 break-words font-semibold text-base text-foreground tracking-tight sm:text-lg">{group.title}</h3>
                  </div>

                  {items.length > 0 && (
                    <span className="shrink-0 rounded-full border border-border/60 bg-background/90 px-2.5 py-0.5 font-medium text-muted-foreground text-xs tabular-nums">
                      {items.length} {items.length === 1 ? "placement" : "placements"}
                    </span>
                  )}
                </div>

                {items.length > 0 && (
                  <ul className="divide-y divide-border/50 px-4 py-1 sm:px-6">
                    {items.map((item, itemIdx) => (
                      <li key={`${group.id}-${itemIdx}`} className="flex items-center gap-3 py-3.5 text-sm">
                        <span
                          className="flex size-5 shrink-0 items-center justify-center rounded-full"
                          style={{
                            backgroundColor: "var(--theme-bg-subtle)",
                            color: "var(--theme-primary)",
                          }}
                          aria-hidden="true"
                        >
                          <Check className="size-3 stroke-[2.5]" />
                        </span>
                        <span className="font-medium text-foreground/90">{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}

      {photos.length > 0 && (
        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {photos.map((photo, idx) => (
            <VisibilityPhotoCard
              key={photo.id || photo.label || idx}
              photo={photo}
              index={idx}
              matchAspect={hasAnyPhotoImage}
            />
          ))}
        </div>
      )}
    </section>
  );
}
