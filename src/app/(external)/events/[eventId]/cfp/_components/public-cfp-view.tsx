"use client";

import { useMemo } from "react";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import {
  ArrowLeft,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  Edit3,
  Gift,
  Globe,
  Info,
  KeyRound,
  Layers,
  Lock,
  MapPin,
  Mic,
  Sparkles,
} from "lucide-react";

import { GoogleButton } from "@/app/(main)/auth/_components/social-auth/google-button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import type { CfpJoinedSubmission, CfpSubmissionStatus, CfpWindowState, EventCfpConfig } from "@/lib/cfp/types";
import { simpleMarkdownToHtml } from "@/lib/events/speaker-handbook";
import type { FirestoreEvent } from "@/lib/firestore/types";
import { cn, sanitizeHtml } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth/auth-provider";

import { PublicEventCfpVotingCard } from "../../_components/public-event-cfp-voting-card";
import { type CfpMemberPrefill, CfpSubmissionForm } from "./cfp-submission-form";

interface PublicCfpViewProps {
  event: Omit<FirestoreEvent, "vouchers" | "speaker_config" | "cfp_config">;
  config: Omit<EventCfpConfig, "late_invite_token_hash">;
  windowState: CfpWindowState;
  canSubmit: boolean;
  hasValidLateInvite: boolean;
  mySubmissions: CfpJoinedSubmission[];
  memberPrefill: CfpMemberPrefill | null;
  editSubmissionId?: string;
}

const RICH_HTML_CLASS =
  "break-words leading-relaxed text-muted-foreground [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 [&_b]:font-semibold [&_b]:text-foreground [&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_blockquote]:italic [&_em]:italic [&_h1]:mt-2 [&_h1]:mb-1 [&_h1]:font-bold [&_h1]:text-base [&_h1]:tracking-normal [&_h1]:text-foreground [&_h2]:mt-2 [&_h2]:mb-1 [&_h2]:font-semibold [&_h2]:text-sm [&_h2]:tracking-normal [&_h2]:text-foreground [&_h3]:mt-1.5 [&_h3]:mb-1 [&_h3]:font-semibold [&_h3]:text-xs [&_h3]:tracking-normal [&_h3]:text-foreground [&_h4]:mt-1 [&_h4]:mb-0.5 [&_h4]:font-semibold [&_h4]:text-xs [&_h4]:tracking-normal [&_h4]:text-foreground [&_hr]:my-2 [&_hr]:border-border [&_i]:italic [&_img]:max-w-full [&_li]:my-0.5 [&_ol]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1 [&_pre]:max-w-full [&_pre]:overflow-x-auto [&_s]:line-through [&_strong]:font-semibold [&_strong]:text-foreground [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_u]:underline [&_ul]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5";

function renderRichContent(raw?: string | null): string {
  const trimmed = raw?.trim();
  if (!trimmed) return "";
  // Support both Rich HTML (from HtmlEditText) and legacy Markdown
  const html = /<\/?[a-z][\s\S]*>/i.test(trimmed) ? trimmed : simpleMarkdownToHtml(trimmed);
  return sanitizeHtml(html);
}

function formatDisplayDate(iso?: string | null): string {
  if (!iso) return "TBA";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: iso.includes("T") ? "short" : undefined,
  }).format(new Date(parsed));
}

const STATUS_BADGE_MAP: Record<CfpSubmissionStatus, { label: string; className: string }> = {
  submitted: {
    label: "Submitted",
    className: "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  },
  under_review: {
    label: "Under Review",
    className: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  accepted: {
    label: "Accepted",
    className: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  waitlisted: {
    label: "Waitlisted",
    className: "border-purple-500/40 bg-purple-500/10 text-purple-700 dark:text-purple-300",
  },
  rejected: {
    label: "Not Selected",
    className: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  },
  withdrawn: {
    label: "Withdrawn",
    className: "border-border bg-muted text-muted-foreground",
  },
};

export function PublicCfpView({
  event,
  config,
  windowState,
  canSubmit,
  hasValidLateInvite,
  mySubmissions,
  memberPrefill,
  editSubmissionId,
}: PublicCfpViewProps) {
  const searchParams = useSearchParams();
  const inviteToken = searchParams.get("invite");
  const activeEditId = editSubmissionId || searchParams.get("edit") || "";

  const user = useAuthStore((s) => s.user);
  const isAuthLoading = useAuthStore((s) => s.isLoading);

  const eventId = String(event.id);
  const headline = config.headline?.trim() || `Call for Speakers — ${event.title}`;
  const bannerUrl = config.banner_override_url || event.banner_url || event.picture_url;

  const callbackUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (inviteToken) params.set("invite", inviteToken);
    if (activeEditId) params.set("edit", activeEditId);
    const qs = params.toString();
    return `/events/${eventId}/cfp${qs ? `?${qs}` : ""}`;
  }, [eventId, inviteToken, activeEditId]);

  const introHtml = useMemo(() => renderRichContent(config.intro_markdown), [config.intro_markdown]);
  const guidelinesHtml = useMemo(() => renderRichContent(config.guidelines_markdown), [config.guidelines_markdown]);
  const perksHtml = useMemo(() => renderRichContent(config.perks_markdown), [config.perks_markdown]);

  const keyDates = useMemo(() => {
    if (config.key_dates && config.key_dates.length > 0) {
      return config.key_dates;
    }
    const items: Array<{ label: string; date: string }> = [];
    if (config.open_at) items.push({ label: "CFP Opens", date: formatDisplayDate(config.open_at) });
    if (config.close_at) items.push({ label: "Submission Deadline", date: formatDisplayDate(config.close_at) });
    if (event.start_date) items.push({ label: "Event Date", date: formatDisplayDate(event.start_date) });
    return items;
  }, [config.key_dates, config.open_at, config.close_at, event.start_date]);

  const activeSubmissions = mySubmissions.filter((s) => s.status !== "withdrawn");
  const maxSubmissions = config.max_submissions_per_speaker || 3;
  const hasReachedMax = activeSubmissions.length >= maxSubmissions;

  const editingSubmission = useMemo(() => {
    if (!activeEditId) return null;
    const match = mySubmissions.find((s) => s.id === activeEditId);
    if (!match) return null;
    if (match.status !== "submitted" && match.status !== "under_review") return null;
    return match;
  }, [activeEditId, mySubmissions]);

  const venueLabel = event.is_virtual
    ? "Virtual Event"
    : [event.venue?.name, event.venue?.city].filter(Boolean).join(", ") || "Jakarta, Indonesia";

  // Disabled or Draft state
  if (windowState === "disabled" || windowState === "draft") {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6">
          <Button asChild variant="ghost" size="sm" className="gap-1.5 text-muted-foreground">
            <Link href={`/events/${eventId}`}>
              <ArrowLeft className="size-4" />
              Back to Event
            </Link>
          </Button>
        </div>
        <Card className="border-border/70 bg-card shadow-xs">
          <CardContent className="py-14">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Mic className="size-5" />
                </EmptyMedia>
                <EmptyTitle>Call for Speakers is not open</EmptyTitle>
                <EmptyDescription>
                  Call for Speakers for <span className="font-medium text-foreground">{event.title}</span> is currently
                  not accepting public submissions.
                </EmptyDescription>
              </EmptyHeader>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <Button asChild variant="outline">
                  <Link href={`/events/${eventId}`}>View Event Details</Link>
                </Button>
                <Button asChild variant="ghost">
                  <Link href="/dashboard/member/my-events#proposals">My Proposals</Link>
                </Button>
              </div>
            </Empty>
          </CardContent>
        </Card>
      </div>
    );
  }

  const infoSections = (
    <div className="space-y-4">
      {/* Key Dates Timeline */}
      {keyDates.length > 0 && (
        <Card className="border-border/70 bg-card shadow-2xs">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <CalendarClock className="size-4 text-primary" />
              Key Dates
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {keyDates.map((kd, idx) => (
              <div
                key={`${kd.label}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-border/50 bg-muted/20 px-3 py-2.5 text-xs"
              >
                <span className="min-w-0 break-words font-medium text-foreground">{kd.label}</span>
                <span className="text-right text-muted-foreground">{kd.date}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Tracks, Formats & Levels */}
      <Card className="border-border/70 bg-card shadow-2xs">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Layers className="size-4 text-primary" />
            Tracks &amp; Formats
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          {config.tracks.length > 0 && (
            <div className="space-y-1.5">
              <p className="font-medium text-muted-foreground uppercase tracking-wider text-[10px]">Tracks</p>
              <div className="flex flex-wrap gap-1.5">
                {config.tracks.map((track) => (
                  <Badge key={track} variant="secondary" className="max-w-full break-words font-normal whitespace-normal">
                    {track}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {config.formats.length > 0 && (
            <div className="space-y-1.5">
              <p className="font-medium text-muted-foreground uppercase tracking-wider text-[10px]">Session Formats</p>
              <div className="space-y-1.5">
                {config.formats.map((fmt) => (
                  <div
                    key={fmt.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/50 bg-muted/20 px-2.5 py-1.5"
                  >
                    <span className="min-w-0 break-words font-medium text-foreground">{fmt.label}</span>
                    <span className="shrink-0 text-muted-foreground">{fmt.duration_minutes}m</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {config.audience_levels.length > 0 && (
            <div className="space-y-1.5">
              <p className="font-medium text-muted-foreground uppercase tracking-wider text-[10px]">Audience Levels</p>
              <div className="flex flex-wrap gap-1.5">
                {config.audience_levels.map((lvl) => (
                  <Badge key={lvl} variant="outline" className="font-normal">
                    {lvl}
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Guidelines */}
      {guidelinesHtml && (
        <Card className="border-border/70 bg-card shadow-2xs">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Info className="size-4 text-primary" />
              Speaker Guidelines
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              className={`text-xs ${RICH_HTML_CLASS}`}
              // biome-ignore lint/security/noDangerouslySetInnerHtml: HTML sanitized via sanitizeHtml()
              dangerouslySetInnerHTML={{ __html: guidelinesHtml }}
            />
          </CardContent>
        </Card>
      )}

      {/* Speaker Perks */}
      {perksHtml && (
        <Card className="border-border/70 bg-card shadow-2xs">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Gift className="size-4 text-primary" />
              Speaker Perks
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              className={`text-xs ${RICH_HTML_CLASS}`}
              // biome-ignore lint/security/noDangerouslySetInnerHtml: HTML sanitized via sanitizeHtml()
              dangerouslySetInnerHTML={{ __html: perksHtml }}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 md:py-8 lg:px-8">
      {/* Top Navigation & Hero */}
      <div className="mb-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button asChild variant="ghost" size="sm" className="gap-1.5 text-muted-foreground">
            <Link href={`/events/${eventId}`}>
              <ArrowLeft className="size-4" />
              Back to Event Details
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <Link href="/dashboard/member/my-events#proposals">
              <Sparkles className="size-3.5" />
              My Proposals
            </Link>
          </Button>
        </div>

        {/* Hero Banner (2560 x 650 aspect ratio matching PublicEventHero) */}
        <div className="relative w-full overflow-hidden rounded-2xl border border-border/50 bg-card shadow-xs">
          {bannerUrl ? (
            <div className="relative aspect-[2560/650] w-full">
              <Image
                src={bannerUrl}
                alt={headline}
                fill
                priority
                sizes="(max-width: 768px) 100vw, 1200px"
                className="object-cover"
                unoptimized={!bannerUrl.includes("res.cloudinary.com")}
              />
            </div>
          ) : (
            <div className="flex aspect-[2560/650] min-h-40 w-full flex-col items-center justify-center bg-linear-to-br from-blue-500/10 via-primary/5 to-purple-500/10 p-6 text-center sm:min-h-0">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary sm:size-14">
                <Mic className="size-6 sm:size-7" />
              </div>
              <p className="mt-2 max-w-full break-words font-semibold text-foreground text-sm sm:text-base">{headline}</p>
            </div>
          )}
        </div>

        {/* Bound Event Meta Pills & Headline */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="gap-1.5 font-medium">
              <Calendar className="size-3 shrink-0" />
              {formatDisplayDate(event.start_date)}
            </Badge>
            <Badge variant="outline" className="max-w-full whitespace-normal text-left gap-1.5">
              {event.is_virtual ? <Globe className="size-3 shrink-0" /> : <MapPin className="size-3 shrink-0" />}
              {venueLabel}
            </Badge>
            {windowState === "invite_open" && hasValidLateInvite && (
              <Badge className="max-w-full whitespace-normal text-left gap-1.5 border-amber-500/40 bg-amber-500/15 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300">
                <KeyRound className="size-3 shrink-0" />
                Private Late-Submission Invite Active
              </Badge>
            )}
            {windowState === "open" && config.close_at && (
              <Badge className="gap-1.5 border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300">
                <Clock className="size-3 shrink-0" />
                Closes {formatDisplayDate(config.close_at)}
              </Badge>
            )}
          </div>

          <h1 className="break-words font-bold text-2xl tracking-tight sm:text-3xl">{headline}</h1>
          <p className="break-words text-muted-foreground text-sm">
            Hosted by <span className="font-medium text-foreground">GDG Jakarta</span> (Google Developer Group Jakarta)
            ·{" "}
            <Link href={`/events/${eventId}`} className="underline underline-offset-4 hover:text-foreground">
              {event.title}
            </Link>
          </p>

          {introHtml && (
            <div
              className={`max-w-3xl pt-1 text-sm ${RICH_HTML_CLASS} [&_h3]:text-sm`}
              // biome-ignore lint/security/noDangerouslySetInnerHtml: HTML sanitized via sanitizeHtml()
              dangerouslySetInnerHTML={{ __html: introHtml }}
            />
          )}
        </div>
      </div>

      {/* Main Content: Mobile Collapsible Guidelines + 2-Column Desktop Layout */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Mobile Collapsible Guidelines */}
        <div className="min-w-0 lg:hidden">
          <Accordion type="single" collapsible className="rounded-2xl border border-border/70 bg-card px-4">
            <AccordionItem value="guidelines" className="border-none">
              <AccordionTrigger className="py-3.5 font-semibold text-sm hover:no-underline">
                CFP Guidelines, Tracks &amp; Key Dates
              </AccordionTrigger>
              <AccordionContent className="pb-4">{infoSections}</AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>

        {/* Desktop Left Info Rail */}
        <aside className="hidden lg:col-span-4 lg:block">
          <div className="sticky top-6 space-y-4">{infoSections}</div>
        </aside>

        {/* Right Column: Status Banner + Auth Gate / Form */}
        <main className="min-w-0 space-y-6 lg:col-span-8">
          <PublicEventCfpVotingCard eventId={eventId} cfpConfig={config} showSchedule={false} />

          {/* Status Banner */}
          {windowState === "upcoming" && (
            <Card className="border-blue-500/30 bg-blue-500/5">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base text-blue-700 dark:text-blue-300">
                  <Clock className="size-4 shrink-0" />
                  Call for Speakers Opens Soon
                </CardTitle>
                <CardDescription>
                  Submissions will open on{" "}
                  <span className="font-medium text-foreground">{formatDisplayDate(config.open_at)}</span>. Bookmark
                  this page and check back then!
                </CardDescription>
              </CardHeader>
            </Card>
          )}

          {windowState === "closed" && (
            <Card className="border-rose-500/30 bg-rose-500/5">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base text-rose-700 dark:text-rose-300">
                  <Lock className="size-4 shrink-0" />
                  Call for Speakers is Closed
                </CardTitle>
                <CardDescription>
                  The submission window for {event.title} has closed. If you already submitted a proposal, you can track
                  its review status in your dashboard.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button asChild variant="outline" size="sm">
                  <Link href="/dashboard/member/my-events#proposals">Go to My Proposals</Link>
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Auth Loading Shimmer */}
          {isAuthLoading && (
            <div className="space-y-4 rounded-2xl border border-border/60 bg-card p-6" aria-busy="true">
              <Skeleton className="h-6 w-48 max-w-full" />
              <Skeleton className="h-4 w-72 max-w-full" />
              <Skeleton className="h-11 w-56 max-w-full rounded-lg" />
            </div>
          )}

          {/* Google Sign-In Gate */}
          {!isAuthLoading && !user && canSubmit && (
            <Card className="border-border/70 bg-card shadow-xs">
              <CardHeader>
                <CardTitle className="text-lg">Sign in to Submit Your Proposal</CardTitle>
                <CardDescription>
                  Use your Google account to submit, edit, and track your talk proposals with GDG Jakarta. Your member
                  profile will be pre-filled automatically.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <GoogleButton callbackUrl={callbackUrl} className="w-full sm:w-auto" />
                <p className="text-muted-foreground text-xs">
                  You will be returned directly to this Call for Speakers page after signing in.
                </p>
              </CardContent>
            </Card>
          )}

          {/* Existing Proposals Summary for this Event */}
          {!isAuthLoading && user && mySubmissions.length > 0 && (
            <Card className="border-border/70 bg-card shadow-2xs">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base">Your Proposals for This Event</CardTitle>
                  <Badge variant="outline" className="text-xs">
                    {activeSubmissions.length} / {maxSubmissions} active
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {mySubmissions.map((sub) => {
                  const statusMeta = STATUS_BADGE_MAP[sub.status] ?? STATUS_BADGE_MAP.submitted;
                  const canEditThis = canSubmit && (sub.status === "submitted" || sub.status === "under_review");
                  const isCurrentlyEditing = editingSubmission?.id === sub.id;

                  return (
                    <div
                      key={sub.id}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5",
                        isCurrentlyEditing ? "border-primary bg-primary/5" : "border-border/60 bg-muted/20",
                      )}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="truncate font-medium text-sm">{sub.title}</p>
                        <div className="flex flex-wrap items-center gap-2 text-muted-foreground text-xs">
                          <span>{sub.track}</span>
                          <span>·</span>
                          <span>{sub.format}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className={cn("text-[11px]", statusMeta.className)}>
                          {statusMeta.label}
                        </Badge>
                        {canEditThis && !isCurrentlyEditing && (
                          <Button asChild variant="outline" size="sm" className="h-7 gap-1 text-xs">
                            <Link
                              href={`/events/${eventId}/cfp?edit=${sub.id}${inviteToken ? `&invite=${encodeURIComponent(inviteToken)}` : ""}`}
                            >
                              <Edit3 className="size-3" />
                              Edit
                            </Link>
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}

          {/* Submission or Edit Form */}
          {!isAuthLoading && user && canSubmit && (
            <>
              {editingSubmission ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="min-w-0 break-words text-muted-foreground text-xs">
                      Editing proposal: <span className="font-medium text-foreground">{editingSubmission.title}</span>
                    </p>
                    <Button asChild variant="ghost" size="sm" className="h-7 shrink-0 text-xs">
                      <Link
                        href={`/events/${eventId}/cfp${inviteToken ? `?invite=${encodeURIComponent(inviteToken)}` : ""}`}
                      >
                        Cancel Edit
                      </Link>
                    </Button>
                  </div>
                  <CfpSubmissionForm
                    key={editingSubmission.id}
                    eventId={eventId}
                    eventTitle={event.title}
                    config={config}
                    inviteToken={inviteToken}
                    memberPrefill={memberPrefill}
                    initialSubmission={editingSubmission}
                    canSubmitAnother={!hasReachedMax}
                  />
                </div>
              ) : hasReachedMax ? (
                <Card className="border-amber-500/30 bg-amber-500/5">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <CheckCircle2 className="size-4 text-emerald-600" />
                      Maximum Proposals Reached ({activeSubmissions.length} / {maxSubmissions})
                    </CardTitle>
                    <CardDescription>
                      You have already submitted the maximum number of active proposals allowed for this event. You can
                      edit an existing pending proposal above or manage all your proposals in your dashboard.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Button asChild variant="outline" size="sm">
                      <Link href="/dashboard/member/my-events#proposals">Manage My Proposals</Link>
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                <CfpSubmissionForm
                  eventId={eventId}
                  eventTitle={event.title}
                  config={config}
                  inviteToken={inviteToken}
                  memberPrefill={memberPrefill}
                  canSubmitAnother={activeSubmissions.length + 1 < maxSubmissions}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
