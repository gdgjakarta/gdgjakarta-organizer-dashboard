import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";

import { BrandGuidelinesDashboard } from "./_components/brand-guidelines-dashboard";

export const metadata: Metadata = {
  title: `Brand Guidelines - ${APP_CONFIG.name}`,
  description:
    "Manage the GDG Jakarta external brand guidelines page: brand messaging, typography, logos, color palette, co-branding clearspace, and legal notices.",
};

export default function Page() {
  return <BrandGuidelinesDashboard />;
}
