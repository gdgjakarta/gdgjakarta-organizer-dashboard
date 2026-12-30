"use client";

import { useMemo, useState } from "react";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

import {
  ArrowLeft,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  Edit3,
  Gift,
  HandHeart,
  Info,
  KeyRound,
  Loader2,
  Lock,
  MapPin,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { GoogleButton } from "@/app/(main)/auth/_components/social-auth/google-button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { simpleMarkdownToHtml } from "@/lib/events/speaker-handbook";
import type { FirestoreEvent } from "@/lib/firestore/types";
import { cn, sanitizeHtml } from "@/lib/utils";
import type {
  EventVolunteerConfig,
  VolunteerApplication,
  VolunteerApplicationStatus,
  VolunteerWindowState,
} from "@/lib/volunteers/types";
import { canApplicantEditApplication, resolveVolunteerEffectiveRole } from "@/lib/volunteers/validation";
import { type VolunteerMemberPrefill, withdrawOwnVolunteerApplicationAction } from "@/server/volunteer-actions";
import { useAuthStore } from "@/stores/auth/auth-provider";

import { VolunteerApplicationForm } from "./volunteer-application-form";

interface PublicVolunteerViewProps {
  event: Pick<
    FirestoreEvent,
    "id" | "title" | "start_date" | "end_date" | "banner_url" | "picture_url" | "venue" | "status"
  >;
  config: Omit<EventVolunteerConfig, "late_invite_token_hash">;
  windowState: VolunteerWindowState;
  canSubmit: boolean;
  hasValidLateInvite: boolean;
  existingApplication: VolunteerApplication | null;
  memberPrefill?: VolunteerMemberPrefill | null;
}

const STATUS_BADGE_MAP: Record<VolunteerApplicationStatus, { label: string; className: string }> = {
  submitted: {
    label: "Submitted",
    className: "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  },
  shortlisted: {
    label: "Shortlisted",
    className: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  approved: {
    label: "Approved",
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
  cancelled: {
    label: "Cancelled",
    className: "border-border bg-muted text-muted-foreground",
  },
  withdrawn: {
    label: "Withdrawn",
    className: "border-border bg-muted text-muted-foreground",
  },
};

const RICH_HTML_CLASS =
  "break-words leading-relaxed text-muted-foreground [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 [&_b]:font-semibold [&_b]:text-foreground [&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_blockquote]:italic [&_em]:italic [&_h1]:mt-2 [&_h1]:mb-1 [&_h1]:font-bold [&_h1]:text-base [&_h1]:text-foreground [&_h2]:mt-2 [&_h2]:mb-1 [&_h2]:font-semibold [&_h2]:text-sm [&_h2]:text-foreground [&_h3]:mt-1.5 [&_h3]:mb-1 [&_h3]:font-semibold [&_h3]:text-foreground [&_hr]:my-2 [&_hr]:border-border [&_i]:italic [&_img]:max-w-full [&_li]:my-0.5 [&_ol]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1 [&_pre]:max-w-full [&_pre]:overflow-x-auto [&_s]:line-through [&_strong]:font-semibold [&_strong]:text-foreground [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_u]:underline [&_ul]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5";

function renderRichContent(raw?: string | null): string {
  const trimmed = raw?.trim();
  if (!trimmed) return "";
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

export function PublicVolunteerView({
  event,
  config,
  windowState,
  canSubmit,
  hasValidLateInvite,
  existingApplication,
  memberPrefill,
}: PublicVolunteerViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const inviteToken = searchParams.get("invite");

  const user = useAuthStore((s) => s.user);
  const isAuthLoading = useAuthStore((s) => s.isLoading);

  const [isEditingOpen, setIsEditingOpen] = useState(false);
  const [withdrawConfirmOpen, setWithdrawConfirmOpen] = useState(false);
  const [isWithdrawing, setIsWithdrawing] = useState(false);

  const eventId = String(event.id);
  const headline = config.headline?.trim() || `Call for Volunteers — ${event.title}`;
  const bannerUrl = event.banner_url || event.picture_url;

  const callbackUrl = useMemo(() => {
    const qs = inviteToken ? `?invite=${encodeURIComponent(inviteToken)}` : "";
    return `/events/${eventId}/volunteer${qs}`;
  }, [eventId, inviteToken]);

  const introHtml = useMemo(() => renderRichContent(config.intro_markdown), [config.intro_markdown]);
  const guidelinesHtml = useMemo(() => renderRichContent(config.guidelines_markdown), [config.guidelines_markdown]);
  const perksHtml = useMemo(() => renderRichContent(config.perks_markdown), [config.perks_markdown]);

  const keyDates = useMemo(() => {
    const items: Array<{ label: string; date: string }> = [];
    if (config.open_at) items.push({ label: "Applications Open", date: formatDisplayDate(config.open_at) });
    if (config.close_at) items.push({ label: "Application Deadline", date: formatDisplayDate(config.close_at) });
    if (event.start_date) items.push({ label: "Event Date", date: formatDisplayDate(event.start_date) });
    return items;
  }, [config.open_at, config.close_at, event.start_date]);

  const venueLabel = [event.venue?.name, event.venue?.city].filter(Boolean).join(", ") || "Jakarta, Indonesia";

  const canEditExisting = existingApplication
    ? canApplicantEditApplication(
        existingApplication.status,
        canSubmit,
        existingApplication.late_invite_used || hasValidLateInvite,
      )
    : false;

  const isWithdrawnOrCancelled =
    existingApplication?.status === "withdrawn" || existingApplication?.status === "cancelled";

  const canWithdraw =
    Boolean(existingApplication) && !isWithdrawnOrCancelled && existingApplication?.status !== "rejected";

  const handleConfirmWithdraw = async () => {
    setIsWithdrawing(true);
    try {
      const res = await withdrawOwnVolunteerApplicationAction(eventId);
      if (!res.success) {
        toast.error(res.error || "Failed to withdraw volunteer application.");
        return;
      }
      toast.success("Your volunteer application has been withdrawn.");
      setWithdrawConfirmOpen(false);
      setIsEditingOpen(false);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to withdraw volunteer application.");
    } finally {
      setIsWithdrawing(false);
    }
  };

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
                  <HandHeart className="size-5" />
                </EmptyMedia>
                <EmptyTitle>Call for Volunteers is not open</EmptyTitle>
                <EmptyDescription>
                  Volunteer applications for <span className="font-medium text-foreground">{event.title}</span> are
                  currently not accepting public submissions.
                </EmptyDescription>
              </EmptyHeader>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <Button asChild variant="outline">
                  <Link href={`/events/${eventId}`}>View Event Details</Link>
                </Button>
                <Button asChild variant="ghost">
                  <Link href="/dashboard/member/my-events#volunteers">My Volunteer Applications</Link>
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
      {/* Key Dates */}
      {keyDates.length > 0 && (
        <Card className="border-border/70 bg-card shadow-2xs">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <CalendarClock className="size-4 text-primary" />
              Key Dates
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {keyDates.map((kd) => (
              <div
                key={kd.label}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-border/50 bg-muted/20 px-3 py-2 text-xs"
              >
                <span className="min-w-0 break-words font-medium text-foreground">{kd.label}</span>
                <span className="text-right text-muted-foreground">{kd.date}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Open Roles */}
      {config.roles.length > 0 && (
        <Card className="border-border/70 bg-card shadow-2xs">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Users className="size-4 shrink-0 text-primary" />
              Volunteer Crew Roles ({config.roles.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {config.roles.map((role) => (
              <div key={role.id} className="space-y-1 rounded-xl border border-border/50 bg-muted/20 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 break-words font-semibold text-foreground">{role.name}</span>
                  {typeof role.quota === "number" && role.quota > 0 && (
                    <Badge variant="outline" className="shrink-0 text-[10px] font-normal">
                      {role.quota} slots
                    </Badge>
                  )}
                </div>
                {role.description && (
                  <p className="break-words text-muted-foreground leading-relaxed">{role.description}</p>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Guidelines */}
      {guidelinesHtml && (
        <Card className="border-border/70 bg-card shadow-2xs">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Info className="size-4 text-primary" />
              Volunteer Guidelines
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

      {/* Perks */}
      {perksHtml && (
        <Card className="border-border/70 bg-card shadow-2xs">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Gift className="size-4 text-primary" />
              Volunteer Perks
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

  const effectiveRole = existingApplication ? resolveVolunteerEffectiveRole(existingApplication, config.roles) : null;
  const existingStatusMeta = existingApplication
    ? (STATUS_BADGE_MAP[existingApplication.status] ?? STATUS_BADGE_MAP.submitted)
    : null;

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
            <Link href="/dashboard/member/my-events#volunteers">
              <Sparkles className="size-3.5" />
              My Volunteer Applications
            </Link>
          </Button>
        </div>

        {/* Hero Banner */}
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
            <div className="flex aspect-[2560/650] min-h-40 w-full flex-col items-center justify-center bg-linear-to-br from-emerald-500/10 via-primary/5 to-blue-500/10 p-6 text-center sm:min-h-0">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary sm:size-14">
                <HandHeart className="size-6 sm:size-7" />
              </div>
              <p className="mt-2 max-w-full break-words font-semibold text-foreground text-sm sm:text-base">{headline}</p>
            </div>
          )}
        </div>

        {/* Event Meta Pills & Headline */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="gap-1.5 font-medium">
              <Calendar className="size-3 shrink-0" />
              {formatDisplayDate(event.start_date)}
            </Badge>
            <Badge variant="outline" className="max-w-full whitespace-normal text-left gap-1.5">
              <MapPin className="size-3 shrink-0" />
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
              className={`max-w-3xl pt-1 text-sm ${RICH_HTML_CLASS}`}
              // biome-ignore lint/security/noDangerouslySetInnerHtml: HTML sanitized via sanitizeHtml()
              dangerouslySetInnerHTML={{ __html: introHtml }}
            />
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Mobile Collapsible Info */}
        <div className="min-w-0 lg:hidden">
          <Accordion type="single" collapsible className="rounded-2xl border border-border/70 bg-card px-4">
            <AccordionItem value="volunteer-info" className="border-none">
              <AccordionTrigger className="py-3.5 font-semibold text-sm hover:no-underline">
                Crew Roles, Guidelines &amp; Key Dates
              </AccordionTrigger>
              <AccordionContent className="pb-4">{infoSections}</AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>

        {/* Desktop Left Rail */}
        <aside className="hidden lg:col-span-4 lg:block">
          <div className="sticky top-6 space-y-4">{infoSections}</div>
        </aside>

        {/* Right Column */}
        <main className="min-w-0 space-y-6 lg:col-span-8">
          {/* Window Upcoming / Closed Banners */}
          {windowState === "upcoming" && (
            <Card className="border-blue-500/30 bg-blue-500/5">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base text-blue-700 dark:text-blue-300">
                  <Clock className="size-4 shrink-0" />
                  Call for Volunteers Opens Soon
                </CardTitle>
                <CardDescription>
                  Volunteer applications will open on{" "}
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
                  Call for Volunteers is Closed
                </CardTitle>
                <CardDescription>
                  The volunteer application window for {event.title} has closed. If you already applied, sign in to
                  check your application status.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button asChild variant="outline" size="sm">
                  <Link href="/dashboard/member/my-events#volunteers">Go to My Volunteer Applications</Link>
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Auth Loading Shimmer */}
          {isAuthLoading && (
            <div
              role="status"
              className="space-y-4 rounded-2xl border border-border/60 bg-card p-6"
              aria-busy="true"
              aria-label="Checking authentication status"
            >
              <Skeleton className="h-6 w-48 max-w-full" />
              <Skeleton className="h-4 w-72 max-w-full" />
              <Skeleton className="h-11 w-56 max-w-full rounded-lg" />
            </div>
          )}

          {/* Google Sign-In Gate */}
          {!isAuthLoading && !user && (
            <Card className="border-border/70 bg-card shadow-xs">
              <CardHeader>
                <CardTitle className="text-lg">
                  {canSubmit ? "Sign in to Apply as a Volunteer" : "Sign in to View Your Application Status"}
                </CardTitle>
                <CardDescription>
                  Use your Google account to apply, update your preferences, and track your volunteer selection status
                  with GDG Jakarta.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <GoogleButton callbackUrl={callbackUrl} className="w-full sm:w-auto" />
                <p className="text-muted-foreground text-xs">
                  You will be returned directly to this Call for Volunteers page after signing in.
                </p>
              </CardContent>
            </Card>
          )}

          {/* Existing Application Status Banner */}
          {!isAuthLoading && user && existingApplication && existingStatusMeta && (
            <Card className="border-border/70 bg-card shadow-xs">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base">Your Volunteer Application Status</CardTitle>
                  <Badge variant="outline" className={cn("text-xs", existingStatusMeta.className)}>
                    {existingStatusMeta.label}
                  </Badge>
                </div>
                <CardDescription>Submitted on {formatDisplayDate(existingApplication.created_at)}</CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="min-w-0 rounded-xl border border-border/60 bg-muted/20 p-3">
                    <p className="text-[11px] text-muted-foreground uppercase tracking-wider">Primary Role Choice</p>
                    <p className="mt-0.5 break-words font-medium text-sm">{existingApplication.primary_role_name}</p>
                    {existingApplication.secondary_role_name && (
                      <p className="mt-1 break-words text-muted-foreground text-xs">
                        Backup: {existingApplication.secondary_role_name}
                      </p>
                    )}
                  </div>

                  {effectiveRole && (
                    <div
                      className={cn(
                        "min-w-0 rounded-xl border p-3",
                        existingApplication.assigned_role_id
                          ? "border-emerald-500/30 bg-emerald-500/5"
                          : "border-border/60 bg-muted/20",
                      )}
                    >
                      <p className="text-[11px] text-muted-foreground uppercase tracking-wider">
                        {existingApplication.assigned_role_id ? "Assigned Crew Role" : "Current Role"}
                      </p>
                      <p className="mt-0.5 break-words font-semibold text-sm">{effectiveRole.roleName}</p>
                    </div>
                  )}
                </div>

                {existingApplication.status === "approved" && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3.5 py-2.5 text-emerald-700 text-xs dark:text-emerald-300">
                    <p className="flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="size-4 shrink-0" />
                      Congratulations! You have been selected as a GDG Jakarta volunteer. Check your email for the crew
                      WhatsApp group invite and briefing details.
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 border-border/50 border-t pt-3">
                  {canWithdraw && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setWithdrawConfirmOpen(true)}
                      className="gap-1.5 text-destructive text-xs hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                      Withdraw Application
                    </Button>
                  )}

                  {canEditExisting && (
                    <Button
                      type="button"
                      variant={isEditingOpen ? "secondary" : "outline"}
                      size="sm"
                      onClick={() => setIsEditingOpen((prev) => !prev)}
                      className="gap-1.5 text-xs"
                    >
                      <Edit3 className="size-3.5" />
                      {isEditingOpen ? "Hide Edit Form" : "Edit Application"}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Application / Edit Form */}
          {!isAuthLoading &&
            user &&
            ((!existingApplication && canSubmit) ||
              (isWithdrawnOrCancelled && canSubmit) ||
              (canEditExisting && isEditingOpen)) && (
              <VolunteerApplicationForm
                key={existingApplication?.id || "new"}
                eventId={eventId}
                eventTitle={event.title}
                config={config}
                inviteToken={inviteToken}
                existingApplication={isWithdrawnOrCancelled ? null : existingApplication}
                memberPrefill={memberPrefill}
                onSuccess={() => setIsEditingOpen(false)}
              />
            )}
        </main>
      </div>

      <AlertDialog
        open={withdrawConfirmOpen}
        onOpenChange={(open) => {
          if (!open && !isWithdrawing) setWithdrawConfirmOpen(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Withdraw Volunteer Application?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to withdraw your volunteer application for{" "}
              <span className="font-medium text-foreground">{event.title}</span>? You can re-apply later if the
              application window is still open.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isWithdrawing}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmWithdraw();
              }}
              disabled={isWithdrawing}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isWithdrawing && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
              Withdraw Application
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
