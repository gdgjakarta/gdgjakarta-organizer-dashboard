/**
 * Google Developer Ecosystem helpers test suite.
 *
 * Uses Node 22 native TypeScript stripping with zero external npm dependencies.
 * Run:
 *   node --test tests/speakers/google-ecosystem.test.mjs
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

const firestoreTypes = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/firestore/types.ts")).href);
const eco = await import(pathToFileURL(path.join(REPO_ROOT, "src/lib/speakers/google-ecosystem.ts")).href);

const { GDE_EXPERTISE_MAPPING } = firestoreTypes;
const {
  CFP_GOOGLE_ECOSYSTEM_OPTIONS,
  GDE_EXPERTISE_BY_PILLAR,
  GDE_EXPERTISE_OPTIONS,
  GDE_PILLARS,
  SPEAKER_CONFIRMATION_ECOSYSTEM_CHOICES,
  formatGdeExpertiseDetails,
  getEcosystemDetailKind,
  normalizeCfpEcosystemOption,
  normalizeSpeakerConfirmationEcosystem,
  parseGdeExpertiseDetails,
  resolveEcosystemDetailsForSubmit,
} = eco;

describe("Official GDE expertise categories", () => {
  test("GDE_EXPERTISE_MAPPING uses official 4 pillars and fixed Google Cloud subcategories", () => {
    assert.deepEqual([...GDE_PILLARS], ["Cloud", "AI", "Web", "Mobile"]);

    const cloudArea = GDE_EXPERTISE_MAPPING.find((item) => item.technologyArea === "Google Cloud");
    assert.ok(cloudArea);
    assert.deepEqual(cloudArea.subcategories, [
      "Cloud AI",
      "Data Cloud",
      "Modern and Enterprise Infrastructure",
      "Security and Operations",
    ]);

    assert.deepEqual(
      GDE_EXPERTISE_BY_PILLAR.Cloud.map((o) => o.value),
      [
        "Google Cloud",
        "Google Cloud - Cloud AI",
        "Google Cloud - Data Cloud",
        "Google Cloud - Modern and Enterprise Infrastructure",
        "Google Cloud - Security and Operations",
        "Workspace",
        "AppSheet",
        "Firebase",
        "Go",
      ],
    );
    assert.deepEqual(
      GDE_EXPERTISE_BY_PILLAR.AI.map((o) => o.value),
      ["AI", "AI - JAX", "AI - Keras", "AI - TorchTPU", "AI - vLLM", "AI - TPU"],
    );
    assert.deepEqual(
      GDE_EXPERTISE_BY_PILLAR.Web.map((o) => o.value),
      ["Web Technologies", "Angular"],
    );
    assert.deepEqual(
      GDE_EXPERTISE_BY_PILLAR.Mobile.map((o) => o.value),
      ["Android", "Dart-Flutter"],
    );
    assert.equal(GDE_EXPERTISE_OPTIONS.length, 19);
  });
});

describe("getEcosystemDetailKind", () => {
  test("classifies speaker confirmation, CFP, and legacy ecosystem strings", () => {
    const chapterValues = [
      "WTM",
      "Women Techmakers Ambassador",
      "GDG",
      "GDG / GDGoC Organizer",
      "GDG / GDSC Organizer",
      "GDGoC / GDSC",
    ];
    for (const val of chapterValues) {
      assert.equal(getEcosystemDetailKind(val), "chapter", `Expected chapter for ${val}`);
    }

    assert.equal(getEcosystemDetailKind("GDE"), "gde");
    assert.equal(getEcosystemDetailKind("Google Developer Expert (GDE)"), "gde");
    assert.equal(getEcosystemDetailKind("Googler"), "googler");
    assert.equal(getEcosystemDetailKind("Google Employee / Googler"), "googler");
    assert.equal(getEcosystemDetailKind("None above"), "none");
    assert.equal(getEcosystemDetailKind("None / Independent"), "none");
    assert.equal(getEcosystemDetailKind(""), "none");
    assert.equal(getEcosystemDetailKind(null), "none");
    assert.equal(getEcosystemDetailKind(undefined), "none");
  });
});

describe("Ecosystem option normalization", () => {
  test("normalizes CFP ecosystem options cleanly including legacy GDG / GDSC Organizer", () => {
    assert.equal(normalizeCfpEcosystemOption(null), "None / Independent");
    assert.equal(normalizeCfpEcosystemOption(""), "None / Independent");
    assert.equal(normalizeCfpEcosystemOption("None above"), "None / Independent");
    assert.equal(normalizeCfpEcosystemOption("GDG / GDSC Organizer"), "GDG / GDGoC Organizer");
    assert.equal(normalizeCfpEcosystemOption("GDG"), "GDG / GDGoC Organizer");
    assert.equal(normalizeCfpEcosystemOption("GDGoC / GDSC"), "GDG / GDGoC Organizer");
    assert.equal(normalizeCfpEcosystemOption("GDE"), "Google Developer Expert (GDE)");
    assert.equal(normalizeCfpEcosystemOption("WTM"), "Women Techmakers Ambassador");
    assert.equal(normalizeCfpEcosystemOption("Googler"), "Google Employee / Googler");
    for (const opt of CFP_GOOGLE_ECOSYSTEM_OPTIONS) {
      assert.equal(normalizeCfpEcosystemOption(opt), opt);
    }
    assert.equal(normalizeCfpEcosystemOption("Custom Community"), "Custom Community");
  });

  test("normalizes Speaker Confirmation ecosystem choices cleanly", () => {
    for (const choice of SPEAKER_CONFIRMATION_ECOSYSTEM_CHOICES) {
      assert.equal(normalizeSpeakerConfirmationEcosystem(choice), choice);
    }
    assert.equal(normalizeSpeakerConfirmationEcosystem("Google Developer Expert (GDE)"), "GDE");
    assert.equal(normalizeSpeakerConfirmationEcosystem("Women Techmakers Ambassador"), "WTM");
    assert.equal(normalizeSpeakerConfirmationEcosystem("Google Employee / Googler"), "Googler");
    assert.equal(normalizeSpeakerConfirmationEcosystem("GDG / GDGoC Organizer"), "GDG");
    assert.equal(normalizeSpeakerConfirmationEcosystem("GDG / GDSC Organizer"), "GDG");
    assert.equal(normalizeSpeakerConfirmationEcosystem("GDGoC ITB"), "GDGoC / GDSC");
    assert.equal(normalizeSpeakerConfirmationEcosystem("GDSC UI"), "GDGoC / GDSC");
    assert.equal(normalizeSpeakerConfirmationEcosystem("None / Independent"), "None above");
    assert.equal(normalizeSpeakerConfirmationEcosystem(""), "None above");
  });
});

describe("GDE expertise formatting & parsing", () => {
  test("round-trips multi-select values and deduplicates case-insensitively", () => {
    const formatted = formatGdeExpertiseDetails(
      ["Google Cloud - Cloud AI", "Firebase", "firebase", "Dart-Flutter"],
      "Google Maps Platform, Firebase, Earth Engine",
    );
    assert.equal(
      formatted,
      "Google Cloud - Cloud AI, Firebase, Dart-Flutter, Google Maps Platform, Earth Engine",
    );

    const parsed = parseGdeExpertiseDetails(formatted);
    assert.deepEqual(parsed, {
      selected: ["Google Cloud - Cloud AI", "Firebase", "Dart-Flutter"],
      otherEnabled: true,
      otherText: "Google Maps Platform, Earth Engine",
    });
  });

  test("normalizes legacy typo Google Cloud subcategories and preserves unknown custom values", () => {
    const parsed = parseGdeExpertiseDetails(
      "Google Cloud - Modern and Enterprise, Google Cloud - Infrastructure, ai - jax, Payments",
    );
    assert.deepEqual(parsed, {
      selected: ["Google Cloud - Modern and Enterprise Infrastructure", "AI - JAX"],
      otherEnabled: true,
      otherText: "Payments",
    });
  });

  test("handles empty details cleanly", () => {
    assert.deepEqual(parseGdeExpertiseDetails(""), { selected: [], otherEnabled: false, otherText: "" });
    assert.deepEqual(parseGdeExpertiseDetails(null), { selected: [], otherEnabled: false, otherText: "" });
  });
});

describe("resolveEcosystemDetailsForSubmit", () => {
  test("preserves chapter details for GDGoC / GDSC, GDG, and WTM", () => {
    assert.deepEqual(
      resolveEcosystemDetailsForSubmit({
        ecosystem: "GDGoC / GDSC",
        chapter: "  GDGoC ITB  ",
        gdeSelected: [],
        gdeOtherEnabled: false,
        gdeOtherText: "",
      }),
      { valid: true, details: "GDGoC ITB" },
    );
    assert.deepEqual(
      resolveEcosystemDetailsForSubmit({
        ecosystem: "Women Techmakers Ambassador",
        chapter: "WTM Melbourne",
        gdeSelected: [],
        gdeOtherEnabled: false,
        gdeOtherText: "",
      }),
      { valid: true, details: "WTM Melbourne" },
    );
    assert.deepEqual(
      resolveEcosystemDetailsForSubmit({
        ecosystem: "GDG / GDGoC Organizer",
        chapter: "   ",
        gdeSelected: [],
        gdeOtherEnabled: false,
        gdeOtherText: "",
      }),
      { valid: true, details: null },
    );
  });

  test("requires at least one GDE expertise and non-empty text when Other is enabled", () => {
    assert.deepEqual(
      resolveEcosystemDetailsForSubmit({
        ecosystem: "GDE",
        chapter: "GDG Jakarta",
        gdeSelected: [],
        gdeOtherEnabled: false,
        gdeOtherText: "",
      }),
      { valid: false, error: "Please select at least one GDE expertise area." },
    );
    assert.deepEqual(
      resolveEcosystemDetailsForSubmit({
        ecosystem: "Google Developer Expert (GDE)",
        chapter: "",
        gdeSelected: ["Android"],
        gdeOtherEnabled: true,
        gdeOtherText: "   ",
      }),
      { valid: false, error: "Please specify your other GDE expertise area." },
    );
    assert.deepEqual(
      resolveEcosystemDetailsForSubmit({
        ecosystem: "Google Developer Expert (GDE)",
        chapter: "",
        gdeSelected: ["Android", "AI - Keras"],
        gdeOtherEnabled: true,
        gdeOtherText: "Google Maps Platform",
      }),
      { valid: true, details: "Android, AI - Keras, Google Maps Platform" },
    );
  });

  test("handles Googler flag and None choices", () => {
    assert.deepEqual(
      resolveEcosystemDetailsForSubmit({
        ecosystem: "Googler",
        chapter: "",
        gdeSelected: [],
        gdeOtherEnabled: false,
        gdeOtherText: "",
        googlerDetails: " Developer Relations ",
        includeGooglerDetails: true,
      }),
      { valid: true, details: "Developer Relations" },
    );
    assert.deepEqual(
      resolveEcosystemDetailsForSubmit({
        ecosystem: "Google Employee / Googler",
        chapter: "",
        gdeSelected: [],
        gdeOtherEnabled: false,
        gdeOtherText: "",
        googlerDetails: "Developer Relations",
        includeGooglerDetails: false,
      }),
      { valid: true, details: null },
    );
    assert.deepEqual(
      resolveEcosystemDetailsForSubmit({
        ecosystem: "None above",
        chapter: "GDG Jakarta",
        gdeSelected: ["Android"],
        gdeOtherEnabled: false,
        gdeOtherText: "",
      }),
      { valid: true, details: null },
    );
  });
});
