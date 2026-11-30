/**
 * Daily relay budget, mirrored from the sender worker (`Bulk Email Sender Worker`) and the two
 * read webhooks (`Bulk Email Status`, `Bulk Email Campaigns`).
 *
 * `info@gdgjakarta.org` may deliver 10,000 unique recipients per rolling 24h through the Google
 * Workspace SMTP relay, and that budget is shared with tickets, OTPs, receipts and speaker mail.
 * The worker therefore stops a blast at 9,000 recipients and keeps ~1,000 free for transactional
 * mail. Any campaign larger than one daily budget pauses at the cap and resumes by itself as the
 * 24-hour window slides forward — which looks like a frozen progress bar unless the UI says so.
 */

export type BulkEmailDailyBudget = {
  /** Blast recipients the worker is allowed per rolling 24h. */
  dailyCap: number;
  /** Recipients already sent inside the current rolling window. */
  sentLast24h: number;
  /** `dailyCap - sentLast24h`, floored at 0. */
  budgetRemaining: number;
  /** When the oldest logged batch leaves the window, i.e. when sending resumes. */
  nextBudgetReleaseAt: string | null;
};

type DailyBudgetInput = {
  dailyCap?: number | null;
  sentLast24h?: number | null;
  budgetRemaining?: number | null;
  nextBudgetReleaseAt?: string | null;
};

/** Normalises the webhook payload, returning null when the budget was not reported. */
export function toDailyBudget(input: DailyBudgetInput | null | undefined): BulkEmailDailyBudget | null {
  if (!input || typeof input.dailyCap !== "number" || !Number.isFinite(input.dailyCap) || input.dailyCap <= 0) {
    return null;
  }

  const sentLast24h = Number.isFinite(Number(input.sentLast24h)) ? Math.max(0, Number(input.sentLast24h)) : 0;
  const budgetRemaining =
    typeof input.budgetRemaining === "number" && Number.isFinite(input.budgetRemaining)
      ? Math.max(0, input.budgetRemaining)
      : Math.max(0, input.dailyCap - sentLast24h);

  return {
    dailyCap: input.dailyCap,
    sentLast24h,
    budgetRemaining,
    nextBudgetReleaseAt: input.nextBudgetReleaseAt ?? null,
  };
}

/** True when the rolling window is full, so the worker is skipping runs on purpose. */
export function isDailyCapReached(budget: BulkEmailDailyBudget | null): boolean {
  return budget !== null && budget.budgetRemaining <= 0;
}

/** Percentage of the rolling window already used, for the budget meter. */
export function dailyBudgetUsedPercent(budget: BulkEmailDailyBudget | null): number {
  if (!budget || budget.dailyCap <= 0) return 0;
  return Math.min(100, Math.round((budget.sentLast24h / budget.dailyCap) * 100));
}

/** How many more full daily budgets the remaining queue needs, at best. */
export function dailyBudgetsRemaining(queued: number, budget: BulkEmailDailyBudget | null): number | null {
  if (!budget || budget.dailyCap <= 0 || queued <= 0) return null;
  return Math.max(1, Math.ceil(queued / budget.dailyCap));
}
