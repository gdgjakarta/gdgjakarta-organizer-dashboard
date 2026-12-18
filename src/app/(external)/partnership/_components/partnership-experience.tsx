"use client";

import { type ComponentType, useState } from "react";

import { Megaphone, Mic, Store, Users, Wrench } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";

interface EventFormatPill {
  label: string;
  icon: ComponentType<{ className?: string }>;
}

interface ActivityPhotoCard {
  label: string;
  imageUrl: string;
  alt: string;
}

const EVENT_FORMATS: EventFormatPill[] = [
  { label: "Keynotes", icon: Mic },
  { label: "Workshops", icon: Wrench },
  { label: "Lightning talks", icon: Megaphone },
  { label: "Panel sessions", icon: Users },
  { label: "Tech talks", icon: Mic },
  { label: "Exhibition", icon: Store },
];

const DEVFEST_ACTIVITIES: ActivityPhotoCard[] = [
  {
    label: "Keynotes",
    imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc00369.jpg",
    alt: "Keynote speaker presenting on the GDG Jakarta main stage",
  },
  {
    label: "Tech talks",
    imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc05198.jpg",
    alt: "Speaker delivering a technical talk at GDG Jakarta",
  },
  {
    label: "Workshops",
    imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc04840.jpg",
    alt: "Facilitator guiding developers during a hands-on workshop",
  },
  {
    label: "Sponsor booths",
    imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc04399.jpg",
    alt: "Attendees exploring partner booths and the main venue hall",
  },
  {
    label: "Networking",
    imageUrl: "https://assets.gdgjakarta.org/community-dashboard/documentation-guideline/examples/dsc05261.jpg",
    alt: "Developers connecting and networking between sessions",
  },
];

function ActivityCard({ activity }: { activity: ActivityPhotoCard }) {
  const [loaded, setLoaded] = useState(false);

  return (
    <div
      className="group relative aspect-[4/3] overflow-hidden rounded-2xl border border-border/60 bg-muted shadow-xs"
      aria-busy={!loaded}
    >
      {!loaded && <Skeleton className="absolute inset-0 size-full rounded-none" />}
      <img
        src={activity.imageUrl}
        alt={activity.alt}
        loading="lazy"
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(true)}
        className={`size-full object-cover grayscale transition-all duration-500 group-hover:scale-105 group-hover:grayscale-0 ${
          loaded ? "opacity-100" : "opacity-0"
        }`}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/45 to-transparent"
      />
      <span className="absolute bottom-3 left-3 rounded-full bg-background/95 px-3.5 py-1 font-semibold text-foreground text-xs shadow-sm backdrop-blur-xs">
        {activity.label}
      </span>
    </div>
  );
}

export function PartnershipExperience() {
  return (
    <section id="experience" aria-labelledby="experience-heading" className="py-12 lg:py-20">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="font-semibold text-muted-foreground text-xs uppercase tracking-[0.2em]">The Experience</p>

          <h2
            id="experience-heading"
            className="mt-3 text-3xl text-foreground leading-tight tracking-tight sm:text-4xl lg:text-5xl"
          >
            <span className="font-normal">A day to </span>
            <span className="font-extrabold">learn, share, connect.</span>
          </h2>

          <p className="mt-4 max-w-2xl text-muted-foreground text-sm leading-relaxed sm:text-base">
            An engaging program for developers, AI builders, and tech enthusiasts—built around practical knowledge and
            meaningful connection.
          </p>
        </div>

        {/* Event Formats */}
        <div className="mt-10 lg:mt-12">
          <p className="font-semibold text-muted-foreground text-xs uppercase tracking-[0.2em]">Event Formats</p>

          <div className="mt-4 grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
            {EVENT_FORMATS.map(({ label, icon: Icon }) => (
              <div
                key={label}
                className="group flex flex-col items-center justify-center gap-2.5 rounded-full border border-border/80 bg-background px-5 py-6 text-center shadow-2xs transition-all duration-200 hover:border-[var(--theme-primary)] hover:shadow-md"
              >
                <Icon className="size-5 text-muted-foreground transition-colors group-hover:text-[var(--theme-primary)]" />
                <span className="font-semibold text-foreground text-sm tracking-tight">{label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* DevFest Activities */}
        <div className="mt-10 lg:mt-12">
          <p className="font-semibold text-muted-foreground text-xs uppercase tracking-[0.2em]">DevFest Activities</p>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            {DEVFEST_ACTIVITIES.map((activity) => (
              <ActivityCard key={activity.label} activity={activity} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
