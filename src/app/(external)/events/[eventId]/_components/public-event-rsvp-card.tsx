"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import Image from "next/image";
import { useSearchParams } from "next/navigation";

import {
  Camera,
  Check,
  ChevronDown,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  KeyRound,
  Link2,
  Share2,
  Sparkles,
  Users,
  Video,
} from "lucide-react";
import { toast } from "sonner";

import googleFavicon from "@/app/Google_Favicon.webp";
import { EventRegistrationModal } from "@/components/event-registration-modal";
import { AttendanceCertificateActions } from "@/components/events/attendance-certificate-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getBevyLiveEventUrl } from "@/config/remote-config-utils";
import type { BevyEvent } from "@/lib/bevy/types";
import { parsePhotoAlbum } from "@/lib/events/media-utils";
import { getRegistrationWindowStatus } from "@/lib/events/registration-defaults";
import { ensureEventTickets } from "@/lib/events/ticket-templates";
import type { FirestoreEvent, FirestoreRegistration } from "@/lib/firestore/types";
import { cn } from "@/lib/utils";
import { getPublicEventShortLinksAction } from "@/server/shortio-actions";
import { useAuthStore } from "@/stores/auth/auth-provider";

interface PublicEventRsvpCardProps {
  event: BevyEvent;
  firestoreEvent?: FirestoreEvent | null;
  existingRegistration?: FirestoreRegistration | null;
  isCheckingRegistration?: boolean;
  onSelectTab?: (tab: string) => void;
  /** Server-verified registration late-invite token (unlocks Draft / Upcoming / Closed windows). */
  lateInviteToken?: string;
}

function isEventPast(event: BevyEvent): boolean {
  if (event.status === "Completed") return true;
  const targetDate = event.end_date;
  if (!targetDate) return false;
  try {
    return new Date(targetDate).getTime() < Date.now();
  } catch {
    return false;
  }
}

export function PublicEventRsvpCard({
  event,
  firestoreEvent,
  existingRegistration,
  isCheckingRegistration = false,
  onSelectTab,
  lateInviteToken,
}: PublicEventRsvpCardProps) {
  const user = useAuthStore((s) => s.user);
  const [copiedType, setCopiedType] = useState<"short" | "full" | "bevy" | null>(null);
  const [liveShortLink, setLiveShortLink] = useState<{ shortURL: string; path: string } | null>(() => {
    const shortURL = firestoreEvent?.live_short_url ?? firestoreEvent?.short_url;
    if (shortURL) {
      const path = firestoreEvent?.live_short_path ?? shortURL.split("/").filter(Boolean).pop() ?? "";
      return { shortURL, path };
    }
    return null;
  });
  const [bevyShortLink, setBevyShortLink] = useState<{ shortURL: string; path: string } | null>(() => {
    const shortURL = firestoreEvent?.bevy_short_url;
    if (shortURL) {
      const path = firestoreEvent?.bevy_short_path ?? shortURL.split("/").filter(Boolean).pop() ?? "";
      return { shortURL, path };
    }
    return null;
  });

  useEffect(() => {
    const shortURL = firestoreEvent?.live_short_url ?? firestoreEvent?.short_url;
    if (shortURL) {
      const path = firestoreEvent?.live_short_path ?? shortURL.split("/").filter(Boolean).pop() ?? "";
      setLiveShortLink({ shortURL, path });
    }
    if (firestoreEvent?.bevy_short_url) {
      const bevyURL = firestoreEvent.bevy_short_url;
      const path = firestoreEvent.bevy_short_path ?? bevyURL.split("/").filter(Boolean).pop() ?? "";
      setBevyShortLink({ shortURL: bevyURL, path });
    }
  }, [firestoreEvent]);

  const [currentRegistration, setCurrentRegistration] = useState<FirestoreRegistration | null | undefined>(
    existingRegistration,
  );

  useEffect(() => {
    setCurrentRegistration(existingRegistration);
  }, [existingRegistration]);

  const isPast = isEventPast(event);
  const searchParams = useSearchParams();
  const voucherCodeFromUrl = searchParams.get("voucher")?.trim() || "";
  const [isRegistrationModalOpen, setIsRegistrationModalOpen] = useState(false);
  const hasAutoOpenedRef = useRef(false);

  useEffect(() => {
    if (voucherCodeFromUrl && !hasAutoOpenedRef.current && !isCheckingRegistration && !currentRegistration && !isPast) {
      hasAutoOpenedRef.current = true;
      setIsRegistrationModalOpen(true);
    }
  }, [voucherCodeFromUrl, isCheckingRegistration, currentRegistration, isPast]);
  const liveBevyUrl = getBevyLiveEventUrl(event);
  const highlightVideoUrl = event.video_url ?? event.highlight_video_url ?? firestoreEvent?.highlight_video_url;
  const photoAlbumUrl = firestoreEvent?.photo_album_url ?? event.photo_album_url;
  const parsedAlbum = parsePhotoAlbum(photoAlbumUrl);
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

  // Map to FirestoreEvent compatible structure for EventRegistrationModal
  const registrationEvent: FirestoreEvent = useMemo(
    () => ({
      id: String(event.id),
      title: event.title,
      description: event.description,
      description_short: event.description_short,
      status: (event.status as FirestoreEvent["status"]) ?? "Published",
      start_date: event.start_date,
      end_date: event.end_date,
      picture_url: event.cropped_picture_url ?? event.picture?.url,
      banner_url: event.cropped_banner_url ?? event.banner?.url,
      event_type_title: event.event_type_title,
      audience_type: event.audience_type ?? "IN_PERSON",
      is_virtual: Boolean(event.is_virtual_event),
      venue: event.venue_name
        ? {
            name: event.venue_name,
            address: event.venue_address,
            city: event.venue_city,
          }
        : undefined,
      url: event.url,
      static_url: event.static_url,
      tags: event.tags,
      requires_approval: Boolean(firestoreEvent?.requires_approval),
      curation_mode: Boolean(firestoreEvent?.curation_mode),
      max_attendees: firestoreEvent?.max_attendees ?? event.total_capacity,
      total_registrations: firestoreEvent?.total_registrations ?? event.total_attendees ?? 0,
      total_approved: firestoreEvent?.total_approved ?? event.total_attendees ?? 0,
      total_checked_in: firestoreEvent?.total_checked_in ?? event.checkin_count ?? 0,
      custom_questions: firestoreEvent?.custom_questions,
      sessions: firestoreEvent?.sessions,
      tickets: ensureEventTickets(firestoreEvent?.tickets),
      max_tickets_per_person: firestoreEvent?.max_tickets_per_person,
      merchandise: firestoreEvent?.merchandise,
      max_merchandise_per_person: firestoreEvent?.max_merchandise_per_person,
      merchandise_refund_delivery_enabled: firestoreEvent?.merchandise_refund_delivery_enabled,
      merchandise_delivery_fee: firestoreEvent?.merchandise_delivery_fee,
      vouchers: firestoreEvent?.vouchers,
      bundles: firestoreEvent?.bundles,
      registration_status: firestoreEvent?.registration_status ?? "Closed",
      registration_start_date: firestoreEvent?.registration_start_date,
      registration_end_date: firestoreEvent?.registration_end_date,
      is_hidden: event.is_hidden,
      is_test: event.is_test,
      created_at: firestoreEvent?.created_at ?? event.start_date ?? new Date().toISOString(),
      updated_at: firestoreEvent?.updated_at ?? new Date().toISOString(),
    }),
    [event, firestoreEvent],
  );

  useEffect(() => {
    let isMounted = true;
    async function loadShortLinks() {
      try {
        const origin = typeof window !== "undefined" ? window.location.origin : "https://gdgjakarta.org";
        const liveUrl = `${origin}/events/${event.id}`;
        const res = await getPublicEventShortLinksAction({
          eventId: String(event.id),
          liveUrl,
          bevyUrl: liveBevyUrl || undefined,
        });
        if (isMounted && res.success && res.data) {
          if (res.data.liveShortLink) {
            setLiveShortLink({
              shortURL: res.data.liveShortLink.shortURL,
              path: res.data.liveShortLink.path,
            });
          }
          if (res.data.bevyShortLink) {
            setBevyShortLink({
              shortURL: res.data.bevyShortLink.shortURL,
              path: res.data.bevyShortLink.path,
            });
          }
        }
      } catch (err) {
        console.warn("[PublicEventRsvpCard] Error loading short links:", err);
      }
    }
    void loadShortLinks();
    return () => {
      isMounted = false;
    };
  }, [event.id, liveBevyUrl]);

  const handleCopyLink = (type: "short" | "full" | "bevy" = "full") => {
    if (typeof window === "undefined") return;

    let textToCopy = `${window.location.origin}/events/${event.id}`; // never leak a ?invite= token
    let label = "Event link copied to clipboard";

    if (type === "short" && liveShortLink) {
      textToCopy = liveShortLink.shortURL;
      label = `Short link copied: ${liveShortLink.shortURL}`;
    } else if (type === "bevy" && bevyShortLink) {
      textToCopy = bevyShortLink.shortURL;
      label = `Bevy short link copied: ${bevyShortLink.shortURL}`;
    }

    void navigator.clipboard.writeText(textToCopy);
    setCopiedType(type);
    toast.success(label);
    setTimeout(() => setCopiedType(null), 2000);
  };

  let copyButtonLabel = "Copy Event Link";
  if (copiedType === "short") {
    copyButtonLabel = "Short Link Copied!";
  } else if (copiedType) {
    copyButtonLabel = "Event Link Copied!";
  }

  const hasValidLateInvite = Boolean(lateInviteToken);
  const windowStatus = getRegistrationWindowStatus(registrationEvent, { hasValidLateInvite });
  const isInviteUnlocked =
    hasValidLateInvite && getRegistrationWindowStatus(registrationEvent).status !== windowStatus.status;

  let registrationBadgeLabel = windowStatus.badgeLabel;
  if (windowStatus.isWaitlist) {
    registrationBadgeLabel = "Waitlist Open";
  } else if (windowStatus.isOpen) {
    registrationBadgeLabel = registrationEvent.requires_approval ? "Approval Required" : "Open for RSVPs";
  }

  let badgeColorClass = "text-xs";
  if (windowStatus.isWaitlist) {
    badgeColorClass = "border-blue-500/30 bg-blue-500/10 text-blue-600 text-xs dark:text-blue-400";
  } else if (windowStatus.isOpen) {
    badgeColorClass = "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 text-xs dark:text-emerald-400";
  } else if (windowStatus.status === "draft") {
    badgeColorClass =
      "border border-dashed border-amber-500/40 bg-amber-500/10 text-amber-700 text-xs dark:text-amber-300";
  } else if (windowStatus.status === "upcoming") {
    badgeColorClass = "border border-blue-500/40 bg-blue-500/10 text-blue-700 text-xs dark:text-blue-300";
  }

  let registrationDescription = "Reserve your spot today to receive updates and access.";
  if (isPast || windowStatus.status === "completed") {
    registrationDescription = "This event has already ended. Registrations are closed.";
  } else if (windowStatus.isWaitlist) {
    registrationDescription =
      "This event has reached full capacity. Direct registration is closed, but you can still join the waitlist.";
  } else if (windowStatus.status === "draft") {
    registrationDescription = "Registration has not opened yet. Check back soon for announcements.";
  } else if (windowStatus.status === "upcoming") {
    registrationDescription = `Registration opens on ${windowStatus.opensAt ? new Date(windowStatus.opensAt).toLocaleDateString() : "soon"}.`;
  } else if (windowStatus.status === "ended") {
    registrationDescription = "Registration is closed for this event.";
  } else if (isInviteUnlocked) {
    registrationDescription = "You were invited to register after the regular registration window.";
  } else if (
    registrationEvent.requires_approval ||
    (registrationEvent as unknown as Record<string, unknown>).curation_mode
  ) {
    registrationDescription =
      "This event is in curation mode. Submissions are marked as Pending Review until approved by organizers.";
  }

  const isRegCanceled = Boolean(
    currentRegistration &&
      (currentRegistration.status?.toLowerCase() === "canceled" ||
        currentRegistration.status?.toLowerCase() === "cancelled" ||
        currentRegistration.refund_request?.status === "refund_completed"),
  );
  const isRegisteredUser = Boolean(currentRegistration && !isRegCanceled);

  const regStatusLower = currentRegistration?.status?.toLowerCase() ?? "";
  const isPaid = regStatusLower === "paid_and_registered";
  const isApproved =
    regStatusLower === "approved" || regStatusLower === "registered" || regStatusLower === "attended" || isPaid;
  const isPendingReview = regStatusLower === "pending";
  const isWaitingPayment =
    regStatusLower === "waiting_for_payment" ||
    (currentRegistration?.payment_status === "unpaid" && Boolean(currentRegistration?.payment_url));
  const isWaitlisted = regStatusLower === "waitlisted";

  let registrationStatusLabel = "Registered";
  if (isPaid) {
    registrationStatusLabel = "Paid & Registered";
  } else if (isApproved) {
    registrationStatusLabel = registrationEvent.requires_approval ? "Registered (Approved)" : "Registered";
  } else if (isWaitlisted) {
    registrationStatusLabel = "Waitlisted";
  } else if (isWaitingPayment) {
    registrationStatusLabel = "Waiting for Payment";
  } else if (isPendingReview) {
    registrationStatusLabel = "Pending Review";
  }

  return (
    <>
      {/* ── DESKTOP STICKY SIDEBAR CARD ───────────────────────────── */}
      <Card className="sticky top-20 hidden border-border/60 bg-card/95 p-5 shadow-sm backdrop-blur-md lg:block">
        <CardContent className="space-y-4 p-0">
          {/* Event Thumbnail (recommended Bevy size: 1080 x 1080 pixels) */}
          {thumbnailImageUrl ? (
            <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-border/50 bg-muted/20 shadow-2xs">
              <Image
                src={thumbnailImageUrl}
                alt={event.title}
                fill
                priority
                loading="eager"
                sizes="(max-width: 1024px) 100vw, 400px"
                className="size-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                unoptimized={!thumbnailImageUrl.includes("res.cloudinary.com")}
              />
            </div>
          ) : null}

          <div className="space-y-1 border-border/50 border-b pb-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-muted-foreground text-xs uppercase tracking-wider">
                Registration Status
              </span>
              <Badge variant={windowStatus.isOpen ? "outline" : "secondary"} className={badgeColorClass}>
                {registrationBadgeLabel}
              </Badge>
            </div>
            <p className="text-muted-foreground text-xs">{registrationDescription}</p>
            {isInviteUnlocked && (
              <Badge
                variant="outline"
                className="gap-1 border-amber-500/40 bg-amber-500/10 text-amber-700 text-xs dark:text-amber-300"
              >
                <KeyRound className="size-3" aria-hidden="true" />
                Invited Late Registration
              </Badge>
            )}
          </div>

          {/* Primary Action Button */}
          {isPast ? (
            <div className="space-y-2">
              {firestoreEvent && (
                <AttendanceCertificateActions
                  event={firestoreEvent}
                  registration={existingRegistration}
                  variant="inline"
                  className="w-full [&>button]:flex-1"
                />
              )}
              <Button disabled className="w-full font-medium" size="lg">
                Registration Closed
              </Button>
              {highlightVideoUrl && (
                <Button
                  variant="outline"
                  className="w-full gap-2 border-primary/30 text-primary text-xs hover:bg-primary/10"
                  size="sm"
                  asChild
                >
                  <a href={highlightVideoUrl} target="_blank" rel="noopener noreferrer">
                    <Video className="size-3.5" />
                    Watch Highlight Video
                    <ExternalLink className="ml-auto size-3 opacity-70" />
                  </a>
                </Button>
              )}
              {photoAlbumUrl && (
                <Button variant="outline" className="w-full gap-2 text-xs" size="sm" asChild>
                  <a href={photoAlbumUrl} target="_blank" rel="noopener noreferrer">
                    <Camera className="size-3.5" />
                    <span>{parsedAlbum?.label ? `View ${parsedAlbum.label}` : "View Photo Album"}</span>
                    <ExternalLink className="ml-auto size-3" />
                  </a>
                </Button>
              )}
            </div>
          ) : isCheckingRegistration ? (
            <Button
              disabled
              variant="outline"
              className="relative w-full cursor-default gap-2 overflow-hidden border-border/60 bg-muted/50 font-medium text-muted-foreground opacity-90 shadow-xs"
              size="lg"
            >
              <Sparkles className="relative z-10 size-4 shrink-0 animate-pulse text-muted-foreground/60" />
              <span className="relative z-10">Checking registration...</span>
              <div className="shimmer-wave" aria-hidden="true" />
            </Button>
          ) : isRegisteredUser ? (
            isWaitingPayment && currentRegistration?.payment_url ? (
              <a
                href={currentRegistration.payment_url}
                target="_blank"
                rel="noopener noreferrer"
                className="block w-full"
              >
                <Button
                  size="lg"
                  className="w-full gap-2 bg-amber-600 font-semibold text-white shadow-xs hover:bg-amber-700"
                >
                  <CreditCard className="size-4" />
                  Complete Payment
                </Button>
              </a>
            ) : (
              <Button
                type="button"
                variant={isApproved ? "outline" : "secondary"}
                size="lg"
                aria-disabled="true"
                className={cn(
                  "relative w-full cursor-default gap-2 overflow-hidden font-medium",
                  isApproved &&
                    "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300",
                  isWaitlisted &&
                    "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:border-blue-500/30 dark:bg-blue-950/40 dark:text-blue-300",
                  (isPendingReview || isWaitingPayment) &&
                    "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300",
                )}
              >
                {isApproved && <Check className="size-4 text-emerald-600 dark:text-emerald-400" />}
                {isWaitlisted && <Clock className="size-4 text-blue-600 dark:text-blue-400" />}
                {(isPendingReview || isWaitingPayment) && (
                  <Clock className="size-4 text-amber-600 dark:text-amber-400" />
                )}
                <span>{registrationStatusLabel}</span>
              </Button>
            )
          ) : (
            <>
              {!user && windowStatus.isOpen && !currentRegistration && (
                <div className="flex items-start gap-2.5 rounded-xl border border-primary/20 bg-primary/5 p-3 text-foreground text-xs leading-relaxed">
                  <Users className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div className="space-y-0.5">
                    <p className="font-semibold text-foreground">Join Community First</p>
                    <p className="text-[11px] text-muted-foreground leading-normal">
                      GDG Jakarta events require chapter membership. Sign in with Google to join our community before
                      registering.
                    </p>
                  </div>
                </div>
              )}
              <Button
                className="w-full gap-2 font-medium shadow-xs"
                size="lg"
                onClick={() => setIsRegistrationModalOpen(true)}
              >
                {!user && (
                  <>
                    <Image src={googleFavicon} alt="Google" width={18} height={18} className="size-4 object-contain" />
                    {windowStatus.isWaitlist ? "Join Community to Join Waitlist" : "Join Community to Register"}
                  </>
                )}
                {user && windowStatus.isWaitlist && (
                  <>
                    <Clock className="size-4" />
                    Join Waitlist
                  </>
                )}
                {user && !windowStatus.isWaitlist && (
                  <>
                    <Sparkles className="size-4" />
                    Register for Event
                  </>
                )}
              </Button>
            </>
          )}

          {/* Online Stream / Virtual Meeting Direct Join Button */}
          {event.attendee_virtual_venue_link && (
            <Button
              variant="default"
              size="sm"
              asChild
              className="w-full gap-1.5 bg-emerald-600 font-medium text-white shadow-2xs hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-700"
            >
              <a href={event.attendee_virtual_venue_link} target="_blank" rel="noopener noreferrer">
                <Video className="size-3.5" />
                {isPast ? "View Recording" : "Join Virtual Live Stream"}
                <ExternalLink className="ml-auto size-3 opacity-70" />
              </a>
            </Button>
          )}

          {/* Secondary Actions */}
          <div className="space-y-2 pt-1">
            {liveShortLink ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="w-full min-w-0 justify-between gap-1.5 text-xs">
                    <div className="flex min-w-0 items-center gap-1.5 truncate">
                      {copiedType ? (
                        <Check className="size-3.5 shrink-0 text-emerald-500" />
                      ) : (
                        <Copy className="size-3.5 shrink-0" />
                      )}
                      <span className="truncate">{copyButtonLabel}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Badge
                        variant="secondary"
                        className="max-w-28 truncate px-1.5 py-0 font-mono text-[10px] text-muted-foreground"
                      >
                        /{liveShortLink.path}
                      </Badge>
                      <ChevronDown className="size-3 shrink-0 opacity-60" />
                    </div>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64 max-w-[calc(100vw-1rem)]">
                  <DropdownMenuLabel className="font-normal text-muted-foreground text-xs">
                    Share Event Links
                  </DropdownMenuLabel>
                  <DropdownMenuItem
                    onClick={() => handleCopyLink("short")}
                    className="flex cursor-pointer items-center justify-between gap-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {copiedType === "short" ? (
                        <Check className="size-3.5 shrink-0 text-emerald-500" />
                      ) : (
                        <Link2 className="size-3.5 shrink-0 text-primary" />
                      )}
                      <span className="truncate font-medium">Copy Short Link</span>
                    </div>
                    <span className="max-w-[100px] shrink-0 truncate font-mono text-[10px] text-muted-foreground">
                      /{liveShortLink.path}
                    </span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => handleCopyLink("full")}
                    className="flex cursor-pointer items-center gap-2"
                  >
                    {copiedType === "full" ? (
                      <Check className="size-3.5 shrink-0 text-emerald-500" />
                    ) : (
                      <Copy className="size-3.5 shrink-0 text-muted-foreground" />
                    )}
                    <span>Copy Full Event Link</span>
                  </DropdownMenuItem>
                  {bevyShortLink && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => handleCopyLink("bevy")}
                        className="flex cursor-pointer items-center justify-between gap-2"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {copiedType === "bevy" ? (
                            <Check className="size-3.5 shrink-0 text-emerald-500" />
                          ) : (
                            <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" />
                          )}
                          <span className="truncate">Copy Bevy Short Link</span>
                        </div>
                        <span className="max-w-[100px] shrink-0 truncate font-mono text-[10px] text-muted-foreground">
                          /{bevyShortLink.path}
                        </span>
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleCopyLink("full")}
                className="w-full gap-1.5 text-xs"
              >
                {copiedType === "full" ? (
                  <Check className="size-3.5 text-emerald-500" />
                ) : (
                  <Copy className="size-3.5" />
                )}
                {copiedType === "full" ? "Link Copied!" : "Copy Event Link"}
              </Button>
            )}

            {liveBevyUrl && (
              <Button
                variant="ghost"
                size="sm"
                asChild
                className="w-full gap-1.5 text-muted-foreground text-xs hover:text-foreground"
              >
                <a href={liveBevyUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="size-3.5" />
                  View Original on Bevy Platform
                </a>
              </Button>
            )}
          </div>

          {/* Attendee counter preview */}
          {event.total_attendees ? (
            <div className="flex items-center justify-center gap-1.5 rounded-lg bg-muted/40 py-2 text-center text-muted-foreground text-xs">
              <Users className="size-3.5" />
              <span>{event.total_attendees} community members attending</span>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* ── MOBILE STICKY BOTTOM BAR ──────────────────────────────── */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-border/60 border-t bg-background/95 px-3.5 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] shadow-lg backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-md items-center justify-between gap-2 sm:gap-3">
          {thumbnailImageUrl ? (
            <div className="relative hidden size-9 shrink-0 overflow-hidden rounded-lg border border-border/50 bg-muted/20 shadow-2xs min-[360px]:block sm:size-10">
              <Image
                src={thumbnailImageUrl}
                alt={event.title}
                fill
                priority
                loading="eager"
                sizes="40px"
                className="size-full object-cover"
                unoptimized={!thumbnailImageUrl.includes("res.cloudinary.com")}
              />
            </div>
          ) : null}

          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-foreground text-sm">{event.title}</p>
            <p className="truncate text-muted-foreground text-xs">{registrationBadgeLabel}</p>
          </div>

          <div className="flex max-w-[68%] shrink-0 items-center gap-1.5 sm:gap-2">
            {liveShortLink ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" title="Share or Copy Link" className="size-9 shrink-0">
                    {copiedType ? <Check className="size-4 text-emerald-500" /> : <Share2 className="size-4" />}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="mb-2 w-56 max-w-[calc(100vw-1rem)]">
                  <DropdownMenuItem
                    onClick={() => handleCopyLink("short")}
                    className="flex cursor-pointer items-center justify-between gap-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Link2 className="size-3.5 shrink-0 text-primary" />
                      <span className="truncate font-medium text-xs">Copy Short Link</span>
                    </div>
                    <span className="max-w-24 shrink-0 truncate font-mono text-[10px] text-muted-foreground">
                      /{liveShortLink.path}
                    </span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => handleCopyLink("full")}
                    className="flex cursor-pointer items-center gap-2"
                  >
                    <Copy className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="text-xs">Copy Full Event Link</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Button
                variant="outline"
                size="icon"
                onClick={() => handleCopyLink("full")}
                title="Copy Link"
                className="size-9 shrink-0"
              >
                {copiedType === "full" ? <Check className="size-4 text-emerald-500" /> : <Share2 className="size-4" />}
              </Button>
            )}

            {(() => {
              if (isPast) {
                if (photoAlbumUrl) {
                  return (
                    <Button size="sm" variant="outline" asChild className="gap-1.5 text-xs">
                      <a href={photoAlbumUrl} target="_blank" rel="noopener noreferrer">
                        <Camera className="size-3.5 shrink-0" />
                        Photos
                      </a>
                    </Button>
                  );
                }
                if (highlightVideoUrl) {
                  return (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 border-primary/30 text-primary text-xs"
                      asChild
                    >
                      <a href={highlightVideoUrl} target="_blank" rel="noopener noreferrer">
                        <Video className="size-3.5 shrink-0" />
                        Recap
                      </a>
                    </Button>
                  );
                }
                return (
                  <div className="flex min-w-0 items-center gap-1.5">
                    {firestoreEvent && (
                      <AttendanceCertificateActions
                        event={firestoreEvent}
                        registration={existingRegistration}
                        variant="compact"
                      />
                    )}
                    <Button disabled size="sm" className="shrink-0">
                      Closed
                    </Button>
                  </div>
                );
              }

              if (isCheckingRegistration) {
                return (
                  <Button
                    disabled
                    variant="outline"
                    size="sm"
                    className="relative max-w-[140px] cursor-default gap-1.5 overflow-hidden border-border/60 bg-muted/50 font-medium text-muted-foreground opacity-90 shadow-xs sm:max-w-none"
                  >
                    <Sparkles className="relative z-10 size-3.5 shrink-0 animate-pulse text-muted-foreground/60" />
                    <span className="relative z-10 truncate text-xs">Checking...</span>
                    <div className="shimmer-wave" aria-hidden="true" />
                  </Button>
                );
              }

              if (isRegisteredUser) {
                if (isWaitingPayment && currentRegistration?.payment_url) {
                  return (
                    <a href={currentRegistration.payment_url} target="_blank" rel="noopener noreferrer">
                      <Button
                        size="sm"
                        className="gap-1.5 bg-amber-600 font-semibold text-white shadow-xs hover:bg-amber-700"
                      >
                        <CreditCard className="size-3.5 shrink-0" />
                        Pay
                      </Button>
                    </a>
                  );
                }
                return (
                  <Button
                    type="button"
                    variant={isApproved ? "outline" : "secondary"}
                    size="sm"
                    aria-disabled="true"
                    className={cn(
                      "relative max-w-[150px] cursor-default gap-1.5 overflow-hidden font-medium text-xs sm:max-w-none",
                      isApproved &&
                        "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300",
                      isWaitlisted &&
                        "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:border-blue-500/30 dark:bg-blue-950/40 dark:text-blue-300",
                      (isPendingReview || isWaitingPayment) &&
                        "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300",
                    )}
                  >
                    {isApproved && <Check className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />}
                    {isWaitlisted && <Clock className="size-3.5 shrink-0 text-blue-600 dark:text-blue-400" />}
                    {(isPendingReview || isWaitingPayment) && (
                      <Clock className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    )}
                    <span className="truncate">{registrationStatusLabel}</span>
                  </Button>
                );
              }

              return (
                <Button
                  size="sm"
                  className="max-w-[150px] gap-1.5 shadow-xs sm:max-w-none"
                  onClick={() => setIsRegistrationModalOpen(true)}
                >
                  {!user && (
                    <>
                      <Image
                        src={googleFavicon}
                        alt="Google"
                        width={16}
                        height={16}
                        className="size-3.5 shrink-0 object-contain"
                      />
                      <span className="truncate">{windowStatus.isWaitlist ? "Join & Waitlist" : "Join & RSVP"}</span>
                    </>
                  )}
                  {user && windowStatus.isWaitlist && (
                    <>
                      <Clock className="size-3.5 shrink-0" />
                      <span className="truncate">Join Waitlist</span>
                    </>
                  )}
                  {user && !windowStatus.isWaitlist && (
                    <>
                      <Sparkles className="size-3.5 shrink-0" />
                      <span className="truncate">RSVP</span>
                    </>
                  )}
                </Button>
              );
            })()}
          </div>
        </div>
      </div>

      <EventRegistrationModal
        open={isRegistrationModalOpen}
        onOpenChange={setIsRegistrationModalOpen}
        initialVoucherCode={voucherCodeFromUrl}
        event={registrationEvent}
        existingRegistration={currentRegistration}
        isChecking={isCheckingRegistration}
        onSuccess={(reg) => setCurrentRegistration(reg)}
        lateInviteToken={lateInviteToken}
      >
        {null}
      </EventRegistrationModal>
    </>
  );
}
