import { notFound } from "next/navigation";

import { getAllBevyChapterEvents, getBevyEventById, resolveEventAudience } from "@/lib/bevy/client";
import type { FirestoreEvent } from "@/lib/firestore/types";

import { MemberEventDetail } from "./_components/member-event-detail";

export const dynamic = "force-dynamic";

interface MemberEventDetailPageProps {
  params: Promise<{ eventId: string }>;
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function MemberEventDetailPage({ params, searchParams }: MemberEventDetailPageProps) {
  const { eventId } = await params;
  const resolvedSearchParams = (await searchParams) ?? {};
  const from = typeof resolvedSearchParams.from === "string" ? resolvedSearchParams.from : undefined;

  let event: FirestoreEvent | null = null;

  try {
    const direct = await getBevyEventById(eventId);
    if (direct) {
      const { audienceType, isVirtual } = resolveEventAudience(direct.audience_type, direct.is_virtual_event);
      const pictureUrl =
        direct.picture?.url ??
        direct.picture?.thumbnail_url ??
        direct.cropped_picture_url ??
        direct.banner?.url ??
        direct.banner?.thumbnail_url ??
        direct.cropped_banner_url ??
        (direct as unknown as { picture_url?: string }).picture_url ??
        undefined;
      const bannerUrl =
        direct.banner?.url ??
        direct.banner?.thumbnail_url ??
        direct.cropped_banner_url ??
        direct.picture?.url ??
        direct.picture?.thumbnail_url ??
        direct.cropped_picture_url ??
        (direct as unknown as { banner_url?: string }).banner_url ??
        undefined;

      event = {
        id: String(direct.id),
        title: direct.title,
        description: direct.description ?? undefined,
        description_short: direct.description_short ?? undefined,
        status: (direct.status as FirestoreEvent["status"]) ?? "Published",
        start_date: direct.start_date,
        end_date: direct.end_date,
        picture_url: pictureUrl,
        banner_url: bannerUrl,
        picture: direct.picture,
        banner: direct.banner,
        cropped_picture_url: direct.cropped_picture_url,
        cropped_banner_url: direct.cropped_banner_url,
        event_type_title: direct.event_type_title ?? "Standard Event",
        audience_type: audienceType,
        is_virtual: isVirtual,
        venue:
          direct.venue_name || direct.venue_address || direct.venue_city || direct.venue_zip_code
            ? {
                name: direct.venue_name,
                address: direct.venue_address,
                city: direct.venue_city,
                state: direct.venue_state,
                zip_code: direct.venue_zip_code,
                country: direct.venue_country,
                latitude: direct.venue_latitude,
                longitude: direct.venue_longitude,
              }
            : undefined,
        url: direct.url ?? undefined,
        static_url: direct.static_url ?? undefined,
        tags: direct.tags ?? [],
        agenda: direct.agenda ?? undefined,
        speakers: direct.speakers ?? undefined,
        requires_approval: false,
        total_registrations: direct.total_attendees ?? 0,
        total_approved: direct.total_attendees ?? 0,
        total_checked_in: direct.checkin_count ?? 0,
        is_hidden: Boolean(direct.is_hidden ?? (direct as { hidden?: boolean }).hidden),
        is_test: Boolean(direct.is_test),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    } else {
      const { results: chapterEvents } = await getAllBevyChapterEvents(undefined, true, "All");
      const matched = chapterEvents.find((e) => String(e.id) === eventId);
      if (matched) {
        const { audienceType, isVirtual } = resolveEventAudience(matched.audience_type, matched.is_virtual_event);
        const pictureUrl =
          matched.picture?.url ??
          matched.picture?.thumbnail_url ??
          matched.cropped_picture_url ??
          matched.banner?.url ??
          matched.cropped_banner_url ??
          (matched as unknown as { picture_url?: string }).picture_url ??
          undefined;
        const bannerUrl =
          matched.banner?.url ??
          matched.banner?.thumbnail_url ??
          matched.cropped_banner_url ??
          matched.picture?.url ??
          matched.cropped_picture_url ??
          (matched as unknown as { banner_url?: string }).banner_url ??
          undefined;

        event = {
          id: String(matched.id),
          title: matched.title,
          description: matched.description ?? undefined,
          description_short: matched.description_short ?? undefined,
          status: (matched.status as FirestoreEvent["status"]) ?? "Published",
          start_date: matched.start_date,
          end_date: matched.end_date,
          picture_url: pictureUrl,
          banner_url: bannerUrl,
          picture: matched.picture,
          banner: matched.banner,
          cropped_picture_url: matched.cropped_picture_url,
          cropped_banner_url: matched.cropped_banner_url,
          event_type_title: matched.event_type_title ?? "Standard Event",
          audience_type: audienceType,
          is_virtual: isVirtual,
          venue:
            matched.venue_name || matched.venue_address || matched.venue_city || matched.venue_zip_code
              ? {
                  name: matched.venue_name,
                  address: matched.venue_address,
                  city: matched.venue_city,
                  state: matched.venue_state,
                  zip_code: matched.venue_zip_code,
                  country: matched.venue_country,
                  latitude: matched.venue_latitude,
                  longitude: matched.venue_longitude,
                }
              : undefined,
          url: matched.url ?? undefined,
          static_url: matched.static_url ?? undefined,
          tags: matched.tags ?? [],
          agenda: matched.agenda ?? undefined,
          speakers: matched.speakers ?? undefined,
          requires_approval: false,
          total_registrations: matched.total_attendees ?? 0,
          total_approved: matched.total_attendees ?? 0,
          total_checked_in: matched.checkin_count ?? 0,
          is_hidden: Boolean(matched.is_hidden ?? (matched as { hidden?: boolean }).hidden),
          is_test: Boolean(matched.is_test),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
      }
    }

    // Merge or fallback to Firestore
    try {
      const { getFirestoreEventByIdServer } = await import("@/server/firestore-admin");
      const rawFirestoreDoc = await getFirestoreEventByIdServer(eventId);
      if (rawFirestoreDoc) {
        const { vouchers: _stripped, ...firestoreDoc } = rawFirestoreDoc;
        event = event
          ? {
              ...firestoreDoc,
              ...event,
              id: String(event.id || firestoreDoc.id),
              title: event.title || firestoreDoc.title,
              venue:
                event.venue || firestoreDoc.venue
                  ? {
                      ...(firestoreDoc.venue ?? {}),
                      ...(event.venue ?? {}),
                      name: event.venue?.name ?? firestoreDoc.venue?.name,
                      address: event.venue?.address ?? firestoreDoc.venue?.address,
                      city: event.venue?.city ?? firestoreDoc.venue?.city,
                      state: event.venue?.state ?? firestoreDoc.venue?.state,
                      zip_code: event.venue?.zip_code ?? firestoreDoc.venue?.zip_code,
                      country: event.venue?.country ?? firestoreDoc.venue?.country,
                      latitude: event.venue?.latitude ?? firestoreDoc.venue?.latitude,
                      longitude: event.venue?.longitude ?? firestoreDoc.venue?.longitude,
                    }
                  : undefined,
              start_date: event.start_date || firestoreDoc.start_date,
              end_date: event.end_date || firestoreDoc.end_date,
              picture_url: event.picture_url || firestoreDoc.picture_url || firestoreDoc.banner_url,
              banner_url: event.banner_url || firestoreDoc.banner_url || firestoreDoc.picture_url,
              agenda: event.agenda ?? firestoreDoc.agenda,
              speakers: event.speakers ?? firestoreDoc.speakers,
              google_maps_url: firestoreDoc.google_maps_url ?? event.google_maps_url,
              venue_map_url: firestoreDoc.venue_map_url ?? event.venue_map_url,
            }
          : firestoreDoc;
      }
    } catch {
      // Ignore firestore load error
    }
  } catch (err) {
    console.error("[MemberEventDetailPage] Failed to fetch Bevy event:", err);
  }

  if (!event) {
    notFound();
  }

  const { sanitizePublicEventForClient } = await import("@/lib/firestore/event-sanitizer");
  let includeVirtualLinks = false;
  try {
    const [{ getAuthenticatedSessionUser, isAuthorizedOrganizerSession }, adminMod] = await Promise.all([
      import("@/server/auth-guard"),
      import("@/server/firestore-admin"),
    ]);
    if (await isAuthorizedOrganizerSession()) {
      includeVirtualLinks = true;
    } else {
      const user = await getAuthenticatedSessionUser();
      if (user?.id || user?.email) {
        const { isServiceAccountConfigured } = await import("@/lib/google-service-account");
        const serviceToken = isServiceAccountConfigured() ? await adminMod.getFirestoreServiceToken() : undefined;
        const confirmedStatuses = new Set(["approved", "confirmed", "checked_in", "attended", "paid_and_registered"]);
        const filters = [
          { fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: String(eventId) } } },
          user.id
            ? { fieldFilter: { field: { fieldPath: "member_id" }, op: "EQUAL", value: { stringValue: user.id } } }
            : {
                fieldFilter: {
                  field: { fieldPath: "member_email" },
                  op: "EQUAL",
                  value: { stringValue: (user.email ?? "").toLowerCase() },
                },
              },
        ];
        const regs = await adminMod.queryFirestoreDocs<{ status?: string }>(
          "event_registrations",
          filters,
          5,
          serviceToken,
        );
        includeVirtualLinks = regs.some((r) => confirmedStatuses.has(String(r.status ?? "").toLowerCase()));
      }
    }
  } catch {
    includeVirtualLinks = false;
  }

  const safeEvent = sanitizePublicEventForClient(event, { includeVirtualLinks });

  return (
    <div className="flex h-full flex-col p-4 md:p-6 lg:p-8">
      <MemberEventDetail event={safeEvent} from={from} />
    </div>
  );
}
