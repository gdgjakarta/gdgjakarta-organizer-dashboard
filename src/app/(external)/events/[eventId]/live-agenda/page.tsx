import { notFound } from "next/navigation";

import type { Metadata } from "next";

import { loadEventLiveAgendaContext } from "@/lib/events/live-agenda-server";

import { LiveAgendaView } from "../../live-agenda/_components/live-agenda-view";

export const dynamic = "force-dynamic";

interface EventLiveAgendaPageProps {
  params: Promise<{ eventId: string }>;
}

export async function generateMetadata({ params }: EventLiveAgendaPageProps): Promise<Metadata> {
  const { eventId } = await params;
  const ctx = await loadEventLiveAgendaContext(eventId);

  if (!ctx) {
    return {
      title: "Event Not Found | GDG Jakarta",
      description: "The requested event live agenda could not be found.",
    };
  }

  return {
    title: `Live Agenda — ${ctx.eventName} | GDG Jakarta`,
    description: `Real-time schedule, speaker updates, and stage status for ${ctx.eventName} by Google Developer Group Jakarta.`,
  };
}

export default async function EventLiveAgendaPage({ params }: EventLiveAgendaPageProps) {
  const { eventId } = await params;
  const ctx = await loadEventLiveAgendaContext(eventId);

  if (!ctx) {
    notFound();
  }

  return (
    <div className="container mx-auto flex flex-col px-4 py-6 sm:px-6 lg:px-8">
      <LiveAgendaView
        eventId={ctx.eventId}
        eventName={ctx.eventName}
        startDate={ctx.startDate}
        endDate={ctx.endDate}
        stages={ctx.stages}
        initialConfig={ctx.config}
        defaults={ctx.defaults}
      />
    </div>
  );
}
