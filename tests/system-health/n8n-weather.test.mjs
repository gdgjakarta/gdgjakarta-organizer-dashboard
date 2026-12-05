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

const { buildUnconfiguredN8nHealth, buildUnreachableN8nHealth, evaluateN8nExecutionHealth } = await import(
  "@/lib/system-health/n8n-weather"
);

const N8N_URL = "https://n8n.gdgjakarta.com/";
const CHECKED_AT = "2026-12-05T08:00:00.000Z";

function makeExecutions(count, status, startMinuteOffset = 0, mode = "webhook") {
  return Array.from({ length: count }, (_, idx) => {
    const minute = startMinuteOffset + idx;
    const ts = new Date(Date.UTC(2026, 11, 5, 0, minute, 0)).toISOString();
    return {
      id: `${status}-${mode}-${minute}`,
      mode,
      status,
      finished: status === "success" || status === "error" || status === "crashed",
      startedAt: ts,
    };
  });
}

describe("n8n Execution Weather Health", () => {
  test("excludes manual runs, sorts descending by startedAt, and caps at 50 runs", () => {
    const olderErrors = makeExecutions(10, "error", 0);
    const newerSuccesses = makeExecutions(50, "success", 20);
    const manualErrors = makeExecutions(5, "error", 100, "manual");

    const result = evaluateN8nExecutionHealth(
      [...olderErrors, ...manualErrors, ...newerSuccesses],
      N8N_URL,
      CHECKED_AT,
    );

    assert.equal(result.configured, true);
    assert.equal(result.reachable, true);
    assert.equal(result.sampleSize, 50);
    assert.equal(result.completedCount, 50);
    assert.equal(result.counts.succeeded, 50);
    assert.equal(result.counts.failed, 0);
    assert.equal(result.successRate, 100);
    assert.equal(result.weather, "bright");
    assert.equal(result.executionsUrl, "https://n8n.gdgjakarta.com/home/executions");
  });

  test("returns Bright · Idle when 0 completed executions exist", () => {
    const running = makeExecutions(2, "running", 10);
    const waiting = makeExecutions(1, "waiting", 20);

    const result = evaluateN8nExecutionHealth([...running, ...waiting], N8N_URL, CHECKED_AT);

    assert.equal(result.weather, "bright");
    assert.equal(result.label, "Bright · Idle");
    assert.equal(result.reason, "No completed production executions in recent window");
    assert.equal(result.completedCount, 0);
    assert.equal(result.successRate, 100);
    assert.deepEqual(result.counts, { succeeded: 0, failed: 0, running: 2, waiting: 1 });
  });

  test("classifies >=95% success rate as Bright", () => {
    const successes = makeExecutions(19, "success", 10);
    const failed = makeExecutions(1, "error", 0);

    const result = evaluateN8nExecutionHealth([...successes, ...failed], N8N_URL, CHECKED_AT);

    assert.equal(result.weather, "bright");
    assert.equal(result.label, "Bright");
    assert.equal(result.successRate, 95);
    assert.equal(result.consecutiveFailures, 0);
  });

  test("classifies 75-94% success rate as Cloudy", () => {
    const successes = makeExecutions(18, "success", 10);
    const failed = makeExecutions(2, "error", 0);

    const result = evaluateN8nExecutionHealth([...successes, ...failed], N8N_URL, CHECKED_AT);

    assert.equal(result.weather, "cloudy");
    assert.equal(result.label, "Cloudy");
    assert.equal(result.successRate, 90);
  });

  test("classifies <75% success rate as Rainy", () => {
    const successes = makeExecutions(7, "success", 10);
    const failed = makeExecutions(3, "crashed", 0);

    const result = evaluateN8nExecutionHealth([...successes, ...failed], N8N_URL, CHECKED_AT);

    assert.equal(result.weather, "rainy");
    assert.equal(result.label, "Rainy");
    assert.equal(result.successRate, 70);
  });

  test("classifies 3 consecutive latest failures as Rainy even when success rate is >=75% (94%)", () => {
    const olderSuccesses = makeExecutions(47, "success", 0);
    const latestFailures = makeExecutions(3, "error", 60);

    const result = evaluateN8nExecutionHealth([...olderSuccesses, ...latestFailures], N8N_URL, CHECKED_AT);

    assert.equal(result.completedCount, 50);
    assert.equal(result.successRate, 94);
    assert.equal(result.consecutiveFailures, 3);
    assert.equal(result.weather, "rainy");
    assert.equal(result.label, "Rainy");
  });

  test("buildUnconfiguredN8nHealth returns unconfigured state", () => {
    const result = buildUnconfiguredN8nHealth(N8N_URL, CHECKED_AT);

    assert.equal(result.configured, false);
    assert.equal(result.reachable, false);
    assert.equal(result.weather, "unconfigured");
    assert.equal(result.label, "Unconfigured");
    assert.equal(result.successRate, null);
    assert.equal(result.executionsUrl, "https://n8n.gdgjakarta.com/home/executions");
    assert.equal(result.checkedAt, CHECKED_AT);
  });

  test("buildUnreachableN8nHealth returns unreachable state with error", () => {
    const result = buildUnreachableN8nHealth(N8N_URL, CHECKED_AT, "HTTP 502 error page");

    assert.equal(result.configured, true);
    assert.equal(result.reachable, false);
    assert.equal(result.weather, "cloudy");
    assert.equal(result.label, "Unreachable");
    assert.equal(result.successRate, null);
    assert.equal(result.error, "HTTP 502 error page");
    assert.equal(result.executionsUrl, "https://n8n.gdgjakarta.com/home/executions");
    assert.equal(result.checkedAt, CHECKED_AT);
  });
});
