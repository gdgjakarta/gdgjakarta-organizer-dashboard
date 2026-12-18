import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";
import { BEVY_CONFIG } from "@/config/bevy-config";
import { getGoogleThemeByKey, getRandomGoogleTheme } from "@/config/homepage-themes";
import { getBevyChapterEvents, getBevyChapterSlim, getBevyChapterTeams, getBevyEventById } from "@/lib/bevy/client";
import { loadAllTimeParticipantDemographics } from "@/server/participant-demographics-loader";
import { getLivePublicChapterSponsorsAction } from "@/server/sponsor-actions";

import { HomepageThemeContainer } from "../_components/homepage-theme-container";
import { PartnershipAttendeeCompanies } from "./_components/partnership-attendee-companies";
import { PartnershipBenefits } from "./_components/partnership-benefits";
import { PartnershipBrandVisibility } from "./_components/partnership-brand-visibility";
import { PartnershipCta } from "./_components/partnership-cta";
import { PartnershipDevfest } from "./_components/partnership-devfest";
import { PartnershipExperience } from "./_components/partnership-experience";
import { PartnershipFormats } from "./_components/partnership-formats";
import { PartnershipHero } from "./_components/partnership-hero";
import { PartnershipInKind } from "./_components/partnership-in-kind";
import { PartnershipSponsors } from "./_components/partnership-sponsors";
import { PartnershipTiers } from "./_components/partnership-tiers";
import { PartnershipWhyUs } from "./_components/partnership-why-us";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Brand Collaboration & Sponsorship | GDG Jakarta",
  description:
    "Partner with GDG Jakarta to elevate the developer community. Position your brand at the center of the developer ecosystem and showcase your technology to developers, tech leads, and innovators.",
  alternates: {
    canonical: "/partnership",
  },
  openGraph: {
    title: "Brand Collaboration & Sponsorship | GDG Jakarta",
    description:
      "Partner with GDG Jakarta to elevate the developer community. Reach out to hello@gdgjakarta.org for sponsorship proposals.",
    url: "/partnership",
    siteName: APP_CONFIG.name,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Brand Collaboration & Sponsorship | GDG Jakarta",
    description:
      "Partner with GDG Jakarta to elevate the developer community. Reach out to hello@gdgjakarta.org for sponsorship proposals.",
  },
};

interface PartnershipPageProps {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function PartnershipPage(props: PartnershipPageProps) {
  const searchParams = await props.searchParams;
  const themeParam = typeof searchParams?.theme === "string" ? searchParams.theme : undefined;
  const colorParam = typeof searchParams?.color === "string" ? searchParams.color : undefined;
  const requestedColor = themeParam ?? colorParam;
  const initialTheme = requestedColor ? getGoogleThemeByKey(requestedColor) : getRandomGoogleTheme();

  // Fetch chapter sponsors, live members count, all-time published events (for count & top tracks), and demographics
  const [sponsors, chapterSlim, eventsData, teams, demographics] = await Promise.all([
    getLivePublicChapterSponsorsAction(),
    getBevyChapterSlim(BEVY_CONFIG.chapterSlug || BEVY_CONFIG.chapterId).catch(() => null),
    getBevyChapterEvents(BEVY_CONFIG.chapterId, 50, 1, false, "Published").catch(() => null),
    getBevyChapterTeams(BEVY_CONFIG.chapterId).catch(() => []),
    loadAllTimeParticipantDemographics().catch(() => null),
  ]);

  const tagCounts = new Map<string, number>();
  for (const ev of eventsData?.results ?? []) {
    if (ev.is_hidden || ev.is_test) continue;
    for (const rawTag of ev.tags ?? []) {
      const tag = String(rawTag).trim();
      if (!tag) continue;
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
  }
  const allTimeTracks = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([tag]) => tag);

  const liveStats = {
    membersCount: chapterSlim?.members_count ?? 17878,
    eventsCount: eventsData?.count ?? 121,
    teamCount: Array.isArray(teams) ? teams.filter((t) => t.visible !== false).length : 11,
  };

  return (
    <HomepageThemeContainer initialTheme={initialTheme}>
      {/* 1. Hero Section */}
      <PartnershipHero liveStats={liveStats} />

      {/* 2. How Collaboration Looks Like / Why Us */}
      <PartnershipWhyUs />

      {/* 3. Featured Event Spotlight (falls back to all-time events impact when empty) */}
      <PartnershipDevfest demographics={demographics} liveStats={liveStats} allTimeTracks={allTimeTracks} />

      {/* 3b. Curated Attendee Companies Logo Wall */}
      <PartnershipAttendeeCompanies />

      {/* 4. The Experience — Event Formats & DevFest Activities */}
      <PartnershipExperience />

      {/* 5. What Can We Do Together (Formats) */}
      <PartnershipFormats />

      {/* 6. What Brands Get (Deliverables & Value) */}
      <PartnershipBenefits />

      {/* 7. Where Your Brand Appears (Visual Showcase) */}
      <PartnershipBrandVisibility />

      {/* 8. Sponsorship Tiers & Packages */}
      <PartnershipTiers />

      {/* 9. Flexible Support — In-Kind Partnerships */}
      <PartnershipInKind />

      {/* 10. Existing Chapter Sponsors & Brand Trust */}
      <PartnershipSponsors sponsors={sponsors} />

      {/* 11. Call to Action, Quick Email Launcher, & FAQ */}
      <PartnershipCta />
    </HomepageThemeContainer>
  );
}
