/**
 * Speaker AI Helpers Unit Test Suite
 *
 * Tests pure TypeScript helpers from `src/lib/events/speaker-ai-helpers.ts`:
 *   1. `normalizeOptionalWebUrl` bare domains, explicit HTTP(S), unsafe schemes, credentials, whitespace.
 *   2. `isSafePublicCrawlUrl` SSRF blocks for loopback, RFC1918, metadata, hex/integer IPv4, IPv6, internal TLDs.
 *   3. `normalizeLinkedInUrl` profile slug extraction and non-LinkedIn rejection.
 *   4. `extractReadableWebsiteSnippet` metadata, JSON-LD Person extraction, tag stripping, entities, length cap.
 *   5. `parseGeminiJsonObject` clean JSON, fenced JSON, prose-wrapped JSON, invalid input.
 *   6. `cleanAiTalkTitle`, `cleanAiTalkAbstract`, `cleanAiSpeakerBio` sanitization and length clamping.
 *
 * Run:
 *   node --test tests/events/speaker-ai-helpers.test.mjs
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

const helpers = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/events/speaker-ai-helpers.ts")).href);

const {
  normalizeOptionalWebUrl,
  isSafePublicCrawlUrl,
  isLinkedInHost,
  normalizeLinkedInUrl,
  extractReadableWebsiteSnippet,
  parseGeminiJsonObject,
  cleanAiTalkTitle,
  cleanAiTalkAbstract,
  cleanAiSpeakerBio,
} = helpers;

describe("normalizeOptionalWebUrl", () => {
  test("normalizes bare domains and explicit HTTP(S) URLs", () => {
    assert.equal(normalizeOptionalWebUrl("johndoe.dev"), "https://johndoe.dev/");
    assert.equal(normalizeOptionalWebUrl("https://budi.example.com/about"), "https://budi.example.com/about");
    assert.equal(normalizeOptionalWebUrl("http://portfolio.id"), "http://portfolio.id/");
  });

  test("rejects empty values, non-HTTP schemes, credentials, and whitespace/control chars", () => {
    assert.equal(normalizeOptionalWebUrl(""), null);
    assert.equal(normalizeOptionalWebUrl("   "), null);
    assert.equal(normalizeOptionalWebUrl("javascript:alert(1)"), null);
    assert.equal(normalizeOptionalWebUrl("data:text/html,hi"), null);
    assert.equal(normalizeOptionalWebUrl("file:///etc/passwd"), null);
    assert.equal(normalizeOptionalWebUrl("ftp://example.com"), null);
    assert.equal(normalizeOptionalWebUrl("https://user:pass@example.com"), null);
    assert.equal(normalizeOptionalWebUrl("https://example.com/bad path"), null);
    assert.equal(normalizeOptionalWebUrl("localhost"), null);
  });
});

describe("isSafePublicCrawlUrl", () => {
  test("allows public HTTP(S) domains", () => {
    assert.equal(isSafePublicCrawlUrl("https://johndoe.dev"), true);
    assert.equal(isSafePublicCrawlUrl("http://blog.example.co.id/profile"), true);
  });

  test("blocks localhost, private/metadata IPs, hex/int IPv4, IPv6, internal suffixes, and credentials", () => {
    const blocked = [
      "http://localhost",
      "https://localhost:3000/test",
      "https://sub.localhost/test",
      "http://127.0.0.1",
      "http://169.254.169.254/latest/meta-data",
      "http://10.0.0.1",
      "http://192.168.1.1",
      "http://172.16.0.1",
      "http://[::1]/",
      "http://[fd00::1]/",
      "http://0x7f000001",
      "http://2130706433",
      "https://service.local",
      "https://metadata.google.internal",
      "https://internal.corp.internal",
      "https://intranet",
      "https://user:pass@johndoe.dev",
      "johndoe.dev",
      "ftp://johndoe.dev",
    ];
    for (const url of blocked) {
      assert.equal(isSafePublicCrawlUrl(url), false, `Expected blocked: ${url}`);
    }
  });
});

describe("normalizeLinkedInUrl", () => {
  test("detects LinkedIn hosts and extracts clean profile slugs", () => {
    assert.equal(isLinkedInHost("linkedin.com"), true);
    assert.equal(isLinkedInHost("www.linkedin.com"), true);
    assert.equal(isLinkedInHost("id.linkedin.com"), true);
    assert.equal(isLinkedInHost("notlinkedin.com"), false);

    assert.deepEqual(normalizeLinkedInUrl("https://www.linkedin.com/in/budi-santoso/?trk=abc"), {
      url: "https://www.linkedin.com/in/budi-santoso",
      slug: "budi-santoso",
    });
    assert.deepEqual(normalizeLinkedInUrl("linkedin.com/in/sari-dewi"), {
      url: "https://www.linkedin.com/in/sari-dewi",
      slug: "sari-dewi",
    });
    assert.deepEqual(normalizeLinkedInUrl("https://github.com/budi"), {
      url: null,
      slug: null,
    });
  });
});

describe("extractReadableWebsiteSnippet", () => {
  test("extracts title, meta description, JSON-LD person, strips chrome/scripts, and decodes entities", () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <title>Budi Santoso &amp; Cloud Notes</title>
          <meta name="description" content="Principal Engineer building distributed systems." />
          <script type="application/ld+json">
            {"@context":"https://schema.org","@type":"Person","name":"Budi Santoso","jobTitle":"Staff Engineer","worksFor":{"@type":"Organization","name":"Acme Cloud"},"sameAs":["https://www.linkedin.com/in/budi-santoso"]}
          </script>
          <style>.hero { color: red; }</style>
        </head>
        <body>
          <nav><a href="/">Home</a><a href="/contact">Contact</a></nav>
          <main>
            <h1>About Budi</h1>
            <p>Budi speaks at GDG Jakarta &amp; works on Go &lt;3 Cloud Run.</p>
          </main>
          <script>console.log("ignore me")</script>
          <footer>Copyright 2026</footer>
        </body>
      </html>
    `;
    const snippet = extractReadableWebsiteSnippet(html, 500);
    assert.match(snippet, /Title: Budi Santoso & Cloud Notes/);
    assert.match(snippet, /Meta Description: Principal Engineer building distributed systems\./);
    assert.match(snippet, /Role: Staff Engineer/);
    assert.match(snippet, /Works For: Acme Cloud/);
    assert.match(snippet, /Budi speaks at GDG Jakarta & works on Go <3 Cloud Run\./);
    assert.doesNotMatch(snippet, /console\.log/);
    assert.doesNotMatch(snippet, /\.hero/);
    assert.doesNotMatch(snippet, /Copyright 2026/);
    assert.ok(snippet.length <= 500);

    const capped = extractReadableWebsiteSnippet(`<p>${"word ".repeat(200)}</p>`, 80);
    assert.ok(capped.length <= 80);
  });
});

describe("parseGeminiJsonObject", () => {
  test("parses raw, markdown-fenced, and prose-wrapped JSON objects and rejects invalid input", () => {
    assert.deepEqual(parseGeminiJsonObject('{"bio":"Hello"}'), { bio: "Hello" });
    assert.deepEqual(parseGeminiJsonObject('```json\n{"bio":"Fenced"}\n```'), { bio: "Fenced" });
    assert.deepEqual(parseGeminiJsonObject('Here you go:\n{"bio":"Wrapped","sourcesSummary":"Web"}\nThanks!'), {
      bio: "Wrapped",
      sourcesSummary: "Web",
    });
    assert.equal(parseGeminiJsonObject("[1, 2, 3]"), null);
    assert.equal(parseGeminiJsonObject("not json at all"), null);
  });
});

describe("AI output cleaners", () => {
  test("cleanAiTalkTitle strips prefixes, HTML, markdown, and quotes", () => {
    assert.equal(
      cleanAiTalkTitle('Title: "**Building Resilient Agents** <b>Now</b>"'),
      "Building Resilient Agents Now",
    );
    assert.equal(cleanAiTalkTitle(`Session: ${"Word ".repeat(40)}`, 60).length <= 60, true);
  });

  test("cleanAiTalkAbstract strips markdown, boilerplate, and preserves paragraphs within maxLen", () => {
    const cleaned = cleanAiTalkAbstract(
      "Join us for an exciting talk! ## Overview\n**Cloud Run** powers scalable apps.\n\nAttendees learn production patterns. RSVP today!",
    );
    assert.equal(cleaned, "Overview\nCloud Run powers scalable apps.\n\nAttendees learn production patterns.");
    assert.ok(cleanAiTalkAbstract("abc ".repeat(500), 120).length <= 120);
  });

  test("cleanAiSpeakerBio strips HTML, markdown, and grounded citation markers", () => {
    const cleaned = cleanAiSpeakerBio(
      "<b>Budi</b> is a *Cloud* engineer [1] at Acme [2, 3].\n\nHe mentors developers at **GDG Jakarta**.",
    );
    assert.equal(cleaned, "Budi is a Cloud engineer at Acme.\n\nHe mentors developers at GDG Jakarta.");
    assert.ok(cleanAiSpeakerBio("bio ".repeat(600), 150).length <= 150);
  });
});
