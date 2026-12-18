"use server";

import { isAuthorizedExecutiveOrganizerSession } from "@/server/auth-guard";

export interface CurateCandidateInput {
  id: string;
  name: string;
  base64: string;
  width?: number;
  height?: number;
}

export interface CurateCapturedMomentsInput {
  candidates: CurateCandidateInput[];
  targetCount: number;
  eventName?: string;
  focusPrompt?: string;
}

export interface CuratedMomentRecommendation {
  id: string;
  score: number;
  title: string;
  caption: string;
  reason: string;
}

export interface CurateCapturedMomentsResult {
  success: boolean;
  recommendations?: CuratedMomentRecommendation[];
  error?: string;
}

const MAX_CANDIDATES = 24;
const MAX_THUMBNAIL_BASE64_CHARS = 350_000; // ~250KB JPEG thumbnail per photo

/**
 * Curates the strongest GDG Jakarta community activity photos from candidate thumbnails
 * using Gemini 3.5 Flash Lite multimodal inference.
 */
export async function curateCapturedMomentsAction(
  input: CurateCapturedMomentsInput,
): Promise<CurateCapturedMomentsResult> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer access required." };
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      success: false,
      error: "GEMINI_API_KEY is not configured on the server. Add it to enable AI auto-curation.",
    };
  }

  const validCandidates = (input.candidates ?? [])
    .filter(
      (c) =>
        Boolean(c?.id && c?.base64) &&
        typeof c.base64 === "string" &&
        c.base64.length > 0 &&
        c.base64.length <= MAX_THUMBNAIL_BASE64_CHARS,
    )
    .slice(0, MAX_CANDIDATES);

  if (validCandidates.length === 0) {
    return { success: false, error: "No valid photo thumbnails were provided for curation." };
  }

  const targetCount = Math.min(Math.max(1, Math.round(input.targetCount || 8)), validCandidates.length, 20);
  const eventName = String(input.eventName ?? "")
    .trim()
    .slice(0, 120);
  const focusPrompt = String(input.focusPrompt ?? "")
    .trim()
    .slice(0, 400);

  const validIds = new Set(validCandidates.map((c) => c.id));

  const introLines = [
    "You are the lead photography curator for GDG Jakarta (Google Developer Group Jakarta).",
    `You will inspect ${validCandidates.length} candidate event photos and select the TOP ${targetCount} strongest photos for the homepage "Captured Moments" horizontal 4:3 gallery strip.`,
    "Selection criteria:",
    "1. Visual quality: sharp focus, good lighting/exposure, natural composition, no motion blur or awkward cropping.",
    "2. Landscape preference: prefer horizontal/landscape shots (4:3 or 16:9) that look great in a 4:3 card.",
    "3. Variety & storytelling: balance across keynote/stage moments, hands-on workshops, networking/community interactions, audience ambience, and group photos. Avoid picking near-duplicate shots.",
    "4. Brand rules: always write 'GDG Jakarta' or 'Google Developer Group Jakarta' (never 'Groups Jakarta' or 'GDG Lead'). Keep titles and captions natural, warm, and concise (no generic AI marketing fluff).",
    eventName ? `Event Context: ${eventName}` : null,
    focusPrompt ? `Organizer Curation Focus: ${focusPrompt}` : null,
    "",
    `Return ONLY valid JSON matching this exact schema:`,
    JSON.stringify({
      selected: [
        {
          id: "exact candidate id string",
          score: 9,
          title: "3-6 word natural photo title (e.g. Keynote Stage Energy)",
          caption: "1 concise sentence for the lightbox caption.",
          reason: "Brief 6-12 word reason why this shot stands out.",
        },
      ],
    }),
    `Select exactly ${targetCount} unique candidate IDs ordered from best to worst.`,
  ].filter((line): line is string => line !== null);

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    { text: introLines.join("\n") },
  ];

  for (let i = 0; i < validCandidates.length; i++) {
    const c = validCandidates[i];
    const dims = c.width && c.height ? ` (${c.width}x${c.height})` : "";
    parts.push({
      text: `Candidate #${i + 1} | id: "${c.id}" | filename: "${c.name.slice(0, 100)}"${dims}`,
    });
    parts.push({
      inlineData: {
        mimeType: "image/jpeg",
        data: c.base64,
      },
    });
  }

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.3,
        },
      }),
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(45_000) : undefined,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error("[curateCapturedMomentsAction] Gemini error:", res.status, errText.slice(0, 300));
      return { success: false, error: `Gemini API returned ${res.status}. Please try again.` };
    }

    const payload = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };

    const rawText = payload.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? "")
      .join("")
      .trim();

    if (!rawText) {
      return { success: false, error: "Gemini returned an empty curation response." };
    }

    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    const parsed = JSON.parse(cleaned) as {
      selected?: Array<{
        id?: string;
        score?: number;
        title?: string;
        caption?: string;
        reason?: string;
      }>;
    };

    const seen = new Set<string>();
    const recommendations: CuratedMomentRecommendation[] = [];

    for (const item of parsed.selected ?? []) {
      const id = String(item.id ?? "").trim();
      if (!id || !validIds.has(id) || seen.has(id)) continue;
      seen.add(id);
      const rawScore = Number(item.score);
      recommendations.push({
        id,
        score: Number.isFinite(rawScore) ? Math.min(10, Math.max(1, Math.round(rawScore))) : 8,
        title: String(item.title ?? "Community Moment")
          .trim()
          .slice(0, 120),
        caption: String(item.caption ?? "")
          .trim()
          .slice(0, 300),
        reason: String(item.reason ?? "")
          .trim()
          .slice(0, 160),
      });
    }

    if (recommendations.length === 0) {
      return { success: false, error: "AI did not return any matching photo selections. Try again with fewer photos." };
    }

    return { success: true, recommendations };
  } catch (err) {
    console.error("[curateCapturedMomentsAction] exception:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to run AI photo curation.",
    };
  }
}
