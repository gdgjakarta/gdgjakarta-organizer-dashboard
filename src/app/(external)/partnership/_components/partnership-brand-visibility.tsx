"use client";

import { useState } from "react";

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
}: {
  photo: PartnershipBrandVisibilityPhoto;
  index: number;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const hasImage = Boolean(photo.imageUrl?.trim()) && !failed;
  const FallbackIcon = PHOTO_FALLBACK_ICONS[index % PHOTO_FALLBACK_ICONS.length];

  return (
    <div
      className="group relative aspect-[16/10] overflow-hidden rounded-2xl border bg-muted/40 shadow-xs transition-all duration-300 hover:shadow-md"
      style={{ borderColor: "var(--theme-border)" }}
      aria-busy={hasImage && !loaded}
    >
      {hasImage ? (
        <>
          {!loaded && <Skeleton className="absolute inset-0 size-full rounded-none" />}
          <img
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
            className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/55 via-black/15 to-transparent"
            aria-hidden="true"
          />
        </>
      ) : (
        <div
          className="relative flex size-full flex-col items-center justify-center gap-2.5 p-6 text-center"
          style={{
            background:
              "radial-gradient(circle at 75% 20%, var(--theme-bg-subtle) 0%, transparent 65%)",
          }}
        >
          <div
            className="flex size-12 items-center justify-center rounded-2xl border bg-background/80 shadow-xs"
            style={{
              borderColor: "var(--theme-border)",
              color: "var(--theme-primary)",
            }}
          >
            <FallbackIcon className="size-5" />
          </div>
          <span className="max-w-[200px] text-muted-foreground text-xs leading-relaxed">
            {photo.alt || "Event showcase photo coming soon"}
          </span>
        </div>
      )}

      {photo.label && (
        <span className="absolute bottom-3.5 left-3.5 inline-flex items-center rounded-full bg-background/95 px-3.5 py-1.5 font-semibold text-foreground text-xs shadow-sm ring-1 ring-border/60 backdrop-blur-xs">
          {photo.label}
        </span>
      )}
    </div>
  );
}

export function PartnershipBrandVisibility() {
  const { content } = usePartnershipContent();
  const visibility = content.brandVisibility ?? DEFAULT_PARTNERSHIP_CONTENT.brandVisibility;

  if (!visibility || visibility.visible === false) {
    return null;
  }

  const groups = visibility.groups?.length ? visibility.groups : [];
  const photos = visibility.photos?.length ? visibility.photos : [];

  return (
    <section id="brand-visibility" className="border-t border-border/50">
      <div className="container mx-auto px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
        <div className="max-w-2xl">
          {visibility.eyebrow && (
            <p className="font-semibold text-muted-foreground text-xs uppercase tracking-[0.14em]">
              {visibility.eyebrow}
            </p>
          )}

          <h2 className="mt-3 text-3xl text-foreground tracking-tight sm:text-4xl lg:text-[2.75rem] lg:leading-[1.12]">
            <span className="font-normal">{visibility.heading}</span>
            {visibility.headingAccent && (
              <>
                {" "}
                <strong className="font-bold">{visibility.headingAccent}</strong>
              </>
            )}
          </h2>

          {visibility.description && (
            <p className="mt-4 max-w-xl text-muted-foreground text-sm leading-relaxed sm:text-base">
              {visibility.description}
            </p>
          )}
        </div>

        {groups.length > 0 && (
          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2">
            {groups.map((group, idx) => {
              const Icon = GROUP_ICON_MAP[group.iconName] || Megaphone;
              return (
                <div
                  key={group.id || group.title || idx}
                  className="rounded-2xl border bg-card p-6 shadow-xs transition-all duration-300 hover:border-[var(--theme-primary)] sm:p-8"
                  style={{ borderColor: "var(--theme-border)" }}
                >
                  <Icon className="size-5 text-foreground/80" />
                  <h3 className="mt-4 font-semibold text-foreground text-base sm:text-lg">{group.title}</h3>

                  {group.items?.some((item) => item.trim()) && (
                    <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-2">
                      {group.items
                        .map((item) => item.trim())
                        .filter(Boolean)
                        .map((item, itemIdx) => (
                          <li
                            key={`${group.id}-${itemIdx}`}
                            className="flex items-start gap-2.5 text-muted-foreground text-sm"
                          >
                            <Check className="mt-0.5 size-4 shrink-0 text-muted-foreground/80" />
                            <span>{item}</span>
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
              <VisibilityPhotoCard key={photo.id || photo.label || idx} photo={photo} index={idx} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
