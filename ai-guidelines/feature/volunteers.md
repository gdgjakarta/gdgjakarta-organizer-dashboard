# Volunteer Application & AI-Assisted Curation Feature Guide

The **Volunteer Application & AI-Assisted Curation** feature provides an integrated, event-bound volunteer recruitment, organizer curation, and Gemini AI evaluation workflow for **GDG Jakarta** events on `gdgjakarta.com`.

## 1. Routes & Key Modules

| Surface | Route / File | Access |
|---|---|---|
| **Public Event Volunteer Card** | `src/app/(external)/events/[eventId]/_components/public-event-volunteer-card.tsx` | Public read when `volunteer_config.enabled` is true; shows status badge, open role chips, deadline, and dynamic CTA |
| **Public Volunteer Landing & Form** | `src/app/(external)/events/[eventId]/volunteer/page.tsx` (`?invite=<token>`) | Public read; Google Sign-In required to submit, edit, or withdraw |
| **Member "Volunteer Applications"** | `src/app/(main)/dashboard/member/my-events/_components/my-volunteer-applications-list.tsx` (`#volunteers`) | Authenticated member (`applicant_uid == uid`) |
| **Organizer Volunteers Tab** | `src/app/(main)/dashboard/events/[eventId]/_components/volunteers/` (`#volunteers`) | Strictly `isOrganizer` (`isExecutiveOrganizer`) — never visible to Core Team |
| **Domain Types, Defaults & Validation** | `src/lib/volunteers/{types,defaults,validation}.ts` | Shared (client + server safe; no `node:crypto`) |
| **Token Crypto Scope** | `src/lib/cfp/token-crypto.ts` (`volunteerInviteScope`) | Server-only (`node:crypto`) |
| **Server Actions** | `src/server/volunteer-actions.ts` | Server Actions using `src/server/firestore-admin.ts` REST helpers |
| **AI Curation Actions** | `src/server/volunteer-ai-actions.ts` | Server Actions (`isAuthorizedExecutiveOrganizerSession()`, `gemini-3.5-flash-lite` JSON mode) |
| **Unit Tests** | `tests/volunteers/volunteer-invariants.test.mjs` | `node --test tests/volunteers/volunteer-invariants.test.mjs` |

## 2. Firestore Data Model & Security Invariants

Because Cloudflare Workers uses Firestore REST with the caller's Firebase ID token (no Firebase Admin SDK), `firestore.rules` enforces all access boundaries:

1. **`events/{eventId}.volunteer_config`** (`EventVolunteerConfig`):
   - Publicly readable with the event; editable only by `isStrictOrganizer()`.
   - Stores recruitment window (`enabled`, `status`, `open_at`, `close_at`, `close_at_millis`), `roles[]` (with `id`, `name`, `quota`, `description`, `enabled`), `headline`, `intro_markdown`, `guidelines_markdown`, `perks_markdown`, `custom_questions[]`, and `late_invite_token_hash` (64-char HMAC-SHA256 hex keyed with `SESSION_SECRET` and domain-separated via `volunteerInviteScope(eventId)`).
   - Plaintext `late_invite_token`, `whatsapp_group_link`, and `role_whatsapp_links` are forbidden on `events/{eventId}.volunteer_config`.
   - `sanitizePublicVolunteerConfig()` strips `late_invite_token_hash` before serializing props in `src/app/(external)/events/[eventId]/page.tsx` and `public-event-detail-view.tsx`.
2. **`event_volunteer_private/{eventId}`**:
   - `allow read, write: if isStrictOrganizer();` — holds plaintext `late_invite_token` (`volinv_...`), `whatsapp_group_link`, `role_whatsapp_links`, and `reply_contact_email`.
3. **`volunteer_applications/{applicationId}`** (deterministic ID: `${eventId}_${applicantUid}`):
   - Stores applicant profile, WhatsApp number, gender, domicile, institution, social/LinkedIn URL, `primary_role_id`, `secondary_role_id`, motivation/availability answers, `custom_answers`, `content_hash`, `status` (`submitted | shortlisted | approved | waitlisted | rejected | cancelled | withdrawn`), `assigned_role_id`, `notification_status` (`unsent | sent | failed`), and `used_late_invite`.
   - `get`/`list` restricted to `isStrictOrganizer()` or owner (`applicant_uid == request.auth.uid`, blocking Core Team).
   - `create` restricted to `isStrictOrganizer()` or owner with `id == applicationId == event_id + '_' + uid`, `status == 'submitted'`, `notification_status == 'unsent'`, and null role/decision/notification fields.
   - `update` restricted to `isStrictOrganizer()` or owner while `status in ['submitted', 'shortlisted']` (immutable `id`, `event_id`, `applicant_uid`, `created_at`; only keeping `status` or setting `'withdrawn'`; blocks `assigned_role_*`, `notification_*`, `decision_*`, `used_late_invite`, `late_invite_used`). Post-approval withdrawals use `withdrawOwnVolunteerApplicationAction` server-side.
   - `delete` restricted to `isStrictOrganizer()`.
4. **`volunteer_curation/{applicationId}`** & **`event_volunteer_ai_shortlists/{eventId}`**:
   - `allow read, write: if isStrictOrganizer();` — stores organizer notes, AI fit score, AI recommendation, strengths/concerns, `evaluated_content_hash` (for staleness detection), and cohort-level AI shortlist recommendations.

## 3. AI-Assisted Curation & Email Pipeline

- **AI Candidate Evaluation (`analyzeVolunteerApplicationAiAction`, `batchAnalyzeVolunteerApplicationsAiAction`)**: Evaluates applicant profile, role choices, motivation, and custom answers against event roles and open quotas using `gemini-3.5-flash-lite` (JSON mode, 25s timeout), computing `ai_fit_score`, `ai_recommended_decision`, `ai_recommended_role_id`, `ai_summary`, `ai_strengths`, and `ai_concerns`. Compares `evaluated_content_hash` against `application.content_hash` to flag stale evaluations when applicants edit their form.
- **AI Smart Cohort Shortlist (`generateVolunteerShortlistAiAction`)**: Evaluates the candidate pool per role quota and saves a cohort shortlist to `event_volunteer_ai_shortlists/{eventId}` with 1-click **Shortlist** / **Shortlist All Recommended** actions in `VolunteerShortlistDialog`.
- **Email Templates & Dispatch**:
  - `volunteer_received`: Auto-dispatched non-blockingly on submission via `sendEmailDirectInternal()` (n8n `/send-email`) with `[[EditApplicationUrl]]` and `[[ReplyContactEmail]]`.
  - `volunteer_approved` & `volunteer_rejected`: Dispatched individually (`sendVolunteerDecisionEmailAction`) or in bulk (`dispatchBulkVolunteerDecisionEmailsAction` via `sendEmailBlast()`). Approval emails enforce that a role-specific or event-wide WhatsApp group link (`[[WhatsAppGroupLink]]`) is configured before sending, and include `[[VolunteerRole]]` and `[[ReplyContactEmail]]`.
