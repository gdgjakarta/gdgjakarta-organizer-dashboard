"use server";

import { getMediaObjectStream } from "@/lib/r2/client";
import { isAuthorizedExecutiveOrganizerSession } from "@/server/auth-guard";

export type DocumentationPhotoAiMode = "title_and_caption" | "caption_only";

export interface GenerateDocumentationPhotoCopyInput {
  mode: DocumentationPhotoAiMode;
  imageUrl: string;
  storageKey?: string;
  category: string;
  categoryLabel: string;
  currentTitle?: string;
  currentCaption?: string;
  context?: string;
}

export interface GenerateDocumentationPhotoCopyResult {
  success: boolean;
  title?: string;
  caption?: string;
  error?: string;
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function inferMimeType(urlOrKey: string, contentType?: string | null): string {
  const normalizedType = contentType?.split(";")[0]?.trim().toLowerCase();
  if (normalizedType && ALLOWED_MIME_TYPES.has(normalizedType)) {
    return normalizedType;
  }
  const lower = urlOrKey.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

function resolveAllowedMediaHost(): string {
  const rawBase = process.env.NEXT_PUBLIC_R2_PUBLIC_URL?.trim() || "https://assets.gdgjakarta.org";
  try {
    return new URL(rawBase).hostname.toLowerCase();
  } catch {
    return "assets.gdgjakarta.org";
  }
}

async function loadImageInlinePart(
  imageUrl: string,
  storageKey?: string,
): Promise<{ inlineData: { mimeType: string; data: string } } | null> {
  try {
    if (storageKey?.startsWith("community-dashboard/")) {
      const obj = await getMediaObjectStream(storageKey);
      if (obj && obj.size <= MAX_IMAGE_BYTES) {
        const buffer = await obj.arrayBuffer();
        if (buffer.byteLength > 0 && buffer.byteLength <= MAX_IMAGE_BYTES) {
          return {
            inlineData: {
              mimeType: inferMimeType(storageKey, obj.httpMetadata?.contentType),
              data: Buffer.from(buffer).toString("base64"),
            },
          };
        }
      }
    }

    const cleanUrl = imageUrl.trim();
    if (!cleanUrl) return null;

    const parsed = new URL(cleanUrl);
    const allowedHost = resolveAllowedMediaHost();
    if (parsed.protocol !== "https:" || parsed.hostname.toLowerCase() !== allowedHost) {
      return null;
    }

    const res = await fetch(parsed.toString(), {
      method: "GET",
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(10_000) : undefined,
    });
    if (!res.ok) return null;

    const contentLength = Number(res.headers.get("content-length") ?? "0");
    if (contentLength > MAX_IMAGE_BYTES) return null;

    const buffer = await res.arrayBuffer();
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_IMAGE_BYTES) return null;

    return {
      inlineData: {
        mimeType: inferMimeType(parsed.pathname, res.headers.get("content-type")),
        data: Buffer.from(buffer).toString("base64"),
      },
    };
  } catch (err) {
    console.warn(
      "[generateDocumentationPhotoCopyAction] image load skipped:",
      err instanceof Error ? err.message : err,
    );
    return null;
  }
}

/**
 * Generates an example photo title and/or caption for the GDG Jakarta Documentation Guideline
 * using Gemini multimodal inference grounded in organizer-provided context.
 */
export async function generateDocumentationPhotoCopyAction(
  input: GenerateDocumentationPhotoCopyInput,
): Promise<GenerateDocumentationPhotoCopyResult> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer access required." };
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      success: false,
      error: "GEMINI_API_KEY is not configured on the server. Add it to generate AI copy.",
    };
  }

  const mode: DocumentationPhotoAiMode = input.mode === "caption_only" ? "caption_only" : "title_and_caption";
  const categoryLabel = String(input.categoryLabel || input.category || "Event Photo")
    .trim()
    .slice(0, 80);
  const currentTitle = String(input.currentTitle ?? "")
    .trim()
    .slice(0, 120);
  const currentCaption = String(input.currentCaption ?? "")
    .trim()
    .slice(0, 500);
  const context = String(input.context ?? "")
    .trim()
    .slice(0, 800);

  const schemaInstruction =
    mode === "title_and_caption"
      ? JSON.stringify({
          title: "Concise 3-7 word descriptive title",
          caption: "1-2 concise sentences explaining why this shot is a strong reference for event photographers.",
        })
      : JSON.stringify({
          caption: "1-2 concise sentences explaining why this shot is a strong reference for event photographers.",
        });

  const promptLines = [
    "You are a photography director for GDG Jakarta (Google Developer Group Jakarta).",
    "Write concise, practical reference copy for a Photographer/Videographer Documentation Guideline gallery.",
    "Brand rules: Always write 'GDG Jakarta' or 'Google Developer Group Jakarta' (never 'Groups Jakarta' or 'GDG Lead').",
    "Style rules: Direct, helpful, no marketing fluff or generic AI filler. Focus on concrete visual/editorial qualities (framing, lighting/brightness, speaker name/title/event watermark visibility, audience ambience, or workshop interaction).",
    `Photo Category: ${categoryLabel}`,
    currentTitle ? `Current Title: ${currentTitle}` : null,
    currentCaption ? `Current Caption: ${currentCaption}` : null,
    context ? `Organizer Context: ${context}` : null,
    mode === "caption_only"
      ? "Task: Generate ONLY an improved caption that aligns with the current title and organizer context."
      : "Task: Generate BOTH a concise title (3-7 words) and an informative caption (1-2 sentences).",
    `Return ONLY valid JSON matching this exact schema: ${schemaInstruction}`,
  ].filter(Boolean);

  const imagePart = await loadImageInlinePart(input.imageUrl, input.storageKey);
  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    { text: promptLines.join("\n") },
  ];
  if (imagePart) {
    parts.push(imagePart);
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
          temperature: 0.4,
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

    const parsed = JSON.parse(rawText) as { title?: unknown; caption?: unknown };
    const caption = typeof parsed.caption === "string" ? parsed.caption.trim().slice(0, 500) : "";
    const title = typeof parsed.title === "string" ? parsed.title.trim().slice(0, 120) : "";

    if (!caption) {
      return { success: false, error: "AI response did not include a valid caption." };
    }

    if (mode === "title_and_caption") {
      return {
        success: true,
        title: title || currentTitle || `${categoryLabel} Reference Shot`,
        caption,
      };
    }

    return { success: true, caption };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate photo copy.";
    console.error("[generateDocumentationPhotoCopyAction] error:", message);
    return { success: false, error: message };
  }
}
