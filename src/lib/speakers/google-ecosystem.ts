import { GDE_EXPERTISE_MAPPING, type GdeExpertiseItem } from "@/lib/firestore/types";

export const CFP_GOOGLE_ECOSYSTEM_OPTIONS = [
  "None / Independent",
  "Google Developer Expert (GDE)",
  "Google Employee / Googler",
  "Women Techmakers Ambassador",
  "GDG / GDGoC Organizer",
] as const;

export const SPEAKER_CONFIRMATION_ECOSYSTEM_CHOICES = [
  "GDG",
  "GDE",
  "WTM",
  "Googler",
  "GDGoC / GDSC",
  "None above",
] as const;

export type SpeakerConfirmationEcosystemChoice = (typeof SPEAKER_CONFIRMATION_ECOSYSTEM_CHOICES)[number];

export type EcosystemDetailKind = "gde" | "chapter" | "googler" | "none";

export const GDE_PILLARS = ["Cloud", "AI", "Web", "Mobile"] as const;

export interface GdeExpertiseOption {
  value: string;
  label: string;
  pillar: GdeExpertiseItem["pillar"];
  technologyArea: string;
  subcategory?: string;
}

export const GDE_EXPERTISE_OPTIONS: GdeExpertiseOption[] = GDE_EXPERTISE_MAPPING.flatMap((item) => {
  if (item.subcategories.length > 0) {
    return [
      {
        value: item.technologyArea,
        label: `${item.technologyArea} (General)`,
        pillar: item.pillar,
        technologyArea: item.technologyArea,
      },
      ...item.subcategories.map((sub) => ({
        value: `${item.technologyArea} - ${sub}`,
        label: sub,
        pillar: item.pillar,
        technologyArea: item.technologyArea,
        subcategory: sub,
      })),
    ];
  }
  return [
    {
      value: item.technologyArea,
      label: item.technologyArea,
      pillar: item.pillar,
      technologyArea: item.technologyArea,
    },
  ];
});

export const GDE_EXPERTISE_BY_PILLAR: Record<GdeExpertiseItem["pillar"], GdeExpertiseOption[]> = {
  Cloud: GDE_EXPERTISE_OPTIONS.filter((opt) => opt.pillar === "Cloud"),
  AI: GDE_EXPERTISE_OPTIONS.filter((opt) => opt.pillar === "AI"),
  Web: GDE_EXPERTISE_OPTIONS.filter((opt) => opt.pillar === "Web"),
  Mobile: GDE_EXPERTISE_OPTIONS.filter((opt) => opt.pillar === "Mobile"),
};

const CANONICAL_GDE_BY_LOWER = new Map<string, string>(
  GDE_EXPERTISE_OPTIONS.map((opt) => [opt.value.toLowerCase(), opt.value]),
);

// Map legacy split typo values stored before aligning with official GDE FAQ subcategories.
const LEGACY_GDE_ALIASES: Record<string, string> = {
  "google cloud - modern and enterprise": "Google Cloud - Modern and Enterprise Infrastructure",
  "google cloud - infrastructure": "Google Cloud - Modern and Enterprise Infrastructure",
};

export function getEcosystemDetailKind(ecosystem?: string | null): EcosystemDetailKind {
  const normalized = (ecosystem ?? "").trim().toLowerCase();
  if (!normalized || normalized.includes("none")) {
    return "none";
  }
  if (normalized.includes("gde") || normalized.includes("google developer expert")) {
    return "gde";
  }
  if (
    normalized.includes("wtm") ||
    normalized.includes("women techmakers") ||
    normalized.includes("gdg") ||
    normalized.includes("gdgoc") ||
    normalized.includes("gdsc")
  ) {
    return "chapter";
  }
  if (normalized.includes("googler") || normalized.includes("google employee")) {
    return "googler";
  }
  return "none";
}

export function normalizeCfpEcosystemOption(ecosystem?: string | null): string {
  const trimmed = (ecosystem ?? "").trim();
  if (!trimmed) return "None / Independent";

  const lower = trimmed.toLowerCase();
  if (lower === "none" || lower === "none above" || lower === "none / independent") {
    return "None / Independent";
  }

  if ((CFP_GOOGLE_ECOSYSTEM_OPTIONS as ReadonlyArray<string>).includes(trimmed)) {
    return trimmed;
  }

  if (lower === "gdg / gdsc organizer" || lower === "gdg" || lower === "gdgoc / gdsc") {
    return "GDG / GDGoC Organizer";
  }
  if (lower === "gde") {
    return "Google Developer Expert (GDE)";
  }
  if (lower === "wtm") {
    return "Women Techmakers Ambassador";
  }
  if (lower === "googler") {
    return "Google Employee / Googler";
  }

  return trimmed;
}

export function normalizeSpeakerConfirmationEcosystem(ecosystem?: string | null): SpeakerConfirmationEcosystemChoice {
  const trimmed = (ecosystem ?? "").trim();
  if ((SPEAKER_CONFIRMATION_ECOSYSTEM_CHOICES as ReadonlyArray<string>).includes(trimmed)) {
    return trimmed as SpeakerConfirmationEcosystemChoice;
  }

  const lower = trimmed.toLowerCase();
  if (!lower || lower.includes("none")) {
    return "None above";
  }
  if (lower.includes("gde") || lower.includes("google developer expert")) {
    return "GDE";
  }
  if (lower.includes("wtm") || lower.includes("women techmakers")) {
    return "WTM";
  }
  if (lower.includes("googler") || lower.includes("google employee")) {
    return "Googler";
  }
  if ((lower.includes("gdgoc") || lower.includes("gdsc")) && !lower.includes("gdg /")) {
    return "GDGoC / GDSC";
  }
  if (lower.includes("gdg")) {
    return "GDG";
  }
  return "None above";
}

export function formatGdeExpertiseDetails(selected: ReadonlyArray<string>, otherText?: string): string {
  const seen = new Set<string>();
  const result: string[] = [];

  const pushUnique = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(trimmed);
  };

  for (const item of selected) {
    pushUnique(item);
  }
  if (otherText) {
    for (const part of otherText.split(",")) {
      pushUnique(part);
    }
  }

  return result.join(", ");
}

export function parseGdeExpertiseDetails(details?: string | null): {
  selected: string[];
  otherEnabled: boolean;
  otherText: string;
} {
  if (!details || !details.trim()) {
    return { selected: [], otherEnabled: false, otherText: "" };
  }

  const selected: string[] = [];
  const selectedSeen = new Set<string>();
  const unmatched: string[] = [];
  const unmatchedSeen = new Set<string>();

  for (const rawPart of details.split(",")) {
    const part = rawPart.trim();
    if (!part) continue;
    const lower = part.toLowerCase();
    const canonical = CANONICAL_GDE_BY_LOWER.get(lower) ?? LEGACY_GDE_ALIASES[lower];
    if (canonical) {
      const canonicalKey = canonical.toLowerCase();
      if (!selectedSeen.has(canonicalKey)) {
        selectedSeen.add(canonicalKey);
        selected.push(canonical);
      }
    } else if (!unmatchedSeen.has(lower)) {
      unmatchedSeen.add(lower);
      unmatched.push(part);
    }
  }

  return {
    selected,
    otherEnabled: unmatched.length > 0,
    otherText: unmatched.join(", "),
  };
}

export interface ResolveEcosystemDetailsParams {
  ecosystem?: string | null;
  chapter: string;
  gdeSelected: ReadonlyArray<string>;
  gdeOtherEnabled: boolean;
  gdeOtherText: string;
  googlerDetails?: string;
  includeGooglerDetails?: boolean;
}

export type ResolveEcosystemDetailsResult =
  | { valid: true; details: string | null }
  | { valid: false; error: string };

export function resolveEcosystemDetailsForSubmit(
  params: ResolveEcosystemDetailsParams,
): ResolveEcosystemDetailsResult {
  const kind = getEcosystemDetailKind(params.ecosystem);

  if (kind === "gde") {
    if (params.gdeOtherEnabled && !params.gdeOtherText.trim()) {
      return { valid: false, error: "Please specify your other GDE expertise area." };
    }
    const formatted = formatGdeExpertiseDetails(
      params.gdeSelected,
      params.gdeOtherEnabled ? params.gdeOtherText : "",
    );
    if (!formatted) {
      return { valid: false, error: "Please select at least one GDE expertise area." };
    }
    return { valid: true, details: formatted };
  }

  if (kind === "chapter") {
    return { valid: true, details: params.chapter.trim() || null };
  }

  if (kind === "googler" && params.includeGooglerDetails) {
    return { valid: true, details: params.googlerDetails?.trim() || null };
  }

  return { valid: true, details: null };
}
