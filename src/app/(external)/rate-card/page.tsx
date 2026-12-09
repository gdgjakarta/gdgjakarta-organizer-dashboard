import type { Metadata } from "next";

import { loadPublicRateCard } from "@/server/rate-card-loader";

import { RateCardInvalidToken } from "./_components/rate-card-invalid-token";
import { RateCardView } from "./_components/rate-card-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Media & Promotion Rate Card | GDG Jakarta",
  description: "GDG Jakarta media and promotion rate card.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
  referrer: "no-referrer",
};

interface RateCardPageProps {
  searchParams?: Promise<{ token?: string | string[] }>;
}

export default async function RateCardPage({ searchParams }: RateCardPageProps) {
  const params = await searchParams;
  const tokenParam = params?.token;
  const rawToken = Array.isArray(tokenParam) ? (tokenParam[0] ?? null) : (tokenParam ?? null);

  const data = await loadPublicRateCard(rawToken);
  if (!data) return <RateCardInvalidToken />;

  return <RateCardView data={data} />;
}
