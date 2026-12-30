"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { Tabs, TabsContent } from "@/components/ui/tabs";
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
import { useEventSidebarStore } from "@/stores/event-sidebar-store";

import { AgendaTab } from "./agenda-tab";
import { BreakoutSessionsTab } from "./breakout-sessions-tab";
import { BundlesTab } from "./bundles-tab";
import { CertificatesTab } from "./certificates-tab";
import { CfpTab } from "./cfp/cfp-tab";
import { CustomFormTab } from "./custom-form-tab";
import { EmailTemplatesTab } from "./email-templates-tab";
import { EventPrinterTab } from "./event-printer-tab";
import { EventReportTab } from "./event-report-tab";
import { type EventTabBadge, getVisibleEventTabGroups, resolveTabFromHash, TAB_TO_HASH } from "./event-tab-registry";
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
import { TransfersTab } from "./transfers-tab";
import { VolunteersTab } from "./volunteers/volunteers-tab";
import { VouchersTab } from "./vouchers-tab";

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
    if (!activeEvent.agenda) return 0;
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
      allowed.add("transfers");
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

  const setEventSidebar = useEventSidebarStore((s) => s.setEventSidebar);
  const clearEventSidebar = useEventSidebarStore((s) => s.clearEventSidebar);

  const visibleSidebarGroups = useMemo(() => {
    const badges: Partial<Record<string, EventTabBadge>> = {};
    if (activeRegistrations.length > 0) {
      badges.registrants = { count: activeRegistrations.length };
    }
    if (agendaActivitiesCount > 0) {
      badges.agenda = { count: agendaActivitiesCount };
    }
    if (breakoutSessionsCount > 0) {
      badges["breakout-sessions"] = { count: breakoutSessionsCount };
    }
    const deliveryBadgeCount = pendingDeliveryCount > 0 ? pendingDeliveryCount : totalDeliveryCount;
    if (deliveryBadgeCount > 0) {
      badges.delivery = { count: deliveryBadgeCount, variant: "warning" };
    }
    if (pendingRefundsCount > 0) {
      badges.refunds = { count: pendingRefundsCount, variant: "warning" };
    }
    return getVisibleEventTabGroups(allowedTabs, badges);
  }, [
    allowedTabs,
    activeRegistrations.length,
    agendaActivitiesCount,
    breakoutSessionsCount,
    pendingDeliveryCount,
    totalDeliveryCount,
    pendingRefundsCount,
  ]);

  useEffect(() => {
    setEventSidebar({
      eventId: String(eventId),
      eventTitle: activeEvent.title || "",
      activeTab,
      groups: visibleSidebarGroups,
      onSelectTab: handleTabChange,
    });
  }, [eventId, activeEvent.title, activeTab, visibleSidebarGroups, handleTabChange, setEventSidebar]);

  useEffect(() => {
    const currentEventId = String(eventId);
    return () => {
      clearEventSidebar(currentEventId);
    };
  }, [eventId, clearEventSidebar]);

  return (
    <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full min-w-0 space-y-6">
      {hasTeamAccess && (
        <>
          <TabsContent value="registrants" className="min-w-0 space-y-4">
            <RegistrantsTab
              eventId={eventId}
              registrations={activeRegistrations}
              event={activeEvent}
              onSwitchTab={handleTabChange}
            />
          </TabsContent>

          <TabsContent value="breakout-sessions" className="min-w-0 space-y-4">
            <BreakoutSessionsTab eventId={eventId} event={activeEvent} registrations={activeRegistrations} />
          </TabsContent>

          <TabsContent value="live-agenda" className="min-w-0 space-y-4">
            <LiveAgendaTab eventId={eventId} event={activeEvent} isExecutiveOrganizer={isOrganizer} />
          </TabsContent>

          <TabsContent value="ots-merch" className="min-w-0 space-y-4">
            <OnTheSpotMerchTab event={activeEvent} registrations={activeRegistrations} />
          </TabsContent>
        </>
      )}

      {isOrganizer && (
        <>
          <TabsContent value="form" className="min-w-0 space-y-4">
            <CustomFormTab event={activeEvent} onSwitchTab={handleTabChange} />
          </TabsContent>

          <TabsContent value="tickets" className="min-w-0 space-y-4">
            <TicketsTab event={activeEvent} />
          </TabsContent>

          <TabsContent value="transfers" className="min-w-0 space-y-4">
            <TransfersTab eventId={eventId} event={activeEvent} />
          </TabsContent>

          <TabsContent value="speakers" className="min-w-0 space-y-4">
            <SpeakersTab eventId={eventId} event={activeEvent} />
          </TabsContent>

          <TabsContent value="sponsors" className="min-w-0 space-y-4">
            <SponsorsTab event={activeEvent} />
          </TabsContent>

          <TabsContent value="merch" className="min-w-0 space-y-4">
            <MerchandiseTab event={activeEvent} />
          </TabsContent>

          <TabsContent value="bundles" className="min-w-0 space-y-4">
            <BundlesTab event={activeEvent} />
          </TabsContent>

          {hasMerchandise && (
            <TabsContent value="delivery" className="min-w-0 space-y-4">
              <MerchandiseDeliveryTab event={activeEvent} eventId={eventId} />
            </TabsContent>
          )}

          {hasPaidFeatures && (
            <>
              <TabsContent value="refunds" className="min-w-0 space-y-4">
                <RefundsTab event={activeEvent} eventId={eventId} registrations={activeRegistrations} />
              </TabsContent>

              <TabsContent value="vouchers" className="min-w-0 space-y-4">
                <VouchersTab event={activeEvent} registrations={activeRegistrations} />
              </TabsContent>

              <TabsContent value="payment" className="min-w-0 space-y-4">
                <PaymentGatewayTab event={activeEvent} />
              </TabsContent>
            </>
          )}
        </>
      )}

      {hasTeamAccess && (
        <TabsContent value="cfp" className="min-w-0 space-y-4">
          <CfpTab eventId={eventId} event={activeEvent} isExecutiveOrganizer={isOrganizer} />
        </TabsContent>
      )}

      <TabsContent value="agenda" className="min-w-0 space-y-4">
        <AgendaTab event={activeEvent} />
      </TabsContent>

      <TabsContent value="highlights" className="min-w-0 space-y-4">
        <HighlightsMediaTab event={activeEvent} />
      </TabsContent>

      {isOrganizer && (
        <>
          <TabsContent value="volunteers" className="min-w-0 space-y-4">
            <VolunteersTab eventId={eventId} event={activeEvent} />
          </TabsContent>

          <TabsContent value="emails" className="min-w-0 space-y-4">
            <EmailTemplatesTab event={activeEvent} />
          </TabsContent>

          <TabsContent value="printer" className="min-w-0 space-y-4">
            <EventPrinterTab event={activeEvent} registrations={activeRegistrations} />
          </TabsContent>

          <TabsContent value="certificates" className="min-w-0 space-y-4">
            <CertificatesTab event={activeEvent} registrations={activeRegistrations} />
          </TabsContent>

          <TabsContent value="stream" className="min-w-0 space-y-4">
            <StreamAccessTab eventId={eventId} event={activeEvent} />
          </TabsContent>

          <TabsContent value="feedback" className="min-w-0 space-y-4">
            <FeedbackTab event={activeEvent} />
          </TabsContent>

          <TabsContent value="report" className="min-w-0 space-y-4">
            <EventReportTab event={activeEvent} registrations={activeRegistrations} />
          </TabsContent>
        </>
      )}
    </Tabs>
  );
}
