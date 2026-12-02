# Bulk Email Feature — Throttled Queue & Single-Send Guard

Everything the dashboard sends goes out as `info@gdgjakarta.org` through the Google Workspace SMTP relay, whose
budget is **10,000 unique recipients per rolling 24 hours** (and at most 100 recipients per transaction). Blasts,
tickets, receipts, OTP codes, and speaker mail all share that budget, so a single large batch could silently starve
transactional mail for the rest of the day.

This feature has two halves:

1. **A throttled send path** (n8n `Send Bulk Email API` ingest + `Bulk Email Sender Worker`) for anything above a
   handful of recipients.
2. **A guard** in every dashboard batch action that would otherwise loop over the single Send Email API, so the
   organizer chooses the queue *before* the first message goes out.

---

## 1. Rate-limit constants — `src/lib/email-rate-limit.ts`

| Export | Value | Meaning |
|---|---|---|
| `SINGLE_SEND_BULK_THRESHOLD` | `50` | Above this recipient count a batch action must ask before sending one-by-one. |
| `SINGLE_SEND_MAX_RECIPIENTS` | `300` | Above this the single-send path is refused entirely; only the bulk queue is offered. |
| `SMTP_DAILY_RECIPIENT_LIMIT` | `10_000` | Google Workspace relay budget per rolling 24h. |
| `SMTP_TRANSACTIONAL_RESERVE` | `1_000` | Recipients the worker leaves free for transactional mail. |

Helpers: `exceedsSingleSendLimit(n)` and `requiresBulkEmailApi(n)`.

---

## 2. Send paths

### Single Send Email API (transactional, one recipient)

- `sendEmailWebhookAction` → n8n `Send Email API` (`zVX1KbeOSai9ceum`).
- `sendQuickEmail` (`src/app/(main)/dashboard/email-manager/_actions/send-quick-email.ts`) renders event tokens
  once and sends to a single recipient. `eventId` is **optional** here — a quick email does not need a bound event,
  because the single path never reads event data: missing `[[EventName]]` / `[[EventDate]]` placeholders fall back to
  "GDG Jakarta Event" / "DATE TBD", and the confirm dialog labels an unbound send "No event bound". Keep the field
  optional (`z.string().optional().default("")`); requiring it blocks the composer's "No event" mode.

### Send Bulk Email API (queued, many recipients)

- Entry point: `sendEmailBlast` (`src/app/(main)/dashboard/email-manager/_actions/send-email-blast.ts`) →
  `POST /webhook/api/send-bulk-email` (n8n `a4KjxFIayiWXJtok`).
- Ingest validates and deduplicates the address list, writes one `queued` row into the `bulk_email_campaigns`
  Data Table and one `pending` row per recipient into `bulk_email_recipients`, then responds immediately with
  `{ campaignId, totalRecipients, duplicatesRemoved, estimatedDays }`.
- Worker `DN8u2fdGriBSUTUM` runs every 15 minutes, picks the oldest `queued` campaign, and sends it in batches of
  10 with a 5-second wait, at most 200 recipients per run.
- A rolling 24h cap of 9,000 recipients is tracked in `bulk_email_send_log` (`DAILY_CAP`), keeping ~1,000/day for
  transactional mail. `bulk_email_worker_state` holds the run lock and the pause timestamp.
- Quota replies from the relay (`5.4.5`, `4.7.x`, `421`, `454`, rate/sending-limit wording) leave the recipient row
  `pending` and pause the worker for 3 hours; any other error marks the row `failed`.
- `appendAttribution` is off, so no n8n footer is added to the mail.

### Per-recipient personalisation

The worker receives the rendered subject/HTML (already containing event-level tokens) plus one row object per
recipient. It replaces `[[Key]]` **exactly** (case-sensitive, no surrounding whitespace) in both subject and body
using the row fields. Recipient rows therefore contain:

- `name`, `email`, `firstName`, `lastName`, `ticketType`, `status` (worker aliases), and
- any extra string key from the dashboard, which is exposed to the worker as `[[Key]]`.

`send-email-blast.ts` keeps those extras via a `catchall(z.string())` zod schema and a
`BulkEmailRecipient` type: extra keys must be **strings**. Booleans and numbers have to be stringified before the
call (for example `isCheckedIn: String(reg.isChecked_in ?? false)`).

Helpers that already do the token plumbing:

- `queueQuickEmailBulk()` in `send-quick-email.ts` — same template, many recipients, `customAttendeePlaceholders`
  become `[[VenueTicketUrl]]`, `[[TicketCode]]`, and so on.
- `queueAttendeeNoticeBlastAction()` in `src/server/email-template-actions.ts` — rejection / waitlist /
  cancellation / interest-reminder notices.

### The sentinel round-trip (important)

Notice templates are rendered **once per template-key group**, not per recipient. Recipient-specific values inside
the template would otherwise be frozen at the first attendee's data. To avoid that, the render step substitutes
sentinel strings (`__GDG_BULK_*_7c41__`) for name, email, invoice number, paid amount, session name, and
cancellation reason, and after rendering the sentinels are swapped back to `[[Name]]`, `[[Email]]`,
`[[InvoiceNumber]]`, `[[PaidAmount]]`, `[[SessionName]]`, `[[CancellationReason]]`. Never render a notice per
recipient for bulk sends; extend the sentinel list instead.

Recipients are grouped by `resolveNoticeTemplateKey()` because one batch can mix attendees who need different
templates (paid vs free rejection, for example). Each group becomes its own campaign, and the action returns
`campaignIds`, `queuedRecipients`, and `templateKeys`.

---

## 3. The guard — `BulkEmailSwitchDialog`

`src/app/(main)/dashboard/_components/bulk-email-switch-dialog.tsx` is the shared confirmation dialog. It explains
the relay budget, then offers:

- **Cancel** — nothing is sent or changed.
- **Send individually** — the original one-by-one path; disabled above `SINGLE_SEND_MAX_RECIPIENTS`.
- **Use Bulk Email API** — the throttled queue.

Pass `bulkUnavailableReason` for batches that have no queueable equivalent (regenerated payment links, whose URLs
are unique per recipient). In that mode the dialog becomes warn-only: the bulk button disappears and the single
action is a confirm-to-proceed.

Side effects stay explicit through the `bulkNote` prop, because status changes and deletions still happen in the
dashboard immediately — only the email is queued.

### Guarded batch actions

| Surface | Handler | Guard behaviour |
|---|---|---|
| Registrants → Reject | `handleBatchReject` | Guard above 50; bulk path queues the regret email, then applies status per registrant. |
| Registrants → Waitlist | `handleBatchWaitlist` | Guard above 50; bulk path queues the waitlist notice, then updates status. |
| Registrants → Resend interest email | `handleBatchResendInterestEmail` | Guard above 50; bulk path queues the reminder instead of looping. |
| Registrants → Cancel | `handleBatchCancel` | Guard above 50 *after* the reason is collected; bulk path queues the cancellation notice, then runs `deleteEventRegistrationAction` per registrant. |
| Registrants → Venue Tickets | `handleSendVenueTicketsBulk` (via `VenueTicketDriveDialog`) | Guard above 50; bulk path still grants Drive reader permission per recipient, then queues the templated Venue Ticket email through `queueQuickEmailBulk`. |
| Registrants → Regenerate payment links | `handleBatchGenerate` (`resend-payment-link-dialog.tsx`) | Warn-only above 50 when "Send Payment Link Email" is on: each link is unique, so the queue cannot be used. Suggests turning the email off or splitting the batch. |

`BulkEmailSwitchDialog` is rendered once per surface with a `bulkEmailGuard` state object
(`{ kind, count, reason? }`) that records what the organizer was confirming, so the chosen path replays the exact
same action with `{ bulkEmail: true }` or `{ force: true }`.

**Not guarded on purpose:** batch approve. It registers attendees through the Bevy `Add Bevy Attendee` webhook,
which needs a Bevy attendee code per person and cannot be replayed from a queue; ticket mail there is
transactional and counted against the reserve.

---

## 4. Adding a new bulk email surface

1. If the email is a notice template, add/extend a `kind` in `queueAttendeeNoticeBlastAction` instead of writing a
   new renderer, and extend the sentinel list if a new per-recipient value is needed.
2. If it is a free-form quick email, use `queueQuickEmailBulk` and pass per-recipient values in
   `customAttendeePlaceholders` (all strings, exact `[[Key]]` casing).
3. In the UI, add a `bulkEmailGuard` state, call `exceedsSingleSendLimit(count)` before the loop, and render
   `BulkEmailSwitchDialog`.
4. Keep non-email side effects outside the queue decision: apply statuses/deletions synchronously and note that in
   `bulkNote`.
5. Verify with `npm run check` (Biome + TypeScript) and add the new surface to the table above.

---

## 5. Operational notes

- Campaign progress is read from n8n on demand through three published webhooks: `Bulk Email Status`
  (`ogzESzkwyNXIAiwn`, `/api/bulk-email-status`), `Bulk Email Campaigns` (`NvsCUXP18AREZU3J`,
  `/api/bulk-email-campaigns`), and `Bulk Email Recipients` (`4XYv8LeGIoPi18fi`, `/api/bulk-email-recipients`).
  `bulk-email-campaign-progress.tsx` polls the status every 30s **only while** a campaign is `queued` or `sending`;
  completed campaigns are read once. The dashboard never reads the Data Tables directly.
- **Daily budget in the UI.** A campaign larger than one daily budget pauses at 9,000 with the progress bar frozen,
  which used to look like a stuck worker. The budget comes from its own tiny workflow, `Bulk Email Budget`
  (`TCD0sC2j8VHDro8I`, `/api/bulk-email-budget`), which reads only `bulk_email_send_log` over the same rolling 24h
  window the worker gates on and returns `dailyCap`, `sentLast24h`, `budgetRemaining`, `nextBudgetReleaseAt`, and
  `windowHours`. `nextBudgetReleaseAt` is the oldest logged `run_at` + 24h, i.e. the moment the first slots free up.
  `src/app/(main)/dashboard/email-manager/_lib/bulk-email-budget.ts` normalises the payload
  (`toDailyBudget`, `isDailyCapReached`, `dailyBudgetUsedPercent`, `dailyBudgetsRemaining`), and
  `fetchBulkEmailBudgetAction` (`_actions/bulk-email-status.ts`) is called alongside the campaign read by both the
  progress panel and the campaign list. When the cap is reached and the campaign is still active, the panel swaps
  the spinning "Sending" badge for an amber **Daily cap reached**, shows a "Daily relay budget (rolling 24h)" meter,
  and explains the pause, the resume time, and how many more daily budgets the queue needs; the campaign list shows
  the same badge plus a shared budget meter in its footer. This is presentation only — nothing is retried or sped
  up, and the worker still resumes by itself. The budget read is decorative: if it fails the panel still renders,
  just without the cap explanation.
- **Never add the send-log read to `Bulk Email Status`.** It was tried: that workflow already pulls every recipient
  row of the campaign (17k+ for a chapter blast) and adding a second full-table read crashed the execution with
  `Workflow did not finish, possible out-of-memory issue`, returning Cloudflare 502s at the edge for every caller.
  Keep heavy per-campaign reads and the small cross-campaign log read in separate workflows.
- Retry is `Bulk Email Retry` (`tuRrdRjIChsbEVRS`, `/api/bulk-email-retry`). It resets failed recipients to
  `pending` and the campaign to `queued`, then refuses (409) anything that is not `completed`. It sends nothing
  itself — the throttled worker does the sending under the daily cap. The dashboard button is **Retry failed (n)**
  in the progress panel footer, next to Detach event: it calls `retryBulkEmailCampaignAction`, only renders while
  `status === "completed" && failed > 0`, asks for confirmation, and hides itself optimistically after success
  (also restarting the 30s poll via the `isPolling` state, since the campaign is `queued` again). The campaign list
  has no equivalent button: its `Bulk Email Campaigns` summary endpoint carries no failed count.
  - **`completed_at` must be `null`, never `""`.** Data Tables validate column types, so writing an empty string
    into the `date` column failed the run with `DataTableValidationError: value '' does not match column type
    'date'`. `Queue Campaign Again` maps `completed_at: "={{ null }}"` and also clears `last_error` so the retried
    run does not keep yesterday's quota message.
  - **`Reset Failed Recipients` has `alwaysOutputData`.** When zero rows match (a retry of a campaign that has no
    failures left, or a second click after the reset already ran), the update node emits no items and the chain
    silently stops before `Queue Campaign Again`, leaving the campaign `completed` with pending rows. The setting
    keeps that branch alive.
  - **`paused_until` is never cleared by the worker**, so the dashboard only treats a pause as active while the
    timestamp is still in the future (`pauseExpiresAt > Date.now()`) in both the progress panel and the campaign
    list. A stale pause otherwise reads as an active quota pause forever.
- Event unbinding is `Bulk Email Unbind Event` (`wX1GaADd7lBgGpwo`, `/api/bulk-email-unbind-event`, POST
  `{ campaignId }`). It clears `event_id` on the campaign row and returns 404 for an unknown campaign. Content and
  queue state are untouched: only the `[[EventId]]` token renders empty for recipients not yet sent, because the
  worker's `Render Email Template` reads `event_title`, `event_id`, and `header_url` per batch. `[[EventName]]` comes
  from `event_title`, so the visible email body does not change. The dashboard button lives in the progress panel
  footer and hides once `event_id` is empty.
- A no-event campaign is **labelled by its subject** in both `bulk-email-campaign-list.tsx` (`campaignDisplayTitle`)
  and `bulk-email-campaign-progress.tsx` (title falls back to `campaign.subject` when `eventId` is empty). This is a
  display rule only: `event_title` is deliberately left untouched on detach, because the worker renders
  `[[EventName]]` from it and rewriting it mid-send would change the body for recipients not yet sent.
- Sending a campaign with no event is supported: `eventId` is optional end to end, chapter-wide segments
  (`chapter_members`, `chapter_members_never_registered`, `event_chapter_teams`) resolve without one, and the
  ingest falls back to the email subject as `event_title` so the campaign still has a readable label.
- There is no MCP tool to delete Data Table rows; clean up test rows with a temporary workflow that uses
  `deleteRows`.
- n8n credentials: SMTP `vXvzJ712DNsZfnX8`, header auth `OhKNMRKIAMZomRhC`.
- Do not lower the worker's 3-hour pause on quota errors — the relay budget is daily, so retrying sooner only
  burns more of it.

### Failure notifications (shared error workflow)

`GDG Jakarta Shared Error Workflow` (`RmrmdKQSSJoSERDG`) is the single error handler for both the ingest
(`a4KjxFIayiWXJtok`) and the worker (`DN8u2fdGriBSUTUM`), linked through `settings.errorWorkflow` on each — not
through an Error Trigger node inside the bulk workflows. It runs `On Workflow Error` → `Set Error Details` →
`Alert by Relay Email` and mails `info@gdgjakarta.org` the workflow name, execution link, failed node, error text,
and WIB timestamp.

- Change the recipient or wording in that one workflow; the bulk workflows need no edit.
- The relay alert is the only channel: the previous Gmail API branch was removed because its OAuth credential's
  Google Cloud project was deleted (`Project #928482485288 has been deleted`), and a failing channel made the error
  workflow itself end in `error`. Keep notification branches to credentials that are known good, and prefer the
  SMTP relay that the blasts already use.
- Test any change by pointing a throwaway published workflow at it, firing it, and checking the error workflow's
  own execution status is `success` (a self-test that ends in `error` means the notification branch is broken).
- The worker also surfaces problems per recipient in `bulk_email_recipients.status` / `error`, so the alert is for
  workflow-level failures; quota pauses are expected and are not reported as errors.
