"use client";

import { useMemo, useState } from "react";

import Link from "next/link";

import {
  ArrowLeftRight,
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarInput,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { NavMainLinkItem } from "@/navigation/sidebar/sidebar-items";
import { useEventSidebarStore } from "@/stores/event-sidebar-store";

const EVENT_TAB_ICON_MAP: Record<EventTabIconName, LucideIcon> = {
  ArrowLeftRight,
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

const LOADING_SKELETON_KEYS = ["sk-1", "sk-2", "sk-3", "sk-4", "sk-5"];

function useFilteredEventNav(routeEventId: string, filterQuery: string) {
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

  const isLoading = eventId !== routeEventId || groups.length === 0;

  return { eventTitle, activeTab, filteredGroups, onSelectTab, isLoading };
}

interface EventNavSubmenuProps {
  routeEventId: string;
}

export function EventNavSubmenu({ routeEventId }: EventNavSubmenuProps) {
  const { isMobile, setOpenMobile } = useSidebar();
  const [filterQuery, setFilterQuery] = useState("");
  const { eventTitle, activeTab, filteredGroups, onSelectTab, isLoading } = useFilteredEventNav(
    routeEventId,
    filterQuery,
  );

  if (isLoading) {
    return (
      <SidebarMenuSub aria-busy="true" className="mr-0 pr-0">
        {LOADING_SKELETON_KEYS.map((key) => (
          <SidebarMenuSubItem key={key}>
            <Skeleton className="h-6 w-full rounded-md" />
          </SidebarMenuSubItem>
        ))}
      </SidebarMenuSub>
    );
  }

  return (
    <SidebarMenuSub className="mr-0 pr-0">
      {eventTitle && (
        <li className="px-2 pt-1 pb-0.5">
          <div className="truncate font-medium text-[11px] text-sidebar-foreground/70" title={eventTitle}>
            {eventTitle}
          </div>
        </li>
      )}

      <li className="px-1 pt-0.5 pb-1">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2 size-3 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <SidebarInput
            type="text"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder="Filter tabs..."
            aria-label="Filter event tabs"
            className="h-7 pr-6 pl-6.5 text-xs"
          />
          {filterQuery && (
            <button
              type="button"
              onClick={() => setFilterQuery("")}
              aria-label="Clear filter"
              className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground transition-colors hover:text-foreground"
            >
              <X className="size-3" />
            </button>
          )}
        </div>
      </li>

      {filteredGroups.length === 0 ? (
        <li className="px-2 py-2 text-muted-foreground text-xs">No tabs match &ldquo;{filterQuery}&rdquo;.</li>
      ) : (
        filteredGroups.map((group) => (
          <li key={group.id} className="space-y-0.5 pt-1.5 first:pt-0">
            <div className="px-2 pb-0.5 font-semibold text-[10px] text-muted-foreground/70 uppercase tracking-wider">
              {group.label}
            </div>
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => {
                const Icon = EVENT_TAB_ICON_MAP[item.icon];
                const isActive = activeTab === item.id;
                const hasBadge = typeof item.badge === "number" && item.badge > 0;

                return (
                  <SidebarMenuSubItem key={item.id}>
                    <SidebarMenuSubButton
                      asChild
                      size="sm"
                      isActive={isActive}
                      className="w-full cursor-pointer justify-between gap-1.5"
                    >
                      <button
                        type="button"
                        id={`tab-trigger-${item.id}`}
                        data-value={item.id}
                        onClick={() => {
                          onSelectTab?.(item.id);
                          if (isMobile) setOpenMobile(false);
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <Icon className="size-3.5 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {hasBadge && (
                          <span
                            className={cn(
                              "ml-auto shrink-0 rounded-full px-1.5 py-0.5 font-medium text-[10px] leading-none tabular-nums",
                              item.badgeVariant === "warning"
                                ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                                : "bg-sidebar-accent text-sidebar-accent-foreground",
                            )}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    </SidebarMenuSubButton>
                  </SidebarMenuSubItem>
                );
              })}
            </ul>
          </li>
        ))
      )}
    </SidebarMenuSub>
  );
}

interface EventNavCollapsedDropdownProps {
  routeEventId: string;
  item: NavMainLinkItem;
  isActive: boolean;
}

export function EventNavCollapsedDropdown({ routeEventId, item, isActive }: EventNavCollapsedDropdownProps) {
  const { activeTab, filteredGroups, onSelectTab, isLoading } = useFilteredEventNav(routeEventId, "");
  const Icon = item.icon;

  return (
    <SidebarMenuItem>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuButton tooltip={item.title} isActive={isActive} disabled={item.disabled}>
            {Icon && <Icon />}
            <span>{item.title}</span>
          </SidebarMenuButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="right" align="start" sideOffset={12} className="max-h-[80vh] w-56 overflow-y-auto">
          <DropdownMenuItem asChild>
            <Link prefetch={false} href={item.url} className="flex items-center gap-2 font-medium">
              {Icon && <Icon className="size-4" />}
              <span>All Events</span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {isLoading ? (
            <div className="space-y-1.5 p-2" aria-busy="true">
              {LOADING_SKELETON_KEYS.map((key) => (
                <Skeleton key={key} className="h-5 w-full rounded-md" />
              ))}
            </div>
          ) : (
            filteredGroups.map((group, idx) => (
              <DropdownMenuGroup key={group.id}>
                {idx > 0 && <DropdownMenuSeparator />}
                <DropdownMenuLabel className="text-[10px] text-muted-foreground uppercase tracking-wider">
                  {group.label}
                </DropdownMenuLabel>
                {group.items.map((tab) => {
                  const TabIcon = EVENT_TAB_ICON_MAP[tab.icon];
                  const hasBadge = typeof tab.badge === "number" && tab.badge > 0;
                  return (
                    <DropdownMenuItem
                      key={tab.id}
                      onSelect={() => onSelectTab?.(tab.id)}
                      className={cn(
                        "flex cursor-pointer items-center justify-between gap-2",
                        activeTab === tab.id && "bg-accent font-medium text-accent-foreground",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <TabIcon className="size-3.5 shrink-0" />
                        <span className="truncate">{tab.label}</span>
                      </span>
                      {hasBadge && (
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-1.5 py-0.5 font-medium text-[10px] leading-none tabular-nums",
                            tab.badgeVariant === "warning"
                              ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                              : "bg-muted text-muted-foreground",
                          )}
                        >
                          {tab.badge}
                        </span>
                      )}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuGroup>
            ))
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  );
}
