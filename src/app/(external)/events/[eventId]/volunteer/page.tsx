import { notFound } from "next/navigation";

import type { Metadata } from "next";

import { getEventVolunteerPublicAction } from "@/server/volunteer-actions";

import { PublicVolunteerView } from "./_components/public-volunteer-view";

export const dynamic = "force-dynamic";

interface PublicVolunteerPageProps {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ invite?: string }>;
}

export async function generateMetadata({ params }: PublicVolunteerPageProps): Promise<Metadata> {
  const { eventId } = await params;
  const res = await getEventVolunteerPublicAction(eventId);

  if (!res.success || !res.event) {
    return {
      title: "Call for Volunteers | GDG Jakarta",
      description: "Apply to join the volunteer crew for Google Developer Group (GDG) Jakarta.",
    };
  }

  const event = res.event;
  const config = res.config;
  const headline = config?.headline?.trim() || `Call for Volunteers — ${event.title}`;
  const description = `Join the volunteer crew for ${event.title} hosted by Google Developer Group (GDG) Jakarta.`;
  const canonicalUrl = `https://gdgjakarta.com/events/${eventId}/volunteer`;
  const bannerUrl = event.banner_url || event.picture_url;

  return {
    title: `${headline} | GDG Jakarta`,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: `${headline} | GDG Jakarta`,
      description,
      url: canonicalUrl,
      images: bannerUrl
        ? [
            {
              url: bannerUrl,
              width: 2560,
              height: 650,
              alt: headline,
            },
          ]
        : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: `${headline} | GDG Jakarta`,
      description,
      images: bannerUrl ? [bannerUrl] : undefined,
    },
  };
}

export default async function PublicVolunteerPage({ params, searchParams }: PublicVolunteerPageProps) {
  const { eventId } = await params;
  const { invite } = await searchParams;

  const res = await getEventVolunteerPublicAction(eventId, invite);
  if (!res.success || !res.event || !res.config) {
    notFound();
  }

  return (
    <PublicVolunteerView
      event={res.event}
      config={res.config}
      windowState={res.windowState ?? "disabled"}
      canSubmit={Boolean(res.canSubmit)}
      hasValidLateInvite={Boolean(res.hasValidLateInvite)}
      existingApplication={res.existingApplication ?? null}
      memberPrefill={res.memberPrefill ?? null}
    />
  );
}
