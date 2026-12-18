import {
  FIGMA_LOGO_CATALOG,
  type FigmaLogoCatalogEntry,
} from "./figma-logo-catalog";

export interface RawRegistrationCompanyRecord {
  id?: string;
  event_id?: string | number | null;
  member_id?: string | number | null;
  member_email?: string | null;
  member_company?: string | null;
  status?: string | null;
  answers?: Record<string, unknown> | null;
}

export interface RawAttendeeCompanyAggregate {
  name: string;
  normalizedKey: string;
  attendeeCount: number;
  rawVariants: string[];
}

const EXCLUDED_STATUSES = new Set(["rejected", "canceled", "cancelled", "expired", "failed"]);

const JUNK_COMPANY_PATTERNS: ReadonlyArray<RegExp> = [
  /^[-–—_.!?/\\0-9\s]+$/,
  /^(n\/?a|none|null|nil|nothing|nope|no|tidak\s*ada|belum\s*ada|tidak|belum|kosong|-)$/i,
  /^(freelance|freelancer|self[\s-]?employed|independent|wiraswasta|wirausaha|pekerja\s*lepas|personal|individual|private|pribadi|sendiri|home|rumah)$/i,
  /^(student|mahasiswa|mahasiswi|pelajar|fresh\s*graduate|freshgrad|job\s*seeker|jobseeker|unemployed|looking\s*for|open\s*to\s*work|career\s*break|pengangguran|umum|general|public|community|komunitas)$/i,
  /^(other|others|lainnya|etc|test|testing|asdf|qwerty|abc|xyz|unknown|secret|confidential|rahasia)$/i,
  /^https?:\/\//i,
  /@/,
];

const COMPANY_ANSWER_KEYS = [
  "company_or_institution",
  "company",
  "organization",
  "company_name",
  "current_company",
  "institution",
  "workplace",
  "affiliation",
] as const;

const COMPANY_KEY_REGEX = /company|organization|perusahaan|instansi|workplace|affiliation|employer/i;

/**
 * Strips Indonesian/international legal wrappers and punctuation to produce a stable grouping key.
 */
export function normalizeCompanyKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(pt|cv|ud|tbk|persero|inc|incorporated|ltd|limited|llc|pte|co|corp|corporation|gmbh|ag|sa|bv)\b\.?/gi, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function isJunkCompanyName(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 2 || trimmed.length > 120) return true;
  return JUNK_COMPANY_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function extractCompanyFromRegistration(reg: RawRegistrationCompanyRecord): string {
  const answers = reg.answers;
  if (answers && typeof answers === "object") {
    for (const key of COMPANY_ANSWER_KEYS) {
      const val = answers[key];
      if (val !== undefined && val !== null && String(val).trim() !== "") {
        return String(val).trim();
      }
    }
    for (const [key, val] of Object.entries(answers)) {
      if (COMPANY_KEY_REGEX.test(key) && val !== undefined && val !== null && String(val).trim() !== "") {
        return String(val).trim();
      }
    }
  }
  if (typeof reg.member_company === "string" && reg.member_company.trim()) {
    return reg.member_company.trim();
  }
  return "";
}

/**
 * Aggregates unique attendees per company across all-time event registrations.
 */
export function aggregateAttendeeCompanies(registrations: ReadonlyArray<RawRegistrationCompanyRecord>): {
  companies: RawAttendeeCompanyAggregate[];
  totalRegistrationsScanned: number;
  totalUniqueAttendeesWithCompany: number;
} {
  const attendeeCompanyMap = new Map<string, string>();
  let totalRegistrationsScanned = 0;

  for (let i = 0; i < registrations.length; i++) {
    const reg = registrations[i];
    const status = String(reg.status ?? "")
      .trim()
      .toLowerCase();
    if (status && EXCLUDED_STATUSES.has(status)) continue;

    totalRegistrationsScanned += 1;
    const rawCompany = extractCompanyFromRegistration(reg);
    if (!rawCompany || isJunkCompanyName(rawCompany)) continue;

    const emailKey = (reg.member_email ?? "").trim().toLowerCase();
    const memberIdKey = reg.member_id !== undefined && reg.member_id !== null ? String(reg.member_id).trim() : "";
    const participantKey = emailKey || memberIdKey || reg.id || `anon_${i}`;

    // Keep the most informative non-empty company string for each unique attendee
    const existing = attendeeCompanyMap.get(participantKey);
    if (!existing || rawCompany.length > existing.length) {
      attendeeCompanyMap.set(participantKey, rawCompany);
    }
  }

  const buckets = new Map<
    string,
    { count: number; variantCounts: Map<string, number> }
  >();

  for (const rawCompany of attendeeCompanyMap.values()) {
    const normalized = normalizeCompanyKey(rawCompany);
    if (!normalized || normalized.length < 2) continue;

    let bucket = buckets.get(normalized);
    if (!bucket) {
      bucket = { count: 0, variantCounts: new Map() };
      buckets.set(normalized, bucket);
    }
    bucket.count += 1;
    bucket.variantCounts.set(rawCompany, (bucket.variantCounts.get(rawCompany) ?? 0) + 1);
  }

  const companies: RawAttendeeCompanyAggregate[] = [];
  for (const [normalizedKey, bucket] of buckets.entries()) {
    const sortedVariants = Array.from(bucket.variantCounts.entries()).sort(
      (a, b) => b[1] - a[1] || a[0].length - b[0].length,
    );
    const displayName = sortedVariants[0]?.[0] ?? normalizedKey;
    companies.push({
      name: displayName,
      normalizedKey,
      attendeeCount: bucket.count,
      rawVariants: sortedVariants.slice(0, 5).map(([v]) => v),
    });
  }

  companies.sort((a, b) => b.attendeeCount - a.attendeeCount || a.name.localeCompare(b.name));

  return {
    companies,
    totalRegistrationsScanned,
    totalUniqueAttendeesWithCompany: attendeeCompanyMap.size,
  };
}

// ── Figma Logo Catalog Matching ────────────────────────────────────────────

const FIGMA_COMPANY_ALIASES: Record<string, string> = {
  "bank central asia": "bca",
  "bank bca": "bca",
  "bca digital": "blu-by-bca-digital",
  blu: "blu-by-bca-digital",
  "bank mandiri": "mandiri",
  "bank rakyat indonesia": "bri",
  "bank bri": "bri",
  "bank negara indonesia": "bni",
  "bank bni": "bni",
  "bank syariah indonesia": "bsi",
  "bank bsi": "bsi",
  "bank danamon": "danamon",
  "bank danamon indonesia": "danamon",
  "bank cimb niaga": "cimb-niaga",
  cimb: "cimb-niaga",
  "bank permata": "permata-bank",
  permata: "permata-bank",
  "ocbc nisp": "ocbc",
  "bank ocbc": "ocbc",
  "bank ocbc nisp": "ocbc",
  "bank uob": "uob",
  "uob indonesia": "uob",
  "bank hsbc": "hsbc",
  "hsbc indonesia": "hsbc",
  "bank maybank": "maybank",
  "maybank indonesia": "maybank",
  dbs: "bank-dbs-indonesia",
  "dbs bank": "bank-dbs-indonesia",
  "bank dbs": "bank-dbs-indonesia",
  btpn: "bank-btpn",
  "smbc indonesia": "bank-btpn",
  "bank jago": "bank-jago-syariah",
  jago: "bank-jago-syariah",
  seabank: "bank-seabank-indonesia",
  "sea bank": "bank-seabank-indonesia",
  "allo bank": "allo-bank-indonesia",
  allobank: "allo-bank-indonesia",
  "neo bank": "bank-neo-commerce",
  neobank: "bank-neo-commerce",
  bnc: "bank-neo-commerce",
  "bank btn": "bank-tabungan-negara-btn",
  btn: "bank-tabungan-negara-btn",
  "bank raya": "bank-raya-indonesia",
  "standard chartered": "standard-chartered-bank",
  citi: "citibank",
  "jpmorgan": "jp-morgan-chase-bank",
  "jp morgan": "jp-morgan-chase-bank",
  "tokopedia": "tokopedia",
  "shopee indonesia": "shopee",
  "lazada indonesia": "lazada",
  "gojek": "gopay",
  "goto financial": "gopay",
  "gopay": "gopay",
  "ovo": "ovo",
  "dana indonesia": "dana",
  "linkaja": "link-aja",
  "shopeepay": "shopee-pay",
  "oy indonesia": "oy",
  "ayoconnect": "ayo-connect",
  "privyid": "privy",
  "privy id": "privy",
  "telkomsel": "telkomsel",
  "indosat ooredoo": "indosat",
  "indosat ooredoo hutchison": "indosat",
  "ioh": "indosat",
  "xl axiata": "xl",
  "smartfren telecom": "smartfren",
  "biznet networks": "biznet",
  "myrepublic": "my-republic",
  "telkom indonesia": "indihome",
  "telkom": "indihome",
  "garuda": "garuda-indonesia",
  "kereta api indonesia": "kai",
  "pertamina": "my-pertamina",
  "bpjs": "bpjs-kesehatan",
  "bpjs ketenagakerjaan": "bpjs-tk",
  "bank mega": "mega",
  "indomarco": "indomaret",
  "sumber alfaria trijaya": "alfamart",
  "alfa": "alfamart",
  "linkedin": "linkedin",
  "tiktok": "tiktok",
  "bytedance": "tiktok",
  "spotify": "spotify",
  "vidio": "vidio",
  "mastercard": "mastercard",
  "amex": "american-express",
  "otoritas jasa keuangan": "ojk",
  "manulife indonesia": "manulife",
  "zurich indonesia": "zurich",
  "fwd insurance": "fwd",
  "home credit indonesia": "home-credit",
};

const CATALOG_BY_SLUG = new Map<string, FigmaLogoCatalogEntry>(
  FIGMA_LOGO_CATALOG.map((entry) => [entry.slug, entry]),
);

const CATALOG_BY_NORM = new Map<string, FigmaLogoCatalogEntry>();
for (const entry of FIGMA_LOGO_CATALOG) {
  const norm = normalizeCompanyKey(entry.name);
  if (norm && !CATALOG_BY_NORM.has(norm)) {
    CATALOG_BY_NORM.set(norm, entry);
  }
}

/**
 * Matches a company name against the Figma Logo Library catalog (xHBF6BLWwv9P0hcqQvvvtp).
 * Prefers pre-exported local SVGs in public/logos/figma/ when available.
 */
export function matchFigmaLogo(companyName: string): FigmaLogoCatalogEntry | null {
  const norm = normalizeCompanyKey(companyName);
  if (!norm) return null;

  // 1. Direct alias lookup
  const aliasSlug = FIGMA_COMPANY_ALIASES[norm];
  if (aliasSlug) {
    const found = CATALOG_BY_SLUG.get(aliasSlug);
    if (found) return found;
  }

  // 2. Exact normalized match
  const exact = CATALOG_BY_NORM.get(norm);
  if (exact) return exact;

  // 3. Strip trailing "indonesia" and retry
  const withoutIndo = norm.replace(/\bindonesia\b/g, "").trim().replace(/\s+/g, " ");
  if (withoutIndo && withoutIndo !== norm) {
    const aliasIndo = FIGMA_COMPANY_ALIASES[withoutIndo];
    if (aliasIndo) {
      const found = CATALOG_BY_SLUG.get(aliasIndo);
      if (found) return found;
    }
    const exactIndo = CATALOG_BY_NORM.get(withoutIndo);
    if (exactIndo) return exactIndo;
  }

  // 4. Token containment match (only for distinctive names >= 4 chars to avoid false positives)
  if (norm.length >= 4) {
    const localFirst = FIGMA_LOGO_CATALOG.filter((e) => Boolean(e.localSvgPath));
    const rest = FIGMA_LOGO_CATALOG.filter((e) => !e.localSvgPath);
    for (const pool of [localFirst, rest]) {
      for (const entry of pool) {
        const entryNorm = normalizeCompanyKey(entry.name);
        if (entryNorm.length < 3) continue;
        if (
          norm === entryNorm ||
          (entryNorm.length >= 4 && norm.includes(entryNorm)) ||
          (norm.length >= 5 && entryNorm.includes(norm))
        ) {
          return entry;
        }
      }
    }
  }

  return null;
}

export function searchFigmaLogos(query: string, limit = 40): FigmaLogoCatalogEntry[] {
  const q = query.trim().toLowerCase();
  const sorted = [...FIGMA_LOGO_CATALOG].sort((a, b) => {
    const aLocal = a.localSvgPath ? 0 : 1;
    const bLocal = b.localSvgPath ? 0 : 1;
    if (aLocal !== bLocal) return aLocal - bLocal;
    return a.name.localeCompare(b.name);
  });

  if (!q) return sorted.slice(0, limit);

  return sorted
    .filter(
      (entry) =>
        entry.name.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        entry.slug.includes(q),
    )
    .slice(0, limit);
}

/**
 * Validates that a logo URL is safe to render or fetch (local Figma SVG or public HTTPS URL).
 */
export function isSafePublicLogoUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/logos/figma/") && !trimmed.includes("..")) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^169\.254\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
