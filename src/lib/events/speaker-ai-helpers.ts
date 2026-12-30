const MAX_URL_LENGTH = 2000;
// biome-ignore lint/suspicious/noControlCharactersInRegex: reject ASCII control chars in untrusted URLs
const CONTROL_OR_WHITESPACE_RE = /[\s\u0000-\u001f\u007f]/;
const EXPLICIT_SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;
const IPV4_LITERAL_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const BLOCKED_HOSTNAMES = new Set(["localhost", "metadata.google.internal", "metadata.goog"]);
const BLOCKED_HOSTNAME_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa", ".arpa"];

/**
 * Normalizes an optional user-entered website URL, prepending `https://` for bare domains.
 * Returns `null` for empty strings, non-HTTP(S) schemes, credentials, or malformed URLs.
 */
export function normalizeOptionalWebUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) return null;
  if (CONTROL_OR_WHITESPACE_RE.test(trimmed)) return null;

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (EXPLICIT_SCHEME_RE.test(candidate)) return null;
    if (!candidate.includes(".")) return null;
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    if (!parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Strict SSRF guard for user-provided URLs before server-side fetch and on every redirect hop.
 * Expects an explicit `http://` or `https://` URL and blocks single-label hosts, internal suffixes,
 * and all IPv4/IPv6 literals (WHATWG `URL` normalizes hex/octal/integer IPv4 forms to dotted-quad).
 */
export function isSafePublicCrawlUrl(raw: string | null | undefined): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) return false;
  if (CONTROL_OR_WHITESPACE_RE.test(trimmed)) return false;
  if (!/^https?:\/\//i.test(trimmed)) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;

    const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
    if (!host?.includes(".")) return false;
    if (BLOCKED_HOSTNAMES.has(host)) return false;
    if (BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => host.endsWith(suffix))) return false;
    if (IPV4_LITERAL_RE.test(host)) return false;
    if (host.startsWith("[") || host.includes(":")) return false;

    return true;
  } catch {
    return false;
  }
}

export function isLinkedInHost(hostname: string): boolean {
  const clean = hostname.toLowerCase().replace(/\.$/, "");
  return clean === "linkedin.com" || clean.endsWith(".linkedin.com");
}

/**
 * Normalizes a LinkedIn profile URL and extracts its `/in/<slug>` identifier when present.
 */
export function normalizeLinkedInUrl(raw: string | null | undefined): {
  url: string | null;
  slug: string | null;
} {
  const normalized = normalizeOptionalWebUrl(raw);
  if (!normalized) return { url: null, slug: null };

  try {
    const parsed = new URL(normalized);
    if (!isLinkedInHost(parsed.hostname)) return { url: null, slug: null };

    const match = parsed.pathname.match(/^\/in\/([^/?#]+)/i);
    if (match?.[1]) {
      let decoded = match[1];
      try {
        decoded = decodeURIComponent(match[1]);
      } catch {
        // Keep raw slug if percent-encoding is malformed
      }
      const slug = decoded.trim().slice(0, 120);
      if (slug) {
        return {
          url: `https://www.linkedin.com/in/${encodeURIComponent(slug)}`,
          slug,
        };
      }
    }

    return {
      url: `${parsed.origin}${parsed.pathname}`,
      slug: null,
    };
  } catch {
    return { url: null, slug: null };
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    });
}

function extractMetaContent(html: string, attrName: "name" | "property", attrValue: string): string | null {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(
      `<meta\\b[^>]*\\b${attrName}\\s*=\\s*["']${escaped}["'][^>]*\\bcontent\\s*=\\s*["']([^"']*)["'][^>]*>`,
      "i",
    ),
    new RegExp(
      `<meta\\b[^>]*\\bcontent\\s*=\\s*["']([^"']*)["'][^>]*\\b${attrName}\\s*=\\s*["']${escaped}["'][^>]*>`,
      "i",
    ),
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match?.[1]) {
      const cleaned = decodeHtmlEntities(match[1]).replace(/\s+/g, " ").trim();
      if (cleaned) return cleaned;
    }
  }
  return null;
}

function collectJsonLdPersonLines(node: unknown, out: string[], depth = 0): void {
  if (depth > 4 || out.length >= 16 || !node) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectJsonLdPersonLines(item, out, depth + 1);
    }
    return;
  }
  if (typeof node !== "object") return;

  const obj = node as Record<string, unknown>;
  const rawType = obj["@type"];
  const types = Array.isArray(rawType) ? rawType.map(String) : typeof rawType === "string" ? [rawType] : [];
  const isPersonLike =
    types.some((t) => /person|profilepage/i.test(t)) || typeof obj.jobTitle === "string" || Boolean(obj.worksFor);

  if (isPersonLike) {
    if (typeof obj.name === "string" && obj.name.trim()) {
      out.push(`Name: ${obj.name.trim().slice(0, 120)}`);
    }
    if (typeof obj.jobTitle === "string" && obj.jobTitle.trim()) {
      out.push(`Role: ${obj.jobTitle.trim().slice(0, 160)}`);
    }
    if (typeof obj.worksFor === "string" && obj.worksFor.trim()) {
      out.push(`Works For: ${obj.worksFor.trim().slice(0, 160)}`);
    } else if (obj.worksFor && typeof obj.worksFor === "object") {
      const org = obj.worksFor as Record<string, unknown>;
      if (typeof org.name === "string" && org.name.trim()) {
        out.push(`Works For: ${org.name.trim().slice(0, 160)}`);
      }
    }
    if (typeof obj.description === "string" && obj.description.trim()) {
      out.push(`Profile Summary: ${obj.description.trim().slice(0, 600)}`);
    }
    if (Array.isArray(obj.sameAs)) {
      const links = obj.sameAs
        .filter((item): item is string => typeof item === "string" && /^https?:\/\//i.test(item))
        .slice(0, 5);
      if (links.length > 0) {
        out.push(`Profiles: ${links.join(", ")}`);
      }
    }
  }

  if (obj["@graph"]) collectJsonLdPersonLines(obj["@graph"], out, depth + 1);
  if (obj.mainEntity) collectJsonLdPersonLines(obj.mainEntity, out, depth + 1);
}

function extractJsonLdSummary(html: string, maxChars = 1500): string {
  const lines: string[] = [];
  const re = /<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match = re.exec(html);
  while (match !== null) {
    const rawJson = match[1]?.trim();
    if (rawJson) {
      try {
        const parsed = JSON.parse(rawJson) as unknown;
        collectJsonLdPersonLines(parsed, lines);
      } catch {
        // Ignore malformed JSON-LD blocks
      }
    }
    if (lines.length >= 16) break;
    match = re.exec(html);
  }
  const unique = Array.from(new Set(lines));
  return unique.join("\n").slice(0, maxChars).trim();
}

/**
 * Extracts metadata, JSON-LD person details, and visible body text from untrusted HTML.
 */
export function extractReadableWebsiteSnippet(html: string, maxChars = 6000): string {
  if (!html || typeof html !== "string") return "";

  const headerLines: string[] = [];
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch?.[1]) {
    const title = decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, " ").trim();
    if (title) headerLines.push(`Title: ${title.slice(0, 200)}`);
  }

  const metaDescription = extractMetaContent(html, "name", "description");
  const ogTitle = extractMetaContent(html, "property", "og:title");
  const ogDescription = extractMetaContent(html, "property", "og:description");
  if (ogTitle && !headerLines.some((line) => line.includes(ogTitle))) {
    headerLines.push(`OG Title: ${ogTitle.slice(0, 200)}`);
  }
  if (metaDescription) headerLines.push(`Meta Description: ${metaDescription.slice(0, 400)}`);
  if (ogDescription && ogDescription !== metaDescription) {
    headerLines.push(`OG Description: ${ogDescription.slice(0, 400)}`);
  }

  const jsonLd = extractJsonLdSummary(html, 1500);
  if (jsonLd) {
    headerLines.push(jsonLd);
  }

  const stripped = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|nav|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/?(p|div|section|article|main|header|aside|h[1-6]|li|br|hr|tr|td|th|blockquote)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  const bodyText = decodeHtmlEntities(stripped)
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");

  const parts = [...headerLines];
  if (bodyText) parts.push(bodyText);
  return parts.join("\n").slice(0, maxChars).trim();
}

/**
 * Parses a JSON object from Gemini output, tolerating markdown code fences or surrounding prose.
 */
export function parseGeminiJsonObject<T extends Record<string, unknown>>(rawText: string): T | null {
  if (!rawText || typeof rawText !== "string") return null;
  let trimmed = rawText.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch?.[1]) {
    trimmed = fenceMatch[1].trim();
  }

  const tryParse = (candidate: string): T | null => {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as T;
      }
      return null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(trimmed);
  if (direct) return direct;

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return tryParse(trimmed.slice(firstBrace, lastBrace + 1));
  }
  return null;
}

function clampAtWordBoundary(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const limit = Math.max(0, maxLen - 3);
  const sliced = text.slice(0, limit);
  const lastSpace = sliced.lastIndexOf(" ");
  const base = lastSpace > limit * 0.6 ? sliced.slice(0, lastSpace) : sliced;
  return `${base.trimEnd()}...`;
}

function stripMarkdownFormatting(text: string): string {
  return text
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1");
}

function normalizeParagraphs(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function cleanAiTalkTitle(raw: string, maxLen = 120): string {
  if (!raw || typeof raw !== "string") return "";
  let cleaned = stripMarkdownFormatting(raw.replace(/<[^>]*>/g, " "))
    .replace(/^(?:talk\s+title|title|session)\s*:\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if ((cleaned.startsWith('"') && cleaned.endsWith('"')) || (cleaned.startsWith("“") && cleaned.endsWith("”"))) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return clampAtWordBoundary(cleaned, maxLen);
}

export function cleanAiTalkAbstract(raw: string, maxLen = 1500): string {
  if (!raw || typeof raw !== "string") return "";
  const withoutBoilerplate = raw
    .replace(/<[^>]*>/g, " ")
    .replace(/^(?:Join us for (?:an exciting|a)|In this event,|Welcome to our event,|RSVP now and).*?[.!?]\s*/i, "")
    .replace(/(?:Don't miss out|Secure your spot|See you there|RSVP today)[^.]*\.?\s*$/i, "");
  return clampAtWordBoundary(normalizeParagraphs(stripMarkdownFormatting(withoutBoilerplate)), maxLen);
}

export function cleanAiSpeakerBio(raw: string, maxLen = 1800): string {
  if (!raw || typeof raw !== "string") return "";
  const cleaned = stripMarkdownFormatting(raw.replace(/<[^>]*>/g, " ")).replace(/\s*\[\d+(?:,\s*\d+)*\]/g, "");
  return clampAtWordBoundary(normalizeParagraphs(cleaned), maxLen);
}
