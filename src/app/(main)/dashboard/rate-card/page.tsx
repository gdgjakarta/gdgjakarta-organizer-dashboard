import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";
import { getRateCardDashboardDataAction } from "@/server/rate-card-actions";

import { RateCardDashboard } from "./_components/rate-card-dashboard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `Rate Card Management - ${APP_CONFIG.name}`,
  description: "Manage the unlisted GDG Jakarta media and promotion rate card and its shareable link.",
};

export default async function Page() {
  const res = await getRateCardDashboardDataAction();
  return <RateCardDashboard initialData={res.success ? res.data : null} />;
}
