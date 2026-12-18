import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";

import { AttendeeCompaniesDashboard } from "./_components/attendee-companies-dashboard";

export const metadata: Metadata = {
  title: `Attendee Companies - ${APP_CONFIG.name}`,
  description:
    "Curate top-tier attendee companies from all-time GDG Jakarta events, manage logos from Figma, AI search, or R2, and control live visibility on the Partnership page.",
};

export default function Page() {
  return <AttendeeCompaniesDashboard />;
}
