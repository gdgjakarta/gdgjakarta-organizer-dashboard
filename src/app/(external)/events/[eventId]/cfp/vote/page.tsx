import { notFound } from "next/navigation";

import type { Metadata } from "next";

import { getEventCfpPublicShowcaseAction } from "@/server/cfp-voting-actions";

import { PublicCfpVoteView } from "./_components/public-cfp-vote-view";

export const dynamic = "force-dynamic";

interface PublicCfpVotePageProps {
  params: Promise<{ eventId: string }>;
}

export async function generateMetadata({ params }: PublicCfpVotePageProps): Promise<Metadata> {
  const { eventId } = await params;
  const res = await getEventCfpPublicShowcaseAction(eventId);

  if (!res.success || !res.event) {
    return {
      title: "Community Proposal Voting | GDG Jakarta",
      description:
        "Explore curated talk proposals and cast your anonymous vote for Google Developer Group (GDG) Jakarta.",
    };
  }

  const event = res.event;
  const config = res.config;
  const headline = config?.public_voting?.headline?.trim() || `Community Proposal Voting — ${event.title}`;
  const description =
    config?.public_voting?.intro_text?.trim() ||
    event.description_short?.trim() ||
    `Explore curated talk proposals, share anonymous feedback, and cast your vote for ${event.title} hosted by Google Developer Group (GDG) Jakarta.`;
  const canonicalUrl = `https://gdgjakarta.com/events/${eventId}/cfp/vote`;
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

export default async function PublicCfpVotePage({ params }: PublicCfpVotePageProps) {
  const { eventId } = await params;
  const res = await getEventCfpPublicShowcaseAction(eventId);

  if (!res.success || !res.event || !res.config || !res.votingWindow) {
    notFound();
  }

  const canViewCounts = res.votingWindow.canViewCounts === true;

  return (
    <PublicCfpVoteView
      event={res.event}
      config={res.config}
      votingWindow={res.votingWindow}
      proposals={res.proposals ?? []}
      myVotedSubmissionId={res.myVotedSubmissionId ?? null}
      myVoteProposalRemoved={Boolean(res.myVoteProposalRemoved)}
      voteCounts={canViewCounts ? res.voteCounts : undefined}
      totalVotes={canViewCounts ? res.totalVotes : undefined}
      countsUnavailable={canViewCounts ? Boolean(res.countsUnavailable) : undefined}
      commentsBySubmission={res.commentsBySubmission ?? {}}
      commentsUnavailable={Boolean(res.commentsUnavailable)}
    />
  );
}
