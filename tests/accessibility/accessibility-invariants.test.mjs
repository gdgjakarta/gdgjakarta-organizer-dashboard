/**
 * Accessibility Schema & Helpers Invariants Test Suite
 *
 * Run:
 *   node --test tests/accessibility/accessibility-invariants.test.mjs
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
    const full = candidateBase.endsWith(ext)
      ? candidateBase
      : `${candidateBase}${ext}`;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return pathToFileURL(full).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const target = resolveTsFile(
        path.join(REPO_ROOT, "src", specifier.slice(2)),
      );
      if (target) return { url: target, shortCircuit: true };
    }
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file://")
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const target = resolveTsFile(path.resolve(parentDir, specifier));
      if (target) return { url: target, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const {
  ACCESSIBILITY_NEED_OPTIONS,
  validateAccessibilityInput,
  validateFeedbackAccessibilityInput,
  hasAccessibilityNeeds,
  formatAccessibilitySummary,
  stripAccessibilityFields,
} = await import("@/lib/accessibility/schema");

describe("accessibilitySchema & validateAccessibilityInput", () => {
  test("exposes all 6 accessibility need options", () => {
    assert.equal(ACCESSIBILITY_NEED_OPTIONS.length, 6);
    const values = ACCESSIBILITY_NEED_OPTIONS.map((o) => o.value);
    assert.deepEqual(values, [
      "wheelchair_access",
      "sign_language_interpreter",
      "visual_support",
      "quiet_sensory_space",
      "priority_seating",
      "other",
    ]);
  });

  test("rejects missing accessibility_status", () => {
    const res = validateAccessibilityInput({});
    assert.equal(res.success, false);
    assert.ok(res.error);
  });

  test("normalizes needs and notes when status is 'none' or 'prefer_not_to_say'", () => {
    const noneRes = validateAccessibilityInput({
      accessibility_status: "none",
      accessibility_needs: ["wheelchair_access"],
      accessibility_notes: "should be cleared",
    });
    assert.equal(noneRes.success, true);
    assert.deepEqual(noneRes.data, {
      accessibility_status: "none",
      accessibility_needs: [],
      accessibility_notes: "",
    });

    const pntsRes = validateAccessibilityInput({
      accessibility_status: "prefer_not_to_say",
      accessibility_needs: ["priority_seating"],
      accessibility_notes: "also cleared",
    });
    assert.equal(pntsRes.success, true);
    assert.deepEqual(pntsRes.data, {
      accessibility_status: "prefer_not_to_say",
      accessibility_needs: [],
      accessibility_notes: "",
    });
  });

  test("requires at least 1 need when status is 'yes'", () => {
    const res = validateAccessibilityInput({
      accessibility_status: "yes",
      accessibility_needs: [],
    });
    assert.equal(res.success, false);
  });

  test("deduplicates valid needs and trims notes when status is 'yes'", () => {
    const res = validateAccessibilityInput({
      accessibility_status: "yes",
      accessibility_needs: [
        "wheelchair_access",
        "wheelchair_access",
        "priority_seating",
      ],
      accessibility_notes: "  Front row near aisle please  ",
    });
    assert.equal(res.success, true);
    assert.deepEqual(res.data, {
      accessibility_status: "yes",
      accessibility_needs: ["wheelchair_access", "priority_seating"],
      accessibility_notes: "Front row near aisle please",
    });
  });

  test("requires non-empty trimmed notes when 'other' is selected", () => {
    const missingNotes = validateAccessibilityInput({
      accessibility_status: "yes",
      accessibility_needs: ["other"],
      accessibility_notes: "   ",
    });
    assert.equal(missingNotes.success, false);

    const validOther = validateAccessibilityInput({
      accessibility_status: "yes",
      accessibility_needs: ["other"],
      accessibility_notes: "Need dietary-safe quiet break area",
    });
    assert.equal(validOther.success, true);
    assert.equal(
      validOther.data.accessibility_notes,
      "Need dietary-safe quiet break area",
    );
  });

  test("rejects notes exceeding 500 characters", () => {
    const res = validateAccessibilityInput({
      accessibility_status: "yes",
      accessibility_needs: ["wheelchair_access"],
      accessibility_notes: "a".repeat(501),
    });
    assert.equal(res.success, false);
  });
});

describe("feedbackAccessibilitySchema & validateFeedbackAccessibilityInput", () => {
  test("accepts integer rating 1..5 and optional trimmed feedback", () => {
    const res = validateFeedbackAccessibilityInput({
      accessibility_rating: 5,
      accessibility_feedback: "  Great ramp access!  ",
    });
    assert.equal(res.success, true);
    assert.deepEqual(res.data, {
      accessibility_rating: 5,
      accessibility_feedback: "Great ramp access!",
    });
  });

  test("rejects non-integer, out-of-range rating, or >500 char feedback", () => {
    assert.equal(
      validateFeedbackAccessibilityInput({ accessibility_rating: 0 }).success,
      false,
    );
    assert.equal(
      validateFeedbackAccessibilityInput({ accessibility_rating: 6 }).success,
      false,
    );
    assert.equal(
      validateFeedbackAccessibilityInput({ accessibility_rating: 3.5 }).success,
      false,
    );
    assert.equal(
      validateFeedbackAccessibilityInput({
        accessibility_rating: 4,
        accessibility_feedback: "x".repeat(501),
      }).success,
      false,
    );
  });
});

describe("accessibility helper functions", () => {
  test("hasAccessibilityNeeds returns true only for status === 'yes'", () => {
    assert.equal(hasAccessibilityNeeds({ accessibility_status: "yes" }), true);
    assert.equal(
      hasAccessibilityNeeds({ accessibility_status: "none" }),
      false,
    );
    assert.equal(
      hasAccessibilityNeeds({ accessibility_status: "prefer_not_to_say" }),
      false,
    );
    assert.equal(hasAccessibilityNeeds(null), false);
  });

  test("formatAccessibilitySummary formats statuses, labels, and notes", () => {
    assert.equal(formatAccessibilitySummary(null), "Not specified");
    assert.equal(
      formatAccessibilitySummary({ accessibility_status: "none" }),
      "No accessibility needs",
    );
    assert.equal(
      formatAccessibilitySummary({
        accessibility_status: "yes",
        accessibility_needs: ["wheelchair_access"],
        accessibility_notes: "Ramp needed",
      }),
      "Wheelchair / step-free access — Ramp needed",
    );
  });

  test("stripAccessibilityFields removes all 5 accessibility keys without mutating input", () => {
    const original = {
      id: "reg-1",
      name: "Budi",
      accessibility_status: "yes",
      accessibility_needs: ["wheelchair_access"],
      accessibility_notes: "Front row",
      accessibility_rating: 5,
      accessibility_feedback: "Smooth",
    };
    const stripped = stripAccessibilityFields(original);
    assert.deepEqual(stripped, { id: "reg-1", name: "Budi" });
    assert.equal(original.accessibility_status, "yes");
  });
});
