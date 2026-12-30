"use client";

import { useEffect, useMemo, useState, useTransition } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronsUpDown,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FolderOpen,
  Globe,
  Loader2,
  MapPin,
  MonitorPlay,
  QrCode,
  Radio,
  RefreshCw,
  RotateCcw,
  Share2,
  Truck,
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

function getDropRateBadgeClass(rate: number): string {
  if (rate > 60) return "border-rose-500/20 bg-rose-500/10";
  if (rate > 35) return "border-amber-500/20 bg-amber-500/10";
  return "border-emerald-500/20 bg-emerald-500/10";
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
  const attendanceRateNumber = totalExpected > 0 ? Math.min(100, (totalCheckedIn / totalExpected) * 100) : 0;
  const formattedAttendanceRate = `${attendanceRateNumber % 1 === 0 ? attendanceRateNumber.toFixed(0) : attendanceRateNumber.toFixed(1)}%`;

  const hasDriveWorkspace = Boolean(
    eventData.drive_workspace?.root_folder_url || eventData.drive_workspace?.trix_file_url,
  );

  const switchToTab = (tabId: string) => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent("gdg:switch-tab", { detail: tabId }));
  };

  const dropRateBadgeClass = getDropRateBadgeClass(dropRateNumber);
  const registrantsSummaryText = isCurationMode
    ? `${liveTotals.totalApproved} Approved · ${liveTotals.totalPending} Pending · ${liveTotals.totalWaitlisted} Waitlisted`
    : `${totalExpected} Registered Attendee`;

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
    <div className="flex min-w-0 flex-col gap-4 border-b pb-5">
      {/* Row 1: Breadcrumb, Event Switcher & 5 Consolidated Actions */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            asChild
            className="-ml-2 gap-1.5 text-muted-foreground hover:text-foreground"
          >
            <Link href="/dashboard/events">
              <ArrowLeft className="size-4" />
              Events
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
                className="h-8 max-w-[min(240px,calc(100vw-8.5rem))] gap-2 px-2.5 font-medium text-foreground hover:bg-muted sm:max-w-[340px]"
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
            <PopoverContent align="start" className="w-[min(340px,calc(100vw-2rem))] p-0 sm:w-[400px]">
              <Command>
                <CommandInput placeholder="Switch event by title or date..." />
                <CommandList className="max-h-80">
                  {isLoadingSwitcher ? (
                    <div className="space-y-1.5 p-2" aria-busy="true">
                      {["ev-1", "ev-2", "ev-3"].map((key) => (
                        <div key={key} className="flex items-center gap-2.5 px-2 py-1.5">
                          <Shimmer className="size-8 shrink-0 rounded-md" />
                          <div className="flex-1 space-y-1.5">
                            <Shimmer className="h-2.5 w-20 rounded-xs" />
                            <Shimmer className="h-3.5 w-44 rounded-xs" />
                          </div>
                        </div>
                      ))}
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

        {/* 5 Consolidated Actions */}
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

          {(event.id || liveBevyUrl || isOrganizer) && (
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1.5">
                  <Share2 className="size-3.5" />
                  <span className="hidden sm:inline">Share &amp; Links</span>
                  <span className="sm:hidden">Share</span>
                  <ChevronDown className="size-3 opacity-60" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[min(18rem,calc(100vw-2rem))] space-y-3 p-3">
                {event.id && (
                  <div className="space-y-1.5">
                    <p className="px-1 font-medium text-muted-foreground text-xs">Community Live Page</p>
                    <div className="flex flex-col gap-1">
                      <Button variant="ghost" size="sm" asChild className="h-8 justify-start gap-2 px-2">
                        <Link href={`/events/${event.id}`} target="_blank" rel="noopener noreferrer">
                          <Eye className="size-3.5 text-muted-foreground" />
                          Open Live Page
                          <ExternalLink className="ml-auto size-3 opacity-50" />
                        </Link>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleCopyLivePage}
                        className="h-8 justify-start gap-2 px-2"
                      >
                        <Copy className="size-3.5 text-muted-foreground" />
                        Copy Link
                      </Button>
                    </div>
                    <div className="border-t pt-2">
                      <p className="mb-1.5 px-1 font-medium text-muted-foreground text-xs">Venue Live Agenda</p>
                      <div className="flex flex-col gap-1">
                        <Button variant="ghost" size="sm" asChild className="h-8 justify-start gap-2 px-2">
                          <Link
                            href={`/events/${encodeURIComponent(event.id)}/live-agenda`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <MonitorPlay className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                            Open Live Agenda
                            <ExternalLink className="ml-auto size-3 opacity-50" />
                          </Link>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={handleCopyLiveAgendaLink}
                          className="h-8 justify-start gap-2 px-2"
                        >
                          <Copy className="size-3.5 text-muted-foreground" />
                          Copy Live Agenda Link
                        </Button>
                      </div>
                    </div>
                  </div>
                )}

                {liveBevyUrl && (
                  <>
                    {event.id && <div className="border-t" />}
                    <div className="space-y-1.5">
                      <p className="px-1 font-medium text-muted-foreground text-xs">Bevy Chapter Page</p>
                      <div className="flex flex-col gap-1">
                        <Button variant="ghost" size="sm" asChild className="h-8 justify-start gap-2 px-2">
                          <a href={liveBevyUrl} target="_blank" rel="noopener noreferrer">
                            <Globe className="size-3.5 text-muted-foreground" />
                            Open Bevy Page
                            <ExternalLink className="ml-auto size-3 opacity-50" />
                          </a>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={handleCopyLiveBevyPage}
                          className="h-8 justify-start gap-2 px-2"
                        >
                          <Copy className="size-3.5 text-muted-foreground" />
                          Copy Link
                        </Button>
                      </div>
                    </div>
                  </>
                )}

                {isOrganizer && (
                  <>
                    {(event.id || liveBevyUrl) && <div className="border-t" />}
                    <div className="space-y-2">
                      <p className="px-1 font-medium text-muted-foreground text-xs">Quick Tools</p>
                      <div className="flex flex-wrap items-center gap-2 px-1">
                        <EventShortLinkButton event={event} isOrganizer={isOrganizer} />
                        <EventFeedbackLinkButton event={eventData} isOrganizer={isOrganizer} />
                      </div>
                    </div>
                  </>
                )}
              </PopoverContent>
            </Popover>
          )}

          {(hasDriveWorkspace || isOrganizer || (hasTeamAccess && event.id)) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1.5">
                  <FolderOpen className="size-3.5" />
                  <span className="hidden sm:inline">Workspace</span>
                  <span className="sm:hidden">Tools</span>
                  <ChevronDown className="size-3 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                {hasDriveWorkspace && (
                  <>
                    <DropdownMenuLabel className="font-normal text-muted-foreground text-xs">
                      Google Drive Workspace
                    </DropdownMenuLabel>
                    {eventData.drive_workspace?.root_folder_url && (
                      <DropdownMenuItem asChild>
                        <a
                          href={eventData.drive_workspace.root_folder_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={eventData.drive_workspace.root_folder_name || "Open Event Drive Folder"}
                        >
                          <FolderOpen className="mr-2 size-3.5 text-primary" />
                          Event Drive
                          <ExternalLink className="ml-auto size-3 opacity-50" />
                        </a>
                      </DropdownMenuItem>
                    )}
                    {eventData.drive_workspace?.trix_file_url && (
                      <DropdownMenuItem asChild>
                        <a
                          href={eventData.drive_workspace.trix_file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={eventData.drive_workspace.trix_file_name || "Open Event Trix Spreadsheet"}
                        >
                          <FileSpreadsheet className="mr-2 size-3.5 text-emerald-600 dark:text-emerald-400" />
                          Event Trix
                          <ExternalLink className="ml-auto size-3 opacity-50" />
                        </a>
                      </DropdownMenuItem>
                    )}
                  </>
                )}

                {hasDriveWorkspace && hasTeamAccess && event.id && <DropdownMenuSeparator />}

                {hasTeamAccess && event.id && (
                  <>
                    <DropdownMenuLabel className="font-normal text-muted-foreground text-xs">
                      Venue Display
                    </DropdownMenuLabel>
                    <DropdownMenuItem asChild>
                      <Link
                        href={`/events/${encodeURIComponent(event.id)}/live-agenda`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <MonitorPlay className="mr-2 size-3.5 text-emerald-600 dark:text-emerald-400" />
                        Open Live Agenda
                        <ExternalLink className="ml-auto size-3 opacity-50" />
                      </Link>
                    </DropdownMenuItem>
                  </>
                )}

                {(hasDriveWorkspace || (hasTeamAccess && event.id)) && isOrganizer && <DropdownMenuSeparator />}

                {isOrganizer && (
                  <>
                    <DropdownMenuLabel className="font-normal text-muted-foreground text-xs">
                      DOKU Portals
                    </DropdownMenuLabel>
                    <DropdownMenuItem asChild>
                      <a href="https://sandbox.doku.com/qris-simulator/" target="_blank" rel="noopener noreferrer">
                        <QrCode className="mr-2 size-3.5 text-primary" />
                        DOKU QRIS Simulator
                      </a>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <a href="https://sandbox.doku.com/bo/dashboard" target="_blank" rel="noopener noreferrer">
                        <CreditCard className="mr-2 size-3.5 text-amber-500" />
                        DOKU Sandbox Dashboard
                      </a>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <a href="https://dashboard.doku.com/bo/dashboard" target="_blank" rel="noopener noreferrer">
                        <CreditCard className="mr-2 size-3.5 text-emerald-600 dark:text-emerald-400" />
                        DOKU Production Dashboard
                      </a>
                    </DropdownMenuItem>
                  </>
                )}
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

      {/* Row 2: Event Hero Card */}
      <div className="flex flex-col gap-4 rounded-xl border bg-muted/30 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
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

            {isCurationMode && (
              <Badge
                variant="outline"
                className="border-amber-500/20 bg-amber-500/10 px-2 py-0.5 font-medium text-amber-600 text-xs dark:text-amber-400"
              >
                Curation Mode
              </Badge>
            )}
          </div>

          <h1 className="break-words font-bold text-foreground text-xl tracking-tight sm:text-2xl">
            {eventData.title}
          </h1>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground text-sm">
            <span className="inline-flex min-w-0 items-center gap-1.5 break-words">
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
                  className="inline-flex min-w-0 items-center gap-1.5 break-words transition-colors hover:text-foreground hover:underline"
                  title={`Open in Google Maps: ${[event.venue.name, event.venue.address, event.venue.city].filter(Boolean).join(", ")}`}
                >
                  <MapPin className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span className="min-w-0 break-words">
                    {event.venue.name}
                    {event.venue.city ? `, ${event.venue.city}` : ""}
                  </span>
                  <ExternalLink className="size-3 shrink-0 opacity-60" />
                </a>
              </>
            )}
          </div>
        </div>

        {/* Compact Live Attendance Card */}
        <div className="w-full min-w-0 shrink-0 space-y-2 rounded-lg border bg-card px-4 py-3 lg:w-60">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-muted-foreground text-xs">Live Attendance</span>
            {isLoadingTotals ? (
              <Shimmer className="h-4 w-10 rounded-xs" />
            ) : (
              <span className="font-semibold text-foreground text-sm tabular-nums">{formattedAttendanceRate}</span>
            )}
          </div>

          {isLoadingTotals ? (
            <Shimmer className="h-2 w-full rounded-full" />
          ) : (
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${attendanceRateNumber}%` }}
              />
            </div>
          )}

          <div className="text-muted-foreground text-xs">
            {isLoadingTotals ? (
              <Shimmer className="inline-block h-3 w-40 max-w-full rounded-xs align-middle" />
            ) : (
              `${totalCheckedIn} checked in of ${totalExpected} expected`
            )}
          </div>
        </div>
      </div>

      {/* Row 3: 4-Column Clickable KPI Summary Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: Total Registrants */}
        <button
          type="button"
          onClick={() => switchToTab("registrants")}
          className="flex min-w-0 flex-col items-start gap-1.5 rounded-xl border bg-card p-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-muted-foreground text-xs">Total Registrants</span>
            {isCurationMode && !isLoadingTotals && liveTotals.totalRejected > 0 && (
              <Badge
                variant="outline"
                className="border-destructive/20 bg-destructive/10 px-1.5 py-0 font-medium text-[11px] text-destructive"
              >
                {liveTotals.totalRejected} Rejected
              </Badge>
            )}
          </div>

          <div className="font-bold text-2xl text-foreground tabular-nums tracking-tight">
            {isLoadingTotals ? <Shimmer className="my-0.5 h-7 w-14 rounded-xs" /> : liveTotals.totalRegistrations}
          </div>

          <div className="text-muted-foreground text-xs">
            {isLoadingTotals ? (
              <Shimmer className="inline-block h-3 w-36 max-w-full rounded-xs align-middle" />
            ) : (
              registrantsSummaryText
            )}
          </div>
        </button>

        {/* Card 2: Checked In & Drop Rate */}
        <button
          type="button"
          onClick={() => switchToTab("registrants")}
          className="flex min-w-0 flex-col items-start gap-1.5 rounded-xl border bg-card p-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-muted-foreground text-xs">Checked In &amp; Drop Rate</span>
            {isLoadingTotals ? (
              <Shimmer className="h-5 w-20 rounded-full" />
            ) : (
              <Badge
                variant="outline"
                className={cn(
                  "px-1.5 py-0 font-medium text-[11px]",
                  dropRateBadgeClass,
                  getDropRateColorClass(dropRateNumber),
                )}
                title={`${droppedCount} confirmed attendee${droppedCount === 1 ? "" : "s"} not checked in`}
              >
                {formattedDropRate} Drop Rate
              </Badge>
            )}
          </div>

          <div className="font-bold text-2xl text-foreground tabular-nums tracking-tight">
            {isLoadingTotals ? <Shimmer className="my-0.5 h-7 w-14 rounded-xs" /> : totalCheckedIn}
          </div>

          <div className="text-muted-foreground text-xs">
            {isLoadingTotals ? (
              <Shimmer className="inline-block h-3 w-36 max-w-full rounded-xs align-middle" />
            ) : (
              `${totalExpected} expected (${droppedCount} no-show)`
            )}
          </div>
        </button>

        {/* Card 3: Merchandise Delivery */}
        {isOrganizer ? (
          <button
            type="button"
            onClick={() => switchToTab("delivery")}
            className="flex min-w-0 flex-col items-start gap-1.5 rounded-xl border bg-card p-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground text-xs">
                <Truck className="size-3.5 shrink-0" />
                Merchandise Delivery
              </span>
              {!isLoadingTotals && liveTotals.totalDeliveriesPending > 0 && (
                <Badge
                  variant="outline"
                  className="border-amber-500/20 bg-amber-500/10 px-1.5 py-0 font-medium text-[11px] text-amber-600 dark:text-amber-400"
                >
                  {liveTotals.totalDeliveriesPending} Pending
                </Badge>
              )}
            </div>

            <div className="font-bold text-2xl text-foreground tabular-nums tracking-tight">
              {isLoadingTotals ? <Shimmer className="my-0.5 h-7 w-14 rounded-xs" /> : liveTotals.totalDeliveries}
            </div>

            <p className="text-muted-foreground text-xs">Click to open Delivery queue →</p>
          </button>
        ) : (
          <div className="flex min-w-0 flex-col items-start gap-1.5 rounded-xl border bg-card p-4 text-left">
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground text-xs">
                <Truck className="size-3.5 shrink-0" />
                Merchandise Delivery
              </span>
              {!isLoadingTotals && liveTotals.totalDeliveriesPending > 0 && (
                <Badge
                  variant="outline"
                  className="border-amber-500/20 bg-amber-500/10 px-1.5 py-0 font-medium text-[11px] text-amber-600 dark:text-amber-400"
                >
                  {liveTotals.totalDeliveriesPending} Pending
                </Badge>
              )}
            </div>

            <div className="font-bold text-2xl text-foreground tabular-nums tracking-tight">
              {isLoadingTotals ? <Shimmer className="my-0.5 h-7 w-14 rounded-xs" /> : liveTotals.totalDeliveries}
            </div>

            <p className="text-muted-foreground text-xs">Organizer access required</p>
          </div>
        )}

        {/* Card 4: Refund Requests */}
        {isOrganizer ? (
          <button
            type="button"
            onClick={() => switchToTab("refunds")}
            className="flex min-w-0 flex-col items-start gap-1.5 rounded-xl border bg-card p-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground text-xs">
                <RotateCcw className="size-3.5 shrink-0" />
                Refund Requests
              </span>
              {!isLoadingTotals && liveTotals.totalRefundsPending > 0 && (
                <Badge
                  variant="outline"
                  className="border-rose-500/20 bg-rose-500/10 px-1.5 py-0 font-medium text-[11px] text-rose-600 dark:text-rose-400"
                >
                  {liveTotals.totalRefundsPending} Pending
                </Badge>
              )}
            </div>

            <div className="font-bold text-2xl text-foreground tabular-nums tracking-tight">
              {isLoadingTotals ? <Shimmer className="my-0.5 h-7 w-14 rounded-xs" /> : liveTotals.totalRefunds}
            </div>

            <p className="text-muted-foreground text-xs">Click to review Refunds →</p>
          </button>
        ) : (
          <div className="flex min-w-0 flex-col items-start gap-1.5 rounded-xl border bg-card p-4 text-left">
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground text-xs">
                <RotateCcw className="size-3.5 shrink-0" />
                Refund Requests
              </span>
              {!isLoadingTotals && liveTotals.totalRefundsPending > 0 && (
                <Badge
                  variant="outline"
                  className="border-rose-500/20 bg-rose-500/10 px-1.5 py-0 font-medium text-[11px] text-rose-600 dark:text-rose-400"
                >
                  {liveTotals.totalRefundsPending} Pending
                </Badge>
              )}
            </div>

            <div className="font-bold text-2xl text-foreground tabular-nums tracking-tight">
              {isLoadingTotals ? <Shimmer className="my-0.5 h-7 w-14 rounded-xs" /> : liveTotals.totalRefunds}
            </div>

            <p className="text-muted-foreground text-xs">Organizer access required</p>
          </div>
        )}
      </div>
    </div>
  );
}
