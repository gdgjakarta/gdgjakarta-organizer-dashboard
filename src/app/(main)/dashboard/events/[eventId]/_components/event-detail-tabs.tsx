"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  Award,
  Building2,
  Calendar,
  ClipboardList,
  CreditCard,
  FileSpreadsheet,
  HeartHandshake,
  Layers,
  Mail,
  Megaphone,
  MessageSquareHeart,
  Mic,
  MonitorPlay,
  Package,
  PackageCheck,
  Printer,
  Radio,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Ticket,
  TicketPercent,
  Truck,
  Users,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { hasTeamOperationalAccess, isExecutiveOrganizer } from "@/lib/auth-roles";
import { hasPaidTicketOrMerchandise } from "@/lib/events/registration-defaults";
import { ensureEventTickets } from "@/lib/events/ticket-templates";
import type {
  EventBundlePackage,
  EventMerchandiseItem,
  EventTicketTier,
  FirestoreEvent,
  FirestoreRegistration,
} from "@/lib/firestore/types";
import { useAuthStore } from "@/stores/auth/auth-provider";

import { AgendaTab } from "./agenda-tab";
import { BreakoutSessionsTab } from "./breakout-sessions-tab";
import { BundlesTab } from "./bundles-tab";
import { CertificatesTab } from "./certificates-tab";
import { CfpTab } from "./cfp/cfp-tab";
import { CustomFormTab } from "./custom-form-tab";
import { EmailTemplatesTab } from "./email-templates-tab";
import { EventPrinterTab } from "./event-printer-tab";
import { EventReportTab } from "./event-report-tab";
import { FeedbackTab } from "./feedback-tab";
import { HighlightsMediaTab } from "./highlights-media-tab";
import { LiveAgendaTab } from "./live-agenda-tab";
import { MerchandiseDeliveryTab } from "./merchandise-delivery-tab";
import { MerchandiseTab } from "./merchandise-tab";
import { OnTheSpotMerchTab } from "./on-the-spot-merch-tab";
import { PaymentGatewayTab } from "./payment-gateway-tab";
import { RefundsTab } from "./refunds-tab";
import { RegistrantsTab } from "./registrants-tab";
import { SpeakersTab } from "./speakers-tab";
import { SponsorsTab } from "./sponsors-tab";
import { StreamAccessTab } from "./stream-access-tab";
import { TicketsTab } from "./tickets-tab";
import { VolunteersTab } from "./volunteers/volunteers-tab";
import { VouchersTab } from "./vouchers-tab";

const TAB_TO_HASH: Record<string, string> = {
  registrants: "registrants",
  agenda: "agenda",
  "live-agenda": "live-agenda",
  "breakout-sessions": "breakout-sessions",
  "ots-merch": "ots-merch",
  form: "custom-form",
  tickets: "tickets",
  cfp: "cfp",
  volunteers: "volunteers",
  speakers: "speakers",
  sponsors: "sponsors",
  merch: "merchandise",
  bundles: "bundles",
  delivery: "delivery",
  refunds: "refunds",
  vouchers: "vouchers",
  payment: "payment-gateway",
  highlights: "highlights-media",
  emails: "email-templates",
  printer: "badge-printer",
  certificates: "certificates",
  stream: "stream",
  feedback: "feedback",
  report: "event-report",
};

const HASH_TO_TAB: Record<string, string> = Object.fromEntries(
  Object.entries(TAB_TO_HASH).flatMap(([tab, hash]) => [
    [hash, tab],
    [tab, tab],
  ]),
);

function resolveTabFromHash(rawHash: string): string | null {
  const normalized = rawHash.replace(/^#/, "").trim().toLowerCase();
  if (!normalized) return null;
  return HASH_TO_TAB[normalized] ?? null;
}

interface EventDetailTabsProps {
  eventId: string;
  event: FirestoreEvent;
  registrations: FirestoreRegistration[];
  initialRole?: string;
}

export function EventDetailTabs({ eventId, event, registrations, initialRole }: EventDetailTabsProps) {
  const user = useAuthStore((s) => s.user);
  const [activeEvent, setActiveEvent] = useState<FirestoreEvent>(event);
  const [activeRegistrations, setActiveRegistrations] = useState<FirestoreRegistration[]>(registrations);

  useEffect(() => {
    setActiveEvent(event);
  }, [event]);

  useEffect(() => {
    if (registrations.length > 0) {
      setActiveRegistrations(registrations);
    }
  }, [registrations]);

  useEffect(() => {
    if (!eventId) return;
    let unsubscribe: (() => void) | undefined;
    async function setupRegs() {
      try {
        const { subscribeEventRegistrations } = await import("@/lib/firestore/client");
        unsubscribe = subscribeEventRegistrations(String(eventId), (liveList) => {
          if (liveList && liveList.length > 0) {
            setActiveRegistrations(liveList);
          }
        });
      } catch (err) {
        console.warn("[EventDetailTabs] Failed to subscribe to registrations:", err);
      }
    }
    void setupRegs();
    return () => unsubscribe?.();
  }, [eventId]);

  useEffect(() => {
    if (!eventId) return;

    const handlePaymentEnvChange = (e: Event) => {
      const customEvent = e as CustomEvent<{ eventId: string; environment: "production" | "sandbox" }>;
      if (customEvent.detail && String(customEvent.detail.eventId) === String(eventId)) {
        setActiveEvent((prev) => ({
          ...prev,
          payment_environment: customEvent.detail.environment,
        }));
      }
    };

    const handleTicketsUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ eventId: string; tickets: EventTicketTier[] }>;
      if (customEvent.detail && String(customEvent.detail.eventId) === String(eventId)) {
        setActiveEvent((prev) => ({
          ...prev,
          tickets: ensureEventTickets(customEvent.detail.tickets),
        }));
      }
    };

    const handleMerchandiseUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ eventId: string; merchandise: EventMerchandiseItem[] }>;
      if (customEvent.detail && String(customEvent.detail.eventId) === String(eventId)) {
        setActiveEvent((prev) => ({
          ...prev,
          merchandise: customEvent.detail.merchandise,
        }));
      }
    };

    const handleBundlesUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ eventId: string; bundles: EventBundlePackage[] }>;
      if (customEvent.detail && String(customEvent.detail.eventId) === String(eventId)) {
        setActiveEvent((prev) => ({
          ...prev,
          bundles: customEvent.detail.bundles,
        }));
      }
    };

    const handleSessionsUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ eventId: string; sessions: FirestoreEvent["sessions"] }>;
      if (customEvent.detail && String(customEvent.detail.eventId) === String(eventId)) {
        setActiveEvent((prev) => ({
          ...prev,
          sessions: customEvent.detail.sessions,
        }));
      }
    };

    const handleAgendaUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ eventId: string; agenda: FirestoreEvent["agenda"] }>;
      if (customEvent.detail && String(customEvent.detail.eventId) === String(eventId)) {
        setActiveEvent((prev) => ({
          ...prev,
          agenda: customEvent.detail.agenda,
        }));
      }
    };

    window.addEventListener("gdg:payment-env-change", handlePaymentEnvChange);
    window.addEventListener("gdg:tickets-updated", handleTicketsUpdated);
    window.addEventListener("gdg:merchandise-updated", handleMerchandiseUpdated);
    window.addEventListener("gdg:bundles-updated", handleBundlesUpdated);
    window.addEventListener("gdg:sessions-updated", handleSessionsUpdated);
    window.addEventListener("gdg:agenda-updated", handleAgendaUpdated);

    let unsubscribe: (() => void) | undefined;
    async function setupSub() {
      try {
        const { subscribeFirestoreEventDoc } = await import("@/lib/firestore/client");
        unsubscribe = subscribeFirestoreEventDoc(String(eventId), (docData) => {
          if (docData) {
            setActiveEvent((prev) => ({
              ...prev,
              ...docData,
              title: prev.title || docData.title,
              start_date: prev.start_date || docData.start_date,
              end_date: prev.end_date || docData.end_date,
              venue: prev.venue ?? docData.venue,
              google_maps_url: docData.google_maps_url ?? prev.google_maps_url,
              venue_map_url: docData.venue_map_url ?? prev.venue_map_url,
              tickets: ensureEventTickets(docData.tickets ?? prev.tickets),
              sessions: docData.sessions ?? [],
              merchandise: docData.merchandise ?? prev.merchandise,
              agenda: docData.agenda !== undefined ? docData.agenda : prev.agenda,
              speakers: docData.speakers && docData.speakers.length > 0 ? docData.speakers : prev.speakers,
              video_url: prev.video_url || docData.video_url,
              highlight_video_url: docData.highlight_video_url ?? prev.highlight_video_url ?? prev.video_url,
              highlight_video_title: docData.highlight_video_title ?? prev.highlight_video_title,
              photo_album_url: docData.photo_album_url ?? prev.photo_album_url,
              photo_album_title: docData.photo_album_title ?? prev.photo_album_title,
              recap_description: docData.recap_description ?? prev.recap_description,
              drive_workspace: docData.drive_workspace ?? prev.drive_workspace,
            }));
          }
        });
      } catch (err) {
        console.warn("[EventDetailTabs] Failed to subscribe to Firestore event doc:", err);
      }
    }
    void setupSub();

    return () => {
      window.removeEventListener("gdg:payment-env-change", handlePaymentEnvChange);
      window.removeEventListener("gdg:tickets-updated", handleTicketsUpdated);
      window.removeEventListener("gdg:merchandise-updated", handleMerchandiseUpdated);
      window.removeEventListener("gdg:bundles-updated", handleBundlesUpdated);
      window.removeEventListener("gdg:sessions-updated", handleSessionsUpdated);
      window.removeEventListener("gdg:agenda-updated", handleAgendaUpdated);
      unsubscribe?.();
    };
  }, [eventId]);

  // Check if current user is an Executive Organizer or has Team Operational Access.
  // Executive Organizers manage forms, tickets, vouchers, merch, gateway, and emails.
  // Team members (Core Team, Team Member, Check-in Staff) have access to Registrants and Highlights & Media.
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

  const pendingRefundsCount = useMemo(() => {
    return activeRegistrations.filter((r) => r.refund_request?.status === "waiting_for_approval").length;
  }, [activeRegistrations]);

  const pendingDeliveryCount = useMemo(() => {
    return activeRegistrations.filter(
      (r) => r.delivery_request?.status === "pending_review" || r.delivery_request?.status === "pending_payment",
    ).length;
  }, [activeRegistrations]);

  const totalDeliveryCount = useMemo(() => {
    return activeRegistrations.filter((r) => Boolean(r.delivery_request)).length;
  }, [activeRegistrations]);

  // Financial & payment features check: paid registration, merchandise to purchase, or commitment fee
  const hasPaidFeatures = useMemo(() => {
    return (
      hasPaidTicketOrMerchandise(activeEvent) ||
      activeRegistrations.some(
        (r) =>
          r.ticket_type === "paid" ||
          r.ticket_type === "commitment_fee" ||
          (typeof r.ticket_price === "number" && r.ticket_price > 0) ||
          Boolean(r.refund_request) ||
          (typeof r.payment_status === "string" && r.payment_status === "paid"),
      )
    );
  }, [activeEvent, activeRegistrations]);

  // Merchandise delivery check: show delivery tab whenever event or attendees have merchandise
  const hasMerchandise = useMemo(() => {
    const eventHasMerch = (activeEvent.merchandise?.length ?? 0) > 0;
    const eventHasBundleMerch = (activeEvent.bundles ?? []).some((b) => (b.merchandise_items?.length ?? 0) > 0);
    const regHasMerch = activeRegistrations.some((r) =>
      Boolean(r.delivery_request || (r.selected_merchandise && r.selected_merchandise.length > 0)),
    );
    return eventHasMerch || eventHasBundleMerch || regHasMerch;
  }, [activeEvent, activeRegistrations]);

  const agendaActivitiesCount = useMemo(() => {
    if (activeEvent.presentation_slides && activeEvent.presentation_slides.length > 0) {
      return activeEvent.presentation_slides.length;
    }
    if (!activeEvent.agenda) return 0;
    const days = (activeEvent.agenda as { days?: Array<{ items?: unknown[]; agenda?: unknown[] }> }).days;
    if (Array.isArray(days)) {
      return days.reduce((sum, d) => sum + (d.items?.length ?? d.agenda?.length ?? 0), 0);
    }
    if (Array.isArray(activeEvent.agenda)) {
      return activeEvent.agenda.length;
    }
    return 0;
  }, [activeEvent.agenda, activeEvent.presentation_slides]);

  const breakoutSessionsCount = useMemo(() => {
    if (Array.isArray(activeEvent.sessions) && activeEvent.sessions.length > 0) {
      return activeEvent.sessions.length;
    }
    const days = (activeEvent.agenda as { days?: Array<unknown> }).days;
    if (Array.isArray(days) && days.length > 1) {
      return days.length;
    }
    if (Array.isArray(activeEvent.agenda) && activeEvent.agenda.length > 1) {
      return activeEvent.agenda.length;
    }
    return 0;
  }, [activeEvent.sessions, activeEvent.agenda]);

  const allowedTabs = useMemo(() => {
    const allowed = new Set<string>(["agenda", "highlights"]);
    if (hasTeamAccess) {
      allowed.add("registrants");
      allowed.add("live-agenda");
      allowed.add("breakout-sessions");
      allowed.add("ots-merch");
      allowed.add("cfp");
    }
    if (isOrganizer) {
      allowed.add("volunteers");
      allowed.add("form");
      allowed.add("tickets");
      allowed.add("speakers");
      allowed.add("sponsors");
      allowed.add("merch");
      allowed.add("bundles");
      allowed.add("emails");
      allowed.add("printer");
      allowed.add("certificates");
      allowed.add("stream");
      allowed.add("feedback");
      allowed.add("report");
      if (hasMerchandise) allowed.add("delivery");
      if (hasPaidFeatures) {
        allowed.add("refunds");
        allowed.add("vouchers");
        allowed.add("payment");
      }
    }
    return allowed;
  }, [hasTeamAccess, isOrganizer, hasMerchandise, hasPaidFeatures]);

  const defaultTab = hasTeamAccess ? "registrants" : "agenda";
  const [activeTab, setActiveTab] = useState<string>(defaultTab);

  const handleTabChange = useCallback((nextTab: string) => {
    setActiveTab(nextTab);
    if (typeof window !== "undefined") {
      const hash = TAB_TO_HASH[nextTab] ?? nextTab;
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${hash}`);
    }
  }, []);

  useEffect(() => {
    const syncFromHash = () => {
      const resolved = resolveTabFromHash(window.location.hash);
      if (resolved && allowedTabs.has(resolved)) {
        setActiveTab(resolved);
      }
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, [allowedTabs]);

  useEffect(() => {
    const handleSwitchTab = (e: Event) => {
      const customEvent = e as CustomEvent<string | { tab: string }>;
      const tab = typeof customEvent.detail === "string" ? customEvent.detail : customEvent.detail?.tab;
      if (tab) {
        handleTabChange(tab);
      }
    };
    window.addEventListener("gdg:switch-tab", handleSwitchTab);
    return () => window.removeEventListener("gdg:switch-tab", handleSwitchTab);
  }, [handleTabChange]);

  return (
    <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-6">
      <div className="scrollbar-none -mx-1 w-full overflow-x-auto px-1 pb-1 sm:mx-0 sm:px-0">
        <TabsList className="inline-flex h-9 w-max items-center justify-start gap-1 rounded-lg bg-muted p-1 text-muted-foreground group-data-horizontal/tabs:h-9">
          {hasTeamAccess && (
            <TabsTrigger
              id="tab-trigger-registrants"
              data-value="registrants"
              value="registrants"
              className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
            >
              <Users className="size-4" />
              Registrants
            </TabsTrigger>
          )}

          <TabsTrigger
            id="tab-trigger-agenda"
            data-value="agenda"
            value="agenda"
            className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
          >
            <Calendar className="size-4" />
            Agenda
            {agendaActivitiesCount > 0 && (
              <Badge variant="secondary" className="ml-0.5 h-4 px-1.5 text-[10px]">
                {agendaActivitiesCount}
              </Badge>
            )}
          </TabsTrigger>

          {hasTeamAccess && (
            <>
              <TabsTrigger
                id="tab-trigger-breakout-sessions"
                data-value="breakout-sessions"
                value="breakout-sessions"
                className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
              >
                <Layers className="size-4" />
                Breakout Session
                {breakoutSessionsCount > 0 && (
                  <Badge variant="secondary" className="ml-0.5 h-4 px-1.5 text-[10px]">
                    {breakoutSessionsCount}
                  </Badge>
                )}
              </TabsTrigger>

              <TabsTrigger
                id="tab-trigger-live-agenda"
                data-value="live-agenda"
                value="live-agenda"
                className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
              >
                <MonitorPlay className="size-4" />
                Live Agenda
              </TabsTrigger>

              <TabsTrigger
                id="tab-trigger-ots-merch"
                data-value="ots-merch"
                value="ots-merch"
                className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
              >
                <ShoppingBag className="size-4" />
                OTS Merch
              </TabsTrigger>

              <TabsTrigger
                id="tab-trigger-cfp"
                data-value="cfp"
                value="cfp"
                className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
              >
                <Megaphone className="size-4" />
                Call for Speakers
              </TabsTrigger>
            </>
          )}

          {isOrganizer && (
            <>
              <TabsTrigger
                id="tab-trigger-volunteers"
                data-value="volunteers"
                value="volunteers"
                className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
              >
                <HeartHandshake className="size-4" />
                Volunteers
              </TabsTrigger>
              <TabsTrigger
                id="tab-trigger-form"
                data-value="form"
                value="form"
                className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
              >
                <FileSpreadsheet className="size-4" />
                Registration Form
              </TabsTrigger>
              <TabsTrigger
                id="tab-trigger-tickets"
                data-value="tickets"
                value="tickets"
                className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
              >
                <Ticket className="size-4" />
                Tickets
              </TabsTrigger>
              <TabsTrigger
                id="tab-trigger-speakers"
                data-value="speakers"
                value="speakers"
                className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
              >
                <Mic className="size-4" />
                Speakers
              </TabsTrigger>
              <TabsTrigger
                id="tab-trigger-sponsors"
                data-value="sponsors"
                value="sponsors"
                className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
              >
                <Building2 className="size-4" />
                Sponsors
              </TabsTrigger>
              <TabsTrigger
                id="tab-trigger-merch"
                data-value="merch"
                value="merch"
                className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
              >
                <Package className="size-4" />
                Merchandise
              </TabsTrigger>
              <TabsTrigger
                id="tab-trigger-bundles"
                data-value="bundles"
                value="bundles"
                className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
              >
                <PackageCheck className="size-4" />
                Bundles
              </TabsTrigger>
              {hasMerchandise && (
                <TabsTrigger
                  id="tab-trigger-delivery"
                  data-value="delivery"
                  value="delivery"
                  className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
                >
                  <Truck className="size-4" />
                  Merchandise Delivery
                  {(pendingDeliveryCount > 0 || totalDeliveryCount > 0) && (
                    <Badge
                      variant="secondary"
                      className="ml-1 h-4 bg-amber-500/20 px-1.5 text-[10px] text-amber-700 dark:text-amber-300"
                    >
                      {pendingDeliveryCount > 0 ? pendingDeliveryCount : totalDeliveryCount}
                    </Badge>
                  )}
                </TabsTrigger>
              )}
              {hasPaidFeatures && (
                <>
                  <TabsTrigger
                    id="tab-trigger-refunds"
                    data-value="refunds"
                    value="refunds"
                    className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
                  >
                    <RotateCcw className="size-4" />
                    Refunds
                    {pendingRefundsCount > 0 && (
                      <Badge
                        variant="secondary"
                        className="ml-1 h-4 bg-amber-500/20 px-1.5 text-[10px] text-amber-700 dark:text-amber-300"
                      >
                        {pendingRefundsCount}
                      </Badge>
                    )}
                  </TabsTrigger>
                  <TabsTrigger
                    id="tab-trigger-vouchers"
                    data-value="vouchers"
                    value="vouchers"
                    className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
                  >
                    <TicketPercent className="size-4" />
                    Vouchers
                  </TabsTrigger>
                  <TabsTrigger
                    id="tab-trigger-payment"
                    data-value="payment"
                    value="payment"
                    className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
                  >
                    <CreditCard className="size-4" />
                    Payment Gateway
                  </TabsTrigger>
                </>
              )}
            </>
          )}

          {isOrganizer && (
            <>
              <TabsTrigger
                id="tab-trigger-emails"
                data-value="emails"
                value="emails"
                className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
              >
                <Mail className="size-4" />
                Email Templates
              </TabsTrigger>
              <TabsTrigger
                id="tab-trigger-printer"
                data-value="printer"
                value="printer"
                className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
              >
                <Printer className="size-4" />
                Badge Printer
              </TabsTrigger>
              <TabsTrigger
                id="tab-trigger-certificates"
                data-value="certificates"
                value="certificates"
                className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
              >
                <Award className="size-4" />
                Certificates
              </TabsTrigger>
              <TabsTrigger
                id="tab-trigger-stream"
                data-value="stream"
                value="stream"
                className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
              >
                <Radio className="size-4" />
                Stream
              </TabsTrigger>
              <TabsTrigger
                id="tab-trigger-feedback"
                data-value="feedback"
                value="feedback"
                className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
              >
                <MessageSquareHeart className="size-4" />
                Feedback
              </TabsTrigger>
            </>
          )}

          <TabsTrigger
            id="tab-trigger-highlights"
            data-value="highlights"
            value="highlights"
            className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
          >
            <Sparkles className="size-4" />
            Highlights & Media
          </TabsTrigger>

          {isOrganizer && (
            <TabsTrigger
              id="tab-trigger-report"
              data-value="report"
              value="report"
              className="flex-none gap-1.5 px-3 py-1.5 text-xs sm:text-sm"
            >
              <ClipboardList className="size-4" />
              Event Report
            </TabsTrigger>
          )}
        </TabsList>
      </div>

      {hasTeamAccess && (
        <>
          <TabsContent value="registrants" className="space-y-4">
            <RegistrantsTab
              eventId={eventId}
              registrations={activeRegistrations}
              event={activeEvent}
              onSwitchTab={setActiveTab}
            />
          </TabsContent>

          <TabsContent value="breakout-sessions" className="space-y-4">
            <BreakoutSessionsTab eventId={eventId} event={activeEvent} registrations={activeRegistrations} />
          </TabsContent>

          <TabsContent value="live-agenda" className="space-y-4">
            <LiveAgendaTab eventId={eventId} event={activeEvent} isExecutiveOrganizer={isOrganizer} />
          </TabsContent>

          <TabsContent value="ots-merch" className="space-y-4">
            <OnTheSpotMerchTab event={activeEvent} registrations={activeRegistrations} />
          </TabsContent>
        </>
      )}

      {isOrganizer && (
        <>
          <TabsContent value="form" className="space-y-4">
            <CustomFormTab event={activeEvent} onSwitchTab={setActiveTab} />
          </TabsContent>

          <TabsContent value="tickets" className="space-y-4">
            <TicketsTab event={activeEvent} />
          </TabsContent>

          <TabsContent value="speakers" className="space-y-4">
            <SpeakersTab eventId={eventId} event={activeEvent} />
          </TabsContent>

          <TabsContent value="sponsors" className="space-y-4">
            <SponsorsTab event={activeEvent} />
          </TabsContent>

          <TabsContent value="merch" className="space-y-4">
            <MerchandiseTab event={activeEvent} />
          </TabsContent>

          <TabsContent value="bundles" className="space-y-4">
            <BundlesTab event={activeEvent} />
          </TabsContent>

          {hasMerchandise && (
            <TabsContent value="delivery" className="space-y-4">
              <MerchandiseDeliveryTab event={activeEvent} eventId={eventId} />
            </TabsContent>
          )}

          {hasPaidFeatures && (
            <>
              <TabsContent value="refunds" className="space-y-4">
                <RefundsTab event={activeEvent} eventId={eventId} registrations={activeRegistrations} />
              </TabsContent>

              <TabsContent value="vouchers" className="space-y-4">
                <VouchersTab event={activeEvent} registrations={activeRegistrations} />
              </TabsContent>

              <TabsContent value="payment" className="space-y-4">
                <PaymentGatewayTab event={activeEvent} />
              </TabsContent>
            </>
          )}
        </>
      )}

      {hasTeamAccess && (
        <TabsContent value="cfp" className="space-y-4">
          <CfpTab eventId={eventId} event={activeEvent} isExecutiveOrganizer={isOrganizer} />
        </TabsContent>
      )}

      <TabsContent value="agenda" className="space-y-4">
        <AgendaTab event={activeEvent} />
      </TabsContent>

      <TabsContent value="highlights" className="space-y-4">
        <HighlightsMediaTab event={activeEvent} />
      </TabsContent>

      {isOrganizer && (
        <>
          <TabsContent value="volunteers" className="space-y-4">
            <VolunteersTab eventId={eventId} event={activeEvent} />
          </TabsContent>

          <TabsContent value="emails" className="space-y-4">
            <EmailTemplatesTab event={activeEvent} />
          </TabsContent>

          <TabsContent value="printer" className="space-y-4">
            <EventPrinterTab event={activeEvent} registrations={activeRegistrations} />
          </TabsContent>

          <TabsContent value="certificates" className="space-y-4">
            <CertificatesTab event={activeEvent} registrations={activeRegistrations} />
          </TabsContent>

          <TabsContent value="stream" className="space-y-4">
            <StreamAccessTab eventId={eventId} event={activeEvent} />
          </TabsContent>

          <TabsContent value="feedback" className="space-y-4">
            <FeedbackTab event={activeEvent} />
          </TabsContent>

          <TabsContent value="report" className="space-y-4">
            <EventReportTab event={activeEvent} registrations={activeRegistrations} />
          </TabsContent>
        </>
      )}
    </Tabs>
  );
}
