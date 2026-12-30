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
   - Stores speaker & co-speaker PII (`co_speakers` capped at 2), including `speaker_google_ecosystem` (with `GDG / GDGoC Organizer`) and optional `speaker_google_ecosystem_details` (max 500 chars; Chapter name for WTM / GDG / GDGoC organizers or comma-separated official GDE expertise selections).
   - Readable by owner, `isStrictOrganizer()`, or `hasTeamAccess()` **only when `blind_mode != true`** (`isEventCfpBlindModeOff(eventId)`).
   - Server Action `listEventCfpSubmissionsAction()` additionally strips `speaker_uid` and nulls `identity` via `projectCfpSubmission()` when blind mode is active.
5. **`cfp_reviews/{submissionId}_{reviewerUid}`**:
   - Readable/writable only by `hasTeamAccess()` (own review doc only, integer `score` 1..5); strictly unreadable by non-team speakers.

## 3. Handoff & Email Pipeline

- **Auto-Receipt**: `submitCfpProposalAction()` renders `cfp_received` and dispatches via `sendEmailDirectInternal()` (n8n `/send-email`, non-blocking).
- **Bulk Decision Emails**: `dispatchCfpBulkEmailsAction()` uses `sendEmailBlast()` (n8n `/send-bulk-email`) with `cfp_accepted`, `cfp_waitlisted`, and `cfp_rejected` templates and per-recipient `[[Name]]`, `[[TalkTitle]]`, `[[CfpTrack]]`, `[[SpeakerConfirmationUrl]]`, and `[[MyProposalsUrl]]` tokens (all app links on `https://gdgjakarta.com`).
- **1-Click Speaker Promotion**: `promoteCfpToSpeakerAction()` ensures `events.speaker_config.share_token` exists and writes prefilled `event_speaker_confirmations` docs for the primary speaker and any co-speakers, normalizing `is_from_google_ecosystem` and copying `speaker_google_ecosystem_details` into `ecosystem_details`.
- **Schedule Slot Assignment**: `assignCfpScheduleSlotAction()` validates `HH:MM - HH:MM WIB` intervals via `parseTimeLabel()` (`src/lib/events/live-agenda.ts`), checks overlaps with `findAgendaSlotConflicts()`, preserves existing `events.agenda.days` items, syncs `events.presentation_slides` (with co-speakers), and optionally creates a breakout in `events.sessions`.

## 4. Public Proposal Showcase, Anonymous Voting & Material Feedback

Executive Organizers can opt-in selected curated proposals (any non-withdrawn status) and public speaker profiles to a dedicated community voting showcase at `/events/[eventId]/cfp/vote`, surfaced via CTA cards/sections on `/events/[eventId]/cfp`, `/cfp`, and `/events/[eventId]`.

| Surface | Route / File | Access |
|---|---|---|
| **Public Voting Showcase** | `src/app/(external)/events/[eventId]/cfp/vote/page.tsx` | Public browse; verified Google Sign-In required to vote/comment |
| **Detail & Feedback Sheet** | `src/app/(external)/events/[eventId]/cfp/vote/_components/cfp-proposal-detail-sheet.tsx` | Public read of visible anonymous comments; authors can delete own |
| **Public Event CTA Card** | `src/app/(external)/events/[eventId]/_components/public-event-cfp-voting-card.tsx` | Rendered on `/events/[eventId]` and reused on `/events/[eventId]/cfp` when showcase is published |
| **Organizer Voting & Moderation** | `src/app/(main)/dashboard/events/[eventId]/_components/cfp/cfp-voting-subtab.tsx` | Executive Organizers only (`isAuthorizedExecutiveOrganizerSession`) |
| **Server Actions** | `src/server/cfp-voting-actions.ts` | Mixed: user-token writes for votes/comments; service-account reads/moderation for anonymity |

### Data Model & Privacy Invariants

1. **`events/{eventId}.cfp_config.public_voting`** (`EventCfpPublicVotingConfig`):
   - Controls `enabled`, `status` (`draft | open | closed`), `open_at`/`open_at_millis`, `close_at`/`close_at_millis`, `show_live_vote_counts`, `allow_comments`, `headline`, and `intro_text`.
   - `updateEventCfpConfigAction()` derives `open_at_millis`/`close_at_millis` server-side and rejects inverted ranges; `firestore.rules` locks `cfp_config` writes to `isStrictOrganizer()` and fails closed on missing `*_millis`.
   - When `show_live_vote_counts` is `false` while voting is open (**blind tally**), `voteCounts`, `totalVotes`, and `countsUnavailable` are omitted server-side and `"Most Voted"` sorting is hidden publicly; counts reveal automatically when voting closes.
2. **`cfp_public_showcase/{submissionId}`** (`CfpPublicShowcaseProposal`):
   - Zero-PII public projection built by `buildPublicShowcaseFromCfp()` (strips `speaker_uid`, `speaker_email`, `speaker_phone`, `co_speakers[].email`, `accessibility_*`, scores, decision notes, and `custom_answers`; sanitizes URLs to `https?://`; clamps `duration_minutes` to `1..480`).
   - Non-strict `hasTeamAccess()` reads remain blocked while `blind_mode` is active (with `isEventCfpBlindModeOff()` failing closed on missing `cfp_config`). Public `list` queries require both `event_id` and `published == true` (or run via service account).
3. **`cfp_public_votes/{eventId}_{voterUid}`** (`CfpPublicVote`):
   - Strictly 1 anonymous vote per verified account per event (`allow list: if false`; `allow get` restricts `resource == null` probes to the caller's own `_${uid}` suffix).
   - End-user cast/switch/remove writes run strictly through caller's `auth_token` so Firestore verifies the Firebase JWT signature, `email_verified == true`, open voting window, and published showcase target. Tallies are aggregated server-side via `FIREBASE_SERVICE_ACCOUNT_JSON` with zero voter UIDs returned to any UI.
4. **`cfp_public_comments/{commentId}`** (`CfpPublicComment`):
   - Displayed publicly and in organizer moderation solely as `"Community Member"` (zero `author_uid` in responses; `is_mine` is computed from a caller-token Firestore query so forged cookies cannot deanonymize authors).
   - `allow list` is restricted to `resource.data.author_uid == request.auth.uid`; public reads, organizer moderation views, and organizer hide/restore/delete actions run via `FIREBASE_SERVICE_ACCOUNT_JSON` (strictly guarded by `isAuthorizedExecutiveOrganizerSession()`).

## 5. AI-Assisted Talk Proposal & Speaker Bio Generation

- **Talk Title & Abstract (`generateCfpTalkWithAiAction`)**: Available on Step 2 of `CfpSubmissionForm` (`src/app/(external)/events/[eventId]/cfp/_components/cfp-submission-form.tsx`). Speakers can generate both title and abstract from a rough concept via modal, regenerate just the title, or generate/regenerate just the abstract using the selected Track, Format, Duration, Audience Level, and Language context.
- **Speaker Bio (`generateCfpSpeakerBioWithAiAction`)**: Available on Step 1 via the shared `SpeakerBioAiDialog` (`src/components/speaker-bio-ai-dialog.tsx`). Accepts an optional personal website URL (plus full name & LinkedIn URL): when a personal website is provided, `src/server/speaker-ai-service.ts` safely crawls the site (SSRF-guarded with per-hop redirect validation and a 256 KB cap) and combines **Personal Website + LinkedIn + Google Search** (`google_search` + `url_context` tools, with fallback to `google_search` + crawled snippet); when no website is provided, it generates from **Google Search + LinkedIn** using the speaker's full name.
- **Security**: Both CFP AI actions call `verifyCfpAiAccess()` (requiring a verified Google Sign-In session, valid event, and open CFP window or valid late-invite token / Executive Organizer access). Pure URL/HTML/JSON/cleaner helpers live in `src/lib/events/speaker-ai-helpers.ts` and are unit-tested in `tests/events/speaker-ai-helpers.test.mjs`.
