import { notFound } from "next/navigation";

import type { Metadata } from "next";

import { getPublicEventById } from "@/lib/bevy/client";
import { registrationInviteScope, verifyInviteTokenHash } from "@/lib/cfp/token-crypto";
import { sanitizePublicCfpConfig } from "@/lib/cfp/validation";
import { sanitizePublicVolunteerConfig } from "@/lib/volunteers/validation";
import { getFirestoreEventByIdServer } from "@/server/firestore-admin";
import { getEventSpeakerEcosystemPublicAction } from "@/server/speaker-confirmation-actions";

import { PublicEventDetailView } from "./_components/public-event-detail-view";

export const dynamic = "force-dynamic";

interface PublicEventDetailPageProps {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ invite?: string }>;
}

export async function generateMetadata({ params }: PublicEventDetailPageProps): Promise<Metadata> {
  const { eventId } = await params;
  const event = await getPublicEventById(eventId);

  if (!event) {
    return {
      title: "Event Not Found | GDG Jakarta",
      description: "The requested event could not be found.",
    };
  }

  const rawThumbnailUrl =
    event.picture?.url ??
    event.picture?.thumbnail_url ??
    event.picture_url ??
    event.cropped_picture_url ??
    event.event_type_logo?.url ??
    event.event_type_logo?.thumbnail_url ??
    event.cropped_banner_url ??
    event.banner?.url;

  const thumbnailImageUrl =
    rawThumbnailUrl && rawThumbnailUrl.includes("res.cloudinary.com")
      ? rawThumbnailUrl.replace(
          /\/image\/upload\/(?:.+?\/)?v1\//,
          "/image/upload/c_fill,dpr_2.0,f_auto,g_center,q_auto:good/v1/",
        )
      : rawThumbnailUrl;
  const bannerImageUrl = event.cropped_banner_url ?? event.banner?.url ?? event.banner?.thumbnail_url;

  const ogImages = [];
  if (thumbnailImageUrl) {
    ogImages.push({
      url: thumbnailImageUrl,
      width: 1080,
      height: 1080,
      alt: event.title,
    });
  }
  if (bannerImageUrl && bannerImageUrl !== thumbnailImageUrl) {
    ogImages.push({
      url: bannerImageUrl,
      width: 2560,
      height: 650,
      alt: `${event.title} Banner`,
    });
  }

  return {
    title: `${event.title} | GDG Jakarta`,
    description: event.description_short ?? "Join us for this exciting Google Developer Group (GDG) Jakarta event!",
    openGraph: {
      title: event.title,
      description: event.description_short ?? "Join us for this exciting Google Developer Group (GDG) Jakarta event!",
      images: ogImages.length > 0 ? ogImages : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: event.title,
      description: event.description_short ?? "Join us for this exciting Google Developer Group (GDG) Jakarta event!",
      images: thumbnailImageUrl ? [thumbnailImageUrl] : undefined,
    },
  };
}

export default async function PublicEventDetailPage({ params, searchParams }: PublicEventDetailPageProps) {
  const { eventId } = await params;
  const { invite } = await searchParams;
  const [event, firestoreEvent, speakerEcosystemRes] = await Promise.all([
    getPublicEventById(eventId),
    getFirestoreEventByIdServer(eventId),
    getEventSpeakerEcosystemPublicAction(eventId),
  ]);

  if (!event) {
    notFound();
  }

  const hasValidLateInvite = verifyInviteTokenHash(
    registrationInviteScope(eventId),
    invite,
    firestoreEvent?.registration_late_invite_token_hash,
  );

  // Strip private vouchers, registration invite hash, volunteer invite hash, CFP invite hash, and speaker secret tokens before serializing into public client props
  let safeFirestoreEvent = firestoreEvent;
  if (safeFirestoreEvent) {
    const {
      vouchers: _stripped,
      registration_late_invite_token_hash: _inviteHash,
      speaker_config: rawSpeakerConfig,
      volunteer_config: rawVolunteerConfig,
      cfp_config: rawCfpConfig,
      ...rest
    } = safeFirestoreEvent;
    // Strip speaker_config.share_token so secret tokens are never exposed in public HTML props
    const sanitizedSpeakerConfig = rawSpeakerConfig
      ? {
          ...rawSpeakerConfig,
          share_token: "",
        }
      : undefined;
    const sanitizedVolunteerConfig = rawVolunteerConfig ? sanitizePublicVolunteerConfig(rawVolunteerConfig) : undefined;
    const sanitizedCfpConfig = rawCfpConfig ? sanitizePublicCfpConfig(rawCfpConfig) : undefined;

    safeFirestoreEvent = {
      ...rest,
      ...(sanitizedSpeakerConfig ? { speaker_config: sanitizedSpeakerConfig } : {}),
      ...(sanitizedVolunteerConfig ? { volunteer_config: sanitizedVolunteerConfig } : {}),
      ...(sanitizedCfpConfig ? { cfp_config: sanitizedCfpConfig } : {}),
    } as typeof firestoreEvent;
  }

  return (
    <PublicEventDetailView
      event={event}
      initialFirestoreEvent={safeFirestoreEvent}
      speakerEcosystemMap={speakerEcosystemRes.success ? speakerEcosystemRes.speakers : undefined}
      lateInviteToken={hasValidLateInvite ? invite : undefined}
    />
  );
}
