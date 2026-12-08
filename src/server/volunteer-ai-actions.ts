"use server";

import { revalidatePath } from "next/cache";

import { extractApiMessage } from "@/lib/utils";
import { createDefaultVolunteerConfig } from "@/lib/volunteers/defaults";
import type {
  VolunteerAiRecommendation,
  VolunteerApplication,
  VolunteerCohortShortlist,
  VolunteerCohortShortlistRecommendation,
  VolunteerCurationRecord,
  VolunteerRoleOption,
} from "@/lib/volunteers/types";
import { computeRoleQuotaStats } from "@/lib/volunteers/validation";

import { isAuthorizedExecutiveOrganizerSession } from "./auth-guard";
import {
  getFirestoreDoc,
  getFirestoreEventByIdServer,
  patchFirestoreDocDetailed,
  queryFirestoreDocs,
} from "./firestore-admin";

async function getTypedDoc<T>(collectionName: string, docId: string): Promise<T | null> {
  const doc = await getFirestoreDoc(collectionName, docId);
  return doc as T | null;
}

const GEMINI_MODEL = "gemini-3.5-flash-lite";

function sanitizeStringArray(val: unknown, maxItems: number): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((item) => item.length > 0)
    .slice(0, maxItems);
}

function normalizeRecommendation(val: unknown): VolunteerAiRecommendation {
  const s = typeof val === "string" ? val.trim().toLowerCase() : "";
  if (s === "strong_yes" || s === "yes" || s === "maybe" || s === "no") {
    return s;
  }
  return "maybe";
}

function clampFitScore(val: unknown): number {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n)) return 50;
  return Math.max(1, Math.min(100, Math.round(n)));
}

async function callGeminiJson<T>(
  prompt: string,
  timeoutMs = 25_000,
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      error: "GEMINI_API_KEY is not configured on the server. Add it to run AI volunteer curation.",
    };
  }

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.25,
        },
      }),
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(timeoutMs) : undefined,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return { ok: false, error: `Gemini API returned ${res.status}: ${errText.slice(0, 200)}` };
    }

    const payload = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return { ok: false, error: "Gemini API returned an empty response." };
    }

    const parsed = JSON.parse(rawText) as T;
    return { ok: true, data: parsed };
  } catch (err) {
    return { ok: false, error: extractApiMessage(err, "Failed to call Gemini AI.") };
  }
}

async function evaluateSingleApplication(params: {
  eventId: string;
  eventTitle: string;
  roles: VolunteerRoleOption[];
  app: VolunteerApplication;
}): Promise<{ success: boolean; curation?: VolunteerCurationRecord; error?: string }> {
  const { eventId, eventTitle, roles, app } = params;

  const roleCatalog = roles.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description || "",
    quota: r.quota ?? null,
  }));

  const prompt = [
    "You are an experienced volunteer coordinator for GDG Jakarta (Google Developer Group Jakarta).",
    `Evaluate the following volunteer application for "${eventTitle}".`,
    "Rules:",
    "- Base your evaluation strictly on the applicant's provided responses and the available roles below.",
    "- Pick `ai_recommended_role_id` ONLY from the provided role `id` values.",
    "- Keep `ai_summary` concise (2-3 sentences), objective, and actionable for organizers.",
    "- Return ONLY valid JSON matching this exact schema:",
    JSON.stringify({
      ai_summary: "2-3 sentence summary of candidate fit and readiness.",
      ai_fit_score: 82,
      ai_recommended_decision: "strong_yes | yes | maybe | no",
      ai_recommended_role_id: "role_id_from_list",
      ai_strengths: ["Up to 4 concrete strengths"],
      ai_concerns: ["Up to 4 risks, gaps, or things to verify (empty array if none)"],
    }),
    "",
    "--- AVAILABLE VOLUNTEER ROLES ---",
    JSON.stringify(roleCatalog),
    "",
    "--- APPLICANT PROFILE & RESPONSES ---",
    JSON.stringify({
      applicant_name: app.applicant_name,
      applicant_role_badge: app.applicant_role_badge,
      domicile: app.domicile,
      institution: app.institution,
      primary_role: { id: app.primary_role_id, name: app.primary_role_name },
      secondary_role: app.secondary_role_id ? { id: app.secondary_role_id, name: app.secondary_role_name } : null,
      interest_reason: app.interest_reason,
      relevant_experience: app.relevant_experience,
      why_choose_you: app.why_choose_you,
      portfolio_or_stories: app.portfolio_or_stories || null,
      questions_or_comments: app.questions_or_comments || null,
      custom_answers: app.custom_answers || {},
    }),
  ].join("\n");

  const aiRes = await callGeminiJson<{
    ai_summary?: string;
    ai_fit_score?: number;
    ai_recommended_decision?: string;
    ai_recommended_role_id?: string;
    ai_strengths?: unknown;
    ai_concerns?: unknown;
  }>(prompt);

  if (!aiRes.ok) {
    return { success: false, error: aiRes.error };
  }

  const raw = aiRes.data;
  const matchedRole =
    roles.find((r) => r.id === raw.ai_recommended_role_id) ??
    roles.find((r) => r.id === app.primary_role_id) ??
    roles[0];

  const now = new Date().toISOString();
  const curationPatch: VolunteerCurationRecord = {
    id: app.id,
    event_id: eventId,
    application_id: app.id,
    ai_summary:
      typeof raw.ai_summary === "string" && raw.ai_summary.trim() ? raw.ai_summary.trim() : "AI evaluation completed.",
    ai_fit_score: clampFitScore(raw.ai_fit_score),
    ai_recommended_decision: normalizeRecommendation(raw.ai_recommended_decision),
    ai_recommended_role_id: matchedRole?.id ?? app.primary_role_id,
    ai_recommended_role_name: matchedRole?.name ?? app.primary_role_name,
    ai_strengths: sanitizeStringArray(raw.ai_strengths, 4),
    ai_concerns: sanitizeStringArray(raw.ai_concerns, 4),
    ai_input_hash: app.content_hash,
    ai_generated_at: now,
    ai_model: GEMINI_MODEL,
    updated_at: now,
  };

  const saveRes = await patchFirestoreDocDetailed(
    "volunteer_curation",
    app.id,
    curationPatch as unknown as Record<string, unknown>,
    true,
  );
  if (!saveRes.ok) {
    return { success: false, error: saveRes.error || "Failed to save AI evaluation." };
  }

  return { success: true, curation: curationPatch };
}

export async function analyzeVolunteerApplicationAiAction(
  eventId: string | number,
  applicationId: string,
): Promise<{ success: boolean; curation?: VolunteerCurationRecord; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer access required." };
  }

  const eventIdStr = String(eventId);
  try {
    const [event, app] = await Promise.all([
      getFirestoreEventByIdServer(eventIdStr),
      getTypedDoc<VolunteerApplication>("volunteer_applications", applicationId),
    ]);

    if (!event) {
      return { success: false, error: "Event not found." };
    }
    if (!app || app.event_id !== eventIdStr) {
      return { success: false, error: "Volunteer application not found." };
    }

    const roles = event.volunteer_config?.roles ?? createDefaultVolunteerConfig(event.title).roles;
    const res = await evaluateSingleApplication({
      eventId: eventIdStr,
      eventTitle: event.title,
      roles,
      app,
    });

    if (res.success) {
      revalidatePath(`/dashboard/events/${eventIdStr}`);
    }
    return res;
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to analyze volunteer application.") };
  }
}

export async function batchAnalyzeVolunteerApplicationsAiAction(
  eventId: string | number,
  limit = 10,
): Promise<{
  success: boolean;
  analyzedCount: number;
  failedCount: number;
  error?: string;
}> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return {
      success: false,
      analyzedCount: 0,
      failedCount: 0,
      error: "Unauthorized: Executive Organizer access required.",
    };
  }

  const eventIdStr = String(eventId);
  const clampedLimit = Math.max(1, Math.min(25, Math.floor(limit)));

  try {
    const [event, apps, curations] = await Promise.all([
      getFirestoreEventByIdServer(eventIdStr),
      queryFirestoreDocs<VolunteerApplication>(
        "volunteer_applications",
        [
          {
            fieldFilter: {
              field: { fieldPath: "event_id" },
              op: "EQUAL",
              value: { stringValue: eventIdStr },
            },
          },
        ],
        500,
      ),
      queryFirestoreDocs<VolunteerCurationRecord>(
        "volunteer_curation",
        [
          {
            fieldFilter: {
              field: { fieldPath: "event_id" },
              op: "EQUAL",
              value: { stringValue: eventIdStr },
            },
          },
        ],
        500,
      ),
    ]);

    if (!event) {
      return { success: false, analyzedCount: 0, failedCount: 0, error: "Event not found." };
    }

    const curationMap = new Map(curations.map((c) => [c.application_id || c.id, c]));
    const roles = event.volunteer_config?.roles ?? createDefaultVolunteerConfig(event.title).roles;

    const candidates = apps
      .filter((app) => {
        if (app.status !== "submitted" && app.status !== "shortlisted") return false;
        const curation = curationMap.get(app.id);
        return !curation?.ai_input_hash || curation.ai_input_hash !== app.content_hash;
      })
      .slice(0, clampedLimit);

    if (candidates.length === 0) {
      return {
        success: true,
        analyzedCount: 0,
        failedCount: 0,
      };
    }

    let analyzedCount = 0;
    let failedCount = 0;

    // Process in chunks of 4 to avoid rate-limit spikes
    for (let i = 0; i < candidates.length; i += 4) {
      const chunk = candidates.slice(i, i + 4);
      const results = await Promise.all(
        chunk.map((app) =>
          evaluateSingleApplication({
            eventId: eventIdStr,
            eventTitle: event.title,
            roles,
            app,
          }),
        ),
      );
      for (const r of results) {
        if (r.success) analyzedCount += 1;
        else failedCount += 1;
      }
    }

    revalidatePath(`/dashboard/events/${eventIdStr}`);
    return {
      success: analyzedCount > 0,
      analyzedCount,
      failedCount,
      error: failedCount > 0 ? `${failedCount} application(s) failed AI analysis.` : undefined,
    };
  } catch (err) {
    return {
      success: false,
      analyzedCount: 0,
      failedCount: 0,
      error: extractApiMessage(err, "Failed to batch analyze volunteer applications."),
    };
  }
}

export async function generateVolunteerShortlistAiAction(eventId: string | number): Promise<{
  success: boolean;
  shortlist?: VolunteerCohortShortlist;
  error?: string;
}> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer access required." };
  }

  const eventIdStr = String(eventId);
  try {
    const [event, apps, curations] = await Promise.all([
      getFirestoreEventByIdServer(eventIdStr),
      queryFirestoreDocs<VolunteerApplication>(
        "volunteer_applications",
        [
          {
            fieldFilter: {
              field: { fieldPath: "event_id" },
              op: "EQUAL",
              value: { stringValue: eventIdStr },
            },
          },
        ],
        500,
      ),
      queryFirestoreDocs<VolunteerCurationRecord>(
        "volunteer_curation",
        [
          {
            fieldFilter: {
              field: { fieldPath: "event_id" },
              op: "EQUAL",
              value: { stringValue: eventIdStr },
            },
          },
        ],
        500,
      ),
    ]);

    if (!event) {
      return { success: false, error: "Event not found." };
    }

    const activeApps = apps.filter(
      (a) => a.status === "submitted" || a.status === "shortlisted" || a.status === "waitlisted",
    );
    if (activeApps.length === 0) {
      return { success: false, error: "No pending or shortlisted volunteer applications to build a cohort shortlist." };
    }

    const roles = event.volunteer_config?.roles ?? createDefaultVolunteerConfig(event.title).roles;
    const roleStats = computeRoleQuotaStats(roles, apps);
    const curationMap = new Map(curations.map((c) => [c.application_id || c.id, c]));

    const compactApplicants = activeApps.slice(0, 60).map((app) => {
      const c = curationMap.get(app.id);
      return {
        application_id: app.id,
        applicant_name: app.applicant_name,
        status: app.status,
        primary_role_id: app.primary_role_id,
        secondary_role_id: app.secondary_role_id || null,
        domicile: app.domicile,
        institution: app.institution,
        ai_fit_score: c?.ai_fit_score ?? null,
        ai_recommended_decision: c?.ai_recommended_decision ?? null,
        ai_recommended_role_id: c?.ai_recommended_role_id ?? null,
        relevant_experience: app.relevant_experience.slice(0, 300),
        why_choose_you: app.why_choose_you.slice(0, 300),
      };
    });

    const prompt = [
      "You are the lead volunteer coordinator for GDG Jakarta (Google Developer Group Jakarta).",
      `Build a balanced recommended volunteer cohort shortlist for "${event.title}" based on role quotas and applicant profiles.`,
      "Rules:",
      "- Use ONLY `application_id` values and `recommended_role_id` values present in the inputs.",
      "- Prioritize filling roles that still have remaining quota.",
      "- Return ONLY valid JSON matching this exact schema:",
      JSON.stringify({
        summary: "2-3 sentence cohort overview and staffing readiness summary.",
        recommendations: [
          {
            application_id: "id_from_list",
            applicant_name: "Name",
            recommended_role_id: "role_id_from_list",
            recommended_role_name: "Role Name",
            reason: "1 concise sentence explaining why they fit this role.",
            priority: "high | medium",
          },
        ],
        role_fill_notes: ["Up to 6 short notes on role coverage, surpluses, or gaps"],
      }),
      "",
      "--- ROLE QUOTAS & CURRENT COUNTS ---",
      JSON.stringify(roleStats),
      "",
      "--- CANDIDATE POOL ---",
      JSON.stringify(compactApplicants),
    ].join("\n");

    const aiRes = await callGeminiJson<{
      summary?: string;
      recommendations?: Array<{
        application_id?: string;
        applicant_name?: string;
        recommended_role_id?: string;
        recommended_role_name?: string;
        reason?: string;
        priority?: string;
      }>;
      role_fill_notes?: unknown;
    }>(prompt, 30_000);

    if (!aiRes.ok) {
      return { success: false, error: aiRes.error };
    }

    const appMap = new Map(activeApps.map((a) => [a.id, a]));
    const roleMap = new Map(roles.map((r) => [r.id, r]));

    const recommendations: VolunteerCohortShortlistRecommendation[] = [];
    if (Array.isArray(aiRes.data.recommendations)) {
      for (const item of aiRes.data.recommendations) {
        if (!item?.application_id) continue;
        const app = appMap.get(item.application_id);
        if (!app) continue;
        const role = roleMap.get(item.recommended_role_id || "") ?? roleMap.get(app.primary_role_id) ?? roles[0];
        if (!role) continue;
        recommendations.push({
          application_id: app.id,
          applicant_name: app.applicant_name,
          recommended_role_id: role.id,
          recommended_role_name: role.name,
          reason: typeof item.reason === "string" && item.reason.trim() ? item.reason.trim() : "Strong role match.",
          priority: item.priority === "high" ? "high" : "medium",
        });
      }
    }

    const shortlist: VolunteerCohortShortlist = {
      event_id: eventIdStr,
      summary:
        typeof aiRes.data.summary === "string" && aiRes.data.summary.trim()
          ? aiRes.data.summary.trim()
          : "AI cohort shortlist generated.",
      recommendations,
      role_fill_notes: sanitizeStringArray(aiRes.data.role_fill_notes, 6),
      generated_at: new Date().toISOString(),
      model: GEMINI_MODEL,
    };

    const saveRes = await patchFirestoreDocDetailed(
      "event_volunteer_ai_shortlists",
      eventIdStr,
      shortlist as unknown as Record<string, unknown>,
      false,
    );
    if (!saveRes.ok) {
      return { success: false, error: saveRes.error || "Failed to save AI cohort shortlist." };
    }

    revalidatePath(`/dashboard/events/${eventIdStr}`);
    return { success: true, shortlist };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to generate volunteer shortlist.") };
  }
}

export async function getVolunteerShortlistAiAction(eventId: string | number): Promise<{
  success: boolean;
  shortlist: VolunteerCohortShortlist | null;
  error?: string;
}> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, shortlist: null, error: "Unauthorized: Executive Organizer access required." };
  }

  try {
    const doc = await getTypedDoc<VolunteerCohortShortlist>("event_volunteer_ai_shortlists", String(eventId));
    return { success: true, shortlist: doc ?? null };
  } catch (err) {
    return {
      success: false,
      shortlist: null,
      error: extractApiMessage(err, "Failed to load volunteer shortlist."),
    };
  }
}
