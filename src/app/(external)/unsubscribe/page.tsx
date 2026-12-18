import type { Metadata } from "next";

import { verifyChapterUnsubscribeTokenAction } from "@/server/chapter-unsubscribe-actions";

import { UnsubscribeClient } from "./_components/unsubscribe-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Unsubscribe & Leave GDG Jakarta",
  description: "Manage your Google Developer Group Jakarta (GDG Jakarta) chapter membership and email preferences.",
  robots: {
    index: false,
    follow: false,
  },
  referrer: "no-referrer",
};

interface UnsubscribePageProps {
  searchParams: Promise<{ token?: string | string[] }>;
}

export default async function UnsubscribePage({ searchParams }: UnsubscribePageProps) {
  const params = await searchParams;
  let rawToken = "";
  if (typeof params.token === "string") {
    rawToken = params.token;
  } else if (Array.isArray(params.token)) {
    rawToken = params.token[0] ?? "";
  }

  // Read-only verification during SSR (never mutates on GET to protect against email scanner prefetches)
  const initialVerification = await verifyChapterUnsubscribeTokenAction(rawToken);

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-muted/30 px-4 py-8 sm:px-6 sm:py-12 lg:py-16">
      <div className="mx-auto w-full max-w-4xl">
        <UnsubscribeClient initialVerification={initialVerification} initialToken={rawToken || undefined} />
      </div>
    </div>
  );
}
