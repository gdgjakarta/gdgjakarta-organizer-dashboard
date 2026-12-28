"use client";

import { useMemo } from "react";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useShallow } from "zustand/react/shallow";

import { GdgLogo } from "@/components/gdg-logo";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { APP_CONFIG } from "@/config/app-config";
import { useFeatureFlags } from "@/hooks/use-feature-flags";
import { isCoreTeamOrStaff, isExecutiveOrganizer } from "@/lib/auth-roles";
import { coreTeamSidebarItems, memberSidebarItems, organizerSidebarItems } from "@/navigation/sidebar/sidebar-items";
import { useAuthStore } from "@/stores/auth/auth-provider";
import { usePreferencesStore } from "@/stores/preferences/preferences-provider";

import { EventNav } from "./event-nav";
import { NavMain } from "./nav-main";
import { NavUser } from "./nav-user";
import { SupportCard } from "./support-card";

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const pathname = usePathname();
  const eventRouteMatch = pathname.match(/^\/dashboard\/events\/([^/]+)/);
  const { sidebarVariant, sidebarCollapsible, isSynced } = usePreferencesStore(
    useShallow((s) => ({
      sidebarVariant: s.values.sidebar_variant,
      sidebarCollapsible: s.values.sidebar_collapsible,
      isSynced: s.isSynced,
    })),
  );

  const { filterNavItems } = useFeatureFlags();
  const user = useAuthStore((s) => s.user);
  const isLoading = useAuthStore((s) => s.isLoading || s.isLoggingOut);

  const rawSidebarItems = useMemo(() => {
    if (user) {
      if (isExecutiveOrganizer(user)) {
        return organizerSidebarItems;
      }
      if (isCoreTeamOrStaff(user)) {
        return coreTeamSidebarItems;
      }
      return memberSidebarItems;
    }
    return pathname.startsWith("/dashboard/member") ? memberSidebarItems : organizerSidebarItems;
  }, [user, pathname]);

  const sidebarItems = useMemo(() => filterNavItems(rawSidebarItems), [filterNavItems, rawSidebarItems]);

  const variant = isSynced ? sidebarVariant : props.variant;
  const collapsible = isSynced ? sidebarCollapsible : props.collapsible;

  return (
    <Sidebar {...props} variant={variant} collapsible={collapsible}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              asChild
              className="h-12 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0!"
            >
              <Link prefetch={false} href="/" className="flex items-center gap-3">
                <GdgLogo size={48} className="h-7 w-auto shrink-0 group-data-[collapsible=icon]:h-7" />
                <div className="grid flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                  <span className="truncate font-semibold text-base">{APP_CONFIG.name}</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {eventRouteMatch ? (
          <EventNav routeEventId={eventRouteMatch[1]} />
        ) : (
          <NavMain items={sidebarItems} isLoading={isLoading} />
        )}
      </SidebarContent>
      <SidebarFooter>
        <SupportCard />
        <NavUser />
      </SidebarFooter>
    </Sidebar>
  );
}
