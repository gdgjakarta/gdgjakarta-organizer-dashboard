"use client";

import { useMemo, useState } from "react";

import Link from "next/link";

import {
  ArrowLeft,
  Award,
  Building2,
  Calendar,
  ClipboardList,
  CreditCard,
  FileSpreadsheet,
  HeartHandshake,
  Layers,
  type LucideIcon,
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
  Search,
  ShoppingBag,
  Sparkles,
  Ticket,
  TicketPercent,
  Truck,
  Users,
  X,
} from "lucide-react";

import type { EventTabIconName } from "@/app/(main)/dashboard/events/[eventId]/_components/event-tab-registry";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarInput,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { useEventSidebarStore } from "@/stores/event-sidebar-store";

import { NavMainSkeleton } from "./nav-main-skeleton";

const EVENT_TAB_ICON_MAP: Record<EventTabIconName, LucideIcon> = {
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
};

interface EventNavProps {
  routeEventId: string;
}

export function EventNav({ routeEventId }: EventNavProps) {
  const { isMobile, setOpenMobile } = useSidebar();
  const [filterQuery, setFilterQuery] = useState("");

  const eventId = useEventSidebarStore((s) => s.eventId);
  const eventTitle = useEventSidebarStore((s) => s.eventTitle);
  const activeTab = useEventSidebarStore((s) => s.activeTab);
  const groups = useEventSidebarStore((s) => s.groups);
  const onSelectTab = useEventSidebarStore((s) => s.onSelectTab);

  const normalizedQuery = filterQuery.trim().toLowerCase();

  const filteredGroups = useMemo(() => {
    if (!normalizedQuery) return groups;
    return groups
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) =>
            item.label.toLowerCase().includes(normalizedQuery) ||
            item.hash.toLowerCase().includes(normalizedQuery) ||
            item.id.toLowerCase().includes(normalizedQuery),
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [groups, normalizedQuery]);

  if (eventId !== routeEventId || groups.length === 0) {
    return (
      <>
        <SidebarGroup className="pb-1">
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Back to All Events" className="text-muted-foreground">
                  <Link href="/dashboard/events">
                    <ArrowLeft className="size-4" />
                    <span>Back to All Events</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <NavMainSkeleton />
      </>
    );
  }

  return (
    <>
      <SidebarGroup className="gap-2 pb-1">
        <SidebarGroupContent className="space-y-2">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                tooltip="Back to All Events"
                className="text-muted-foreground hover:text-foreground"
              >
                <Link href="/dashboard/events">
                  <ArrowLeft className="size-4" />
                  <span>Back to All Events</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>

          {eventTitle && (
            <div className="px-2 group-data-[collapsible=icon]:hidden">
              <p className="truncate font-semibold text-foreground text-xs">{eventTitle}</p>
            </div>
          )}

          <div className="relative px-1 group-data-[collapsible=icon]:hidden">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <SidebarInput
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter event tabs..."
              aria-label="Filter event tabs"
              className="h-8 pr-7 pl-8 text-xs"
            />
            {filterQuery && (
              <button
                type="button"
                onClick={() => setFilterQuery("")}
                aria-label="Clear filter"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground transition-colors hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            )}
          </div>
        </SidebarGroupContent>
      </SidebarGroup>

      {filteredGroups.length === 0 ? (
        <div className="px-4 py-6 text-center text-muted-foreground text-xs group-data-[collapsible=icon]:hidden">
          No tabs match &ldquo;{filterQuery}&rdquo;.
        </div>
      ) : (
        filteredGroups.map((group) => (
          <SidebarGroup key={group.id} className="py-1.5">
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const Icon = EVENT_TAB_ICON_MAP[item.icon];
                  const isActive = activeTab === item.id;
                  const hasBadge = typeof item.badge === "number" && item.badge > 0;

                  return (
                    <SidebarMenuItem key={item.id}>
                      <SidebarMenuButton
                        id={`tab-trigger-${item.id}`}
                        data-value={item.id}
                        isActive={isActive}
                        tooltip={item.label}
                        className={cn(hasBadge && "pr-8")}
                        onClick={() => {
                          onSelectTab?.(item.id);
                          if (isMobile) setOpenMobile(false);
                        }}
                      >
                        <Icon className="size-4" />
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                      {hasBadge && (
                        <SidebarMenuBadge
                          className={cn(
                            "rounded-full px-1.5 text-[10px]",
                            item.badgeVariant === "warning"
                              ? "bg-amber-500/20 text-amber-700 peer-hover/menu-button:text-amber-700 peer-data-active/menu-button:text-amber-700 dark:text-amber-300 dark:peer-data-active/menu-button:text-amber-300 dark:peer-hover/menu-button:text-amber-300"
                              : "bg-sidebar-accent text-sidebar-accent-foreground",
                          )}
                        >
                          {item.badge}
                        </SidebarMenuBadge>
                      )}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))
      )}
    </>
  );
}
