"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

import { type EventReportData, sanitizeEventReportPayload } from "@/lib/events/event-report";
import { parseVideoUrl } from "@/lib/events/media-utils";
import { getAuthenticatedSessionEmail, isAuthorizedExecutiveOrganizerSession } from "@/server/auth-guard";
import { getFirestoreDoc, patchFirestoreDocDetailed } from "@/server/firestore-admin";
import { getEventStreamConfigAction } from "@/server/stream-actions";

const COLLECTION = "event_reports";

export async function getEventReportAction(
  eventId: string,
): Promise<{ success: boolean; data?: EventReportData | null; error?: string }> {
  try {
    const authorized = await isAuthorizedExecutiveOrganizerSession();
    if (!authorized) {
      return { success: false, error: "Unauthorized: Executive Organizer access required." };
    }
    const cleanId = String(eventId ?? "").trim();
    if (!cleanId) {
      return { success: false, error: "Missing eventId." };
    }

    const cookieStore = await cookies();
    const token = cookieStore.get("auth_token")?.value;
    const doc = await getFirestoreDoc(COLLECTION, cleanId, token);
    if (!doc) {
      return { success: true, data: null };
    }

    const normalized = sanitizeEventReportPayload(doc as unknown as EventReportData);
    return { success: true, data: normalized };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load event report.";
    console.error("[getEventReportAction] error:", message);
    return { success: false, error: message };
  }
}

export async function saveEventReportAction(
  eventId: string,
  report: EventReportData,
): Promise<{ success: boolean; data?: EventReportData; error?: string }> {
  try {
    const authorized = await isAuthorizedExecutiveOrganizerSession();
    if (!authorized) {
      return { success: false, error: "Unauthorized: Executive Organizer access required." };
    }
    const cleanId = String(eventId ?? "").trim();
    if (!cleanId) {
      return { success: false, error: "Missing eventId." };
    }

    const cookieStore = await cookies();
    const token = cookieStore.get("auth_token")?.value;
    const editorEmail = (await getAuthenticatedSessionEmail()) ?? undefined;

    const sanitized = sanitizeEventReportPayload({
      ...report,
      updated_at: new Date().toISOString(),
      updated_by_email: editorEmail,
    });

    const writeRes = await patchFirestoreDocDetailed(
      COLLECTION,
      cleanId,
      sanitized as unknown as Record<string, unknown>,
      false,
      token,
    );
    if (!writeRes.ok) {
      return { success: false, error: writeRes.error || "Failed to save event report to Firestore." };
    }

    revalidatePath(`/dashboard/events/${cleanId}`);
    return { success: true, data: sanitized };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save event report.";
    console.error("[saveEventReportAction] error:", message);
    return { success: false, error: message };
  }
}

export type OnlineViewersMetricType = "youtube_live" | "youtube_views" | "stream_sessions" | "none";

export interface EventOnlineViewersResult {
  success: boolean;
  viewers: number;
  metricType: OnlineViewersMetricType;
  videoId?: string;
  sourceUrl?: string;
  error?: string;
}

async function fetchYouTubeViewerCount(
  videoId: string,
): Promise<{ viewers: number; metricType: "youtube_live" | "youtube_views" } | null> {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;

  const apiKey = (process.env.YOUTUBE_API_KEY ?? "").trim();
  if (apiKey) {
    try {
      const apiUrl = `https://www.googleapis.com/youtube/v3/videos?part=statistics,liveStreamingDetails&id=${encodeURIComponent(videoId)}&key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(apiUrl, { signal: AbortSignal.timeout(6000) });
      if (res.ok) {
        const json = (await res.json()) as {
          items?: Array<{
            statistics?: { viewCount?: string };
            liveStreamingDetails?: { concurrentViewers?: string };
          }>;
        };
        const item = json.items?.[0];
        if (item) {
          const concurrent = Number(item.liveStreamingDetails?.concurrentViewers);
          if (Number.isFinite(concurrent) && concurrent > 0) {
            return { viewers: Math.round(concurrent), metricType: "youtube_live" };
          }
          const views = Number(item.statistics?.viewCount);
          if (Number.isFinite(views) && views >= 0) {
            return { viewers: Math.round(views), metricType: "youtube_views" };
          }
        }
      }
    } catch {
      // fall through to public watch page metadata extraction
    }
  }

  try {
    const watchRes = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; GDGJakartaDashboard/1.0)",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!watchRes.ok) return null;
    const html = await watchRes.text();

    const liveMatch = html.match(/"concurrentViewers"\s*:\s*"(\d+)"/);
    if (liveMatch?.[1]) {
      const concurrent = Number(liveMatch[1]);
      if (Number.isFinite(concurrent) && concurrent > 0) {
        return { viewers: Math.round(concurrent), metricType: "youtube_live" };
      }
    }

    const viewMatch = html.match(/"viewCount"\s*:\s*"(\d+)"/);
    if (viewMatch?.[1]) {
      const views = Number(viewMatch[1]);
      if (Number.isFinite(views) && views >= 0) {
        return { viewers: Math.round(views), metricType: "youtube_views" };
      }
    }
  } catch {
    // ignore network timeout or parse failure
  }

  return null;
}

/**
 * Resolves online attendees from the event's YouTube live/video link (concurrent viewers or viewCount)
 * or falls back to unique Restricted Stream viewer sessions if configured.
 */
export async function getEventOnlineViewersAction(
  eventId: string,
  candidateUrls: string[] = [],
): Promise<EventOnlineViewersResult> {
  try {
    const authorized = await isAuthorizedExecutiveOrganizerSession();
    if (!authorized) {
      return { success: false, viewers: 0, metricType: "none", error: "Unauthorized" };
    }

    const cleanId = String(eventId ?? "").trim();
    const urlsToCheck: string[] = [];
    let streamUniqueSessions = 0;

    if (cleanId) {
      const streamRes = await getEventStreamConfigAction(cleanId).catch(() => null);
      if (streamRes && streamRes.success) {
        if (streamRes.data.youtubeUrl) {
          urlsToCheck.push(streamRes.data.youtubeUrl);
        } else if (streamRes.data.youtubeVideoId && /^[a-zA-Z0-9_-]{11}$/.test(streamRes.data.youtubeVideoId)) {
          urlsToCheck.push(`https://www.youtube.com/watch?v=${streamRes.data.youtubeVideoId}`);
        }
        const uniqueViewers = new Set(
          (streamRes.data.sessions ?? []).map((s) => s.viewer_email_masked || s.id).filter(Boolean),
        );
        streamUniqueSessions = uniqueViewers.size;
      }
    }

    for (const url of candidateUrls) {
      if (typeof url === "string" && url.trim()) {
        urlsToCheck.push(url.trim());
      }
    }

    for (const candidate of urlsToCheck) {
      const parsed = parseVideoUrl(candidate);
      if (parsed?.type === "youtube" && parsed.videoId) {
        const ytStats = await fetchYouTubeViewerCount(parsed.videoId);
        if (ytStats) {
          return {
            success: true,
            viewers: ytStats.viewers,
            metricType: ytStats.metricType,
            videoId: parsed.videoId,
            sourceUrl: candidate,
          };
        }
      }
    }

    if (streamUniqueSessions > 0) {
      return {
        success: true,
        viewers: streamUniqueSessions,
        metricType: "stream_sessions",
      };
    }

    return { success: true, viewers: 0, metricType: "none" };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch online viewers.";
    console.error("[getEventOnlineViewersAction] error:", message);
    return { success: false, viewers: 0, metricType: "none", error: message };
  }
}

export async function generateEventReportInsightsAction(input: {
  prompt: string;
  additionalNotes?: string;
}): Promise<{ success: boolean; text?: string; error?: string }> {
  try {
    const authorized = await isAuthorizedExecutiveOrganizerSession();
    if (!authorized) {
      return { success: false, error: "Unauthorized: Executive Organizer access required." };
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return {
        success: false,
        error: "GEMINI_API_KEY is not configured on the server. Add it to generate AI insights.",
      };
    }

    const cleanPrompt = String(input.prompt ?? "")
      .trim()
      .slice(0, 20_000);
    if (!cleanPrompt) {
      return { success: false, error: "Prompt cannot be empty." };
    }

    const cleanNotes = String(input.additionalNotes ?? "")
      .trim()
      .slice(0, 8_000);

    const combinedPrompt = [
      cleanPrompt,
      ...(cleanNotes
        ? [
            "",
            "### Additional Organizer Notes (Actual Event Incidents, Issues, & Highlights)",
            "Incorporate these real-world event observations as key points alongside the verified metrics:",
            cleanNotes,
          ]
        : []),
      "",
      "### Output Format",
      'Return plain-text lines only (one key point per line, e.g. "Category: concise factual summary"). Do not include markdown headings, bold/italic markers, or bullet symbols.',
    ].join("\n");

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: combinedPrompt }] }],
        generationConfig: {
          temperature: 0.3,
        },
      }),
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(25_000) : undefined,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return { success: false, error: `Gemini API returned ${res.status}: ${errText.slice(0, 200)}` };
    }

    const payload = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!rawText) {
      return { success: false, error: "Gemini API returned an empty response." };
    }

    const normalized = rawText
      .split(/\r?\n/)
      .map((line) =>
        line
          .trim()
          .replace(/^[-*•]\s+/, "")
          .replace(/\*\*/g, "")
          .trim(),
      )
      .filter(Boolean)
      .join("\n");

    return { success: true, text: normalized };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate AI insights.";
    console.error("[generateEventReportInsightsAction] error:", message);
    return { success: false, error: message };
  }
}
