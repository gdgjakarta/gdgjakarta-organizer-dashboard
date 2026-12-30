export type EventTabIconName =
  | "ArrowLeftRight"
  | "Award"
  | "Building2"
  | "Calendar"
  | "ClipboardList"
  | "CreditCard"
  | "FileSpreadsheet"
  | "HeartHandshake"
  | "Layers"
  | "Mail"
  | "Megaphone"
  | "MessageSquareHeart"
  | "Mic"
  | "MonitorPlay"
  | "Package"
  | "PackageCheck"
  | "Printer"
  | "Radio"
  | "RotateCcw"
  | "ShoppingBag"
  | "Sparkles"
  | "Ticket"
  | "TicketPercent"
  | "Truck"
  | "Users";

export interface EventTabBadge {
  count: number;
  variant?: "default" | "warning";
}

export interface EventTabDefinition {
  id: string;
  hash: string;
  label: string;
  icon: EventTabIconName;
}

export interface EventTabGroupDefinition {
  id: string;
  label: string;
  items: readonly EventTabDefinition[];
}

export interface EventSidebarItem extends EventTabDefinition {
  badge?: number;
  badgeVariant?: "default" | "warning";
}

export interface EventSidebarGroup {
  id: string;
  label: string;
  items: EventSidebarItem[];
}

export const EVENT_TAB_GROUPS: readonly EventTabGroupDefinition[] = [
  {
    id: "attendees-ops",
    label: "Attendees & Ops",
    items: [
      { id: "registrants", hash: "registrants", label: "Registrants", icon: "Users" },
      { id: "breakout-sessions", hash: "breakout-sessions", label: "Breakout Sessions", icon: "Layers" },
      { id: "volunteers", hash: "volunteers", label: "Volunteers", icon: "HeartHandshake" },
      { id: "printer", hash: "badge-printer", label: "Badge Printer", icon: "Printer" },
    ],
  },
  {
    id: "program-content",
    label: "Program & Content",
    items: [
      { id: "agenda", hash: "agenda", label: "Agenda", icon: "Calendar" },
      { id: "live-agenda", hash: "live-agenda", label: "Live Agenda", icon: "MonitorPlay" },
      { id: "speakers", hash: "speakers", label: "Speakers", icon: "Mic" },
      { id: "cfp", hash: "cfp", label: "Call for Speakers", icon: "Megaphone" },
      { id: "sponsors", hash: "sponsors", label: "Sponsors", icon: "Building2" },
      { id: "stream", hash: "stream", label: "Stream", icon: "Radio" },
      { id: "highlights", hash: "highlights-media", label: "Highlights & Media", icon: "Sparkles" },
    ],
  },
  {
    id: "registration-tickets",
    label: "Registration & Tickets",
    items: [
      { id: "form", hash: "custom-form", label: "Registration Form", icon: "FileSpreadsheet" },
      { id: "tickets", hash: "tickets", label: "Tickets", icon: "Ticket" },
      { id: "transfers", hash: "transfers", label: "Ticket Transfers", icon: "ArrowLeftRight" },
      { id: "vouchers", hash: "vouchers", label: "Vouchers", icon: "TicketPercent" },
    ],
  },
  {
    id: "merch-commerce",
    label: "Merch & Commerce",
    items: [
      { id: "merch", hash: "merchandise", label: "Merchandise", icon: "Package" },
      { id: "bundles", hash: "bundles", label: "Bundles", icon: "PackageCheck" },
      { id: "ots-merch", hash: "ots-merch", label: "OTS Merch", icon: "ShoppingBag" },
      { id: "delivery", hash: "delivery", label: "Merch Delivery", icon: "Truck" },
      { id: "refunds", hash: "refunds", label: "Refunds", icon: "RotateCcw" },
      { id: "payment", hash: "payment-gateway", label: "Payment Gateway", icon: "CreditCard" },
    ],
  },
  {
    id: "comms-post-event",
    label: "Comms & Post-Event",
    items: [
      { id: "emails", hash: "email-templates", label: "Email Templates", icon: "Mail" },
      { id: "certificates", hash: "certificates", label: "Certificates", icon: "Award" },
      { id: "feedback", hash: "feedback", label: "Feedback", icon: "MessageSquareHeart" },
      { id: "report", hash: "event-report", label: "Event Report", icon: "ClipboardList" },
    ],
  },
] as const;

export const TAB_TO_HASH: Record<string, string> = Object.fromEntries(
  EVENT_TAB_GROUPS.flatMap((group) => group.items.map((item) => [item.id, item.hash])),
);

export const HASH_TO_TAB: Record<string, string> = Object.fromEntries(
  EVENT_TAB_GROUPS.flatMap((group) =>
    group.items.flatMap((item) => [
      [item.hash, item.id],
      [item.id, item.id],
    ]),
  ),
);

export function resolveTabFromHash(rawHash: string): string | null {
  const normalized = rawHash.replace(/^#/, "").trim().toLowerCase();
  if (!normalized) return null;
  return HASH_TO_TAB[normalized] ?? null;
}

export function getVisibleEventTabGroups(
  allowedTabs: ReadonlySet<string>,
  badges: Partial<Record<string, EventTabBadge>> = {},
): EventSidebarGroup[] {
  return EVENT_TAB_GROUPS.map((group) => {
    const items: EventSidebarItem[] = group.items
      .filter((item) => allowedTabs.has(item.id))
      .map((item) => {
        const badge = badges[item.id];
        if (!badge || badge.count <= 0) {
          return { ...item };
        }
        return {
          ...item,
          badge: badge.count,
          badgeVariant: badge.variant ?? "default",
        };
      });

    return {
      id: group.id,
      label: group.label,
      items,
    };
  }).filter((group) => group.items.length > 0);
}
