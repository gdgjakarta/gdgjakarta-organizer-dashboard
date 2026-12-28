/**
 * Firestore Security Rules & Paired Server Action Remediation Invariants
 *
 * Tests real TypeScript modules via Node's native TypeScript strip-types loader plus
 * static invariants across `firestore.rules` and payment/auth server modules.
 *
 * Run:
 *   node --test tests/security/firestore-remediation-invariants.test.mjs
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

const firestoreAdmin = await import(pathToFileURL(path.join(REPO_ROOT, "src/server/firestore-admin.ts")).href);
const normalization = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/firestore/normalization.ts")).href);
const eventSanitizer = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/firestore/event-sanitizer.ts")).href);
const sessionCookie = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/security/session-cookie.ts")).href);
const authRoles = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/auth-roles.ts")).href);

const { isJwtExpired, isServiceAccessToken } = firestoreAdmin;
const { normalizeRegistrationDoc } = normalization;
const { sanitizePublicEventForClient } = eventSanitizer;
const { signRoleCookie, verifyRoleCookieWithMeta } = sessionCookie;
const { isCoreTeamOnly } = authRoles;

const originalSessionSecret = process.env.SESSION_SECRET;
afterEach(() => {
  if (originalSessionSecret === undefined) {
    delete process.env.SESSION_SECRET;
  } else {
    process.env.SESSION_SECRET = originalSessionSecret;
  }
});

function makeUnsignedJwt(payload) {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.sig`;
}

describe("Firestore token helpers (isServiceAccessToken & isJwtExpired)", () => {
  test("recognizes Google OAuth2 ya29.* access tokens without treating them as expired JWTs", () => {
    const token = "ya29.a0AfB_byExampleOpaqueAccessToken";
    assert.equal(isServiceAccessToken(token), true);
    assert.equal(isJwtExpired(token), false);
    assert.equal(isServiceAccessToken(""), false);
    assert.equal(isServiceAccessToken("   "), false);
  });

  test("distinguishes valid and expired JWTs accurately", () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const validJwt = makeUnsignedJwt({ exp: nowSec + 3600 });
    const expiredJwt = makeUnsignedJwt({ exp: nowSec - 60 });
    assert.equal(isServiceAccessToken(validJwt), false);
    assert.equal(isJwtExpired(validJwt), false);
    assert.equal(isJwtExpired(expiredJwt), true);
  });
});

describe("Registration normalization ignores spoofed answers payment fields", () => {
  test("does not promote answers.payment_status or answers.invoice_number to top-level fields", () => {
    const reg = normalizeRegistrationDoc(
      {
        event_id: "ev_123",
        member_id: "user_1",
        member_email: "attendee@example.com",
        status: "waiting_for_payment",
        answers: {
          payment_status: "paid",
          invoice_number: "SPOOF-INV-999",
          payment_invoice_number: "SPOOF-INV-999",
          t_shirt_size: "L",
        },
      },
      "reg_1",
    );
    assert.notEqual(reg.payment_status, "paid");
    assert.equal(reg.payment_invoice_number, undefined);
    assert.equal(reg.answers?.t_shirt_size, "L");
  });
});

describe("Public event sanitizer strips secrets and scopes sensitive fields", () => {
  const sampleEvent = {
    id: "ev_1",
    title: "DevFest Jakarta 2026",
    vouchers: [{ code: "SECRET100" }],
    webhook_url: "https://n8n.gdgjakarta.com/webhook/secret",
    payment_webhook_url: "https://n8n.gdgjakarta.com/webhook/pay",
    email_templates: { approved: "<p>secret</p>" },
    drive_workspace: { root_folder_id: "drv_123" },
    registration_late_invite_token_hash: "abc123",
    cfp_late_invite_token_hash: "def456",
    volunteer_late_invite_token_hash: "ghi789",
    printer_config: { enabled: true },
    attendee_virtual_venue_link: "https://meet.google.com/secret-room",
    join_virtual_event_url: "https://meet.google.com/join-secret",
    venue: { name: "Jakarta Convention Center", meeting_url: "https://meet.google.com/venue-secret" },
    speaker_config: { enabled: true, share_token: "spk_secret", calendar_webhook_url: "https://n8n.example/cal" },
    sponsor_config: { enabled: true, share_token: "spn_secret", webhook_url: "https://n8n.example/spn" },
    volunteer_config: { enabled: true, late_invite_token_hash: "vol_hash", internal_notes: "secret" },
    cfp_config: { enabled: true, late_invite_token_hash: "cfp_hash", internal_notes: "secret" },
    certificate_config: {
      attendance: { enabled: true, background_pdf_url: "https://assets.gdgjakarta.org/private.pdf" },
      speaker: { enabled: false, background_pdf_url: "https://assets.gdgjakarta.org/spk.pdf" },
    },
  };

  test("strips secrets, operational config, and virtual venue links by default", () => {
    const clean = sanitizePublicEventForClient(sampleEvent);
    assert.equal("vouchers" in clean, false);
    assert.equal("webhook_url" in clean, false);
    assert.equal("payment_webhook_url" in clean, false);
    assert.equal("email_templates" in clean, false);
    assert.equal("drive_workspace" in clean, false);
    assert.equal("registration_late_invite_token_hash" in clean, false);
    assert.equal("cfp_late_invite_token_hash" in clean, false);
    assert.equal("volunteer_late_invite_token_hash" in clean, false);
    assert.equal("printer_config" in clean, false);
    assert.equal("attendee_virtual_venue_link" in clean, false);
    assert.equal("join_virtual_event_url" in clean, false);
    assert.equal("meeting_url" in clean.venue, false);
    assert.equal(clean.speaker_config.share_token, "");
    assert.equal(clean.sponsor_config.share_token, "");
    assert.equal("late_invite_token_hash" in clean.volunteer_config, false);
    assert.equal("late_invite_token_hash" in clean.cfp_config, false);
    assert.deepEqual(clean.certificate_config, {
      attendance: { enabled: true },
      speaker: { enabled: false },
    });
  });

  test("includes virtual links and operational printer config only when opted in", () => {
    const teamView = sanitizePublicEventForClient(sampleEvent, {
      includeVirtualLinks: true,
      includeOperationalConfig: true,
    });
    assert.equal(teamView.attendee_virtual_venue_link, "https://meet.google.com/secret-room");
    assert.deepEqual(teamView.printer_config, { enabled: true });
    assert.equal("vouchers" in teamView, false);
    assert.equal("payment_webhook_url" in teamView, false);
  });
});

describe("UID-bound HMAC role cookie signing and verification", () => {
  test("binds role cookie to UID and rejects tampered role or signature", async () => {
    process.env.SESSION_SECRET = "test-session-secret-32-bytes-minimum";
    const signed = await signRoleCookie("core_team", "uid_abc123");
    const parsed = await verifyRoleCookieWithMeta(signed);
    assert.deepEqual(parsed, { role: "core_team", uid: "uid_abc123" });

    const tamperedRole = signed.replace("core_team", "organizer");
    assert.equal(await verifyRoleCookieWithMeta(tamperedRole), null);

    const tamperedSig = `${signed.slice(0, -1)}${signed.endsWith("0") ? "1" : "0"}`;
    assert.equal(await verifyRoleCookieWithMeta(tamperedSig), null);
  });
});

describe("isCoreTeamOnly role boundary", () => {
  test("allows core_team / Core Team while strictly excluding check-in staff and team_member", () => {
    assert.equal(isCoreTeamOnly("core_team"), true);
    assert.equal(isCoreTeamOnly("Core Team"), true);
    assert.equal(isCoreTeamOnly("member", "Core Team"), true);
    assert.equal(isCoreTeamOnly("check_in_staff"), false);
    assert.equal(isCoreTeamOnly("Check-in Staff"), false);
    assert.equal(isCoreTeamOnly("team_member"), false);
    assert.equal(isCoreTeamOnly("staff"), false);
    assert.equal(isCoreTeamOnly("core_team", "Check-in Staff"), false);
  });
});

describe("Static server action and firestore.rules invariants", () => {
  test("payment-actions.ts does not export checkDokuPaymentStatusInternal", () => {
    const paymentActionsSrc = fs.readFileSync(path.join(REPO_ROOT, "src/server/payment-actions.ts"), "utf8");
    assert.equal(/export\s+(async\s+)?function\s+checkDokuPaymentStatusInternal\b/.test(paymentActionsSrc), false);
    assert.equal(/export\s+\{[^}]*checkDokuPaymentStatusInternal[^}]*\}/.test(paymentActionsSrc), false);
  });

  test("doku-internal.ts has no 'use server' directive and holds internal helpers", () => {
    const dokuInternalSrc = fs.readFileSync(path.join(REPO_ROOT, "src/server/doku-internal.ts"), "utf8");
    assert.equal(/^\s*["']use server["']\s*;?/m.test(dokuInternalSrc), false);
    assert.match(dokuInternalSrc, /export async function generatePaymentLinkInternal\b/);
    assert.match(dokuInternalSrc, /export async function cancelPaymentLinkInternal\b/);
    assert.match(dokuInternalSrc, /export async function checkDokuPaymentStatusInternal\b/);
  });

  test("firestore.rules preserves core security invariants", () => {
    const rules = fs.readFileSync(path.join(REPO_ROOT, "firestore.rules"), "utf8");

    // Zero allow *: if true
    assert.equal(/allow\s+[a-z,\s]+:\s*if\s+true\b/.test(rules), false);

    // Zero .lower() on resource.data.* inside allow list statements
    for (const line of rules.split(/\r?\n/)) {
      if (/\ballow\s+list\b/.test(line)) {
        assert.equal(/resource\.data\.[^;]*\.lower\(/.test(line), false, `Found .lower() in allow list: ${line}`);
      }
    }

    // isNonOrgTeamRole must exclude google staff and catch spaced/suffixed staff roles
    const nonOrgFnMatch = rules.match(/function isNonOrgTeamRole\(r\)\s*\{[\s\S]*?\n    \}/);
    assert.ok(nonOrgFnMatch, "isNonOrgTeamRole helper missing");
    assert.match(nonOrgFnMatch[0], /r != 'google staff'/);
    assert.match(nonOrgFnMatch[0], /check\[ _-\]\?in/);

    // isOrganizerData must exclude non-org team roles
    const orgFnMatch = rules.match(/function isOrganizerData\(data\)\s*\{[\s\S]*?\n    \}/);
    assert.ok(orgFnMatch, "isOrganizerData helper missing");
    assert.match(orgFnMatch[0], /!isNonOrgTeamRole\(r\)/);
    assert.match(orgFnMatch[0], /!isNonOrgTeamRole\(cr\)/);

    // payment_invoices must remain server-only
    const invoicesMatch = rules.match(/match \/payment_invoices\/\{[^}]+\}\s*\{[\s\S]*?\n    \}/);
    assert.ok(invoicesMatch, "payment_invoices match block missing");
    assert.match(invoicesMatch[0], /allow read, write:\s*if false;/);

    // system_settings must enforce explicit per-settingId allow get matrix and isStrictOrganizer() list
    const sysSettingsMatch = rules.match(/match \/system_settings\/\{settingId\}\s*\{[\s\S]*?\n    \}/);
    assert.ok(sysSettingsMatch, "system_settings match block missing");
    assert.match(
      sysSettingsMatch[0],
      /settingId in \['system_health', 'email_blast_templates', 'referral', 'chapter_sponsors'\] && isStrictOrganizer\(\)/,
    );
    assert.match(sysSettingsMatch[0], /allow list:\s*if isStrictOrganizer\(\);/);

    // AGENTS.md:140 Bundle Voucher Deletion Invariant
    const vouchersMatch = rules.match(/match \/event_vouchers\/\{voucherDocId\}\s*\{[\s\S]*?\n    \}/);
    assert.ok(vouchersMatch, "event_vouchers match block missing");
    assert.match(vouchersMatch[0], /purchaser_member_id/);
    assert.match(vouchersMatch[0], /times_used/);
    assert.match(vouchersMatch[0], /hasTeamAccess\(\)/);
  });

  test("sponsor-actions.ts enforces executive RBAC parity across all organizer gates", () => {
    const sponsorSrc = fs.readFileSync(path.join(REPO_ROOT, "src/server/sponsor-actions.ts"), "utf8");
    assert.equal(/\bisAuthorizedOrganizerSession\b/.test(sponsorSrc), false);
    const execMatches = sponsorSrc.match(/\bisAuthorizedExecutiveOrganizerSession\(\)/g) ?? [];
    assert.ok(execMatches.length >= 9, `Expected >= 9 executive gates, found ${execMatches.length}`);
  });

  test("payment-actions.ts uses fail-closed queryFirestoreDocsDetailed and exact catalog pricing", () => {
    const paymentActionsSrc = fs.readFileSync(path.join(REPO_ROOT, "src/server/payment-actions.ts"), "utf8");
    assert.match(paymentActionsSrc, /queryFirestoreDocsDetailed<Record<string, unknown>>\(\s*"payment_invoices"/);
    assert.equal(/item\.price\s*>\s*maxPrice/.test(paymentActionsSrc), false);
    assert.match(paymentActionsSrc, /MAX_MEMBER_INVOICES_PER_EVENT_LIFETIME/);
  });

  test("doku-internal.ts blocks redirects on keyed fetches and enforces generalized expectedPurpose", () => {
    const dokuInternalSrc = fs.readFileSync(path.join(REPO_ROOT, "src/server/doku-internal.ts"), "utf8");
    const redirectGuards = dokuInternalSrc.match(/redirect:\s*"error"/g) ?? [];
    assert.ok(redirectGuards.length >= 4, `Expected >= 4 redirect: "error" guards, found ${redirectGuards.length}`);
    assert.match(
      dokuInternalSrc,
      /options\?\.expectedPurpose\s*&&\s*invPurpose\s*&&\s*invPurpose\s*!==\s*options\.expectedPurpose/,
    );
  });

  test("event_live_agenda scopes public get via isPublicLiveAgendaEvent without open allow get: if true", () => {
    const rules = fs.readFileSync(path.join(REPO_ROOT, "firestore.rules"), "utf8");
    const liveAgendaMatch = rules.match(/match \/event_live_agenda\/\{eventId\}\s*\{[\s\S]*?\n    \}/);
    assert.ok(liveAgendaMatch, "event_live_agenda match block missing");
    assert.match(liveAgendaMatch[0], /isPublicLiveAgendaEvent\(eventId\)/);
    assert.equal(/allow\s+get:\s*if\s+true\b/.test(liveAgendaMatch[0]), false);
    assert.match(liveAgendaMatch[0], /allow\s+list:\s*if\s+hasTeamAccess\(\);/);
  });
});
