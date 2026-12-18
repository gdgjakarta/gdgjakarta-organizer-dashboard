export interface DemographicSubItem {
  label: string;
  count: number;
  pct: number;
}

export interface DemographicBucket {
  count: number;
  pct: number;
  topSubcategories: DemographicSubItem[];
}

export interface AllTimeParticipantDemographics {
  totalRegistrations: number;
  uniqueParticipants: number;
  classifiedParticipants: number;
  eventsCount: number;
  engineering: DemographicBucket;
  crossDisciplinary: DemographicBucket;
  student: DemographicBucket;
  experiencedPractitionerPct: number | null;
  experienceRespondedCount: number;
  computedAt: string;
  lastAttemptedAt?: string;
}

export interface RawRegistrationDemographicRecord {
  id?: string;
  event_id?: string | number | null;
  member_id?: string | number | null;
  member_email?: string | null;
  status?: string | null;
  registered_at?: string | null;
  answers?: Record<string, unknown> | null;
}

export const DEMOGRAPHICS_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
export const DEMOGRAPHICS_RETRY_BACKOFF_MS = 15 * 60 * 1000; // 15 minutes

const EXCLUDED_STATUSES = new Set(["rejected", "canceled", "cancelled", "expired", "failed"]);

const STUDENT_ROLE_PATTERN =
  /\b(student|mahasiswa|mahasiswi|pelajar|undergraduate|fresh\s*grad|intern|magang|bootcamp|learner|scholar|college|university|kuliah)\b/i;

const CROSS_DISCIPLINARY_SUBCATEGORIES: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: "QA & Testing", pattern: /\b(qa|quality\s*assurance|tester|sdet|test\s*engineer)\b/i },
  {
    label: "Product Managers",
    pattern:
      /\b(product\s*(manager|owner|lead|analyst)|pm\b|po\b|scrum\s*master|agile\s*coach|project\s*manager|program\s*manager|delivery\s*manager)\b/i,
  },
  {
    label: "UI/UX Designers",
    pattern:
      /\b(ui\s*\/?\s*ux|ux|ui\s*designer|product\s*designer|graphic\s*designer|visual\s*designer|interaction\s*designer|designer|creative)\b/i,
  },
  {
    label: "Founders & Execs",
    pattern: /\b(founder|co-?founder|ceo|coo|cfo|cmo|cpo|director|head\s*of|vp\b|owner|entrepreneur|managing\s*director)\b/i,
  },
  {
    label: "Business & Ops",
    pattern:
      /\b(business|marketing|sales|growth|hr|human\s*resource|recruiter|talent|operations|ops|finance|accounting|consultant|community|developer\s*relations|devrel|educator|lecturer|teacher|dosen|researcher|writer|content)\b/i,
  },
];

const ENGINEERING_SUBCATEGORIES: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: "Fullstack", pattern: /full[\s-]?stack/i },
  {
    label: "AI & Data",
    pattern:
      /\b(ai|ml|machine\s*learning|data\s*(scientist|engineer|analyst|science)|llm|genai|deep\s*learning|analytics|bi\b|nlp|computer\s*vision)\b/i,
  },
  { label: "Mobile", pattern: /\b(android|ios|flutter|mobile|react\s*native|kotlin|swift)\b/i },
  {
    label: "Backend",
    pattern: /\b(back[\s-]?end|golang|go\s*dev|java\s*dev|node\.?js|python\s*dev|php|laravel|rails|dotnet|\.net|rust|api\s*engineer)\b/i,
  },
  { label: "Frontend", pattern: /\b(front[\s-]?end|react|vue|angular|next\.?js|svelte)\b/i },
  { label: "Web", pattern: /\b(web\s*(dev|engineer|programmer)|javascript|typescript)\b/i },
  {
    label: "Cloud & DevOps",
    pattern:
      /\b(devops|devsecops|sre|site\s*reliability|cloud|infra|infrastructure|platform\s*engineer|kubernetes|sysadmin|network\s*engineer|security\s*engineer|cyber\s*security)\b/i,
  },
  {
    label: "Software Eng",
    pattern:
      /\b(software\s*(eng|dev)|swe|se\b|programmer|developer|coder|engineer|architect|tech\s*lead|engineering\s*manager|vp\s*of?\s*eng|cto|staff\s*eng|principal\s*eng|game\s*dev|embedded|iot|blockchain|web3)\b/i,
  },
];

const TECH_STACK_TO_SUBCATEGORY: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: "AI & Data", pattern: /\b(ai|ml|python)\b/i },
  { label: "Mobile", pattern: /\b(kotlin|android|flutter|ios|swift)\b/i },
  { label: "Cloud & DevOps", pattern: /\b(cloud|devops)\b/i },
  { label: "Backend", pattern: /\b(go|java)\b/i },
  { label: "Web", pattern: /\b(typescript|javascript|web)\b/i },
];

function extractAnswer(
  answers: Record<string, unknown> | null | undefined,
  candidateIds: readonly string[],
  keyPattern: RegExp,
): string {
  if (!answers || typeof answers !== "object") return "";
  for (const id of candidateIds) {
    const val = answers[id];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      return String(val).trim();
    }
  }
  for (const [key, val] of Object.entries(answers)) {
    if (keyPattern.test(key) && val !== undefined && val !== null && String(val).trim() !== "") {
      return String(val).trim();
    }
  }
  return "";
}

interface ParticipantProfile {
  role: string;
  persona: string;
  background: string;
  experience: string;
  techStack: string;
  registeredAtMs: number;
}

function parseMillis(iso?: string | null): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

function classifyParticipant(
  profile: ParticipantProfile,
): { bucket: "engineering" | "crossDisciplinary" | "student"; subcategory: string | null } | null {
  const role = profile.role.trim();
  const persona = profile.persona.trim().toLowerCase();
  const background = profile.background.trim().toLowerCase();
  const experience = profile.experience.trim().toLowerCase();
  const techStack = profile.techStack.trim();

  if (!role && !persona && !background && !experience && !techStack) {
    return null;
  }

  // 1. Student / Early Career
  if (
    persona.includes("student") ||
    persona.includes("fresh graduate") ||
    STUDENT_ROLE_PATTERN.test(role) ||
    (!role && /student|<\s*1\s*year|fresh\s*grad/i.test(experience))
  ) {
    if (/\b(intern|magang)\b/i.test(role)) return { bucket: "student", subcategory: "Interns" };
    if (persona.includes("fresh graduate") || /\bfresh\s*grad/i.test(role)) {
      return { bucket: "student", subcategory: "Fresh Graduates" };
    }
    return { bucket: "student", subcategory: "Students" };
  }

  // 2. Explicit cross-disciplinary roles (checked before generic "engineer" so QA Engineers map here)
  for (const sub of CROSS_DISCIPLINARY_SUBCATEGORIES) {
    if (role && sub.pattern.test(role)) {
      return { bucket: "crossDisciplinary", subcategory: sub.label };
    }
  }

  // 3. Engineering roles
  for (const sub of ENGINEERING_SUBCATEGORIES) {
    if (role && sub.pattern.test(role)) {
      return { bucket: "engineering", subcategory: sub.label };
    }
  }

  // 4. Fallback to background / persona / tech stack when role is generic or missing
  if (background === "non-tech" || background === "non tech" || persona.includes("not a developer")) {
    return { bucket: "crossDisciplinary", subcategory: null };
  }

  if (
    background === "tech" ||
    persona.includes("enterprise") ||
    persona.includes("startup") ||
    persona.includes("freelancer") ||
    persona.includes("professional")
  ) {
    const stackMatch = techStack ? TECH_STACK_TO_SUBCATEGORY.find((s) => s.pattern.test(techStack)) : undefined;
    return { bucket: "engineering", subcategory: stackMatch?.label ?? "Software Eng" };
  }

  if (techStack) {
    const stackMatch = TECH_STACK_TO_SUBCATEGORY.find((s) => s.pattern.test(techStack));
    return { bucket: "engineering", subcategory: stackMatch?.label ?? "Software Eng" };
  }

  // Any remaining non-empty role defaults to cross-disciplinary
  return { bucket: "crossDisciplinary", subcategory: null };
}

function roundToOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Rounds three bucket percentages to 1 decimal place while guaranteeing their sum is 100.0%. */
function computeNormalizedBucketPcts(counts: [number, number, number]): [number, number, number] {
  const total = counts[0] + counts[1] + counts[2];
  if (total <= 0) return [0, 0, 0];

  const exact = counts.map((c) => (c / total) * 100);
  const rounded = exact.map((v) => roundToOneDecimal(v)) as [number, number, number];
  const diff = roundToOneDecimal(100 - (rounded[0] + rounded[1] + rounded[2]));

  if (diff !== 0) {
    let maxIdx = 0;
    if (counts[1] > counts[maxIdx]) maxIdx = 1;
    if (counts[2] > counts[maxIdx]) maxIdx = 2;
    rounded[maxIdx] = roundToOneDecimal(Math.max(0, rounded[maxIdx] + diff));
  }

  return rounded;
}

function buildTopSubcategories(counts: Map<string, number>, totalClassified: number, limit: number): DemographicSubItem[] {
  if (totalClassified <= 0) return [];
  return Array.from(counts.entries())
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([label, count]) => ({
      label,
      count,
      pct: roundToOneDecimal((count / totalClassified) * 100),
    }));
}

export function aggregateParticipantDemographics(
  registrations: ReadonlyArray<RawRegistrationDemographicRecord>,
  computedAt: string = new Date().toISOString(),
): AllTimeParticipantDemographics {
  const eventIds = new Set<string>();
  const participants = new Map<string, ParticipantProfile>();
  let totalRegistrations = 0;

  for (let i = 0; i < registrations.length; i++) {
    const reg = registrations[i];
    const status = String(reg.status ?? "")
      .trim()
      .toLowerCase();
    if (status && EXCLUDED_STATUSES.has(status)) continue;

    totalRegistrations += 1;
    const eventId = reg.event_id !== undefined && reg.event_id !== null ? String(reg.event_id).trim() : "";
    if (eventId) eventIds.add(eventId);

    const emailKey = (reg.member_email ?? "").trim().toLowerCase();
    const memberIdKey = reg.member_id !== undefined && reg.member_id !== null ? String(reg.member_id).trim() : "";
    const participantKey = emailKey || memberIdKey || reg.id || `anon_${i}`;

    const answers = reg.answers;
    const role = extractAnswer(answers, ["role_or_title", "occupation", "job_title", "role"], /role|occupation|job.?title|pekerjaan/i);
    const persona = extractAnswer(answers, ["persona_description", "persona"], /describe you|persona/i);
    const background = extractAnswer(answers, ["professional_background"], /professional.?background|^background$/i);
    const experience = extractAnswer(answers, ["years_of_experience", "experience"], /years.?of.*experience|^experience$|pengalaman/i);
    const techStack = extractAnswer(answers, ["primary_tech_stack", "tech_stack"], /tech.?stack|primary.?language/i);
    const registeredAtMs = parseMillis(reg.registered_at);

    const existing = participants.get(participantKey);
    if (!existing) {
      participants.set(participantKey, { role, persona, background, experience, techStack, registeredAtMs });
    } else if (registeredAtMs >= existing.registeredAtMs) {
      participants.set(participantKey, {
        role: role || existing.role,
        persona: persona || existing.persona,
        background: background || existing.background,
        experience: experience || existing.experience,
        techStack: techStack || existing.techStack,
        registeredAtMs,
      });
    } else {
      participants.set(participantKey, {
        role: existing.role || role,
        persona: existing.persona || persona,
        background: existing.background || background,
        experience: existing.experience || experience,
        techStack: existing.techStack || techStack,
        registeredAtMs: existing.registeredAtMs,
      });
    }
  }

  let engineeringCount = 0;
  let crossDisciplinaryCount = 0;
  let studentCount = 0;
  const engSub = new Map<string, number>();
  const crossSub = new Map<string, number>();
  const studentSub = new Map<string, number>();

  let experienceRespondedCount = 0;
  let experiencedPractitionerCount = 0;

  for (const profile of participants.values()) {
    const classified = classifyParticipant(profile);
    if (classified) {
      if (classified.bucket === "engineering") {
        engineeringCount += 1;
        if (classified.subcategory) {
          engSub.set(classified.subcategory, (engSub.get(classified.subcategory) ?? 0) + 1);
        }
      } else if (classified.bucket === "crossDisciplinary") {
        crossDisciplinaryCount += 1;
        if (classified.subcategory) {
          crossSub.set(classified.subcategory, (crossSub.get(classified.subcategory) ?? 0) + 1);
        }
      } else {
        studentCount += 1;
        if (classified.subcategory) {
          studentSub.set(classified.subcategory, (studentSub.get(classified.subcategory) ?? 0) + 1);
        }
      }
    }

    if (profile.experience) {
      experienceRespondedCount += 1;
      const isEntry = /student|<\s*1\s*year|fresh\s*grad|none|0\s*year/i.test(profile.experience);
      if (!isEntry) {
        experiencedPractitionerCount += 1;
      }
    }
  }

  const classifiedParticipants = engineeringCount + crossDisciplinaryCount + studentCount;
  const [engPct, crossPct, studentPct] = computeNormalizedBucketPcts([
    engineeringCount,
    crossDisciplinaryCount,
    studentCount,
  ]);

  const experiencedPractitionerPct =
    experienceRespondedCount > 0 ? roundToOneDecimal((experiencedPractitionerCount / experienceRespondedCount) * 100) : null;

  return {
    totalRegistrations,
    uniqueParticipants: participants.size,
    classifiedParticipants,
    eventsCount: eventIds.size,
    engineering: {
      count: engineeringCount,
      pct: engPct,
      topSubcategories: buildTopSubcategories(engSub, classifiedParticipants, 7),
    },
    crossDisciplinary: {
      count: crossDisciplinaryCount,
      pct: crossPct,
      topSubcategories: buildTopSubcategories(crossSub, classifiedParticipants, 5),
    },
    student: {
      count: studentCount,
      pct: studentPct,
      topSubcategories: buildTopSubcategories(studentSub, classifiedParticipants, 3),
    },
    experiencedPractitionerPct,
    experienceRespondedCount,
    computedAt,
  };
}

function normalizeBucket(raw: unknown): DemographicBucket | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const count = Number(obj.count);
  const pct = Number(obj.pct);
  if (!Number.isFinite(count) || !Number.isFinite(pct)) return null;
  const rawSubs = Array.isArray(obj.topSubcategories) ? obj.topSubcategories : [];
  const topSubcategories: DemographicSubItem[] = [];
  for (const item of rawSubs) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const label = typeof rec.label === "string" ? rec.label.trim() : "";
    const subCount = Number(rec.count);
    const subPct = Number(rec.pct);
    if (label && Number.isFinite(subCount) && Number.isFinite(subPct)) {
      topSubcategories.push({ label, count: subCount, pct: subPct });
    }
  }
  return { count, pct, topSubcategories };
}

export function normalizeCachedDemographics(raw: Record<string, unknown> | null): AllTimeParticipantDemographics | null {
  if (!raw) return null;
  const engineering = normalizeBucket(raw.engineering);
  const crossDisciplinary = normalizeBucket(raw.crossDisciplinary);
  const student = normalizeBucket(raw.student);
  const computedAt = typeof raw.computedAt === "string" ? raw.computedAt : "";
  if (!engineering || !crossDisciplinary || !student || !computedAt) return null;

  const totalRegistrations = Number(raw.totalRegistrations);
  const uniqueParticipants = Number(raw.uniqueParticipants);
  const classifiedParticipants = Number(raw.classifiedParticipants);
  const eventsCount = Number(raw.eventsCount);
  if (
    !Number.isFinite(totalRegistrations) ||
    !Number.isFinite(uniqueParticipants) ||
    !Number.isFinite(classifiedParticipants) ||
    !Number.isFinite(eventsCount)
  ) {
    return null;
  }

  const expPctRaw = raw.experiencedPractitionerPct;
  const experiencedPractitionerPct =
    expPctRaw === null || expPctRaw === undefined ? null : Number.isFinite(Number(expPctRaw)) ? Number(expPctRaw) : null;
  const experienceRespondedCount = Number.isFinite(Number(raw.experienceRespondedCount))
    ? Number(raw.experienceRespondedCount)
    : 0;

  return {
    totalRegistrations,
    uniqueParticipants,
    classifiedParticipants,
    eventsCount,
    engineering,
    crossDisciplinary,
    student,
    experiencedPractitionerPct,
    experienceRespondedCount,
    computedAt,
    lastAttemptedAt: typeof raw.lastAttemptedAt === "string" ? raw.lastAttemptedAt : undefined,
  };
}

export function isDemographicsCacheFresh(cache: AllTimeParticipantDemographics | null, nowMs: number = Date.now()): boolean {
  if (!cache) return false;
  const computedMs = parseMillis(cache.computedAt);
  if (computedMs > 0 && nowMs - computedMs < DEMOGRAPHICS_CACHE_TTL_MS) {
    return true;
  }
  const attemptedMs = parseMillis(cache.lastAttemptedAt);
  if (attemptedMs > 0 && nowMs - attemptedMs < DEMOGRAPHICS_RETRY_BACKOFF_MS) {
    return true;
  }
  return false;
}
