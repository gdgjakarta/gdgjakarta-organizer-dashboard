# Changelog

All notable changes to the **GDG Jakarta Dashboard** project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.1.46] - 2026-12-31

### Added
- **Inventory Label Item Description Alignment (`/dashboard/printers#inventory`)**: Added **Left / Center / Right** alignment controls (`itemDescriptionAlign`) for the multiline **Item Description** field, plus `optEnum` validation in `firestore.rules` (`isValidInventoryLabelConfig`).

### Fixed
- **Item Description Line Breaks on Saved Templates (`/dashboard/printers#inventory`)**: Converted newlines to `<br />` (after HTML escaping) with inline `white-space:pre-wrap`, alignment, and contrast styles so line breaks and text alignment render consistently even on previously saved custom templates.

---

## [1.1.45] - 2026-12-31

### Added
- **Inventory Label Optional Logo & Auto-Sizing Item Description (`/dashboard/printers#inventory`)**: Added an **Include Logo** checkbox (default checked). When unchecked, hides logo URL validation and shows a multiline **Item Description** textarea that replaces the logo box with script-free auto-fitted font sizing for both Horizontal/Vertical layouts and Light/Dark surfaces, plus `includeLogo` and `itemDescription` allowlist validation in `firestore.rules`.

---

## [1.1.44] - 2026-12-31

### Added
- **Editable Inventory Logo Presets & Item Name Sync (`/dashboard/printers#inventory`)**: Added an **Edit** button to update both built-in Brand Kit presets (stored as overrides in `inventory_logo_presets`) and custom presets, and automatically save the selected, added, or edited preset name as **Item Name**. **Restore Built-In** resets the template and built-in preset overrides while keeping custom presets.
- **Custom Inventory Label Tag Presets (`/dashboard/printers#inventory`)**: Added **Save as Preset** and inline `×` removal for organizer-saved label tag presets (`system_settings/printer.inventory_tag_presets`, capped at 30), plus the `inventory_tag_presets` allowlist rule in `firestore.rules`.

### Changed
- **Inventory Label Tag & Brand Kit Preset Defaults (`/dashboard/printers#inventory`)**: Renamed `Roll-Up` to `Roll-Up Banner`, added `e-Money`, `Stickers`, `Enamel Pin`, and `Pin` default label tag chips, and renamed the 6 Brand Kit logo presets to `GDG Jakarta - Primary Light/Dark`, `GDG Jakarta - Secondary Light/Dark`, and `GDG Jakarta - Tertiary Light/Dark`.

---

## [1.1.43] - 2026-12-31

### Added
- **Ticket Transfer FAQ & Payment Policy Guidance (`/faq`, `/payment-policy`)**: Added a step-by-step Registration FAQ explaining the Ticket Transfer with Signed Acknowledgement flow (eligibility, Giver initiation & e-signature, Receiver Google Sign-In & e-signature, optional organizer approval, QR rotation, and signed PDF verification) and updated the Commitment Fee transfer FAQ and Payment Policy to reflect official in-app transfers.

### Fixed
- **Ticket Transfer Claim & Verification Build Fixes (`/ticket-transfer/[transferId]`)**: Resolved TypeScript build and Biome lint issues in the ticket transfer claim and SHA-256 verification views, signature studio, and event dashboard transfer/registrant tabs.

---

## [1.1.42] - 2026-12-31

### Added
- **Custom Inventory Logo Presets (`/dashboard/printers#inventory`)**: Added an **Add Preset** dialog (with preset name, validated logo URL, layout, and surface toggles), custom preset deletion, grouped **Brand Kit** and **Custom Presets** selector items, `normalizeInventoryLogoPresets` sanitization (capped at 30 presets), and `inventory_logo_presets` Firestore rules allowlist on `system_settings/printer`.

### Improved
- **Inventory Label Header Actions Layout (`/dashboard/printers#inventory`)**: Aligned the Reset Default, Save Current as Default, Copies, and Print Inventory Label action toolbar to the end corner (`sm:ml-auto sm:justify-end`).

---

## [1.1.41] - 2026-12-31

### Changed
- **Email & Banner Asset URLs**: Updated all references of `gdg-sign-bubble-transparent.png` to `/gdg-jakarta/logo/gdg-sign-bubble-transparent.png` and `gdg-jakarta-emailheaders-1244x388-blue.png` to `/gdg-jakarta/email-header/gdg-jakarta-emailheaders-1244x388-blue.png` across email templates, Email Manager, speaker handbook/confirmation, partner emails, DOKU/Bevy webhooks, and `ensureVenueButtonAndFooterInHtml` normalization.

---

## [1.1.40] - 2026-12-31

### Added
- **Bucket Storage Bulk Download & Bulk Move (`/dashboard/media`)**: Added a zero-dependency streaming PKZIP builder (`src/lib/r2/zip.ts`), Executive Organizer–gated `POST /api/media/bulk-download` (up to 100 files), `bulkMoveMediaAction` / `bulkMoveMediaObjects` (up to 200 files in bounded batches), **Download ZIP** and **Move** actions on the sticky selection bar, parent-directory navigation in `MoveMediaDialog`, and unit tests in `tests/r2/bulk-zip.test.mjs`.
- **Self-Service Ticket Transfers (`/dashboard/member`, `/events/[eventId]/transfer`, `/dashboard/events/[eventId]`)**: Added end-to-end ticket transfer support with giver/receiver signatures and legal acknowledgements, Google-verified recipient claim/verify pages, optional organizer approval, per-event eligibility and transfer limits, R2-archived signed acknowledgement PDFs, invalidation of giver QR/Bevy credentials with new recipient credentials, QR scanner transfer guards, and Firestore security rules.

---

## [1.1.39] - 2026-12-31

### Changed
- **Inventory Label Logo Presets & Defaults (`/dashboard/printers#inventory`)**: Removed the legacy GDG Jakarta PNG logo presets from `INVENTORY_LOGO_PRESETS` (leaving the 6 Brand Kit SVG presets) and updated the default horizontal and vertical inventory logo URLs to `/brand-guidelines/primary-logo-dark.svg` and `/brand-guidelines/tertiary-logo-light.svg`.

### Fixed
- **Printer Iframe Sandboxing & Script-Free Stored Print HTML (`/dashboard/printers`)**: Added `sandbox` isolation to badge, shipping, and silent print iframes, added DOM-based script/event-handler stripping before `iframeDoc.write`, defaulted `user_email` in `upsertPrintStation`, and ensured `inventory-label.ts` and `shipping-label.ts` emit script-free HTML (`ensureFullLabelHtml`) for `print_jobs.rendered_html`.
- **Hardened Firestore Security Rules (`firestore.rules`)**: Added `isSafePrinterHtml` validation on printer templates and print jobs, tightened non-organizer team role regexes with active member status checks against stale custom claims, locked `print_jobs` payload mutability with status transition guards and caller email attribution, and enforced `user_email` ownership on `print_workers`.

---

## [1.1.38] - 2026-12-31

### Fixed
- **Merchandise Delivery Configuration Dialog Sizing (`/dashboard/events/[eventId]`)**: Constrained `MerchandiseDeliveryConfigDialog` to `max-h-[90dvh]` with `sm:max-w-lg`, pinned the header and footer, and enabled internal vertical scrolling for the form body so controls and action buttons never clip off-screen.

---

## [1.1.37] - 2026-12-30

### Added
- **Per-Event Merchandise Refund & Delivery Toggle (`/dashboard/events/[eventId]`)**: Added `merchandise_refund_delivery_enabled` to `FirestoreEvent` (with `firestore.rules` allowlist and boolean validation), an **Enable Merchandise Refund & Delivery** switch in the Merchandise Delivery configuration dialog, and a status badge in the Merchandise Delivery tab.
- **Registration Merchandise Refund & Delivery Policy Note**: When enabled for an event, the event registration modal displays a policy callout explaining that merchandise may be refunded or delivered with a valid, reasonable reason if unable to attend, with delivery costs borne by the attendee.

### Improved
- **FAQ Merchandise Refund & Delivery Policy (`/faq`)**: Updated the merchandise refund/delivery FAQ item (both static accordion and CMS defaults) to clarify that refunds or delivery are unavailable by default unless explicitly stated on a specific event registration page with a valid and concrete reasonable reason.
- **Post-Event Self-Service Merchandise Refund & Delivery Gating**: Gated post-event merchandise delivery and refund actions (UI and server actions) by `merchandise_refund_delivery_enabled`, while preserving read access to existing delivery or refund request statuses.

---

## [1.1.36] - 2026-12-30

### Improved
- **Brand Guidelines Co-Branding Copy & Clearspace SVGs (`/brand-guidelines`)**: Updated the default Co-Branding introduction copy in `src/lib/content/defaults.ts` and refreshed `cobranding-horizontal.svg` and `cobranding-vertical.svg` from Figma.

---

## [1.1.35] - 2026-12-30

### Added
- **Inventory Label Templates & Configurator (`/dashboard/printers#inventory`)**: Added an Inventory Labels tab supporting Horizontal Dark, Horizontal Light, Vertical Light, and Vertical Dark `50mm × 30mm` thermal templates (`src/lib/printers/inventory-label.ts`) with configurable Logo Layout, Logo Surface, Logo URL (including 2 GDG Jakarta PNG and 6 Brand Kit SVG presets), Label Tag chips, Item Name, Copies (`1–20`), Monaco HTML editor with click-to-insert tokens, sandboxed live preview, Save Current as Default, and `inventory_label` print queue support (`event_id: ""`).
- **Inventory Label Unit Tests & Docs (`tests/printers/inventory-label.test.mjs`)**: Added automated tests covering all 4 layout/surface renderings, dimension scaling, XSS/token escaping, logo URL sanitization/normalization, and `firestore.rules` printer/print job schema assertions.

### Improved
- **Web Bluetooth Logo Inlining & Thermal Print Queue (`src/lib/printers/web-bluetooth-ct221b.ts`, `printers-dashboard.tsx`)**: Added best-effort external image-to-data-URI inlining before SVG `<foreignObject>` rasterization for Web Bluetooth CT221B printing, multi-image load waiting (`2500ms` cap) in `printInBrowser`, `job_type` preservation on Reprint, and `Inventory`/`Shipping` badges in the Print Queue table.
- **Printer & Print Job Firestore Rules (`firestore.rules`)**: Allowlisted `inventory_template_html`, `inventory_default_template_html`, and `inventory_label_config` (with `isValidInventoryLogoUrl` validation) plus bounded `system_settings/printer` fields and `job_type: "inventory_label"` on `print_jobs`.

---

## [1.1.34] - 2026-12-30

### Improved
- **Brand Guidelines Co-Branding Clearspace & Don'ts SVGs (`/brand-guidelines`)**: Refreshed `cobranding-horizontal.svg`, `cobranding-vertical.svg`, and `dont-low-contrast.svg` from Figma with the updated GDG Jakarta logo, added `dont-change-layout.svg`, and simplified `DontExampleCard` and defaults to render the complete layout-misuse export.

---

## [1.1.33] - 2026-12-30

### Improved
- **Media Bucket Grid Thumbnails Transparency Grid (`/dashboard/media`)**: Applied the `.bg-transparency-grid` neutral grey checkerboard background to image thumbnails in `MediaCard` (while keeping `bg-muted/40` for non-image items and broken-image fallbacks) so transparent light logos remain visible in the bucket grid view.

---

## [1.1.32] - 2026-12-30

### Improved
- **Media Bucket Detail Sheet & Transparent Image Preview (`/dashboard/media`)**: Added consistent padding across the R2 file detail sheet header, body sections, and footer, and updated the image preview background to a neutral grey transparency checkerboard grid (`.bg-transparency-grid`) so light logos designed for dark surfaces stay visible in light mode.

---

## [1.1.31] - 2026-12-30

### Improved
- **Brand Guidelines Logos & Per-Surface Downloads (`/brand-guidelines`, `/dashboard/brand-guidelines`)**: Refreshed all 6 Primary, Secondary, and Tertiary Light/Dark SVG exports from Figma, placed a dedicated **Get current logo** download button on each Light and Dark surface card, auto-upgraded legacy bracket-mark paths for saved docs, and added separate Light/Dark Surface Download URL fields in the CMS.
- **Brand Guidelines Sticky Document Outline & Mobile Jump Bar (`/brand-guidelines`)**: Added a Google Docs–style sticky left Document Outline sidebar on desktop (`lg+`) with `IntersectionObserver` scroll-spy and pinned the mobile/tablet chip bar at `top-16` directly below `PublicHeader`.

---

## [1.1.30] - 2026-12-30

### Added
- **AI Talk Title & Abstract Generation for CFP (`/events/[eventId]/cfp`)**: Added AI generation dialogs and quick-regenerate actions for both **Talk Title** and **Talk Abstract** on the Call for Speakers submission form, gated by `verifyCfpAiAccess()` and using fresh-phrasing rules on single-field regeneration.
- **Grounded AI Speaker Bio Generation (`/events/[eventId]/cfp`, `/events/[eventId]/speaker-confirmation`)**: Added a shared `SpeakerBioAiDialog` that combines **Personal Website + LinkedIn + Google Search** when a personal website URL is provided (via an SSRF-guarded crawl with per-hop redirect validation and a 256 KB limit), or **Google Search + LinkedIn** by full name when none is provided.
- **Personal Website / Portfolio Field on Speaker Confirmation (`/events/[eventId]/speaker-confirmation`)**: Exposed the optional `portfolio_url` field (`Personal Website / Portfolio (Optional)`) alongside Biography AI generation and toast warning feedback when search grounding is unavailable.

### Improved
- **Gemini Multi-Part Parsing & Graceful Search Quota Fallback (`src/server/gemini.ts`, `src/server/speaker-ai-service.ts`)**: Joined all non-thought response parts so grounded outputs are not truncated, updated default fallback models with 404/429/5xx fallthrough, and added a graceful fallback ladder when `google_search` returns HTTP 429 with transparent source reporting.
- **Speaker Confirmation Accessibility**: Converted the clickable merchandise thumbnail into an accessible `<button type="button">` with `aria-label` and explicitly marked the lookup promise as `void`.

---

## [1.1.29] - 2026-12-30

### Fixed
- **CFP Proposal Detail Sheet Build Error (`/events/[eventId]/cfp/vote`)**: Fixed the `speakerAvatar` → `speakerAvatarUrl` typo introduced in `v1.1.28` that broke Cloudflare Workers TypeScript compilation.

### Improved
- **Brand Guidelines Logo Usage Rule Callout (`/brand-guidelines`)**: Replaced the default alert box with an amber-accented callout banner featuring a Do Not Alter pill, warning icon badge, and 4 locked-attribute chips (Colors, Shape, Text, Dimensions).

---

## [1.1.28] - 2026-12-30

### Fixed
- **Speaker Confirmation & Handbook Mobile Overflow (`/dashboard/events/[eventId]#speakers`)**: Wrapped the card header title, status badge, and Copy Confirmation / Handbook Link action buttons, fixed `CardDescription` clipping inside `CardHeader`, ensured the Form URL row shrinks cleanly (`min-w-0`), and replaced the clipped sub-tabs wrapper with a bounded horizontal scroll bar.
- **Systemic Card, Tab, Dialog & Popover Mobile Clipping (`globals.css`, Dashboard Shell)**: Constrained `CardHeader`, `DialogContent`, and `AlertDialogContent` grid tracks to `minmax(0, 1fr)`, added `<640px` mobile viewport width/height caps (preserving sticky-header `overflow-hidden` modals), enabled `body` `overflow-wrap: break-word`, and fixed `FloatingSaveBar` alignment (`md:left-64`), button wrapping, and bottom safe-area clearance.
- **Dashboard & Public Routes Mobile Overflow Sweep (320px–390px)**: Fixed non-wrapping toolbars and action rows, overflowing fixed-height `flex-wrap` and cramped multi-column `TabsList` bars, uncapped popovers/dropdowns, unwrapped tables, oversized mobile hero/avatar/clock elements, and mobile sticky RSVP / floating button clearance across event management, organizer/member dashboards, content/ops screens, auth, and public pages.

### Improved
- **Scrollable Mobile Tab Strips (`.scrollbar-none`, `.tabs-scroll-fade`)**: Added hidden-scrollbar and scroll-driven edge-fade utilities for single-row horizontally scrollable tab lists across dashboard and public views.

---

## [1.1.27] - 2026-12-30

### Added
- **Brand Guidelines Live Public Page (`/brand-guidelines`)**: Added a public External Brand Guidelines page following the GDG Jakarta Figma deck (v1.0) with shimmer loading, Print/Save PDF, sticky jump navigation, Brand Messaging, Google Sans Flex specimen with interactive weight-switching glyph map, Primary/Secondary/Tertiary logo previews on light (`#FEFEFE`) and dark (`#121212`) surfaces, logo misuse don'ts, 1-click copy hex color palette (Core, Halftones, Pastels, Primary Neutrals), co-branding clearspace diagrams, legal notice, and contact CTA. Linked from `PublicFooter`.
- **Brand Guidelines Organizer CMS (`/dashboard/brand-guidelines`)**: Added an Executive-Organizer-only CMS under `Content Management` (restricted via `EXECUTIVE_ORGANIZER_ONLY_PREFIXES` in `src/middleware.ts`) with 5 hash-synced tabs (`overview`, `typography`, `logos`, `colors`, `cobranding`), Cloudflare R2 asset uploads (`community-dashboard/brand-guidelines`), `FloatingSaveBar`, `UnsavedChangesDialog`, and Reset to Defaults.
- **Local Figma SVG Assets & Firestore Rules**: Saved 9 Figma SVG exports locally under `public/brand-guidelines/`, added `content_settings/brand_guidelines` client helpers and `useBrandGuidelinesContent()` hook, and allowlisted public read and strict-organizer write access in `firestore.rules`.

---

## [1.1.26] - 2026-12-30

### Fixed
- **CFP Form Premature Submission on Step 2 (`/events/[eventId]/cfp`)**: Added distinct `key` props to the **Next Step** and **Submit Proposal** footer buttons, prevented default click activation in `handleNext`, and guarded `handleSubmit` with `step !== 3 || isSubmitting` so clicking **Next Step** on Step 2 advances to Step 3 instead of immediately submitting the proposal.

### Improved
- **CFP Stepper Accessibility (`/events/[eventId]/cfp`)**: Added `aria-current="step"` to the active step button in the 3-step proposal submission stepper.

---

## [1.1.25] - 2026-12-30

### Added
- **Conditional Chapter & GDE Expertise Fields (`Speaker Confirmation`, `CFP`)**: Shared `GoogleEcosystemDetailsField` across both the Speaker Confirmation form (`/events/[eventId]/speaker-confirmation`) and the Call for Speakers form (`/events/[eventId]/cfp`). Selecting Women Techmakers or GDG / GDGoC reveals the **Chapter** text field (placeholder `e.g. GDG Jakarta / GDGoC ITB / WTM Melbourne`); selecting GDE / Google Developer Expert reveals multi-select **GDE Expertise** checkboxes grouped under the 4 official pillars (**Cloud**, **AI**, **Web**, **Mobile**) plus an **Other** custom input.
- **CFP Ecosystem Details Persistence & Display**: Added `speaker_google_ecosystem_details` (max 500 chars) to `cfp_submission_identities` and `cfp_public_showcase` (allowlisted in `firestore.rules`), displayed it beside the ecosystem badge on the CFP proposal detail sheet and reviewer workspace (when blind mode is off), and forwarded it during 1-click speaker promotion into `event_speaker_confirmations`.

### Fixed
- **Official GDE Category Mapping & `GDGoC / GDSC` Chapter Submit**: Fixed the split `"Modern and Enterprise"` / `"Infrastructure"` typo in `GDE_EXPERTISE_MAPPING` to `"Modern and Enterprise Infrastructure"` (with legacy alias parsing) and fixed Speaker Confirmation submit silently dropping `GDGoC / GDSC` chapter details.

---

## [1.1.24] - 2026-12-28

### Improved
- **Nested Event Navigation under `Events` (`/dashboard/events/[eventId]`)**: Kept the standard dashboard sidebar (`NavMain`) visible across all routes and nested Event Details tabs directly under the **Events** item (`EventNavSubmenu` when expanded, `EventNavCollapsedDropdown` when icon-collapsed) with live tab filtering, badges, and `<Skeleton />` shimmer loading.

### Fixed
- **Event Header Hydration Error (`/dashboard/events/[eventId]`)**: Replaced `<p>` wrappers around `<Shimmer />` in `EventDetailHeader` (Live Attendance, Total Registrants, and Checked In & Drop Rate cards) with `<div>` elements to resolve `<p> > <div>` hydration errors.
- **Null Agenda Guard in Event Details (`event-detail-tabs.tsx`)**: Added an `if (!activeEvent.agenda) return 0;` guard in `breakoutSessionsCount` to prevent runtime crashes when an event has no agenda.

---

## [1.1.23] - 2026-12-28

### Added
- **Event Context Sidebar Navigation (`/dashboard/events/[eventId]`)**: Moved all 24 event detail tabs (including **Live Agenda**) into the main `AppSidebar` under 5 workflow groups (**Attendees & Ops**, **Program & Content**, **Registration & Tickets**, **Merch & Commerce**, and **Comms & Post-Event**), complete with **Back to All Events**, live tab filtering, count/warning badges, mobile drawer auto-close, shimmer loading fallback, and full-width active tab content.

### Improved
- **Event Details Header & KPI Strip (`/dashboard/events/[eventId]`)**: Consolidated header actions into 5 controls (**Edit**, **Sync**, **Share & Links** popover with Live Page/Live Agenda/Bevy links and Quick Tools, **Workspace** dropdown for Drive/Trix/Live Agenda/DOKU, and **Manage in Bevy**), added a Hero Card with status/audience badges and a **Live Attendance** progress bar, and introduced a 4-column clickable KPI strip (**Total Registrants**, **Checked In & Drop Rate**, **Merchandise Delivery**, **Refund Requests**) that jumps straight to the matching tab.
- **Loading Skeletons (`/dashboard/events/[eventId]`)**: Updated the route `loading.tsx` shimmer layout and event switcher loading state to match the redesigned 3-row header and full-width workspace.

---

## [1.1.22] - 2026-12-28

### Fixed
- **Firestore Security Rules & Role Parity (`firestore.rules`, `src/server/auth-guard.ts`, `src/server/auth-actions.ts`)**: Tightened `system_settings` to an explicit per-`settingId` `allow get` matrix with `isStrictOrganizer()` `allow list` and immutable non-null `venue_tickets_*.event_id` updates; aligned `isStaffOrCoreRole` / `isNonOrgTeamRole` checks so check-in and event staff roles cannot inherit organizer privileges while preserving exact `Google Staff` access and the `event_vouchers` bundle deletion invariant; scoped `event_live_agenda` public single-doc `get` via `isPublicLiveAgendaEvent(eventId)` (blocking draft/hidden/test/cancelled events) while keeping published and Bevy-only venue TV screens working.
- **DOKU Payment Checkout & Refund Hardening (`src/server/doku-internal.ts`, `src/server/payment-actions.ts`, `src/lib/events/doku-payment.ts`, `src/server/event-registration-actions.ts`)**: Isolated internal DOKU helpers in `doku-internal.ts` (no `"use server"`), added `redirect: "error"` on keyed outbound fetches, atomic `payment_invoices` creation, fail-closed invoice lookups and generalized `expectedPurpose` checks, exact Firestore catalog pricing with server-verified voucher/referral discounts, item eligibility and per-person quantity limits, fail-closed `queryFirestoreDocsDetailed` rate limiting, `isSafeDocId` guards, and optimistic concurrency (`commitFirestoreDocIfMatch`) for refund submissions.
- **Chapter Sponsor Executive RBAC & Public Confirmation Safety (`src/server/sponsor-actions.ts`)**: Upgraded all 9 chapter sponsor management gates to `isAuthorizedExecutiveOrganizerSession()`, allowlisted configuration updates with `http(s)` URL validation (preserving `share_token`), stripped phone/address/legal name/internal notes from public confirmation lookup and submission responses, and enforced URL, tier, and email-ownership checks to prevent cross-sponsor overwrites.
- **System Health, Live Agenda Loader & Firestore Admin Hardening (`src/server/system-health-actions.ts`, `src/app/api/system-health/backup/route.ts`, `src/lib/events/live-agenda-server.ts`, `src/server/live-agenda-actions.ts`, `src/server/firestore-admin.ts`)**: Restricted `/dashboard/health` to Executive Organizers, added `redirect: "error"` on fetches carrying `X-N8N-API-KEY` / `X-Ops-Secret`, validated container actions/image tags and log tail bounds, passed service-account tokens for server-side live-agenda context loading with team gating on unpublished events, added `Number.isFinite(delta)` validation in `incrementFirestoreField`, and added `tests/security/firestore-remediation-invariants.test.mjs`.

---

## [1.1.21] - 2026-12-26

### Added
- **Per-Event Live Agenda Board (`/events/[eventId]/live-agenda`)**: Added a dedicated Live Agenda board for every event aligned with its actual unified agenda (Bevy agenda, Firestore `sessions`, `presentation_slides`, and `speakers`), displaying speaker names, stage/room locations, a subtle **Up next** preview, breakout-session fallback, per-event venue map (with adaptive 3/2/1-column desktop layout), feedback QR code, and full-agenda link without hardcoded DevFest defaults.
- **Smart Live Agenda Resolver (`/events/live-agenda`)**: Updated `/events/live-agenda` to redirect `?eventId=` queries and single nearest active/upcoming events to `/events/[eventId]/live-agenda`, render a combined board with quick links for parallel same-day events, and show a clean **GDG Jakarta** empty state when no events are scheduled.
- **Live Agenda Dashboard Tab & Header Quick-Open (`/dashboard/events/[eventId]#live-agenda`)**: Added a dedicated **Live Agenda** tab and header quick-open/share links with split RBAC — Core Team and Check-in Staff can operate real-time run-of-show controls (live announcement banner, global and per-stage schedule offsets, session pinning with Prev/Next stepper, stage pause/hold, and instant reset), while Executive Organizers manage board appearance (5 theme presets, R2 background/logo/venue-map uploads), display toggles, link overrides, and stage visibility/rename/location/reorder overrides via `FloatingSaveBar`.
- **Real-Time Firestore Sync & Security Rules (`event_live_agenda/{eventId}`)**: Added `onSnapshot` live subscriptions (`event_live_agenda/{eventId}` and `events/{eventId}`) so schedule shifts, pins, pauses, announcements, and agenda edits propagate instantly to venue displays, backed by split-RBAC Firestore rules (`isStrictOrganizer()` for board/track config and delete, `hasTeamAccess()` for runtime controls on existing Firestore events, public single-doc `get`, and no public `list`).

### Improved
- **Live Agenda Resilience & Revalidation**: Added invalid-date guards across server event loading and nearest-event resolution, safe `<img>` background/logo/venue-map rendering with error fallbacks, non-empty enabled announcement validation, and automatic `/events/[eventId]/live-agenda` revalidation when Bevy agendas are updated.

---

## [1.1.20] - 2026-12-26

### Added
- **CFP Public Proposal Showcase & Anonymous Community Voting (`/events/[eventId]/cfp/vote`)**: Added a dedicated public voting page where community members can browse organizer-curated CFP proposals and public speaker profiles (with zero private speaker PII), cast 1 anonymous changeable vote per verified Google account per event, and filter by track, audience level, or search.
- **Anonymous Material Feedback Comments & Moderation**: Added an anonymous feedback thread (`Community Member`) inside each proposal's detail sheet for material/outline suggestions with author self-delete and Executive Organizer Hide, Restore, and Delete moderation controls.
- **Organizer Voting Configuration & Showcase Curation (`/dashboard/events/[eventId]#cfp`)**: Added a Public Showcase & Community Voting configuration card (voting window, live-vs-blind tally toggle, and comments toggle), per-proposal and bulk Showcase toggles in CFP Submissions, and a Community Voting subtab with a live ranked leaderboard, snapshot sync, and comment moderation.
- **Cross-Site Public Voting CTAs (`/events/[eventId]`, `/events/[eventId]/cfp`, `/cfp`)**: Added reusable voting status and CTA cards across the event detail page, event CFP page, and CFP directory whenever public voting is published, while keeping `cfp_config` mutations and blind-mode boundaries locked to Executive Organizers in `firestore.rules`.

---

## [1.1.19] - 2026-12-24

### Added
- **Create Event Button on Home Dashboard (`/dashboard/organizer`)**: Added the **Create Event** button directly in the organizer home dashboard header by reusing `CreateEventDialog`, and switched **Manage Events** to an outline button to keep **Create Event** as the primary action.

---

## [1.1.18] - 2026-12-21

### Fixed
- **Unsubscribe Button Styling (`/unsubscribe`)**: Removed the unintended underline from the **Open GDG Jakarta on Bevy** button inside the fallback Bevy leave alert.

---

## [1.1.17] - 2026-12-21

### Added
- **Automated Event Shared Drive Workspace (`/dashboard/events`)**: Added a Google Drive workspace setup section inside the Create Event dialog that lists live program/event-type folders from the GDG Jakarta Shared Drive, uses Gemini AI to suggest matching `[Event Name] [Year]` folder and Event Trix spreadsheet names from existing siblings, and automatically scaffolds `Documentationship` (with `Best Photos`, `Video Highlight`, `CAM [Photographer Name 1]`, `CAM [Photographer Name 2]`, plus non-fatal public viewer sharing), `Designship`, `Sponsorship`, `Registrationship`, `Speakership`, `Post-Event`, and a copied Event Trix sheet.
- **Event Drive & Trix Quick-Open Links (`/dashboard/events/[eventId]`)**: Automatically wires `Documentationship` to Highlights & Media (`photo_album_url`), `Post-Event` to Event Report (`drive_folder_url`), and `Best Photos` to `best_photos_folder_url`, and adds quick-open **Event Drive** and **Event Trix** buttons to the event detail header.
- **Chapter Unsubscribe Email Suppression**: Added email suppression handling, a fallback Bevy leave link, and curl headers for chapter unsubscribe requests.

---

## [1.1.16] - 2026-12-18

### Improved
- **Transparent & Horizontal Lockup Preference in AI Logo Search (`/dashboard/attendee-companies`)**: Updated `findCompanyLogoWithAiAction` to explicitly prefer transparent backgrounds and horizontal logo lockups that include the company name (wordmark or icon + text) over icon-only marks.

---

## [1.1.15] - 2026-12-18

### Improved
- **Official Brand Logo Priority in AI Logo Search (`/dashboard/attendee-companies`)**: Updated `findCompanyLogoWithAiAction` to prioritize each company's official brand/press kit or website logo assets first, falling back to Wikimedia Commons only when an official brand URL is unavailable.

---

## [1.1.14] - 2026-12-18

### Added
- **Google Drive Photo Picker in Brand Visibility (`/dashboard/partnership`)**: Added a **Drive** button next to **Upload Photo** in each Showcase Photo card to browse and import photos directly from Google Drive into Cloudflare R2.

### Changed
- **Partnership Default Stat & Activity Photos**: Updated the default live-numbers card label from `Dev Community Members` to `Community Members` and synced default Experience on-site activity photos with live Firestore.

---

## [1.1.13] - 2026-12-18

### Added
- **Attendee Companies Logo Wall & AI Curation CMS (`/partnership`, `/dashboard/attendee-companies`)**: Added all-time attendee company aggregation, Gemini AI top-tier curation, a Figma-first logo library picker (`LogoManagerDialog`), AI internet logo search, R2 upload/paste, and a monochrome-to-color public logo grid.
- **Captured Moments Homepage Gallery & Drive Auto-Curate (`/`, `/dashboard/captured-moments`)**: Added a horizontal snap-scrolling `4:3` photo strip with Lightbox modal on the homepage, Executive-Organizer CMS with R2 uploads, Documentation Guideline import, and Google Drive Auto-Curate via Google Picker + Gemini.
- **Partnership Experience, Brand Visibility & In-Kind Sections (`/partnership`, `/dashboard/partnership`)**: Added Experience, Brand Visibility, and In-Kind partnership sections with dedicated CMS editors, all-time participant demographics, and smooth section scrolling.
- **Members Leave Feedback Tab (`/dashboard/members`)**: Added a Strict-Organizer Leave Feedback view tracking anonymized chapter unsubscribe reasons and Firestore/Auth/Bevy cleanup status.
- **Automatic Gemini Model Fallback**: Added resilient fallback across Gemini models for `429`/rate-limit, `5xx`/high-demand, and network/timeout errors across all dashboard AI actions.

### Improved
- **Hash-Based Tab Sync & Layout Shimmers**: Added URL hash-based tab persistence (`useHashTab`) across dashboard and public pages, plus shimmer `<Skeleton />` loading states on the homepage hero featured event spotlight.
- **Unsubscribe & Leave Chapter Page**: Redesigned the `/unsubscribe` and leave-chapter experience.

### Fixed
- **Google Picker Dialog Centering & Cleanup**: Centered the Google Picker dialog, added `setAppId`, and cleaned up overlays on dismiss or timeout.

---

## [1.1.12] - 2026-12-18

### Changed
- **Google Drive & Docs OAuth Narrowed to `drive.file` + Google Picker API**: Replaced restricted `https://www.googleapis.com/auth/drive` and `https://www.googleapis.com/auth/documents` OAuth scopes with the non-sensitive `https://www.googleapis.com/auth/drive.file` scope across Event Report Docs, Drive Folder Picker, Highlights & Media, Email Manager Sheet Picker, and Venue Ticket PDF sharing (`src/lib/google-drive/picker.ts`).
- **Google Workspace API Key Standardization**: Renamed `GOOGLE_SHEETS_API_KEY` to `NEXT_PUBLIC_GOOGLE_WORKSPACE_API_KEY` (with server fallback) across `.env.example`, Email Manager Sheets actions, and Google Picker initialization so both Google Sheets and Google Picker share one configured key.

---

## [1.1.11] - 2026-12-14

### Fixed
- **Create-Then-Swap Bevy Placement Migration (`/dashboard/partnership`)**: Fixed cross-section moves (`Local Sponsor ↔ Partner`) so Bevy creates the target `sponsor_type` (`"media_partner"` or `"sponsor"`) and verifies attachment in the target chapter array before detaching the old ID, preventing sponsors from disappearing when Bevy rejects cross-type ID moves.
- **Edit Dialog Bevy Placement Sync & Loading FAB**: Updated `saveChapterSponsorAction` to check live Bevy chapter state on Edit save so placement changes persist across refreshes, and suppressed `FloatingSaveBar` while `isLoading` is active.

---

## [1.1.10] - 2026-12-14

### Added
- **GDG Documentation Guideline CMS & Live Vendor Page (`/dashboard/documentation-guideline`, `/documentation-guideline`)**: Added an Executive-Organizer-only 5-tab Content Management editor (`Overview & Pre-Event`, `Best Photos Criteria`, `Example Photos` with Cloudflare R2 uploads, `Folder Structure` with a live `├──`/`└──`/`│` `FolderTreeGraph` preview, and `Contact`) wired to `content_settings/documentation_guideline`, `FloatingSaveBar`, and a public vendor-shareable brief with Print/Save PDF, organizer Drive policy, 10 Best Photos ASAP criteria, 18 R2-hosted reference photos with a keyboard-navigable Lightbox, and copyable folder tree.
- **AI Photo Title & Caption Generator**: Added Gemini (`gemini-3.5-flash-lite`) multimodal AI generation (`generateDocumentationPhotoCopyAction`) with a context dialog (`PhotoAiDialog`) supporting both **Title & Caption** and **Caption Only** modes for Documentation Guideline example photos.

---

## [1.1.9] - 2026-12-14

### Added
- **Chapter-Level Bevy Local Sponsors & Partners Sync (`/dashboard/partnership`)**: Added full dual-section Bevy sync across all 4 chapter arrays (`sponsors`, `sponsors_inactive`, `media_partners`, `media_partners_inactive`), an independent `bevy_placement` (`Local Sponsor` / `Partner`) field, a placement filter, a one-click **Move** action (`Local Sponsor ↔ Partner`), independent `Local Sponsors` and `Partners` tabs in **Arrange & Order**, and a non-blocking Bevy fallback alert with retry.

### Fixed
- **Bevy Chapter Sponsor Deletion Cleanup**: Fixed `deleteBevySponsor` to disassociate deleted sponsor IDs from all 4 `number[]` chapter arrays (`sponsors`, `sponsors_inactive`, `media_partners`, `media_partners_inactive`).

---

## [1.1.8] - 2026-12-14

### Added
- **Google Workspace APIs & Limited Use Disclosure (`/privacy`)**: Added a dedicated Google Workspace APIs (Drive & Docs) and Limited Use compliance section to the Privacy Policy, clarifying on-demand organizer usage, zero AI/ML training or third-party AI transfer of Workspace data, and adherence to Google's User Data Policy.

### Fixed
- **Certificate Preview PDF Cleanup**: Fixed `PDFDocumentProxy` cleanup typing and switched to `loadingTask.destroy()` in the certificate preview dialog.

---

## [1.1.7] - 2026-12-12

### Added
- **Certificate Preview & Name Confirmation Dialog (Attendee, Speaker & Volunteer)**: Added a wide desktop and mobile-responsive preview modal (`CertificatePreviewConfirmDialog`) before issuing a certificate so attendees, speakers, and volunteers can inspect how their name fits on the PDF and shorten or adjust it via **Name on Certificate** + **Update Preview** before final signed generation.

---

## [1.1.6] - 2026-12-10

### Added
- **Required Accessibility & Accommodation Questions Across All 5 Forms**: Added a canonical 2-part required accessibility question (`No` / `Yes, I have accessibility needs` / `Prefer not to say`, plus conditional accommodation categories and notes) across **Event Registration**, **Call for Speakers (CFP)**, **Speaker Confirmation**, **Volunteer Application**, and **Attendee & Speaker Feedback** forms.
- **Feedback Event Insights — Accessibility Section (`/dashboard/feedback`, `/dashboard/events/[eventId]#feedback`)**: Added a locked Accessibility & Inclusion section (2-part needs, 1–5 accessibility rating, and barrier comments) to Attendee and Speaker feedback forms, plus an Accessibility Insights card with rating distribution, accommodation breakdown, anonymized barrier comments, and zero-PII AI takeaway.
- **Organizer Visibility, Exports & Privacy Boundaries**: Added accessibility filters, indicator badges, detail blocks, and CSV columns in Registrants, CFP Submissions, Speakers, and Volunteers dashboards (plus a discreet badge in the QR Check-in Scanner), while isolating CFP Blind Mode / Core Team projections, excluding accessibility data from CFP/Volunteer Gemini AI prompts and content hashes, and stripping it from the n8n Speaker Calendar webhook.

### Security
- **Firestore Security Rules (`firestore.rules`)**: Added `isValidAccessibilityFields` and `isValidFeedbackAccessibilityFields` validation helpers across all 5 collections and tightened `event_speaker_confirmations` `allow get` from `true` to `hasTeamAccess()`.

---

## [1.1.5] - 2026-12-10

### Added
- **Media Mention Open Link Action (`/dashboard/events/[eventId]#event-report`)**: Added an **Open link** icon button beside the remove button for each media mention URL so organizers can verify press and social links in a new tab.

---

## [1.1.4] - 2026-12-10

### Added
- **Event Report AI Insights Generator (`/dashboard/events/[eventId]#event-report`)**: Added a **Generate with AI** button and dialog on **Insights & Highlights from the event** prefilled with the verified event metrics prompt, plus an **Additional Event Notes** field for real-world incidents, issues, or highlights.
- **Event Place & Copy Link (`/dashboard/events/[eventId]#event-report`)**: Added an **Event Place** field under Event Overview (autofilled from event venue/online metadata and exported to generated Google Docs) and a **Copy Link** button beside **Open Doc** on the **Latest Generated Google Doc** card.

### Fixed
- **Insights Sub-Bullet Formatting in Google Docs**: Split **Insights & Highlights from the event** by line into indented sub-bullet items beneath `"Insights & Highlights from the event:"` when generating or updating the Google Doc.
- **Completed Default Status for Finished Events**: Defaulted Event Report status to **Completed** instead of **Published** when the event end/start date has passed.
- **Rate Card TypeScript Build (`/rate-card`)**: Passed an ISO date string to `toWibDateKey` for clean TypeScript compilation.

---

## [1.1.3] - 2026-12-09

### Added
- **Custom Request Tier (`/rate-card`)**: Added a full-width **"Have a custom request?"** card tier below the Strategic Promotion Packages grid with a **Contact Us** button wired to the rate card CTA target.
- **30-Day Audience Insights & Impressions (`/rate-card`)**: Extended Meta Instagram sync and the public rate card report with non-PII 30-day Views/Impressions, Accounts Reached, Engagement Rate (by Reach), and Age Distribution, Gender Split, and Top Cities breakdowns.

---

## [1.1.2] - 2026-12-09

### Improved
- **Rate Card Controls & Layout Polish (`/rate-card`)**: Removed the redundant hero CTA button row and popular package top accent bar, renamed the production toggle option to `+ Production from GDG Jakarta`, and added synced Display Duration and Production Mode toggle controls directly on the Single Services section.

---

## [1.1.1] - 2026-12-09

### Improved
- **Public Rate Card Page Redesign (`/rate-card`)**: Redesigned the token-gated public Rate Card into a sponsor-ready media kit with upgraded editorial hero typography, tinted icon reach metric tiles, a labeled Duration/Production pricing control bar, elevated Popular package styling with structured deliverable lists, a 2-column A La Carte single services grid, numbered terms cards, a framed footer CTA showcase card, and aligned loading/invalid-token states.
- **Clickable Social & Contact Badge Buttons (`/rate-card`)**: Upgraded hero and footer action buttons to pill CTAs and replaced plain `@ @gdgjakarta` and contact email text with clickable outline badge buttons featuring Instagram and Mail icons linking directly to Instagram and `mailto:`.

---

## [1.1.0] - 2026-12-09

### Added
- **Manageable Rate Card & Unlisted Share Link (`/dashboard/rate-card`, `/rate-card`)**: Added an Organizer-only Rate Card CMS with tabbed editing (Hero & CTA, Packages, Single Services, Barter & Terms), a Defaults popup menu (`Set Current as Default` / `Reset to Default`), and a token-gated public `/rate-card?token=...` page with `noindex` / `no-referrer` headers, interactive duration/production toggles, and Print / Save as PDF support.
- **Live Instagram Metrics Integration**: Connected `/dashboard/rate-card` and `/rate-card` to the Meta Instagram Graph API (`@gdgjakarta` followers and average organic Reels views) with Firestore caching (`rate_card_private/metrics_cache`), manual refresh, and auto/manual override controls.
- **Rich HTML Editor for Rate Card Copy**: Promoted `HtmlEditText` to shared components and enabled sanitized HTML rich-text editing and rendering for the Hero subtitle, Pricing Footnote, Barter Program description, and Terms & Consequences.

---

## [1.0.99] - 2026-12-09

### Added
- **Chapter Member Email Unsubscribe Footer (`/dashboard/email-manager`)**: Automatically appends brand-compliant unsubscribe terms below the GDG Jakarta bubble signature and mints per-recipient HMAC-SHA256 signed `gdgjakarta.com/unsubscribe` links for all three chapter-member audiences (`chapter_members`, `chapter_members_without_ticket`, `chapter_members_never_registered`).
- **Public Unsubscribe & Leave Chapter Page (`/unsubscribe`)**: Added a standalone confirmation page with a required leave reason selector, irreversible confirmation check, Google Sign-In fallback for direct/expired links, and an Organizer/Core Team self-removal safeguard.
- **Automated Bevy, Firestore & Firebase Auth Removal**: Removes departing members from Bevy (`DELETE /chapter/{chapterId}/member/{memberId}/`) first, then deletes all matching Firestore `members` documents and Firebase Auth sign-in via Identity Toolkit REST, clears matching session cookies, and logs anonymized feedback in `chapter_leave_logs` (protected by updated `firestore.rules`).

---

## [1.0.98] - 2026-12-08

### Fixed
- **Public CFP Rich HTML Sizing (`/events/[eventId]/cfp`)**: Replaced ineffective `prose` classes with explicit rich-HTML typography and list styling (`h1`–`h4`, `ul`/`ol`, links, and inline formatting) so Speaker Guidelines, Speaker Perks, and the CFP intro render with proportional heading sizes and bullet/numbered lists.

### Improved
- **Rich HTML Editor & Public Event Header Cleanup**: Removed the redundant `<>` text before `HTML` in the `HtmlEditText` source toggle button and removed the duplicate `Manage Event` button from the public event detail header (already available in the profile navbar).

---

## [1.0.97] - 2026-12-08

### Added
- **Volunteer Certificates of Appreciation (`/dashboard/events/[eventId]` → Certificates & Volunteers, `/certificates/[token]`, `/dashboard/member/my-events`)**: Extended the Certificates engine to support `volunteer` certificates with configurable templates, built-in PDF rendering, bulk/single generation and `volunteer_appreciation` email dispatch from the Volunteers Appreciation tab, public verification/download links, and My Events claim/download access (backed by updated `firestore.rules`).
- **Role-Conditional Portfolio, Questions & Social Platforms (`/dashboard/events/[eventId]` → Volunteers, `/events/[eventId]/volunteer`)**: Added global and per-role required social media platforms, role-conditional required custom questions and portfolio URLs, an addable multi-platform Social Media & Personal Links list (LinkedIn, Instagram, X, GitHub, Website, Other), Discord community discovery options, and a required voluntary (unpaid) agreement checkbox.

### Improved
- **Member Profile Prefill & Organizer Navbar Shortcut**: Prefilled volunteer application fields from `members/{uid}`, rendered rich HTML content properly on the public volunteer page, and added contextual `Manage Volunteers` / `Manage CFP` / `Manage Event` shortcuts for Executive Organizers in the public header menu.
- **Default Email Templates Standardization**: Standardized all default event and Email Manager templates to use Google Sans, the GDG Jakarta bubble-signature footer, and a full-bleed header/footer layout with zero `.container` padding (`.content { padding: 0 30px; }`).
- **Email Templates & Send Dialog Polish**: Added leading icons for all 4 CFP email template options and simplified the email send button label from "Send Request via Webhook" to "Send Request".

### Fixed
- **Volunteer Form & CFP Clone Dialog UI**: Fixed multi-line required asterisk alignment on volunteer form labels and constrained the open Source Event dropdown in the Clone CFP Config dialog (`position="popper"` + trigger-width clamping + text wrapping) so long event titles no longer overflow.

---

## [1.0.96] - 2026-12-08

### Added
- **Volunteer Application Portal & Public Event CTA (`/events/[eventId]`, `/events/[eventId]/volunteer`, `/dashboard/member/my-events`)**: Added a Call for Volunteers card on public event details linking to a dedicated application/edit page (supporting Google Sign-In, GDG Jakarta's 10 default roles and 9 community/GDGoC questions, response editing while open, withdrawal, and secret late-invite link bypass) plus a Volunteer Applications section in My Events & Proposals.
- **Organizer-Only Volunteer Curation & AI Recommendations (`/dashboard/events/[eventId]` → Volunteers)**: Added an Executive Organizer–only curation workspace (Core Team can apply without seeing other applicants or curation data) featuring a Role Quota & Headcount Tracker, Gemini 3.5 Flash Lite per-applicant AI summarization and fit scoring with edit-staleness detection, cohort Smart Shortlist, rich HTML content editors, organizer role override, post-approval `cancelled` status, and Approved Volunteers CSV export.
- **Role-Aware Volunteer Email Templates & WhatsApp Onboarding**: Added editable `volunteer_received`, `volunteer_approved`, and `volunteer_rejected` templates supporting `[[VolunteerRole]]`, private event-wide and per-role `[[WhatsAppGroupLink]]`, `[[ReplyContactEmail]]` (`info@gdgjakarta.org`), join-to-confirm / reply-to-cancel notes, single/bulk n8n dispatch, and strict Firestore Security Rules (`event_volunteer_private`, `volunteer_applications`, `volunteer_curation`, `event_volunteer_ai_shortlists`).

---

## [1.0.95] - 2026-12-08

### Added
- **Public Call for Speakers Directory (`/cfp`)**: Added a dedicated **Call for Speakers** entry to the public header navigation and `/cfp` directory page listing active and upcoming CFPs, an empty state when no CFP is open, and past/completed CFPs as preparation references (with tracks, formats, audience levels, guidelines preview, and links to CFP briefs and event lineups).

### Improved
- **Member Navigation Label**: Renamed the member dashboard navigation item from "My Events & RSVPs" to "My Events & Proposals" to reflect both event registrations and Call for Speakers submissions.

---

## [1.0.94] - 2026-12-07

### Improved
- **Registration Late-Invite Controls (`/dashboard/events/[eventId]` → Registration Form)**: Updated the active Secret Late-Submission Invite Link actions to compact icon-only buttons with hover tooltips for **Copy Invite Link**, **Open Link in New Tab**, **Rotate Token**, and **Revoke Link**.

---

## [1.0.93] - 2026-12-07

### Added
- **Call for Speakers (CFP) Portal & Blind Review Workspace (`/events/[eventId]/cfp`, `/dashboard/events/[eventId]`)**: Added event-linked CFP submission forms, Blind Mode identity isolation, 1–5 star team reviews, AI review/curation helpers, secret late-submission speaker invite links, bulk decision emails via n8n, and 1-click promotion to Speaker Confirmation and Agenda.
- **Secret Late-Submission Invite Link for Event Registration (`/dashboard/events/[eventId]` → Registration Form, `/events/[eventId]?invite=<token>`)**: Added team-only **Generate Link / Rotate Token / Copy / Revoke** controls backed by `event_registration_private/{eventId}` and domain-separated HMAC-SHA256 verification so invited attendees can register even when registration is `Draft`, `Upcoming`, or `Closed`, while tagging submissions with a `Late Invite` badge.

### Improved
- **Feedback Hybrid Merchandise Claim & Scanner Integration**: Added hybrid merchandise claim validation, QR scanner claim support, and public feedback form UX polish.

### Fixed
- **Speaker Deletion Roster Sync**: Ensured deleted speakers are removed from the event roster and detached from Bevy so they do not reappear on refresh.

---

## [1.0.92] - 2026-12-07

### Improved
- **Feedback Responses Pagination (`/dashboard/feedback`)**: Added client-side pagination (`10`, `20`, or `50` rows per page) with First / Previous / Next / Last navigation, range summary (`Showing X–Y of Z responses`), and automatic page reset on filter or search changes.

---

## [1.0.91] - 2026-12-07

### Added
- **Attendee & Speaker Event Feedback Forms (`/events/[eventId]/feedback`, `/events/[eventId]/feedback/speaker`)**: Built native, customizable feedback forms auto-initialized on event creation (`createBevyEventAction`) with 3 GDG Jakarta templates (`standard_meetup`, `devfest_multitrack`, `speaker_standard`), `linear_scale` & `rating_grid` builder controls, **Sync Sessions from Event**, a zero-PII Privacy & Contact Consent Gate (anonymous by default), 1-click Header Feedback QR Popover & stage-ready **Present QR Mode**, and configurable post-event email scheduling (`POST /api/cron/feedback-emails`).
- **Feedback Analytics & Gemini AI Insights (`/dashboard/feedback`)**: Added a dedicated Feedback Analytics page with a searchable, latest-event-first event picker, colorful Recharts rating & satisfaction-grid visualizations, a wide 2-column response detail modal with wrapping session badges, deterministic highlights, and on-demand Gemini 3.5 Flash-Lite next-event suggestions.
- **Platform & Community Analytics AI Insights (`/dashboard/organizer`)**: Added an on-demand **AI Insights** menu next to **Copy AI Prompt** to synthesize executive summaries, key wins, watchouts, recommended actions, and sponsor pitch angles for the active tab or all 5 analytics domains.

### Improved
- **Speaker Confirmation Talk Generator**: Switched **Generate with AI** in **Talk & Session Details** (`generateSpeakerTalkWithAiAction`) from Bevy AI to Gemini (`gemini-3.5-flash-lite`) with poster-ready titles and caption-ready descriptions.

### Fixed
- **World Choropleth Map Duplicate Key**: Assigned unique `featureKey` identifiers to unnumbered territories in `WorldChoroplethMap` to eliminate the React duplicate `000` key console error.

---

## [1.0.90] - 2026-12-05

### Added
- **n8n Executions Weather Health (`/dashboard/health`)**: Added a dedicated weather card below the Live Endpoint Health Probes that evaluates the latest 50 non-manual n8n executions via the n8n Public REST API (`N8N_API_KEY`) and classifies status as **Bright** (`Sun`), **Cloudy** (`CloudSun`), **Rainy** (`CloudRain`), or **Unconfigured** (`CloudOff`) with hover tooltip status info, success rate and execution counts (`Succeeded`, `Failed`, `Running`, `Waiting`), last-updated timestamp, a **Fetch Latest** on-demand refresh action, and a direct link to n8n Executions.

---

## [1.0.89] - 2026-12-04

### Improved
- **Event Report Media Mentions Sublist**: Rendered `#Media Mentions` URLs as a nested bullet sublist beneath `#Media Mentions: <count>` in generated Google Docs instead of inline parenthesized links.

---

## [1.0.88] - 2026-12-03

### Improved
- **In-Place Event Report Google Doc Updates**: Updated the Event Report Google Docs button to show **Update Google Doc** once a doc exists, clearing and rewriting the existing document in place while preserving the same URL (with automatic fallback to creating a new doc if the original was deleted).
- **Google Sans Typography & Clean Text Hierarchy**: Applied **Google Sans** across all generated Event Report headings, metadata, bullets, table cells, and photo lists, fixed bold/italic inheritance bleed, bolded Key Event Details labels up to `:`, and updated the label to **Insights & Highlights from the event** across the form, Google Doc, and AI prompt.
- **Native Google Docs Checkboxes**: Switched the Products Covered table from Unicode `☑`/`☐` characters to interactive Google Docs checkboxes (`BULLET_CHECKBOX`), highlighting covered products in bold Google Blue for quick checking.

---

## [1.0.87] - 2026-12-03

### Added
- **Event Report Builder & Direct Google Docs Generator (`/dashboard/events/[eventId]#event-report`)**: Added an Executive-Organizer-only **Event Report** tab that auto-populates post-event metrics and generates formatted Google Docs directly in Google Drive.
  - Auto-calculates `#Inperson Attendees` and `#Female Attendees` from checked-in registrations, `#ProDev Attendees` using multi-signal detection across all registration form templates, `#Online Attendees` from YouTube live/video links or Restricted Stream sessions, deduplicated speaker ecosystem counts (`#Speakers`, `#Googler Speakers`, `#GDE Speakers`), and 24-product keyword suggestions.
  - Persists drafts and generated Doc links privately in `event_reports/{eventId}` (`isOrganizer()` in `firestore.rules`), includes a dynamic `#Media Mentions` URL list, a secondary **Copy AI Prompt** helper, and a 2-pass Google Docs API export with optional Drive folder placement.
- **Hierarchical Google Drive Folder & Sheets Pickers**: Added a reusable `DriveFolderPicker` with click-to-drill-down navigation, Back button, breadcrumb trail, Shared Drive support, and explicit **Select This Folder** action across **Destination Google Drive Folder**, **10 Best Photos**, and **Highlights & Media → Official Event Photo Album**, plus a searchable Google Sheets picker for **Event Survey Sheet link** and inline `gdgjakarta.org` short-link lookup/generation.
- **Shareable Event Detail Tab URLs**: Mapped every Event Detail tab to a `#hash` URL fragment (such as `#event-report`, `#highlights-media`, `#registrants`) so organizers can bookmark and share direct links to any tab.

### Improved
- **Universal Shimmer Skeletons**: Upgraded all `<Skeleton />` elements globally to `.shimmer-wave` via `src/app/globals.css`, replaced spinner and text-only container loaders across pages, tabs, and dialogs with layout-matched `<Shimmer />` skeletons, and documented the standard in `AGENTS.md`.
- **Event Detail Tab Order & Rich Text Toolbar**: Moved **Highlights & Media** directly before **Event Report**, and expanded the rich-text editor toolbar (`html-edit-text.tsx`) with heading, underline, strikethrough, blockquote, and formatting controls.

---

## [1.0.86] - 2026-12-02

### Improved
- **Shortlink 404 Not Found Page (`gdgjakarta.org`)**: Redesigned the edge worker's 404 page to align with `gdgjakarta.com` while staying 100% self-contained with strict CSP.
  - Replaced the placeholder icon with the official 4-color GDG bracket logo across all shortlink edge templates.
  - Added a light-themed layout with an ambient Google 4-color glow over a dot-grid backdrop, an oversized `404` hero featuring the requested slug badge, primary/secondary CTAs (**Visit GDG Jakarta**, **Explore Events**), and a 4-card **Popular destinations** grid linking to `https://gdgjakarta.com`.

---

## [1.0.85] - 2026-12-02

### Added
- **Organizer Attribution on Check-In Badges (`POST /api/printers/checkin-badge`)**: Server-enqueued badges now record who performed the check-in instead of a generic `Check-in (Bevy sync)` in the "Triggered by" column.
  - Accepts optional `organizer_name` / `organizer_email` and writes them as `triggered_by_*`; older app builds that omit the fields fall back to `Check-in (KawalEvent App)`.

### Fixed
- **Quick Email Without a Bound Event (`/dashboard/email-manager`)**: Sending a single quick email from the composer's **No event** mode failed with "Invalid quick email data: Target event is required" even though the form, the confirmation dialog, and the bulk path all already supported an unbound send.
  - The single-recipient path now accepts an optional event, matching the bulk queue, because it never reads event data.
  - The confirmation dialog now labels an unbound send **No event bound** instead of showing a placeholder event name.
- **Expired Campaign Pauses (`/dashboard/email-manager`)**: The worker writes `paused_until` on a relay quota error and never clears it, so a campaign retried days later still rendered as *Paused by the SMTP daily quota*. A pause is now only treated as active while its timestamp is in the future, in both the progress panel and the campaign list.

---

## [1.0.84] - 2026-12-01

### Added
- **Retry Failed Recipients (`/dashboard/email-manager`)**: The campaign progress panel now offers a **Retry failed (n)** action next to *Detach event*.
  - It is shown only for a `completed` campaign with failed recipients, which is the only state the retry endpoint accepts (anything else returns `409`), and it asks for confirmation first.
  - The confirmation states what happens: failed rows return to `pending`, nobody who already received the campaign is emailed twice, and the throttled worker resends them about 10 at a time every 15 minutes inside the 9,000 per 24-hour relay budget — naming the resume time when that budget is already spent.
- **Server-Side Check-In Badge Webhook (`POST /api/printers/checkin-badge`)**: Badges can now be enqueued without an open dashboard tab, so n8n can print when no browser is on the print station.
  - Resolves the registration by `registration_id`, `attendee_id`, or `ticket_id`, renders the badge through the shared `lib/printers/badge-job.ts` builders so server and browser badges are identical, and writes the same deterministic `print_jobs` document the browser watcher uses.
  - Authenticated with the `PRINT_WEBHOOK_SECRET` shared secret (falling back to `N8N_WEBHOOK_API_KEY`), and supports `dry_run` to inspect the payload without writing.

### Improved
- **Campaign Polling After Retry**: The progress panel restarts its 30-second polling after a retry, since the campaign returns to `queued`, and stops it once the campaign settles instead of holding an idle timer.

### Fixed
- **Print Station Watcher Coverage**: The real-time check-in watcher watches every event again instead of only the event selected for template preview, so a check-in on any other event reaches the print queue.
- **Watcher Survives Deploys**: The watcher runs on every tab with the station enabled rather than only the tab holding the leader lease, so a stale tab from an older bundle can no longer disable it and silently drop badges. It is now gated on the authenticated organizer and logs enqueue results.
- **No Duplicate or Republished Badge Jobs**: The server webhook creates the print job with a create-only precondition, so a browser and a server enqueue of the same check-in can no longer duplicate a label or republish a job the print station had already claimed.

---

## [1.0.83] - 2026-11-30

### Added
- **Brand Messaging & Naming Guide (`ai-guidelines/brand-messaging.md`)**: Canonical reference for GDG naming, wired into `AGENTS.md` and the AI guidelines index.
  - Distinguishes the umbrella program (`Google Developer Groups`, always plural, abbreviated `GDG`) from a single chapter (`Google Developer Group [CITY]` / `GDG [CITY]`).
  - Documents organizer titles, standard community boilerplate, where each canonical string lives, and a pre-ship copy audit command.

### Changed
- **Chapter Naming Everywhere**: Every chapter reference now reads `Google Developer Group (GDG) Jakarta` — public pages, SEO metadata, dashboard account badge, email templates, sponsor documents and emails, signed PDFs, certificates, and the X.509 signing certificate subject. References to the global program were kept as `Google Developer Groups`.
- **Organizer Title (`GDG Lead` → `GDG Organizer`)**: Legacy `gdg_lead` role values now render the approved `GDG Organizer` label in role badges.

### Fixed
- **Print Station Live Check-In Watcher**: Registration documents are normalized and `checked_in_at` accepts both ISO strings and Firestore Timestamps, so externally synced check-ins are compared against their previous timestamp instead of being missed or reprinted.

---

## [1.0.82] - 2026-11-30

### Added
- **Daily Cap Surfacing for Bulk Campaigns (`/dashboard/email-manager`)**: A campaign larger than one daily budget freezes at exactly 9,000 sent while the queue worker intentionally skips its runs, which used to look like a stalled "Sending" spinner.
  - Campaigns now show an amber **Daily cap reached** badge instead of the spinner, with a "Daily relay budget (rolling 24h)" meter and an alert naming the resume time and how many more daily budgets the queue needs.
  - The campaign list mirrors the badge and resume time, and adds a shared relay budget meter in its footer.

### Improved
- **Relay Budget Endpoint**: The rolling 24h relay usage is served by a dedicated, lightweight n8n `Bulk Email Budget` workflow that reads only the send log, keeping the per-campaign status endpoint fast and memory-safe.
- **Honest Failure States**: When the budget read fails, the progress panel still renders and says the budget is unavailable instead of silently reverting to a frozen progress bar.

---

## [1.0.81] - 2026-11-29

### Added
- **Campaign Progress, Retry & Event Detach (`/dashboard/email-manager`)**:
  - Bulk campaigns now have a live progress panel backed by the published n8n status, campaigns, recipients, and retry webhooks, polling every 30 seconds only while a campaign is `queued` or `sending`.
  - **Retry Failed** resets failed recipients on completed campaigns only (non-completed returns 409), and **Detach Event** unbinds a campaign from its event without touching queue state or email content.
- **No-Event Email Blasts**:
  - The composer starts on **No event** and no longer auto-selects the first published event; chapter-wide audiences (`chapter_members`, `chapter_members_never_registered`, `event_chapter_teams`) resolve without one, and the email subject becomes the campaign label when no event is bound.
  - A no-event campaign is displayed by its subject in the campaign list and progress panel, while `event_title` is deliberately left unchanged so `[[EventName]]` stays stable for recipients not yet sent.

### Improved
- **Audience Breakdown**: The audience selector reports fetched members, dropped missing emails, dropped by filter, and duplicates removed so organizers can see why a segment differs from the Bevy total.
- **Campaign List UI**: Campaigns are listed newest first with a readable audience label, and polling or loading states use shimmer skeletons.

---

## [1.0.80] - 2026-11-29

### Added
- **Throttled Bulk Email Queue (`Send Bulk Email API` + `Bulk Email Sender Worker`)**:
  - Email blasts now queue into n8n Data Tables (`bulk_email_campaigns`, `bulk_email_recipients`) and drain through a 15-minute worker in batches of 10, capped at 9,000 recipients per rolling 24 h so the Google Workspace SMTP relay limit (10,000/day) is never exhausted.
  - Per-recipient progress is tracked (`pending` / `sent` / `failed`); a relay quota reply keeps the row `pending` and pauses sending for 3 hours instead of burning the daily budget.

### Improved
- **Batch Email Guard (`BulkEmailSwitchDialog`, `src/lib/email-rate-limit.ts`)**:
  - Any dashboard batch above 50 recipients now asks before looping the single Send Email API and offers **Use Bulk Email API** instead; batches above 300 can no longer single-send.
  - Guarded actions: batch reject, waitlist, resend interest, cancel (cancellation reason preserved), and Venue Ticket delivery. Payment-link regeneration warns only because each link is unique, and batch approve stays transactional through the Bevy webhook.
- **Failure Alerts for Bulk Email Workflows**:
  - The n8n ingest and worker now report failures through one shared error workflow that emails the workflow name, execution link, failed node, and error message to `info@gdgjakarta.org`.

---

## [1.0.79] - 2026-11-28

### Improved
- **Short Links Form & UX Polish (`advanced-options.tsx`, `pro-targeting-fields.tsx`, `create-link-dialog.tsx`)**:
  - Redesigned the Link Cloaking toggle row to align cleanly with Redirect Type and added dynamic state text.
  - Added strong password generation, show/hide toggle, and copy button to Password Protection.
  - Replaced the native `datetime-local` expiry input with the shared `DatePicker` (`withTime`), added a Popover emoji icon selector for Link Bundle items, and added a random slug generator with live URL preview.

---

## [1.0.78] - 2026-11-28

### Added
- **In-House Cloudflare Shortlink Redirect Worker (`workers/shortlink/`, `gdgjakarta.org`)**:
  - Replaced Short.io Pro with a dedicated Cloudflare Worker backed by `SHORTLINKS_KV` and `SHORTLINKS_DB` (D1) on `gdgjakarta.org`, with `/` redirecting to `https://gdgjakarta.com` and branded 404 responses.
  - Added full Pro & edge capabilities: custom slugs, `301`/`302`/`307`/`308` redirects, time expiration + `expiredURL`, PBKDF2-SHA256 + HMAC-SHA256 password-protected links, iframe cloaking, OS (Android/iOS) and country geo-targeting, UTM merging, Meta/GTM/GA4 retargeting pixel interstitials, atomic `max_clicks` limits, sticky A/B split testing, Link Bundles, and mobile deep linking (`/.well-known/apple-app-site-association` & `assetlinks.json`).
- **Shortlink Dashboard Pro UI, Analytics & External API (`/dashboard/links`, `/api/links/shorten`)**:
  - Updated `/dashboard/links` with Pro targeting fields, clickstream table, legacy + live click analytics, domain deep-link config, and offline SVG QR generation.
  - Added fail-closed `/api/links/shorten` (`POST`/`GET`) protected by `SHORTLINK_API_KEY` / `N8N_WEBHOOK_API_KEY`.
- **Migration CLI, Preview Secrets Sync & Ops Skill**:
  - Added `scripts/migrate-shortio-to-d1.mjs`, `scripts/sync-preview-secrets.mjs`, `.agents/skills/shortlink-ops/SKILL.md`, and `docs/shortlink-cutover-runbook.md`, migrating 83 active links and 163,595 legacy clicks from Short.io.

### Changed
- **Shortlink Provider Cutover (`wrangler.jsonc`, `.env.example`)**:
  - Switched `SHORTLINK_PROVIDER` to `"cloudflare"` and removed legacy `SHORTIO_*` config entries.

---

## [1.0.77] - 2026-11-27

### Fixed
- **App Metadata Base URL (`app-config.ts`)**: Changed fallback `APP_CONFIG.url` from `https://gdgjakarta.org` to `https://gdgjakarta.com` so Open Graph image and logo URLs resolve to the web app domain.

---

## [1.0.76] - 2026-11-27

### Added
- **Open Graph Logo Tag (`layout.tsx`)**: Added `og:logo` metadata pointing to the 512px GDG Jakarta logo for richer link previews.

---

## [1.0.75] - 2026-11-27

### Changed
- **Default Sponsor Document Bank Account Name (`sponsor-document-actions.ts`, `sponsor-document-preview.tsx`)**: Default bank account name is now `FACHRIDAN TIO MUAFA`; saved templates using the previous name are migrated on load.

---

## [1.0.74] - 2026-11-27

### Added
- **Public Header Account Menu & Manage Event Shortcut (`public-header.tsx`, `public-event-header.tsx`)**:
  - Signed-in users now see a circular avatar menu beside **Dashboard** in the public header showing name and email, with Dashboard and Sign out actions.
  - Organizers and core team members viewing a live event page get a **Manage Event** button that opens the event in the dashboard.

---

## [1.0.73] - 2026-11-27

### Improved
- **Check-in Rate Lookup & Caching (`client.ts`, `bevy-actions.ts`)**:
  - Added a bounded 10-minute in-memory server TTL cache (`checkInRateLkgCache`, max 2,000 entries) for `ready` and `unavailable` check-in rate results, with per-row `forceRefresh` bypass support.
  - Batched Tier 1 Firestore member lookups into a single `IN` query with field projection (`email`, `bevy_member_id`), fixed numeric `bevy_member_id` parsing, and made Algolia config pre-warming lazy so it only runs on Tier 1 misses.
- **Check-in Rate Radial Ring UI & Filters (`registrants-tab.tsx`, `member-detail-dialog.tsx`)**:
  - Redesigned the curation-mode Check-in Rate cell with a compact `20x20` SVG radial progress ring, inline `rate% checkedIn/registered` readout, and a hover/focus-revealed force-refresh button.
  - Separated `0% (No-shows)` from `No History (0/0)` in the Check-in Rate filter and added a `Hydrated first 500` indicator when progressive hydration reaches the 500-registrant cap.

### Fixed
- **Masked-Email Matching, Rate Clamping & Cancel Leak (`client.ts`, `registrants-tab.tsx`)**:
  - Hardened `isEmailMatch` to enforce exact local-part length and non-wildcard character matching, clamped check-in rates to `[0, 100]`, and fixed `inFlightEmailsRef` / `"loading"` cache entry leaks when canceling hydration.

---

## [1.0.72] - 2026-11-27

### Fixed
- **Google Maps Billing Leak Fix (`GoogleMapsPinpointDialog`)**:
  - Decoupled `initMap` from coordinate state so the map initializes once per dialog open instead of re-creating a Dynamic Map and triggering reverse geocoding on every click or pin drag.
  - Eliminated redundant `reverseGeocode` calls after Places Details / POI clicks and on default open, and fixed the Places Autocomplete session-token lifecycle with a 450ms debounce and 3-character minimum query length.
- **Mixpanel & Production Fetch Logger (`mixpanel.ts`, `ApiLoggerBoot`)**:
  - Disabled production debug mode, autocapture, and heatmaps, and defaulted session replay to `0%` (configurable via `NEXT_PUBLIC_MIXPANEL_REPLAY_PERCENT`).
  - Restricted `ApiLoggerBoot` global `window.fetch` wrapping to `development` only.

### Improved
- **Firestore Read, Listener & TTL Optimization (`overview/route.ts`, `firestore-analytics.ts`, `content/hooks.ts`, Event Tabs, `use-print-station.ts`, `stream-actions.ts`)**:
  - Added R2 caching to Tickets analytics (`overview/route.ts`), switched active dashboard user counts to Firestore REST `COUNT` aggregation, removed public CMS `onSnapshot` listeners, eliminated duplicate `getEventRegistrations` reads before live subscriptions across 5 event tabs, bounded unscoped print-station fallback with `limit(100)`, and added `ttl_at` timestamps for Firestore TTL auto-expiry on `event_stream_codes` and `event_stream_sessions`.
- **Cloudflare Workers, R2, Images & Bundle Size (`wrangler.jsonc`, `next.config.mjs`, `r2/client.ts`, `package.json`, `delivery/track`, `ga4.ts`, `resmi-emeterai.ts`, Print Worker URLs)**:
  - Added Cloudflare Workers Observability head sampling (`10%` logs / `5%` traces), set 31-day `images.minimumCacheTTL`, uninstalled `googleapis` (replaced with native `fetch`), lazy-loaded `@aws-sdk/client-s3`, routed Print Worker guide assets and macOS installers directly through R2 CDN (`assets.gdgjakarta.org`), and added caching to CekResi tracking, GA4 OAuth tokens, and Resmi.ID pricing info.

---

## [1.0.71] - 2026-11-26

### Fixed
- **Event Short Link Lookup & Canonical Destination URL (`EventShortLinkButton`, `shortio-actions.ts`, `events-columns.tsx`)**:
  - Updated live event page destination URLs from `https://gdgjakarta.org/events/<id>` to `https://gdgjakarta.com/events/<id>` so Short.io lookups, generation, and slug updates match the canonical web app domain while keeping shortlinks on `gdgjakarta.org`.

---

## [1.0.70] - 2026-11-26

### Fixed
- **Sign-In Loop, Member-Dashboard Redirect Loop & Dynamic Organizer RBAC (`firestore.rules`, `auth-actions.ts`, `auth-provider.tsx`)**:
  - Provisioned `SESSION_SECRET` and updated `setAuthSessionCookie` to fail loudly (`cookieSet: false`) so `GoogleButton` surfaces an error toast instead of looping between `/auth/login` and `/dashboard`.
  - Refactored `firestore.rules` to eliminate `maximum of 1000 expressions to evaluate has been reached` crashes for non-hardcoded organizers, removed `isBootstrapOrganizerEmail()` and all hardcoded email allowlists (`ORGANIZER_EMAILS`), tightened masked-email matching (exact length, prefix, trailing suffix), and closed a referral-points self-update loophole.
  - Upgraded `restoreSessionCookieAction` to O(1) UID-first Firestore reads with explicit Bearer token + `bevy_user_id` follow-up and `limit: 5` fallback, guarded `onIdTokenChanged` against Google sign-in / redirect races, prevented `"Member"` fallbacks from overwriting verified team `chapter_role` values, and removed the stale `/dashboard` → `/dashboard/admin` redirect in `next.config.mjs`.
  - Tightened `isMaskedEmailMatch` in `sync-service.ts` (exact length + unique match) and preserved clean unmasked Firestore emails during Bevy sync.
  - Added transient Bevy outage (`429`, `>= 500`, empty team response) fallback to the caller's own Firestore UID document in `validateBevyOrganizer`, plus unit tests in `tests/auth/auth-sync-invariants.test.mjs`.

---

## [1.0.69] - 2026-11-26

### Fixed
- **Registration & Stock Concurrency Hardening (`registerMemberForEvent`, `EventRegistrationModal`)**:
  - Re-verified venue, session, ticket, bundle, and merchandise/variation stock quotas atomically inside Firestore `runTransaction` to prevent TOCTOU overselling during high-concurrency ticket drops.
  - Handled mid-submit capacity races cleanly: free events with waitlist enabled automatically flip to `waitlisted` (suppressing friend voucher issuance and Bevy auto-approve), while paid checkouts with a generated DOKU invoice reject cleanly and best-effort cancel the invoice via `cancelPaymentLinkAction`.
  - Mapped Firestore `aborted` contention errors to a user-friendly retry prompt and switched referrer `referral_points` / `referrals_count` updates to atomic Firestore `increment()`.
- **Atomic DOKU Payment Approval Counter (`updateRegistrationFromPayment`)**:
  - Replaced non-atomic `GET` → `PATCH` counter updates with Firestore REST `documents:commit` `fieldTransforms` (`increment: 1`) via `incrementFirestoreField`, gated strictly on `!wasApproved` to prevent counter drift or double-incrementing during concurrent payment webhooks.

### Improved
- **O(1) Event Check-In Counter (`updateRegistrationCheckIn`)**:
  - Replaced the $O(N)$ full-collection `getEventRegistrations` recount on every QR scan with atomic `increment(1)` on check-in and a 1-read clamped transaction decrement on undo check-in (skipping counter writes on duplicate scans), cutting check-in Firestore reads by ~99.8% on 1,000-attendee events.

---

## [1.0.68] - 2026-11-26

### Added
- **Restricted Event YouTube Stream Access (`/dashboard/events/[eventId]` → Stream, `/events/[eventId]/watch`)**:
  - Added an organizer **Stream** tab on Event Details with a **Public vs. Whitelisted** access mode toggle, automatic sync of approved/paid/attended event registrants plus manual email whitelist management, dynamic viewer watermark toggle, shareable watch link, and live viewing session monitoring with 1-click **Revoke**.
  - Added `/events/[eventId]/watch` with a server-gated 2-step email OTP flow (6-character single-use codes via n8n `/webhook/api/send-email`, 10-minute TTL, max 5 attempts, 1/60s & 5/hr rate limits, automatic revocation of prior sessions), jittered 45–60s session heartbeats with organizer kill-switch enforcement, and `navigator.sendBeacon` session expiration on page leave (`POST /api/events/[eventId]/stream/leave`).
  - Added `ProtectedYoutubePlayer` (`youtube-nocookie.com` IFrame API) with a click-shield overlay, custom accessible playback controls, loading/retry states, and a moving dynamic viewer email/session watermark.
  - Added O(1) Firestore whitelist subcollection (`event_streams/{eventId}/whitelist/{emailHash}`), AES-256-GCM `v2` video ID sealing bound to `eventId` AAD, atomic Firestore REST CAS preconditions (`commitFirestoreDocIfMatch`), and deployed matching `firestore.rules`.

### Fixed
- **Security & Performance Hardening**:
  - Fixed `EMAIL_REGEX` quadratic ReDoS, hardened `parseVideoUrl` against unsafe `javascript:` schemes / spoofed hostnames (and added `youtube.com/live/` & `youtube-nocookie.com/embed/` support), removed hardcoded/third-party secret fallbacks in `stream-actions.ts` and `session-cookie.ts`, added HTML escaping for OTP emails, and added paginated projected registrant sync past 5,000 docs.

---

## [1.0.67] - 2026-11-25

### Added
- **Certificate Verification Badge & QR Code Stamping (`/dashboard/events/[eventId]` → Certificates)**:
  - Added **Stamp Verification Badge & QR Code** toggle and corner position selector (`Bottom Right`, `Bottom Left`, `Top Right`, `Top Left`) for Attendance and Speaker certificates, stamping the X.509 PKCS#7 Digitally Signed badge and per-recipient `SCAN TO VERIFY` QR card onto Google Slides, Google Drawing, and built-in PDFs.
  - Added `{{verification_badge}}` and `{{qr_code}}` Google Slides placement placeholders (with live n8n `Generate Certificate API` layout inspection via `x-certificate-slots`) and a `verification_badge` overlay field for Google Drawing templates so organizers can position the badge and QR code at exact template coordinates.

### Changed
- **Certificate ID Placeholder & Certificates UI Polish**:
  - Renamed the certificate ID placeholder to `{{certificate_id}}` / `certificate_id` while retaining `{{certificateId}}` and `{{certificate_code}}` as backward-compatible aliases.
  - Added a rounded border around the **Issued Certificates** table and updated the wrap-up release label from `end_date` to **"Auto-unlock after event ends (with manual override)"**.

### Fixed
- **Firestore Security Rules for `event_certificates` (`firestore.rules`)**:
  - Added `isValidEventCertificate(data)` schema validation and `match /event_certificates/{certificateId}` rules (supporting organizer/team issuance and updates, authenticated member attendance self-claim, and public token verification at `/certificates/[token]`), resolving `"Failed to save speaker certificate record in Firestore."`.

---

## [1.0.66] - 2026-11-25

### Fixed
- **Registrants CSV Export Column Alignment (`/dashboard/events/[eventId]` → Registrants)**:
  - Updated `handleExportCsv` to respect `visibleStandardColumns` toggles from `ColumnCustomizer` (in addition to `selectedQuestionColumns`), so hidden standard columns (Status, Check-in Rate, Reviewed By, Ticket Pass/Voucher/Referral, Merchandise, Session Track, Bevy Check-In, All Responses, Registered At) are omitted from exported CSVs while keeping `Name` and `Email` always included.
  - Aligned exported CSV column ordering with the live Registrants table and gated `Session Track` on `hasSessions`.
  - Properly CSV-quoted header cells so custom question labels containing commas or quotes no longer shift columns.

---

## [1.0.65] - 2026-11-25

### Fixed
- **PERURI e-Meterai Live Placement Precision & Preview Sizing (`/dashboard/partnership` → Sign Partner PDFs)**:
  - Calibrated the live canvas preview box to the measured PERURI e-Meterai square dimensions (`10% × 7%` on A4, `~59 × 59 pt`) and hid the resize handle on fixed-size e-Meterai overlays.
  - Centered Resmi.ID's `22% × 8%` (`~131 × 67 pt`) widget box on the preview square's center in `sign-pdf.ts` (`x = cx - 0.11 * viewW`, `y = cy - 0.04 * viewH`), eliminating the horizontal and vertical centering offset between the live preview and stamped PERURI seal.
  - Included prior e-Meterai post-release fixes: compacted `isValidPartnerSignedDocument` in `firestore.rules` below Firestore's 1,000 CEL expression limit, fixed Resmi.ID top-left coordinate origin and mutually exclusive `corner` vs `x`/`y` submission, aligned **"Place Signature Beside e-Meterai"** to keep the QR uncovered, and removed button underline inside `AlertDescription`.

---

## [1.0.64] - 2026-11-24

### Fixed
- **Cloudflare Web Analytics Window & Retention Guard (`/dashboard/organizer`)**:
  - Enforced Cloudflare Web Analytics hard API constraints (maximum single query span of 90 days against Cloudflare's 13w2d limit, and trailing 180-day data retention horizon), eliminating `account cannot request a time range wider than 13w2d` on `All Time` and wide date filters.
  - Added graceful zero-metric handling when a requested historical window ends before the 180-day retention horizon.
  - Bumped website analytics cache key to `v2` to immediately invalidate stale cached error payloads.

---

## [1.0.63] - 2026-11-24

### Fixed
- **Partner Removal Persistence (`/dashboard/partnership`)**:
  - Updated `deleteChapterSponsorAction` to record deleted `bevy_id`s in `system_settings/chapter_sponsors` (`deleted_bevy_ids`) and updated `getChapterSponsorsAction` to skip those IDs when syncing from Bevy, preventing removed partners from being re-synthesized on page refresh.

---

## [1.0.62] - 2026-11-24

### Added
- **Unified Platform & Community Analytics Hub (`/dashboard/organizer`)**:
  - Added full-width **Platform & Community Analytics** hub with 5 data-grounded tabs (**Website**, **Events**, **Tickets**, **Members**, **Instagram** `@gdgjakarta`), **All Time** (default), **Date Range**, **Monthly**, and **Yearly** filters, and R2-backed caching (`/api/analytics/overview`).
  - Added interactive offline **World Choropleth Map** (`world-atlas` + `d3-geo` + `topojson-client`) on the Website tab with Users/Visits vs Page Views toggle, backed by GA4 Data API, Cloudflare Web Analytics GraphQL API, and Firestore `members.last_active`.
  - Added **Copy AI Prompt** dropdown (`prompt-builder.ts`) generating Markdown report prompts for **Sponsor Proposal**, **Partner Impact Report**, or the active tab.
  - Added **Instagram Insights & Meta Ads Boost Tracking** (`@gdgjakarta` Meta Graph API `v25.0` + `META_AD_ACCOUNT_ID`): views, reach, interactions, followers & net change, audience split, daily reach, interaction mix, follower demographics, top posts (with media type badges, WIB date/time, iconified likes/comments/shares/saves/interactions/engagement/views), **Active Ads** & **Ad Spend** KPIs, per-post `Ads` / `Ads Active` badges, and a dedicated **Boosted Posts (Meta Ads)** list with spend breakdown.
- **Full-Height Paginated Events Card**: Expanded `GDGUpcomingEvents` to match the side column height with 10-per-page pagination and clean scrollable overflow.

---

## [1.0.61] - 2026-11-24

### Added
- **Official PERURI e-Meterai via Resmi.ID (`Sign Partner PDFs`)**:
  - Added optional PERURI e-Meterai stamping (`RESMI_API_KEY`, `RESMI_WEBHOOK_SECRET`, `RESMI_API_BASE_URL`) with automatic `dk_test_` (Sandbox) vs `dk_live_` (Live) detection, live pricing from `GET /emeterai/info`, and a Live-mode Rp10.500 confirmation modal.
  - Added draggable e-Meterai canvas box (max 1 per PDF) with `TL`/`TR`/`BL`/`BR` corner snap presets, PERURI `document_type` selector (default `Surat Perjanjian`), and quick **Resmi.ID Dashboard** links (`https://docs.resmi.id/dashboard`) including direct **Top up in Resmi.ID Dashboard** prompts on HTTP `402`.
  - Implemented async R2 webhook staging (`POST /api/webhooks/resmi-emeterai` + `emeterai-finalizer.ts`), 3s organizer auto-polling (`syncPartnerEMeteraiStatusAction`), 1-click **Retry Stamp** (`retryPartnerEMeteraiStampAction`), partner email lock until stamping completes, and **Official PERURI e-Meterai** serial verification on `/partnership/signed-documents/[token]`.
  - Updated `firestore.rules` (`isValidPartnerSignedDocument`) to validate the 10 optional `emeterai_*` fields while keeping `list`/`create`/`update`/`delete` restricted to `hasTeamAccess()`.
- **Bolder Signatures & e-Meterai Alignment**: Added **Bold signature strokes** (~1px ink dilation) for uploaded/saved signatures, expanded Freehand Draw pen width (`4px` default, max `8px`), and added **Place Signature Above e-Meterai** to align signatures cleanly without covering the PERURI QR code.

### Changed
- **Default Audit Page Toggle**: Changed **Append E-Certificate & Audit Page** (`includeCertificatePage`) default from `true` to `false` in `SignDocumentsTab` and `POST /api/partnership/sign-pdf`.

---

## [1.0.60] - 2026-11-24

### Added
- **Prefill Invoice from Quotation**: Added 1-click **Create Invoice from Quotation** row action on Quotations and a **Prefill from Quotation** selector inside the Invoice editor in `SponsorDocumentsDialog`, copying billing/contact/signatory details, event metadata, tier, currency, bank details, deliverables, and cloned line items/totals while persisting `source_quotation_id` and `source_quotation_number` in `sponsor_documents`.

---

## [1.0.59] - 2026-11-24

### Added
- **Separate Partner Signatory Fields (`partner_signer_name` / `partner_signer_title`)**: Added optional **Signatory Name** and **Signatory Title** inputs under **Sponsor Billing & Signatory Info** in `SponsorDocumentsDialog` so the partner's authorized signatory can differ from the main Contact Person while falling back to Contact Person / Title when left blank. Updated Quotation, LOA, and MOU signature blocks in `SponsorDocumentPreview`, `saveSponsorDocumentAction`, and the public counter-signature portal pre-fill.

### Fixed
- **MOU Clause Line Breaks & Indentation**: Applied `whitespace-pre-wrap` to the MOU intro, Clauses 1, 4, 5, and 6, and disclaimer in `SponsorDocumentPreview` so multi-line formatting and bullet indentation render accurately in both the live preview and public PDF view.

---

## [1.0.58] - 2026-11-24

### Added
- **Clear Queue Action**: Added a red-outline **Clear Queue** button with confirmation dialog in the Real-Time Print Queue header (`clearPendingPrintQueue`), batch-deleting pending jobs in chunks of 400 without affecting printed, failed, or currently printing jobs.
- **Printers Dashboard Shimmer Skeletons**: Added `<Shimmer />` loading skeletons for Print Queue Activity KPI, Connected Print Stations cards, and Real-Time Print Queue rows (both initial load and manual Refresh) to eliminate `0` / empty-state flashes.

### Improved
- **Readable Badge Name Fitting**: Updated `name-fit.ts` to keep the first 2 words intact (including prefix-led names like `R. Muhammad`), gently shrink font down to 70% (`min 9.5pt`), and drop excess trailing initials rather than collapsing into unrecognizable all-initials (`R. M. M. D. M. W.`).
- **Badge Overflow Protection & Multi-Role Cleanup**: Added `normalizeBadgeRole` (primary role only before `,` / `;` / `|` / spaced `/`), `abbreviateBadgeCompany` (`Univ.`, `Inst.`, `Kemen.`, `Poltek.`, `ST`, `PT` for long names), tightened default badge CSS (`8pt` title, `6.8pt` company, `15.5mm` QR, 2-line clamp), and added progressive vertical overflow sacrifice (`shrink title/company → hide Event Name → hide Ref Code → zoom fallback`) so the ticket pill never clips.

### Fixed
- **Real-Time Check-In Watcher Queue Flood**: Guarded `usePrintStation` against empty Firestore cache snapshots (`!snap.metadata.fromCache`), enforced a 2-minute `checked_in_at` recency window, and added a 10-item per-snapshot burst cap so historical check-ins or bulk syncs can never flood the print queue.

---

## [1.0.57] - 2026-11-23

### Added
- **Manual Print Badge Trigger on Registrants & Dossier**: Added a 1-click **Print Badge** icon button and dropdown action on every row in the Registrants tab, plus a **Print Badge** button in the Application Dossier header, creating a fresh Print Queue job regardless of the auto-print-on-check-in setting.

---

## [1.0.56] - 2026-11-23

### Added
- **Print Queue Organizer Attribution (`Triggered by`)**: Automatically stamps `auth.currentUser` name and email on every enqueued print job and displays a **Triggered by** column in the Real-Time Print Queue table.
- **Live Queue Indicator & Manual Refresh**: Added a pulsing `● Live · Updated HH:mm:ss` badge and a **Refresh** button (`fetchRecentPrintQueue`) in the Real-Time Print Queue header.

---

## [1.0.55] - 2026-11-23

### Fixed
- **Printer Template Quick-Pick TypeScript Build**: Widened `ticket_type` before fallback `.trim()` in `ConfigurePrinterTemplateDataDialog` for strict TypeScript production builds.

---

## [1.0.54] - 2026-11-23

### Added
- **Editable Shipping Labels Dashboard Tab**: Added a Monaco HTML/CSS editor, click-to-insert token bar (`[[contactLine]]`, `[[mapsQr]]`, etc.), live thermal preview with Maps QR toggle, and **Save Current as Default** / **Reset to Saved Default** / **Restore Built-In** actions.
- **Responsive Shipping Label Presets**: Added `buildShippingLabelCoreCss` and `syncShippingTemplateDimensions` so shipping labels automatically rescale across `40×30mm`, `50×30mm`, `60×40mm`, portrait, and custom roll sizes.
- **Print Queue Pagination & Cancel Queued Action**: Raised live queue history to 200 jobs with `10 / 25 / 50` per-page pagination, removed the static `(30)` tab count, and added transactional `cancelQueuedPrintJob` (`×`) buttons.
- **Speaker Thank-You Icon & Capacity Sync**: Added an amber `Award` icon for `speaker_thank_you` email templates and synced `max_attendees` from Bevy `total_capacity` on event creation.

### Improved
- **CT221B Portrait Rotation & Native App `v2.5.0`**: Added 90° clockwise portrait rotation onto `50×30mm` physical rolls, fixed TSPL polarity and `WKWebView` CSS px sizing, centered Notch HUD pills, and uploaded signed `v2.5.0` macOS `.dmg` / `.zip` / `install-macos.sh` to Cloudflare R2.
- **Shipping Label & Delivery UI Polish**: Full-width single-line recipient name with initials fallback, single-line `WA • email` auto-shrink, overflow-safe `Note:` / `Items` spacing, compact single-row Printers header toolbar, and full-width + 2-column action buttons in `MerchandiseDeliveryStatusDialog`.
- **Template Quick-Pick Data Accuracy**: Populated actual registrant role, company, email, ticket type, ref code, and attendee ID in `ConfigurePrinterTemplateDataDialog`.

---

## [1.0.53] - 2026-11-23

### Added
- **Direct Bluetooth Thermal Printing (CT221B BLE + TSPL)**: Added CoreBluetooth BLE support in `GDG Print Station.app v2.5.0`, pure TSPL raster encoder (`tspl-ct221b.ts`), Chromium Web Bluetooth fallback (`web-bluetooth-ct221b.ts`), and Bluetooth darkness/gap configuration.
- **Per-Document MOU Clause Overrides**: Allowed customizing MOU clauses per sponsor document.

### Fixed
- **Bevy Sponsor Logo Sync & Web Bluetooth BufferSource**: Sent relative logo paths to Bevy while surfacing sponsor sync errors, and fixed `Uint8Array` chunk typing for TypeScript 5.7+ builds.

---

## [1.0.52] - 2026-11-23

### Improved
- **Partnership Document Creation Menu**: Consolidated Invoice, Quotation, LOA, and MOU creation buttons into a single dropdown menu inside `SponsorDocumentsDialog`.

---

## [1.0.51] - 2026-11-20

### Added
- **Per-Document LOA Clause Overrides & Workshop Toggle**: Added customizable LOA clause overrides and an optional workshop clause toggle when generating partner Letters of Agreement.

---

## [1.0.50] - 2026-11-20

### Fixed
- **Cloudflare Worker Bundle Size**: Disabled sourcemap uploads in `wrangler.jsonc` to stay comfortably under the 60 MiB Workers upload limit.

---

## [1.0.49] - 2026-11-20

### Fixed
- **PDF Fontkit Dependency**: Added `@pdf-lib/fontkit` explicitly to `package.json` for production builds.

---

## [1.0.48] - 2026-11-20

### Fixed
- **Partner Email Dialog Wrapping**: Fixed text and attachment wrapping inside the Send Document via Email dialog.

---

## [1.0.47] - 2026-11-20

### Changed
- **Default Partnership Website**: Set default event website in partnership document templates to `https://gdgjakarta.org/`.

---

## [1.0.46] - 2026-11-20

### Improved
- **Compact Sponsor Document Actions**: Switched the sponsor document email action to a compact icon button.

---

## [1.0.45] - 2026-11-20

### Added
- **Attendance & Speaker Appreciation Certificates**: Launched end-to-end event certificate generation with PKCS#7 digital signing, Cloudflare R2 storage, public verification, and n8n email dispatch workflows.
- **Sponsor Document Signing & Custom Titles**: Added direct Sign Document action, custom document title support, and MOU Clause 6 overrides.
- **Multi-Recipient Email API**: Added CC, BCC, and multi-recipient support to the `send-email` API.

---

## [1.0.44] - 2026-11-20

### Fixed
- **Public Partner Confirmation Writes**: Updated Firestore rules and error handling to permit public `chapter_sponsors` confirmation writes and surface write failures cleanly.

---

## [1.0.43] - 2026-11-19

### Improved
- **Partnership Loading Skeletons**: Added shimmer skeleton states while loading Brand Guide URLs, email headers, and confirmation URLs in the Partnership tab.

---

## [1.0.42] - 2026-11-19

### Fixed
- **Email Custom Note Formatting & Signing Canvas**: Preserved line spacing and emphasis in partner email custom notes and refined the PDF signing canvas layout.

---

## [1.0.41] - 2026-11-19

### Fixed
- **Email Custom Note Font Normalization**: Stripped pasted inline font styles from partner email custom note HTML so emails render consistently.

---

## [1.0.40] - 2026-11-19

### Added
- **Rich-Text HTML Note Editor**: Added a rich-text note editor to the Partner Email dialog.

---

## [1.0.39] - 2026-11-19

### Added
- **Partner PDF Signage & X.509 E-Certificate Portal**: Added the **Sign Partner PDFs** studio (`pdfjs-dist` page viewer, typed/drawn/uploaded signatures, drag & resize placements, optional A4 audit trail page, PKCS#7 X.509 signing with SHA-256 fallback, R2 hosting, and public verification at `/partnership/signed-documents/[token]`).

---

## [1.0.38] - 2026-11-19

### Added
- **Brand Guide URL Setting**: Added a configurable Brand Guide URL setting and quick-open button for non-event chapter sponsors.

---

## [1.0.37] - 2026-11-19

### Added
- **Partner & Sponsor Management Suite**: Launched `/dashboard/partnership` with Bevy chapter/event direct sync, 16:9 poster logo cropper, tokenized Invoice/Quotation/LOA/MOU PDF generator, thank-you email dispatch, and public partner confirmation portals.
- **Async Check-in Rate Column**: Added non-blocking async check-in rate hydration for curation mode on the Registrants tab.

### Fixed
- **Merchandise Delivery Tracking**: Fixed courier name mapping, tracking history display, and delivery status dialog action layout.

---

## [1.0.36] - 2026-11-16

### Improved
- **Direct Check-in Rate Resolution from Member Detail in Curation Mode**: Updated `/dashboard/events/[eventId]` (Registrants Tab) to read live check-in rates directly using member detail stats (`getBevyChapterMemberDetailAction`) without modifying Firestore `members` records or Bevy member sync services.

---

## [1.0.35] - 2026-11-16

### Added
- **Member Detail Dialog & Social Links View**: Added an inspectable member modal on `/dashboard/members` featuring full Bevy + Firestore profiles, direct WhatsApp button (`wa.me`), brand-colored SVG icons for LinkedIn, GitHub, Instagram, X, Threads, and Personal Website, and attendance stats.
- **Personal Information Social Links & Auto-Complete**: Expanded `/dashboard/account` with social fields (LinkedIn, GitHub, Instagram, X with username normalization, Threads, Personal Website) and wired auto-fill into `EventRegistrationModal` when custom questions match.
- **Check-in Rate Badge & Indication in Curation Mode**: Displayed check-in rate badge directly under email on `/dashboard/events/[eventId]` (Registrants Tab) with color indicator dots (Emerald $\ge 75\%$, Amber $50\%-74\%$, Rose $< 50\%$, Muted for new attendees).
- **Check-in Rate Sorting**: Added interactive column header sort and a dedicated "Check-in Rate:" filter dropdown (Highest First / Lowest First) with active filter pill indicator and tie-breaking on attended counts.

---

## [1.0.34] - 2026-11-16

### Added
- **Short.io Dashboard Advanced Features**: Full-featured Short Links dashboard with Links, Analytics, and Domains tabs, click telemetry charts, QR generation, password protection, expiration, and bulk CSV import.

---

## [1.0.33] - 2026-11-15

### Added
- **Thermal Shipping Label Printing for Merchandise Delivery**: Added 1-click and batch thermal shipping label printing to `MerchandiseDeliveryTab`, `DeliveryApprovalDialog`, and `MerchandiseDeliveryStatusDialog`.
- **Conditional Google Maps QR Code**: Automatically renders high-contrast offline SVG QR codes (`SCAN MAPS`) when `maps_url` is provided, expanding recipient & destination details to 100% width when omitted.
- **Cross-Laptop Thermal Printer Selection**: Added `ShippingLabelPrintDialog` with 1:1 paper preview, live printer status, and targeted station/printer pinning so an organizer on one laptop can trigger thermal printing on another laptop's connected printer.
- **Auto-Fit Recipient & Destination Typography**: Formatted recipient names with up to 2-line auto-wrapping and auto-shrinking typography down to `5.5pt`, with email placed cleanly below WhatsApp numbers and dynamic scroll zoom adjustments to guarantee fit without edge clipping.

### Fixed
- **Thermal Printer Connection Guard**: Disabled silent browser dialog fallbacks when no thermal printer is connected, alerting organizers with `toast.error("Please connect printer thermal first")`.

---

## [1.0.32] - 2026-11-15

### Added
- **Native macOS Menu Bar App (`GDG Print Station.app` v2.4.0)**: Built native Swift Menu Bar app with Dynamic Island / Notch Live Activity HUD, replacing the Node.js SEA CLI worker. Includes 1-click test prints, live USB status, auto-fixing shared USB ports, and instant CUPS queue flushing.
- **Direct macOS Disk Image (`GDG-Print-Station-macOS.dmg`)**: Packaged signed native application into DMG and ZIP distributions hosted on Cloudflare R2 with a 1-line quarantine-free installation script.
- **Universal Check-in Auto-Print**: Wired real-time Firestore auto-print into QR Scanner and Registrants tab with deterministic deduplication across multiple stations and browser tabs.

### Improved
- **Dual-Index Print Station Deduplication**: Prevented duplicate Mac listings (Online + Offline) by indexing on both hardware UUID and normalized host name/model, automatically cleaning up stale offline records.
- **Menu Bar & Station Copywriting**: Clarified device status by switching "queue(s)" references to "printer(s)" and enabling full word wrapping on Notch HUD banners to prevent text truncation.

### Fixed
- **Pre-Spool USB Connection Verification**: Verified physical USB presence before sending jobs to CUPS to prevent false success reports when USB cables are unplugged.
- **Stuck CUPS Spool Job Cancellation**: Monitored spool transitions and automatically canceled unprinted jobs when printers are offline or unplugged.
- **Refresh Crash Prevention**: Moved shell calls off the UI thread and outside locks when refreshing printer lists with all USB devices disconnected.

---

## [1.0.31] - 2026-11-15

### Added
- **Interactive Image Adjuster (`AdjustImageDialog`)**: Added macOS Preview-style dark frosted glass backdrop for transparent speaker avatars and 0.5x–3.0x zoom-out range.
- **GDGoC / GDSC Ecosystem Role**: Added `"GDGoC / GDSC"` across speaker confirmation forms, dashboard Add/Edit speaker dialogs, and public event pages.

### Improved
- **Public Speaker Ecosystem Badges**: Assigned distinct color palettes per ecosystem (GDE = Amber, Googler = Blue, WTM = Emerald, GDGoC / GDSC = Cyan, GDG = Rose) and stacked badge pills vertically below speaker names.

### Fixed
- **Public Event Speaker Roster Sync**: Merged Firestore event presenters into Bevy public event tabs (`extractEventSpeakerGroups`, `getAllEventSpeakers`, `getTotalSpeakersCount`) so manually added speakers appear on live event pages with matching counts.
- **Manual Speaker `confirmation_id` Linking**: Included `confirmation_id` when syncing `newSpeakerObj` in `addManualSpeakerConfirmationAction` so public ecosystem badges resolve directly from `event_speaker_confirmations`.

---

## [1.0.30] - 2026-11-15

### Added
- **Bevy `#ID` Badge**: Displayed Bevy person ID badge on speaker items when `bevy_person_id` is present.

### Improved
- **Unified Dietary Restrictions Selector**: Reused the same dietary restrictions checkbox/other component across both Add Speaker and Edit Speaker dialogs.

---

## [1.0.29] - 2026-11-15

### Added
- **Featured Event Dynamic Spotlight & Bevy Data Binding (`/dashboard/partnership`)**: Integrated live Bevy event selector (`BevyEventSelector`), allowing organizers to bind the partnership featured event spotlight directly to published Bevy events. Automatically extracts technology focus tags and description narrative with custom editorial overrides.
- **Dynamic Event Data Tokenizer & Drag-and-Drop Parameter Chips**: Added comprehensive event token resolution (`{{event:title}}`, `{{event:date}}`, `{{event:hours}}`, `{{event:venue}}`, `{{event:capacity}}`) across partnership hero lead paragraphs, highlight cards, and sponsor FAQs with 1-click draggable chips, live resolved preview, and 2-6 card quota limits.
- **Dynamic Sponsor FAQ Event Tokenization (`/partnership`)**: Bound partnership sponsor FAQ questions and answers to live featured event data, updating automatically on the public partnership accordion whenever a new event is set as featured.
- **Event Visibility Toggle**: Added an instant toggle switch on both dashboard configuration and public display for the Featured Event Spotlight section.
- **Contextual Action Links for "Why Us" Value Cards**: Replaced static repetition with tailored contextual action links and dedicated handlers for all 6 partnership value propositions.

### Fixed
- **Mobile Overflow & Button Truncation**: Fixed flexbox wrap, textarea min-height, and button layout overflow in the highlight cards and sponsor FAQ authoring panels.
- **Organizer Dashboard Card Hierarchy**: Swapped card layout positioning so Community Organizers is displayed above the Referral Leaderboard.
- **Homepage Ticketing Accuracy & Community Access Redesign**: Modernized `CommunityAccessSpotlight` with verified monogram, lanyard slot, and updated admission copy clarifying that while most meetups are 100% free, flagship summits offer subsidized community pricing.

---

## [1.0.28] - 2026-11-14

### Fixed
- **Organizer Role Bootstrap & Firestore Permission Deadlock**: Added `isBootstrapOrganizerEmail()` and extended `isMatchingEmail()` in `firestore.rules` to handle Bevy's masked team email format (`f**********@gmail.com`). Prevented chicken-and-egg permission-denied loops when accessing `event_registrations` and updating member documents.
- **Accidental Role Downgrade Prevention**: Hardened `saveFirestoreMember` and `account-profile-tab` so transient Bevy API timeouts or regular profile updates never demote existing organizers/Core Team members back to `"member"`.
- **Bevy Role Standardization & Regional Lead Handling**: Normalized Bevy `roleId: 4` and `"regional_lead"` roles through helper `isGooglerRole()`, ensuring seamless executive permissions across the dashboard.
- **Interactive Role Sync Controls**: Added 1-click **"Sync Roles to Firestore"** on the Chapter Team tab (`/dashboard/members?tab=team`) and **"Sync Role"** on the Account Chapter tab (`/dashboard/account`).

---

## [1.0.27] - 2026-11-13

### Fixed
- **Organizer Role Authority & Chapter Role Persistence**: Resolved role display discrepancy on the account screen by prioritizing active session organizer and core team roles over stale Firestore member records. Updated `saveFirestoreMember` to preserve and persist `chapter_role` alongside user profiles.

---

## [1.0.26] - 2026-11-13

### Fixed
- **Google Sign-In Redirect Loop & Popup Fallback**: Restored `signInWithPopup` as the primary authentication mode with seamless automatic fallback to `signInWithRedirect` when popups are blocked or unsupported by the browser. Memoized `handleGoogleRedirectResult` across concurrent callers and synchronized `onAuthStateChanged` to eliminate auth state race conditions and premature navigation before session cookies settle.

---

## [1.0.25] - 2026-11-12

### Fixed
- **Algolia Member Search Authentication & Content Negotiation (`/dashboard/members`)**: Added `/config/algolia` to protected Bevy API endpoints to inject organizer session credentials, and updated client `Accept` headers to `application/json; version=bevy.1.0` (semicolon). This enables Bevy to return the dynamic secured `chapter_member_key` and allows real-time member searches across all ~17.8k chapter members via Algolia.
- **Server-Driven Pagination & Full 17.8k Member Count**: Configured TanStack Table with manual server-side pagination (10 rows/page) and an enhanced multi-ellipsis pagination bar supporting thousands of pages. Switching between Community Members and Chapter Team tabs now preserves cached member state without falling back to 20 pages.
- **Tab Switching & Search Loading Shimmer States**: Integrated pulsating skeleton shimmer rows on table page fetching and debounced search, with deferred composition to keep tab navigation responsive.
- **Google Auth Redirect Fallback for WebKit Browsers**: Added Firebase `signInWithRedirect` and mount-time `getRedirectResult` handling alongside rewrites for `/__/auth/` to ensure reliable sign-in on browsers where popups fail.

---

## [1.0.24] - 2026-11-12

### Improved
- **Algolia Fast-Path for Member Bevy Sync (`/dashboard/members`)**: Integrated Bevy's official high-throughput chapter Algolia index (`google_chapter_member_index_production`) as a pre-check fast path in `syncSingleMemberToBevyAction`. Syncing members with existing Bevy accounts resolves their Bevy User ID instantly via Algolia with zero Bevy REST calls, avoiding HTTP 429 rate limits during bulk sync operations.

---

## [1.0.23] - 2026-11-12

### Fixed
- **Rate Limit Circuit Breaker on Bulk Bevy Member Sync (`/dashboard/members`)**: Added automatic circuit breaker detection for Bevy API 429 rate limit responses during bulk member sync. When Bevy triggers a rate limit, the loop halts immediately and displays a clear toast notification reporting the exact count of members successfully verified and updated before the limit was reached.

---

## [1.0.22] - 2026-11-12

### Removed
- **Header "Sync with Bevy" Button (`/dashboard/members`)**: Removed the heavy global chapter sync button from the table header to avoid unnecessary background queries; member verification is handled directly and transparently via table row selection and "Bulk sync Bevy ID" action bar.

---

## [1.0.21] - 2026-11-12

### Fixed
- **Bevy Sync Duplicate Resurrection Prevention (`syncBevyMembersToFirestore`)**: Fixed synchronization loop where syncing with Bevy would resurrect deleted numeric Bevy ID documents (`/members/{bevy_user_id}`). The sync service now maps incoming Bevy records against existing Firestore members by verified email and Bevy User ID, prioritizing primary Firebase Auth UID documents and merging directly into them without creating duplicate documents.
- **Paginated Bulk Bevy Member Sync & Batch Chunking**: Adjusted Bevy sync to use `fetchAllBevyChapterMembersAction` with pagination (up to 1,000 members) and split Firestore operations across 400-doc batches, preventing the previous 230-member single-batch limitation and Firestore 500-doc writeBatch cap.

---

## [1.0.20] - 2026-11-12

### Added
- **Single & Bulk Member Merge System (`/dashboard/members`)**: Added intelligent duplicate detection and merging for Firestore member records with duplicate entries by shared email or Bevy User ID.
  - Automatically identifies duplicate clusters, scores authoritative documents (retains primary Firebase Auth UID and unmasked real email address), and re-links event registrations before deleting secondary documents.
  - Added individual "Merge duplicate..." dialog from row actions and top-bar "Bulk merge duplicates" scanner dialog.
- **Top-Level Chapter Bulk Sync to Bevy (`/dashboard/members`)**: Added top-bar "Sync with Bevy" button to run chapter-wide synchronization of members and chapter team roster directly from Bevy into Firestore.

### Fixed
- **Strict Bevy ID Assignment without Synthetic Fallbacks**: Completely eliminated fallback Bevy User IDs (e.g. `"1005761"`) in Bevy organizer authentication resolution; members without a verified Bevy user ID are marked as `null` and treated as `not_synced` to prevent cross-account collisions.

## [1.0.16] - 2026-11-12

### Fixed
- **Googler & Regional Lead RBAC Normalization**: Fixed Bevy chapter role resolution for Regional Leads and Community Managers (`roleId=4` and `roleId=1` with custom titles like "Regional Lead" / "Community Manager") to correctly resolve as executive organizers with full dashboard access to event registrants and analytics.
- **Defensive Role Hydration Guards**: Added fallback guards in client auth provider and session restoration for legacy Firestore member documents and session cookies storing `"googler"`, guaranteeing seamless access without requiring a manual sign-out.

---

## [1.0.15] - 2026-11-11

### Added
- **Transactions & QRIS Payments Dashboard (`/dashboard/payments`)**: Built dedicated real-time organizer dashboard for incoming DOKU QRIS payments, webhook notifications, and operational email dispatch status.
- **DOKU Payment Status Checking & Bulk Actions**: Added individual and bulk live status verification against DOKU Check Status API with automatic sync and audit logs.
- **Canonical Filtration Layout**: Standardized the payments table and filtration controls to replicate the canonical `registrants-tab.tsx` component hierarchy (Avatar + Customer info, InputGroup search, FilterSelect dropdowns, status pills, and batch actions toolbar).
- **Payment & Email Status Persistence**: Track email delivery (`payment_email_status`, `payment_email_sent_at`, `payment_email_recipient`) on registrations and orders, and persist incoming payloads to `payment_transactions` collection.

---

## [1.0.14] - 2026-11-11

### Fixed
- Fixed presentation slides URL autofill in Agenda slide deck builder to populate from confirmed speaker data with manual override support.
- Fixed speaker confirmation `session_slot` and presentation slides URL auto-synchronization when agenda activities are bound to speakers.
- Fixed speaker handbook links in invitation emails and templates to use canonical `gdgjakarta.com` instead of `gdgjakarta.org`.

### Added
- Codified domain usage standards rule (`.agents/rules/domain-usage.md`) requiring `gdgjakarta.com` for web applications and reserving `gdgjakarta.org` strictly for Short.io URL redirects and email identities.

---

## [1.0.13] - 2026-11-09

### Fixed
- Fixed Cloudflare Workers request hang and SSR stream deadlock by baking `NEXT_PUBLIC_FIREBASE_API_KEY` into `next.config.mjs` env and restoring resilient fallback resolution across server actions.

---

## [1.0.12] - 2026-11-09

### Added
- Enabled real-time error and issue tracking (`observability.issues: { enabled: true }`) in `wrangler.jsonc` for Cloudflare Workers.

### Improved
- Enforced strict environment variable validation for Firebase configuration across server actions and remote config.
- Synchronized missing environment variables and documented secret bindings (`wrangler secret put`) for deployment.

---

## [1.0.11] - 2026-11-09

### Fixed
- Fixed in-person event creation failure by omitting `virtual_event_type`, `virtual_venue_link`, and `virtual_event_instructions` from the Bevy payload for `IN_PERSON` events.

---

## [1.0.10] - 2026-11-09

### Fixed
- Unchecked "Show event on chapter page", "Disable social sharing", and "Allow automated emails" by default when creating new events.
- Added responsive spacing between Cancel and Give Feedback buttons in the user feedback dialog.

---

## [1.0.9] - 2026-11-09

### Improved
- Migrated `gdg-jakarta-automation` stack to a 4 GB RAM (`e2-medium`) GCP instance in `asia-southeast2-a` (Jakarta) with `gdg-gateway` edge reverse proxy support.

### Fixed
- Fixed Docker container logs popup dialog width constraint on screens above 640px to ensure wide terminal display.

---

## [1.0.8] - 2026-11-09

### Improved
- Cleaned up What's New / Changelog dialog UI by removing bottom action bar to maximize content view.

---

## [1.0.7] - 2026-11-09

### Added
- One-click HTML Error Page inspection for public service health probes and Docker Ops Agent.
- Streamlined organizer System Health dashboard with real-time status chips and modal settings configuration.

### Improved
- Redesigned Auto-refresh toggle button with live pulsing status indicator and mono interval badge.
- Added explicit Settings trigger action to manage public service URLs and probe parameters.

---

## [1.0.6] - 2026-11-09

### Added
- Unified Agenda & Breakout Sessions synchronization with Bevy API live sessions.
- Interactive Copy Agenda Dialog to duplicate schedules across stages and dates.
- System Health Dashboard (`/dashboard/health`) with live Docker container metrics, logs, and 1-click PostgreSQL backup.
- Event Tags Input and rich Google Maps pinpoint picker for venue addresses.

### Improved
- Short link button generation for event URLs with instant click-to-copy.
- Expanded date and time pickers with intuitive wheel and keyboard selection.

---

## [1.0.5] - 2026-11-08

### Added
- Instant search and find features on the public events directory page (`/events`).
- Dynamic `my-events` email link interpolation with live attendee authentication context.

### Fixed
- Prevented ticket tier badge text from clipping and overflow on smaller cards.
- Ensured consistent ticket status badges across member event views.

---

## [1.0.4] - 2026-11-07

### Added
- Automatic bundle voucher cleanup upon registration cancellation, deleting unredeemed friend vouchers.
- Pre-filled Bevy highlight video URL and enabled opening recap video in a new tab.

### Fixed
- Enforced styled blue hyperlinks and `target="_blank"` on public event description content.
- Hardened Firestore security rules for partner voucher redemptions and registration records.

---

## [1.0.3] - 2026-11-04

### Added
- Full-chapter member search powered by Bevy's Algolia index across all chapter members.
- Dedicated Chapter Team Management tab with Add, Edit, and Delete team member dialogs.
- Real-time member sync with Bevy user lookup by email.

### Improved
- Display unmasked email addresses for verified organizers and check-in staff.
- Masked emails in team roster table for attendees and privacy protection.

---

## [1.0.2] - 2026-11-03

### Added
- Merchandise delivery counters in event header and tabs (`<total> Merchandise Delivery (<pending> pending)`).
- Loading shimmer skeletons for breakout session registrant rosters.
- WhatsApp direct message and quick copy actions to breakout session attendee rosters.
- Preserved breakout session states during agenda edits and saves.

### Fixed
- Replaced nested scroll areas with native scroll containers to fix link truncation in links manager.
- Expanded bulk link action dialog sizing to prevent modal clipping.
- Excluded static partner fields from dynamic sponsorship tier parsing.

---

## [1.0.1] - 2026-11-03

### Added
- Configurable merchandise fulfillment and production timelines (lead time & courier shipping weeks).
- Attendee fulfillment announcement notes on registration and order dialogs.
- Automatic virtual stream button transition to "View Recording" when event concludes.
- Excluded test and hidden events from public and member event listings.

### Fixed
- Handled Bevy pagination using `pagination.next_page` URL parameter.
- Adjusted event detail header counters to full width with drop percentage positioning.

---

## [1.0.0] - 2026-11-02

### Added
- Google Maps interactive pinpointing and direct location link for merchandise delivery addresses.
- Merchandise variant exchange support on on-the-spot attendee item collection.
- Refund and delivery flows for uncollected merchandise post-event.
- Label Station and thermal printer setup configuration with local worker download guidance.
- Main Event default session selection and distinctive Bevy RSVP tags.

### Improved
- Moved merchandise delivery fee configuration into an organizer modal dialog.
- Added entropy and deduplication for fallback attendee merchandise status logs.
