/**
 * Volunteer Application & AI Curation Invariants Test Suite
 *
 * Run:
 *   node --test tests/volunteers/volunteer-invariants.test.mjs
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

const tokenCrypto = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/cfp/token-crypto.ts")).href);
const defaultsMod = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/volunteers/defaults.ts")).href);
const validationMod = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/volunteers/validation.ts")).href);
const emailTemplatesMod = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/events/email-templates.ts")).href);

const { hashInviteToken, verifyInviteTokenHash, registrationInviteScope, volunteerInviteScope } = tokenCrypto;
const { DEFAULT_VOLUNTEER_ROLES, DEFAULT_VOLUNTEER_CUSTOM_QUESTIONS, createDefaultVolunteerConfig } = defaultsMod;
const {
  getVolunteerWindowState,
  canApplicantEditApplication,
  computeVolunteerContentHash,
  resolveVolunteerEffectiveRole,
  resolveVolunteerWhatsAppLink,
  computeRoleQuotaStats,
  findMissingRequiredSocialPlatforms,
  getRequiredSocialPlatformsForRoles,
  isPortfolioRequiredForRoles,
  isVolunteerQuestionRequiredForRoles,
  normalizeSocialHref,
  parseVolunteerSocialLinks,
  sanitizePublicVolunteerConfig,
  serializeVolunteerSocialLinks,
  volunteerApplicationSchema,
} = validationMod;
const { getFactoryDefaultTemplateByKey, interpolateTemplateHtml } = emailTemplatesMod;

const originalSessionSecret = process.env.SESSION_SECRET;
afterEach(() => {
  if (originalSessionSecret === undefined) {
    delete process.env.SESSION_SECRET;
  } else {
    process.env.SESSION_SECRET = originalSessionSecret;
  }
});

describe("Volunteer invite token HMAC scoping", () => {
  test("volunteerInviteScope is domain-separated from CFP and registration scopes", () => {
    process.env.SESSION_SECRET = "test-session-secret-32-bytes-minimum";
    const volHash = hashInviteToken(volunteerInviteScope("ev_2026"), "volinv_secret");
    assert.equal(verifyInviteTokenHash(volunteerInviteScope("ev_2026"), "volinv_secret", volHash), true);
    assert.equal(verifyInviteTokenHash(registrationInviteScope("ev_2026"), "volinv_secret", volHash), false);
    assert.equal(verifyInviteTokenHash("ev_2026", "volinv_secret", volHash), false);
    assert.equal(verifyInviteTokenHash(volunteerInviteScope("ev_other"), "volinv_secret", volHash), false);
  });
});

describe("Volunteer defaults", () => {
  test("provides 10 default roles and 9 default custom questions", () => {
    assert.equal(DEFAULT_VOLUNTEER_ROLES.length, 10);
    assert.equal(DEFAULT_VOLUNTEER_CUSTOM_QUESTIONS.length, 9);
    const config = createDefaultVolunteerConfig("DevFest Jakarta 2026");
    assert.equal(config.enabled, false);
    assert.equal(config.status, "draft");
    assert.equal(config.roles.length, 10);
    assert.equal(config.custom_questions.length, 9);
  });
});

describe("Volunteer window state machine", () => {
  test("handles disabled, draft, upcoming, open, closed, and late-invite bypass", () => {
    const base = createDefaultVolunteerConfig("DevFest Jakarta 2026");
    const now = new Date("2026-08-15T12:00:00Z");

    assert.deepEqual(getVolunteerWindowState(null, now), { open: false, state: "disabled" });
    assert.deepEqual(getVolunteerWindowState(base, now), { open: false, state: "disabled" });
    assert.deepEqual(getVolunteerWindowState({ ...base, enabled: true, status: "draft" }, now), {
      open: false,
      state: "draft",
    });

    const upcoming = { ...base, enabled: true, status: "open", open_at: "2026-08-20T00:00:00Z" };
    assert.deepEqual(getVolunteerWindowState(upcoming, now, false), { open: false, state: "upcoming" });
    assert.deepEqual(getVolunteerWindowState(upcoming, now, true), { open: true, state: "invite_open" });

    const open = {
      ...base,
      enabled: true,
      status: "open",
      open_at: "2026-08-01T00:00:00Z",
      close_at: "2026-08-30T00:00:00Z",
    };
    assert.deepEqual(getVolunteerWindowState(open, now, false), { open: true, state: "open" });

    const expired = { ...open, close_at: "2026-08-10T00:00:00Z" };
    assert.deepEqual(getVolunteerWindowState(expired, now, false), { open: false, state: "closed" });
    assert.deepEqual(getVolunteerWindowState(expired, now, true), { open: true, state: "invite_open" });

    const closed = { ...open, status: "closed" };
    assert.deepEqual(getVolunteerWindowState(closed, now, false), { open: false, state: "closed" });
    assert.deepEqual(getVolunteerWindowState(closed, now, true), { open: true, state: "invite_open" });
  });
});

describe("Applicant editability", () => {
  test("allows editing only for submitted/shortlisted while window or late invite is open", () => {
    assert.equal(canApplicantEditApplication("submitted", true, false), true);
    assert.equal(canApplicantEditApplication("shortlisted", true, false), true);
    assert.equal(canApplicantEditApplication("submitted", false, true), true);
    assert.equal(canApplicantEditApplication("submitted", false, false), false);
    assert.equal(canApplicantEditApplication("approved", true, true), false);
    assert.equal(canApplicantEditApplication("waitlisted", true, true), false);
    assert.equal(canApplicantEditApplication("rejected", true, true), false);
    assert.equal(canApplicantEditApplication("cancelled", true, true), false);
    assert.equal(canApplicantEditApplication("withdrawn", true, true), false);
  });
});

describe("Content hash staleness", () => {
  test("produces deterministic hash and changes when substantive answers change", () => {
    const baseApp = {
      applicant_name: "Budi Santoso",
      whatsapp_number: "+6281234567890",
      gender: "Male",
      domicile: "Jakarta Selatan",
      institution: "Universitas Indonesia",
      linkedin_url: "https://linkedin.com/in/budi",
      other_social_media: "@budi",
      primary_role_id: "check_in_team",
      secondary_role_id: "foh",
      interest_reason: "I want to contribute to GDG Jakarta DevFest.",
      relevant_experience: "Volunteered at 3 campus tech events.",
      why_choose_you: "Reliable, punctual, and experienced with QR check-in.",
      portfolio_or_stories: null,
      questions_or_comments: null,
      custom_answers: { q1: "Instagram", q2: "1 - 2 times" },
    };

    const h1 = computeVolunteerContentHash(baseApp);
    const h2 = computeVolunteerContentHash({
      ...baseApp,
      custom_answers: { q2: "1 - 2 times", q1: "Instagram" }, // key order shouldn't matter
    });
    assert.equal(h1, h2);
    assert.match(h1, /^[a-f0-9]{16}$/);

    const h3 = computeVolunteerContentHash({
      ...baseApp,
      why_choose_you: "Updated pitch with more leadership experience.",
    });
    assert.notEqual(h1, h3);
  });
});

describe("Role quota math & effective role / WhatsApp resolution", () => {
  test("computeRoleQuotaStats excludes cancelled and withdrawn and respects assigned_role_id", () => {
    const roles = [
      { id: "check_in_team", name: "Check-in Team", quota: 2 },
      { id: "foh", name: "FOH (Front of House)", quota: 3 },
    ];
    const apps = [
      {
        id: "1",
        primary_role_id: "check_in_team",
        primary_role_name: "Check-in Team",
        secondary_role_id: "foh",
        assigned_role_id: null,
        assigned_role_name: null,
        status: "approved",
      },
      {
        id: "2",
        primary_role_id: "check_in_team",
        primary_role_name: "Check-in Team",
        secondary_role_id: null,
        assigned_role_id: "foh",
        assigned_role_name: "FOH (Front of House)",
        status: "approved",
      },
      {
        id: "3",
        primary_role_id: "check_in_team",
        primary_role_name: "Check-in Team",
        secondary_role_id: null,
        assigned_role_id: null,
        assigned_role_name: null,
        status: "cancelled",
      },
      {
        id: "4",
        primary_role_id: "foh",
        primary_role_name: "FOH (Front of House)",
        secondary_role_id: "check_in_team",
        assigned_role_id: null,
        assigned_role_name: null,
        status: "withdrawn",
      },
      {
        id: "5",
        primary_role_id: "check_in_team",
        primary_role_name: "Check-in Team",
        secondary_role_id: null,
        assigned_role_id: null,
        assigned_role_name: null,
        status: "submitted",
      },
    ];

    const stats = computeRoleQuotaStats(roles, apps);
    const checkIn = stats.find((s) => s.role_id === "check_in_team");
    const foh = stats.find((s) => s.role_id === "foh");

    assert.equal(checkIn.primary_count, 3); // #1, #2, #5 (cancelled #3 excluded)
    assert.equal(checkIn.secondary_count, 0); // #4 withdrawn excluded
    assert.equal(checkIn.approved_count, 1); // #1 only (#2 reassigned to foh)
    assert.equal(checkIn.submitted_count, 1);
    assert.equal(checkIn.remaining_quota, 1);

    assert.equal(foh.approved_count, 1); // #2 reassigned to foh
    assert.equal(foh.remaining_quota, 2);
  });

  test("resolveVolunteerEffectiveRole and resolveVolunteerWhatsAppLink prefer overrides", () => {
    const eff = resolveVolunteerEffectiveRole({
      primary_role_id: "check_in_team",
      primary_role_name: "Check-in Team",
      assigned_role_id: "foh",
      assigned_role_name: "FOH (Front of House)",
    });
    assert.deepEqual(eff, { roleId: "foh", roleName: "FOH (Front of House)" });

    const priv = {
      whatsapp_group_link: "https://chat.whatsapp.com/default-crew",
      role_whatsapp_links: { foh: "https://chat.whatsapp.com/foh-crew" },
    };
    assert.equal(resolveVolunteerWhatsAppLink(priv, "foh"), "https://chat.whatsapp.com/foh-crew");
    assert.equal(resolveVolunteerWhatsAppLink(priv, "check_in_team"), "https://chat.whatsapp.com/default-crew");
    assert.equal(resolveVolunteerWhatsAppLink(null, "foh"), "");
  });
});

describe("Public config sanitization", () => {
  test("strips late_invite_token_hash and any private fields", () => {
    const dirty = {
      ...createDefaultVolunteerConfig("DevFest Jakarta 2026"),
      late_invite_token_hash: "deadbeef".repeat(8),
      late_invite_token: "volinv_leak",
      whatsapp_group_link: "https://chat.whatsapp.com/secret",
      role_whatsapp_links: { foh: "https://chat.whatsapp.com/secret2" },
    };
    const clean = sanitizePublicVolunteerConfig(dirty);
    assert.equal("late_invite_token_hash" in clean, false);
    assert.equal("late_invite_token" in clean, false);
    assert.equal("whatsapp_group_link" in clean, false);
    assert.equal("role_whatsapp_links" in clean, false);
    assert.equal(clean.roles.length, 10);
  });
});

describe("Volunteer email template rendering", () => {
  test("renders volunteer_approved with role, WhatsApp CTA, reply note, and proper GDG Jakarta branding", () => {
    const html = getFactoryDefaultTemplateByKey("volunteer_approved");
    const rendered = interpolateTemplateHtml(html, {
      attendee: { name: "Siti Rahma", email: "siti@example.com" },
      event: {
        headerEmailUrl: "https://assets.gdgjakarta.org/banner.png",
        eventName: "DevFest Jakarta 2026",
        eventCtaUrl: "https://gdgjakarta.com/events/devfest-2026",
        eventChecklistItems: [],
      },
      eventDate: "Saturday, 25 October 2026",
      venueLocation: "Google Indonesia, SCBD",
      volunteerRole: "Stage and Floor Officer",
      whatsappGroupLink: "https://chat.whatsapp.com/stage-crew-2026",
      replyContactEmail: "crew@gdgjakarta.org",
      editApplicationUrl: "https://gdgjakarta.com/events/devfest-2026/volunteer",
    });

    assert.match(rendered, /Siti Rahma/);
    assert.match(rendered, /DevFest Jakarta 2026/);
    assert.match(rendered, /Stage and Floor Officer/);
    assert.match(rendered, /https:\/\/chat\.whatsapp\.com\/stage-crew-2026/);
    assert.match(rendered, /crew@gdgjakarta\.org/);
    assert.match(rendered, /Google Developer Group Jakarta/);
    assert.doesNotMatch(rendered, /Google Developer Groups Jakarta/i);
    assert.doesNotMatch(rendered, /\[\[.*\]\]/);
  });

  test("renders volunteer_received and volunteer_rejected without leftover tokens", () => {
    const baseData = {
      attendee: { name: "Andi", email: "andi@example.com" },
      event: {
        headerEmailUrl: "https://assets.gdgjakarta.org/banner.png",
        eventName: "DevFest Jakarta 2026",
        eventCtaUrl: "https://gdgjakarta.com/events/devfest-2026",
        eventChecklistItems: [],
      },
      eventDate: "Saturday, 25 October 2026",
      venueLocation: "Google Indonesia, SCBD",
      volunteerRole: "Check-in Team",
      replyContactEmail: "info@gdgjakarta.org",
      editApplicationUrl: "https://gdgjakarta.com/events/devfest-2026/volunteer",
    };

    const received = interpolateTemplateHtml(getFactoryDefaultTemplateByKey("volunteer_received"), baseData);
    assert.match(received, /Check-in Team/);
    assert.match(received, /https:\/\/gdgjakarta\.com\/events\/devfest-2026\/volunteer/);
    assert.doesNotMatch(received, /\[\[.*\]\]/);

    const rejected = interpolateTemplateHtml(getFactoryDefaultTemplateByKey("volunteer_rejected"), baseData);
    assert.match(rejected, /Andi/);
    assert.match(rejected, /DevFest Jakarta 2026/);
    assert.doesNotMatch(rejected, /\[\[.*\]\]/);
  });
});

describe("Volunteer social links serialization & parsing", () => {
  test("round-trips structured social links and normalizes handles", () => {
    const serialized = serializeVolunteerSocialLinks([
      { platform: "instagram", url: "@gdgjakarta" },
      { platform: "github", url: "https://github.com/gdgjakarta" },
      { platform: "other", label: "Threads", url: "https://threads.net/@gdgjakarta" },
      { platform: "website", url: "   " },
    ]);
    assert.ok(serialized);
    const parsed = parseVolunteerSocialLinks(serialized);
    assert.equal(parsed.length, 3);
    assert.equal(parsed[0].platform, "instagram");
    assert.equal(normalizeSocialHref(parsed[0]), "https://instagram.com/gdgjakarta");
    assert.equal(parsed[2].label, "Threads");

    const legacy = parseVolunteerSocialLinks("https://x.com/gdgjakarta · https://example.dev");
    assert.equal(legacy.length, 2);
    assert.equal(legacy[0].platform, "x");
    assert.equal(legacy[1].platform, "website");
  });
});

describe("Role-conditional required questions & portfolio", () => {
  test("isVolunteerQuestionRequiredForRoles and isPortfolioRequiredForRoles match primary or secondary role", () => {
    const qAlways = { required: true, required_for_role_ids: [] };
    assert.equal(isVolunteerQuestionRequiredForRoles(qAlways, ["check-in-team"]).required, true);

    const qRoleOnly = { required: false, required_for_role_ids: ["photographer", "mc-moderator"] };
    assert.deepEqual(isVolunteerQuestionRequiredForRoles(qRoleOnly, ["check-in-team", null]), {
      required: false,
      matchedRoleIds: [],
    });
    assert.deepEqual(isVolunteerQuestionRequiredForRoles(qRoleOnly, ["check-in-team", "photographer"]), {
      required: true,
      matchedRoleIds: ["photographer"],
    });

    const cfg = { portfolio_required_role_ids: ["photographer"] };
    assert.equal(isPortfolioRequiredForRoles(cfg, ["photographer"]).required, true);
    assert.equal(isPortfolioRequiredForRoles(cfg, ["logistic-specialist"]).required, false);
  });
});

describe("Global + per-role required social platforms", () => {
  test("getRequiredSocialPlatformsForRoles and findMissingRequiredSocialPlatforms combine global and role rules", () => {
    const cfg = {
      required_social_platforms: ["linkedin"],
      role_required_social_platforms: {
        photographer: ["instagram"],
        "technical-team": ["github"],
      },
    };
    const reqs = getRequiredSocialPlatformsForRoles(cfg, ["check-in-team", "photographer"]);
    assert.deepEqual(reqs.platforms, ["linkedin", "instagram"]);
    assert.deepEqual(reqs.reasons.linkedin, ["all"]);
    assert.deepEqual(reqs.reasons.instagram, ["photographer"]);

    const otherJson = serializeVolunteerSocialLinks([{ platform: "instagram", url: "@gdgjakarta" }]);
    assert.deepEqual(findMissingRequiredSocialPlatforms(reqs.platforms, "https://linkedin.com/in/test", otherJson), []);
    assert.deepEqual(findMissingRequiredSocialPlatforms(reqs.platforms, "", otherJson), ["linkedin"]);
    assert.deepEqual(findMissingRequiredSocialPlatforms(reqs.platforms, "https://linkedin.com/in/test", null), [
      "instagram",
    ]);
  });
});

describe("Volunteer accessibility invariants", () => {
  const baseValidApp = {
    applicant_name: "Budi Santoso",
    applicant_email: "budi@example.com",
    whatsapp_number: "+6281234567890",
    gender: "Male",
    domicile: "Jakarta",
    institution: "GDG Jakarta",
    primary_role_id: "check_in_team",
    interest_reason: "I want to help welcome attendees and learn event operations.",
    relevant_experience: "Volunteered at campus tech meetup last year.",
    why_choose_you: "Reliable, punctual, and experienced with QR check-in.",
    confirmation_jobdesc: true,
    confirmation_updates: true,
    confirmation_unpaid: true,
  };

  test("volunteerApplicationSchema requires accessibility_status and validates needs", () => {
    assert.equal(volunteerApplicationSchema.safeParse(baseValidApp).success, false);
    assert.equal(
      volunteerApplicationSchema.safeParse({ ...baseValidApp, accessibility_status: "none" }).success,
      true,
    );
    assert.equal(
      volunteerApplicationSchema.safeParse({
        ...baseValidApp,
        accessibility_status: "yes",
        accessibility_needs: [],
      }).success,
      false,
    );
    assert.equal(
      volunteerApplicationSchema.safeParse({
        ...baseValidApp,
        accessibility_status: "yes",
        accessibility_needs: ["wheelchair_access"],
      }).success,
      true,
    );
  });

  test("computeVolunteerContentHash excludes accessibility fields", () => {
    const hashBase = computeVolunteerContentHash(baseValidApp);
    const hashWithAccessibility = computeVolunteerContentHash({
      ...baseValidApp,
      accessibility_status: "yes",
      accessibility_needs: ["wheelchair_access", "sign_language_interpreter"],
      accessibility_notes: "Need ramp access near stage",
    });
    assert.equal(hashBase, hashWithAccessibility);
  });
});
