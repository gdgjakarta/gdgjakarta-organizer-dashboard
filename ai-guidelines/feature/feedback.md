# Event Feedback Forms (Attendee & Speaker)

## Overview
Native, customizable **Attendee** and **Speaker** post-event feedback system on `gdgjakarta.com`, replacing manual Google Forms with automatic event-creation provisioning, QR sharing & stage Present Mode, configurable post-event email scheduling, and organizer analytics with deterministic + Gemini AI next-event insights.

## Routes & Components
- **Public Attendee Form**: `src/app/(external)/events/[eventId]/feedback/page.tsx` (`loading.tsx`)
- **Public Speaker Form**: `src/app/(external)/events/[eventId]/feedback/speaker/page.tsx` (`loading.tsx`)
- **Shared Public Form UI**: `src/app/(external)/events/[eventId]/feedback/_components/public-feedback-form.tsx`
- **Event Detail Tab & QR Controls**:
  - `src/app/(main)/dashboard/events/[eventId]/_components/feedback-tab.tsx`
  - `src/app/(main)/dashboard/events/[eventId]/_components/feedback-qr-dialog.tsx` (Present QR Mode)
  - `src/app/(main)/dashboard/events/[eventId]/_components/event-feedback-link-button.tsx` (Header Popover)
  - `src/app/(main)/dashboard/events/[eventId]/_components/sortable-question-card.tsx` (`linear_scale` & `rating_grid` builder)
- **Analytics Dashboard**: `src/app/(main)/dashboard/feedback/page.tsx`, `loading.tsx`, `_components/feedback-analytics-dashboard.tsx`, `_components/feedback-response-detail-dialog.tsx`

## Data Model, Security & Zero-PII Invariant
- **Firestore Collections**:
  - `event_feedback_configs/{eventId}`: `allow get: if true;` (public forms load via `getPublicFeedbackFormAction`, which strips `email_schedule` and `ai_insights`); `allow list, create, update, delete: if hasTeamAccess();`.
  - `event_feedback_responses/{responseId}`: `allow read: if hasTeamAccess();`, `allow update, delete: if isOrganizer();`, `allow create` validates schema bounds (`<= 20` keys, `answers <= 100` keys) and enforces the **zero-PII anonymity invariant**: `(!is_anonymous && contact_consent) || (!('respondent_name' in data) && !('respondent_email' in data))`.
- **Sanitization & Bounds**: `sanitizeFeedbackSubmissionPayload` (`src/lib/events/feedback-templates.ts`) strictly omits `respondent_name` and `respondent_email` keys (never `null`) unless `!is_anonymous && contact_consent === true`, and caps `answers` (`<= 100` keys, `<= 5000` chars/string).
- **Server Isolation**: Internal non-action helpers (`ensureEventFeedbackConfig`, `dispatchFeedbackEmailsForConfig`) live in `src/server/feedback-service.ts` (no `"use server"` directive), while `src/server/feedback-actions.ts` exposes only public form load/submit and organizer-gated actions.

## Templates, Auto-Init & Cron Scheduling
- **3 Built-in Templates** (`src/lib/events/feedback-templates.ts`): `standard_meetup`, `devfest_multitrack`, and `speaker_standard`, supporting `linear_scale` (1–5) and `rating_grid` (matrix) plus `syncEventSessionsToFeedbackQuestions`.
- **Auto-Initialization**: `createBevyEventAction` (`src/server/bevy-actions.ts`) non-fatally calls `ensureEventFeedbackConfig` so Attendee & Speaker forms, canonical URLs, and optional `gdgjakarta.org` short links are provisioned on event creation.
- **Post-Event Email Cron**: `POST /api/cron/feedback-emails` (`src/app/api/cron/feedback-emails/route.ts`) fails closed on `CRON_SECRET || N8N_WEBHOOK_API_KEY`, marks due configs `"sending"` before dispatching via the n8n bulk email webhook, and records `"sent"` / `"failed"`.
- **On-Demand AI Insights**: `generateFeedbackAiInsightsAction` calls `gemini-2.5-flash` using server-only `GEMINI_API_KEY` with a zero-PII prompt (`buildFeedbackAiPrompt`) and caches results in `event_feedback_configs/{eventId}.ai_insights`.
