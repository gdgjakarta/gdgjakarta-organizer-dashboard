"use server";

import { isAuthorizedOrganizerSession } from "@/server/auth-guard";

export type PlatformAnalyticsAiScope = "active_tab" | "all_domains";

export interface PlatformAnalyticsAiInsights {
  executive_summary: string;
  key_wins: string[];
  watchouts: string[];
  recommended_actions: string[];
  sponsor_pitch_angle?: string;
  generated_at: string;
  model: string;
  scope: PlatformAnalyticsAiScope;
  scope_label: string;
  filter_label: string;
}

const DOMAIN_LABELS: Record<string, string> = {
  website: "Website",
  events: "Events",
  tickets: "Tickets",
  members: "Members",
  instagram: "Instagram",
};

function sanitizeStringArray(val: unknown, maxItems: number): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((item) => item.length > 0)
    .slice(0, maxItems);
}

/**
 * Generates on-demand Gemini AI insights from pre-aggregated Platform & Community Analytics Markdown.
 * Grounded strictly in aggregate metrics (zero PII).
 */
export async function generatePlatformAnalyticsAiInsightsAction(input: {
  scope: PlatformAnalyticsAiScope;
  activeDomain: string;
  filterLabel: string;
  markdownSummary: string;
}): Promise<{ success: boolean; insights?: PlatformAnalyticsAiInsights; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer access required." };
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      success: false,
      error: "GEMINI_API_KEY is not configured on the server. Add it to generate AI insights.",
    };
  }

  const cleanSummary = String(input.markdownSummary ?? "")
    .trim()
    .slice(0, 40_000);
  if (!cleanSummary) {
    return { success: false, error: "No analytics data available to analyze." };
  }

  const cleanFilterLabel = String(input.filterLabel || "All Time")
    .trim()
    .slice(0, 120);
  const scopeLabel =
    input.scope === "all_domains"
      ? "All 5 Domains (Website, Events, Tickets, Members, Instagram)"
      : `${DOMAIN_LABELS[input.activeDomain] ?? input.activeDomain} Tab`;

  const prompt = [
    "You are a senior community growth & partnership strategist for GDG Jakarta (Google Developer Group Jakarta).",
    `Analyze the verified ${scopeLabel} analytics below for period "${cleanFilterLabel}".`,
    "Rules:",
    "- Use ONLY numbers and facts explicitly present in the data below. Never invent metrics, percentages, or claims.",
    "- Keep each bullet concise, specific, and actionable for GDG Jakarta organizers.",
    "- Never mention personal data or emails.",
    "- Return ONLY valid JSON matching this exact schema:",
    JSON.stringify({
      executive_summary: "2-3 sentence executive synthesis grounded in key numbers.",
      key_wins: ["Up to 4 data-backed highlights"],
      watchouts: ["Up to 4 risks, bottlenecks, or drops to monitor"],
      recommended_actions: ["Up to 4 concrete next steps for organizers"],
      sponsor_pitch_angle: "1-2 sentence partner/sponsor value angle grounded in reach and engagement.",
    }),
    "",
    "--- VERIFIED ANALYTICS DATA ---",
    cleanSummary,
  ].join("\n");

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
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
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return { success: false, error: "Gemini API returned an empty response." };
    }

    const parsed = JSON.parse(rawText) as {
      executive_summary?: string;
      key_wins?: unknown;
      watchouts?: unknown;
      recommended_actions?: unknown;
      sponsor_pitch_angle?: string;
    };

    const insights: PlatformAnalyticsAiInsights = {
      executive_summary:
        typeof parsed.executive_summary === "string" && parsed.executive_summary.trim()
          ? parsed.executive_summary.trim()
          : "Analytics insights generated.",
      key_wins: sanitizeStringArray(parsed.key_wins, 4),
      watchouts: sanitizeStringArray(parsed.watchouts, 4),
      recommended_actions: sanitizeStringArray(parsed.recommended_actions, 4),
      sponsor_pitch_angle:
        typeof parsed.sponsor_pitch_angle === "string" && parsed.sponsor_pitch_angle.trim()
          ? parsed.sponsor_pitch_angle.trim()
          : undefined,
      generated_at: new Date().toISOString(),
      model: "gemini-3.5-flash-lite",
      scope: input.scope,
      scope_label: scopeLabel,
      filter_label: cleanFilterLabel,
    };

    return { success: true, insights };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate AI insights.";
    console.error("[generatePlatformAnalyticsAiInsightsAction] error:", message);
    return { success: false, error: message };
  }
}
