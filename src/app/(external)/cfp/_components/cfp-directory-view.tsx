"use client";

import { useMemo, useState } from "react";

import Link from "next/link";

import {
  ArrowRight,
  BookOpen,
  Calendar,
  Clock,
  ExternalLink,
  FileText,
  MapPin,
  Mic,
  Search,
  Sparkles,
  Users,
  Vote,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import type { PublicCfpDirectoryItem } from "@/lib/cfp/types";

interface CfpDirectoryViewProps {
  active: PublicCfpDirectoryItem[];
  upcoming: PublicCfpDirectoryItem[];
  completed: PublicCfpDirectoryItem[];
  loadError?: string;
}

function formatWibDate(iso?: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(parsed);
}

function formatWibDateTime(iso?: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  const formatted = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  }).format(parsed);
  return `${formatted} WIB`;
}

function CfpOpportunityCard({ item }: { item: PublicCfpDirectoryItem }) {
  const isUpcoming = item.bucket === "upcoming";
  const isCompleted = item.bucket === "completed";
  const votingState = item.voting_state;
  const hasVotingCta = votingState === "open" || votingState === "upcoming" || votingState === "closed";
  const votingCtaLabel =
    votingState === "open" ? "Vote on Proposals" : votingState === "upcoming" ? "Preview Showcase" : "Voting Results";
  const locationLabel = item.is_virtual_event
    ? "Virtual / Online"
    : [item.venue_name, item.venue_city].filter(Boolean).join(", ") || "Jakarta, Indonesia";
  const eventDateLabel = formatWibDate(item.event_start_date);
  const openAtLabel = formatWibDateTime(item.open_at);
  const closeAtLabel = formatWibDateTime(item.close_at);

  return (
    <Card className="flex h-full flex-col overflow-hidden rounded-2xl border-border/70 transition-shadow hover:shadow-md">
      {item.banner_url ? (
        <div className="aspect-[2560/650] w-full overflow-hidden border-b bg-muted">
          <img src={item.banner_url} alt={item.headline} className="h-full w-full object-cover" loading="lazy" />
        </div>
      ) : (
        <div className="flex aspect-[2560/650] w-full items-center justify-center border-b bg-muted/40">
          <Mic className="size-8 text-muted-foreground/50" aria-hidden="true" />
        </div>
      )}

      <CardHeader className="space-y-2 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {isCompleted ? (
              <Badge variant="secondary" className="border-border bg-muted text-muted-foreground">
                Completed • Reference
              </Badge>
            ) : isUpcoming ? (
              <Badge
                variant="outline"
                className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
              >
                Opening Soon
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
              >
                Open for Proposals
              </Badge>
            )}
            {votingState === "open" && (
              <Badge
                variant="outline"
                className="gap-1 border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              >
                <Vote className="size-3" aria-hidden="true" />
                Voting Open
              </Badge>
            )}
          </div>

          {item.allow_co_speakers && (
            <Badge variant="outline" className="gap-1 text-xs">
              <Users className="size-3" aria-hidden="true" />
              Co-speakers OK
            </Badge>
          )}
        </div>

        <CardTitle className="line-clamp-2 text-lg leading-snug">{item.headline}</CardTitle>
        <CardDescription className="line-clamp-1 font-medium text-foreground/80 text-xs">
          {item.event_title}
        </CardDescription>
      </CardHeader>

      <CardContent className="flex-1 space-y-4 pt-0">
        {item.intro_preview && <p className="line-clamp-3 text-muted-foreground text-sm">{item.intro_preview}</p>}

        <div className="space-y-1.5 text-muted-foreground text-xs">
          {eventDateLabel && (
            <div className="flex items-center gap-2">
              <Calendar className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Event: {eventDateLabel}</span>
            </div>
          )}
          <div className="flex items-center gap-2">
            <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{locationLabel}</span>
          </div>
          {!isCompleted && isUpcoming && openAtLabel && (
            <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
              <Clock className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Opens: {openAtLabel}</span>
            </div>
          )}
          {!isCompleted && !isUpcoming && closeAtLabel && (
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
              <Clock className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Deadline: {closeAtLabel}</span>
            </div>
          )}
          {isCompleted && closeAtLabel && (
            <div className="flex items-center gap-2">
              <Clock className="size-3.5 shrink-0" aria-hidden="true" />
              <span>CFP closed: {closeAtLabel}</span>
            </div>
          )}
        </div>

        {item.tracks.length > 0 && (
          <div className="space-y-1.5">
            <p className="font-medium text-muted-foreground text-xs">Tracks</p>
            <div className="flex flex-wrap gap-1.5">
              {item.tracks.slice(0, 5).map((track) => (
                <Badge key={track} variant="secondary" className="text-[11px]">
                  {track}
                </Badge>
              ))}
              {item.tracks.length > 5 && (
                <Badge variant="outline" className="text-[11px]">
                  +{item.tracks.length - 5} more
                </Badge>
              )}
            </div>
          </div>
        )}

        {item.formats.length > 0 && (
          <div className="space-y-1.5">
            <p className="font-medium text-muted-foreground text-xs">Formats</p>
            <div className="flex flex-wrap gap-1.5">
              {item.formats.slice(0, 3).map((fmt) => (
                <Badge key={fmt.id} variant="outline" className="text-[11px]">
                  {fmt.label}
                </Badge>
              ))}
              {item.formats.length > 3 && (
                <Badge variant="outline" className="text-[11px]">
                  +{item.formats.length - 3} more
                </Badge>
              )}
            </div>
          </div>
        )}

        {isCompleted && item.audience_levels.length > 0 && (
          <p className="text-muted-foreground text-xs">
            <span className="font-medium text-foreground/80">Levels:</span> {item.audience_levels.join(", ")}
          </p>
        )}
      </CardContent>

      <CardFooter className="flex flex-col gap-2 border-t bg-muted/20 p-4">
        {hasVotingCta && (
          <Button asChild size="sm" variant={votingState === "open" ? "default" : "outline"} className="w-full gap-1.5">
            <Link href={`/events/${item.event_id}/cfp/vote`}>
              <Vote className="size-3.5" aria-hidden="true" />
              <span>{votingCtaLabel}</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </Button>
        )}
        <div className="flex w-full flex-col gap-2 sm:flex-row">
          {isCompleted ? (
            <>
              <Button asChild variant="outline" size="sm" className="w-full sm:flex-1">
                <Link href={`/events/${item.event_id}/cfp`}>
                  <BookOpen className="size-3.5" aria-hidden="true" />
                  CFP Guidelines
                </Link>
              </Button>
              <Button asChild variant={hasVotingCta ? "outline" : "default"} size="sm" className="w-full sm:flex-1">
                <Link href={`/events/${item.event_id}`}>
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  Event &amp; Talks
                </Link>
              </Button>
            </>
          ) : (
            <Button asChild variant={votingState === "open" ? "outline" : "default"} className="w-full">
              <Link href={`/events/${item.event_id}/cfp`}>
                <span>{isUpcoming ? "Preview CFP Guidelines" : "Submit Proposal"}</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          )}
        </div>
      </CardFooter>
    </Card>
  );
}

export function CfpDirectoryView({ active, upcoming, completed, loadError }: CfpDirectoryViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTrack, setSelectedTrack] = useState<string>("all");

  const activeAndUpcoming = useMemo(() => [...active, ...upcoming], [active, upcoming]);
  const votingOpenItems = useMemo(
    () => [...active, ...upcoming, ...completed].filter((item) => item.voting_state === "open"),
    [active, upcoming, completed],
  );

  const completedTracks = useMemo(() => {
    const set = new Set<string>();
    for (const item of completed) {
      for (const track of item.tracks) {
        if (track.trim()) set.add(track.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [completed]);

  const filteredCompleted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return completed.filter((item) => {
      if (selectedTrack !== "all" && !item.tracks.includes(selectedTrack)) return false;
      if (!q) return true;
      return (
        item.event_title.toLowerCase().includes(q) ||
        item.headline.toLowerCase().includes(q) ||
        item.tracks.some((t) => t.toLowerCase().includes(q)) ||
        item.intro_preview.toLowerCase().includes(q)
      );
    });
  }, [completed, searchQuery, selectedTrack]);

  return (
    <div className="container mx-auto space-y-12 px-4 py-12 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="mx-auto max-w-3xl space-y-4 text-center">
        <Badge variant="outline" className="gap-1.5 rounded-full px-3 py-1 text-xs">
          <Sparkles className="size-3.5" aria-hidden="true" />
          Google Developer Group (GDG) Jakarta
        </Badge>
        <h1 className="font-extrabold text-4xl tracking-tight sm:text-5xl">Call for Speakers</h1>
        <p className="mx-auto max-w-2xl text-muted-foreground text-lg sm:text-xl">
          Share your engineering stories, demos, and real-world lessons with the GDG Jakarta developer community.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard/member/my-events#proposals">
              <FileText className="size-4" aria-hidden="true" />
              My Proposals
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/events">
              <Calendar className="size-4" aria-hidden="true" />
              Explore Events
            </Link>
          </Button>
        </div>
      </div>

      {loadError && (
        <div className="mx-auto max-w-2xl rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-center text-destructive text-sm">
          {loadError}
        </div>
      )}

      {/* Community Voting Open Callout */}
      {votingOpenItems.length > 0 && (
        <section aria-labelledby="community-voting-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 id="community-voting-heading" className="flex items-center gap-2 font-bold text-2xl tracking-tight">
                <Vote className="size-5 shrink-0 text-primary" aria-hidden="true" />
                <span>Community Voting Open</span>
              </h2>
              <p className="text-muted-foreground text-sm">
                Help shape GDG Jakarta agendas — cast 1 anonymous vote per Google account and leave constructive
                feedback.
              </p>
            </div>
            <Badge
              variant="outline"
              className="shrink-0 border-emerald-500/40 bg-emerald-500/10 text-emerald-700 text-xs dark:text-emerald-300"
            >
              {votingOpenItems.length} open
            </Badge>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {votingOpenItems.map((item) => {
              const votingCloseLabel = formatWibDateTime(item.voting_close_at);
              return (
                <Card
                  key={`vote-${item.event_id}`}
                  className="rounded-2xl border-primary/25 bg-linear-to-br from-primary/5 via-card to-card shadow-xs"
                >
                  <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <Badge
                        variant="outline"
                        className="gap-1 border-emerald-500/40 bg-emerald-500/10 text-[11px] text-emerald-700 dark:text-emerald-300"
                      >
                        <Vote className="size-3 shrink-0" aria-hidden="true" />
                        Voting Open
                      </Badge>
                      <h3 className="truncate font-semibold text-base text-foreground">{item.event_title}</h3>
                      {votingCloseLabel && (
                        <p className="flex items-center gap-1.5 text-muted-foreground text-xs">
                          <Clock className="size-3 shrink-0" aria-hidden="true" />
                          <span className="min-w-0 break-words">Closes: {votingCloseLabel}</span>
                        </p>
                      )}
                    </div>
                    <Button asChild size="sm" className="w-full gap-1.5 sm:w-auto sm:shrink-0">
                      <Link href={`/events/${item.event_id}/cfp/vote`}>
                        Vote on Proposals
                        <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {/* Section 1: Active / Opening Soon CFPs */}
      <section aria-labelledby="active-cfp-heading" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="active-cfp-heading" className="font-bold text-2xl tracking-tight">
              Active Call for Speakers
            </h2>
            <p className="text-muted-foreground text-sm">
              Open events currently accepting talk, workshop, and lightning session proposals.
            </p>
          </div>
          {activeAndUpcoming.length > 0 && (
            <Badge variant="secondary" className="text-xs">
              {active.length} open{upcoming.length > 0 ? ` • ${upcoming.length} opening soon` : ""}
            </Badge>
          )}
        </div>

        {activeAndUpcoming.length > 0 ? (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {activeAndUpcoming.map((item) => (
              <CfpOpportunityCard key={item.event_id} item={item} />
            ))}
          </div>
        ) : (
          <Card className="rounded-2xl border-dashed">
            <CardContent className="py-12">
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Mic />
                  </EmptyMedia>
                  <EmptyTitle>No active Call for Speakers right now</EmptyTitle>
                  <EmptyDescription>
                    {completed.length > 0
                      ? "Submissions are currently closed across all upcoming events. You can review our past Call for Speakers below to see typical tracks, formats, and guidelines while preparing your next talk."
                      : "Submissions are currently closed across all events. Check back soon or explore upcoming GDG Jakarta events."}
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button asChild variant="outline" size="sm">
                      <Link href="/events">Browse Events</Link>
                    </Button>
                    {completed.length > 0 && (
                      <Button asChild size="sm">
                        <a href="#past-cfp-heading">View Past CFPs for Reference</a>
                      </Button>
                    )}
                  </div>
                </EmptyContent>
              </Empty>
            </CardContent>
          </Card>
        )}
      </section>

      {/* Section 2: Completed CFPs (Preparation Reference) */}
      {completed.length > 0 && (
        <section aria-labelledby="past-cfp-heading" className="space-y-5 border-t pt-10">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 id="past-cfp-heading" className="font-bold text-2xl tracking-tight">
                Past &amp; Completed CFPs (Preparation Reference)
              </h2>
              <p className="text-muted-foreground text-sm">
                Use previous GDG Jakarta Call for Speakers briefs, tracks, formats, and accepted lineups to prepare your
                next submission.
              </p>
            </div>
            <Badge variant="outline" className="w-fit text-xs">
              {completed.length} archived {completed.length === 1 ? "CFP" : "CFPs"}
            </Badge>
          </div>

          {completed.length > 3 && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1 sm:max-w-xs">
                <Search
                  className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3 size-4 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search past events or tracks..."
                  className="pl-9"
                  aria-label="Search past Call for Speakers"
                />
              </div>
              {completedTracks.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="xs"
                    variant={selectedTrack === "all" ? "default" : "outline"}
                    onClick={() => setSelectedTrack("all")}
                  >
                    All Tracks
                  </Button>
                  {completedTracks.slice(0, 8).map((track) => (
                    <Button
                      key={track}
                      type="button"
                      size="xs"
                      variant={selectedTrack === track ? "default" : "outline"}
                      onClick={() => setSelectedTrack(track)}
                    >
                      {track}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          )}

          {filteredCompleted.length > 0 ? (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {filteredCompleted.map((item) => (
                <CfpOpportunityCard key={item.event_id} item={item} />
              ))}
            </div>
          ) : (
            <Card className="rounded-2xl border-dashed">
              <CardContent className="py-8 text-center text-muted-foreground text-sm">
                No past Call for Speakers match your filter.{" "}
                <button
                  type="button"
                  className="font-medium text-primary underline underline-offset-4"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedTrack("all");
                  }}
                >
                  Clear filters
                </button>
              </CardContent>
            </Card>
          )}
        </section>
      )}
    </div>
  );
}
