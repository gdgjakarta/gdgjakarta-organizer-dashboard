import { notFound } from "next/navigation";

import type { Metadata } from "next";

import { getEventCfpPublicAction } from "@/server/cfp-actions";

import { PublicCfpView } from "./_components/public-cfp-view";

export const dynamic = "force-dynamic";

interface PublicCfpPageProps {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ invite?: string; edit?: string }>;
}

export async function generateMetadata({ params }: PublicCfpPageProps): Promise<Metadata> {
  const { eventId } = await params;
  const res = await getEventCfpPublicAction(eventId);

  if (!res.success || !res.event) {
    return {
      title: "Call for Speakers | GDG Jakarta",
      description: "Submit your talk proposal for Google Developer Group (GDG) Jakarta.",
    };
  }

  const event = res.event;
  const config = res.config;
  const headline = config?.headline?.trim() || `Call for Speakers — ${event.title}`;
  const description =
    event.description_short?.trim() ||
    `Submit your talk proposal for ${event.title} hosted by Google Developer Group (GDG) Jakarta.`;
  const canonicalUrl = `https://gdgjakarta.com/events/${eventId}/cfp`;
  const bannerUrl = config?.banner_override_url || event.banner_url || event.picture_url;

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

export default async function PublicCfpPage({ params, searchParams }: PublicCfpPageProps) {
  const { eventId } = await params;
  const { invite, edit } = await searchParams;

  const res = await getEventCfpPublicAction(eventId, invite);
  if (!res.success || !res.event || !res.config) {
    notFound();
  }

  // Strip private vouchers, speaker share tokens, and any hashed invite tokens before serializing to client props
  const { vouchers: _vouchers, speaker_config: _speakerConfig, cfp_config: _rawCfpConfig, ...safeEvent } = res.event;

  return (
    <PublicCfpView
      event={safeEvent}
      config={res.config}
      windowState={res.windowState ?? "disabled"}
      canSubmit={Boolean(res.canSubmit)}
      hasValidLateInvite={Boolean(res.hasValidLateInvite)}
      mySubmissions={res.mySubmissions ?? []}
      memberPrefill={res.memberPrefill ?? null}
      editSubmissionId={edit}
    />
  );
}
