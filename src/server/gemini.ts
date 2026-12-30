export const DEFAULT_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-helium",
  "gemini-4-hydrogen",
] as const;

export type GeminiGenerateResult =
  | {
      ok: true;
      text: string;
      payload: unknown;
      model: string;
    }
  | {
      ok: false;
      error: string;
      status?: number;
    };

function isRetryableStatus(status: number): boolean {
  return status === 404 || status === 429 || status >= 500;
}

/**
 * Calls Gemini `generateContent` with automatic fallback across models on
 * unavailable/retired (404), rate-limited (429), and 5xx errors.
 */
export async function generateGeminiContent(
  apiKey: string,
  body: Record<string, unknown>,
  options?: {
    models?: readonly string[];
    timeoutMs?: number;
  },
): Promise<GeminiGenerateResult> {
  const models = options?.models?.length ? options.models : DEFAULT_GEMINI_MODELS;
  const timeoutMs = options?.timeoutMs ?? 25_000;
  let lastError = "Gemini API request failed.";
  let lastStatus: number | undefined;

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(timeoutMs) : undefined,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        lastStatus = res.status;
        lastError = `Gemini API returned ${res.status}: ${errText.slice(0, 200)}`;
        if (isRetryableStatus(res.status) && i < models.length - 1) {
          console.warn(`[gemini] ${model} failed with ${res.status}, falling back to ${models[i + 1]}`);
          continue;
        }
        return { ok: false, error: lastError, status: lastStatus };
      }

      const payload = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
      };
      const parts = payload.candidates?.[0]?.content?.parts ?? [];
      const nonThoughtText = parts
        .filter((part) => !part.thought && typeof part.text === "string")
        .map((part) => part.text as string)
        .join("")
        .trim();
      const text = nonThoughtText || parts.find((part) => typeof part.text === "string")?.text?.trim();
      if (!text) {
        return { ok: false, error: "Gemini API returned an empty response." };
      }

      return { ok: true, text, payload, model };
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Gemini API request failed.";
      if (i < models.length - 1) {
        console.warn(`[gemini] ${model} threw error, falling back to ${models[i + 1]}:`, lastError);
      }
    }
  }

  return { ok: false, error: lastError, status: lastStatus };
}
