import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

function resolveTsFile(candidateBase) {
  for (const ext of [".ts", ".tsx", ".js", ".mjs"]) {
    const full = candidateBase.endsWith(ext) ? candidateBase : `${candidateBase}${ext}`;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return pathToFileURL(full).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const target = path.join(REPO_ROOT, "src", specifier.slice(2));
      const resolved = resolveTsFile(target);
      if (resolved) {
        return { url: resolved, shortCircuit: true };
      }
    }
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file://")) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const resolved = resolveTsFile(path.resolve(parentDir, specifier));
      if (resolved) {
        return { url: resolved, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  ALL_GOOGLE_REPORT_PRODUCTS,
  GOOGLE_REPORT_PRODUCT_COLUMNS,
  buildEventReportAiPrompt,
  computeEventReportMetrics,
  createDefaultEventReport,
  sanitizeEventReportPayload,
} = await import("@/lib/events/event-report");

describe("Event Report Domain Logic", () => {
  test("product catalog has 3 columns and 24 official products", () => {
    assert.equal(GOOGLE_REPORT_PRODUCT_COLUMNS.length, 3);
    assert.equal(ALL_GOOGLE_REPORT_PRODUCTS.length, 24);
    assert.ok(ALL_GOOGLE_REPORT_PRODUCTS.includes("Antigravity"));
    assert.ok(ALL_GOOGLE_REPORT_PRODUCTS.includes("Agent Development Kit"));
  });

  test("computeEventReportMetrics counts only checked-in attendees for turnout, Female, and ProDev", () => {
    const event = {
      id: "evt-1",
      title: "DevFest Jakarta 2026",
      status: "Completed",
      start_date: "2026-11-21T09:00:00+07:00",
      end_date: "2026-11-21T17:00:00+07:00",
      requires_approval: true,
      total_registrations: 5,
      total_approved: 5,
      total_checked_in: 3,
      tags: ["Firebase", "GKE"],
      speakers: [
        { full_name: "Bevy Only Speaker", title: "Staff Engineer", company: "Google" },
        { full_name: "Alice Confirmed", title: "Engineer", company: "Acme" },
      ],
    };

    const registrations = [
      {
        id: "r1",
        status: "checked_in",
        is_checked_in: true,
        answers: {
          gender: "Female",
          persona_description: "I'm a professional that works for an enterprise",
        },
      },
      {
        id: "r2",
        status: "approved",
        is_checked_in: true,
        answers: {
          gender: "Male",
          persona_description: "I'm a professional that works for a startup",
        },
      },
      {
        id: "r3",
        status: "approved",
        checked_in_at: "2026-11-21T09:15:00Z",
        answers: {
          gender: "Female",
          persona_description: "I'm a student",
        },
      },
      {
        // Not checked in -> must be excluded
        id: "r4",
        status: "approved",
        is_checked_in: false,
        answers: {
          gender: "Female",
          persona_description: "I'm a professional who does project as freelancer",
        },
      },
    ];

    const confirmedSpeakers = [
      {
        id: "s1",
        event_id: "evt-1",
        full_name: "Alice Confirmed",
        speaker_email: "alice@example.com",
        job_title: "AI Lead",
        company_institution: "Acme",
        is_from_google_ecosystem: "GDE",
        talk_title: "Building Agents with ADK and Gemini API",
        talk_description: "Hands-on Cloud Run deployment",
        google_ecosystem_or_technology: "Agent Development Kit",
        talk_type: "Tech Talk",
        created_at: "",
        updated_at: "",
      },
      {
        id: "s2",
        event_id: "evt-1",
        full_name: "Bob Googler",
        speaker_email: "bob@google.com",
        job_title: "Developer Advocate",
        company_institution: "Google",
        is_from_google_ecosystem: "Googler",
        talk_title: "Scaling Flutter with Firestore",
        talk_type: "Keynote",
        created_at: "",
        updated_at: "",
      },
    ];

    const metrics = computeEventReportMetrics(event, registrations, confirmedSpeakers);

    assert.equal(metrics.inperson_attendees, 3);
    assert.equal(metrics.female_attendees, 2);
    assert.equal(metrics.prodev_attendees, 2);
    // 2 confirmed + 1 unique Bevy-only speaker ("Alice Confirmed" deduplicated)
    assert.equal(metrics.speakers_count, 3);
    // Bob Googler (confirmed) + Bevy Only Speaker (company: Google)
    assert.equal(metrics.googler_speakers_count, 2);
    assert.equal(metrics.gde_speakers_count, 1);

    assert.ok(metrics.suggested_products.includes("Firebase"));
    assert.ok(metrics.suggested_products.includes("GKE"));
    assert.ok(metrics.suggested_products.includes("Agent Development Kit"));
    assert.ok(metrics.suggested_products.includes("Gemini API"));
    assert.ok(metrics.suggested_products.includes("Cloud Run"));
    assert.ok(metrics.suggested_products.includes("Flutter"));
    assert.ok(metrics.suggested_products.includes("Firestore"));
  });

  test("computeEventReportMetrics detects ProDev from professional_background, years_of_experience, and role_or_title", () => {
    const devfestEvent = {
      id: "devfest-2026",
      title: "DevFest Jakarta 2026",
      tags: [],
      speakers: [],
      total_checked_in: 4,
    };
    const regs = [
      {
        id: "d1",
        status: "attended",
        is_checked_in: true,
        answers: {
          professional_background: "Tech",
          years_of_experience: "3 – 5 years",
          role_or_title: "Android Engineer",
        },
      },
      {
        id: "d2",
        status: "approved",
        is_checked_in: true,
        answers: {
          professional_background: "Tech",
          years_of_experience: "Student / < 1 year",
          role_or_title: "Computer Science Student",
        },
      },
      {
        id: "d3",
        status: "approved",
        is_checked_in: true,
        answers: {
          professional_background: "Non-Tech",
          years_of_experience: "5+ years",
          role_or_title: "Product Marketing Manager",
        },
      },
      {
        id: "d4",
        status: "approved",
        is_checked_in: true,
        answers: {
          role_or_title: "Senior Backend Developer",
        },
      },
    ];

    const metrics = computeEventReportMetrics(devfestEvent, regs, []);
    assert.equal(metrics.inperson_attendees, 4);
    assert.equal(metrics.prodev_attendees, 2);
  });

  test("sanitizeEventReportPayload clamps negatives, deduplicates products, and caps best_photos at 10", () => {
    const cleaned = sanitizeEventReportPayload({
      chapter_name: " GDG Jakarta ",
      event_name: " DevFest ",
      event_date_label: "Nov 21, 2026",
      event_status: "Completed",
      inperson_attendees: -5,
      online_attendees: 10.6,
      prodev_attendees: 2,
      female_attendees: 1,
      speakers_count: 3,
      female_speakers_count: 1,
      googler_speakers_count: 1,
      gde_speakers_count: 1,
      media_mentions_count: 0,
      media_mentions: ["https://news.example.com/devfest", "   ", "https://x.com/gdgjakarta/status/123"],
      content_covered: "3 sessions",
      survey_sheet_url: "https://docs.google.com/spreadsheets/d/abc",
      insights_highlight: "Great turnout",
      products_covered: ["Firebase", "Firebase", "UnknownProduct"],
      other_products_covered: "Android",
      best_photos: Array.from({ length: 12 }, (_, i) => `https://example.com/${i + 1}.jpg`),
    });

    assert.equal(cleaned.inperson_attendees, 0);
    assert.equal(cleaned.online_attendees, 11);
    assert.equal(cleaned.media_mentions_count, 2);
    assert.deepEqual(cleaned.media_mentions, [
      "https://news.example.com/devfest",
      "https://x.com/gdgjakarta/status/123",
    ]);
    assert.deepEqual(cleaned.products_covered, ["Firebase"]);
    assert.equal(cleaned.best_photos.length, 10);
  });

  test("buildEventReportAiPrompt respects GDG Jakarta brand naming and includes metrics", () => {
    const event = {
      id: "evt-1",
      title: "DevFest Jakarta 2026",
      status: "Completed",
      start_date: "2026-11-21T09:00:00+07:00",
      end_date: "2026-11-21T17:00:00+07:00",
      requires_approval: false,
      total_registrations: 1,
      total_approved: 1,
      total_checked_in: 1,
    };
    const report = {
      ...createDefaultEventReport(event, {
        inperson_attendees: 120,
        confirmed_attendees: 150,
        online_attendees: 45,
        prodev_attendees: 70,
        female_attendees: 35,
        speakers_count: 6,
        googler_speakers_count: 1,
        gde_speakers_count: 2,
        suggested_products: ["Gemini API", "Firebase"],
        content_covered: "6 sessions",
      }),
      confirmed_attendees: 150,
    };

    const prompt = buildEventReportAiPrompt({ mode: "full_markdown", report });
    assert.match(prompt, /GDG Jakarta \(Google Developer Group Jakarta\)/);
    assert.doesNotMatch(prompt, /Google Developer Groups Jakarta/i);
    assert.match(prompt, /#In-Person Attendees\*\*: 120 \(20% drop rate from 150 confirmed\)/);
    assert.match(prompt, /#ProDev Attendees\*\*: 70 \(58\.3% of checked-in\)/);
    assert.match(prompt, /#Female Attendees\*\*: 35 \(29\.2% of checked-in\)/);
    assert.match(prompt, /Gemini API, Firebase/);
  });
});
