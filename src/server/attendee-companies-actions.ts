"use server";

import type { AttendeeCompanyItem } from "@/lib/content/types";
import { getServiceAccountAccessToken, isServiceAccountConfigured } from "@/lib/google-service-account";
import {
  aggregateAttendeeCompanies,
  isSafePublicLogoUrl,
  matchFigmaLogo,
  normalizeCompanyKey,
  type RawAttendeeCompanyAggregate,
  type RawRegistrationCompanyRecord,
} from "@/lib/partnership/attendee-companies";
import { FIGMA_LOGO_FILE_KEY } from "@/lib/partnership/figma-logo-catalog";
import { uploadMediaObject } from "@/lib/r2/client";
import { isAuthorizedExecutiveOrganizerSession } from "@/server/auth-guard";

const DATASTORE_SCOPE = "https://www.googleapis.com/auth/datastore";
const R2_LOGO_PREFIX = "community-dashboard/attendee-companies";
const GEMINI_MODEL = "gemini-3.5-flash-lite";

// shortcut: caps full-collection scan at 20,000 registrations per on-demand sync; upgrade to incremental counters once all-time registrations exceed 20k.
const PAGE_SIZE = 2000;
const MAX_PAGES = 10;
const MAX_LOGO_BYTES = 5 * 1024 * 1024;

const REGISTRATION_SELECT_FIELDS = [
  "member_id",
  "member_email",
  "member_company",
  "event_id",
  "status",
  "answers",
];

function decodeFirestoreValue(value: unknown): unknown {
  if (!value || typeof value !== "object") return value;
  const obj = value as Record<string, unknown>;
  if ("stringValue" in obj) return obj.stringValue;
  if ("integerValue" in obj) return Number(obj.integerValue);
  if ("doubleValue" in obj) return Number(obj.doubleValue);
  if ("booleanValue" in obj) return Boolean(obj.booleanValue);
  if ("nullValue" in obj) return null;
  if ("timestampValue" in obj) return obj.timestampValue;
  if ("mapValue" in obj) {
    const fields = ((obj.mapValue as { fields?: Record<string, unknown> }).fields ?? {}) as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) out[k] = decodeFirestoreValue(v);
    return out;
  }
  if ("arrayValue" in obj) {
    const values = (obj.arrayValue as { values?: unknown[] }).values ?? [];
    return values.map(decodeFirestoreValue);
  }
  return obj;
}

async function fetchAllRegistrationsForCompanies(serviceToken: string): Promise<RawRegistrationCompanyRecord[]> {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "";
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "";
  if (!projectId || !apiKey) return [];

  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery?key=${apiKey}`;
  const results: RawRegistrationCompanyRecord[] = [];
  let lastDocName: string | null = null;

  for (let page = 0; page < MAX_PAGES; page++) {
    const structuredQuery: Record<string, unknown> = {
      from: [{ collectionId: "event_registrations" }],
      select: {
        fields: REGISTRATION_SELECT_FIELDS.map((fieldPath) => ({ fieldPath })),
      },
      orderBy: [{ field: { fieldPath: "__name__" }, direction: "ASCENDING" }],
      limit: PAGE_SIZE,
    };

    if (lastDocName) {
      structuredQuery.startAt = {
        values: [{ referenceValue: lastDocName }],
        before: false,
      };
    }

    const res = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${serviceToken}`,
      },
      cache: "no-store",
      body: JSON.stringify({ structuredQuery }),
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(15_000) : undefined,
    });

    if (!res.ok) {
      throw new Error(`Firestore registrations query failed (${res.status}): ${await res.text()}`);
    }

    const rows = (await res.json()) as Array<{ document?: { name?: string; fields?: Record<string, unknown> } }>;
    if (!Array.isArray(rows)) break;

    let pageDocCount = 0;
    for (const row of rows) {
      if (!row.document?.name || !row.document.fields) continue;
      pageDocCount += 1;
      lastDocName = row.document.name;
      const decoded: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(row.document.fields)) {
        decoded[k] = decodeFirestoreValue(v);
      }
      results.push({
        id: row.document.name.split("/").pop() ?? "",
        event_id: decoded.event_id as string | number | null | undefined,
        member_id: decoded.member_id as string | number | null | undefined,
        member_email: typeof decoded.member_email === "string" ? decoded.member_email : null,
        member_company: typeof decoded.member_company === "string" ? decoded.member_company : null,
        status: typeof decoded.status === "string" ? decoded.status : null,
        answers:
          decoded.answers && typeof decoded.answers === "object"
            ? (decoded.answers as Record<string, unknown>)
            : null,
      });
    }

    if (pageDocCount < PAGE_SIZE) break;
  }

  return results;
}

/**
 * Fetches and aggregates all-time attendee companies across every GDG Jakarta event registration.
 */
export async function fetchAllTimeAttendeeCompaniesAction(): Promise<{
  success: boolean;
  companies?: RawAttendeeCompanyAggregate[];
  totalRegistrationsScanned?: number;
  totalUniqueAttendeesWithCompany?: number;
  syncedAt?: string;
  error?: string;
}> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer access required." };
  }

  if (!isServiceAccountConfigured()) {
    return { success: false, error: "Firebase service account is not configured on the server." };
  }

  try {
    const serviceToken = await getServiceAccountAccessToken(DATASTORE_SCOPE);
    const rows = await fetchAllRegistrationsForCompanies(serviceToken);
    const aggregated = aggregateAttendeeCompanies(rows);

    return {
      success: true,
      companies: aggregated.companies.slice(0, 400),
      totalRegistrationsScanned: aggregated.totalRegistrationsScanned,
      totalUniqueAttendeesWithCompany: aggregated.totalUniqueAttendeesWithCompany,
      syncedAt: new Date().toISOString(),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch all-time attendee companies.";
    console.error("[fetchAllTimeAttendeeCompaniesAction] error:", message);
    return { success: false, error: message };
  }
}

/**
 * Uses Gemini AI to deduplicate and curate ONLY top-tier / recognizable companies from all-time attendee registrations,
 * then resolves logos from the Figma Logo Library first.
 */
export async function curateTopTierCompaniesWithAiAction(input: {
  rawCompanies: Array<{ name: string; attendeeCount: number }>;
  maxCompanies?: number;
}): Promise<{
  success: boolean;
  companies?: AttendeeCompanyItem[];
  curatedAt?: string;
  error?: string;
}> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer access required." };
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      success: false,
      error: "GEMINI_API_KEY is not configured on the server. Add it to curate companies with AI.",
    };
  }

  const sanitizedInput = (input.rawCompanies ?? [])
    .filter((c) => typeof c?.name === "string" && c.name.trim().length >= 2)
    .slice(0, 300)
    .map((c) => ({
      name: c.name.trim().slice(0, 100),
      count: Math.max(1, Math.round(Number(c.attendeeCount) || 1)),
    }));

  if (sanitizedInput.length === 0) {
    return { success: false, error: "No attendee company records found to curate." };
  }

  const maxCompanies = Math.min(Math.max(input.maxCompanies ?? 36, 5), 60);

  const prompt = [
    "You are a senior partnership strategist for GDG Jakarta (Google Developer Group Jakarta).",
    "Below is a list of raw company/organization names entered by event attendees with their attendee counts.",
    `Your task: curate up to ${maxCompanies} TOP-TIER, well-known companies ONLY (for a public "Where Our Attendees Work" logo wall for sponsors & partners).`,
    "Strict inclusion criteria:",
    "- INCLUDE: Leading global tech companies (Google, Microsoft, AWS, Meta, Apple, ByteDance, Grab, Sea, IBM, Oracle, SAP, Accenture, etc.), Indonesian tech unicorns/decacorns & notable startups (GoTo/Gojek, Tokopedia, Traveloka, Bukalapak, Blibli, Tiket.com, Xendit, Midtrans, Mekari, Ruangguru, Vidio, DANA, OVO, Flip, Bibit, Stockbit, Halodoc, Ajaib, Kredivo, Akulaku, Amartha, Privy, etc.), major banks & digital banks (BCA, Bank Mandiri, BRI, BNI, BSI, Danamon, CIMB Niaga, Permata Bank, DBS, OCBC, UOB, Bank Jago, SeaBank, Jenius/BTPN, blu, Superbank, Allo Bank, etc.), major telcos/ISPs (Telkomsel, Telkom Indonesia, Indosat, XL Axiata, Biznet, etc.), and major conglomerates/consulting/enterprise firms (Astra, Pertamina, Garuda Indonesia, Unilever, Deloitte, PwC, EY, KPMG, BCG, McKinsey, Shopee, Lazada, etc.).",
    "- EXCLUDE: Universities, schools, colleges, bootcamps, student clubs, government ministries (unless major tech/financial regulator like Bank Indonesia / OJK), generic 'Freelance'/'Self-employed'/'Personal', tiny unknown agencies/CVs, or misspelled gibberish.",
    "- MERGE duplicates, typos, and subsidiaries into one clean canonical brand name (e.g., 'PT Bank Central Asia Tbk' + 'Bank BCA' + 'BCA' -> 'BCA', summing their attendee counts).",
    "- Provide the official company website URL (https://...) and a short category (e.g. 'Tech', 'Banking', 'Fintech', 'E-Commerce', 'Telco', 'Consulting', 'Enterprise').",
    "- Sort by brand prestige and combined attendee count descending.",
    "- Return ONLY valid JSON matching this schema:",
    JSON.stringify({
      companies: [
        {
          name: "Canonical brand name (short, clean)",
          category: "Tech | Banking | Fintech | E-Commerce | Telco | Consulting | Enterprise | Media",
          websiteUrl: "https://example.com",
          attendeeCount: 42,
        },
      ],
    }),
    "",
    "--- RAW ATTENDEE COMPANIES (JSON) ---",
    JSON.stringify(sanitizedInput),
  ].join("\n");

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.2,
        },
      }),
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(30_000) : undefined,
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
      companies?: Array<{
        name?: string;
        category?: string;
        websiteUrl?: string;
        attendeeCount?: number;
      }>;
    };

    const seenKeys = new Set<string>();
    const curated: AttendeeCompanyItem[] = [];

    for (const row of parsed.companies ?? []) {
      const name = typeof row?.name === "string" ? row.name.trim().slice(0, 100) : "";
      if (!name) continue;
      const normalizedKey = normalizeCompanyKey(name);
      if (!normalizedKey || seenKeys.has(normalizedKey)) continue;
      seenKeys.add(normalizedKey);

      const websiteUrl =
        typeof row.websiteUrl === "string" && isSafePublicLogoUrl(row.websiteUrl.trim())
          ? row.websiteUrl.trim()
          : undefined;

      // Resolve logo from Figma Logo Library FIRST
      const figmaMatch = matchFigmaLogo(name);

      curated.push({
        id: `company-${normalizedKey.replace(/\s+/g, "-")}`,
        name,
        normalizedKey,
        attendeeCount: Math.max(1, Math.round(Number(row.attendeeCount) || 1)),
        category: typeof row.category === "string" ? row.category.trim().slice(0, 60) : undefined,
        websiteUrl,
        logoUrl: figmaMatch?.localSvgPath,
        logoSource: figmaMatch?.localSvgPath ? "figma" : undefined,
        figmaNodeId: figmaMatch?.figmaNodeId,
        visible: true,
        order: curated.length,
      });

      if (curated.length >= maxCompanies) break;
    }

    return {
      success: true,
      companies: curated,
      curatedAt: new Date().toISOString(),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to curate companies with AI.";
    console.error("[curateTopTierCompaniesWithAiAction] error:", message);
    return { success: false, error: message };
  }
}

async function verifyImageUrl(url: string): Promise<{ ok: boolean; contentType?: string }> {
  if (!isSafePublicLogoUrl(url)) return { ok: false };
  if (url.startsWith("/logos/figma/")) return { ok: true, contentType: "image/svg+xml" };

  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "image/svg+xml,image/png,image/webp,image/*;q=0.8",
        "User-Agent": "GDGJakartaLogoVerifier/1.0",
      },
      redirect: "follow",
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(8_000) : undefined,
    });
    if (!res.ok) return { ok: false };
    const ct = (res.headers.get("content-type") ?? "").toLowerCase();
    if (ct.startsWith("image/") || ct.includes("svg")) {
      return { ok: true, contentType: ct };
    }
    return { ok: false };
  } catch {
    return { ok: false };
  }
}

function extractDomain(url?: string): string | null {
  if (!url) return null;
  try {
    const normalized = url.startsWith("http") ? url : `https://${url}`;
    const host = new URL(normalized).hostname.replace(/^www\./i, "").toLowerCase();
    return host.includes(".") ? host : null;
  } catch {
    return null;
  }
}

/**
 * Finds a company logo: checks Figma Logo Library first (unless skipFigma=true),
 * then uses Gemini AI with Google Search grounding to locate an official verified logo URL on the internet.
 */
export async function findCompanyLogoWithAiAction(input: {
  companyName: string;
  websiteUrl?: string;
  skipFigma?: boolean;
}): Promise<{
  success: boolean;
  logoUrl?: string;
  logoSource?: "figma" | "ai_web";
  figmaNodeId?: string;
  websiteUrl?: string;
  candidates?: string[];
  error?: string;
}> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer access required." };
  }

  const companyName = String(input.companyName ?? "").trim().slice(0, 120);
  if (!companyName) {
    return { success: false, error: "Company name is required." };
  }

  // 1. Check Figma Logo Library first unless explicitly skipped
  if (!input.skipFigma) {
    const figmaMatch = matchFigmaLogo(companyName);
    if (figmaMatch?.localSvgPath) {
      return {
        success: true,
        logoUrl: figmaMatch.localSvgPath,
        logoSource: "figma",
        figmaNodeId: figmaMatch.figmaNodeId,
        websiteUrl: input.websiteUrl,
        candidates: [figmaMatch.localSvgPath],
      };
    }
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      success: false,
      error: "GEMINI_API_KEY is not configured on the server. Upload a logo or paste an image URL instead.",
    };
  }

  const prompt = [
    `Find the official company website domain and direct high-resolution transparent logo image URLs (SVG or PNG, horizontal wordmark preferred) for the company: "${companyName}"${input.websiteUrl ? ` (website hint: ${input.websiteUrl})` : ""}.`,
    "Prefer official Wikimedia Commons direct file URLs (https://upload.wikimedia.org/wikipedia/commons/...), official brand/press kit SVG/PNG URLs, or clean transparent PNG/SVG logos.",
    "Do NOT return HTML page URLs (like commons.wikimedia.org/wiki/File:...) — return direct image URLs only.",
    "Return ONLY valid JSON with this exact shape (no markdown fences):",
    JSON.stringify({
      websiteUrl: "https://official-company-domain.com",
      domain: "official-company-domain.com",
      logoUrls: ["https://upload.wikimedia.org/wikipedia/commons/.../Logo.svg"],
    }),
  ].join("\n");

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
        generationConfig: {
          temperature: 0.1,
        },
      }),
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(20_000) : undefined,
    });

    const candidateUrls: string[] = [];
    let resolvedWebsite = input.websiteUrl?.trim() || undefined;
    let resolvedDomain = extractDomain(resolvedWebsite);

    if (res.ok) {
      const payload = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = payload.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? "")
        .join("\n")
        .trim();

      if (rawText) {
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          try {
            const parsed = JSON.parse(jsonMatch[0]) as {
              websiteUrl?: string;
              domain?: string;
              logoUrls?: unknown;
            };
            if (typeof parsed.websiteUrl === "string" && isSafePublicLogoUrl(parsed.websiteUrl)) {
              resolvedWebsite = parsed.websiteUrl.trim();
            }
            if (typeof parsed.domain === "string") {
              resolvedDomain = extractDomain(parsed.domain) ?? resolvedDomain;
            }
            if (Array.isArray(parsed.logoUrls)) {
              for (const u of parsed.logoUrls) {
                if (typeof u === "string" && isSafePublicLogoUrl(u)) {
                  candidateUrls.push(u.trim());
                }
              }
            }
          } catch {
            // Fall through to domain-based logo fallbacks
          }
        }
      }
    }

    // Add reliable domain-based logo fallbacks if we have the official domain
    if (resolvedDomain) {
      candidateUrls.push(`https://logo.clearbit.com/${resolvedDomain}`);
      candidateUrls.push(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(resolvedDomain)}&sz=256`);
    }

    const uniqueCandidates = Array.from(new Set(candidateUrls)).slice(0, 8);
    const verified: string[] = [];

    for (const candidate of uniqueCandidates) {
      const check = await verifyImageUrl(candidate);
      if (check.ok) {
        verified.push(candidate);
        if (verified.length >= 3) break;
      }
    }

    if (verified.length === 0) {
      return {
        success: false,
        websiteUrl: resolvedWebsite,
        error: `No verified logo image found online for "${companyName}". You can paste/upload a logo to R2 or provide an image URL.`,
      };
    }

    return {
      success: true,
      logoUrl: verified[0],
      logoSource: "ai_web",
      websiteUrl: resolvedWebsite,
      candidates: verified,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to search logo with AI.";
    console.error("[findCompanyLogoWithAiAction] error:", message);
    return { success: false, error: message };
  }
}

/**
 * Downloads a verified external logo URL and persists it into the GDG Jakarta R2 bucket
 * so it never breaks due to hotlink restrictions or upstream link rot.
 */
export async function importLogoUrlToR2Action(input: {
  imageUrl: string;
  companyName: string;
}): Promise<{ success: boolean; url?: string; storageKey?: string; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer access required." };
  }

  const imageUrl = String(input.imageUrl ?? "").trim();
  if (!isSafePublicLogoUrl(imageUrl) || imageUrl.startsWith("/")) {
    return { success: false, error: "Please provide a valid public HTTPS image URL." };
  }

  try {
    const res = await fetch(imageUrl, {
      headers: {
        Accept: "image/svg+xml,image/png,image/webp,image/*;q=0.8",
        "User-Agent": "GDGJakartaLogoImporter/1.0",
      },
      redirect: "follow",
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(12_000) : undefined,
    });

    if (!res.ok) {
      return { success: false, error: `Could not download logo (HTTP ${res.status}).` };
    }

    const contentType = (res.headers.get("content-type") ?? "image/png").split(";")[0].trim().toLowerCase();
    if (!contentType.startsWith("image/")) {
      return { success: false, error: `URL did not return an image (got ${contentType}).` };
    }

    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > MAX_LOGO_BYTES) {
      return { success: false, error: "Logo file is empty or exceeds the 5 MB limit." };
    }

    const ext =
      contentType.includes("svg")
        ? "svg"
        : contentType.includes("webp")
          ? "webp"
          : contentType.includes("jpeg") || contentType.includes("jpg")
            ? "jpg"
            : "png";

    const slug =
      normalizeCompanyKey(input.companyName || "company")
        .replace(/\s+/g, "-")
        .slice(0, 60) || "company";
    const fileName = `${slug}-${Date.now()}.${ext}`;

    const uploaded = await uploadMediaObject(R2_LOGO_PREFIX, fileName, buf, {
      contentType,
      customMetadata: {
        sourceUrl: imageUrl.slice(0, 500),
      },
    });

    if (!uploaded.success || !uploaded.item) {
      return { success: false, error: uploaded.error ?? "Failed to upload logo to R2." };
    }

    return {
      success: true,
      url: uploaded.item.url,
      storageKey: uploaded.item.key,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to import logo to R2.";
    console.error("[importLogoUrlToR2Action] error:", message);
    return { success: false, error: message };
  }
}

/**
 * Exports a non-pre-bundled node from the Figma Logo Library (xHBF6BLWwv9P0hcqQvvvtp)
 * via Figma REST API (requires FIGMA_ACCESS_TOKEN on server) and saves it into R2.
 */
export async function exportFigmaNodeToR2Action(input: {
  figmaNodeId: string;
  companyName: string;
}): Promise<{ success: boolean; url?: string; storageKey?: string; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer access required." };
  }

  const figmaToken = process.env.FIGMA_ACCESS_TOKEN?.trim();
  if (!figmaToken) {
    return {
      success: false,
      error:
        "This Figma logo is not pre-exported locally and FIGMA_ACCESS_TOKEN is not configured on the server. Use Find with AI or paste/upload the logo instead.",
    };
  }

  const nodeId = String(input.figmaNodeId ?? "").trim();
  if (!/^\d+:\d+$/.test(nodeId)) {
    return { success: false, error: "Invalid Figma node ID." };
  }

  try {
    const apiUrl = `https://api.figma.com/v1/images/${FIGMA_LOGO_FILE_KEY}?ids=${encodeURIComponent(nodeId)}&format=svg`;
    const metaRes = await fetch(apiUrl, {
      headers: { "X-Figma-Token": figmaToken },
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(12_000) : undefined,
    });

    if (!metaRes.ok) {
      return { success: false, error: `Figma API returned ${metaRes.status}.` };
    }

    const meta = (await metaRes.json()) as { images?: Record<string, string | null> };
    const svgUrl = meta.images?.[nodeId];
    if (!svgUrl) {
      return { success: false, error: "Figma did not return an SVG export URL for this node." };
    }

    return await importLogoUrlToR2Action({ imageUrl: svgUrl, companyName: input.companyName });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to export Figma logo.";
    console.error("[exportFigmaNodeToR2Action] error:", message);
    return { success: false, error: message };
  }
}
