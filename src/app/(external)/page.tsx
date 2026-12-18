import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";
import { BEVY_CONFIG } from "@/config/bevy-config";
import { getGoogleThemeByKey, getRandomGoogleTheme } from "@/config/homepage-themes";
import { getBevyChapterEvents, getBevyChapterSlim } from "@/lib/bevy/client";
import { getLivePublicChapterSponsorsAction } from "@/server/sponsor-actions";

import { CapturedMomentsSection } from "./_components/captured-moments-section";
import { CommunityAccessSpotlight } from "./_components/community-access-spotlight";
import { CommunityCtaBanner } from "./_components/community-cta-banner";
import { CommunityHero } from "./_components/community-hero";
import { CommunityPillarsSection } from "./_components/community-pillars-section";
import { CommunityQuoteSection } from "./_components/community-quote-section";
import { FeaturedEventsSection } from "./_components/featured-events-section";
import { HomepageThemeContainer } from "./_components/homepage-theme-container";
import { OrganizersSpotlightSection } from "./_components/organizers-spotlight-section";
import { SponsorsSection } from "./_components/sponsors-section";
import { PartnershipCta } from "./partnership/_components/partnership-cta";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "GDG Jakarta | Google Developer Groups Community Chapter",
  description:
    "Connect, learn, and grow with the Google Developer Group (GDG) Jakarta community. Discover meetups, tech workshops, hackathons, and speaker sessions in Jakarta.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "GDG Jakarta | Google Developer Groups Community Chapter",
    description:
      "Connect, learn, and grow with the Google Developer Group (GDG) Jakarta community. Discover meetups, tech workshops, hackathons, and speaker sessions in Jakarta.",
    url: "/",
    siteName: APP_CONFIG.name,
    type: "website",
    images: ["/og-image.jpg"],
  },
  twitter: {
    card: "summary_large_image",
    title: "GDG Jakarta | Google Developer Groups Community Chapter",
    description:
      "Connect, learn, and grow with the Google Developer Group (GDG) Jakarta community. Discover meetups, tech workshops, hackathons, and speaker sessions in Jakarta.",
    images: ["/og-image.jpg"],
  },
};

interface HomeProps {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function Home(props: HomeProps) {
  const searchParams = await props.searchParams;
  const themeParam = typeof searchParams?.theme === "string" ? searchParams.theme : undefined;
  const colorParam = typeof searchParams?.color === "string" ? searchParams.color : undefined;
  const requestedColor = themeParam ?? colorParam;
  const initialTheme = requestedColor ? getGoogleThemeByKey(requestedColor) : getRandomGoogleTheme();

  // Fetch upcoming events, chapter sponsors, and live chapter metrics in parallel
  const [eventsData, sponsors, chapterSlim] = await Promise.all([
    getBevyChapterEvents(BEVY_CONFIG.chapterId, 24, 1, false, "Published"),
    getLivePublicChapterSponsorsAction(),
    getBevyChapterSlim(BEVY_CONFIG.chapterSlug || BEVY_CONFIG.chapterId).catch(() => null),
  ]);

  const upcomingEvents = (eventsData?.results ?? []).filter(
    (e) =>
      (e.status ? e.status.toLowerCase() === "published" : true) &&
      !e.is_hidden &&
      !(e as { hidden?: boolean }).hidden &&
      !e.is_test,
  );

  const heroLiveStats = {
    membersCount: chapterSlim?.members_count ?? 17878,
    eventsCount: eventsData?.count ?? 121,
  };

  return (
    <HomepageThemeContainer initialTheme={initialTheme}>
      {/* 1. Hero Section (Includes dynamic Featured Event card with autoplay video) */}
      <CommunityHero liveStats={heroLiveStats} />

      {/* 2. Featured Events Grid with Category Pill Filter Bar */}
      <FeaturedEventsSection events={upcomingEvents} />

      {/* 3. Captured Moments Activity Photo Gallery */}
      <CapturedMomentsSection />

      {/* 4. Large Editorial Quote Section */}
      <CommunityQuoteSection />

      {/* 5. Complete Developer Empowerment (3 Value Pillars) */}
      <CommunityPillarsSection />

      {/* 6. Direct Community Access Showcase */}
      <CommunityAccessSpotlight />

      {/* 7. Leadership & Community Organizers Spotlight */}
      <OrganizersSpotlightSection />

      {/* 8. Call to Action, Quick Email Launcher, & FAQ */}
      <CommunityCtaBanner />

      {/* 9. Official Sponsors & Partners */}
      <SponsorsSection sponsors={sponsors} />
      <PartnershipCta />
    </HomepageThemeContainer>
  );
}
