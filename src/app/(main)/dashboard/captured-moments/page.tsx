import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";

import { CapturedMomentsDashboard } from "./_components/captured-moments-dashboard";

export const metadata: Metadata = {
  title: `Captured Moments - ${APP_CONFIG.name}`,
  description:
    "Curate and upload GDG Jakarta community activity photos showcased in the Captured Moments gallery on the live homepage.",
};

export default function Page() {
  return <CapturedMomentsDashboard />;
}
