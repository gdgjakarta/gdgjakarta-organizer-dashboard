/**
 * Google Workspace SMTP relay budget for info@gdgjakarta.org is 10,000 unique recipients per rolling 24h
 * (and at most 100 recipients per transaction), shared between blasts and transactional mail. Batch actions
 * that loop over the single Send Email API fire one SMTP send per recipient back-to-back, so above the
 * threshold below they are offered the throttled Send Bulk Email API queue instead
 * (n8n "Send Bulk Email API" ingest + "Bulk Email Sender Worker").
 */
export const SINGLE_SEND_BULK_THRESHOLD = 50;

/** Above this size the dashboard stops offering the single-send path entirely, because the burst would burn
 * through the relay budget in one click and start returning 5.4.5 / 4.7.x throttling errors. */
export const SINGLE_SEND_MAX_RECIPIENTS = 300;

export const SMTP_DAILY_RECIPIENT_LIMIT = 10_000;

/** Recipients kept in reserve by the bulk worker for transactional mail (tickets, OTP, receipts). */
export const SMTP_TRANSACTIONAL_RESERVE = 1_000;

export function exceedsSingleSendLimit(recipientCount: number): boolean {
  return recipientCount > SINGLE_SEND_BULK_THRESHOLD;
}

/** True when the batch is too large to ever be sent one-by-one through the Send Email API. */
export function requiresBulkEmailApi(recipientCount: number): boolean {
  return recipientCount > SINGLE_SEND_MAX_RECIPIENTS;
}
