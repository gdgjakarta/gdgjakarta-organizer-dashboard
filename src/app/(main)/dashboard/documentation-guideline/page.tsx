import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";

import { DocumentationGuidelineDashboard } from "./_components/documentation-guideline-dashboard";

export const metadata: Metadata = {
  title: `Documentation Guideline - ${APP_CONFIG.name}`,
  description:
    "Configure the GDG Jakarta event documentation vendor brief, 10 Best Photos criteria, example gallery, and Google Drive folder structure.",
};

export default function Page() {
  return <DocumentationGuidelineDashboard />;
}
