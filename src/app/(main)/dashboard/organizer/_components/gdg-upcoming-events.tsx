"use client";

import { useEffect, useState } from "react";

import Link from "next/link";

import { format, isFuture, parseISO } from "date-fns";
import { ArrowRight, ChevronLeft, ChevronRight, Globe, MapPin, Radio, Users } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { toTimezoneDate } from "@/lib/date-utils";
import type { FirestoreEvent } from "@/lib/firestore/types";
import { cn } from "@/lib/utils";

interface GDGUpcomingEventsProps {
  events: FirestoreEvent[];
}

function AudienceBadge({ audienceType }: { audienceType?: string }) {
  const type = (audienceType ?? "").toUpperCase();

  if (type === "VIRTUAL") {
    return (
      <Badge
        variant="outline"
        className="shrink-0 gap-1 border-blue-500/20 bg-blue-500/10 text-blue-600 dark:text-blue-400"
      >
        <Radio className="size-3" /> Virtual
      </Badge>
    );
  }

  if (type === "HYBRID") {
    return (
      <Badge
        variant="outline"
        className="shrink-0 gap-1 border-purple-500/20 bg-purple-500/10 text-purple-600 dark:text-purple-400"
      >
        <Globe className="size-3" /> Hybrid
      </Badge>
    );
  }

  return (
    <Badge
      variant="outline"
      className="shrink-0 gap-1 border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
    >
      <MapPin className="size-3" /> In-Person
    </Badge>
  );
}

function DropRateBadge({
  totalAttendees,
  checkinCount,
  isUpcoming,
}: {
  totalAttendees: number;
  checkinCount: number;
  isUpcoming: boolean;
}) {
  if (totalAttendees <= 0 || (isUpcoming && checkinCount === 0)) {
    return <span className="text-muted-foreground text-xs">—</span>;
  }

  const dropped = Math.max(0, totalAttendees - checkinCount);
  const dropRate = (dropped / totalAttendees) * 100;
  const formattedRate = `${dropRate % 1 === 0 ? dropRate.toFixed(0) : dropRate.toFixed(1)}%`;

  let badgeStyle = "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400";
  if (dropRate > 60) {
    badgeStyle = "border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-400";
  } else if (dropRate > 35) {
    badgeStyle = "border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400";
  }

  return (
    <div className="flex items-center gap-1.5 text-sm">
      <Badge variant="outline" className={cn("shrink-0 px-1.5 py-0 font-medium text-xs tabular-nums", badgeStyle)}>
        {formattedRate}
      </Badge>
      <span className="text-muted-foreground text-xs tabular-nums">({dropped} no-show)</span>
    </div>
  );
}

const PAGE_SIZE = 10;

export function GDGUpcomingEvents({ events }: GDGUpcomingEventsProps) {
  const [resolvedEvents, setResolvedEvents] = useState<FirestoreEvent[]>(events);
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (events.length > 0) {
      setResolvedEvents(events);
    }
  }, [events]);

  // Client recovery if SSR events arrive empty on fresh visit or after idle
  useEffect(() => {
    let isCancelled = false;

    async function recoverOrganizerEvents() {
      if (resolvedEvents.length > 0) return;

      try {
        const { fetchAllBevyChapterEventsAction } = await import("@/server/bevy-actions");
        const res = await fetchAllBevyChapterEventsAction(true, "All");
        if (!isCancelled && res?.results && res.results.length > 0) {
          const { resolveEventAudience } = await import("@/lib/bevy/client");
          const mapped: FirestoreEvent[] = res.results.map((e) => {
            const { audienceType, isVirtual } = resolveEventAudience(e.audience_type, e.is_virtual_event);
            return {
              id: String(e.id),
              title: e.title || "Untitled Event",
              description: e.description,
              description_short: e.description_short,
              status: (e.status as FirestoreEvent["status"]) || "Published",
              start_date: e.start_date || new Date().toISOString(),
              end_date: e.end_date || e.start_date || new Date().toISOString(),
              picture_url:
                e.picture?.url ||
                e.picture?.thumbnail_url ||
                e.cropped_picture_url ||
                e.banner?.url ||
                e.banner?.thumbnail_url ||
                e.cropped_banner_url ||
                undefined,
              banner_url:
                e.banner?.url ||
                e.banner?.thumbnail_url ||
                e.cropped_banner_url ||
                e.picture?.url ||
                e.cropped_picture_url ||
                undefined,
              event_type_title: e.event_type_title || "Standard Event",
              audience_type: audienceType,
              is_virtual: isVirtual,
              venue:
                e.venue_name || e.venue_address || e.venue_city
                  ? {
                      name: e.venue_name,
                      address: e.venue_address,
                      city: e.venue_city,
                    }
                  : undefined,
              url: e.url,
              static_url: e.static_url,
              tags: e.tags || [],
              requires_approval: false,
              total_registrations: e.total_attendees ?? 0,
              total_approved: e.total_attendees ?? 0,
              total_checked_in: e.checkin_count ?? 0,
              is_hidden: Boolean(e.is_hidden || (e as { hidden?: boolean }).hidden),
              is_test: Boolean(e.is_test),
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };
          });
          setResolvedEvents(mapped);
          return;
        }

        const { getFirestoreEvents } = await import("@/lib/firestore/client");
        const fsEvents = await getFirestoreEvents(100);
        if (!isCancelled && fsEvents.length > 0) {
          setResolvedEvents(fsEvents);
        }
      } catch (err) {
        console.warn("[GDGUpcomingEvents] Failed to recover events on client:", err);
      }
    }

    void recoverOrganizerEvents();

    return () => {
      isCancelled = true;
    };
  }, [resolvedEvents.length]);

  const eligibleEvents = resolvedEvents.filter((e) =>
    e.status ? e.status.toLowerCase() === "published" || e.status === "Completed" : true,
  );
  const totalPages = Math.max(1, Math.ceil(eligibleEvents.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const displayedEvents = eligibleEvents.slice(startIdx, startIdx + PAGE_SIZE);

  return (
    <Card className="flex h-full flex-col">
      <CardHeader>
        <CardTitle className="text-sm">Recent & Upcoming Events</CardTitle>
        <CardAction>
          <Link
            href="/dashboard/events"
            className="flex items-center gap-1 text-muted-foreground text-xs transition-colors hover:text-foreground"
          >
            All Events <ArrowRight className="size-3.5" />
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent className="relative flex min-h-[380px] flex-1 flex-col">
        {displayedEvents.length === 0 ? (
          <div className="py-6 text-center text-muted-foreground text-sm">No upcoming events found.</div>
        ) : (
          <div className="flex max-h-[520px] flex-col gap-4 overflow-y-auto pr-1 xl:absolute xl:inset-x-6 xl:inset-y-0 xl:max-h-none">
            {displayedEvents.map((event) => {
              let monthStr = "EVENT";
              let dayStr = "—";
              let isUpcoming = false;

              if (event.start_date) {
                try {
                  const parsed = parseISO(event.start_date);
                  monthStr = format(toTimezoneDate(parsed), "MMM");
                  dayStr = format(toTimezoneDate(parsed), "d");
                  isUpcoming = event.status !== "Completed" && isFuture(parsed);
                } catch {
                  // Ignore parse errors
                }
              }

              const totalAttendees =
                event.total_registrations ||
                event.total_approved ||
                (event as { total_attendees?: number }).total_attendees ||
                0;
              const checkinCount = event.total_checked_in ?? (event as { checkin_count?: number }).checkin_count ?? 0;

              return (
                <div
                  key={event.id}
                  className="flex flex-col items-start justify-between gap-2.5 sm:flex-row sm:items-center sm:gap-4"
                >
                  <div className="flex min-w-0 max-w-full items-center gap-3">
                    <div className="size-11 shrink-0 overflow-hidden rounded-md border bg-muted/30">
                      <div className="grid h-1/3 place-items-center border-b bg-muted/60 font-semibold text-[9px] text-muted-foreground uppercase leading-none">
                        {monthStr}
                      </div>
                      <div className="grid h-2/3 place-items-center font-bold text-base leading-none">{dayStr}</div>
                    </div>

                    <div className="flex min-w-0 flex-col gap-1">
                      <Link
                        href={event.id ? `/dashboard/events/${event.id}` : "/dashboard/events"}
                        className="truncate font-medium text-sm leading-tight hover:underline"
                        title={event.title}
                      >
                        {event.title}
                      </Link>
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <AudienceBadge audienceType={event.audience_type} />
                        {event.is_hidden ? (
                          <Badge
                            variant="outline"
                            className="shrink-0 border-amber-500/20 bg-amber-500/10 px-1.5 py-0 text-[10px] text-amber-600 dark:text-amber-400"
                          >
                            Hidden
                          </Badge>
                        ) : null}
                        {event.is_test ? (
                          <Badge
                            variant="outline"
                            className="shrink-0 border-purple-500/20 bg-purple-500/10 px-1.5 py-0 text-[10px] text-purple-600 dark:text-purple-400"
                          >
                            Test
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="flex w-full flex-wrap items-center justify-between gap-2 pl-14 sm:w-auto sm:shrink-0 sm:justify-end sm:gap-4 sm:pl-0">
                    <div className="flex items-center gap-1.5 text-sm">
                      <Users className="size-3.5 text-muted-foreground" />
                      <span className="font-medium text-foreground">{totalAttendees}</span>
                      {checkinCount > 0 ? (
                        <span className="text-muted-foreground text-xs">({checkinCount} checked in)</span>
                      ) : null}
                    </div>

                    <DropRateBadge
                      totalAttendees={totalAttendees}
                      checkinCount={checkinCount}
                      isUpcoming={isUpcoming}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
      {eligibleEvents.length > PAGE_SIZE ? (
        <CardFooter className="flex flex-wrap items-center justify-between gap-2 pt-2 text-muted-foreground text-xs tabular-nums">
          <span>
            Showing {startIdx + 1}–{Math.min(startIdx + PAGE_SIZE, eligibleEvents.length)} of {eligibleEvents.length}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
              className="size-7"
            >
              <ChevronLeft className="size-3.5" />
            </Button>
            <span className="px-1 text-foreground">
              {safePage} / {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next page"
              className="size-7"
            >
              <ChevronRight className="size-3.5" />
            </Button>
          </div>
        </CardFooter>
      ) : null}
    </Card>
  );
}
