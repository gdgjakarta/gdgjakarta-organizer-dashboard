export interface PublicNavItem {
  title: string;
  href: string;
}

export const PUBLIC_NAV_ITEMS: PublicNavItem[] = [
  { title: "Events", href: "/events" },
  { title: "Call for Speakers", href: "/cfp" },
  { title: "Partnership", href: "/partnership" },
  { title: "FAQ", href: "/faq" },
];

export function isPublicNavItemActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
