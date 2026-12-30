/**
 * Chapter Member Unsubscribe & Leave Invariants Test Suite
 *
 * Run:
 *   node --test tests/unsubscribe/unsubscribe-invariants.test.mjs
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

const tokenMod = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/unsubscribe/token.ts")).href);
const footerMod = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/unsubscribe/email-footer.ts")).href);
const typesMod = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/unsubscribe/types.ts")).href);

const { signUnsubscribeToken, verifyUnsubscribeToken, buildUnsubscribeUrl, sha256Hex } = tokenMod;
const { injectChapterUnsubscribeFooter, UNSUBSCRIBE_URL_TOKEN } = footerMod;
const { isChapterMemberAudience, submitUnsubscribeSchema, LEAVE_REASON_CODES } = typesMod;

const TEST_SECRET = "test-session-secret-0123456789abcdef";
const originalSessionSecret = process.env.SESSION_SECRET;

afterEach(() => {
  if (originalSessionSecret === undefined) {
    delete process.env.SESSION_SECRET;
  } else {
    process.env.SESSION_SECRET = originalSessionSecret;
  }
});

describe("Chapter Unsubscribe Token Crypto", () => {
  test("signs and verifies a valid token with normalized email and optional bevyMemberId", async () => {
    const now = 1_750_000_000;
    const token = await signUnsubscribeToken(
      { email: "  Alice.Dev@Example.COM ", bevyMemberId: 987654 },
      { secret: TEST_SECRET, nowSeconds: now },
    );

    const verified = await verifyUnsubscribeToken(token, { secret: TEST_SECRET, nowSeconds: now + 60 });
    assert.equal(verified.valid, true);
    if (verified.valid) {
      assert.equal(verified.payload.e, "alice.dev@example.com");
      assert.equal(verified.payload.m, "987654");
      assert.equal(verified.payload.v, 1);
      assert.equal(verified.payload.exp - verified.payload.iat, 30 * 24 * 60 * 60);
    }

    const url = buildUnsubscribeUrl(token);
    assert.ok(url.startsWith("https://gdgjakarta.com/unsubscribe?token="));
    assert.ok(!url.includes("gdgjakarta.org"));
  });

  test("fails closed when SESSION_SECRET is missing", async () => {
    delete process.env.SESSION_SECRET;
    await assert.rejects(() => signUnsubscribeToken({ email: "member@example.com" }), /SESSION_SECRET/);
    const verified = await verifyUnsubscribeToken("abc.def");
    assert.deepEqual(verified, { valid: false, reason: "invalid" });
  });

  test("rejects tampered payload or tampered signature", async () => {
    const token = await signUnsubscribeToken({ email: "member@example.com" }, { secret: TEST_SECRET });
    const [payloadB64, sigHex] = token.split(".");
    const flippedSig = (sigHex[0] === "a" ? "b" : "a") + sigHex.slice(1);

    assert.deepEqual(await verifyUnsubscribeToken(`${payloadB64}.${flippedSig}`, { secret: TEST_SECRET }), {
      valid: false,
      reason: "invalid",
    });

    const wrongSecret = await verifyUnsubscribeToken(token, { secret: "another-secret" });
    assert.deepEqual(wrongSecret, { valid: false, reason: "invalid" });
  });

  test("rejects expired tokens with reason='expired'", async () => {
    const now = 1_750_000_000;
    const token = await signUnsubscribeToken(
      { email: "member@example.com" },
      { secret: TEST_SECRET, nowSeconds: now, ttlSeconds: 60 },
    );
    const expired = await verifyUnsubscribeToken(token, { secret: TEST_SECRET, nowSeconds: now + 61 });
    assert.deepEqual(expired, { valid: false, reason: "expired" });
  });

  test("sha256Hex returns deterministic 64-char hex digest", async () => {
    const a = await sha256Hex("member@example.com");
    const b = await sha256Hex("member@example.com");
    assert.equal(a, b);
    assert.match(a, /^[a-f0-9]{64}$/);
  });
});

describe("Chapter Unsubscribe Email Footer Injection", () => {
  test("injects footer inside .footer directly below bubble signature with brand-compliant wording", () => {
    const html = `<html><body><div class="container"><div class="footer"><img alt="GDG Jakarta" src="https://assets.gdgjakarta.org/gdg-jakarta/logo/gdg-sign-bubble-transparent.png" /></div></div></body></html>`;
    const out = injectChapterUnsubscribeFooter(html);

    assert.ok(out.includes(UNSUBSCRIBE_URL_TOKEN));
    assert.ok(out.includes("Google Developer Group Jakarta (GDG Jakarta)"));
    assert.ok(!/Google Developer Groups Jakarta/i.test(out));
    // Must stay inside .footer before closing </div>
    const footerStart = out.indexOf('<div class="footer">');
    const imgIdx = out.indexOf("gdg-sign-bubble-transparent.png");
    const linkIdx = out.indexOf(UNSUBSCRIBE_URL_TOKEN);
    assert.ok(footerStart >= 0 && imgIdx > footerStart && linkIdx > imgIdx);
  });

  test("is idempotent when called multiple times or when token already exists", () => {
    const html = `<html><body><div class="footer"><img alt="GDG Jakarta" src="x.png" /></div></body></html>`;
    const once = injectChapterUnsubscribeFooter(html);
    const twice = injectChapterUnsubscribeFooter(once);
    assert.equal(twice, once);
    assert.equal(twice.split(UNSUBSCRIBE_URL_TOKEN).length - 1, 1);
  });

  test("falls back cleanly before </body> when template has no .footer", () => {
    const html = "<html><body><p>Hello</p></body></html>";
    const out = injectChapterUnsubscribeFooter(html);
    assert.ok(out.includes(UNSUBSCRIBE_URL_TOKEN));
    assert.ok(out.indexOf(UNSUBSCRIBE_URL_TOKEN) < out.indexOf("</body>"));
  });
});

describe("Chapter Unsubscribe Audience & Validation Invariants", () => {
  test("matches exactly the 3 chapter-member audience segments", () => {
    assert.equal(isChapterMemberAudience("chapter_members"), true);
    assert.equal(isChapterMemberAudience("chapter_members_without_ticket"), true);
    assert.equal(isChapterMemberAudience("chapter_members_never_registered"), true);

    assert.equal(isChapterMemberAudience("ticket_all"), false);
    assert.equal(isChapterMemberAudience("event_chapter_teams"), false);
    assert.equal(isChapterMemberAudience("dashboard_batch"), false);
    assert.equal(isChapterMemberAudience(undefined), false);
  });

  test("requires reason, confirmation, identity, and explanation for Other", () => {
    // Missing confirmation
    const noConfirm = submitUnsubscribeSchema.safeParse({
      token: "abc.def",
      reason: LEAVE_REASON_CODES[0],
      confirmed: false,
    });
    assert.equal(noConfirm.success, false);

    // Other without details
    const otherEmpty = submitUnsubscribeSchema.safeParse({
      token: "abc.def",
      reason: "other",
      reasonDetails: "   ",
      confirmed: true,
    });
    assert.equal(otherEmpty.success, false);

    // Other with details succeeds
    const otherValid = submitUnsubscribeSchema.safeParse({
      token: "abc.def",
      reason: "other",
      reasonDetails: "Taking a break from meetups",
      confirmed: true,
    });
    assert.equal(otherValid.success, true);

    // Missing both token and idToken fails
    const noIdentity = submitUnsubscribeSchema.safeParse({
      reason: "too_many_emails",
      confirmed: true,
    });
    assert.equal(noIdentity.success, false);
  });
});
