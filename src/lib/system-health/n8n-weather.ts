import type { N8nExecutionHealth, N8nWeatherCondition } from "./types";

export interface N8nExecutionSummary {
  id: string | number;
  finished?: boolean;
  mode?: string;
  status?: string;
  startedAt?: string;
  stoppedAt?: string;
  workflowId?: string;
}

const MAX_RECENT_EXECUTIONS = 50;

function toExecutionsUrl(n8nPublicUrl: string): string {
  return `${n8nPublicUrl.replace(/\/+$/, "")}/home/executions`;
}

function parseStartedAtMs(startedAt?: string): number {
  if (!startedAt) return 0;
  const parsed = Date.parse(startedAt);
  return Number.isFinite(parsed) ? parsed : 0;
}

function isSucceeded(execution: N8nExecutionSummary): boolean {
  return execution.status === "success" || (!execution.status && execution.finished === true);
}

function isFailed(execution: N8nExecutionSummary): boolean {
  return execution.status === "error" || execution.status === "crashed";
}

/**
 * Builds the fallback n8n health payload when N8N_API_KEY is not configured.
 */
export function buildUnconfiguredN8nHealth(n8nPublicUrl: string, checkedAt: string): N8nExecutionHealth {
  return {
    configured: false,
    reachable: false,
    weather: "unconfigured",
    label: "Unconfigured",
    reason: "N8N_API_KEY is not configured on the server",
    sampleSize: 0,
    completedCount: 0,
    successRate: null,
    counts: {
      succeeded: 0,
      failed: 0,
      running: 0,
      waiting: 0,
    },
    consecutiveFailures: 0,
    executionsUrl: toExecutionsUrl(n8nPublicUrl),
    checkedAt,
  };
}

/**
 * Builds the n8n health payload when the n8n executions API cannot be reached.
 */
export function buildUnreachableN8nHealth(n8nPublicUrl: string, checkedAt: string, error: string): N8nExecutionHealth {
  const cleanError = error.trim() || "Unable to reach n8n executions API";
  return {
    configured: true,
    reachable: false,
    weather: "cloudy",
    label: "Unreachable",
    reason: cleanError,
    sampleSize: 0,
    completedCount: 0,
    successRate: null,
    counts: {
      succeeded: 0,
      failed: 0,
      running: 0,
      waiting: 0,
    },
    consecutiveFailures: 0,
    executionsUrl: toExecutionsUrl(n8nPublicUrl),
    checkedAt,
    error: cleanError,
  };
}

/**
 * Evaluates recent non-manual n8n executions into a weather health summary.
 */
export function evaluateN8nExecutionHealth(
  executions: N8nExecutionSummary[],
  n8nPublicUrl: string,
  checkedAt: string,
): N8nExecutionHealth {
  const recent = executions
    .filter((item) => item.mode !== "manual")
    .sort((a, b) => parseStartedAtMs(b.startedAt) - parseStartedAtMs(a.startedAt))
    .slice(0, MAX_RECENT_EXECUTIONS);

  let succeeded = 0;
  let failed = 0;
  let running = 0;
  let waiting = 0;

  for (const item of recent) {
    if (isSucceeded(item)) {
      succeeded += 1;
    } else if (isFailed(item)) {
      failed += 1;
    } else if (item.status === "running" || item.status === "new") {
      running += 1;
    } else if (item.status === "waiting") {
      waiting += 1;
    }
  }

  let consecutiveFailures = 0;
  for (const item of recent) {
    if (isFailed(item)) {
      consecutiveFailures += 1;
    } else if (isSucceeded(item)) {
      break;
    }
  }

  const completedCount = succeeded + failed;
  const successRate = completedCount > 0 ? Math.round((succeeded / completedCount) * 100) : 100;

  let weather: N8nWeatherCondition;
  let label: string;
  let reason: string;

  if (completedCount === 0) {
    weather = "bright";
    label = "Bright · Idle";
    reason = "No completed production executions in recent window";
  } else if (consecutiveFailures >= 3 || successRate < 75) {
    weather = "rainy";
    label = "Rainy";
    reason =
      consecutiveFailures >= 3
        ? `${consecutiveFailures} consecutive latest failures (${successRate}% success across ${completedCount} completed runs)`
        : `${successRate}% success rate across ${completedCount} completed runs (${failed} failed)`;
  } else if (successRate < 95) {
    weather = "cloudy";
    label = "Cloudy";
    reason = `${successRate}% success rate across ${completedCount} completed runs (${failed} failed)`;
  } else {
    weather = "bright";
    label = "Bright";
    reason = `${successRate}% success rate across ${completedCount} completed runs`;
  }

  return {
    configured: true,
    reachable: true,
    weather,
    label,
    reason,
    sampleSize: recent.length,
    completedCount,
    successRate,
    counts: {
      succeeded,
      failed,
      running,
      waiting,
    },
    consecutiveFailures,
    executionsUrl: toExecutionsUrl(n8nPublicUrl),
    checkedAt,
  };
}
