"use client";

import { create } from "zustand";

import type { EventSidebarGroup } from "@/app/(main)/dashboard/events/[eventId]/_components/event-tab-registry";

export interface EventSidebarPayload {
  eventId: string;
  eventTitle: string;
  activeTab: string;
  groups: EventSidebarGroup[];
  onSelectTab: (tabId: string) => void;
}

interface EventSidebarState {
  eventId: string | null;
  eventTitle: string;
  activeTab: string;
  groups: EventSidebarGroup[];
  onSelectTab: ((tabId: string) => void) | null;
  setEventSidebar: (payload: EventSidebarPayload) => void;
  clearEventSidebar: (eventId?: string) => void;
}

export const useEventSidebarStore = create<EventSidebarState>((set) => ({
  eventId: null,
  eventTitle: "",
  activeTab: "",
  groups: [],
  onSelectTab: null,
  setEventSidebar: (payload) =>
    set({
      eventId: payload.eventId,
      eventTitle: payload.eventTitle,
      activeTab: payload.activeTab,
      groups: payload.groups,
      onSelectTab: payload.onSelectTab,
    }),
  clearEventSidebar: (eventId) =>
    set((state) => {
      if (eventId && state.eventId !== eventId) {
        return state;
      }
      return {
        eventId: null,
        eventTitle: "",
        activeTab: "",
        groups: [],
        onSelectTab: null,
      };
    }),
}));
