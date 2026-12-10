import type { BevySpeaker } from "@/lib/bevy/types";
import type {
  CustomQuestion,
  EventSpeakerConfirmation,
  FirestoreEvent,
  FirestoreRegistration,
} from "@/lib/firestore/types";

export const GOOGLE_REPORT_PRODUCT_COLUMNS: readonly [readonly string[], readonly string[], readonly string[]] = [
  ["Antigravity", "BigQuery", "Cloud Run", "Cloud SQL", "Firebase", "Gemini API", "Gemini Enterprise", "GKE"],
  [
    "AlloyDB",
    "AutoCloud",
    "Cloud GPUs",
    "Cloud TPUs",
    "CodeMender",
    "Firestore",
    "Flutter",
    "Go",
    "Knowledge Catalog",
    "Managed Service for Apache Spark",
  ],
  ["Agent Development Kit", "Cloud IAM", "Cloud Networking", "Cloud Observability", "Cloud Storage", "Spanner"],
] as const;

export const ALL_GOOGLE_REPORT_PRODUCTS: readonly string[] = GOOGLE_REPORT_PRODUCT_COLUMNS.flat();

export interface EventReportData {
  chapter_name: string;
  event_name: string;
  event_place: string;
  event_date_label: string;
  event_status: string;
  inperson_attendees: number;
  online_attendees: number;
  prodev_attendees: number;
  female_attendees: number;
  speakers_count: number;
  female_speakers_count: number;
  googler_speakers_count: number;
  gde_speakers_count: number;
  media_mentions_count: number;
  media_mentions: string[];
  content_covered: string;
  survey_sheet_url: string;
  survey_sheet_name?: string;
  insights_highlight: string;
  products_covered: string[];
  other_products_covered: string;
  best_photos: string[];
  best_photos_folder_url?: string;
  best_photos_folder_name?: string;
  drive_folder_url?: string;
  drive_folder_name?: string;
  generated_doc_id?: string;
  generated_doc_url?: string;
  generated_at?: string;
  generated_by_email?: string;
  updated_at?: string;
  updated_by_email?: string;
  confirmed_attendees?: number;
}

export interface EventReportMetrics {
  inperson_attendees: number;
  confirmed_attendees: number;
  online_attendees: number;
  prodev_attendees: number;
  female_attendees: number;
  speakers_count: number;
  googler_speakers_count: number;
  gde_speakers_count: number;
  suggested_products: string[];
  content_covered: string;
}

const PRODUCT_ALIASES: Record<string, string[]> = {
  Antigravity: ["antigravity", "agy"],
  BigQuery: ["bigquery"],
  "Cloud Run": ["cloud run", "cloudrun"],
  "Cloud SQL": ["cloud sql", "cloudsql"],
  Firebase: ["firebase"],
  "Gemini API": ["gemini api", "gemini", "google genai", "@google/genai", "google-genai"],
  "Gemini Enterprise": ["gemini enterprise"],
  GKE: ["gke", "google kubernetes engine", "kubernetes"],
  AlloyDB: ["alloydb", "alloy db"],
  AutoCloud: ["autocloud", "auto cloud"],
  "Cloud GPUs": ["cloud gpu", "cloud gpus"],
  "Cloud TPUs": ["cloud tpu", "cloud tpus", "tpu"],
  CodeMender: ["codemender", "code mender"],
  Firestore: ["firestore", "cloud firestore"],
  Flutter: ["flutter"],
  Go: ["golang", "go language", "written in go", "with go", "in go"],
  "Knowledge Catalog": ["knowledge catalog", "dataplex"],
  "Managed Service for Apache Spark": ["apache spark", "managed service for apache spark"],
  "Agent Development Kit": ["agent development kit", "adk"],
  "Cloud IAM": ["cloud iam", "iam"],
  "Cloud Networking": ["cloud networking", "vpc"],
  "Cloud Observability": ["cloud observability", "cloud monitoring", "cloud logging"],
  "Cloud Storage": ["cloud storage", "gcs"],
  Spanner: ["spanner", "cloud spanner"],
};

export function formatEventReportDate(startDate?: string): string {
  if (!startDate) return "";
  const d = new Date(startDate);
  if (Number.isNaN(d.getTime())) return startDate;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

function isCheckedInRegistration(reg: FirestoreRegistration): boolean {
  const status = String(reg.status ?? "")
    .trim()
    .toLowerCase();
  return reg.is_checked_in === true || status === "checked_in" || status === "attended" || Boolean(reg.checked_in_at);
}

function resolveAnswerField(
  answers: Record<string, unknown> | undefined,
  customQuestions: CustomQuestion[] | undefined,
  candidateIds: string[],
  labelPattern: RegExp,
): string {
  if (!answers) return "";
  for (const id of candidateIds) {
    const val = answers[id];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      return String(val).trim();
    }
  }
  if (Array.isArray(customQuestions)) {
    for (const q of customQuestions) {
      if (labelPattern.test(q.label || "")) {
        const val = answers[q.id];
        if (val !== undefined && val !== null && String(val).trim() !== "") {
          return String(val).trim();
        }
      }
    }
  }
  for (const [key, val] of Object.entries(answers)) {
    if (labelPattern.test(key) && val !== undefined && val !== null && String(val).trim() !== "") {
      return String(val).trim();
    }
  }
  return "";
}

function isProDevAttendee(
  answers: Record<string, unknown> | undefined,
  customQuestions: CustomQuestion[] | undefined,
): boolean {
  if (!answers) return false;

  const persona = resolveAnswerField(
    answers,
    customQuestions,
    ["persona_description", "persona"],
    /describe you|persona/i,
  ).toLowerCase();

  if (persona) {
    if (persona.includes("student") || persona.includes("fresh graduate") || persona.includes("not a developer")) {
      return false;
    }
    if (
      persona.includes("enterprise") ||
      persona.includes("startup") ||
      persona.includes("freelancer") ||
      persona.includes("professional")
    ) {
      return true;
    }
  }

  const background = resolveAnswerField(
    answers,
    customQuestions,
    ["professional_background"],
    /professional background|background/i,
  ).toLowerCase();

  const experience = resolveAnswerField(
    answers,
    customQuestions,
    ["years_of_experience", "experience"],
    /years of.*experience|experience|pengalaman/i,
  ).toLowerCase();

  const role = resolveAnswerField(
    answers,
    customQuestions,
    ["role_or_title", "occupation", "job_title", "role"],
    /role|occupation|job title|pekerjaan/i,
  ).toLowerCase();

  const isNonTech = background === "non-tech" || background === "non tech";
  const isStudentOrJuniorRole = /\b(student|mahasiswa|pelajar|intern|magang|fresh\s*grad)\b/i.test(role);

  if (experience) {
    const isEntryExperience = /student|<\s*1\s*year|fresh\s*grad|none|0\s*year/i.test(experience);
    if (!isEntryExperience && !isNonTech && !isStudentOrJuniorRole) {
      return true;
    }
    return false;
  }

  if (background === "tech" && !isStudentOrJuniorRole) {
    return true;
  }

  if (role && !isStudentOrJuniorRole && !isNonTech) {
    return /\b(engineer|developer|dev|programmer|architect|devops|sre|data scientist|ml|ai|cto|tech lead|mobile|android|ios|flutter|frontend|backend|fullstack|cloud)\b/i.test(
      role,
    );
  }

  return false;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesKeyword(corpus: string, keyword: string): boolean {
  const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegex(keyword.toLowerCase())}($|[^a-z0-9])`, "i");
  return pattern.test(corpus);
}

function collectAgendaTitles(agenda: FirestoreEvent["agenda"]): string[] {
  if (!agenda) return [];
  const titles: string[] = [];
  if (Array.isArray(agenda)) {
    for (const item of agenda) {
      if (item && typeof item === "object" && "activity" in item && typeof item.activity === "string") {
        titles.push(item.activity);
      }
      if (item && typeof item === "object" && "title" in item && typeof item.title === "string") {
        titles.push(item.title);
      }
    }
    return titles;
  }
  const days = (agenda as { days?: Array<{ items?: unknown[]; agenda?: unknown[] }> }).days;
  if (Array.isArray(days)) {
    for (const day of days) {
      for (const item of [...(day.items ?? []), ...(day.agenda ?? [])]) {
        if (item && typeof item === "object") {
          const rec = item as Record<string, unknown>;
          if (typeof rec.activity === "string") titles.push(rec.activity);
          if (typeof rec.title === "string") titles.push(rec.title);
        }
      }
    }
  }
  return titles;
}

export function formatReportPct(numerator: number, denominator: number): string | null {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return null;
  }
  const pct = (numerator / denominator) * 100;
  return pct % 1 === 0 ? `${pct.toFixed(0)}%` : `${pct.toFixed(1)}%`;
}

const CONFIRMED_ATTENDEE_STATUSES = new Set([
  "approved",
  "paid_and_registered",
  "attended",
  "confirmed",
  "registered",
  "checked_in",
]);

/**
 * Computes auto-populated Event Report metrics from checked-in registrations,
 * confirmed/Bevy speakers, and event metadata.
 */
export function computeEventReportMetrics(
  event: Pick<
    FirestoreEvent,
    "title" | "tags" | "speakers" | "agenda" | "sessions" | "total_checked_in" | "total_approved" | "custom_questions"
  >,
  registrations: FirestoreRegistration[],
  confirmedSpeakers: EventSpeakerConfirmation[] = [],
): EventReportMetrics {
  const checkedIn = registrations.filter(isCheckedInRegistration);
  const inperson_attendees = checkedIn.length > 0 ? checkedIn.length : Math.max(0, event.total_checked_in || 0);
  const confirmedFromRegs = registrations.filter((r) =>
    CONFIRMED_ATTENDEE_STATUSES.has(
      String(r.status ?? "")
        .trim()
        .toLowerCase(),
    ),
  ).length;
  const confirmed_attendees =
    registrations.length > 0 ? Math.max(confirmedFromRegs, inperson_attendees) : Math.max(0, event.total_approved || 0);

  let female_attendees = 0;
  let prodev_attendees = 0;
  for (const reg of checkedIn) {
    const gender = String(reg.answers?.gender ?? "")
      .trim()
      .toLowerCase();
    if (gender === "female") {
      female_attendees += 1;
    }
    if (isProDevAttendee(reg.answers, event.custom_questions)) {
      prodev_attendees += 1;
    }
  }

  // Deduplicate speakers across confirmed speakers and Bevy event.speakers
  const seenEmails = new Set<string>();
  const seenNames = new Set<string>();
  let speakers_count = 0;
  let googler_speakers_count = 0;
  let gde_speakers_count = 0;

  for (const sp of confirmedSpeakers) {
    const cleanEmail = (sp.speaker_email || sp.email || "").trim().toLowerCase();
    const cleanName = (sp.full_name || sp.display_name || "").trim().toLowerCase();
    if (!cleanEmail && !cleanName) continue;
    if ((cleanEmail && seenEmails.has(cleanEmail)) || (cleanName && seenNames.has(cleanName))) continue;
    if (cleanEmail) seenEmails.add(cleanEmail);
    if (cleanName) seenNames.add(cleanName);
    speakers_count += 1;

    const eco = String(sp.is_from_google_ecosystem ?? "")
      .trim()
      .toLowerCase();
    const roleHint =
      `${sp.job_title ?? ""} ${sp.company_institution ?? ""} ${sp.ecosystem_details ?? ""}`.toLowerCase();
    if (eco === "googler" || /\bgoogler\b/.test(roleHint)) {
      googler_speakers_count += 1;
    } else if (eco === "gde" || /\bgde\b|google developer expert/.test(roleHint)) {
      gde_speakers_count += 1;
    }
  }

  const bevySpeakers: BevySpeaker[] = Array.isArray(event.speakers) ? event.speakers : [];
  for (const sp of bevySpeakers) {
    const fullName = sp.full_name || [sp.first_name, sp.last_name].filter(Boolean).join(" ").trim();
    const cleanName = fullName.toLowerCase();
    if (!cleanName || seenNames.has(cleanName)) continue;
    seenNames.add(cleanName);
    speakers_count += 1;

    const hint = `${sp.title ?? ""} ${sp.company ?? ""} ${sp.bio ?? ""}`.toLowerCase();
    if (/\bgoogler\b/.test(hint) || sp.company?.trim().toLowerCase() === "google") {
      googler_speakers_count += 1;
    } else if (/\bgde\b|google developer expert/.test(hint)) {
      gde_speakers_count += 1;
    }
  }

  // Keyword matching for Google products covered
  const corpusParts: string[] = [
    event.title ?? "",
    ...(event.tags ?? []),
    ...collectAgendaTitles(event.agenda),
    ...(event.sessions ?? []).map((s) => `${s.title ?? ""} ${s.description ?? ""}`),
    ...confirmedSpeakers.map(
      (s) => `${s.talk_title ?? ""} ${s.talk_description ?? ""} ${s.google_ecosystem_or_technology ?? ""}`,
    ),
  ];
  const corpus = corpusParts.join(" \n ").toLowerCase();

  const suggested_products = ALL_GOOGLE_REPORT_PRODUCTS.filter((product) => {
    const aliases = PRODUCT_ALIASES[product] ?? [product.toLowerCase()];
    return aliases.some((kw) => matchesKeyword(corpus, kw));
  });

  const talkCount = confirmedSpeakers.filter((s) => Boolean(s.talk_title?.trim())).length;
  const sessionCount = event.sessions?.length ?? 0;
  const contentCount = Math.max(talkCount, sessionCount);
  const content_covered = contentCount > 0 ? `${contentCount} sessions` : "";

  return {
    inperson_attendees,
    confirmed_attendees,
    online_attendees: 0,
    prodev_attendees,
    female_attendees,
    speakers_count,
    googler_speakers_count,
    gde_speakers_count,
    suggested_products,
    content_covered,
  };
}

export function formatEventReportPlace(event: FirestoreEvent): string {
  const rawParts = [event.venue?.name, event.venue?.address, event.venue?.city]
    .map((part) => (part || "").trim())
    .filter(Boolean);
  const deduped: string[] = [];
  for (const part of rawParts) {
    if (!deduped.some((existing) => existing.toLowerCase() === part.toLowerCase())) {
      deduped.push(part);
    }
  }
  if (deduped.length > 0) return deduped.join(", ");
  if (event.is_virtual || event.audience_type === "VIRTUAL") return "Online";
  return "";
}

export function formatEventReportStatus(event: FirestoreEvent): string {
  const rawStatus = (event.status || "").trim();
  const lower = rawStatus.toLowerCase();
  if (lower === "canceled" || lower === "cancelled") return "Canceled";
  if (lower === "postponed") return "Postponed";
  if (lower === "completed") return "Completed";

  const endTimestamp = Date.parse(event.end_date || event.start_date || "");
  if (!Number.isNaN(endTimestamp) && endTimestamp < Date.now()) {
    return "Completed";
  }

  if (lower === "live" || lower === "in progress") return "In Progress";
  if (lower === "published" || lower === "upcoming" || !rawStatus) return "Upcoming";
  return rawStatus;
}

export function createDefaultEventReport(event: FirestoreEvent, metrics: EventReportMetrics): EventReportData {
  const bestPhotos = event.photo_album_url?.trim() ? [event.photo_album_url.trim()] : [];
  return {
    chapter_name: "GDG Jakarta",
    event_name: event.title || "",
    event_place: formatEventReportPlace(event),
    event_date_label: formatEventReportDate(event.start_date),
    event_status: formatEventReportStatus(event),
    inperson_attendees: metrics.inperson_attendees,
    online_attendees: metrics.online_attendees,
    prodev_attendees: metrics.prodev_attendees,
    female_attendees: metrics.female_attendees,
    speakers_count: metrics.speakers_count,
    female_speakers_count: 0,
    googler_speakers_count: metrics.googler_speakers_count,
    gde_speakers_count: metrics.gde_speakers_count,
    media_mentions_count: 0,
    media_mentions: [],
    content_covered: metrics.content_covered,
    survey_sheet_url: "",
    insights_highlight: event.recap_description?.trim() ?? "",
    products_covered: [...metrics.suggested_products],
    other_products_covered: "",
    best_photos: bestPhotos,
    best_photos_folder_url: bestPhotos[0] || "",
    best_photos_folder_name: "",
    drive_folder_url: "",
  };
}

export function sanitizeEventReportPayload(report: EventReportData): EventReportData {
  const nonNegInt = (v: unknown): number => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
  };
  const allowedProducts = new Set(ALL_GOOGLE_REPORT_PRODUCTS);
  const products = Array.from(
    new Set((report.products_covered ?? []).map((p) => String(p).trim()).filter((p) => allowedProducts.has(p))),
  );
  const photos = (report.best_photos ?? [])
    .map((u) => String(u).trim())
    .filter(Boolean)
    .slice(0, 10);
  const bestPhotosFolderUrl = (report.best_photos_folder_url ?? "").trim() || photos[0] || "";
  const normalizedPhotos = photos.length > 0 ? photos : bestPhotosFolderUrl ? [bestPhotosFolderUrl] : [];
  const mediaMentions = Array.isArray(report.media_mentions)
    ? report.media_mentions.map((u) => String(u).trim()).filter(Boolean)
    : [];
  const mediaMentionsCount = Array.isArray(report.media_mentions)
    ? mediaMentions.length
    : nonNegInt(report.media_mentions_count);

  return {
    chapter_name: (report.chapter_name || "GDG Jakarta").trim(),
    event_name: (report.event_name || "").trim(),
    event_place: (report.event_place || "").trim(),
    event_date_label: (report.event_date_label || "").trim(),
    event_status: (report.event_status || "Completed").trim(),
    inperson_attendees: nonNegInt(report.inperson_attendees),
    online_attendees: nonNegInt(report.online_attendees),
    prodev_attendees: nonNegInt(report.prodev_attendees),
    female_attendees: nonNegInt(report.female_attendees),
    speakers_count: nonNegInt(report.speakers_count),
    female_speakers_count: nonNegInt(report.female_speakers_count),
    googler_speakers_count: nonNegInt(report.googler_speakers_count),
    gde_speakers_count: nonNegInt(report.gde_speakers_count),
    media_mentions_count: mediaMentionsCount,
    media_mentions: mediaMentions,
    content_covered: (report.content_covered || "").trim(),
    survey_sheet_url: (report.survey_sheet_url || "").trim(),
    ...(report.survey_sheet_url?.trim() && report.survey_sheet_name?.trim()
      ? { survey_sheet_name: report.survey_sheet_name.trim() }
      : {}),
    insights_highlight: (report.insights_highlight || "").trim(),
    products_covered: products,
    other_products_covered: (report.other_products_covered || "").trim(),
    best_photos: normalizedPhotos,
    ...(bestPhotosFolderUrl ? { best_photos_folder_url: bestPhotosFolderUrl } : {}),
    ...(bestPhotosFolderUrl && report.best_photos_folder_name?.trim()
      ? { best_photos_folder_name: report.best_photos_folder_name.trim() }
      : {}),
    ...(report.drive_folder_url?.trim() ? { drive_folder_url: report.drive_folder_url.trim() } : {}),
    ...(report.drive_folder_url?.trim() && report.drive_folder_name?.trim()
      ? { drive_folder_name: report.drive_folder_name.trim() }
      : {}),
    ...(report.generated_doc_id ? { generated_doc_id: report.generated_doc_id } : {}),
    ...(report.generated_doc_url ? { generated_doc_url: report.generated_doc_url } : {}),
    ...(report.generated_at ? { generated_at: report.generated_at } : {}),
    ...(report.generated_by_email ? { generated_by_email: report.generated_by_email } : {}),
    ...(report.updated_at ? { updated_at: report.updated_at } : {}),
    ...(report.updated_by_email ? { updated_by_email: report.updated_by_email } : {}),
  };
}

export function buildEventReportAiPrompt(params: {
  mode: "insights" | "full_markdown";
  report: EventReportData;
  speakers?: EventSpeakerConfirmation[];
}): string {
  const { mode, report, speakers = [] } = params;
  const talks = speakers
    .filter((s) => Boolean(s.talk_title?.trim()))
    .map(
      (s) =>
        `- ${s.talk_title} (${s.full_name || s.display_name || "Speaker"}${s.is_from_google_ecosystem && s.is_from_google_ecosystem !== "None above" ? ` · ${s.is_from_google_ecosystem}` : ""})`,
    );

  const instruction =
    mode === "insights"
      ? "Using ONLY the verified event data below, write a concise, factual summary (3–5 bullet points or 1 short paragraph) for the **Insights & Highlights from the event** field of the GDG Jakarta (Google Developer Group Jakarta) Event Report. Do not invent numbers or claims not present below."
      : "Using ONLY the verified event data below, format a complete **GDG Jakarta (Google Developer Group Jakarta) Event Report** in Markdown matching the official template sections (Key Event Details, Products Covered, 10 Best Photos). Keep `#Credit Claimed (Filled by CM)` and `#Credit Usage (Filled by CM)` as placeholders, and do not invent any missing numbers.";

  const dropRatePct =
    report.confirmed_attendees && report.confirmed_attendees > 0
      ? formatReportPct(Math.max(0, report.confirmed_attendees - report.inperson_attendees), report.confirmed_attendees)
      : null;
  const proDevPct = formatReportPct(report.prodev_attendees, report.inperson_attendees);
  const femalePct = formatReportPct(report.female_attendees, report.inperson_attendees);

  const lines: string[] = [
    instruction,
    "",
    "### Verified Event Metrics",
    `- **Chapter**: ${report.chapter_name || "GDG Jakarta"}`,
    `- **Event Name**: ${report.event_name}`,
    `- **Event Place**: ${report.event_place || "—"}`,
    `- **Date**: ${report.event_date_label || "—"}`,
    `- **Status**: ${report.event_status || "Completed"}`,
    `- **#In-Person Attendees**: ${report.inperson_attendees}${dropRatePct ? ` (${dropRatePct} drop rate from ${report.confirmed_attendees} confirmed)` : ""}`,
    `- **#Online Attendees**: ${report.online_attendees}`,
    `- **#ProDev Attendees**: ${report.prodev_attendees}${proDevPct ? ` (${proDevPct} of checked-in)` : ""}`,
    `- **#Female Attendees**: ${report.female_attendees}${femalePct ? ` (${femalePct} of checked-in)` : ""}`,
    `- **#Speakers**: ${report.speakers_count} (Female: ${report.female_speakers_count}, Googler: ${report.googler_speakers_count}, GDE: ${report.gde_speakers_count})`,
    `- **#Media Mentions**: ${report.media_mentions?.length || report.media_mentions_count || 0}`,
    `- **#Content Covered**: ${report.content_covered || "—"}`,
    `- **Products Covered**: ${[...report.products_covered, report.other_products_covered].filter(Boolean).join(", ") || "—"}`,
  ];

  if (report.survey_sheet_url) {
    lines.push(`- **Event Survey Sheet**: ${report.survey_sheet_url}`);
  }
  if (report.insights_highlight) {
    lines.push(`- **Organizer Draft Notes**: ${report.insights_highlight}`);
  }
  if (talks.length > 0) {
    lines.push("", "### Confirmed Sessions / Talks", ...talks);
  }
  if ((report.media_mentions ?? []).length > 0) {
    lines.push("", "### Media Mentions", ...report.media_mentions.map((m) => `- ${m}`));
  }
  const photoItems = report.best_photos_folder_url?.trim()
    ? [report.best_photos_folder_url.trim()]
    : report.best_photos;
  if (photoItems.length > 0) {
    lines.push("", "### 10 Best Photos", ...photoItems.map((p) => `- ${p}`));
  }

  return lines.join("\n");
}
