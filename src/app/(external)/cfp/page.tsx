import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";
import { listPublicCfpDirectoryAction } from "@/server/cfp-actions";

import { CfpDirectoryView } from "./_components/cfp-directory-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Call for Speakers",
  description:
    "Browse active Call for Speakers opportunities and past CFP briefs from Google Developer Group (GDG) Jakarta events to prepare your next talk proposal.",
  alternates: {
    canonical: "https://gdgjakarta.com/cfp",
  },
  openGraph: {
    title: "Call for Speakers | GDG Jakarta",
    description:
      "Browse active Call for Speakers opportunities and past CFP briefs from Google Developer Group (GDG) Jakarta events to prepare your next talk proposal.",
    url: "https://gdgjakarta.com/cfp",
    siteName: APP_CONFIG.name,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Call for Speakers | GDG Jakarta",
    description:
      "Browse active Call for Speakers opportunities and past CFP briefs from Google Developer Group (GDG) Jakarta events to prepare your next talk proposal.",
  },
};

export default async function PublicCfpDirectoryPage() {
  const res = await listPublicCfpDirectoryAction();

  return (
    <CfpDirectoryView
      active={res.active}
      upcoming={res.upcoming}
      completed={res.completed}
      loadError={res.success ? undefined : res.error}
    />
  );
}
