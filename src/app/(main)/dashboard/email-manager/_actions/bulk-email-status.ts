"use server";

import { z } from "zod";

import { extractApiMessage } from "@/lib/utils";

import { type BulkEmailDailyBudget, toDailyBudget } from "../_lib/bulk-email-budget";

const campaignIdSchema = z.string().min(1).max(200);

export type BulkEmailFailure = {
  email: string;
  name: string;
  error: string;
};

export type BulkEmailCampaignStatus =
  | {
      found: true;
      campaignId: string;
      eventTitle: string;
      subject: string;
      status: string;
      totalRecipients: number;
      queued: number;
      sent: number;
      failed: number;
      completedAt: string | null;
      pausedUntil: string | null;
      lastError: string | null;
      failures: BulkEmailFailure[];
    }
  | { found: false };

export type BulkEmailStatusResult =
  | { success: true; status: BulkEmailCampaignStatus }
  | { success: false; error: string };

export type BulkEmailCampaignSummary = {
  campaignId: string;
  eventId: string;
  eventTitle: string;
  subject: string;
  audienceLabel: string;
  status: string;
  totalRecipients: number;
  createdAt: string | null;
  completedAt: string | null;
  pausedUntil: string | null;
  lastError: string | null;
};

export type BulkEmailRecipientStatus = "pending" | "sent" | "failed";

export type BulkEmailRecipientRow = {
  email: string;
  name: string;
  status: BulkEmailRecipientStatus | string;
  sentAt: string | null;
  error: string | null;
  attempts: number;
};

export type BulkEmailRecipientPage = {
  counts: Record<BulkEmailRecipientStatus, number>;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: BulkEmailRecipientRow[];
};

export type BulkEmailRecipientsQuery = {
  campaignId: string;
  status: BulkEmailRecipientStatus | "all";
  search: string;
  page: number;
  pageSize: number;
};

export type BulkEmailRecipientsResult =
  | { success: true; data: BulkEmailRecipientPage }
  | { success: false; error: string };

export type BulkEmailRetryResult = { success: true } | { success: false; error: string };

const recipientsQuerySchema = z.object({
  campaignId: campaignIdSchema,
  status: z.enum(["all", "pending", "sent", "failed"]),
  search: z.string().max(200),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(100),
});

export type BulkEmailCampaignListResult =
  | { success: true; campaigns: BulkEmailCampaignSummary[] }
  | { success: false; error: string };

export type BulkEmailBudgetResult = { success: true; budget: BulkEmailDailyBudget } | { success: false; error: string };

function resolveN8nWebhookBase(): string {
  return (process.env.N8N_WEBHOOK_BASE_URL ?? "https://n8n.gdgjakarta.com/webhook/api").trim().replace(/\/+$/, "");
}

function resolveN8nApiKey(): string {
  return (
    process.env.N8N_WEBHOOK_API_KEY ||
    process.env.EVENT_REGISTRATION_WEBHOOK_API_KEY ||
    process.env.N8N_AUTH_SECRET ||
    ""
  );
}

export async function fetchBulkEmailRecipientsAction(
  query: BulkEmailRecipientsQuery,
): Promise<BulkEmailRecipientsResult> {
  const parsed = recipientsQuerySchema.safeParse(query);
  if (!parsed.success) {
    return { success: false, error: "Invalid recipient query." };
  }

  const params = new URLSearchParams({
    campaignId: parsed.data.campaignId,
    status: parsed.data.status,
    search: parsed.data.search.trim(),
    page: String(parsed.data.page),
    pageSize: String(parsed.data.pageSize),
  });
  const url = `${resolveN8nWebhookBase()}/bulk-email-recipients?${params.toString()}`;

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": "GDG-Jakarta-Dashboard/1.0",
        ...(resolveN8nApiKey() ? { "x-api-key": resolveN8nApiKey() } : {}),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });

    const text = await response.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      // not JSON
    }

    if (!response.ok || !json || typeof json !== "object") {
      return { success: false, error: extractApiMessage(json ?? text, `Recipient list returned ${response.status}.`) };
    }

    return { success: true, data: json as BulkEmailRecipientPage };
  } catch (error) {
    console.error("[fetchBulkEmailRecipientsAction] Exception:", error);
    return { success: false, error: extractApiMessage(error, "Could not load recipients.") };
  }
}

export async function retryBulkEmailCampaignAction(campaignId: string): Promise<BulkEmailRetryResult> {
  const parsed = campaignIdSchema.safeParse(campaignId);
  if (!parsed.success) {
    return { success: false, error: "A valid campaign ID is required." };
  }

  const url = `${resolveN8nWebhookBase()}/bulk-email-retry`;
  const apiKey = resolveN8nApiKey();

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "GDG-Jakarta-Dashboard/1.0",
        ...(apiKey ? { "x-api-key": apiKey } : {}),
      },
      body: JSON.stringify({ campaignId: parsed.data }),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });

    const text = await response.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      // not JSON
    }

    if (!response.ok) {
      return { success: false, error: extractApiMessage(json ?? text, `Retry service returned ${response.status}.`) };
    }

    return { success: true };
  } catch (error) {
    console.error("[retryBulkEmailCampaignAction] Exception:", error);
    return { success: false, error: extractApiMessage(error, "Could not queue the retry.") };
  }
}

/**
 * Clears the campaign's Bevy event binding without touching its content or queue state.
 * Only `[[EventId]]` tokens derive from the event, so pending recipients keep their email body.
 */
export async function unbindBulkEmailCampaignEventAction(campaignId: string): Promise<BulkEmailRetryResult> {
  const parsed = campaignIdSchema.safeParse(campaignId);
  if (!parsed.success) {
    return { success: false, error: "A valid campaign ID is required." };
  }

  const url = `${resolveN8nWebhookBase()}/bulk-email-unbind-event`;
  const apiKey = resolveN8nApiKey();

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "GDG-Jakarta-Dashboard/1.0",
        ...(apiKey ? { "x-api-key": apiKey } : {}),
      },
      body: JSON.stringify({ campaignId: parsed.data }),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });

    const text = await response.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      // not JSON
    }

    if (!response.ok) {
      return {
        success: false,
        error: extractApiMessage(json ?? text, `Unbind service returned ${response.status}.`),
      };
    }

    return { success: true };
  } catch (error) {
    console.error("[unbindBulkEmailCampaignEventAction] Exception:", error);
    return { success: false, error: extractApiMessage(error, "Could not detach the event.") };
  }
}

export async function fetchBulkEmailCampaignListAction(): Promise<BulkEmailCampaignListResult> {
  const url = `${resolveN8nWebhookBase()}/bulk-email-campaigns`;
  const apiKey = resolveN8nApiKey();

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": "GDG-Jakarta-Dashboard/1.0",
        ...(apiKey ? { "x-api-key": apiKey } : {}),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });

    const text = await response.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      // not JSON
    }

    if (
      !response.ok ||
      !json ||
      typeof json !== "object" ||
      !Array.isArray((json as { campaigns?: unknown }).campaigns)
    ) {
      return {
        success: false,
        error: extractApiMessage(json ?? text, `Campaign list service returned ${response.status}.`),
      };
    }

    return { success: true, campaigns: (json as { campaigns: BulkEmailCampaignSummary[] }).campaigns };
  } catch (error) {
    console.error("[fetchBulkEmailCampaignListAction] Exception:", error);
    return { success: false, error: extractApiMessage(error, "Could not load campaigns.") };
  }
}

/**
 * Rolling 24h relay usage, read from the dedicated `Bulk Email Budget` webhook.
 *
 * It lives on its own endpoint because the campaign status webhook already returns every recipient row
 * of the campaign (17k+ for a chapter blast); adding the send-log read there pushed that execution
 * into out-of-memory crashes. This call reads only the small send log.
 */
export async function fetchBulkEmailBudgetAction(): Promise<BulkEmailBudgetResult> {
  const url = `${resolveN8nWebhookBase()}/bulk-email-budget`;
  const apiKey = resolveN8nApiKey();

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": "GDG-Jakarta-Dashboard/1.0",
        ...(apiKey ? { "x-api-key": apiKey } : {}),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });

    const text = await response.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      // not JSON
    }

    if (!response.ok || !json || typeof json !== "object") {
      return { success: false, error: extractApiMessage(json ?? text, `Budget service returned ${response.status}.`) };
    }

    const budget = toDailyBudget(json as Record<string, unknown>);
    if (!budget) {
      return { success: false, error: "The budget service did not report a daily cap." };
    }
    return { success: true, budget };
  } catch (error) {
    console.error("[fetchBulkEmailBudgetAction] Exception:", error);
    return { success: false, error: extractApiMessage(error, "Could not load the daily relay budget.") };
  }
}

export async function fetchBulkEmailCampaignStatusAction(campaignId: string): Promise<BulkEmailStatusResult> {
  const parsed = campaignIdSchema.safeParse(campaignId);
  if (!parsed.success) {
    return { success: false, error: "A valid campaign ID is required." };
  }

  const base = (process.env.N8N_WEBHOOK_BASE_URL ?? "https://n8n.gdgjakarta.com/webhook/api")
    .trim()
    .replace(/\/+$/, "");
  const url = `${base}/bulk-email-status?campaignId=${encodeURIComponent(parsed.data)}`;
  const apiKey =
    process.env.N8N_WEBHOOK_API_KEY ||
    process.env.EVENT_REGISTRATION_WEBHOOK_API_KEY ||
    process.env.N8N_AUTH_SECRET ||
    "";

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": "GDG-Jakarta-Dashboard/1.0",
        ...(apiKey ? { "x-api-key": apiKey } : {}),
      },
      cache: "no-store",
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const text = await response.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      // not JSON
    }

    if (!response.ok || !json || typeof json !== "object") {
      return {
        success: false,
        error: extractApiMessage(json ?? text, `Campaign status service returned ${response.status}.`),
      };
    }

    // The status webhook carries only campaign and recipient state; the daily budget comes from
    // `fetchBulkEmailBudgetAction`.
    return { success: true, status: json as BulkEmailCampaignStatus };
  } catch (error) {
    console.error("[fetchBulkEmailCampaignStatusAction] Exception:", error);
    return { success: false, error: extractApiMessage(error, "Could not load campaign progress.") };
  }
}
