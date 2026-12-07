/**
 * Registration Secret Late-Submission Invite Link Test Suite
 *
 * Run:
 *   node --test tests/events/registration-late-invite.test.mjs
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
      if (resolved) return { url: resolved, shortCircuit: true };
    }
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file://")) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const resolved = resolveTsFile(path.resolve(parentDir, specifier));
      if (resolved) return { url: resolved, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const regDefaults = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/events/registration-defaults.ts")).href);
const tokenCrypto = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/cfp/token-crypto.ts")).href);

const { getRegistrationWindowStatus } = regDefaults;
const { hashInviteToken, verifyInviteTokenHash, registrationInviteScope } = tokenCrypto;

const ORIGINAL_SECRET = process.env.SESSION_SECRET;
afterEach(() => {
  if (ORIGINAL_SECRET === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = ORIGINAL_SECRET;
});

function makeEvent(overrides = {}) {
  const future = new Date(Date.now() + 7 * 86_400_000).toISOString();
  return {
    id: "evt-123",
    title: "DevFest Jakarta",
    status: "Published",
    start_date: future,
    end_date: future,
    registration_status: "Published",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

describe("getRegistrationWindowStatus with hasValidLateInvite", () => {
  test("bypasses Draft, Closed, Upcoming, and Ended schedule checks", () => {
    const past = new Date(Date.now() - 86_400_000).toISOString();
    const futureOpen = new Date(Date.now() + 86_400_000).toISOString();

    for (const overrides of [
      { registration_status: "Draft" },
      { status: "Draft" },
      { registration_status: "Closed" },
      { registration_start_date: futureOpen },
      { registration_end_date: past },
    ]) {
      const closed = getRegistrationWindowStatus(makeEvent(overrides));
      assert.equal(closed.isOpen, false);

      const unlocked = getRegistrationWindowStatus(makeEvent(overrides), { hasValidLateInvite: true });
      assert.equal(unlocked.isOpen, true);
      assert.equal(unlocked.status, "open");
    }
  });

  test("still blocks Completed events even with valid late invite", () => {
    const res = getRegistrationWindowStatus(makeEvent({ status: "Completed" }), { hasValidLateInvite: true });
    assert.equal(res.isOpen, false);
    assert.equal(res.status, "completed");
  });

  test("still respects full capacity / waitlist rules", () => {
    const waitlistRes = getRegistrationWindowStatus(
      makeEvent({ registration_status: "Closed", max_attendees: 10, total_registrations: 10, allow_waitlist: true }),
      { hasValidLateInvite: true },
    );
    assert.equal(waitlistRes.isOpen, true);
    assert.equal(waitlistRes.isWaitlist, true);
    assert.equal(waitlistRes.status, "waitlist");

    const fullRes = getRegistrationWindowStatus(
      makeEvent({ registration_status: "Closed", max_attendees: 10, total_registrations: 10, allow_waitlist: false }),
      { hasValidLateInvite: true },
    );
    assert.equal(fullRes.isOpen, false);
    assert.equal(fullRes.status, "ended");
  });
});

describe("registrationInviteScope domain separation", () => {
  test("CFP and registration invite hashes are domain-separated and cannot be swapped", () => {
    process.env.SESSION_SECRET = "test-secret-for-registration-invite-0123456789";
    const regHash = hashInviteToken(registrationInviteScope("evt-123"), "tok_abc");
    const cfpHash = hashInviteToken("evt-123", "tok_abc");

    assert.notEqual(regHash, cfpHash);
    assert.equal(verifyInviteTokenHash(registrationInviteScope("evt-123"), "tok_abc", regHash), true);
    assert.equal(verifyInviteTokenHash(registrationInviteScope("evt-123"), "tok_abc", cfpHash), false);
    assert.equal(verifyInviteTokenHash(registrationInviteScope("evt-123"), "tok_wrong", regHash), false);
    assert.equal(verifyInviteTokenHash(registrationInviteScope("evt-123"), "tok_abc", null), false);
  });
});
