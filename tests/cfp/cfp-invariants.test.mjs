/**
 * Call for Speakers (CFP) Invariants Test Suite
 *
 * Tests real TypeScript modules from `src/lib/cfp/validation.ts` via Node's native TypeScript support:
 *   1. `hashInviteToken` / `verifyInviteTokenHash` fail-closed secret handling, event scoping & constant-time verify.
 *   2. `isCfpWindowOpen` across draft/upcoming/open/closed/late-invite states.
 *   3. `projectCfpSubmission` blind-mode PII & UID stripping vs unmasked view.
 *   4. `computeReviewStats` average score & review count aggregation.
 *   5. `buildSpeakerConfirmationFromCfp` promotion mapping into `EventSpeakerConfirmation`.
 *   6. `findAgendaSlotConflicts` & `cfpSlotAssignSchema` compatibility with `parseTimeLabel` (`live-agenda.ts`).
 *
 * Run:
 *   node --test tests/cfp/cfp-invariants.test.mjs
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { afterEach, describe, test } from "node:test";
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

const cfpValidation = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/cfp/validation.ts")).href);
const cfpTokenCrypto = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/cfp/token-crypto.ts")).href);

const {
  buildDefaultEventCfpConfig,
  buildSpeakerConfirmationFromCfp,
  cfpSlotAssignSchema,
  cfpSubmitSchema,
  classifyPublicCfpDirectoryItems,
  computeReviewStats,
  deriveCfpPseudonym,
  findAgendaSlotConflicts,
  isCfpWindowOpen,
  projectCfpSubmission,
  sanitizeCfpAiCurationResult,
  sanitizeCfpAiReviewSummary,
} = cfpValidation;

const { hashInviteToken, verifyInviteTokenHash } = cfpTokenCrypto;

const originalSessionSecret = process.env.SESSION_SECRET;
afterEach(() => {
  if (originalSessionSecret === undefined) {
    delete process.env.SESSION_SECRET;
  } else {
    process.env.SESSION_SECRET = originalSessionSecret;
  }
});

describe("CFP invite token HMAC hashing (fail-closed)", () => {
  test("throws when SESSION_SECRET is missing", () => {
    delete process.env.SESSION_SECRET;
    assert.throws(() => hashInviteToken("ev_1", "cfpinv_abc123"), /SESSION_SECRET/);
  });

  test("verifies matching token & rejects wrong token or cross-event replay", () => {
    process.env.SESSION_SECRET = "test-session-secret-32-bytes-minimum";
    const hash = hashInviteToken("ev_2026", "cfpinv_secret_token");
    assert.match(hash, /^[a-f0-9]{64}$/);
    assert.equal(verifyInviteTokenHash("ev_2026", "cfpinv_secret_token", hash), true);
    assert.equal(verifyInviteTokenHash("ev_2026", "cfpinv_wrong_token", hash), false);
    assert.equal(verifyInviteTokenHash("ev_other", "cfpinv_secret_token", hash), false);
    assert.equal(verifyInviteTokenHash("ev_2026", "", hash), false);
  });
});

describe("CFP window state evaluation", () => {
  test("handles disabled, draft, upcoming, open, closed, and invite_open states", () => {
    const base = buildDefaultEventCfpConfig("DevFest Jakarta 2026");
    const now = new Date("2026-06-15T12:00:00Z");

    assert.deepEqual(isCfpWindowOpen(base, now), { open: false, state: "disabled" });
    assert.deepEqual(isCfpWindowOpen({ ...base, enabled: true, status: "draft" }, now), {
      open: false,
      state: "draft",
    });

    const upcoming = { ...base, enabled: true, status: "open", open_at: "2026-06-20T00:00:00Z" };
    assert.deepEqual(isCfpWindowOpen(upcoming, now, false), { open: false, state: "upcoming" });
    assert.deepEqual(isCfpWindowOpen(upcoming, now, true), { open: true, state: "invite_open" });

    const open = {
      ...base,
      enabled: true,
      status: "open",
      open_at: "2026-06-01T00:00:00Z",
      close_at: "2026-06-30T23:59:59Z",
    };
    assert.deepEqual(isCfpWindowOpen(open, now, false), { open: true, state: "open" });

    const pastDeadline = {
      ...base,
      enabled: true,
      status: "open",
      close_at: "2026-06-10T00:00:00Z",
      close_at_millis: Date.parse("2026-06-10T00:00:00Z"),
    };
    assert.deepEqual(isCfpWindowOpen(pastDeadline, now, false), { open: false, state: "closed" });
    assert.deepEqual(isCfpWindowOpen(pastDeadline, now, true), { open: true, state: "invite_open" });
  });
});

describe("Blind Mode projection & review stats", () => {
  const sampleSub = {
    id: "cfp_9876543210ab4f2c",
    event_id: "ev_1",
    speaker_uid: "uid_secret_123",
    title: "Production AI Agents with Gemini",
    abstract: "Deep dive into building reliable tool-using agents in production.",
    track: "AI / ML",
    format: "Technical Talk (45 mins)",
    level: "Intermediate",
    status: "submitted",
    notification_status: "pending",
    created_at: "2026-06-01T00:00:00Z",
    updated_at: "2026-06-01T00:00:00Z",
  };

  const sampleIdentity = {
    id: sampleSub.id,
    event_id: "ev_1",
    speaker_uid: "uid_secret_123",
    speaker_name: "Budi Santoso",
    speaker_email: "budi@example.com",
    speaker_job_title: "Staff Engineer",
    speaker_company: "Acme Corp",
    speaker_bio: "10 years building distributed systems.",
    created_at: "2026-06-01T00:00:00Z",
    updated_at: "2026-06-01T00:00:00Z",
  };

  test("strips speaker_uid and identity when blindActive=true", () => {
    const blind = projectCfpSubmission(sampleSub, sampleIdentity, true);
    assert.equal(blind.blind_active, true);
    assert.equal(blind.speaker_uid, "");
    assert.equal(blind.identity, null);
    assert.equal(blind.pseudonym, deriveCfpPseudonym(sampleSub.id));
    assert.equal(blind.pseudonym, "Speaker #4F2C");

    const unblind = projectCfpSubmission(sampleSub, sampleIdentity, false);
    assert.equal(unblind.blind_active, false);
    assert.equal(unblind.speaker_uid, "uid_secret_123");
    assert.equal(unblind.identity?.speaker_name, "Budi Santoso");
  });

  test("computes accurate rounded review stats", () => {
    assert.deepEqual(computeReviewStats([]), { avg_score: 0, review_count: 0 });
    assert.deepEqual(computeReviewStats([{ score: 5 }, { score: 4 }, { score: 4 }]), {
      avg_score: 4.33,
      review_count: 3,
    });
  });

  test("maps accepted CFP proposal into EventSpeakerConfirmation cleanly", () => {
    const conf = buildSpeakerConfirmationFromCfp({
      eventId: "ev_1",
      eventTitle: "DevFest Jakarta 2026",
      submission: sampleSub,
      identity: sampleIdentity,
      shareToken: "spk_tok123",
      nowIso: "2026-06-20T00:00:00Z",
    });
    assert.equal(conf.id, "spkconf_ev_1_budi_example_com");
    assert.equal(conf.full_name, "Budi Santoso");
    assert.equal(conf.speaker_email, "budi@example.com");
    assert.equal(conf.talk_title, "Production AI Agents with Gemini");
    assert.equal(conf.job_title, "Staff Engineer");
    assert.equal(conf.company_institution, "Acme Corp");
    assert.equal(conf.share_token, "spk_tok123");
  });
});

describe("Schedule slot conflict detection & validation", () => {
  test("detects overlapping WIB intervals and allows adjacent slots", () => {
    const existing = [
      { time: "09:00 - 09:45 WIB", activity: "Opening Keynote" },
      { time: "10:00 - 10:45 WIB", activity: "Cloud Native Security" },
    ];
    assert.equal(findAgendaSlotConflicts(existing, "10:45 - 11:30 WIB").length, 0);
    assert.equal(findAgendaSlotConflicts(existing, "09:45 - 10:00 WIB").length, 0);

    const overlap = findAgendaSlotConflicts(existing, "10:30 - 11:15 WIB");
    assert.equal(overlap.length, 1);
    assert.equal(overlap[0].activity, "Cloud Native Security");

    // Re-assigning the same talk title should not conflict with itself
    assert.equal(findAgendaSlotConflicts(existing, "10:00 - 10:45 WIB", "Cloud Native Security").length, 0);
  });

  test("cfpSlotAssignSchema validates time_range and cfpSubmitSchema caps co_speakers at 2", () => {
    assert.equal(
      cfpSlotAssignSchema.safeParse({
        day_index: 0,
        track_name: "Main Stage",
        time_range: "13:00 - 13:45 WIB",
      }).success,
      true,
    );
    assert.equal(
      cfpSlotAssignSchema.safeParse({
        day_index: 0,
        track_name: "Main Stage",
        time_range: "14:00 - 13:00 WIB",
      }).success,
      false,
    );
    const tooManyCoSpeakers = cfpSubmitSchema.safeParse({
      title: "Valid Talk Title Here",
      abstract: "This is a sufficiently long talk abstract for validation testing.",
      track: "Cloud",
      format: "Technical Talk (45 mins)",
      level: "Intermediate",
      speaker_name: "Budi",
      speaker_email: "budi@example.com",
      speaker_bio: "Experienced cloud architect.",
      co_speakers: [
        { name: "A", email: "a@example.com" },
        { name: "B", email: "b@example.com" },
        { name: "C", email: "c@example.com" },
      ],
    });
    assert.equal(tooManyCoSpeakers.success, false);
  });
});

describe("AI review summary & curation sanitization", () => {
  test("sanitizes AI review summary and falls back safely on invalid enums", () => {
    const res = sanitizeCfpAiReviewSummary(
      {
        consensus: "invalid_enum",
        summary: "Strong technical depth with clear demo plan.",
        strengths: ["Practical Gemini demo", "", "Clear takeaways", "Real prod metrics", "Extra 4th item"],
        concerns: ["Tight 30m timing"],
        suggested_decision: "accepted",
        rationale: "High committee consensus.",
      },
      { submissionId: "cfp_1", avgScore: 4.5, reviewCount: 2, nowIso: "2026-06-20T00:00:00Z" },
    );
    assert.equal(res.consensus, "lean_accept");
    assert.equal(res.suggested_decision, "accepted");
    assert.equal(res.strengths.length, 3);
    assert.equal(res.concerns.length, 1);
  });

  test("filters AI curation recommendations to valid submission IDs and deduplicates", () => {
    const curation = sanitizeCfpAiCurationResult(
      {
        executive_summary: "Balanced pool across AI and Cloud.",
        track_balance_notes: ["AI track has 2 similar agent talks."],
        recommendations: [
          { submission_id: "cfp_a", recommended_status: "accepted", confidence: "high", reason: "Top scored" },
          { submission_id: "cfp_a", recommended_status: "rejected", confidence: "low", reason: "Duplicate" },
          { submission_id: "cfp_hallucinated", recommended_status: "accepted", confidence: "high", reason: "Fake" },
          { submission_id: "cfp_b", recommended_status: "waitlisted", confidence: "medium", reason: "Good runner-up" },
        ],
      },
      { eventId: "ev_1", validSubmissionIds: new Set(["cfp_a", "cfp_b"]), nowIso: "2026-06-20T00:00:00Z" },
    );
    assert.equal(curation.recommendations.length, 2);
    assert.equal(curation.recommendations[0].submission_id, "cfp_a");
    assert.equal(curation.recommendations[0].recommended_status, "accepted");
    assert.equal(curation.recommendations[1].submission_id, "cfp_b");
  });
});

describe("classifyPublicCfpDirectoryItems", () => {
  test("buckets active, upcoming, completed while excluding draft, hidden, and test events", () => {
    const now = new Date("2026-06-15T10:00:00Z");
    const baseCfg = buildDefaultEventCfpConfig("Event");
    const { active, upcoming, completed } = classifyPublicCfpDirectoryItems(
      [
        {
          id: "ev_draft",
          title: "Draft CFP Event",
          start_date: "2026-07-01T09:00:00Z",
          cfp_config: { ...baseCfg, enabled: true, status: "draft" },
        },
        {
          id: "ev_hidden",
          title: "Hidden Event",
          start_date: "2026-07-01T09:00:00Z",
          is_hidden: true,
          cfp_config: { ...baseCfg, enabled: true, status: "open" },
        },
        {
          id: "ev_test",
          title: "Test Event",
          start_date: "2026-07-01T09:00:00Z",
          is_test: true,
          cfp_config: { ...baseCfg, enabled: true, status: "open" },
        },
        {
          id: "ev_open_late",
          title: "Open CFP Later Deadline",
          start_date: "2026-08-10T09:00:00Z",
          cfp_config: {
            ...baseCfg,
            enabled: true,
            status: "open",
            close_at: "2026-07-20T23:59:00Z",
            late_invite_token_hash: "secret_hash_must_not_leak",
          },
        },
        {
          id: "ev_open_soon",
          title: "Open CFP Sooner Deadline",
          start_date: "2026-08-01T09:00:00Z",
          cfp_config: {
            ...baseCfg,
            enabled: true,
            status: "open",
            close_at: "2026-06-25T23:59:00Z",
            intro_markdown: "## Welcome **Speakers**! [Guide](https://gdgjakarta.com)",
          },
        },
        {
          id: "ev_upcoming",
          title: "Upcoming CFP",
          start_date: "2026-09-01T09:00:00Z",
          cfp_config: {
            ...baseCfg,
            enabled: true,
            status: "open",
            open_at: "2026-06-20T00:00:00Z",
            close_at: "2026-07-15T23:59:00Z",
          },
        },
        {
          id: "ev_completed_old",
          title: "Past DevFest 2025",
          start_date: "2025-11-20T09:00:00Z",
          end_date: "2025-11-20T17:00:00Z",
          status: "Completed",
          cfp_config: { ...baseCfg, enabled: true, status: "closed" },
        },
        {
          id: "ev_completed_recent",
          title: "Recent Meetup 2026",
          start_date: "2026-05-10T09:00:00Z",
          end_date: "2026-05-10T17:00:00Z",
          status: "Completed",
          cfp_config: { ...baseCfg, enabled: true, status: "open" },
        },
      ],
      now,
    );

    assert.equal(active.length, 2);
    assert.equal(active[0].event_id, "ev_open_soon");
    assert.equal(active[1].event_id, "ev_open_late");
    assert.equal(active[0].intro_preview, "Welcome Speakers! Guide");
    assert.equal("late_invite_token_hash" in active[1], false);

    assert.equal(upcoming.length, 1);
    assert.equal(upcoming[0].event_id, "ev_upcoming");

    assert.equal(completed.length, 2);
    assert.equal(completed[0].event_id, "ev_completed_recent");
    assert.equal(completed[1].event_id, "ev_completed_old");
  });
});

describe("CFP accessibility invariants", () => {
  test("cfpSubmitSchema requires accessibility_status and validates needs", () => {
    const base = {
      title: "Accessible Cloud Architectures",
      abstract: "Designing resilient and inclusive developer tooling at scale.",
      track: "Cloud",
      format: "Technical Talk (45 mins)",
      level: "Intermediate",
      speaker_name: "Siti Rahma",
      speaker_email: "siti@example.com",
      speaker_bio: "Staff engineer working on distributed systems.",
    };
    assert.equal(cfpSubmitSchema.safeParse(base).success, false);
    assert.equal(
      cfpSubmitSchema.safeParse({
        ...base,
        accessibility_status: "yes",
        accessibility_needs: ["wheelchair_access"],
        accessibility_notes: "Prefer ramp access to stage.",
      }).success,
      true,
    );
  });

  test("projectCfpSubmission strips accessibility fields in Blind Mode or when canViewAccessibility=false", () => {
    const sub = {
      id: "cfp_a11y",
      event_id: "ev_1",
      speaker_uid: "uid_1",
      title: "Inclusive UI",
      abstract: "Building inclusive web apps for everyone.",
      status: "submitted",
      notification_status: "pending",
      created_at: "2026-06-01T00:00:00Z",
      updated_at: "2026-06-01T00:00:00Z",
    };
    const identity = {
      id: "cfp_a11y",
      event_id: "ev_1",
      speaker_uid: "uid_1",
      speaker_name: "Siti Rahma",
      speaker_email: "siti@example.com",
      accessibility_status: "yes",
      accessibility_needs: ["wheelchair_access"],
      accessibility_notes: "Ramp needed.",
      created_at: "2026-06-01T00:00:00Z",
      updated_at: "2026-06-01T00:00:00Z",
    };

    const blind = projectCfpSubmission(sub, identity, true, { canViewAccessibility: true });
    assert.equal(blind.identity, null);

    const coreTeam = projectCfpSubmission(sub, identity, false, { canViewAccessibility: false });
    assert.ok(coreTeam.identity);
    assert.equal(coreTeam.identity.speaker_name, "Siti Rahma");
    assert.equal(coreTeam.identity.accessibility_status, undefined);
    assert.equal(coreTeam.identity.accessibility_needs, undefined);
    assert.equal(coreTeam.identity.accessibility_notes, undefined);

    const strictOrg = projectCfpSubmission(sub, identity, false, { canViewAccessibility: true });
    assert.equal(strictOrg.identity?.accessibility_status, "yes");
    assert.deepEqual(strictOrg.identity?.accessibility_needs, ["wheelchair_access"]);
    assert.equal(strictOrg.identity?.accessibility_notes, "Ramp needed.");
  });

  test("buildSpeakerConfirmationFromCfp carries over primary speaker accessibility only", () => {
    const conf = buildSpeakerConfirmationFromCfp({
      eventId: "ev_1",
      submission: {
        id: "cfp_a11y",
        event_id: "ev_1",
        speaker_uid: "uid_1",
        title: "Inclusive UI",
        abstract: "Building inclusive web apps for everyone.",
        status: "accepted",
        notification_status: "sent",
        created_at: "2026-06-01T00:00:00Z",
        updated_at: "2026-06-01T00:00:00Z",
      },
      identity: {
        id: "cfp_a11y",
        event_id: "ev_1",
        speaker_uid: "uid_1",
        speaker_name: "Siti Rahma",
        speaker_email: "siti@example.com",
        accessibility_status: "yes",
        accessibility_needs: ["sign_language_interpreter"],
        accessibility_notes: "BISINDO interpreter.",
        co_speakers: [{ name: "Co Speaker", email: "co@example.com" }],
        created_at: "2026-06-01T00:00:00Z",
        updated_at: "2026-06-01T00:00:00Z",
      },
    });
    assert.equal(conf.accessibility_status, "yes");
    assert.deepEqual(conf.accessibility_needs, ["sign_language_interpreter"]);
    assert.equal(conf.accessibility_notes, "BISINDO interpreter.");
    assert.equal("co_speakers" in conf, false);
  });
});
