import { redirect } from "next/navigation";

import {
  isSafePublicHttpUrl,
  normalizeEventLiveAgendaConfig,
  type LiveAgendaBoardDefaults,
  type LiveAgendaStage,
  type ResolvedLiveAgendaEventContext,
} from "@/lib/events/live-agenda";
import { loadEventLiveAgendaContext, resolveNearestLiveEventIds } from "@/lib/events/live-agenda-server";

import { LiveAgendaView, type ParallelLiveAgendaEvent } from "./_components/live-agenda-view";

export const dynamic = "force-dynamic";

interface LiveAgendaPageProps {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

function sanitizeRequestedEventId(raw: string | string[] | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  // biome-ignore lint/suspicious/noControlCharactersInRegex: block control characters in event IDs
  if (!trimmed || trimmed.length > 128 || /[/\\]|\.\.|[\s\u0000-\u001f\u007f]/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export default async function LiveAgendaPage({ searchParams }: LiveAgendaPageProps) {
  const resolvedSearchParams = (await searchParams) ?? {};
  const requestedEventId = sanitizeRequestedEventId(resolvedSearchParams.eventId);

  if (requestedEventId) {
    redirect(`/events/${encodeURIComponent(requestedEventId)}/live-agenda`);
  }

  let eventIds: string[] = [];
  try {
    eventIds = await resolveNearestLiveEventIds();
  } catch (error) {
    console.error("[LiveAgendaPage] Failed to resolve nearest live events:", error);
  }

  if (eventIds.length === 1) {
    redirect(`/events/${encodeURIComponent(eventIds[0])}/live-agenda`);
  }

  let contexts: ResolvedLiveAgendaEventContext[] = [];
  if (eventIds.length > 1) {
    try {
      const loaded = await Promise.all(eventIds.map((id) => loadEventLiveAgendaContext(id)));
      contexts = loaded.filter((ctx): ctx is ResolvedLiveAgendaEventContext => ctx !== null);
    } catch (error) {
      console.error("[LiveAgendaPage] Failed to load parallel live agenda events:", error);
    }
  }

  if (contexts.length === 1) {
    redirect(`/events/${encodeURIComponent(contexts[0].eventId)}/live-agenda`);
  }

  if (contexts.length > 1) {
    const first = contexts[0];
    const stages: LiveAgendaStage[] = contexts.flatMap((ctx) => ctx.stages);
    const eventName = [...new Set(contexts.map((ctx) => ctx.eventName))].join(" & ");
    const parallelEvents: ParallelLiveAgendaEvent[] = contexts.map((ctx) => ({
      eventId: ctx.eventId,
      eventName: ctx.eventName,
      fullAgendaUrl: ctx.defaults.fullAgendaUrl,
      liveAgendaUrl: `/events/${encodeURIComponent(ctx.eventId)}/live-agenda`,
    }));
    const configuredFeedbackUrl = isSafePublicHttpUrl(first.config.feedback_url)
      ? first.config.feedback_url?.trim() || null
      : null;
    const defaults: LiveAgendaBoardDefaults = {
      ...first.defaults,
      eventName,
      feedbackUrl:
        configuredFeedbackUrl ||
        first.defaults.feedbackUrl ||
        `https://gdgjakarta.com/events/${encodeURIComponent(first.eventId)}/feedback`,
      fullAgendaUrl: "https://gdgjakarta.com/events",
    };

    return (
      <div className="container mx-auto flex flex-col px-4 py-6 sm:px-6 lg:px-8">
        <LiveAgendaView
          eventName={eventName}
          startDate={first.startDate}
          endDate={first.endDate}
          stages={stages}
          initialConfig={first.config}
          defaults={defaults}
          parallelEvents={parallelEvents}
        />
      </div>
    );
  }

  const emptyDefaults: LiveAgendaBoardDefaults = {
    eventName: "GDG Jakarta",
    venueMapUrl: null,
    venueMapCaption: null,
    feedbackUrl: "",
    fullAgendaUrl: "https://gdgjakarta.com/events",
  };

  return (
    <div className="container mx-auto flex flex-col px-4 py-6 sm:px-6 lg:px-8">
      <LiveAgendaView
        eventName="GDG Jakarta"
        stages={[]}
        initialConfig={normalizeEventLiveAgendaConfig(null, "")}
        defaults={emptyDefaults}
      />
    </div>
  );
}
