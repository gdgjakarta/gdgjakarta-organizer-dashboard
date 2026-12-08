# Call for Speakers (CFP) Feature Guide

The **Call for Speakers (CFP)** feature provides an integrated speaker proposal, blind committee evaluation, and schedule handoff workflow for **GDG Jakarta** events on `gdgjakarta.com`.

## 1. Routes & Key Modules

| Surface | Route / File | Access |
|---|---|---|
| **Public CFP Directory** | `src/app/(external)/cfp/page.tsx` (linked in `public-nav-items.ts`) | Public read; lists active/upcoming CFPs, empty state when none active, and completed CFPs as preparation references |
| **Public CFP Landing & Form** | `src/app/(external)/events/[eventId]/cfp/page.tsx` | Public read; Google Sign-In required to submit/edit |
| **Member "My Proposals"** | `src/app/(main)/dashboard/member/my-events/_components/my-proposals-list.tsx` (`#proposals`) | Authenticated member (`speaker_uid == uid`) |
| **Organizer & Team CFP Tab** | `src/app/(main)/dashboard/events/[eventId]/_components/cfp/` (`#cfp`) | `hasTeamAccess` (`Review` only for Core Team; `Submissions` + `Review` + `Config` for Executive Organizers) |
| **Domain Types & Validation** | `src/lib/cfp/types.ts`, `src/lib/cfp/validation.ts` | Shared |
| **Server Actions** | `src/server/cfp-actions.ts` | Server Actions using `src/server/firestore-admin.ts` REST helpers |
| **CFP Headshot Upload API** | `src/app/api/events/upload-cfp-photo/route.ts` | Firebase Auth (`auth_token`) → Cloudflare R2 `cfp/<eventId>/` (max 5 MB) |
| **Unit Tests** | `tests/cfp/cfp-invariants.test.mjs` | `node --test tests/cfp/cfp-invariants.test.mjs` |

## 2. Firestore Data Model & Security Invariants

Because Cloudflare Workers uses Firestore REST with the caller's Firebase ID token (no Firebase Admin SDK), `firestore.rules` enforces all access boundaries:

1. **`events/{eventId}.cfp_config`** (`EventCfpConfig`):
   - Publicly readable with the event; editable only by `isStrictOrganizer()`.
   - Stores CFP window (`enabled`, `status`, `open_at`, `close_at`, `close_at_millis`), `blind_mode`, tracks/formats/levels, customizable public markdown content, `custom_questions`, and `late_invite_token_hash` (64-char HMAC-SHA256 hex keyed with `SESSION_SECRET`).
   - Plaintext `late_invite_token` is forbidden on `events/{eventId}.cfp_config`.
2. **`event_cfp_private/{eventId}`**:
   - `allow read, write: if isStrictOrganizer();` — holds plaintext `late_invite_token` (`cfpinv_...`) so organizers can copy/rotate secret late-submission links.
3. **`cfp_submissions/{submissionId}`** (ID: `cfp_<24hex>`):
   - Zero speaker PII (talk title, abstract, outline, track, format, level, tags, slides URL, custom answers, co-speaker count, `status`, `notification_status`, `avg_score`, `review_count`, `promoted_confirmation_id`, `assigned_session_id`).
   - Speakers can create/edit/withdraw own pre-decision proposals without escalating status/decision/review fields.
   - `hasTeamAccess()` can read and update only `['avg_score', 'review_count', 'updated_at']`.
   - `isStrictOrganizer()` manages decisions, promotion, schedule assignment, notifications, and deletion.
4. **`cfp_submission_identities/{submissionId}`**:
   - Stores speaker & co-speaker PII (`co_speakers` capped at 2).
   - Readable by owner, `isStrictOrganizer()`, or `hasTeamAccess()` **only when `blind_mode != true`** (`isEventCfpBlindModeOff(eventId)`).
   - Server Action `listEventCfpSubmissionsAction()` additionally strips `speaker_uid` and nulls `identity` via `projectCfpSubmission()` when blind mode is active.
5. **`cfp_reviews/{submissionId}_{reviewerUid}`**:
   - Readable/writable only by `hasTeamAccess()` (own review doc only, integer `score` 1..5); strictly unreadable by non-team speakers.

## 3. Handoff & Email Pipeline

- **Auto-Receipt**: `submitCfpProposalAction()` renders `cfp_received` and dispatches via `sendEmailDirectInternal()` (n8n `/send-email`, non-blocking).
- **Bulk Decision Emails**: `dispatchCfpBulkEmailsAction()` uses `sendEmailBlast()` (n8n `/send-bulk-email`) with `cfp_accepted`, `cfp_waitlisted`, and `cfp_rejected` templates and per-recipient `[[Name]]`, `[[TalkTitle]]`, `[[CfpTrack]]`, `[[SpeakerConfirmationUrl]]`, and `[[MyProposalsUrl]]` tokens (all app links on `https://gdgjakarta.com`).
- **1-Click Speaker Promotion**: `promoteCfpToSpeakerAction()` ensures `events.speaker_config.share_token` exists and writes prefilled `event_speaker_confirmations` docs for the primary speaker and any co-speakers.
- **Schedule Slot Assignment**: `assignCfpScheduleSlotAction()` validates `HH:MM - HH:MM WIB` intervals via `parseTimeLabel()` (`src/lib/events/live-agenda.ts`), checks overlaps with `findAgendaSlotConflicts()`, preserves existing `events.agenda.days` items, syncs `events.presentation_slides` (with co-speakers), and optionally creates a breakout in `events.sessions`.
