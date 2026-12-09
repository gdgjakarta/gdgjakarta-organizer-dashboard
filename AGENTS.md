# AGENTS.md

Welcome to the **GDG Jakarta Organizer Dashboard** repository. Follow these guidelines when reading, writing, and refactoring code across the application.

For in-depth architectural patterns, Bevy API session spoofing specifications, repository architecture, and feature guides, refer to the [AI Guidelines Index](file:///Users/fachridantm/Library/CloudStorage/OneDrive-uinjkt.ac.id/IdeaProjects/gdgjakarta-organizer-dashboard/ai-guidelines/INDEX.md):
- [1. Architectural Patterns & Data Models](file:///Users/fachridantm/Library/CloudStorage/OneDrive-uinjkt.ac.id/IdeaProjects/gdgjakarta-organizer-dashboard/ai-guidelines/1-architectural-patterns.md)
- [2. Design Tokens & Theming](file:///Users/fachridantm/Library/CloudStorage/OneDrive-uinjkt.ac.id/IdeaProjects/gdgjakarta-organizer-dashboard/ai-guidelines/2-design-tokens-theming.md)
- [3. Component Composition & UI Rules](file:///Users/fachridantm/Library/CloudStorage/OneDrive-uinjkt.ac.id/IdeaProjects/gdgjakarta-organizer-dashboard/ai-guidelines/3-component-composition-ui.md)
- [4. Code Style & Preferences](file:///Users/fachridantm/Library/CloudStorage/OneDrive-uinjkt.ac.id/IdeaProjects/gdgjakarta-organizer-dashboard/ai-guidelines/4-code-style-preferences.md)
- [5. Networking & Bevy API Session Spoofing](file:///Users/fachridantm/Library/CloudStorage/OneDrive-uinjkt.ac.id/IdeaProjects/gdgjakarta-organizer-dashboard/ai-guidelines/5-networking-and-bevy-api.md)
- [6. Repository & Data Layer Architecture](file:///Users/fachridantm/Library/CloudStorage/OneDrive-uinjkt.ac.id/IdeaProjects/gdgjakarta-organizer-dashboard/ai-guidelines/6-repository-and-data-layer.md)
- [7. Brand Messaging & Naming](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/ai-guidelines/brand-messaging.md)

Feature Guidelines:
- [Authentication](file:///Users/fachridantm/Library/CloudStorage/OneDrive-uinjkt.ac.id/IdeaProjects/gdgjakarta-organizer-dashboard/ai-guidelines/feature/authentication.md) | [Events](file:///Users/fachridantm/Library/CloudStorage/OneDrive-uinjkt.ac.id/IdeaProjects/gdgjakarta-organizer-dashboard/ai-guidelines/feature/events.md) | [Attendees](file:///Users/fachridantm/Library/CloudStorage/OneDrive-uinjkt.ac.id/IdeaProjects/gdgjakarta-organizer-dashboard/ai-guidelines/feature/attendees.md) | [QR Scanner](file:///Users/fachridantm/Library/CloudStorage/OneDrive-uinjkt.ac.id/IdeaProjects/gdgjakarta-organizer-dashboard/ai-guidelines/feature/scanner.md) | [Members](file:///Users/fachridantm/Library/CloudStorage/OneDrive-uinjkt.ac.id/IdeaProjects/gdgjakarta-organizer-dashboard/ai-guidelines/feature/members.md) | [Profile](file:///Users/fachridantm/Library/CloudStorage/OneDrive-uinjkt.ac.id/IdeaProjects/gdgjakarta-organizer-dashboard/ai-guidelines/feature/profile.md) | [Tickets](file:///Users/fachridantm/Library/CloudStorage/OneDrive-uinjkt.ac.id/IdeaProjects/gdgjakarta-organizer-dashboard/ai-guidelines/feature/tickets.md) | [Printers](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/ai-guidelines/feature/printers.md)

---

## Project overview

GDG Jakarta Dashboard is a responsive admin community management or event organizer dashboard built with Next.js 16, React 19, TypeScript, Tailwind CSS v4, and shadcn/ui. 

The dashboard will have two roles: admin/organizer and member/user. 

Admin/organizer dashboard:
- Create, edit, delete events
- Create, edit, delete tickets
- Create, edit, delete event merchandises
- Configure thermal badge printers, label templates, and automated check-in print stations
- Manage users
- Manage news
- Manage community 

Member/user dashboard:
- View events
- Register for events
- View tickets
- View event merchandises
- View news
- View community

This repository uses the shadcn `radix-nova` style. The shadcn CLI reports `base: "radix"`, which refers to Radix UI. Always inspect the local components in `src/components/ui/` because individual wrappers may use different primitives.

- **Domain Usage Standard**: `gdgjakarta.com` is the primary production web application domain for all application routes, event pages, speaker handbooks, and email link targets. `gdgjakarta.org` is strictly reserved for Short.io URL shortening redirects (and verified email sender addresses); never construct deep application links using `gdgjakarta.org`. See `.agents/rules/domain-usage.md`.

## Brand messaging & naming

Applies to every surface this repo renders or sends (public pages, SEO metadata, dashboard UI, email templates, sponsor documents, PDFs, certificates, social copy). Full notes: [7. Brand Messaging & Naming](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/ai-guidelines/brand-messaging.md).

- **Umbrella program is plural**: `Google Developer Groups` / `Google Developer Groups (GDG)`. GDGs are local communities for developers to connect and learn together — an inclusive, global program open to anyone interested in tech.
- **A single chapter is singular**: `Google Developer Group [CITY]` or `GDG [CITY]` (identifier = the city, e.g. `GDG New York`). This chapter is `Google Developer Group Jakarta`, `Google Developer Group (GDG) Jakarta`, or `GDG Jakarta`.
- **Never** write `Google Developer Groups Jakarta`, `Google Developers Group`, or `Google Developer Groups (GDG) Jakarta` as the chapter name — "Group", not "Groups", and no extra "s" on Developer.
- **No doubled acronym**: write `**GDG Jakarta** (Google Developer Group Jakarta)`, not `(Google Developer Group (GDG) Jakarta)`.
- **Organizer titles**: `Google Developer Group Organizer` or `GDG Organizer`. Never `GDG Lead` / `Google Developer Group Lead` (legacy `gdg_lead` role keys still map to the `GDG Organizer` label in `src/components/role-badge.tsx`).
- **Audit before shipping**: `rg -in "google developers? groups? jakarta|gdg lead|developer group lead" --glob '!node_modules' --glob '!.next' --glob '!.open-next' --glob '!.wrangler' .`

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project Focuses

This project will be simultaneously building the members and organizer dashboard, all together with a same codebase according to the feature that the user requested.

## shadcn skill

Use the shadcn skill for all work involving shadcn/ui components, styling, composition, registries, presets, or `components.json`.

If the skill is not available, install it with:

```bash
npx skills add shadcn/ui
```

The skill contains the component, styling, composition, accessibility, and CLI rules. Do not duplicate those rules here. Always inspect the local component source before using it.

Do not modify files inside `src/components/ui/` or `src/components/calendar/`. Keep these components intact and apply styling or customization where they are used.

## Setup

This project uses npm.

```bash
npm install
npm run dev
```

Available commands:

```bash
npm run build
npm run lint
npm run format
npm run check
npm run check:fix
npm run generate:presets
```

There is currently no automated test command. Run build, lint, check, or other validation commands only when the user explicitly requests that validation.

**Cloudflare env vars**: `NEXT_PUBLIC_*` are inlined at build time and must be set as Workers Builds **Build variables** (Settings → Build → Variables and secrets), not only in `wrangler.jsonc` `vars` / runtime variables. Never hardcode credential fallbacks. See `.agents/rules/cloudflare-env.md`.


## User authentication

This project uses Firebase auth with Google Sign In provider.
Login page is at `src/app/(main)/auth/login/page.tsx`. 

## Scrum Master & Multi-Agent Teamwork Orchestration

Whenever creating a new feature or complex plan, the main agent serves as the **Scrum Master**, breaking down requirements into sprint tasks and orchestrating cross-functional agent teamwork:
- **Pre-Analysis & Grilling (`senior-product-owner`)**:
  - Before the Scrum Master analyzes and breaks down user requests, `senior-product-owner` leverages complete domain knowledge of the GDG Jakarta Dashboard to grill the user with probing questions.
  - Aligns where the feature will be displayed (route, tab, dialog), who has access (RBAC), and refines edge cases.
- **Phasing & Coordination**:
  - `senior-software-engineer` must **wait** to develop the frontend until `senior-ux-designer` finishes the UX design and layout specifications.
  - Meanwhile, `senior-software-engineer` develops the **backend (data & domain layer)** in parallel, collaborating with `firestore-rules-author` and `firestore-rules-optimizer` if Firestore data models or rules changes are required.
  - Once the UX design is complete, `senior-software-engineer` implements the frontend components, consulting `devx-reviewer` for reuse, variants, and blast-radius impact analysis.
- **`senior-product-owner`**: Domain authority who interrogates requirements, clarifies UI placement, defines RBAC boundaries, and aligns stakeholder outcomes with `senior-ux-designer`.
- **`senior-ux-designer`**: Researches and audits existing system design/tokens, collaborates with `senior-product-owner` on user personas and stakeholder understanding, crafts user journeys, interaction states, responsive layouts, and design token compliance (radix-nova + Tailwind v4).
- **`senior-software-engineer`**: Delivers backend data models, server actions, repository methods, and production Next.js 16/React 19/TypeScript frontend code.
- **`devx-reviewer`**: Component Guardian checking newly generated UI against existing components (Adjust vs Variant vs New Component) with feature impact calculations.
- **`firestore-rules-author`**: Mandatory specialist for writing and modifying `firestore.rules`.
- **`firestore-rules-optimizer`**: Analyzes diffs of `firestore.rules` to check whether existing features and queries are impacted.
- **`qa-tester` & `penetration-tester`**: `qa-tester` executes functional/regression test suites while `penetration-tester` tests security boundaries (RBAC, IDOR, injection) and performance/load limits.
- **`qa-tester-lead`**: Synthesizes QA regression findings and penetration testing results into comprehensive Markdown test reports before deployment.

## Firestore Security Rules & Multi-Agent Collaboration Workflow

- **Mandatory Subagent Delegation**: Whenever modifying, authoring, or auditing `firestore.rules`, you MUST delegate the task to the `firestore-rules-author` subagent. Never write or overwrite `firestore.rules` directly from the main agent when the subagent is available.
- **Collaborative Optimization & Impact Assessment (`firestore-rules-optimizer`)**: Whenever `firestore-rules-author` modifies `firestore.rules`, `firestore-rules-optimizer` reviews the diff to verify whether existing queries, collections, or features are impacted.
- **Regression Testing & Lead Reporting (`qa-tester` & `qa-tester-lead`)**: If `firestore-rules-optimizer` detects impacted features, it triggers `qa-tester` to execute regression testing. `qa-tester` reports granular steps and outputs to `qa-tester-lead`, which produces a detailed markdown report (test matrix, steps, expected vs actual, regression log, and go/no-go recommendation).
- **Rule Deployment**: The `firestore-rules-author` subagent is responsible for testing and deploying rules via `firebase deploy --only firestore:rules` only after sign-off.
- **Bundle Voucher Deletion Invariant**: In `match /event_vouchers/{voucherDocId}`, `allow delete:` permits both team members (`hasTeamAccess()`) and authenticated bundle purchasers (`resource.data.purchaser_member_id == request.auth.uid && resource.data.times_used == 0`) so cancellations cleanly delete unredeemed friend vouchers. 

## Co-location-based structure

Keep feature code close to the route that owns it.

- Dashboard routes: `src/app/(main)/dashboard/<screen>/page.tsx`
- Screen-specific components, data, and schemas: `src/app/(main)/dashboard/<screen>/_components/`
- Shared dashboard components: `src/app/(main)/dashboard/_components/`
- Shared application components: `src/components/`
- Local shadcn components: `src/components/ui/`
- Shared hooks and utilities: `src/hooks/` and `src/lib/`
- Theme presets: `src/styles/presets/`

Keep a component inside its route until it is reused by another feature. Do not move screen-specific code into a shared directory preemptively.

## Creating or extending a screen

1. Inspect the closest current screen before writing code.
2. When reproducing a UI from a screenshot or image, follow its visual direction closely, including layout, hierarchy, spacing, component structure, and important details. Implement it with the project's existing components and semantic theme tokens rather than copying raw color values. If the design needs a color that is not available through the existing theme tokens, or the user explicitly requests a non-theme color, use a named color from Tailwind's default palette. Do not use arbitrary hex, RGB, HSL, or OKLCH values.
3. Reuse the existing dashboard shell, local components, layout controls, and theme tokens.
4. Break each new page into focused components inside the route's `_components/` directory. Keep `page.tsx` small and focused on composing those pieces.
5. Keep `page.tsx` as a Server Component by default. Move interactive or browser-dependent code into a dedicated Client Component.
6. Add the screen to `src/navigation/sidebar/sidebar-items.ts` when it should appear in the dashboard navigation.
7. Decide the information hierarchy before choosing widgets. Let the content determine the page structure.
8. Keep the established visual rhythm where it fits: compact spacing, clear typography hierarchy, responsive action rows, and grids that collapse cleanly on smaller screens.
9. Widget selection is not a fixed formula. Try different arrangements of cards, resource rows, meters, charts, tabs, empty states, and actions, then keep the version that communicates the content clearly and feels consistent with the project.
10. Match nearby screens in card density, borders, radius, spacing, content width, and responsive behavior.
11. Use semantic theme tokens so new screens work with light mode, dark mode, and the existing theme presets.
12. **Shimmer Skeletons for All Loading States**: Always use shimmer skeletons (`<Shimmer />` from `src/components/shimmer.tsx` or `<Skeleton />` from `src/components/ui/skeleton.tsx`, which receives the global `.shimmer-wave` animation via `[data-slot="skeleton"]` in `src/app/globals.css`) that match the target layout for every page (`loading.tsx`), tab, card, table, list, modal body, and media placeholder loading state (with `aria-busy="true"`). Never use centered spinners (`Loader2` / `Spinner`) or plain `"Loading..."` text for content/container loading states; reserve inline spinners exclusively for user-triggered button/action states (e.g., saving, submitting, uploading, refreshing). Handle relevant empty, error, disabled, and overflow states.
13. Keep screens accessible with semantic HTML, keyboard support, visible focus states, labels, and appropriate ARIA attributes.
14. Use the shared [`FloatingSaveBar`](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/src/app/(main)/dashboard/_components/floating-save-bar.tsx) (`src/app/(main)/dashboard/_components/floating-save-bar.tsx`) for screens or tabs with editable settings/configurations so dirty-state tracking, discard, and floating save actions remain consistent across the dashboard.
15. **Document every new feature**: Whenever you add or extend a feature, add concise feature notes to `AGENTS.md` (under `## Feature Notes

- **Short Links Dashboard (`/dashboard/links`)**: Organizer-only Short.io UI with Links/Analytics/Domains tabs, advanced link options (cloaking, password, expiry, device URLs, UTM), archive, CSV bulk import, and click analytics. See `ai-guidelines/feature/links.md`.

- **Transactions & QRIS Payments Dashboard with Email Status Tracking (`/dashboard/payments`)**:
  - **Routes & Actions**: `src/app/(main)/dashboard/payments/page.tsx`, `src/app/(main)/dashboard/payments/_components/payment-transactions-dashboard.tsx`, `src/app/(main)/dashboard/payments/_components/transaction-detail-dialog.tsx`, `src/app/api/webhooks/payment/route.ts`, and `src/server/payment-actions.ts`.
  - **Payment & Email Tracking Invariant**: Captures incoming DOKU QRIS webhook updates, persists transaction records into Firestore collection `payment_transactions`, and updates matching `event_registrations` / `event_merchandise_orders` with `payment_email_status` (`"sent" | "not_sent" | "failed" | "pending"`), `payment_email_sent_at`, and `payment_email_recipient`.
  - **Organizer UI**: Live KPI cards (Total Revenue, Total Transactions, Successful QRIS Count & Conversion, Email Dispatch Rate), multi-field search (invoice, name, email, phone, bank issuer), payment & email status dropdown filters, quick-copy invoice buttons, and detailed transaction inspect dialog with collapsible raw payload inspector.
  - **n8n QRIS Listener Workflow**: Refactored with human-readable node names (`DOKU Payment Webhook`, `Wait 15s Delay`, `Check Duplicate Invoice`, `Save Payment to Data Table`, `Send Internal Payment Email`, `Prepare Sub-workflow Payload`, `Trigger Dashboard Sync Workflow`), updated internal formula references (`$('DOKU Payment Webhook')`), and connected sub-workflow dispatch relaying verified `email_status: "sent"`.`) and update `ai-guidelines/` (`ai-guidelines/INDEX.md` and `ai-guidelines/feature/<feature>.md`).

## Feature Notes

- **Chapter Member Unsubscribe & Leave Flow (`/dashboard/email-manager`, `/unsubscribe`)**:
  - **Email Footer & Signed Links**: `sendEmailBlast` automatically appends a brand-compliant unsubscribe terms block below the GDG Jakarta bubble signature (`injectChapterUnsubscribeFooter`) and mints per-recipient HMAC-SHA256 signed `https://gdgjakarta.com/unsubscribe?token=...` links (`signUnsubscribeToken`, 30-day TTL, fail-closed `SESSION_SECRET`, domain prefix `chapter-unsubscribe:v1:`) for all 3 chapter-member audience segments (`chapter_members`, `chapter_members_without_ticket`, `chapter_members_never_registered`).
  - **Public Unsubscribe & Removal Pipeline**: `src/app/(external)/unsubscribe/` (read-only SSR token verification + Google Sign-In fallback, required reason + confirmation) invokes `submitChapterUnsubscribeAction` (`src/server/chapter-unsubscribe-actions.ts`), which guards active Organizers/Core Team/Check-in Staff/Googlers, enforces an atomic CAS lock & hourly rate limit, deletes on Bevy FIRST (`deleteBevyChapterMember` in `src/lib/bevy/client.ts` via `DELETE /chapter/{chapterId}/member/{memberId}/`), removes all matching Firestore `members` docs (`deleteFirestoreDocAsService`), deletes Firebase Auth sign-in via Cloudflare-compatible Identity Toolkit REST (`src/server/firebase-auth-admin.ts`), clears matching session cookies, and writes anonymized feedback to `chapter_leave_logs`. See `ai-guidelines/feature/unsubscribe.md` and `tests/unsubscribe/unsubscribe-invariants.test.mjs`.

- **Secret Late-Submission Invite Link for Registration Form (`/dashboard/events/[eventId]` → Registration Form, `/events/[eventId]?invite=<token>`)**:
  - **Storage & Token Hygiene**: Stores plaintext `late_invite_token` in `event_registration_private/{eventId}` (`isOrganizer()` only in `firestore.rules`) and only the domain-separated HMAC-SHA256 hash (`registrationInviteScope(eventId)`) in `events/{eventId}.registration_late_invite_token_hash` (stripped from public RSC/client props and client `saveFirestoreEvent` writes).
  - **Server Actions & Window Bypass**: `src/server/registration-invite-actions.ts` (`getRegistrationLateInviteTokenAction`, `regenerateRegistrationLateInviteTokenAction`, `revokeRegistrationLateInviteTokenAction`, `verifyRegistrationLateInviteAction`) uses `isAuthorizedOrganizerSession()`. `getRegistrationWindowStatus(event, { hasValidLateInvite })` bypasses `Draft`, `Upcoming`, `Closed`, and `Ended` schedule checks while still enforcing `Completed` events and capacity/waitlist limits.
  - **UI & Tracking**: `RegistrationLateInviteCard` inside `custom-form-tab.tsx` provides Generate / Rotate / Copy / Revoke controls; `EventRegistrationModal` re-verifies the token before submit and stamps `late_invite_used: true` on `event_registrations`, surfaced as a `Late Invite` badge in `registrants-tab.tsx`.

- **On-Site Commitment Fee Collection (`/dashboard/events/[eventId]` → Registrants, Applicant Detail Dialog, QR Scanner)**:
  - **Data & Actions**: Mirrors `merchandise_collection` with 5 team-only fields on `event_registrations` (`is_commitment_fee_collected`, `commitment_fee_collected_at`, `commitment_fee_collected_by_{id,name,email}`), normalized in `src/lib/firestore/normalization.ts`, persisted via `updateRegistrationCommitmentFeeCollection` / `updateRegistrationCommitmentFeeCollectionAction` (with `status_logs` + `audit_logs`), and locked against member self-write/re-registration in `firestore.rules`.
  - **UI**: Auto-shown for events with `commitment_fee` tickets in `registrants-tab.tsx` (toggle/undo column, column customizer, CSV export), `applicant-detail-dialog.tsx` (status badge + toggle + status timeline), and `qr-checkin-scanner-dialog.tsx` (`commitment_fee_collection` scanner mode).

- **Call for Speakers (CFP) (`/cfp`, `/dashboard/events/[eventId]` → Call for Speakers, `/events/[eventId]/cfp`, `/dashboard/member/my-events#proposals`)**:
  - **Routes & Modules**: `src/app/(external)/cfp/` (public directory linked from `public-nav-items.ts`, showing active/upcoming CFPs, empty state when none are active, and completed CFPs as preparation references), `src/lib/cfp/{types,validation}.ts`, `src/server/cfp-actions.ts`, `src/app/api/events/upload-cfp-photo/route.ts`, `src/app/(main)/dashboard/events/[eventId]/_components/cfp/` (isolated from `speakers-tab.tsx`), `src/app/(external)/events/[eventId]/cfp/`, and `src/app/(main)/dashboard/member/my-events/_components/my-proposals-list.tsx`.
  - **Blind Mode PII Isolation & Secret Token Hygiene**: Splits anonymous talk data (`cfp_submissions/{id}`) from speaker/co-speaker PII (`cfp_submission_identities/{id}`, blocked for non-executive Core Team when `blind_mode === true` in `firestore.rules`). Plaintext late-submission invite tokens live in `event_cfp_private/{eventId}` (`isStrictOrganizer()` only), while `events/{eventId}.cfp_config` stores only a fail-closed HMAC-SHA256 `late_invite_token_hash` keyed with `SESSION_SECRET`.
  - **RBAC, Review & Handoff**: `hasTeamAccess()` (Organizers + Core Team) scores 1–5 stars + private notes in `cfp_reviews/{subId}_{uid}` (never readable by speakers); `isStrictOrganizer()` configures CFP, finalizes Accept/Waitlist/Reject, runs 1-click promotion into `event_speaker_confirmations`, assigns WIB schedule slots into `events.agenda` / `presentation_slides` / optional `sessions`, and dispatches bulk decision emails (`cfp_received`, `cfp_accepted`, `cfp_rejected`, `cfp_waitlisted`) via n8n. See `ai-guidelines/feature/cfp.md` and `tests/cfp/cfp-invariants.test.mjs`.

- **Volunteer Application & AI-Assisted Curation (`/events/[eventId]/volunteer`, `/dashboard/events/[eventId]` → Volunteers, `/dashboard/member/my-events#volunteers`)**:
  - **Routes & Modules**: `src/lib/volunteers/{types,defaults,validation}.ts`, `src/lib/cfp/token-crypto.ts` (`volunteerInviteScope`), `src/server/{volunteer-actions,volunteer-ai-actions}.ts`, `src/app/(external)/events/[eventId]/_components/public-event-volunteer-card.tsx`, `src/app/(external)/events/[eventId]/volunteer/`, `src/app/(main)/dashboard/events/[eventId]/_components/volunteers/`, and `src/app/(main)/dashboard/member/my-events/_components/my-volunteer-applications-list.tsx`.
  - **RBAC & Secret Hygiene**: `VolunteersTab` is strictly gated by `isOrganizer` (`isExecutiveOrganizer`, never visible to Core Team). Private WhatsApp links (`whatsapp_group_link`, `role_whatsapp_links`) and plaintext `late_invite_token` live in `event_volunteer_private/{eventId}` (`isStrictOrganizer()` only), while `events/{eventId}.volunteer_config` stores only the domain-separated HMAC-SHA256 `late_invite_token_hash` (stripped from public pages via `sanitizePublicVolunteerConfig`). Curation notes and AI evaluations live in `volunteer_curation/{appId}` and `event_volunteer_ai_shortlists/{eventId}` (`isStrictOrganizer()` only).
  - **AI Curation & Email Pipeline**: Uses `gemini-3.5-flash-lite` (JSON mode) for per-applicant fit scoring (`evaluated_content_hash` staleness tracking) and cohort-level smart shortlisting per role quota. Dispatches `volunteer_received` on submission and `volunteer_approved` / `volunteer_rejected` individually or in bulk via n8n (blocking approval emails if WhatsApp link is missing). See `ai-guidelines/feature/volunteers.md` and `tests/volunteers/volunteer-invariants.test.mjs`.

- **n8n Executions Weather Health (`/dashboard/health`)**:
  - **Routes & Modules**: `src/lib/system-health/types.ts`, `src/lib/system-health/n8n-weather.ts` (`evaluateN8nExecutionHealth`), `src/server/system-health-actions.ts` (`fetchN8nExecutionHealth`), and `src/app/(main)/dashboard/health/_components/n8n-weather-card.tsx` (rendered below the 4 Live Endpoint Health Probes in `system-health-dashboard.tsx`).
  - **Weather Classification & Secret Hygiene**: Evaluates up to the latest 50 non-manual n8n executions via `GET /api/v1/executions?limit=100&includeData=false` using server-only `N8N_API_KEY` (sanitizing errors/HTML/API keys), classifying `bright` (`Sun`), `cloudy` (`CloudSun`), `rainy` (`CloudRain`), or `unconfigured` (`CloudOff`) with status counts (`Success Rate`, `Succeeded`, `Failed`, `Running`, `Waiting`) and a direct link to `/home/executions`.

- **Event Report Builder & Direct Google Docs Generator (`/dashboard/events/[eventId]` → Event Report)**:
  - **Routes & Modules**: `src/lib/events/event-report.ts`, `src/lib/google-drive/event-report-docs.ts`, `src/server/event-report-actions.ts`, and `src/app/(main)/dashboard/events/[eventId]/_components/event-report-tab.tsx` (gated by `isOrganizer` in `event-detail-tabs.tsx`).
  - **Private Persistence & Auto-Metrics**: Saves drafts and generated Doc links to `event_reports/{eventId}` (`allow read, write: if isOrganizer();` in `firestore.rules`). Auto-calculates `#Inperson`, `#Female`, and `#ProDev` attendees from checked-in registrations, speaker ecosystem counts (`#Speakers`, `#Googler`, `#GDE`), and 24-product keyword suggestions.
  - **Direct Google Docs + AI Prompt**: Uses Firebase `GoogleAuthProvider` (`drive` + `documents` scopes) with a 2-pass Google Docs API `batchUpdate` (descending index insertion for the 4-column products table + `10 Best Photos` + optional Drive folder placement), alongside a secondary **Copy AI Prompt** helper.

- **Short Links Phase 2 (`gdgjakarta.org` Edge Redirect Worker, D1/KV & `/dashboard/links`)**:
  - **Edge Redirect Worker & Storage (`workers/shortlink/`)**: Standalone Cloudflare Worker (`gdgjakarta-shortlink-redirect`) bound to `gdgjakarta.org` (`custom_domain: true`) serving redirects and edge HTML from `SHORTLINKS_KV` (`<hostname>:<slug>`, `<hostname>:__domain__`) and `SHORTLINKS_DB` (`workers/shortlink/migrations/0001_shortlinks.sql`: `short_domains`, `short_folders`, `short_links` with `legacy_clicks`, `short_link_clicks`). Redirects `/` and branded 404s to `https://gdgjakarta.com`, logs clicks via `ctx.waitUntil()`, and supports 301/302/307/308, time expiry + `expiredURL`, PBKDF2-SHA256 + HMAC-SHA256 password cookies (`SHORTLINK_COOKIE_SECRET`), cloaking, Android/iOS + country geo-targeting, UTM merging, Meta/GTM/GA4 pixel interstitials, atomic `max_clicks`, sticky A/B split testing, link bundles, and `/.well-known/{apple-app-site-association,assetlinks.json}`.
  - **Dual-Mode Provider, Dashboard & External API**: `SHORTLINK_PROVIDER=cloudflare|shortio` (default `"shortio"` in `wrangler.jsonc` until cutover) routes `src/server/{shortio-actions,shortio-advanced-actions,speaker-confirmation-actions}.ts` through `src/lib/shortlinks/`, keeping `/dashboard/links` backward-compatible with Pro UI controls and client-side QR (`src/lib/printers/qr-svg.ts`). `/api/links/shorten` (`POST`/`GET`) fails closed against `SHORTLINK_API_KEY` / `N8N_WEBHOOK_API_KEY`.
  - **Migration & Cutover Runbook**: `scripts/migrate-shortio-to-d1.mjs` exports Short.io domains, folders, active/archived links (plus `--archived-csv`), and `legacy_clicks` to a local JSON backup, flags password-protected slugs for manual re-entry, and generates idempotent D1 SQL (`ON CONFLICT(hostname, path) DO UPDATE` preserving `id`, `clicks_count`, `MAX(legacy_clicks)`, and `password_hash`) + KV bulk JSON. Provisioning, secrets, safe apex DNS cutover, and rollback live in `docs/shortlink-cutover-runbook.md` and `ai-guidelines/feature/links.md`.

- **Hardened Auth Session, Role Persistence & Masked-Email Sync (`src/server/auth-actions.ts`, `src/stores/auth/auth-provider.tsx`, `src/lib/firestore/sync-service.ts`)**:
  - **Fail-Closed Cookie Signaling & Race Prevention**: `setAuthSessionCookie` returns `{ ok, error }` and surfaces `cookieSet` in `handleUserPostLoginAction` / `restoreSessionCookieAction` / `refreshUserRoleAction`; `processUserCredential` throws when `cookieSet === false` so `GoogleButton` stays on `/auth/login` with an error toast instead of looping. `onIdTokenChanged` awaits `redirectResultPromise` and skips while `isSigningInWithGoogle` is active.
  - **O(1) UID-First Restore & Zero Hardcoded Allowlists**: `restoreSessionCookieAction` passes the verified `token` to `getFirestoreDoc("members", uid, token)` (following `bevy_user_id` if present) before falling back to `queryFirestoreDocs(..., 5, token)`, never downgrades an already verified team `auth_role` cookie, and guards client Firestore writes on `restoreRes.success`. Hardcoded email allowlists (`ORGANIZER_EMAILS` / `isAuthorizedOrganizerEmail`) were removed; `validateBevyOrganizer` falls back to the caller's own Firestore UID doc only on transient Bevy outages (`429`, `>= 500`, or empty team response). Stale `/dashboard` → `/dashboard/admin` redirect in `next.config.mjs` was removed.
  - **Exact-Length Masked Email Matching**: `isMaskedEmailMatch` in `sync-service.ts` enforces exact local-part length + domain + unique-match checks and preserves unmasked `existingMatch.email` values (never clobbering clean emails with `*`-masked Bevy emails). See `ai-guidelines/feature/authentication.md` and `tests/auth/auth-sync-invariants.test.mjs`.

- **Restricted Event YouTube Stream Access (`/dashboard/events/[eventId]` → Stream, `/events/[eventId]/watch`)**:
  - **Routes & Actions**: `src/lib/events/stream-access.ts`, `src/server/stream-actions.ts`, `src/app/api/events/[eventId]/stream/leave/route.ts`, `src/app/(main)/dashboard/events/[eventId]/_components/stream-access-tab.tsx`, and `src/app/(external)/events/[eventId]/watch/{page.tsx,_components/restricted-stream-viewer.tsx,_components/protected-youtube-player.tsx}`.
  - **Server-Gated OTP & Session Lifecycle**: Organizers toggle streams between **Public** and **Whitelisted** (auto-syncing approved/paid registrants + manual email list). For whitelisted streams, YouTube video IDs are AES-256-GCM sealed (`sealed_video_id`) and whitelist emails are stored as HMAC-SHA256 hashes in `event_streams/{eventId}` (plaintext config isolated in `event_streams_private/{eventId}`). On-demand single-use 6-character OTP codes (`event_stream_codes/stcode_<64-hex>`) are dispatched via n8n `/webhook/api/send-email` with 10-min TTL, rate limits (1/60s, 5/hr), and automatic revocation of prior sessions (`event_stream_sessions/strm_<32-hex>`). Leaving the page fires `navigator.sendBeacon` to expire sessions immediately.
  - **Client Deterrence**: `ProtectedYoutubePlayer` uses `YT.Player` (`youtube-nocookie.com`) with a transparent click-shield overlay, custom accessible controls, and a moving dynamic viewer email watermark (explicitly documented as casual deterrence, not DRM). See `ai-guidelines/feature/streams.md`.

- **Unified Platform & Community Analytics Hub (`/dashboard/organizer`)**:
  - **Routes & Components**: `src/app/api/analytics/overview/route.ts`, `src/app/(main)/dashboard/organizer/_components/{organizer-main-grid,platform-analytics-hub,analytics-filter-bar,world-choropleth-map}.tsx`, and `analytics-tabs/{website,events,tickets,members,instagram}-tab.tsx`.
  - **5 Data-Grounded Tabs**: **Website** (GA4 Data API + Cloudflare Web Analytics GraphQL API + Firestore `members.last_active` + interactive SVG World Choropleth Map via `world-atlas`/`d3-geo`), **Events** (Bevy `getAllEvents` + Firestore fallback, check-in/no-show `%` strictly across past events), **Tickets** (Firestore `event_registrations` + `event_merchandise_orders` combined Gross Paid Revenue), **Members** (Bevy `-created_date` joins + Firestore `members`), and **Instagram** (`@gdgjakarta` Meta Graph API `v25.0`, `<= 30`-day chunking, Engagement Rate by Reach, Followers vs Non-Followers `%`).
  - **RBAC & Secret Hygiene**: Executive Organizer-only (`isAuthorizedExecutiveOrganizerSession()`). External secrets (`GA4_PROPERTY_ID`, `GA4_SERVICE_ACCOUNT_JSON`, `CLOUDFLARE_API_TOKEN`, `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_BUSINESS_ACCOUNT_ID`) are server-only env vars. See `ai-guidelines/feature/analytics.md`.

- **Partner & Sponsor Management with Bevy Direct Sync, Public Confirmation, Document Generator & PDF Signage (`/dashboard/partnership`, `/dashboard/events/[eventId]` -> Sponsors)**:
  - **Routes & Actions**: `src/app/(main)/dashboard/partnership/_components/partners-tab.tsx`, `src/app/(main)/dashboard/partnership/_components/document-templates-tab.tsx`, `src/app/(main)/dashboard/partnership/_components/sign-documents-tab.tsx`, `src/app/(main)/dashboard/partnership/_components/signature-creator-studio.tsx`, `src/app/(main)/dashboard/partnership/_components/pdf-placement-canvas.tsx`, `src/app/(main)/dashboard/events/[eventId]/_components/sponsors-tab.tsx`, `src/app/(external)/events/[eventId]/partner-confirmation/page.tsx`, `src/app/(external)/partnership/partner-confirmation/page.tsx`, `src/app/(external)/partnership/proposals/[token]/page.tsx`, `src/app/(external)/partnership/documents/[token]/page.tsx`, `src/app/(external)/partnership/signed-documents/[token]/page.tsx`, `src/components/sponsor-document-preview.tsx`, `src/components/sponsor-documents-dialog.tsx`, `src/app/api/events/upload-sponsor-logo/route.ts`, `src/app/api/partnership/sign-pdf/route.ts`, `src/app/api/webhooks/resmi-emeterai/route.ts`, `src/lib/pdf/sign-pdf.ts`, `src/lib/pdf/resmi-emeterai.ts`, `src/lib/pdf/coordinate-transform.ts`, `src/server/sponsor-actions.ts`, `src/server/sponsor-confirmation-actions.ts`, `src/server/sponsor-document-actions.ts`, `src/server/partner-signage-actions.ts`, `src/server/emeterai-finalizer.ts`, and `src/server/public-proposal-actions.ts`.
  - **Firestore Collections & Security Invariant**: `chapter_sponsors` (master partners directory), `event_sponsor_confirmations` (event-bound brand asset confirmations), `sponsor_proposals` (tokenized proposal tracking and decisions), `sponsor_documents` (tokenized Invoices, Quotations, LOAs, and MoUs with public counter-signature updates), `partner_signed_documents` (externally uploaded partner PDFs signed with visual placements, optional audit trail page, R2 bucket URL, X.509 PKCS#7 / SHA-256 verification metadata, and optional Resmi.ID PERURI e-Meterai stamping fields), and `site_config/sponsor_document_templates` (master banking/signatory/clause templates). Documented and authorized in `firestore.rules`.
  - **Partner PDF Signage & X.509 E-Certificate (`Sign Partner PDFs` tab)**: Executive Organizers can upload partner PDFs (`<= 15 MB`), render pages locally via `pdfjs-dist` (`/pdf.worker.min.mjs`), create transparent PNG signatures via **Initials / Typed Name**, **Freehand Draw**, or **Upload / Saved Organizer Signature**, drag & resize placements across pages (`0°/90°/180°/270°` + CropBox-aware), optionally append an A4 Certificate of Completion & QR audit page, embed a real **PKCS#7 (`adbe.pkcs7.detached`)** X.509 signature via Cloudflare Worker secrets (`PDF_SIGNING_P12_BASE64`, `PDF_SIGNING_P12_PASSPHRASE` — with graceful `hash_only` SHA-256 fallback), upload the signed PDF to Cloudflare R2 (`community-dashboard/partnership/signed-documents/` on `assets.gdgjakarta.org`), email the bucket URL via n8n, and verify bit-for-bit integrity locally at `/partnership/signed-documents/[token]`.
  - **Official PERURI e-Meterai via Resmi.ID (`Sign Partner PDFs`)**: Optional per-document e-Meterai stamping (max 1 box per PDF, fixed aspect ratio with TL/TR/BL/BR corner snaps, and PERURI `document_type` selector defaulting to `Surat Perjanjian`) configured via `RESMI_API_KEY` (`dk_test_` sandbox or `dk_live_` production with Rp10.500 confirmation modal) and `RESMI_WEBHOOK_SECRET`. Submissions run asynchronously after visual + P12 signing; `POST /api/webhooks/resmi-emeterai` stages stamped PDFs and manifests in R2 (`community-dashboard/partnership/emeterai-staging/`), while 3s organizer auto-polling (`syncPartnerEMeteraiStatusAction` / `finalizeEMeteraiDocument`) and public verification reads (`getPublicPartnerSignedDocumentByTokenAction`) finalize/surface the stamped PDF and 22-digit PERURI serial number, blocking partner emails while stamping is pending or failed (with 1-click **Retry Stamp**).
  - **Bevy Direct Integration**: Direct links to Bevy New Dashboard (`/dashboard/gdg-jakarta/sponsors/sponsors`), Old Dashboard (`/accounts/dashboard/#/chapter-642/sponsormanagement/sponsors`), and Event Sponsors (`/dashboard/gdg-jakarta/events/[eventId]/sponsors`). Direct creation via `POST /api/sponsor/` with draft invoice metadata, event tier mapping via `PATCH /api/event/[eventId]/` with dynamic keys (`sponsors_platinum-4`, `sponsors_gold-5`, `sponsors_silver-4`, `sponsors_bronze-4`, `sponsors_community-4`, `partners_list`, `media_partners`), and clean deletion via `PUT isActive: false` and chapter disassociation.
  - **Poster Logo Cropper & Direct Bevy Storage**: Replicates Bevy's "Adjust Image" modal with 16:9 wide rectangular framing, 1x-3x zoom slider, pan/drag, and canvas PNG blob upload via `/api/events/upload-sponsor-logo` directly to Bevy's `/api/image/` (no secondary Cloudflare R2 storage per user instruction). Includes `sanitizeBevyLogoUrl` to unwrap double-nested Cloudinary URLs.
  - **Public Self-Service Confirmation (Event & Non-Event)**: Gated public URLs `/events/[eventId]/partner-confirmation?token=[shareToken]` and `/partnership/partner-confirmation?token=[shareToken]` supporting Section 1 (Company Details & Poster Logo) and Section 2 (Invoicing & Internal Contact including `company_legal_name`, `company_address`, `contact_title`) with "Load My Response" email lookup, default `"partner"` tier assignment, and 1-click organizer Bevy sync.
  - **Tokenized Sponsor Documents (Invoice V2, Quotation V1, LOA V2)**: Organizer-only `"Document Templates"` tab in `/dashboard/partnership` configuring global banking, signatories, numbering patterns (`{{year}}/INV/{{seq}}`, `{{seq}}/QUO/GDGJKT/{{romanMonth}}/{{year}}`), and legal clauses. Per-sponsor `"Documents"` modal (`SponsorDocumentsDialog`) generates customizable Invoices, Quotations, and LOAs with dynamic line items, deliverables, 1-click **Prefill Invoice from Quotation** (via Quotation row action or Invoice editor selector, storing `source_quotation_id` / `source_quotation_number`), email dispatch via n8n, and shareable A4 PDF & online counter-signature portal at `/partnership/documents/[token]`.
  - **Event Proposal Email Template & Decision Portal**: Dedicated `event_proposal` template in Email Templates Tab with live editor, n8n webhook dispatch (`/webhook/api/send-email`), and interactive public decision portal at `/partnership/proposals/[token]` where sponsors can review the event deck and record "We Want to Tap In!" or "Decline".

- **Transactions & QRIS Payments Dashboard with Email Status Tracking (`/dashboard/payments`)**:
  - **Routes & Actions**: `src/app/(main)/dashboard/payments/page.tsx`, `src/app/(main)/dashboard/payments/_components/payment-transactions-dashboard.tsx`, `src/app/(main)/dashboard/payments/_components/transaction-detail-dialog.tsx`, `src/app/api/webhooks/payment/route.ts`, and `src/server/payment-actions.ts`.
  - **Payment & Email Tracking Invariant**: Captures incoming DOKU QRIS webhook updates, persists transaction records into Firestore collection `payment_transactions`, and updates matching `event_registrations` / `event_merchandise_orders` with `payment_email_status` (`"sent" | "not_sent" | "failed" | "pending"`), `payment_email_sent_at`, and `payment_email_recipient`.
  - **Organizer UI**: Live KPI cards (Total Revenue, Total Transactions, Successful QRIS Count & Conversion, Email Dispatch Rate), multi-field search (invoice, name, email, phone, bank issuer), payment & email status dropdown filters, quick-copy invoice buttons, and detailed transaction inspect dialog with collapsible raw payload inspector.
  - **n8n QRIS Listener Workflow**: Refactored with human-readable node names (`DOKU Payment Webhook`, `Wait 15s Delay`, `Check Duplicate Invoice`, `Save Payment to Data Table`, `Send Internal Payment Email`, `Prepare Sub-workflow Payload`, `Trigger Dashboard Sync Workflow`), updated internal formula references (`$('DOKU Payment Webhook')`), and connected sub-workflow dispatch relaying verified `email_status: "sent"`.

- **Speaker Confirmation, Interactive Handbook & Bevy Sync (`/dashboard/events/[eventId]` -> Speakers)**:
  - **Routes & Actions**: `src/app/(external)/events/[eventId]/speaker-confirmation/page.tsx`, `src/app/(external)/events/[eventId]/speaker-handbook/page.tsx`, `src/app/(main)/dashboard/events/[eventId]/_components/speakers-tab.tsx`, and `src/server/speaker-confirmation-actions.ts`.
  - **Event-Bound Confirmation Form & Self-Service Editing**: Collects speaker profile (name, email, WhatsApp, job title, company, avatar, social), talk details (title, type, Google ecosystem), and logistics (slides URL, unisex T-shirt size / custom swags, dietary requirements) gated behind an opaque event token (`spk_...`). Uses deterministic document IDs (`spkconf_${eventId}_${sanitizedEmail}`) so speakers who already submitted can click **Edit Response**, re-submit with the same email, or use **Load My Response** (`lookupSpeakerConfirmationByEmailAction`) to prefill and update their submitted response.
  - **Dashboard Speaker Avatar & View Details Modal**: Each speaker item in `SpeakersTab` displays their avatar (`speaker_profile_url`) and an **Eye (`View Details`)** action that opens a comprehensive modal displaying all submitted confirmation fields, social links, talk description, biography, swag selections, dietary restrictions, and timestamps.
  - **Automated Invitation Email & Handbook**: Dispatches speaker invitation email immediately via n8n (`/webhook/api/send-email`) featuring session details, checklist, and direct link to the event's interactive Speaker Handbook (`/events/[eventId]/speaker-handbook`). Includes official 16:9 Google slide deck templates (`https://gdgjakarta.org/gdg-slide-template` and `https://gdgjakarta.org/devfest26-speaker-template`).
  - **Google Calendar Invite Automation**: Optionally triggers n8n webhook to create Google Calendar event on `info@gdgjakarta.org` if missing and send speaker invites for their stage slot.
  - **Bevy People Integration**: 1-click organizer action to create or update speakers in Bevy event people roster using authenticated session spoofing (`POST /api/person/` and `PATCH /api/person/{id}/`).

- **Beautified Changelog & "What's New" Dialog with Semantic Versioning (`CHANGELOG.md`)**:
  - **Single Source of Truth (`CHANGELOG.md`) & Typed Configuration (`src/config/changelog.ts`)**: Structured changelog releases track version numbers (`v1.0.0` - `v1.0.6`), release dates, category pills (*Added*, *Fixed*, *Improved*), and commit milestones.
  - **Automatic Diff Modal (`WhatsNewAutoTrigger`)**: Mounted in dashboard layout (`src/app/(main)/dashboard/layout.tsx`). On load, checks browser `localStorage` (`gdg_last_seen_app_version`). If never seen, displays updates since Nov 2, 2026; if previously viewed, shows diff entries (`> lastSeenVersion`). Automatically sets current version upon dismissal.
  - **3-Dots Navigation Trigger (`nav-user.tsx`)**: Organizers and members can manually view the complete changelog history via the **Changelog** item in the sidebar footer user menu with interactive version filtering.
  - **Milestone Git Tags**: Annotated git tags (`v1.0.0` through `v1.0.6`) mark milestone commits across the repository.

- **System Health & Docker Operations (`/dashboard/health`)**:
  - **Routes & Actions**: `src/app/(main)/dashboard/health/page.tsx`, `src/app/(main)/dashboard/health/_components/system-health-dashboard.tsx`, `src/server/system-health-actions.ts`, and `src/app/api/system-health/backup/route.ts`.
  - **GCP Jakarta (`e2-medium`, `asia-southeast2-a`, `34.101.227.221`) + Cloudflare Edge + `gdg-ops-agent` Sidecar (`~/.zeabur-migration/gdg-jakarta/ops-agent.mjs`)**: Zero-dependency Node.js sidecar (~12 MB RAM) mounting `/var/run/docker.sock`, `/proc:/host/proc:ro`, and `/:/host/root:ro` alongside `gdg-gateway` (`nginx:alpine`). Authenticated via timing-safe `X-Ops-Secret` (`process.env.OPS_AGENT_SECRET`, never stored in Firestore).
  - **Container Lifecycle & Telemetry**: Provides 1-click container **Restart**, **Update Image** (pulls target/latest tag, recreates container preserving volumes/aliases, and prunes dangling images), **Start/Stop**, **Live Logs**, host **4 GB RAM / 2 GB Swap / 30 GB Disk / Docker Volume** meters, live HTTP/DB health probes, and **1-Click PostgreSQL Backup (`pg_dump -Fc`)** streaming.

- **Full-Chapter Member Search (`/dashboard/members`)**:
  - **Algolia Chapter Member Index (`searchBevyChapterMembers`)**: Bevy's `/chapter/{chapterId}/member/` endpoint does not filter by search query; instead, Bevy uses Algolia (`{index_prefix}_chapter_member_index_{index_suffix}` from `GET /api/config/algolia/` authenticated with `chapter_member_key`). `searchBevyChapterMembers` (`src/lib/bevy/client.ts`) and `searchBevyChapterMembersAction` (`src/server/bevy-actions.ts`) query this index across all chapter members (`filters: chapter_id={chapterId}`).
  - **Uncapped Firestore Member Merge & Debounced Search (`members.tsx`)**: Loads all Firestore `members` (`getFirestoreMembers()`) and runs a debounced (300ms) server-side Bevy Algolia search when typing in the search bar, merging matched chapter members into the table in real time.

- **Bevy Chapter Team Management (`/dashboard/members?tab=team` & `/dashboard/team`)**:
  - **Find User by Email (`GET /api/user/{email}`)**: Server action `findBevyUserByEmailAction` resolves user profile, avatar, numerical Bevy user ID (`#3386524`), and display name with verified green checkmark preview before adding.
  - **Add to Chapter Team (`POST /api/chapter/{chapterId}/team/`)**: Server action `addBevyChapterTeamMemberAction` enforces role selection (`Organizer` [role 1], `Team Member` [role 2], `Check-in Staff` [role 3]), custom title, `visible` on chapter page toggle, and `send_chapter_team_emails` toggle. Uses session spoofing with `Referer: https://gdg.community.dev/dashboard/{chapterSlug}/settings/team` and `Auth-Type: AUTHORIZED`.
  - **Edit Team Member (`PUT /api/chapter/{chapterId}/team/{teamMemberId}/`)**: Server action `updateBevyChapterTeamMemberAction` and `EditTeamMemberDialog` trigger when clicking any member card or pencil action. Organizers can modify first name, last name, custom title, role (Organizer/Team Member/Check-in Staff), `visible` toggle, and `send_chapter_team_emails` toggle with live cache revalidation.
  - **Drag-and-Drop Reorder (`PATCH /api/chapter/{chapterId}/team/`)**: Server action `reorderBevyChapterTeamAction` and `SortableTeamMemberCard` powered by `@dnd-kit`. Organizers can reorder members using drag handles or gestures. Order changes are tracked with dirty-state management and persisted via `FloatingSaveBar` with payload `{"order": [id1, id2, ...]}` matching Bevy's API specification.
  - **Delete with Confirmation (`DELETE /api/chapter/{chapterId}/team/{teamMemberId}/`)**: Server action `deleteBevyChapterTeamMemberAction` and `DeleteTeamMemberDialog` prompt organizers with destructive confirmation modal before revoking chapter team access.
  - **Team Roster & UI Composition**: Dedicated `ChapterTeamTab` under `/dashboard/members?tab=team` (convenience redirect `/dashboard/team`) with member search, live refresh, role badges, hidden indicator (`EyeOff`), and masked emails (`d**********@gmail.com`). Linked directly from the Organizer home `CommunityOrganizersWidget`.

- **Partner & Sponsor Voucher Redemption Reports (Zero-Leak Live Sharing)**:
  - **Opaque Share Token (`/vouchers/report/[shareToken]`)**: Generates an unguessable 24-character token (`vshr_...`) stored on `event_vouchers` (`partner_share_token`). Document ID (`{eventId}_{code}`) and promo code are NEVER exposed in the public URL to prevent attendee voucher code leaks.
  - **Access Code Enforcement**: Access to the report is gated behind an organizer-configurable access code (`partner_access_code`, e.g. `GDG-XXXXXX`). Partners can enter it in the access gate or organizers can share direct links with `?code=GDG-XXXXXX`.
  - **Anti-Leak Display Protection**: Optional `partner_show_voucher_code` toggle (defaults to false). When false, the report masks the promo code as `DEV****50` so partner presentations or screenshares do not leak the code to attendees.
  - **Server-Side PII Masking**: Handled exclusively in `getPartnerVoucherReportAction` (`src/server/voucher-partner-actions.ts`) using `src/lib/security/pii-mask.ts`. Raw emails (`fa***n@gmail.com`), full names (`Muhammad F*** T***`), and phone numbers (`+62 812-****-**89`) are masked on the server before dispatching data to the client, preventing attendee scraping.
  - **Organizer Controls**: Integrated into `VoucherDialog` (`voucher-dialog.tsx`), `VouchersTab` (`vouchers-tab.tsx`), and `VoucherRedemptionsDialog` (`voucher-redemptions-dialog.tsx`) with instant link copying, access code regeneration, and visual status badges.

- **Organizer Registration Cancellation with Mandatory Reason**:
  - Cancelling attendees from the dashboard (single attendee action and batch cancellation in `registrants-tab.tsx`) requires a non-empty cancellation reason input.
  - The reason is propagated to `sendCancelAttendeeEmailAction` and `deleteEventRegistrationAction` (passed into DOKU payment cancellation payloads if active payment exists).
  - The `cancelled` email template renders `<p><strong>Reason for Cancellation:</strong><br>{{ $('event-params').item.json.cancellationReason }}</p>` inside `.alert-box`.
  - Backward compatibility helper `ensureCancellationReasonInCancelledHtml` automatically injects this block into existing Firestore event templates, and template interpolation formats multi-line reasons using `<br>`.
  - Manual template test sender (`send-template-email-dialog.tsx`) and sample data config drawer (`configure-template-data-dialog.tsx`) also enforce / provide simulation for the cancellation reason.

- **Configurable Voucher Scope ("Bundle Only", "All Items") & Eligible Item Checklist**:
  - `VoucherAppliesTo` supports `"all" | "ticket" | "bundle" | "merchandise"`.
  - `EventVoucher` supports optional item checklists (`eligible_ticket_ids`, `eligible_bundle_ids`, `eligible_merchandise_ids`). When null or omitted, all items within the active scope are eligible.
  - In `VoucherDialog`, organizers can select **"All Items"** (Tickets, Merch & Bundles), **"Tickets Only"**, **"Bundle Only"**, or **"Merch Only"**. An interactive checklist panel below Discount Scope lists the event's items filtered to the active scope, allowing organizers to customize which tickets, bundles, or merchandise items are checklisted.
  - On the registration form (`event-registration-modal.tsx`), when a voucher is applied, checklisted items are enabled and selectable, while unselected items are disabled with an informative prompt.

- **Total Registered Attendee card**: `registrant-statistics.tsx` overview shows approved + `paid_and_registered` (+ attended/confirmed/registered) as one card; clicking applies the `registered_attendees` status filter handled in `registrants-tab.tsx`. Documented in the Status & Metric Guide.

- **Public & Member Event Listings Exclude Hidden and Test Events**: `getBevyChapterEvents(..., includeHidden = false)` and `getFirestoreEvents(..., includeHidden = false)` filter out both `is_hidden` (`hidden`) and `is_test` events. Applied across `/events` (`events/page.tsx`, `events-directory.tsx`), `/` (`page.tsx`, `featured-events-section.tsx`), and `/dashboard/member` (`member/page.tsx`, `member-events-list.tsx`). Direct event links (`/events/[eventId]`) and organizer views remain accessible.

- **Merchandise Delivery Configuration Dialog & Configurable Production/Shipping Timeline**:
  - Moved delivery configuration (fee amount in IDR with quick presets and payment environment: Live Production vs Development / Sandbox) into a modal dialog (`MerchandiseDeliveryConfigDialog`).
  - Added configurable **Production & Quality Check Duration** (weeks, default 3) and **Courier Delivery Duration** (weeks, default 1) alongside optional custom announcement notes (`merchandise_delivery_lead_time_weeks`, `merchandise_delivery_shipping_time_weeks`, `merchandise_delivery_notes`).
  - Accessible via a dedicated **Configure** button on the Merchandise Delivery tab (`merchandise-delivery-tab.tsx`).
  - Synchronizes changes in real-time across the dashboard via `updateEventMerchandiseDeliveryConfigAction` and optimistic window events (`gdg:merchandise-delivery-env-change`, `gdg:merchandise-delivery-fee-change`, `gdg:merchandise-delivery-timeline-change`).
  - Transparently displays fulfillment timelines in `MerchandiseDeliveryRequestDialog`, `MerchandiseDeliveryStatusDialog`, and event card action panels so attendees know creation/QC takes ~3 weeks if stock is out of quota followed by ~1 week for courier delivery.
  - **Merchandise Delivery Counters**: `EventDetailHeader` (`event-detail-header.tsx`) displays live total and pending delivery counts (`<total> Merchandise Delivery (<pending> pending)`) alongside Refunds, and `EventDetailTabs` (`event-detail-tabs.tsx`) renders the amber counter badge on the **Merchandise Delivery** tab trigger.

- **Email Templates & Thermal Printers Ref & ID Alignment**:
  - Accepted / Ticket Confirmation email templates (`DEFAULT_ACCEPTED_EMAIL_HTML`) render the Attendee ID (`ID: {{ $('Add Bevy Attendee API').item.json.id }}`) directly beneath the Attendee Ref Code (`Ref: {{ $('Add Bevy Attendee API').item.json.attendee_code }}`).
  - Dynamic n8n webhook payload sanitizers (`adjustBodyEmailForApprovedWebhook`) and template parsers (`interpolateTemplateHtml`, `ensureAttendeeIdInAcceptedHtml`) preserve both ID and Ref code tags.
  - Thermal badge print templates render stacked reference badges (`REF: [[ticketCode]]` and `ID: [[attendeeId]]`), supported across default label templates, Monaco editor palettes, and auto-print queue generators.

- **Thermal Printers & Label Station (`/dashboard/printers`) & Per-Event Printer Templates**:
  - **Routes & Components**: `src/app/(main)/dashboard/printers/page.tsx`, `src/app/(main)/dashboard/printers/_components/printers-dashboard.tsx`, `src/app/(main)/dashboard/printers/_components/label-html-editor-preview.tsx`, and `src/app/(main)/dashboard/events/[eventId]/_components/event-printer-tab.tsx`.
  - **Per-Event Printer Templates & Form Questions**: Each event can configure its own thermal badge dimensions, orientation, and HTML badge template under the **Badge Printer** tab in `/dashboard/events/[eventId]`. Organizers can drag & drop answered registration form questions (`[[<question_id>]]`, `[[answers.<question_id>]]`, `[[question:<question_id>]]`) into the badge HTML template.
  - **Core Utilities**: `src/lib/printers/types.ts`, `src/lib/printers/templates.ts`, and `src/lib/printers/qr-svg.ts` (self-contained ISO/IEC 18004 SVG QR generator for `eventId:attendeeId`). `renderLabelTemplate` interpolates custom question answers from registration data alongside standard tokens.
  - **Check-In Integration**: `src/app/(main)/dashboard/events/[eventId]/_components/qr-checkin-scanner-dialog.tsx` checks event-specific `printer_config` first (falling back to system settings) when auto-printing badges on attendee check-in.
  - **Firestore & Kiosk Printing**: Persists system configuration in `system_settings/printer`, event configuration in `events/{eventId}.printer_config`, and print jobs (`MAX_STORED_PRINT_JOBS = 30`) in `system_settings/printer_queue`.

- **Local Print Worker & Native macOS Menu Bar App (`GDG Print Station.app` v2.4.0)**:
  - **Native macOS Menu Bar App (`scripts/print-worker/macos-app/GDGPrintStation.swift`, `LSUIElement = true`)**: Replaces the 43.7 MB Terminal-dependent Node SEA CLI worker with a ~320 KB native Swift macOS Menu Bar app (`/Applications/GDG Print Station.app`) using warm in-process `WKWebView.createPDF` (~100ms per label, zero Chrome dependency, zero Terminal window kept open). Automatically cleans up any legacy `~/.gdg-print-worker/bin` or LaunchAgent on launch.
  - **MacBook Notch & Non-Notch Floating Dynamic Island HUD (`NotchDynamicIslandController`)**: Smoothly expands a non-activating top-center HUD (`NSPanel`) from the MacBook camera notch (or manifests as a floating top-centered Dynamic Island pill on iMac, Mac mini, Mac Studio, or external monitors) whenever a print job starts (`"Printing badge for <Attendee Name>…" -> "<Printer Name>"`), transitions to `"Printed <Attendee Name>"`, and retracts without stealing keyboard focus.
  - **One Laptop Entry, 2+ Parallel Assigned Printer Queues (`use-print-station.ts`, `print-station-provider.tsx`)**: Uses hardware `IOPlatformUUID` (`device.id`) + `localStorage` (`gdg_print_station_device_id`) and cross-tab leader election (`BroadcastChannel` + lease) so multiple tabs or browsers (Safari + Chrome) never create duplicate laptop stations. Each laptop supports 2+ USB printers in parallel (`${deviceId}::${printerName}`), claiming distinct jobs in Firestore transactions without duplicating paper. Mounted globally via `<PrintStationGlobalRunner />` in `src/app/(main)/dashboard/layout.tsx`.
  - **Universal Check-In -> Print Queue Enqueue (`src/lib/printers/checkin-auto-print.ts`)**: Checking in an attendee from QR Scanner (`main_checkin`), Registrants table (`handleToggleCheckIn`), or the active Print Station's real-time `event_registrations` watcher deterministically enqueues `job_${eventId}_${registrationId}` into `print_jobs` with `paper_width_mm`, `paper_height_mm`, and `orientation` stored on the job.

- **Multi-Laptop Print Stations & Job Assignment**:
  - Every open dashboard tab (`usePrintStation` in `src/app/(main)/dashboard/printers/_components/use-print-station.ts`) heartbeats its laptop to `print_workers/{stationId}` (computer name, model, OS, worker version, printers + status). The worker's `GET /health` now returns `device` and `POST /print` accepts an optional `printer` to pin a job to one printer (worker v2.3.0; older workers still work).
  - Print jobs are one document each in `print_jobs/{jobId}` (replaces the array in `system_settings/printer_queue`). With Start Print Station on, each idle printer claims the oldest pending job in a Firestore transaction (`claimPrintJob`), so one job is held by exactly one printer on one laptop and records `assigned_station_*`, `assigned_printer`, `attempts[]`.
  - Failed prints retry on another online printer (max 3, failed printer excluded) and are otherwise marked `failed` with error + attempt history and a Retry button; jobs held by a laptop that stopped responding are failed (never auto-reassigned, to avoid duplicate labels). UI: Workers & Printers card (`print-stations-card.tsx`) and Printed on / Retry in the Print Queue tab. Identical printers share one USB serial (same CUPS device URI) and must be pinned per USB port with `location=` (setup warns; see item 11). Details in `ai-guidelines/feature/printers.md` (item 11).

- **Badge Name Fitting & Safe Templating**:
  - `src/lib/printers/name-fit.ts` holds `escapeHtml`, `shortenName` / `initialsOf` and the in-page fit script injected by `injectNameFit` (called from `buildPrintDocument` and the editor preview). For every `.attendee-name` / `[data-fit-name]` element it tries the full name, then only the last word as an initial (`Muhammad Fachridan T.`), then one more word from the back each time (`Muhammad F. T.`), and finally all initials (`M. F. T.`), keeping the first that fits in 2 lines (`data-fit-lines`). The font size is left alone by default; set `data-fit-min="6"` (pt) on the element to also allow shrinking before abbreviating. A single word is truncated with `…` instead. Works for the worker (headless Chrome), the iframe path and the preview, so saved templates need no change.
  - New template tokens `[[nameShort]]` (last word as initial) and `[[nameInitials]]` (also in the Monaco token palette) for manual control.
  - `renderLabelTemplate` now HTML-escapes every inserted value (including `[`/`]` so a value can never be re-read as a token) and substitutes with function replacers so `$&` in a name is literal. Previously a name with `<` or `&` could break the label.

- **Payment Policy CMS (`/dashboard/faq` -> Payment Policy Page)**:
  - **Firestore Model & Storage**: Persisted in `content_settings/payment_policy`. Validated in `firestore.rules` for fields `header`, `notice`, `sections`, `channels`, `contact`, `updatedAt`, `updatedBy`.
  - **Hooks & State**: Handled via `usePaymentPolicyContent` (`src/lib/content/hooks.ts`) and `DEFAULT_PAYMENT_POLICY_CONTENT` (`src/lib/content/defaults.ts`). Auto-revalidates `/payment-policy`, `/faq`, and `/dashboard/faq`.
  - **Organizer CMS Dashboard**: Integrated into `src/app/(main)/dashboard/faq/_components/payment-policy-editor.tsx` and `payment-policy-section-dialog.tsx` as a dedicated tab under `/dashboard/faq`. Supports structured section editing, ordering, active/hide toggling, callout banners, and `FloatingSaveBar`.
  - **Public Display**: Rendered dynamically via `src/app/(external)/payment-policy/_components/payment-policy-view.tsx` with zero layout shift from default SSR baseline.

- **Live Agenda (`/events/live-agenda`)**:
  - Public live board (no login, inside the `(external)` layout with the public header/footer; fullscreen hides them), to be linked later from the member My Events dashboard (the entry button is not built yet). Desktop layout is a 3-column grid; the time/stages block (`current-time-column.tsx`, `lg:col-start-2`): DevFest logo, a ticking WIB clock, and per stage (`<h2>` "<name> Track", `<h3>` agenda title) the agenda running now, else the next one, else the last one (badge: Happening now / Up next / Finished); below the stages, "See full agenda here" with a link to `LIVE_AGENDA_FULL_AGENDA_URL` (`https://gdgjakarta.org/devfest26`).
  - **Venue map (left column)**: `venue-map-column.tsx` shows `<h2>` "Venue Map" on top, the venue map image, then a `<h3>` hint below it (image: `LIVE_AGENDA_VENUE_MAP_URL`, `assets.gdgjakarta.org/devfest/instagram-post-21.png`), `lg:col-start-1`.
  - **Feedback section (right column)**: `feedback-column.tsx` shows `<h2>` "Thank you for attending <event name>" on top, a QR (self-contained `generateQrSvgDataUrl`) linking to `LIVE_AGENDA_FEEDBACK_URL` (`http://gdgjakarta.org/feedback`), also clickable, then `<h3>` "Please take a moment to fill our feedback form" below it. Event name is the unique titles of the shown events joined with " & ". Pinned to the 3rd grid column on desktop (`lg:col-start-3`); 
  - **Fullscreen + theming**: the view container (`live-agenda-view.tsx`) has a fullscreen toggle (Fullscreen API) and paints its background from the `--live-agenda-bg` CSS variable, set from `LIVE_AGENDA_BACKGROUND_URL` / `LIVE_AGENDA_LOGO_URL` in `src/lib/events/live-agenda.ts` (`assets.gdgjakarta.org/devfest/background.png` and `devfest-logo.png`). Text is white on the green background regardless of light/dark theme.
  - `page.tsx` picks the nearest Bevy published event that is running or still ahead (end day >= today in `Asia/Jakarta`), plus any other event starting the same day; `?eventId=<id>` pins one event regardless of date (preview / future button target). Stages come from `buildUnifiedAgenda` groups (a single generic "Agenda Schedule" group takes the event title), so "Conference" / "Seminar" are either two groups of one event or two events.
  - `src/lib/events/live-agenda.ts` holds the pure logic: `buildLiveAgendaStages`, `parseTimeLabel` (handles "09:05 WIB", "08:15 WIB - 12:00 WIB", AM/PM, WITA/WIT shift), `getStageHighlight` (missing end time = next agenda start, last agenda = +60 min; times are compared with the clock only on event days: before the event day it shows the first agenda as Up next, after it the last one as Finished, via `getEventPhase`). Items with unparseable times are skipped.

- **Google Drive Venue Ticket Distribution & Google Sheets Picker**:
  - **Google Drive OAuth (`src/lib/google-drive/venue-tickets.ts`)**: Authenticates the signed-in organizer via `GoogleAuthProvider` (`https://www.googleapis.com/auth/drive` scope) and caches the OAuth `accessToken` in `sessionStorage` (~50 mins) so private Drive folders and spreadsheets accessible to that organizer work without making folders public.
  - **Deterministic 1-to-1 Venue Ticket Mapping (`venue-ticket-drive-dialog.tsx`)**: Organizers paste a Google Drive folder link under the **Venue Tickets** button in `registrants-tab.tsx`. `listDriveFolderPdfs` lists non-trashed files sorted in natural filename order (`1.pdf`, `2.pdf`, …, `10.pdf`) and `computeSequencePdfAssignments` maps them 1-to-1 to confirmed registrants (`approved`, `paid_and_registered`, `registered`, `attended`) sorted ascending by `registered_at`, preserving already-sent tickets (`venue_ticket_sent_at`) while remapping unsent registrants and clearing stale assignments on cancelled registrants via **Sync Registrants & Remap**. Includes a dedicated **Save Pass** button for `vehicle_ticket_url` (disabled when pristine) and a bulk **Check Drive Access** action (`checkDriveReaderPermission`) that verifies active Drive permissions, preserves `Shared` status for confirmed attendees, and exposes a direct **Grant Access** button when an attendee lacks reader permission.
  - **Validation & View-Only Permission Grant Before Email Delivery**: `ApplicantDetailDialog` displays a **Venue Ticket** card showing `#sequence`, filename, link, `Shared`/`Sent` badges, a manual override dropdown, and a **"Grant Access & Send Venue Ticket"** button. Before dispatching the email (`sendQuickEmail` with `venueTicketHtmlTemplate`), `grantDriveReaderPermission` calls Drive API v3 `permissions.create` (`role: "reader"`, `type: "user"`, `emailAddress: registration.member_email`) and records `venue_ticket_shared_at` and `venue_ticket_sent_at`.
  - **"Venue Ticket" Email Template (`/dashboard/email-manager`)**: Added `id: "venue_ticket"` (`name: "Venue Ticket"`, `category: "rsvp"`, `badge: "Venue Pass"`) under the **RSVP & Tickets** group with `[[VenueTicketUrl]]`, `[[VenueGuideUrl]]` (how to get to the venue link), and `[[VehicleTicketUrl]]` (vehicle / parking pass link) placeholder support (if `VehicleTicketUrl` is empty, the `🚗 Vehicle / Parking Pass` row is automatically stripped from the email). The Email Composer features a floating **Save as Template** action button (`fixed right-6 bottom-6`) with **Save as Current Template** (overwrites active custom or pre-built template via `saveFeatureTemplateOverride`) and **Save as New Template** options.
  - **Searchable Google Sheets Picker (`email-blast-form.tsx`)**: In **Emails → Google Sheets Import**, organizers can browse/search their **Recent Spreadsheets** via a searchable Drive dropdown (`listDriveSpreadsheets`) or paste a `Spreadsheet URL` manually; `fetchSheetsList` and `fetchSheetHeaders` accept the optional OAuth `accessToken` to read private sheets.
- **Auto-Import Bevy-Only Attendees on Sync (`syncBevyAttendees` in `registrants-tab.tsx`)**: Clicking **Sync Bevy Check-Ins** now automatically imports attendees manually added on Bevy who aren't yet in Firestore (`event_registrations`) as `approved` (`id: "bevy_<id>"`) via `updateRegistrationCheckInAction`, alongside syncing check-in states and `bevy_attendee_id` / `attendee_code` for existing registrants.
- **Manual Registrant Addition with Bevy & DOKU Payment Link Options (`add-manual-registrant-dialog.tsx`)**:
  - Organizers can manually add an attendee from the **Registrants** tab via the **Add Registrant** button.
  - Inputs are strictly configured for **Full Name**, **Email**, and a grouped **Ticket / Bundle Selection** dropdown listing active ticket tiers and active bundle packages.
  - Features two smart action buttons:

- **Create Bevy Event with External Registration & Short Link Sync**:
  - **Create Event Dialog (`create-event-dialog.tsx`)**: Added in `/dashboard/events` header next to "Open in Bevy". Allows organizers to create events directly on Bevy configured with `event_type: 40` (External registration).
  - **Initial URL Mapping**: Upon creation, `custom_tickets_url` defaults to `https://gdgjakarta.com/events/{eventId}`, ensuring tickets and attendees are managed inside the dashboard.
  - **Automatic Short Link Sync (`generateEventShortLinkAction`)**: When an organizer generates a Short.io short link for an event's Live Page (`https://s.gdgjakarta.org/...`), Bevy's `custom_tickets_url` is automatically updated via `PATCH /api/event/{eventId}/` so attendees clicking RSVP or Get Tickets on Bevy are routed directly through the short link.
  - **Event Mutations (`src/lib/bevy/client.ts` & `src/server/bevy-actions.ts`)**: `createBevyExternalEvent`, `updateBevyEvent`, `createBevyEventAction`, and `updateBevyEventAction` with session spoofing, automatic cache invalidation (`eventsLkgCache.clear()`), and path revalidation.
    - **Add Directly**: Always available. Directly invokes the n8n Add Attendee to Bevy API webhook (`/webhook/api/add-bevy-attendee`) with interpolated confirmation emails, issues Bevy attendee codes, and saves the attendee in Firestore (`event_registrations`) as confirmed (`approved` or `paid_and_registered`).
    - **Generate Payment Link**: Automatically shown when a paid ticket or bundle is detected (`price > 0`). Creates a pending registration (`waiting_for_payment`), generates a DOKU payment invoice via `generatePaymentLinkAction`, and emails the payment checkout link to the attendee.


- **Throttled Bulk Email Blasts (n8n `Send Bulk Email API` + `Bulk Email Sender Worker`) & Single-Send Guard**:
  - **Why**: Google Workspace SMTP relay allows 10,000 unique recipients / 24h per user, shared between blasts and transactional mail from `info@gdgjakarta.org`.
  - **Ingest (`a4KjxFIayiWXJtok`, `/webhook/api/send-bulk-email`, same payload)**: Deduplicates emails, inserts `pending` rows into n8n Data Table `bulk_email_recipients` and a `queued` row into `bulk_email_campaigns`, then responds right away with `{ campaignId, totalRecipients, duplicatesRemoved, estimatedDays }`. `sendEmailBlast` returns `campaignId`.
  - **Worker (`DN8u2fdGriBSUTUM`, every 15 min)**: Sends the oldest queued campaign in batches of 10 (5s wait), max 200 per run, and stops at 9,000 per rolling 24h (`bulk_email_send_log`), leaving ~1,000/day for transactional mail. Marks each row `sent`/`failed`. On a quota reply (`5.4.5`, `4.7.x`, `421`, `454`), the row stays `pending` and the worker pauses 3h (`bulk_email_worker_state`). `appendAttribution` is off.
  - **Per-Recipient Tokens**: `send-email-blast.ts` keeps extra recipient keys via `catchall(z.string())` (`BulkEmailRecipient`); the worker replaces `[[Key]]` exactly (strings only, `String(...)` booleans first). `queueQuickEmailBulk()` and `queueAttendeeNoticeBlastAction()` render notices once per template key using `__GDG_BULK_*_7c41__` sentinels that are swapped back to `[[Name]]` / `[[Email]]` / `[[InvoiceNumber]]` / `[[PaidAmount]]` / `[[SessionName]]` / `[[CancellationReason]]`.
  - **Guard (`src/lib/email-rate-limit.ts` + `BulkEmailSwitchDialog`)**: `SINGLE_SEND_BULK_THRESHOLD = 50` (ask before looping the Send Email API), `SINGLE_SEND_MAX_RECIPIENTS = 300` (single-send refused). Guarded surfaces: batch reject, waitlist, resend interest, cancel (reason preserved), and Venue Ticket bulk delivery. Payment-link regeneration uses the warn-only `bulkUnavailableReason` mode because each URL is unique. Batch approve stays transactional through the Bevy webhook. Details in `ai-guidelines/feature/bulk-email.md`.
  - **Failure Alerts (`GDG Jakarta Shared Error Workflow`, `RmrmdKQSSJoSERDG`)**: One shared Error Trigger → `Set Error Details` → SMTP relay alert to `info@gdgjakarta.org`, linked via `settings.errorWorkflow` on both the ingest and the worker (no in-workflow Error Trigger). The old Gmail API branch was dropped because that OAuth credential's Google Cloud project was deleted; keep the relay branch only.
  - **Dashboard Campaign Views (`/dashboard/email-manager` → Campaign Progress)**: `bulk-email-status.ts` reads three published n8n webhooks — `Bulk Email Status` (`ogzESzkwyNXIAiwn`), `Bulk Email Campaigns` (`NvsCUXP18AREZU3J`), `Bulk Email Recipients` (`4XYv8LeGIoPi18fi`) — and `Bulk Email Retry` (`tuRrdRjIChsbEVRS`) resets failed recipients on completed campaigns only (409 otherwise). `retryBulkEmailCampaignAction` is wired to the **Retry failed (n)** button in `bulk-email-campaign-progress.tsx` (footer, next to Detach event): shown only while the campaign is `completed` with `failed > 0`, confirm-dialog gated, and it restarts the 30s poll through the `isPolling` state because the campaign returns to `queued`. `bulk-email-campaign-progress.tsx` polls every 30s only while `queued`/`sending`; the recipients panel is paginated with search and status filter. Shimmer skeletons (`Skeleton`), never spinners, for loading states.
  - **Daily Cap Surfacing (`Daily cap reached`)**: `_lib/bulk-email-budget.ts` + `fetchBulkEmailBudgetAction` read the dedicated `Bulk Email Budget` workflow (`TCD0sC2j8VHDro8I`, `/api/bulk-email-budget`), which returns the rolling 24h relay budget (`dailyCap`, `sentLast24h`, `budgetRemaining`, `nextBudgetReleaseAt`) from `bulk_email_send_log`. A campaign above one daily budget freezes at 9,000 with `status: "sending"`, so the panel now shows an amber **Daily cap reached** badge instead of a spinning "Sending", a "Daily relay budget (rolling 24h)" meter, and an alert naming the resume time (oldest logged batch + 24h) plus how many more daily budgets the queue needs. The campaign list mirrors the badge and adds a shared budget meter. Presentation only — the worker still resumes on its own. Never fold that log read into `Bulk Email Status`: the extra full-table read crashed it with out-of-memory (Cloudflare 502s for every caller).
  - **No-Event Campaigns & Event Unbinding**: `eventId` is optional end to end (`sendEmailBlast` schema, `email-blast-form`, resolver), chapter-wide segments (`chapter_members`, `chapter_members_never_registered`, `event_chapter_teams`) resolve without one via `audienceRequiresEvent()`, the composer starts on "No event" and never auto-selects `events[0]`, and the ingest falls back to the subject as `event_title`. The single-recipient path is no-event too: `sendQuickEmail` accepts an optional `eventId` (`z.string().optional().default("")`) and the confirm dialog labels an unbound send "No event bound" instead of inventing an event name. Existing campaigns can be unbound from their event with `Bulk Email Unbind Event` (`wX1GaADd7lBgGpwo`, `/api/bulk-email-unbind-event`, POST `{ campaignId }`), which clears only `event_id` — the worker renders `[[EventName]]` from `event_title`, so content is unchanged and only `[[EventId]]` renders empty for unsent recipients. The campaign list and progress panel label a no-event campaign by its **subject** (`campaignDisplayTitle`, gated on an empty `eventId`), never by the leftover `event_title`, because rewriting `event_title` mid-send would change `[[EventName]]` in emails not yet sent.

## Code conventions

- TypeScript strict mode is enabled. Use precise types and avoid `any`.
- Use the existing `@/` import aliases.
- Follow the Biome configuration: double quotes, semicolons, two-space indentation, sorted imports, and a 120-character line width.
- Avoid unnecessary dependencies.
- Keep changes focused and do not refactor unrelated files.

## Contributions

- Use conventional commit prefixes such as `feat:`, `fix:`, `refactor:`, `docs:`, and `chore:`.
- Include screenshots for new screens and material visual changes. Include mobile and dark-theme states when relevant.
- Explain new reusable patterns or dependencies in the pull request.
- Follow `CONTRIBUTING.md` for the contribution workflow.

- **Short.io Folder Management (`/dashboard/links`)**: When `SHORTLINK_PROVIDER=shortio`, Short.io's public API/SDK only supports list/get/create folders (no update/delete), so selecting a folder chip shows a **Manage folder in Short.io** deep link (`app.short.io/users/dashboard/{domainId}/folders/{folderId}/settings/general`) for rename/recolor/icon/delete; in `cloudflare` mode, folders are managed directly in D1 (`short_folders`).

- **Attendee & Speaker Event Feedback Forms (`/events/[eventId]/feedback`, `/events/[eventId]/feedback/speaker`, `/dashboard/feedback`)**:
  - **Auto-Provisioning & Templates**: `createBevyEventAction` non-fatally calls `ensureEventFeedbackConfig` (`src/server/feedback-service.ts`) to initialize `event_feedback_configs/{eventId}` with Attendee (`standard_meetup` / `devfest_multitrack`) & Speaker (`speaker_standard`) templates, canonical URLs, and optional `gdgjakarta.org` short links. `CustomQuestion` supports `linear_scale` and `rating_grid` in `sortable-question-card.tsx` + `syncEventSessionsToFeedbackQuestions`.
  - **Zero-PII Privacy & Consent Gate**: Public forms default to anonymous (`is_anonymous: true`); Name & Email are collected and stored ONLY when `!is_anonymous && contact_consent === true`. Both `sanitizeFeedbackSubmissionPayload` and `firestore.rules` (`event_feedback_responses`) reject/omit `respondent_name` and `respondent_email` keys otherwise.
  - **Post-Event Email Cron & Analytics**: `POST /api/cron/feedback-emails` fails closed on `CRON_SECRET || N8N_WEBHOOK_API_KEY` and dispatches due scheduled configs via n8n. `/dashboard/feedback` and the Event `Feedback` tab provide Present QR Mode (`feedback-qr-dialog.tsx`), Recharts visualizations, deterministic metrics, and on-demand zero-PII Gemini 3.5 Flash-Lite next-event insights (`GEMINI_API_KEY`).
  - **Hybrid Merch Claim Validation**: `submitFeedbackResponseAction` keeps `event_feedback_responses` zero-PII while optionally marking `event_registrations.feedback_submitted = true` (Option 1) and issuing a 1-time `event_feedback_claims/FBK-XXXXXXXX` QR pass with live WIB clock (Option 2), verified in `qr-checkin-scanner-dialog.tsx` (`merchandise_collection` mode) and `registrants-tab.tsx`. See `ai-guidelines/feature/feedback.md`.
