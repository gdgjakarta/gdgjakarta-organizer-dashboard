/**
 * Feedback System Invariants Test Suite
 *
 * Tests real TypeScript modules from `src/` via Node's native TypeScript support
 * and `node:module.registerHooks`:
 *   1. All 3 templates (`standard_meetup`, `devfest_multitrack`, `speaker_standard`) generate
 *      valid question schemas including `linear_scale` and `rating_grid`.
 *   2. `sanitizeFeedbackSubmissionPayload` strictly omits `respondent_name` and
 *      `respondent_email` keys whenever `is_anonymous === true` OR `contact_consent !== true`,
 *      and preserves them only when `!is_anonymous && contact_consent === true`.
 *   3. `computeFeedbackMetrics` accurately computes CSAT avg, distribution (1..5),
 *      Recommend score & positive %, Grid row averages, Session rankings, Speaker return rate,
 *      and deterministic highlights on edge cases (0 responses, partial answers, mixed anonymous/identified).
 *   4. `syncEventSessionsToFeedbackQuestions` updates session options without duplicating
 *      or losing custom questions/options.
 *   5. `buildFeedbackAiPrompt` never includes PII (`respondent_name`, `respondent_email`).
 *
 * Run:
 *   node --test tests/feedback/feedback-invariants.test.mjs
 */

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
  FEEDBACK_TEMPLATES,
  getFeedbackTemplateById,
  syncEventSessionsToFeedbackQuestions,
  buildDefaultEventFeedbackConfig,
  sanitizeFeedbackSubmissionPayload,
} = await import("@/lib/events/feedback-templates");

const { computeFeedbackMetrics, buildFeedbackAiPrompt } = await import("@/lib/events/feedback-metrics");
const { generateFeedbackClaimCode, parseFeedbackClaimCode, evaluateFeedbackClaimTransition } = await import(
  "@/lib/events/feedback-claims"
);

describe("1. Feedback Templates Schema Validation", () => {
  const templateIds = ["standard_meetup", "devfest_multitrack", "speaker_standard"];

  test("all 3 templates exist and generate valid question schemas with linear_scale and rating_grid", () => {
    for (const id of templateIds) {
      const tpl = getFeedbackTemplateById(id);
      assert.equal(tpl.id, id);
      assert.ok(tpl.title.length > 0, `${id} should have a title`);
      assert.ok(Array.isArray(tpl.sections) && tpl.sections.length > 0, `${id} should have sections`);
      assert.ok(Array.isArray(tpl.questions) && tpl.questions.length > 0, `${id} should have questions`);

      const sectionIds = new Set(tpl.sections.map((s) => s.id));
      const questionIds = new Set();

      for (const q of tpl.questions) {
        assert.ok(q.id && typeof q.id === "string", `${id} question must have string id`);
        assert.ok(!questionIds.has(q.id), `${id} duplicate question id: ${q.id}`);
        questionIds.add(q.id);
        assert.ok(q.label && typeof q.label === "string", `${id}.${q.id} must have label`);
        assert.equal(typeof q.required, "boolean", `${id}.${q.id} must have boolean required`);
        if (q.section) {
          assert.ok(sectionIds.has(q.section), `${id}.${q.id} references unknown section ${q.section}`);
        }
      }

      const linearScales = tpl.questions.filter((q) => q.type === "linear_scale");
      assert.ok(linearScales.length >= 1, `${id} must include at least one linear_scale question`);
      for (const ls of linearScales) {
        assert.equal(ls.scale_min, 1);
        assert.equal(ls.scale_max, 5);
      }

      const ratingGrids = tpl.questions.filter((q) => q.type === "rating_grid");
      assert.ok(ratingGrids.length >= 1, `${id} must include at least one rating_grid question`);
      for (const rg of ratingGrids) {
        assert.ok(Array.isArray(rg.grid_rows) && rg.grid_rows.length > 0, `${id}.${rg.id} must have grid_rows`);
        assert.ok(
          Array.isArray(rg.grid_columns) && rg.grid_columns.length === 5,
          `${id}.${rg.id} must have 5 grid_columns`,
        );
      }
    }

    assert.deepEqual(Object.keys(FEEDBACK_TEMPLATES).sort(), [...templateIds].sort());
  });

  test("buildDefaultEventFeedbackConfig selects multitrack for DevFest or >2 sessions", () => {
    const meetupCfg = buildDefaultEventFeedbackConfig({
      id: "evt-1",
      title: "GDG Jakarta Monthly Meetup",
      sessions: [{ id: "s1", title: "Intro to Gemini", start_time: "19:00", end_time: "20:00" }],
    });
    assert.equal(meetupCfg.attendee.template_id, "standard_meetup");
    assert.equal(meetupCfg.speaker.template_id, "speaker_standard");

    const devfestCfg = buildDefaultEventFeedbackConfig({
      id: "evt-2",
      title: "DevFest Jakarta 2026",
      sessions: [{ id: "s1", title: "Keynote", start_time: "09:00", end_time: "10:00" }],
    });
    assert.equal(devfestCfg.attendee.template_id, "devfest_multitrack");
  });
});

describe("2. Zero-PII Sanitization (sanitizeFeedbackSubmissionPayload)", () => {
  test("strictly omits respondent_name and respondent_email keys when is_anonymous is true", () => {
    const out = sanitizeFeedbackSubmissionPayload({
      is_anonymous: true,
      contact_consent: true,
      respondent_name: "Budi Santoso",
      respondent_email: "budi@example.com",
      answers: { overall_satisfaction: 5 },
    });

    assert.equal(out.is_anonymous, true);
    assert.equal(out.contact_consent, true);
    assert.equal("respondent_name" in out, false);
    assert.equal("respondent_email" in out, false);
    assert.equal(Object.hasOwn(out, "respondent_name"), false);
    assert.equal(Object.hasOwn(out, "respondent_email"), false);
  });

  test("strictly omits respondent_name and respondent_email keys when contact_consent !== true", () => {
    for (const consent of [false, undefined, null, "yes"]) {
      const out = sanitizeFeedbackSubmissionPayload({
        is_anonymous: false,
        contact_consent: consent,
        respondent_name: "Siti Rahma",
        respondent_email: "siti@example.com",
        answers: { overall_satisfaction: 4 },
      });

      assert.equal(out.is_anonymous, false);
      assert.equal(out.contact_consent, false);
      assert.equal(Object.hasOwn(out, "respondent_name"), false);
      assert.equal(Object.hasOwn(out, "respondent_email"), false);
    }
  });

  test("defaults to anonymous when is_anonymous is omitted", () => {
    const out = sanitizeFeedbackSubmissionPayload({
      contact_consent: true,
      respondent_name: "Anon Bypass Attempt",
      respondent_email: "bypass@example.com",
      answers: { overall_satisfaction: 5 },
    });

    assert.equal(out.is_anonymous, true);
    assert.equal(Object.hasOwn(out, "respondent_name"), false);
    assert.equal(Object.hasOwn(out, "respondent_email"), false);
  });

  test("preserves trimmed name and lowercased email ONLY when !is_anonymous && contact_consent === true", () => {
    const out = sanitizeFeedbackSubmissionPayload({
      is_anonymous: false,
      contact_consent: true,
      respondent_name: "  Andi Wijaya  ",
      respondent_email: "  ANDI.Wijaya@Example.COM ",
      answers: {
        overall_satisfaction: 5,
        favorite_part: "  Great workshop!  ",
        empty_text: "   ",
        null_val: null,
        tracks_attended: [" Keynote ", ""],
        session_ratings: { Keynote: " 5 - Excellent ", EmptyRow: "   " },
      },
    });

    assert.equal(out.is_anonymous, false);
    assert.equal(out.contact_consent, true);
    assert.equal(out.respondent_name, "Andi Wijaya");
    assert.equal(out.respondent_email, "andi.wijaya@example.com");
    assert.deepEqual(out.answers, {
      overall_satisfaction: 5,
      favorite_part: "Great workshop!",
      tracks_attended: ["Keynote"],
      session_ratings: { Keynote: "5 - Excellent" },
    });
  });

  test("omits respondent_name/email keys when blank strings are passed even with consent", () => {
    const out = sanitizeFeedbackSubmissionPayload({
      is_anonymous: false,
      contact_consent: true,
      respondent_name: "   ",
      respondent_email: "",
      answers: { overall_satisfaction: 4 },
    });

    assert.equal(Object.hasOwn(out, "respondent_name"), false);
    assert.equal(Object.hasOwn(out, "respondent_email"), false);
  });
});

describe("3. Metrics & Deterministic Highlights (computeFeedbackMetrics)", () => {
  test("handles 0 responses gracefully with deterministic prompt", () => {
    const tpl = getFeedbackTemplateById("standard_meetup");
    const metrics = computeFeedbackMetrics([], { questions: tpl.questions }, { audience: "attendee" });

    assert.equal(metrics.totalResponses, 0);
    assert.equal(metrics.anonymousCount, 0);
    assert.equal(metrics.contactableCount, 0);
    assert.equal(metrics.avgSatisfaction, null);
    assert.equal(metrics.avgNps, null);
    assert.equal(metrics.responseRatePercent, null);
    assert.deepEqual(metrics.topRequestedTopics, []);
    assert.deepEqual(metrics.lowestRatedAreas, []);
    assert.deepEqual(metrics.openTextSamples, []);
    assert.ok(metrics.deterministicSuggestions.some((s) => s.includes("No responses yet")));
  });

  test("computes CSAT avg, 1..5 distribution, NPS score & positive %, grid row averages, session rankings, and highlights", () => {
    const tpl = getFeedbackTemplateById("devfest_multitrack");
    const responses = [
      {
        id: "r1",
        event_id: "evt-df",
        audience: "attendee",
        is_anonymous: true,
        contact_consent: false,
        submitted_at: "2026-11-01T10:00:00.000Z",
        answers: {
          overall_satisfaction: 5,
          nps_recommend: 5,
          tracks_attended: ["Keynote", "AI / ML Track"],
          session_ratings: {
            Keynote: "5 - Excellent",
            "AI / ML Track": "4 - Very Good",
          },
          logistics_ratings: {
            "Stage AV & Wi-Fi": "2 - Fair",
            "Lunch & Refreshments": "4 - Very Good",
          },
          favorite_part: "Loved the Gemini demo!",
          future_topics: ["Generative AI & Agents", "Cloud Architecture & SRE"],
        },
      },
      {
        id: "r2",
        event_id: "evt-df",
        audience: "attendee",
        is_anonymous: false,
        contact_consent: true,
        respondent_name: "Dewi Lestari",
        respondent_email: "dewi@example.com",
        submitted_at: "2026-11-01T10:05:00.000Z",
        answers: {
          overall_satisfaction: 4,
          nps_recommend: 4,
          tracks_attended: ["Keynote", "Web & Cloud Track"],
          session_ratings: {
            Keynote: "4 - Very Good",
            "AI / ML Track": "5 - Excellent",
          },
          logistics_ratings: {
            "Stage AV & Wi-Fi": "3 - Good",
            "Lunch & Refreshments": "5 - Excellent",
          },
          favorite_part: "Networking at the booths",
          future_topics: ["Generative AI & Agents"],
        },
      },
      {
        id: "r3",
        event_id: "evt-df",
        audience: "attendee",
        is_anonymous: false,
        contact_consent: false, // treated as anonymous/non-contactable
        submitted_at: "2026-11-01T10:10:00.000Z",
        answers: {
          overall_satisfaction: 3,
          nps_recommend: 2,
          // partial answers: no tracks_attended, no session_ratings
          logistics_ratings: {
            "Stage AV & Wi-Fi": "1 - Poor",
          },
        },
      },
    ];

    const metrics = computeFeedbackMetrics(
      responses,
      { questions: tpl.questions },
      { audience: "attendee", totalEligibleRecipients: 30 },
    );

    assert.equal(metrics.totalResponses, 3);
    assert.equal(metrics.anonymousCount, 2);
    assert.equal(metrics.contactableCount, 1);
    assert.equal(metrics.responseRatePercent, 10);

    // CSAT: (5 + 4 + 3) / 3 = 4
    assert.equal(metrics.avgSatisfaction, 4);
    const csatBreakdown = metrics.questionBreakdowns.find((q) => q.questionId === "overall_satisfaction");
    assert.ok(csatBreakdown);
    assert.equal(csatBreakdown.totalAnswers, 3);
    assert.deepEqual(
      csatBreakdown.distribution.map((d) => [d.label, d.count]),
      [
        ["1", 0],
        ["2", 0],
        ["3", 1],
        ["4", 1],
        ["5", 1],
      ],
    );

    // NPS Recommend: (5 + 4 + 2) / 3 = 3.67; positive (4 or 5) = 2/3 = 66.67%
    assert.equal(metrics.avgNps, 3.67);
    const npsBreakdown = metrics.questionBreakdowns.find((q) => q.questionId === "nps_recommend");
    assert.ok(npsBreakdown);
    const positivePct = npsBreakdown.distribution
      .filter((d) => d.label === "4" || d.label === "5")
      .reduce((acc, d) => acc + d.percentage, 0);
    assert.equal(Math.round(positivePct * 100) / 100, 66.66);

    // Grid row averages: Stage AV & Wi-Fi = (2 + 3 + 1) / 3 = 2
    const logisticsBreakdown = metrics.questionBreakdowns.find((q) => q.questionId === "logistics_ratings");
    assert.ok(logisticsBreakdown?.gridAverages);
    const avRow = logisticsBreakdown.gridAverages.find((r) => r.row === "Stage AV & Wi-Fi");
    assert.equal(avRow?.average, 2);
    assert.equal(avRow?.count, 3);
    assert.equal(metrics.lowestRatedAreas[0]?.area, "Stage AV & Wi-Fi");
    assert.equal(metrics.lowestRatedAreas[0]?.average, 2);

    // Session rankings: Keynote (2), AI / ML Track (1), Web & Cloud Track (1)
    const tracksBreakdown = metrics.questionBreakdowns.find((q) => q.questionId === "tracks_attended");
    assert.equal(tracksBreakdown?.distribution?.[0]?.label, "Keynote");
    assert.equal(tracksBreakdown?.distribution?.[0]?.count, 2);

    // Top requested topics
    assert.equal(metrics.topRequestedTopics[0]?.topic, "Generative AI & Agents");
    assert.equal(metrics.topRequestedTopics[0]?.count, 2);

    // Deterministic highlights mention low area and response rate (< 20%)
    assert.ok(metrics.deterministicSuggestions.some((s) => s.includes("Stage AV & Wi-Fi")));
    assert.ok(metrics.deterministicSuggestions.some((s) => s.includes("Response rate is 10%")));
  });

  test("computes speaker return rate and overall_speaker_experience for speaker_standard", () => {
    const tpl = getFeedbackTemplateById("speaker_standard");
    const responses = [
      {
        id: "s1",
        event_id: "evt-1",
        audience: "speaker",
        is_anonymous: false,
        contact_consent: true,
        respondent_name: "Speaker A",
        respondent_email: "a@example.com",
        submitted_at: "2026-11-01T12:00:00.000Z",
        answers: {
          overall_speaker_experience: 5,
          speak_again: "Yes, definitely",
        },
      },
      {
        id: "s2",
        event_id: "evt-1",
        audience: "speaker",
        is_anonymous: true,
        contact_consent: false,
        submitted_at: "2026-11-01T12:05:00.000Z",
        answers: {
          overall_speaker_experience: 4,
          speak_again: "Yes, definitely",
        },
      },
      {
        id: "s3",
        event_id: "evt-1",
        audience: "speaker",
        is_anonymous: true,
        contact_consent: false,
        submitted_at: "2026-11-01T12:10:00.000Z",
        answers: {
          overall_speaker_experience: 5,
          speak_again: "Maybe, depending on schedule",
        },
      },
    ];

    const metrics = computeFeedbackMetrics(responses, { questions: tpl.questions }, { audience: "speaker" });
    assert.equal(metrics.avgSatisfaction, 4.67);
    const speakAgain = metrics.questionBreakdowns.find((q) => q.questionId === "speak_again");
    assert.ok(speakAgain);
    assert.equal(speakAgain.totalAnswers, 3);
    const yesRow = speakAgain.distribution.find((d) => d.label === "Yes, definitely");
    assert.equal(yesRow?.count, 2);
    assert.equal(yesRow?.percentage, 66.67);
    assert.ok(metrics.deterministicSuggestions.some((s) => s.includes("Strong overall satisfaction")));
  });
});

describe("4. Session Sync (syncEventSessionsToFeedbackQuestions)", () => {
  test("updates tracks_attended and session_ratings without duplicating or losing custom questions/options", () => {
    const tpl = getFeedbackTemplateById("devfest_multitrack");
    const customQuestion = {
      id: "custom_swag_feedback",
      label: "How did you like the swag?",
      type: "select",
      required: false,
      options: ["Loved it", "Okay", "Could be better"],
    };
    const initialQuestions = [...tpl.questions, customQuestion];

    const sessions = [
      { id: "s1", title: "Opening Keynote", start_time: "09:00", end_time: "10:00" },
      { id: "s2", title: "Building Agents with Gemini", start_time: "10:15", end_time: "11:00" },
      { id: "s3", title: "  ", start_time: "11:00", end_time: "11:15" }, // blank title ignored
    ];

    const syncedOnce = syncEventSessionsToFeedbackQuestions(initialQuestions, { sessions });
    const syncedTwice = syncEventSessionsToFeedbackQuestions(syncedOnce, { sessions });

    const tracks = syncedTwice.find((q) => q.id === "tracks_attended");
    assert.deepEqual(tracks?.options, ["Opening Keynote", "Building Agents with Gemini"]);

    const sessionRatings = syncedTwice.find((q) => q.id === "session_ratings");
    assert.deepEqual(sessionRatings?.grid_rows, ["Opening Keynote", "Building Agents with Gemini"]);
    assert.equal(sessionRatings?.grid_columns?.length, 5);

    // Custom question & future_topics options remain intact
    const custom = syncedTwice.find((q) => q.id === "custom_swag_feedback");
    assert.deepEqual(custom?.options, ["Loved it", "Okay", "Could be better"]);
    const futureTopics = syncedTwice.find((q) => q.id === "future_topics");
    assert.equal(futureTopics?.options?.length, 6);
  });

  test("preserves existing options when event has no sessions", () => {
    const tpl = getFeedbackTemplateById("devfest_multitrack");
    const synced = syncEventSessionsToFeedbackQuestions(tpl.questions, { sessions: [] });
    const tracks = synced.find((q) => q.id === "tracks_attended");
    assert.equal(tracks?.options?.length, 5);
  });
});

describe("5. AI Prompt Zero-PII Guard (buildFeedbackAiPrompt)", () => {
  test("never includes respondent_name or respondent_email in generated AI prompt", () => {
    const tpl = getFeedbackTemplateById("standard_meetup");
    const piiName = "Rahadian Kusuma";
    const piiEmail = "rahadian.kusuma@secret-company.co.id";

    const responses = [
      {
        id: "r1",
        event_id: "evt-1",
        audience: "attendee",
        is_anonymous: false,
        contact_consent: true,
        respondent_name: piiName,
        respondent_email: piiEmail,
        submitted_at: "2026-11-01T12:00:00.000Z",
        answers: {
          overall_satisfaction: 5,
          nps_recommend: 5,
          favorite_part: "Hands-on Firebase lab was super helpful.",
        },
      },
    ];

    const metrics = computeFeedbackMetrics(responses, { questions: tpl.questions }, { audience: "attendee" });
    const prompt = buildFeedbackAiPrompt("GDG Jakarta Meetup #42", "attendee", metrics, metrics.openTextSamples);

    assert.equal(prompt.includes(piiName), false);
    assert.equal(prompt.includes(piiEmail), false);
    assert.equal(prompt.includes("respondent_name"), false);
    assert.equal(prompt.includes("respondent_email"), false);
    assert.ok(prompt.includes("GDG Jakarta Meetup #42"));
    assert.ok(prompt.includes("Hands-on Firebase lab was super helpful."));
  });
});

describe("6. Hybrid Feedback Merch Claim Pass (Option 1 + Option 2)", () => {
  test("generateFeedbackClaimCode produces valid FBK-XXXXXXXX Crockford codes", () => {
    const seen = new Set();
    for (let i = 0; i < 20; i++) {
      const code = generateFeedbackClaimCode();
      assert.match(code, /^FBK-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/);
      assert.equal(seen.has(code), false);
      seen.add(code);
    }
  });

  test("parseFeedbackClaimCode parses bare, lowercase, and JSON payloads while rejecting invalid input", () => {
    assert.equal(parseFeedbackClaimCode("fbk-2345abcd"), "FBK-2345ABCD");
    assert.equal(parseFeedbackClaimCode('{"feedback_claim_code":"fbk-99aa22bb"}'), "FBK-99AA22BB");
    assert.equal(parseFeedbackClaimCode("GOOGA263443955"), null);
    assert.equal(parseFeedbackClaimCode("FBK-01OIL"), null);
  });

  test("evaluateFeedbackClaimTransition allows unclaimed and rejects claimed", () => {
    assert.deepEqual(evaluateFeedbackClaimTransition({ status: "unclaimed" }), { canClaim: true });
    const res = evaluateFeedbackClaimTransition({
      status: "claimed",
      claimed_at: "2026-12-07T08:00:00.000Z",
      claimed_by_email: "booth@gdgjakarta.org",
    });
    assert.equal(res.canClaim, false);
    assert.ok(res.reason.includes("already claimed"));
  });

  test("sanitizeFeedbackSubmissionPayload never leaks claim_lookup into feedback responses", () => {
    const out = sanitizeFeedbackSubmissionPayload({
      is_anonymous: true,
      contact_consent: false,
      claim_lookup: "attendee@example.com",
      answers: { overall_satisfaction: 5 },
    });
    assert.equal(Object.hasOwn(out, "claim_lookup"), false);
    assert.equal(Object.hasOwn(out, "respondent_email"), false);
    assert.equal(Object.hasOwn(out, "respondent_name"), false);
  });
});

describe("7. Accessibility & Inclusion Feedback Invariants", () => {
  test("sanitizeFeedbackSubmissionPayload preserves valid accessibility fields with zero-PII", () => {
    const out = sanitizeFeedbackSubmissionPayload({
      is_anonymous: true,
      contact_consent: false,
      respondent_name: "Secret Name",
      respondent_email: "secret@example.com",
      accessibility_status: "yes",
      accessibility_needs: ["wheelchair_access", "sign_language_interpreter"],
      accessibility_notes: "  Ramp near stage B  ",
      accessibility_rating: 4,
      accessibility_feedback: "  Captions were helpful but small font  ",
      answers: { overall_satisfaction: 5 },
    });

    assert.equal(Object.hasOwn(out, "respondent_name"), false);
    assert.equal(Object.hasOwn(out, "respondent_email"), false);
    assert.equal(out.accessibility_status, "yes");
    assert.deepEqual(out.accessibility_needs, ["wheelchair_access", "sign_language_interpreter"]);
    assert.equal(out.accessibility_notes, "Ramp near stage B");
    assert.equal(out.accessibility_rating, 4);
    assert.equal(out.accessibility_feedback, "Captions were helpful but small font");
  });

  test("computeFeedbackMetrics.accessibility computes counts, ratings, distribution, categories, and barrier comments", () => {
    const responses = [
      {
        id: "r1",
        event_id: "ev1",
        audience: "attendee",
        is_anonymous: true,
        contact_consent: false,
        accessibility_status: "yes",
        accessibility_needs: ["wheelchair_step_free", "captions_sign_language"],
        accessibility_rating: 2,
        accessibility_feedback: "Stage ramp was blocked by cables",
        answers: { overall_satisfaction: 4 },
        submitted_at: "2026-12-07T10:00:00.000Z",
        created_at: "2026-12-07T10:00:00.000Z",
      },
      {
        id: "r2",
        event_id: "ev1",
        audience: "attendee",
        is_anonymous: true,
        contact_consent: false,
        accessibility_status: "none",
        accessibility_needs: [],
        accessibility_rating: 5,
        answers: { overall_satisfaction: 5 },
        submitted_at: "2026-12-07T10:05:00.000Z",
        created_at: "2026-12-07T10:05:00.000Z",
      },
      {
        id: "r3",
        event_id: "ev1",
        audience: "attendee",
        is_anonymous: true,
        contact_consent: false,
        accessibility_status: "prefer_not_to_say",
        accessibility_needs: [],
        accessibility_rating: 4,
        answers: { overall_satisfaction: 4 },
        submitted_at: "2026-12-07T10:10:00.000Z",
        created_at: "2026-12-07T10:10:00.000Z",
      },
    ];

    const metrics = computeFeedbackMetrics(responses, null, { audience: "attendee" });
    const acc = metrics.accessibility;

    assert.equal(acc.totalResponsesWithAccessibility, 3);
    assert.equal(acc.needsCount, 1);
    assert.equal(acc.needsPercent, 33.33);
    assert.equal(acc.noneCount, 1);
    assert.equal(acc.preferNotToSayCount, 1);
    assert.equal(acc.avgAccessibilityRating, 3.67);
    assert.equal(acc.avgRatingAmongNeedsRespondents, 2);
    assert.equal(acc.ratingDistribution.find((d) => d.rating === 2)?.count, 1);
    assert.equal(acc.ratingDistribution.find((d) => d.rating === 5)?.count, 1);
    assert.equal(acc.categoryCounts.length, 2);
    assert.deepEqual(acc.barrierComments, ["Stage ramp was blocked by cables"]);
    assert.ok(metrics.deterministicSuggestions.some((s) => s.includes("accessibility")));
  });

  test("buildFeedbackAiPrompt includes accessibility metrics and barrierComments with zero-PII", () => {
    const metrics = computeFeedbackMetrics(
      [
        {
          id: "r1",
          event_id: "ev1",
          audience: "speaker",
          is_anonymous: false,
          contact_consent: true,
          respondent_name: "PII_SPEAKER_NAME",
          respondent_email: "pii.speaker@example.com",
          accessibility_status: "yes",
          accessibility_needs: ["quiet_sensory_room"],
          accessibility_rating: 3,
          accessibility_feedback: "Quiet room signage was hard to find",
          answers: { overall_speaker_experience: 5 },
          submitted_at: "2026-12-07T10:00:00.000Z",
          created_at: "2026-12-07T10:00:00.000Z",
        },
      ],
      null,
      { audience: "speaker" },
    );

    const prompt = buildFeedbackAiPrompt("DevFest Jakarta", "speaker", metrics, metrics.openTextSamples);
    assert.ok(prompt.includes("Accessibility Metrics:"));
    assert.ok(prompt.includes("Quiet room signage was hard to find"));
    assert.ok(prompt.includes("accessibility_takeaway"));
    assert.equal(prompt.includes("PII_SPEAKER_NAME"), false);
    assert.equal(prompt.includes("pii.speaker@example.com"), false);
  });
});
