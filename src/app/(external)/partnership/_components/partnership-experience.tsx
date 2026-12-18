"use client";

import { type ComponentType, useEffect, useRef, useState } from "react";

import { Megaphone, Mic, Sparkles, Store, Users, Wrench } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface EventFormatItem {
  label: string;
  tag: string;
  icon: ComponentType<{ className?: string }>;
}

interface ActivityPhotoCard {
  label: string;
  imageUrl: string;
  alt: string;
  icon: ComponentType<{ className?: string }>;
}

const EVENT_FORMATS: EventFormatItem[] = [
  { label: "Keynotes", tag: "Main Stage", icon: Mic },
  { label: "Workshops", tag: "Hands-On", icon: Wrench },
  { label: "Lightning Talks", tag: "Fast-Paced", icon: Megaphone },
  { label: "Panel Sessions", tag: "Live Q&A", icon: Users },
  { label: "Tech Talks", tag: "Deep Dive", icon: Mic },
  { label: "Exhibition", tag: "Booth Hall", icon: Store },
];

const DEVFEST_ACTIVITIES: ActivityPhotoCard[] = [
  {
    label: "Keynotes",
    imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc00369.jpg",
    alt: "Keynote speaker presenting on the GDG Jakarta main stage",
    icon: Mic,
  },
  {
    label: "Tech Talks",
    imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc05198.jpg",
    alt: "Speaker delivering a technical talk at GDG Jakarta",
    icon: Megaphone,
  },
  {
    label: "Workshops",
    imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc04840.jpg",
    alt: "Facilitator guiding developers during a hands-on workshop",
    icon: Wrench,
  },
  {
    label: "Sponsor Booths",
    imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc04399.jpg",
    alt: "Attendees exploring partner booths and the main venue hall",
    icon: Store,
  },
  {
    label: "Networking",
    imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc05261.jpg",
    alt: "Developers connecting and networking between sessions",
    icon: Users,
  },
];

function ActivityCard({ activity }: { activity: ActivityPhotoCard }) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const FallbackIcon = activity.icon;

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
      aria-busy={!loaded && !failed}
    >
      {!failed ? (
        <>
          {!loaded && <Skeleton className="absolute inset-0 size-full rounded-none" />}
          <img
            ref={imgRef}
            src={activity.imageUrl}
            alt={activity.alt}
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
          <span className="max-w-[180px] text-muted-foreground text-xs leading-snug">{activity.alt}</span>
        </div>
      )}

      <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-background/95 px-3 py-1 font-semibold text-foreground text-xs shadow-sm ring-1 ring-border/60 backdrop-blur-xs">
        <span className="size-1.5 rounded-full" style={{ backgroundColor: "var(--theme-primary)" }} />
        {activity.label}
      </span>
    </div>
  );
}

export function PartnershipExperience() {
  return (
    <section id="experience" aria-labelledby="experience-heading" className="container mx-auto px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <div className="mx-auto max-w-3xl text-center">
        <div
          className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1 font-medium text-xs"
          style={{
            borderColor: "var(--theme-border)",
            backgroundColor: "var(--theme-bg-subtle)",
            color: "var(--theme-text)",
          }}
        >
          <Sparkles className="size-3.5" style={{ color: "var(--theme-primary)" }} />
          <span>The Event Experience</span>
        </div>

        <h2
          id="experience-heading"
          className="mt-4 font-bold text-2xl text-foreground tracking-tight sm:text-4xl"
        >
          A Full Day to Learn, Share &amp; Connect
        </h2>

        <p className="mt-3 text-muted-foreground text-sm leading-relaxed sm:text-base">
          An engaging program for developers, AI builders, and tech enthusiasts—built around practical knowledge,
          hands-on sessions, and meaningful community connection.
        </p>
      </div>

      {/* Event Formats */}
      <div className="mt-10 grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
        {EVENT_FORMATS.map(({ label, tag, icon: Icon }) => (
          <div
            key={label}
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
            <span className="mt-3 font-semibold text-foreground text-sm tracking-tight">{label}</span>
            <span className="mt-0.5 text-muted-foreground text-[11px]">{tag}</span>
          </div>
        ))}
      </div>

      {/* On-site Activities Strip */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
        {DEVFEST_ACTIVITIES.map((activity) => (
          <ActivityCard key={activity.label} activity={activity} />
        ))}
      </div>
    </section>
  );
}
