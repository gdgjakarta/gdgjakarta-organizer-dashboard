"use client";

import { useEffect, useMemo, useState, useTransition } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronsUpDown,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FolderOpen,
  Globe,
  Hourglass,
  Loader2,
  MapPin,
  MonitorPlay,
  QrCode,
  Radio,
  RefreshCw,
  RotateCcw,
  Ticket,
  TrendingDown,
  Truck,
  UserCheck,
  Users,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import {
  fetchPublishedEventsAction,
  type PublishedEventOption,
} from "@/app/(main)/dashboard/email-manager/_actions/fetch-published-events";
import { Shimmer } from "@/components/shimmer";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { getBevyLiveEventUrl, getBevyManageEventUrl } from "@/config/remote-config-utils";
import { hasTeamOperationalAccess, isExecutiveOrganizer } from "@/lib/auth-roles";
import { resolveEventAudience } from "@/lib/bevy/audience";
import { formatFirestoreDate } from "@/lib/date-utils";
import { isEventCurationMode } from "@/lib/events/payment-deadline";
import { expandRefundRecords } from "@/lib/events/refund-utils";
import { triggerEventsSyncAction } from "@/lib/firestore/actions";
import type { FirestoreEvent } from "@/lib/firestore/types";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth/auth-provider";

import { EditEventDialog } from "./edit-event-dialog";
import { EventFeedbackLinkButton } from "./event-feedback-link-button";
import { EventShortLinkButton } from "./event-short-link-button";

function getDropRateColorClass(rate: number): string {
  if (rate > 60) return "text-rose-600 dark:text-rose-400";
  if (rate > 35) return "text-amber-600 dark:text-amber-400";
  return "text-emerald-600 dark:text-emerald-400";
}

interface EventDetailHeaderProps {
  event: FirestoreEvent;
  totalRegistrations: number;
  totalApproved: number;
  totalRejected?: number;
  totalPending?: number;
  totalWaitlisted?: number;
  totalCheckedIn?: number;
  totalRefunds?: number;
  totalDeliveries?: number;
  initialRole?: string;
}

export function EventDetailHeader({
  event,
  totalRegistrations,
  totalApproved: initialTotalApproved,
  totalRejected = 0,
  totalPending = 0,
  totalWaitlisted = 0,
  totalCheckedIn: initialTotalCheckedIn = 0,
  totalRefunds: initialTotalRefunds = 0,
  totalDeliveries: initialTotalDeliveries = 0,
  initialRole,
}: EventDetailHeaderProps) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const [isPending, startTransition] = useTransition();

  const [eventData, setEventData] = useState<FirestoreEvent>(event);

  useEffect(() => {
    setEventData(event);
  }, [event]);

  useEffect(() => {
    const targetEventId = String(event.id || "");
    if (!targetEventId) return;
    let unsubEvent: () => void = () => {
      // cleanup
    };
    void (async () => {
      try {
        const { subscribeFirestoreEventDoc } = await import("@/lib/firestore/client");
        unsubEvent = subscribeFirestoreEventDoc(targetEventId, (doc) => {
          if (doc) {
            setEventData((prev) => ({
              ...prev,
              ...doc,
              venue: doc.venue
                ? {
                    ...(prev.venue ?? {}),
                    ...doc.venue,
                  }
                : prev.venue,
            }));
          }
        });
      } catch (err) {
        console.warn("[EventDetailHeader] Could not subscribe to event doc:", err);
      }
    })();
    return () => unsubEvent();
  }, [event.id]);

  const isCurationMode = isEventCurationMode(eventData);

  const isOrganizer = useMemo(() => {
    if (user) {
      return isExecutiveOrganizer(user);
    }
    return isExecutiveOrganizer(initialRole);
  }, [user, initialRole]);

  const hasTeamAccess = useMemo(() => {
    if (user) {
      return hasTeamOperationalAccess(user);
    }
    return hasTeamOperationalAccess(initialRole);
  }, [user, initialRole]);
  const [liveTotals, setLiveTotals] = useState({
    totalRegistrations,
    totalApproved: initialTotalApproved,
    totalExpected: initialTotalApproved,
    totalRejected,
    totalPending,
    totalWaitlisted,
    totalCheckedIn: initialTotalCheckedIn > 0 ? initialTotalCheckedIn : event.total_checked_in,
    totalRefunds: initialTotalRefunds,
    totalRefundsPending: 0,
    totalDeliveries: initialTotalDeliveries,
    totalDeliveriesPending: 0,
  });
  const [isLoadingTotals, setIsLoadingTotals] = useState(true);

  useEffect(() => {
    setLiveTotals((prev) => ({
      ...prev,
      totalRegistrations,
      totalApproved: initialTotalApproved,
      totalExpected: initialTotalApproved,
      totalRejected,
      totalPending,
      totalWaitlisted,
      totalCheckedIn: initialTotalCheckedIn > 0 ? initialTotalCheckedIn : event.total_checked_in,
      totalRefunds: initialTotalRefunds,
      totalDeliveries: initialTotalDeliveries,
    }));
  }, [
    totalRegistrations,
    initialTotalApproved,
    totalRejected,
    totalPending,
    totalWaitlisted,
    initialTotalCheckedIn,
    initialTotalRefunds,
    initialTotalDeliveries,
    event.total_checked_in,
  ]);

  useEffect(() => {
    const targetEventId = String(event.id || "");
    if (!targetEventId) {
      setIsLoadingTotals(false);
      return;
    }
    let unsubscribe: () => void = () => {
      // No-op initial cleanup
    };

    async function subscribeTotals() {
      try {
        const { getEventRegistrations, subscribeEventRegistrations } = await import("@/lib/firestore/client");

        // 1. Initial direct fetch
        const directList = await getEventRegistrations(targetEventId);
        if (directList) {
          const approvedCount = directList.filter((r) => {
            const s = (r.status || "").toLowerCase().trim();
            return s === "approved" || s === "attended" || s === "confirmed" || s === "registered";
          }).length;
          const expectedCount = directList.filter((r) => {
            const s = (r.status || "").toLowerCase().trim();
            return (
              s === "approved" ||
              s === "paid_and_registered" ||
              s === "attended" ||
              s === "confirmed" ||
              s === "registered"
            );
          }).length;
          const rejectedCount = directList.filter((r) => (r.status || "").toLowerCase().trim() === "rejected").length;
          const waitlistedCount = directList.filter(
            (r) => (r.status || "").toLowerCase().trim() === "waitlisted",
          ).length;
          const pendingCount = directList.filter((r) => {
            const s = (r.status || "").toLowerCase().trim();
            return s === "pending" || s === "applied" || s === "review" || !s;
          }).length;
          const checkedInCount = directList.filter((r) => {
            const s = (r.status || "").toLowerCase().trim();
            return Boolean(r.is_checked_in) || s === "attended";
          }).length;
          const refundsCount = expandRefundRecords(directList).length;
          const refundsPendingCount = directList.filter(
            (r) => r.refund_request?.status === "waiting_for_approval",
          ).length;
          const deliveriesCount = directList.filter((r) => Boolean(r.delivery_request)).length;
          const deliveriesPendingCount = directList.filter(
            (r) => r.delivery_request?.status === "pending_review" || r.delivery_request?.status === "pending_payment",
          ).length;

          setLiveTotals((prev) => ({
            ...prev,
            totalRegistrations: directList.length > 0 ? directList.length : prev.totalRegistrations,
            totalApproved: directList.length > 0 ? approvedCount : prev.totalApproved,
            totalExpected: directList.length > 0 ? expectedCount : prev.totalExpected,
            totalRejected: rejectedCount,
            totalPending: pendingCount,
            totalWaitlisted: waitlistedCount,
            totalCheckedIn: directList.length > 0 ? checkedInCount : prev.totalCheckedIn,
            totalRefunds: refundsCount,
            totalRefundsPending: refundsPendingCount,
            totalDeliveries: deliveriesCount,
            totalDeliveriesPending: deliveriesPendingCount,
          }));
        }
        setIsLoadingTotals(false);

        // 2. Real-time subscription
        unsubscribe = subscribeEventRegistrations(targetEventId, (list) => {
          if (list) {
            const approvedCount = list.filter((r) => {
              const s = (r.status || "").toLowerCase().trim();
              return s === "approved" || s === "attended" || s === "confirmed" || s === "registered";
            }).length;
            const expectedCount = list.filter((r) => {
              const s = (r.status || "").toLowerCase().trim();
              return (
                s === "approved" ||
                s === "paid_and_registered" ||
                s === "attended" ||
                s === "confirmed" ||
                s === "registered"
              );
            }).length;
            const rejectedCount = list.filter((r) => (r.status || "").toLowerCase().trim() === "rejected").length;
            const waitlistedCount = list.filter((r) => (r.status || "").toLowerCase().trim() === "waitlisted").length;
            const pendingCount = list.filter((r) => {
              const s = (r.status || "").toLowerCase().trim();
              return s === "pending" || s === "applied" || s === "review" || !s;
            }).length;
            const checkedInCount = list.filter((r) => {
              const s = (r.status || "").toLowerCase().trim();
              return Boolean(r.is_checked_in) || s === "attended";
            }).length;
            const refundsCount = expandRefundRecords(list).length;
            const refundsPendingCount = list.filter((r) => r.refund_request?.status === "waiting_for_approval").length;
            const deliveriesCount = list.filter((r) => Boolean(r.delivery_request)).length;
            const deliveriesPendingCount = list.filter(
              (r) =>
                r.delivery_request?.status === "pending_review" || r.delivery_request?.status === "pending_payment",
            ).length;

            setLiveTotals((prev) => ({
              ...prev,
              totalRegistrations: list.length > 0 ? list.length : prev.totalRegistrations,
              totalApproved: list.length > 0 ? approvedCount : prev.totalApproved,
              totalExpected: list.length > 0 ? expectedCount : prev.totalExpected,
              totalRejected: rejectedCount,
              totalPending: pendingCount,
              totalWaitlisted: waitlistedCount,
              totalCheckedIn: list.length > 0 ? checkedInCount : prev.totalCheckedIn,
              totalRefunds: refundsCount,
              totalRefundsPending: refundsPendingCount,
              totalDeliveries: deliveriesCount,
              totalDeliveriesPending: deliveriesPendingCount,
            }));
            setIsLoadingTotals(false);
          }
        });
      } catch (err) {
        console.warn("[EventDetailHeader] Could not subscribe to live totals:", err);
        setIsLoadingTotals(false);
      }
    }

    void subscribeTotals();

    return () => {
      unsubscribe();
    };
  }, [event.id]);

  const handleSync = () => {
    startTransition(async () => {
      toast.loading("Syncing latest event data from Bevy...", { id: "sync-detail" });
      try {
        const result = await triggerEventsSyncAction();
        if (result.success) {
          toast.success("Event updated successfully!", { id: "sync-detail" });
          router.refresh();
        } else {
          toast.error(result.error ?? "Failed to sync event.", { id: "sync-detail" });
        }
      } catch {
        toast.error("An error occurred during sync.", { id: "sync-detail" });
      }
    });
  };

  const formattedDate = formatFirestoreDate(event.start_date, "EEEE, dd MMMM yyyy • h:mm a");

  const { isVirtual, isHybrid } = resolveEventAudience(event.audience_type, event.is_virtual);
  const liveBevyUrl = getBevyLiveEventUrl(event);

  const totalExpected = liveTotals.totalExpected ?? liveTotals.totalApproved;
  const totalCheckedIn = liveTotals.totalCheckedIn;
  const droppedCount = Math.max(0, totalExpected - totalCheckedIn);
  const dropRateNumber = totalExpected > 0 ? (droppedCount / totalExpected) * 100 : 0;
  const formattedDropRate = `${dropRateNumber % 1 === 0 ? dropRateNumber.toFixed(0) : dropRateNumber.toFixed(1)}%`;

  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [switcherEvents, setSwitcherEvents] = useState<PublishedEventOption[]>([]);
  const [isLoadingSwitcher, setIsLoadingSwitcher] = useState(false);
  const [isSwitchingEvent, startSwitchTransition] = useTransition();

  const handleSwitcherOpenChange = (open: boolean) => {
    setSwitcherOpen(open);
    if (open && switcherEvents.length === 0 && !isLoadingSwitcher) {
      setIsLoadingSwitcher(true);
      void (async () => {
        try {
          const res = await fetchPublishedEventsAction();
          if (res.success && res.events) {
            setSwitcherEvents(res.events);
          }
        } catch (err) {
          console.warn("[EventDetailHeader] Failed to load events for switcher:", err);
        } finally {
          setIsLoadingSwitcher(false);
        }
      })();
    }
  };

  const { upcomingEvents, pastEvents } = useMemo(() => {
    const now = Date.now();
    const upcoming: PublishedEventOption[] = [];
    const past: PublishedEventOption[] = [];
    for (const item of switcherEvents) {
      const startMs = item.startDate ? new Date(item.startDate).getTime() : 0;
      if (startMs >= now) {
        upcoming.push(item);
      } else {
        past.push(item);
      }
    }
    return { upcomingEvents: upcoming, pastEvents: past };
  }, [switcherEvents]);

  const handleSelectSwitchEvent = (targetId: string) => {
    setSwitcherOpen(false);
    if (String(targetId) === String(event.id)) return;
    startSwitchTransition(() => {
      router.push(`/dashboard/events/${targetId}`);
    });
  };

  const renderSwitchEventItem = (item: PublishedEventOption) => {
    const isCurrent = String(item.id) === String(event.id);
    return (
      <CommandItem
        key={item.id}
        value={`${item.title} ${item.formattedDate} ${item.venueName ?? ""} ${item.id}`}
        data-checked={isCurrent}
        onSelect={() => handleSelectSwitchEvent(item.id)}
        className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 transition-colors aria-selected:bg-accent group-data-[checked=true]/command-item:[&>svg:last-child]:text-primary"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <Avatar className="size-8 shrink-0 rounded-md border bg-muted/40">
            {item.thumbnailUrl && <AvatarImage src={item.thumbnailUrl} alt={item.title} className="object-cover" />}
            <AvatarFallback className="rounded-md bg-primary/10 text-primary">
              <Calendar className="size-3.5" />
            </AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-1 flex-col text-left">
            <span className="font-semibold text-[10px] text-sky-600 uppercase tracking-wider dark:text-sky-400">
              {item.formattedDate}
            </span>
            <span className="truncate font-medium text-foreground text-xs">{item.title}</span>
            {item.venueName && <span className="truncate text-[11px] text-muted-foreground">{item.venueName}</span>}
          </div>
        </div>
      </CommandItem>
    );
  };

  const handleCopyLivePage = () => {
    if (!event.id) return;
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const liveUrl = `${origin}/events/${event.id}`;
    void navigator.clipboard.writeText(liveUrl);
    toast.success("Live page link copied to clipboard");
  };

  const handleCopyLiveBevyPage = () => {
    if (!liveBevyUrl) return;
    void navigator.clipboard.writeText(liveBevyUrl);
    toast.success("Live Bevy page link copied to clipboard");
  };

  const handleCopyLiveAgendaLink = () => {
    if (!event.id) return;
    const liveAgendaUrl = `https://gdgjakarta.com/events/${encodeURIComponent(event.id)}/live-agenda`;
    void navigator.clipboard.writeText(liveAgendaUrl);
    toast.success("Live agenda link copied to clipboard");
  };

  return (
    <div className="flex flex-col gap-4 border-b pb-6">
      {/* Top navigation & Event Switcher */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button variant="ghost" size="sm" asChild className="-ml-2 gap-1.5 text-muted-foreground hover:text-foreground">
          <Link href="/dashboard/events">
            <ArrowLeft className="size-4" />
            Back to Events
          </Link>
        </Button>

        <span className="select-none text-muted-foreground/40 text-sm">/</span>

        <Popover open={switcherOpen} onOpenChange={handleSwitcherOpenChange}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              role="combobox"
              aria-expanded={switcherOpen}
              aria-label="Switch event"
              disabled={isSwitchingEvent}
              className="h-8 max-w-[260px] gap-2 px-2.5 font-medium text-foreground hover:bg-muted sm:max-w-[360px]"
            >
              {isSwitchingEvent ? (
                <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" />
              ) : (
                <Calendar className="size-3.5 shrink-0 text-muted-foreground" />
              )}
              <span className="truncate">{event.title}</span>
              <ChevronsUpDown className="size-3.5 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-[340px] p-0 sm:w-[400px]">
            <Command>
              <CommandInput placeholder="Switch event by title or date..." />
              <CommandList className="max-h-80">
                {isLoadingSwitcher ? (
                  <div className="flex items-center justify-center gap-2 py-6 text-muted-foreground text-xs">
                    <Loader2 className="size-4 animate-spin text-primary" />
                    <span>Loading chapter events...</span>
                  </div>
                ) : (
                  <>
                    <CommandEmpty>No matching events found.</CommandEmpty>
                    {upcomingEvents.length > 0 && (
                      <CommandGroup heading={`Upcoming Events (${upcomingEvents.length})`}>
                        {upcomingEvents.map(renderSwitchEventItem)}
                      </CommandGroup>
                    )}
                    {pastEvents.length > 0 && (
                      <CommandGroup heading={`Past Events (${pastEvents.length})`}>
                        {pastEvents.map(renderSwitchEventItem)}
                      </CommandGroup>
                    )}
                  </>
                )}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                className={cn(
                  "border px-2 py-0.5 font-medium text-xs",
                  eventData.status === "Published" &&
                    "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                  eventData.status === "Draft" &&
                    "border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400",
                  eventData.status === "Completed" &&
                    "border-blue-500/20 bg-blue-500/10 text-blue-600 dark:text-blue-400",
                  eventData.status === "Canceled" && "border-destructive/20 bg-destructive/10 text-destructive",
                )}
              >
                {eventData.status}
              </Badge>

              {eventData.is_test ? (
                <Badge
                  variant="outline"
                  className="border-purple-500/20 bg-purple-500/10 px-2 py-0.5 font-medium text-purple-600 text-xs dark:text-purple-400"
                >
                  Test
                </Badge>
              ) : null}

              {isVirtual && (
                <Badge
                  variant="outline"
                  className="gap-1 border-blue-500/20 bg-blue-500/10 text-blue-600 dark:text-blue-400"
                >
                  <Radio className="size-3" />
                  Virtual
                </Badge>
              )}

              {isHybrid && (
                <Badge
                  variant="outline"
                  className="gap-1 border-purple-500/20 bg-purple-500/10 text-purple-600 dark:text-purple-400"
                >
                  <Globe className="size-3" />
                  Hybrid
                </Badge>
              )}

              {!isVirtual && !isHybrid && (
                <Badge
                  variant="outline"
                  className="gap-1 border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                >
                  <MapPin className="size-3" />
                  In-Person
                </Badge>
              )}

              {eventData.event_type_title && (
                <Badge variant="secondary" className="font-normal text-xs">
                  {eventData.event_type_title}
                </Badge>
              )}
            </div>

            <h1 className="font-bold text-2xl tracking-tight sm:text-3xl">{eventData.title}</h1>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground text-sm">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="size-4 shrink-0" />
                {formattedDate}
              </span>
              {event.venue?.name && (
                <>
                  <span className="select-none opacity-40">•</span>
                  <a
                    href={
                      event.google_maps_url ??
                      event.venue.google_maps_url ??
                      event.venue.url ??
                      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                        [event.venue.name, event.venue.address, event.venue.city].filter(Boolean).join(", "),
                      )}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground hover:underline"
                    title={`Open in Google Maps: ${[event.venue.name, event.venue.address, event.venue.city].filter(Boolean).join(", ")}`}
                  >
                    <MapPin className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      {event.venue.name}
                      {event.venue.city ? `, ${event.venue.city}` : ""}
                    </span>
                    <ExternalLink className="size-3 shrink-0 opacity-60" />
                  </a>
                </>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">
            {isOrganizer && (
              <EditEventDialog
                event={eventData}
                onEventUpdated={(updated) => {
                  setEventData(updated);
                }}
              />
            )}

            <Button variant="outline" size="sm" onClick={handleSync} disabled={isPending} className="gap-1.5">
              <RefreshCw className={cn("size-3.5", isPending && "animate-spin")} />
              Sync
            </Button>

            <EventShortLinkButton event={event} isOrganizer={isOrganizer} />

            <EventFeedbackLinkButton event={eventData} isOrganizer={isOrganizer} />

            {eventData.drive_workspace?.root_folder_url && (
              <Button variant="outline" size="sm" className="gap-1.5" asChild>
                <a
                  href={eventData.drive_workspace.root_folder_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={eventData.drive_workspace.root_folder_name || "Open Event Drive Folder"}
                >
                  <FolderOpen className="size-3.5 text-primary" />
                  <span className="hidden sm:inline">Event Drive</span>
                  <span className="sm:hidden">Drive</span>
                  <ExternalLink className="size-3 opacity-60" />
                </a>
              </Button>
            )}

            {eventData.drive_workspace?.trix_file_url && (
              <Button variant="outline" size="sm" className="gap-1.5" asChild>
                <a
                  href={eventData.drive_workspace.trix_file_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={eventData.drive_workspace.trix_file_name || "Open Event Trix Spreadsheet"}
                >
                  <FileSpreadsheet className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="hidden sm:inline">Event Trix</span>
                  <span className="sm:hidden">Trix</span>
                  <ExternalLink className="size-3 opacity-60" />
                </a>
              </Button>
            )}

            {hasTeamAccess && event.id && (
              <Button variant="outline" size="sm" className="gap-1.5" asChild>
                <Link
                  href={`/events/${encodeURIComponent(event.id)}/live-agenda`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MonitorPlay className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="hidden sm:inline">Live Agenda</span>
                  <span className="sm:hidden">Live</span>
                  <ExternalLink className="size-3 opacity-60" />
                </Link>
              </Button>
            )}

            {(event.id || liveBevyUrl) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="gap-1.5">
                    <Eye className="size-3.5" />
                    <span className="hidden sm:inline">Preview & Share</span>
                    <span className="sm:hidden">Preview</span>
                    <ChevronDown className="size-3 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  {event.id && (
                    <>
                      <DropdownMenuLabel className="font-normal text-muted-foreground text-xs">
                        Community Live Page
                      </DropdownMenuLabel>
                      <DropdownMenuItem asChild>
                        <Link href={`/events/${event.id}`} target="_blank" rel="noopener noreferrer">
                          <Eye className="mr-2 size-3.5" />
                          Open Live Page
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={handleCopyLivePage}>
                        <Copy className="mr-2 size-3.5" />
                        Copy Live Page Link
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuLabel className="font-normal text-muted-foreground text-xs">
                        Venue Live Agenda
                      </DropdownMenuLabel>
                      <DropdownMenuItem asChild>
                        <Link
                          href={`/events/${encodeURIComponent(event.id)}/live-agenda`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <MonitorPlay className="mr-2 size-3.5" />
                          Open Live Agenda
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={handleCopyLiveAgendaLink}>
                        <Copy className="mr-2 size-3.5" />
                        Copy Live Agenda Link
                      </DropdownMenuItem>
                    </>
                  )}

                  {liveBevyUrl && (
                    <>
                      {event.id && <DropdownMenuSeparator />}
                      <DropdownMenuLabel className="font-normal text-muted-foreground text-xs">
                        Bevy Chapter Page
                      </DropdownMenuLabel>
                      <DropdownMenuItem asChild>
                        <a href={liveBevyUrl} target="_blank" rel="noopener noreferrer">
                          <Globe className="mr-2 size-3.5" />
                          Open Bevy Page
                        </a>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={handleCopyLiveBevyPage}>
                        <Copy className="mr-2 size-3.5" />
                        Copy Bevy Page Link
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {isOrganizer && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="gap-1.5">
                    <CreditCard className="size-3.5" />
                    <span className="hidden sm:inline">DOKU Portals</span>
                    <span className="sm:hidden">DOKU</span>
                    <ChevronDown className="size-3 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel className="font-normal text-muted-foreground text-xs">
                    Simulator & Testing
                  </DropdownMenuLabel>
                  <DropdownMenuItem asChild>
                    <a href="https://sandbox.doku.com/qris-simulator/" target="_blank" rel="noopener noreferrer">
                      <QrCode className="mr-2 size-3.5 text-primary" />
                      DOKU QRIS Simulator
                    </a>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <a href="https://sandbox.doku.com/bo/dashboard" target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="mr-2 size-3.5 text-amber-500" />
                      DOKU Sandbox Dashboard
                    </a>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="font-normal text-muted-foreground text-xs">
                    Live Back-Office
                  </DropdownMenuLabel>
                  <DropdownMenuItem asChild>
                    <a href="https://dashboard.doku.com/bo/dashboard" target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="mr-2 size-3.5 text-emerald-600 dark:text-emerald-400" />
                      DOKU Production Dashboard
                    </a>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            <Button size="sm" className="gap-1.5" asChild>
              <a href={getBevyManageEventUrl(event.id)} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="size-3.5" />
                <span className="hidden sm:inline">Manage in Bevy</span>
                <span className="sm:hidden">Bevy</span>
              </a>
            </Button>
          </div>
        </div>

        {/* Counter Row: fillMaxWidth first, relative layout support on mobile */}
        <div className="flex w-full flex-wrap items-center gap-x-3.5 gap-y-2 text-muted-foreground text-sm">
          <span className="inline-flex items-center gap-1.5">
            <Users className="size-4 shrink-0" />
            {isLoadingTotals ? (
              <Shimmer className="inline-block h-4 w-7 rounded-xs align-middle" />
            ) : (
              <strong className="text-foreground">{liveTotals.totalRegistrations}</strong>
            )}{" "}
            Registrants
          </span>
          <span className="select-none opacity-40">•</span>
          <span className="inline-flex items-center gap-1.5 text-teal-600 dark:text-teal-400">
            <Ticket className="size-4 shrink-0" />
            {isLoadingTotals ? (
              <Shimmer className="inline-block h-4 w-6 rounded-xs align-middle" />
            ) : (
              <strong>{totalExpected}</strong>
            )}{" "}
            Registered Attendee
          </span>
          {isCurationMode && (
            <>
              <span className="select-none opacity-40">•</span>
              <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="size-4 shrink-0" />
                {isLoadingTotals ? (
                  <Shimmer className="inline-block h-4 w-6 rounded-xs align-middle" />
                ) : (
                  <strong>{liveTotals.totalApproved}</strong>
                )}{" "}
                Approved
              </span>
            </>
          )}
          <span className="select-none opacity-40">•</span>
          <span className="inline-flex items-center gap-1.5 text-purple-600 dark:text-purple-400">
            <UserCheck className="size-4 shrink-0" />
            {isLoadingTotals ? (
              <Shimmer className="inline-block h-4 w-6 rounded-xs align-middle" />
            ) : (
              <strong>{liveTotals.totalCheckedIn}</strong>
            )}{" "}
            Checked In
          </span>
          {isCurationMode && !isLoadingTotals && totalExpected > 0 && (
            <>
              <span className="select-none opacity-40">•</span>
              <span
                className={cn("inline-flex items-center gap-1.5", getDropRateColorClass(dropRateNumber))}
                title={`${droppedCount} confirmed attendee${droppedCount === 1 ? "" : "s"} not checked in`}
              >
                <TrendingDown className="size-4 shrink-0" />
                <strong>{formattedDropRate}</strong> Drop Rate
                <span className="font-normal text-muted-foreground text-xs">({droppedCount} no-show)</span>
              </span>
            </>
          )}
          {isCurationMode && (
            <>
              <span className="select-none opacity-40">•</span>
              <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                <Clock className="size-4 shrink-0" />
                {isLoadingTotals ? (
                  <Shimmer className="inline-block h-4 w-6 rounded-xs align-middle" />
                ) : (
                  <strong>{liveTotals.totalPending}</strong>
                )}{" "}
                Pending
              </span>
              <span className="select-none opacity-40">•</span>
              <span className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400">
                <Hourglass className="size-4 shrink-0" />
                {isLoadingTotals ? (
                  <Shimmer className="inline-block h-4 w-6 rounded-xs align-middle" />
                ) : (
                  <strong>{liveTotals.totalWaitlisted}</strong>
                )}{" "}
                Waitlisted
              </span>
              <span className="select-none opacity-40">•</span>
              <span className="inline-flex items-center gap-1.5 text-destructive">
                <XCircle className="size-4 shrink-0" />
                {isLoadingTotals ? (
                  <Shimmer className="inline-block h-4 w-6 rounded-xs align-middle" />
                ) : (
                  <strong>{liveTotals.totalRejected}</strong>
                )}{" "}
                Rejected
              </span>
              <span className="select-none opacity-40">•</span>
              <span
                className="inline-flex items-center gap-1.5 text-sky-600 dark:text-sky-400"
                title={`${liveTotals.totalDeliveries} merchandise delivery request${liveTotals.totalDeliveries === 1 ? "" : "s"}${
                  liveTotals.totalDeliveriesPending > 0 ? ` (${liveTotals.totalDeliveriesPending} pending)` : ""
                }`}
              >
                <Truck className="size-4 shrink-0" />
                {isLoadingTotals ? (
                  <Shimmer className="inline-block h-4 w-6 rounded-xs align-middle" />
                ) : (
                  <strong>{liveTotals.totalDeliveries}</strong>
                )}{" "}
                Merchandise Delivery
                {!isLoadingTotals && liveTotals.totalDeliveriesPending > 0 && (
                  <span className="font-normal text-muted-foreground text-xs">
                    ({liveTotals.totalDeliveriesPending} pending)
                  </span>
                )}
              </span>
              <span className="select-none opacity-40">•</span>
              <span
                className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400"
                title={`${liveTotals.totalRefunds} refund request${liveTotals.totalRefunds === 1 ? "" : "s"}${
                  liveTotals.totalRefundsPending > 0 ? ` (${liveTotals.totalRefundsPending} waiting for approval)` : ""
                }`}
              >
                <RotateCcw className="size-4 shrink-0" />
                {isLoadingTotals ? (
                  <Shimmer className="inline-block h-4 w-6 rounded-xs align-middle" />
                ) : (
                  <strong>{liveTotals.totalRefunds}</strong>
                )}{" "}
                Refunds
                {!isLoadingTotals && liveTotals.totalRefundsPending > 0 && (
                  <span className="font-normal text-muted-foreground text-xs">
                    ({liveTotals.totalRefundsPending} pending)
                  </span>
                )}
              </span>
            </>
          )}
          {!isCurationMode && liveTotals.totalDeliveries > 0 && (
            <>
              <span className="select-none opacity-40">•</span>
              <span
                className="inline-flex items-center gap-1.5 text-sky-600 dark:text-sky-400"
                title={`${liveTotals.totalDeliveries} merchandise delivery request${liveTotals.totalDeliveries === 1 ? "" : "s"}${
                  liveTotals.totalDeliveriesPending > 0 ? ` (${liveTotals.totalDeliveriesPending} pending)` : ""
                }`}
              >
                <Truck className="size-4 shrink-0" />
                {isLoadingTotals ? (
                  <Shimmer className="inline-block h-4 w-6 rounded-xs align-middle" />
                ) : (
                  <strong>{liveTotals.totalDeliveries}</strong>
                )}{" "}
                Merchandise Delivery
                {!isLoadingTotals && liveTotals.totalDeliveriesPending > 0 && (
                  <span className="font-normal text-muted-foreground text-xs">
                    ({liveTotals.totalDeliveriesPending} pending)
                  </span>
                )}
              </span>
            </>
          )}
          {!isCurationMode && liveTotals.totalRefunds > 0 && (
            <>
              <span className="select-none opacity-40">•</span>
              <span
                className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400"
                title={`${liveTotals.totalRefunds} refund request${liveTotals.totalRefunds === 1 ? "" : "s"}`}
              >
                <RotateCcw className="size-4 shrink-0" />
                {isLoadingTotals ? (
                  <Shimmer className="inline-block h-4 w-6 rounded-xs align-middle" />
                ) : (
                  <strong>{liveTotals.totalRefunds}</strong>
                )}{" "}
                Refunds
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
