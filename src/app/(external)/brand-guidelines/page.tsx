import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";

import { BrandGuidelinesView } from "./_components/brand-guidelines-view";

export const metadata: Metadata = {
  title: "Brand Guidelines",
  description:
    "Official Google Developer Group Jakarta (GDG Jakarta) external brand guidelines: brand messaging, Google Sans Flex typeface, logos, color palette, co-branding clearspace, and trademark rules.",
  alternates: {
    canonical: "/brand-guidelines",
  },
  openGraph: {
    title: "Brand Guidelines | GDG Jakarta",
    description:
      "Official Google Developer Group Jakarta (GDG Jakarta) external brand guidelines: brand messaging, Google Sans Flex typeface, logos, color palette, co-branding clearspace, and trademark rules.",
    url: "/brand-guidelines",
    siteName: APP_CONFIG.name,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Brand Guidelines | GDG Jakarta",
    description:
      "Official Google Developer Group Jakarta (GDG Jakarta) external brand guidelines: brand messaging, Google Sans Flex typeface, logos, color palette, co-branding clearspace, and trademark rules.",
  },
};

export default function BrandGuidelinesPage() {
  return <BrandGuidelinesView />;
}
