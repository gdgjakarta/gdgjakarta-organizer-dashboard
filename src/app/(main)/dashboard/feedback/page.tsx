import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { isAuthorizedOrganizerSession } from "@/server/auth-guard";
import { getFeedbackAnalyticsAction } from "@/server/feedback-actions";

import { FeedbackAnalyticsDashboard } from "./_components/feedback-analytics-dashboard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Event Feedback & Insights | GDG Jakarta",
  description:
    "Analyze post-event attendee and speaker feedback, rating distributions, session rankings, and zero-PII AI insights.",
};

interface FeedbackDashboardPageProps {
  searchParams: Promise<{ eventId?: string }>;
}

export default async function FeedbackDashboardPage({ searchParams }: FeedbackDashboardPageProps) {
  const isAuthorized = await isAuthorizedOrganizerSession();
  if (!isAuthorized) {
    redirect("/dashboard/organizer");
  }

  const resolvedParams = await searchParams;
  const eventId = resolvedParams.eventId?.trim() || "all";

  const res = await getFeedbackAnalyticsAction({
    eventId,
    audience: "all",
  });

  return (
    <FeedbackAnalyticsDashboard
      initialEventId={eventId}
      initialData={res.success ? res.data : undefined}
      initialError={res.success ? undefined : res.error}
    />
  );
}
