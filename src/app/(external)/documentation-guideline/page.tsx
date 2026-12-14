import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";

import { DocumentationGuidelineView } from "./_components/documentation-guideline-view";

export const metadata: Metadata = {
  title: "Documentation Guideline",
  description:
    "Official Google Developer Group Jakarta (GDG Jakarta) documentation vendor brief: pre-event planning, Google Drive policy, 10 Best Photos ASAP criteria, example gallery, and folder structure.",
  alternates: {
    canonical: "/documentation-guideline",
  },
  openGraph: {
    title: "Documentation Guideline | GDG Jakarta",
    description:
      "Official Google Developer Group Jakarta (GDG Jakarta) documentation vendor brief: pre-event planning, Google Drive policy, 10 Best Photos ASAP criteria, example gallery, and folder structure.",
    url: "/documentation-guideline",
    siteName: APP_CONFIG.name,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Documentation Guideline | GDG Jakarta",
    description:
      "Official Google Developer Group Jakarta (GDG Jakarta) documentation vendor brief: pre-event planning, Google Drive policy, 10 Best Photos ASAP criteria, example gallery, and folder structure.",
  },
};

export default function DocumentationGuidelinePage() {
  return <DocumentationGuidelineView />;
}
