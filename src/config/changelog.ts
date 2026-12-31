export interface ChangelogItem {
  category: "Added" | "Fixed" | "Improved" | "Changed";
  text: string;
}

export interface ChangelogRelease {
  version: string;
  releaseDate: string;
  title: string;
  badge?: "Latest" | "Major" | "Update";
  items: ChangelogItem[];
}

/**
 * Structured releases mirroring CHANGELOG.md for zero-latency client/edge rendering.
 */
export const CHANGELOG_RELEASES: ChangelogRelease[] = [
  {
    version: "1.1.46",
    releaseDate: "2026-12-31",
    title: "Item Description Alignment & Newline Fix",
    badge: "Latest",
    items: [
      {
        category: "Added",
        text: "Added Left, Center, and Right alignment controls for Inventory Label Item Description and allowed itemDescriptionAlign in firestore.rules.",
      },
      {
        category: "Fixed",
        text: "Preserved multiline Item Description line breaks and inline text alignment even when using older saved custom templates.",
      },
    ],
  },
  {
    version: "1.1.45",
    releaseDate: "2026-12-31",
    title: "Optional Logo & Auto-Sizing Item Description",
    items: [
      {
        category: "Added",
        text: "Added an Include Logo checkbox on Inventory Labels; when unchecked, a multiline Item Description replaces the logo box with auto-fitted font sizing across Horizontal/Vertical layouts and Light/Dark surfaces.",
      },
      {
        category: "Added",
        text: "Allowed optional includeLogo and itemDescription (up to 1,000 chars) fields in firestore.rules under isValidInventoryLabelConfig.",
      },
    ],
  },
  {
    version: "1.1.44",
    releaseDate: "2026-12-31",
    title: "Editable Inventory Logo & Label Tag Presets",
    items: [
      {
        category: "Added",
        text: "Added editing for both built-in Brand Kit and custom inventory logo presets, syncing the preset name to Item Name automatically while keeping custom presets on Restore Built-In.",
      },
      {
        category: "Added",
        text: "Added custom Label Tag presets with Save as Preset and inline removal backed by system_settings/printer.inventory_tag_presets (capped at 30) and firestore.rules.",
      },
      {
        category: "Changed",
        text: "Renamed Roll-Up to Roll-Up Banner, added e-Money, Stickers, Enamel Pin, and Pin default label tag chips, and standardized the 6 Brand Kit logo preset names to GDG Jakarta - Primary/Secondary/Tertiary Light/Dark.",
      },
    ],
  },
  {
    version: "1.1.43",
    releaseDate: "2026-12-31",
    title: "Ticket Transfer FAQ, Payment Policy & Build Fixes",
    items: [
      {
        category: "Added",
        text: "Added step-by-step Ticket Transfer with Signed Acknowledgement guidance to /faq and updated the commitment fee transfer FAQ and /payment-policy to reflect official in-app transfers.",
      },
      {
        category: "Fixed",
        text: "Resolved TypeScript and lint issues across the ticket transfer claim/verification pages, signature studio, and organizer event tabs.",
      },
    ],
  },
  {
    version: "1.1.42",
    releaseDate: "2026-12-31",
    title: "Custom Inventory Logo Presets & Header Action Alignment",
    items: [
      {
        category: "Added",
        text: "Added custom Inventory Logo presets in /dashboard/printers#inventory with an Add Preset dialog (name, validated URL, layout, and surface), grouped Brand Kit and Custom Presets dropdown, delete support, and Firestore persistence.",
      },
      {
        category: "Improved",
        text: "Aligned the Inventory Label editor header actions (Reset Default, Save Current as Default, Copies, and Print Inventory Label) flush-right at the end corner.",
      },
    ],
  },
  {
    version: "1.1.41",
    releaseDate: "2026-12-31",
    title: "Updated Email Header & Bubble Logo Asset URLs",
    items: [
      {
        category: "Changed",
        text: "Updated all GDG Jakarta bubble signature logo and blue email header banner URLs across email templates, Email Manager, speaker handbook/confirmation, partner emails, and webhook templates to their new /logo/ and /email-header/ R2 paths.",
      },
    ],
  },
  {
    version: "1.1.40",
    releaseDate: "2026-12-31",
    title: "Bucket Storage Bulk Download & Move and Self-Service Ticket Transfers",
    items: [
      {
        category: "Added",
        text: "Added Bulk Download (streaming ZIP archive for up to 100 files) and Bulk Move (up to 200 files with parent directory navigation) to Bucket Storage (/dashboard/media).",
      },
      {
        category: "Added",
        text: "Added end-to-end Ticket Transfers with giver and recipient signatures, Google-verified recipient claim pages, optional organizer approval, per-event limits, R2-archived signed acknowledgement PDFs, and automatic QR/Bevy credential rotation.",
      },
    ],
  },
  {
    version: "1.1.39",
    releaseDate: "2026-12-31",
    title: "Printer Security Hardening, Firestore Rules & Brand Kit Inventory Defaults",
    items: [
      {
        category: "Changed",
        text: "Removed the legacy GDG Jakarta PNG presets from Inventory Labels so only the 6 Brand Kit SVG presets appear, and switched default horizontal and vertical inventory logos to the Brand Kit Primary Dark and Tertiary Light SVGs.",
      },
      {
        category: "Fixed",
        text: "Sandboxed all printer preview and silent-print iframes, added DOM script and event-handler stripping before printing, defaulted station user_email on heartbeats, and emitted script-free HTML for stored inventory and shipping print jobs.",
      },
      {
        category: "Fixed",
        text: "Hardened Firestore security rules with safe printer HTML validation, anchored role checks with active member verification against stale claims, immutable print job payloads with status transition guards, and print station ownership enforcement.",
      },
    ],
  },
  {
    version: "1.1.38",
    releaseDate: "2026-12-31",
    title: "Merchandise Delivery Configuration Dialog Sizing Fix",
    items: [
      {
        category: "Fixed",
        text: "Constrained the Merchandise Delivery Configuration dialog to max-h-[90dvh] with sm:max-w-lg, pinned header/footer, and internal body scrolling so controls and Save/Cancel buttons never clip off-screen.",
      },
    ],
  },
  {
    version: "1.1.37",
    releaseDate: "2026-12-30",
    title: "Merchandise Refund & Delivery Policy Toggle and Registration Notice",
    items: [
      {
        category: "Added",
        text: "Added a per-event Enable Merchandise Refund & Delivery toggle in the Merchandise Delivery configuration dialog, with status badge and Firestore security rules validation.",
      },
      {
        category: "Added",
        text: "Added a conditional Merchandise Refund & Delivery Policy note on the event registration modal when enabled, clarifying that merchandise may be refunded or delivered for a valid reasonable reason if unable to attend at the attendee's own delivery cost.",
      },
      {
        category: "Improved",
        text: "Updated the /faq merchandise refund and delivery policy (and CMS defaults) to clarify that exceptions apply only when explicitly stated on a specific event registration page with a valid and concrete reasonable reason.",
      },
      {
        category: "Improved",
        text: "Gated post-event self-service merchandise refund and delivery requests (UI and server actions) by the per-event toggle while preserving status visibility for existing requests.",
      },
    ],
  },
  {
    version: "1.1.36",
    releaseDate: "2026-12-30",
    title: "Brand Guidelines Co-Branding Copy & Clearspace Refresh",
    items: [
      {
        category: "Improved",
        text: "Updated the default Co-Branding introduction copy and refreshed the horizontal and vertical Co-Branding clearspace SVGs on /brand-guidelines from Figma.",
      },
    ],
  },
  {
    version: "1.1.35",
    releaseDate: "2026-12-30",
    title: "Configurable Inventory Label Templates & Web BLE Logo Printing",
    items: [
      {
        category: "Added",
        text: "Added an Inventory Labels tab at /dashboard/printers#inventory supporting Horizontal Dark, Horizontal Light, Vertical Light, and Vertical Dark 50mm x 30mm thermal templates with configurable Logo Layout, Logo Surface, Logo URL (with GDG Jakarta PNG and Brand Kit SVG presets), Label Tag chips, Item Name, Copies (1-20), Monaco HTML editor with click-to-insert tokens, sandboxed live preview, Save Current as Default, and inventory print queue support.",
      },
      {
        category: "Improved",
        text: "Added external image data-URI inlining for Web Bluetooth CT221B printing so inventory logos render reliably, multi-image load waiting in browser printing, job type preservation on reprint, and Inventory and Shipping badges in the Print Queue table.",
      },
      {
        category: "Improved",
        text: "Updated firestore.rules to allowlist inventory template and config fields with strict logo URL validation, bounded system_settings/printer fields, and inventory_label print jobs.",
      },
    ],
  },
  {
    version: "1.1.34",
    releaseDate: "2026-12-30",
    title: "Brand Guidelines Co-Branding & Don'ts SVG Refresh",
    items: [
      {
        category: "Improved",
        text: "Refreshed cobranding-horizontal.svg, cobranding-vertical.svg, and dont-low-contrast.svg from Figma with the updated GDG Jakarta logo on /brand-guidelines, added dont-change-layout.svg, and updated DontExampleCard and defaults to render the complete layout-misuse export.",
      },
    ],
  },
  {
    version: "1.1.33",
    releaseDate: "2026-12-30",
    title: "Media Bucket Grid Transparency Checkerboard",
    items: [
      {
        category: "Improved",
        text: "Applied the neutral grey transparency checkerboard background to image thumbnails in the R2 media bucket grid view (/dashboard/media) while keeping muted fallbacks for non-image and broken-image items.",
      },
    ],
  },
  {
    version: "1.1.32",
    releaseDate: "2026-12-30",
    title: "Media Bucket Detail Sheet Padding & Transparency Grid Preview",
    items: [
      {
        category: "Improved",
        text: "Added consistent header, body, and footer padding to the R2 media bucket file detail sheet (/dashboard/media) and increased inner card spacing.",
      },
      {
        category: "Improved",
        text: "Updated the bucket image preview background to a neutral grey transparency checkerboard grid so light logos meant for dark surfaces remain clearly visible in light mode.",
      },
    ],
  },
  {
    version: "1.1.31",
    releaseDate: "2026-12-30",
    title: "Brand Guidelines Figma Logos, Per-Surface Downloads & Outline Sidebar",
    items: [
      {
        category: "Improved",
        text: "Refreshed all 6 Primary, Secondary, and Tertiary Light/Dark SVG exports from Figma on /brand-guidelines, placed a dedicated Get current logo download button on each Light and Dark surface card, auto-upgraded legacy bracket-mark paths for saved docs, and added separate Light and Dark Surface Download URL fields in /dashboard/brand-guidelines.",
      },
      {
        category: "Improved",
        text: "Added a Google Docs-style sticky left Document Outline sidebar on desktop (lg+) with IntersectionObserver scroll-spy on /brand-guidelines and pinned the mobile/tablet chip bar at top-16 directly below the public header.",
      },
    ],
  },
  {
    version: "1.1.30",
    releaseDate: "2026-12-30",
    title: "AI Talk Proposal & Grounded Speaker Bio Generation",
    items: [
      {
        category: "Added",
        text: "Added AI generation for CFP Talk Title and Talk Abstract on /events/[eventId]/cfp with fresh-phrasing single-field regeneration and access gating via verifyCfpAiAccess().",
      },
      {
        category: "Added",
        text: "Added grounded AI Speaker Bio generation on both CFP and Speaker Confirmation forms via a shared SpeakerBioAiDialog that combines Personal Website, LinkedIn, and Google Search (SSRF-guarded website crawl capped at 256 KB), or Google Search and LinkedIn by full name when no website is provided.",
      },
      {
        category: "Added",
        text: "Exposed the optional Personal Website / Portfolio field (portfolio_url) on the Speaker Confirmation form alongside Biography AI generation and warning toasts when search grounding is unavailable.",
      },
      {
        category: "Improved",
        text: "Updated Gemini integration to join all non-thought response parts, use current fallback models with 404/429/5xx fallthrough, and degrade gracefully when google_search grounding quota returns HTTP 429.",
      },
      {
        category: "Improved",
        text: "Converted the clickable merchandise thumbnail in the Speaker Confirmation form to an accessible button element with aria-label.",
      },
    ],
  },
  {
    version: "1.1.29",
    releaseDate: "2026-12-30",
    title: "CFP Build Fix & Brand Guidelines Callout Redesign",
    items: [
      {
        category: "Fixed",
        text: "Fixed the speakerAvatar to speakerAvatarUrl typo in the CFP proposal detail sheet (/events/[eventId]/cfp/vote) introduced in v1.1.28 that broke Cloudflare Workers TypeScript compilation.",
      },
      {
        category: "Improved",
        text: "Redesigned the Brand Guidelines Logo Usage Rule callout (/brand-guidelines) from a default alert box into an amber-accented banner with a Do Not Alter pill, warning icon badge, and four locked-attribute chips (Colors, Shape, Text, Dimensions).",
      },
    ],
  },
  {
    version: "1.1.28",
    releaseDate: "2026-12-30",
    title: "Mobile UI Overflow & Responsive Layout Fixes",
    items: [
      {
        category: "Fixed",
        text: "Fixed Speaker Confirmation & Handbook mobile clipping by wrapping header title, badge, and Copy Confirmation and Handbook Link buttons, allowing descriptions and Form URLs to wrap cleanly, and making sub-tabs horizontally scrollable.",
      },
      {
        category: "Fixed",
        text: "Hardened CardHeader, Dialog, AlertDialog, and Popover mobile constraints globally so wide children never clip sibling content or overflow narrow screens, and aligned FloatingSaveBar to md:left-64 with wrapping actions and safe-area bottom spacing.",
      },
      {
        category: "Fixed",
        text: "Resolved text, button, table, dialog, popover, and tab overflow across dashboard, organizer, member, auth, and public event and site routes down to 320px-390px viewports.",
      },
      {
        category: "Improved",
        text: "Standardized multi-tab bars on mobile into single-row horizontally scrollable strips with hidden scrollbars and subtle edge-fade scroll cues.",
      },
    ],
  },
  {
    version: "1.1.27",
    releaseDate: "2026-12-30",
    title: "GDG Jakarta Brand Guidelines Live Page & CMS",
    items: [
      {
        category: "Added",
        text: "Added the public External Brand Guidelines page at /brand-guidelines following the Figma v1.0 deck, featuring Brand Messaging, Google Sans Flex specimen with an interactive weight-switching glyph map, light/dark logo previews, misuse don'ts, 1-click copy hex swatches, co-branding clearspace diagrams, legal notice, Print/Save PDF, and a contact CTA.",
      },
      {
        category: "Added",
        text: "Added an Executive Organizer CMS at /dashboard/brand-guidelines under Content Management with 5 hash-synced tabs (overview, typography, logos, colors, cobranding), Cloudflare R2 asset uploads, FloatingSaveBar, UnsavedChangesDialog, and Reset to Defaults.",
      },
      {
        category: "Added",
        text: "Added local Figma SVG exports under public/brand-guidelines/, Firestore helpers and useBrandGuidelinesContent() hook for content_settings/brand_guidelines, a footer link, and corresponding firestore.rules access rules.",
      },
    ],
  },
  {
    version: "1.1.26",
    releaseDate: "2026-12-30",
    title: "CFP Form Step Transition & Accessibility Fix",
    items: [
      {
        category: "Fixed",
        text: "Fixed the CFP proposal form prematurely submitting when clicking Next Step on Step 2 by giving the Next Step and Submit Proposal buttons distinct keys, preventing default click activation, and guarding form submission to Step 3 only.",
      },
      {
        category: "Improved",
        text: 'Added aria-current="step" to the active step indicator in the 3-step CFP submission form for better accessibility.',
      },
    ],
  },
  {
    version: "1.1.25",
    releaseDate: "2026-12-30",
    title: "Conditional Chapter & Official GDE Expertise Fields on Speaker Forms",
    items: [
      {
        category: "Added",
        text: "Added conditional Chapter (GDG Jakarta / GDGoC ITB / WTM Melbourne) and multi-select official GDE Expertise checkbox fields (Cloud, AI, Web, Mobile pillars plus Other) to both the Speaker Confirmation and Call for Speakers forms.",
      },
      {
        category: "Added",
        text: "Persisted speaker_google_ecosystem_details in CFP identities and public showcase records, displayed it beside ecosystem badges on proposal detail and reviewer views, and carried it over during 1-click speaker promotion.",
      },
      {
        category: "Fixed",
        text: "Fixed the split Modern and Enterprise Infrastructure subcategory in GDE_EXPERTISE_MAPPING (with legacy alias support) and resolved dropped GDGoC / GDSC chapter details on Speaker Confirmation submission.",
      },
    ],
  },
  {
    version: "1.1.24",
    releaseDate: "2026-12-28",
    title: "Nested Event Sidebar Navigation & Event Details Stability Fixes",
    items: [
      {
        category: "Improved",
        text: "Kept the standard dashboard sidebar visible across all routes and nested Event Details tabs directly under the Events item with a collapsible submenu, icon-collapsed dropdown, live tab filter, badges, and shimmer loading.",
      },
      {
        category: "Fixed",
        text: "Resolved a hydration error in EventDetailHeader by replacing paragraph wrappers around Shimmer placeholders with div elements.",
      },
      {
        category: "Fixed",
        text: "Added a missing agenda guard in breakoutSessionsCount to prevent crashes on events without an agenda.",
      },
    ],
  },
  {
    version: "1.1.23",
    releaseDate: "2026-12-28",
    title: "Event Details Sidebar Navigation & Dashboard UI Redesign",
    items: [
      {
        category: "Added",
        text: "Moved all 24 event detail tabs (including Live Agenda) into the main sidebar under 5 workflow groups with a Back to All Events button, live tab search filter, count and warning badges, mobile drawer auto-close, and full-width tab workspace.",
      },
      {
        category: "Improved",
        text: "Consolidated event header actions into 5 controls (Edit, Sync, Share & Links popover with Live Page, Venue Live Agenda, Bevy links and Quick Tools, Workspace dropdown for Drive/Trix/Live Agenda/DOKU, and Manage in Bevy) with a Hero Card, Live Attendance progress bar, and 4 clickable KPI cards.",
      },
      {
        category: "Improved",
        text: "Updated Event Details and event switcher loading states to use layout-matched shimmer skeletons.",
      },
    ],
  },
  {
    version: "1.1.22",
    releaseDate: "2026-12-28",
    title: "Firestore Security Rules & Server-Action Hardening",
    items: [
      {
        category: "Fixed",
        text: "Hardened firestore.rules with an explicit per-settingId system_settings access matrix, immutable non-null venue_tickets event_id locking, aligned staff/organizer role regexes (preserving exact Google Staff access and bundle voucher deletion rules), and scoped event_live_agenda public get via isPublicLiveAgendaEvent(eventId).",
      },
      {
        category: "Fixed",
        text: "Moved internal DOKU payment helpers into a non-'use server' module with redirect blocking on keyed requests, atomic payment_invoices creation, fail-closed invoice and purpose verification, exact catalog pricing with server-verified voucher/referral discounts, fail-closed rate limiting, and optimistic concurrency on refund submissions.",
      },
      {
        category: "Fixed",
        text: "Upgraded all chapter sponsor management actions to Executive Organizer RBAC parity, allowlisted sponsor configuration updates, stripped sensitive fields from public confirmation endpoints, and enforced URL, tier, and email-ownership checks.",
      },
      {
        category: "Fixed",
        text: "Restricted /dashboard/health to Executive Organizers with redirect blocking and input bounds, hardened live-agenda server loaders with service tokens and team gating for unpublished events, added finite-delta and safe document ID guards in Firestore admin helpers, and added automated security invariant tests.",
      },
    ],
  },
  {
    version: "1.1.21",
    releaseDate: "2026-12-26",
    title: "Per-Event Dynamic Live Agenda & Live Run-of-Show Controls",
    items: [
      {
        category: "Added",
        text: "Added a dedicated per-event Live Agenda board (/events/[eventId]/live-agenda) aligned with each event's unified agenda, showing speaker names, stage/room locations, an Up next preview, breakout-session fallback, per-event venue map with adaptive 3/2/1-column layout, feedback QR code, and full-agenda link without hardcoded DevFest defaults.",
      },
      {
        category: "Added",
        text: "Updated /events/live-agenda into a smart resolver that redirects ?eventId= and single nearest active or upcoming events to /events/[eventId]/live-agenda, renders a combined board with quick links for parallel same-day events, and shows a clean GDG Jakarta empty state.",
      },
      {
        category: "Added",
        text: "Added a dedicated Live Agenda tab (/dashboard/events/[eventId]#live-agenda) and header quick-open links with split RBAC: Core Team and Check-in Staff operate live run-of-show controls (announcement banner, global and per-stage offsets, session pinning with Prev/Next stepper, stage pause/hold, and reset), while Executive Organizers manage 5 theme presets, R2 image uploads, display toggles, link overrides, and stage visibility, rename, location, and reorder overrides.",
      },
      {
        category: "Added",
        text: "Added real-time Firestore onSnapshot sync (event_live_agenda and events) for instant venue screen updates, backed by hardened split-RBAC Firestore security rules (Executive Organizer for config and delete, team access for runtime controls, public single-doc get, and no public list).",
      },
      {
        category: "Improved",
        text: "Added invalid-date guards on server loading and nearest-event resolution, safe image error fallbacks, non-empty enabled announcement validation, and automatic Live Agenda revalidation when Bevy agendas are updated.",
      },
    ],
  },
  {
    version: "1.1.20",
    releaseDate: "2026-12-26",
    title: "CFP Public Proposal Showcase, Anonymous Voting & Material Feedback",
    items: [
      {
        category: "Added",
        text: "Added a dedicated CFP public voting page (/events/[eventId]/cfp/vote) where community members can browse organizer-curated proposals and speaker profiles without private PII, cast 1 anonymous changeable vote per verified Google account per event, and filter by track, audience level, or search.",
      },
      {
        category: "Added",
        text: "Added an anonymous material feedback thread (displayed as Community Member) inside each proposal detail sheet with author self-delete and Executive Organizer Hide, Restore, and Delete moderation controls.",
      },
      {
        category: "Added",
        text: "Added Public Showcase & Community Voting configuration (voting window, live-vs-blind tally toggle, and comments toggle), per-proposal and bulk Showcase toggles in CFP Submissions, and a Community Voting subtab with a live ranked leaderboard, snapshot sync, and comment moderation.",
      },
      {
        category: "Added",
        text: "Added reusable public voting status and CTA cards across the event detail page, event CFP page, and CFP directory while locking CFP configuration mutations and blind-mode boundaries to Executive Organizers in Firestore rules.",
      },
    ],
  },
  {
    version: "1.1.19",
    releaseDate: "2026-12-24",
    title: "Create Event Quick Action on Home Dashboard",
    items: [
      {
        category: "Added",
        text: "Added a Create Event button directly in the organizer home dashboard header so organizers can create events without leaving the overview page.",
      },
    ],
  },
  {
    version: "1.1.18",
    releaseDate: "2026-12-21",
    title: "Unsubscribe Button Styling Fix",
    items: [
      {
        category: "Fixed",
        text: "Removed the unintended underline from the Open GDG Jakarta on Bevy button inside the fallback Bevy leave alert.",
      },
    ],
  },
  {
    version: "1.1.17",
    releaseDate: "2026-12-21",
    title: "Automated Event Shared Drive Workspace & Unsubscribe Improvements",
    items: [
      {
        category: "Added",
        text: "Added automated Google Shared Drive workspace creation in Create Event with live program folder selection, Gemini AI folder and Event Trix naming, standardized subfolders, and non-fatal public viewer sharing for Documentationship.",
      },
      {
        category: "Added",
        text: "Automatically wired generated Documentationship, Post-Event, and Best Photos folders into Highlights & Media and Event Report, with Event Drive and Event Trix quick-open buttons in the Event Detail header.",
      },
      {
        category: "Added",
        text: "Added email suppression, a fallback Bevy leave link, and curl headers to chapter unsubscribe.",
      },
    ],
  },
  {
    version: "1.1.16",
    releaseDate: "2026-12-18",
    title: "Transparent & Horizontal Wordmark Preference in AI Logo Search",
    items: [
      {
        category: "Improved",
        text: "Updated AI logo search to explicitly prefer transparent backgrounds and horizontal lockups with the company name included.",
      },
    ],
  },
  {
    version: "1.1.15",
    releaseDate: "2026-12-18",
    title: "Official Brand Logo Priority in AI Search",
    items: [
      {
        category: "Improved",
        text: "Prioritized each company's official brand/press kit or website logo assets first in AI logo search before falling back to Wikimedia Commons.",
      },
    ],
  },
  {
    version: "1.1.14",
    releaseDate: "2026-12-18",
    title: "Brand Visibility Drive Photo Picker & Partnership Defaults",
    items: [
      {
        category: "Added",
        text: "Added a Drive button to Brand Visibility Showcase Photo cards to browse and import photos from Google Drive into R2.",
      },
      {
        category: "Changed",
        text: "Updated default live-numbers card label to Community Members and synced Experience on-site activity photo defaults.",
      },
    ],
  },
  {
    version: "1.1.13",
    releaseDate: "2026-12-18",
    title: "Partnership CMS, Captured Moments, Leave Feedback & AI Fallback",
    items: [
      {
        category: "Added",
        text: "Added Attendee Companies logo wall and AI curation CMS with Figma-first logo picker, AI search, and R2 upload.",
      },
      {
        category: "Added",
        text: "Added Captured Moments homepage gallery with Lightbox, R2 CMS, and Google Drive Auto-Curate.",
      },
      {
        category: "Added",
        text: "Added Partnership Experience, Brand Visibility, and In-Kind sections with CMS editors and all-time participant demographics.",
      },
      {
        category: "Added",
        text: "Added Members Leave Feedback tab for chapter unsubscribe reasons and cleanup tracking.",
      },
      {
        category: "Added",
        text: "Added automatic Gemini model fallback for 429, 5xx, and network/timeout errors across dashboard AI actions.",
      },
      {
        category: "Improved",
        text: "Added URL hash-based tab persistence, homepage hero shimmer loading, and redesigned unsubscribe/leave-chapter page.",
      },
      {
        category: "Fixed",
        text: "Centered Google Picker dialog, added setAppId, and cleaned up overlay on dismiss or timeout.",
      },
    ],
  },
  {
    version: "1.1.12",
    releaseDate: "2026-12-18",
    title: "Google Drive & Docs OAuth Narrowed to drive.file + Google Picker",
    items: [
      {
        category: "Changed",
        text: "Migrated Event Report Docs, Drive Folder Picker, Sheet Pickers, and Venue Ticket PDF selection from restricted Drive/Docs scopes to the non-sensitive drive.file scope powered by Google Picker API.",
      },
      {
        category: "Changed",
        text: "Standardized GOOGLE_SHEETS_API_KEY to NEXT_PUBLIC_GOOGLE_WORKSPACE_API_KEY for both Google Sheets and Google Picker API calls.",
      },
    ],
  },
  {
    version: "1.1.11",
    releaseDate: "2026-12-14",
    title: "Safe Bevy Placement Migration & Loading FAB Fix",
    items: [
      {
        category: "Fixed",
        text: "Fixed chapter-level Local Sponsor and Partner moves on Bevy to create and verify the target record before detaching the old ID, preventing entries from disappearing across Bevy sections.",
      },
      {
        category: "Fixed",
        text: "Fixed Edit dialog placement sync against live Bevy chapter state and hid the Floating Save Bar while the directory is loading.",
      },
    ],
  },
  {
    version: "1.1.10",
    releaseDate: "2026-12-14",
    title: "GDG Documentation Guideline CMS, Vendor Live Page & AI Photo Copy",
    items: [
      {
        category: "Added",
        text: "Added GDG Documentation Guideline under Content Management (/dashboard/documentation-guideline) with a 5-tab editor, Cloudflare R2 example photo uploads, live visual folder tree preview, and a public vendor brief at /documentation-guideline with Print/Save PDF, 18 R2-hosted reference photos, Lightbox, and copyable folder structure.",
      },
      {
        category: "Added",
        text: "Added Gemini AI Title & Caption and Caption Only generation with a photo context dialog for Documentation Guideline example photos.",
      },
    ],
  },
  {
    version: "1.1.9",
    releaseDate: "2026-12-14",
    title: "Chapter-Level Bevy Local Sponsors & Partners Sync",
    items: [
      {
        category: "Added",
        text: "Added chapter-level Bevy Local Sponsors and Partners sync in /dashboard/partnership with independent placement, placement filtering, one-click Local Sponsor to Partner moves, independent Arrange & Order tabs, and non-blocking Bevy fallback alerts.",
      },
      {
        category: "Fixed",
        text: "Fixed Bevy chapter sponsor deletion to disassociate deleted sponsor IDs across all four chapter sponsor and partner arrays.",
      },
    ],
  },
  {
    version: "1.1.8",
    releaseDate: "2026-12-14",
    title: "Google Workspace Limited Use Policy & Certificate Preview Cleanup",
    items: [
      {
        category: "Added",
        text: "Added Google Workspace APIs (Drive and Docs) and Limited Use compliance disclosures to the Privacy Policy, including zero AI/ML training and third-party AI isolation guarantees.",
      },
      {
        category: "Fixed",
        text: "Fixed PDF preview cleanup typing and switched to loadingTask.destroy() in the Certificate Preview dialog.",
      },
    ],
  },
  {
    version: "1.1.7",
    releaseDate: "2026-12-12",
    title: "Certificate Preview & Name Confirmation Dialog",
    items: [
      {
        category: "Added",
        text: "Added a responsive Certificate Preview & Name Confirmation dialog before generating Attendee, Speaker, and Volunteer certificates so long names can be previewed and adjusted before issuing.",
      },
    ],
  },
  {
    version: "1.1.6",
    releaseDate: "2026-12-10",
    title: "Required Accessibility Questions Across All Forms & Feedback Insights",
    items: [
      {
        category: "Added",
        text: "Added a required 2-part accessibility and accommodation question across Event Registration, CFP, Speaker Confirmation, Volunteer Application, and Attendee/Speaker Feedback forms.",
      },
      {
        category: "Added",
        text: "Added an Accessibility & Inclusion section to Feedback Event Insights with 1-5 rating distribution, accommodation category breakdown, anonymized barrier comments, and zero-PII AI takeaway.",
      },
      {
        category: "Added",
        text: "Added organizer accessibility filters, indicator badges, detail blocks, QR check-in scanner badge, and CSV export columns with Blind Mode, AI-exclusion, and webhook-stripping safeguards.",
      },
    ],
  },
  {
    version: "1.1.5",
    releaseDate: "2026-12-10",
    title: "Event Report Media Mention Link Preview",
    items: [
      {
        category: "Added",
        text: "Added an Open link icon button beside the remove button on each Event Report media mention row to open valid URLs in a new tab.",
      },
    ],
  },
  {
    version: "1.1.4",
    releaseDate: "2026-12-10",
    title: "Event Report AI Insights, Event Place & Copy Link",
    items: [
      {
        category: "Added",
        text: "Added a Generate with AI dialog on Event Report Insights & Highlights prefilled with verified event metrics and an Additional Event Notes field for incidents, issues, or highlights.",
      },
      {
        category: "Added",
        text: "Added Event Place (autofilled from event venue or Online) to Event Report Overview and Google Doc exports, plus a Copy Link button on the Latest Generated Google Doc card.",
      },
      {
        category: "Fixed",
        text: "Formatted multi-line Insights & Highlights as indented sub-bullets in generated Google Docs and defaulted finished events to Completed status instead of Published.",
      },
      {
        category: "Fixed",
        text: "Fixed TypeScript compilation on /rate-card by passing an ISO string to toWibDateKey.",
      },
    ],
  },
  {
    version: "1.1.3",
    releaseDate: "2026-12-09",
    title: "Rate Card Custom Tier & Audience Insights",
    items: [
      {
        category: "Added",
        text: "Added a Have a custom request? tier card below the Strategic Promotion Packages grid on /rate-card with a Contact Us action.",
      },
      {
        category: "Added",
        text: "Added non-PII 30-day Instagram Views/Impressions, Accounts Reached, Engagement Rate, and Age, Gender, and Top Cities breakdowns to the public /rate-card report.",
      },
    ],
  },
  {
    version: "1.1.2",
    releaseDate: "2026-12-09",
    title: "Rate Card Controls & Layout Polish",
    items: [
      {
        category: "Improved",
        text: "Cleaned up the public /rate-card hero and popular package card, updated the production toggle label to + Production from GDG Jakarta, and added synced Display Duration and Production Mode toggles to Single Services.",
      },
    ],
  },
  {
    version: "1.1.1",
    releaseDate: "2026-12-09",
    title: "Public Rate Card Redesign & Social Badge CTAs",
    items: [
      {
        category: "Improved",
        text: "Redesigned the public /rate-card page with editorial hero typography, tinted icon reach cards, a labeled Duration/Production control bar, elevated Popular package cards, a 2-column Single Services grid, numbered terms, and a framed footer CTA card.",
      },
      {
        category: "Improved",
        text: "Upgraded Rate Card CTA buttons to pill buttons and turned the Instagram handle and contact email into clickable icon badge buttons linking to Instagram and email.",
      },
    ],
  },
  {
    version: "1.1.0",
    releaseDate: "2026-12-09",
    title: "Manageable Rate Card, Live Instagram Metrics & Rich HTML",
    items: [
      {
        category: "Added",
        text: "Added an Organizer-only Rate Card dashboard (/dashboard/rate-card) with tabbed editing, Defaults management, and a token-gated public /rate-card page with Print / Save as PDF.",
      },
      {
        category: "Added",
        text: "Connected live Meta Instagram Graph API metrics (followers and average organic Reels views) with caching, manual refresh, and auto/manual override controls.",
      },
      {
        category: "Improved",
        text: "Enabled visual rich HTML editing and sanitized rendering across Rate Card Hero subtitle, Pricing Footnote, Barter Program description, and Terms & Consequences.",
      },
    ],
  },
  {
    version: "1.0.99",
    releaseDate: "2026-12-09",
    title: "Chapter Member Unsubscribe & Leave Flow",
    items: [
      {
        category: "Added",
        text: "Automatically appends GDG Jakarta unsubscribe terms and per-recipient signed gdgjakarta.com/unsubscribe links to all chapter-member email blasts.",
      },
      {
        category: "Added",
        text: "Added the public /unsubscribe page with a required leave reason selector, irreversible confirmation check, Google Sign-In fallback, and an Organizer/Core Team self-removal safeguard.",
      },
      {
        category: "Added",
        text: "Automates member removal across Bevy, Firestore members, and Firebase Auth sign-in while recording anonymized leave feedback in chapter_leave_logs.",
      },
    ],
  },
  {
    version: "1.0.98",
    releaseDate: "2026-12-08",
    title: "Public CFP Rich HTML Sizing & UI Polish",
    items: [
      {
        category: "Fixed",
        text: "Fixed rich HTML heading sizes and list bullets on the public Call for Speakers page so Speaker Guidelines, Speaker Perks, and the CFP intro render proportionally.",
      },
      {
        category: "Improved",
        text: "Removed the redundant <> text before HTML in the Rich HTML Editor toggle button and removed the duplicate Manage Event button from the public event detail header.",
      },
    ],
  },
  {
    version: "1.0.97",
    releaseDate: "2026-12-08",
    title: "Volunteer Certificates, Role Requirements & Email Polish",
    items: [
      {
        category: "Added",
        text: "Extended the Certificates engine to support Volunteer Certificates of Appreciation with configurable templates, built-in PDF rendering, bulk/single generation and email dispatch from the Volunteers Appreciation tab, public verification links, and My Events claim/download access.",
      },
      {
        category: "Added",
        text: "Added global and per-role required social media platforms, role-conditional required custom questions and portfolio URLs, an addable multi-platform Social Media & Personal Links list, Discord community discovery options, and a required voluntary (unpaid) agreement checkbox.",
      },
      {
        category: "Improved",
        text: "Prefilled volunteer application fields from member profiles, rendered rich HTML content cleanly on the public volunteer page, and added contextual Manage Volunteers, Manage CFP, and Manage Event shortcuts for Executive Organizers in the public header menu.",
      },
      {
        category: "Improved",
        text: "Standardized all default event and Email Manager templates to use Google Sans, the GDG Jakarta bubble-signature footer, and a full-bleed header and footer layout without container padding.",
      },
      {
        category: "Improved",
        text: "Added leading icons for all 4 CFP email template options and simplified the email send button label to Send Request.",
      },
      {
        category: "Fixed",
        text: "Fixed multi-line required asterisk alignment on volunteer form labels and constrained the open Source Event dropdown in the Clone CFP Config dialog so long event titles wrap cleanly without overflowing.",
      },
    ],
  },
  {
    version: "1.0.96",
    releaseDate: "2026-12-08",
    title: "Volunteer Application Portal & AI Curation",
    items: [
      {
        category: "Added",
        text: "Added a Call for Volunteers card on public event pages and launched /events/[eventId]/volunteer with Google Sign-In, GDG Jakarta's 10 default roles and 9 community/GDGoC questions, live editing while open, secret late-invite links, and tracking in My Events & Proposals.",
      },
      {
        category: "Added",
        text: "Built an Executive Organizer–only Volunteers workspace with role quota tracking, Gemini AI applicant summarization and Smart Shortlist recommendations, rich HTML content editors, organizer role overrides, post-approval cancellation status, and CSV export.",
      },
      {
        category: "Added",
        text: "Added editable volunteer_received, volunteer_approved, and volunteer_rejected email templates with assigned role tokens, private WhatsApp group links, info@gdgjakarta.org reply-to-cancel notes, and strict Firestore Security Rules.",
      },
    ],
  },
  {
    version: "1.0.95",
    releaseDate: "2026-12-08",
    title: "Public Call for Speakers Directory",
    items: [
      {
        category: "Added",
        text: "Added a Call for Speakers link to the public header navigation and launched the /cfp directory listing active and upcoming CFPs, an empty state when none are open, and completed CFPs as preparation references.",
      },
      {
        category: "Improved",
        text: "Renamed the member dashboard navigation item from My Events & RSVPs to My Events & Proposals.",
      },
    ],
  },
  {
    version: "1.0.94",
    releaseDate: "2026-12-07",
    title: "Registration Late-Invite Quick Actions",
    items: [
      {
        category: "Improved",
        text: "Updated Secret Late-Submission Invite Link controls on the Event Registration Form to compact icon-only buttons with hover tooltips for Copy, Open Link in New Tab, Rotate Token, and Revoke.",
      },
    ],
  },
  {
    version: "1.0.93",
    releaseDate: "2026-12-07",
    title: "CFP Portal & Registration Late-Invite Links",
    items: [
      {
        category: "Added",
        text: "Launched the Call for Speakers (CFP) portal with Blind Mode review, 1-5 star team scoring, AI curation, secret speaker invite links, n8n decision emails, and 1-click Agenda promotion.",
      },
      {
        category: "Added",
        text: "Added Secret Late-Submission Invite Links (Generate, Rotate, Copy, Revoke) to the Event Registration Form so invited attendees can register when registration is Draft, Upcoming, or Closed, with a Late Invite badge in Registrants.",
      },
      {
        category: "Improved",
        text: "Added hybrid merchandise claim validation, QR scanner integration, and public feedback form UX polish.",
      },
      {
        category: "Fixed",
        text: "Removed deleted speakers from the event roster and detached Bevy roster entries so deleted speakers stay removed on refresh.",
      },
    ],
  },
  {
    version: "1.0.92",
    releaseDate: "2026-12-07",
    title: "Feedback Responses Pagination",
    items: [
      {
        category: "Improved",
        text: "Added client-side pagination (10, 20, or 50 rows per page) with First, Previous, Next, and Last controls to the Feedback Responses table on /dashboard/feedback.",
      },
    ],
  },
  {
    version: "1.0.91",
    releaseDate: "2026-12-07",
    title: "Event Feedback Forms & Gemini AI Insights",
    items: [
      {
        category: "Added",
        text: "Built native Attendee and Speaker Event Feedback Forms with 3 GDG Jakarta templates, linear scale and rating grid builder controls, zero-PII Privacy & Contact Consent Gate, auto-provisioning on event creation, Present QR Mode, and scheduled post-event email dispatch.",
      },
      {
        category: "Added",
        text: "Launched the Feedback Analytics dashboard (/dashboard/feedback) with a searchable latest-event-first picker, color-coded rating charts, responsive response detail modal, and on-demand Gemini 3.5 Flash-Lite next-event insights.",
      },
      {
        category: "Added",
        text: "Added on-demand Gemini AI Insights to Platform & Community Analytics (/dashboard/organizer) for either the active tab or all 5 analytics domains.",
      },
      {
        category: "Improved",
        text: "Switched Generate with AI in Speaker Confirmation Talk & Session Details from Bevy AI to Gemini 3.5 Flash-Lite.",
      },
      {
        category: "Fixed",
        text: "Resolved duplicate React key 000 console errors for unnumbered territories in the Platform Analytics World Choropleth Map.",
      },
    ],
  },
  {
    version: "1.0.90",
    releaseDate: "2026-12-05",
    title: "n8n Executions Weather Health",
    items: [
      {
        category: "Added",
        text: "Added an n8n Executions Weather card in System Health (/dashboard/health) classifying the latest 50 production runs as Bright, Cloudy, or Rainy with an icon hover tooltip, success rate and status counts, last-updated timestamp, Fetch Latest button, and direct n8n Executions link.",
      },
    ],
  },
  {
    version: "1.0.89",
    releaseDate: "2026-12-04",
    title: "Event Report Media Mentions Sublist",
    items: [
      {
        category: "Improved",
        text: "Rendered #Media Mentions URLs as a nested bullet sublist beneath #Media Mentions: <count> in generated Google Docs instead of inline parenthesized links.",
      },
    ],
  },
  {
    version: "1.0.88",
    releaseDate: "2026-12-03",
    title: "In-Place Event Report Doc Updates & Google Sans Styling",
    items: [
      {
        category: "Improved",
        text: "Updated the Event Report Google Docs button to Update Google Doc once a doc exists, clearing and rewriting the existing document in place while preserving the same URL.",
      },
      {
        category: "Improved",
        text: "Applied Google Sans across generated Event Report docs, fixed bold/italic inheritance bleed, bolded Key Event Details labels, and renamed the summary label to Insights & Highlights from the event.",
      },
      {
        category: "Improved",
        text: "Switched the Products Covered table in generated Google Docs to native interactive checkboxes with covered products highlighted in bold Google Blue.",
      },
    ],
  },
  {
    version: "1.0.87",
    releaseDate: "2026-12-03",
    title: "Event Report Builder, Drive Pickers & Shimmer Skeletons",
    items: [
      {
        category: "Added",
        text: "Added an Executive-Organizer Event Report tab (/dashboard/events/[eventId]#event-report) with auto-calculated checked-in, female, ProDev, YouTube/stream online, and speaker ecosystem metrics, private Firestore draft storage, Copy AI Prompt, and direct Google Docs generation.",
      },
      {
        category: "Added",
        text: "Added hierarchical Google Drive folder and Google Sheets pickers (with drill-down navigation, breadcrumbs, Back button, Shared Drives, and inline gdgjakarta.org short-link generation) for Destination Folder, 10 Best Photos, Event Survey Sheet, and Highlights & Media Photo Album.",
      },
      {
        category: "Added",
        text: "Mapped all Event Detail tabs to shareable URL #hash fragments (such as #event-report) and ordered Highlights & Media right before Event Report.",
      },
      {
        category: "Improved",
        text: "Upgraded all Skeleton components and container loading states globally to use layout-matched shimmer skeletons, and expanded the rich-text editor toolbar with additional formatting controls.",
      },
    ],
  },
  {
    version: "1.0.86",
    releaseDate: "2026-12-02",
    title: "Shortlink 404 Page Redesign",
    items: [
      {
        category: "Improved",
        text: "Redesigned the gdgjakarta.org shortlink 404 page with a clean light layout, ambient 4-color GDG styling, the requested slug badge, and a Popular destinations grid linking to gdgjakarta.com.",
      },
      {
        category: "Improved",
        text: "Replaced the placeholder icon in shortlink edge templates with the official 4-color GDG bracket logo while preserving strict self-contained CSP.",
      },
    ],
  },
  {
    version: "1.0.85",
    releaseDate: "2026-12-02",
    title: "Quick Email Without an Event",
    items: [
      {
        category: "Added",
        text: "Check-in badges enqueued by the server now record the organizer who performed the check-in instead of a generic sync label, falling back to Check-in (KawalEvent App) for older app builds.",
      },
      {
        category: "Fixed",
        text: "Sending a single quick email from the composer's No event mode no longer fails with Target event is required; the single-recipient path now accepts an optional event, matching the bulk queue.",
      },
      {
        category: "Fixed",
        text: "The send confirmation dialog now shows No event bound instead of a placeholder event name when no event is selected.",
      },
      {
        category: "Fixed",
        text: "A campaign retried days after a relay quota error no longer shows Paused by the SMTP daily quota; a pause only counts while its timestamp is still in the future.",
      },
    ],
  },
  {
    version: "1.0.84",
    releaseDate: "2026-12-01",
    title: "Retry Failed Emails & Server-Side Badge Printing",
    items: [
      {
        category: "Added",
        text: "The bulk campaign progress panel now has a Retry failed button next to Detach event, offered only for a completed campaign with failed recipients, with a confirmation dialog explaining exactly what gets resent.",
      },
      {
        category: "Added",
        text: "Retried recipients return to pending and the throttled worker resends them about 10 at a time every 15 minutes inside the 9,000 per 24 hours relay budget, so nobody who already received the campaign is emailed twice.",
      },
      {
        category: "Added",
        text: "Check-in badges can now be enqueued by a server webhook, so n8n can print even when no dashboard tab is open on the print station.",
      },
      {
        category: "Improved",
        text: "The campaign panel restarts its 30 second polling after a retry, since the campaign returns to the queue, and stops the timer once the campaign settles.",
      },
      {
        category: "Fixed",
        text: "The print station check-in watcher watches every event again, so check-ins on events other than the template preview event reach the print queue.",
      },
      {
        category: "Fixed",
        text: "The watcher runs on every tab with the station enabled instead of only the leader tab, so a stale tab after a deploy can no longer silently drop badges.",
      },
      {
        category: "Fixed",
        text: "The server webhook creates print jobs with a create-only precondition, so browser and server enqueues of the same check-in cannot duplicate a label or republish an already claimed job.",
      },
    ],
  },
  {
    version: "1.0.83",
    releaseDate: "2026-11-30",
    title: "Brand Naming & Print Station Check-In Fixes",
    items: [
      {
        category: "Added",
        text: "Added ai-guidelines/brand-messaging.md, the canonical guide for GDG naming: the Google Developer Groups program name versus a single chapter (Google Developer Group [CITY] or GDG [CITY]), organizer titles, community boilerplate, and a pre-ship copy audit.",
      },
      {
        category: "Changed",
        text: "Every chapter reference now reads Google Developer Group (GDG) Jakarta across public pages, SEO metadata, dashboard UI, email templates, sponsor documents, signed PDFs, certificates, and the X.509 signing certificate subject.",
      },
      {
        category: "Changed",
        text: "References to the global program stay plural as Google Developer Groups, and legacy GDG Lead roles now render as GDG Organizer.",
      },
      {
        category: "Fixed",
        text: "The print station live check-in watcher normalizes registration documents and accepts both ISO strings and Firestore Timestamps for checked_in_at, so externally synced check-ins are no longer missed or reprinted.",
      },
    ],
  },
  {
    version: "1.0.82",
    releaseDate: "2026-11-30",
    title: "Bulk Email Daily Cap Clarity",
    items: [
      {
        category: "Added",
        text: "Bulk campaigns now show an amber Daily cap reached badge instead of a spinning Sending state when the 9,000 per 24 hours relay budget is exhausted, with a live relay budget meter and an alert naming when sending resumes.",
      },
      {
        category: "Added",
        text: "The campaign list shows the same daily cap badge and resume time, plus a shared relay budget meter in its footer, so organizers can see the limit at a glance.",
      },
      {
        category: "Improved",
        text: "Rolling 24 hour relay usage is served by a dedicated lightweight endpoint that reads only the send log, keeping campaign progress fast and memory-safe.",
      },
      {
        category: "Improved",
        text: "If the budget reading is unavailable the progress panel still renders and says so, instead of silently looking like a frozen progress bar.",
      },
    ],
  },
  {
    version: "1.0.81",
    releaseDate: "2026-11-29",
    title: "No-Event Email Blasts & Campaign Progress",
    items: [
      {
        category: "Added",
        text: "Bulk campaigns now have a live progress panel that reads campaign status, recipients, and failures from n8n and polls every 30 seconds only while a campaign is queued or sending.",
      },
      {
        category: "Added",
        text: "Retry Failed resets failed recipients on completed campaigns only, and Detach Event unbinds a campaign from its event without changing queue state or email content.",
      },
      {
        category: "Added",
        text: "Email blasts can be sent without an event: the composer starts on No event, chapter-wide audiences resolve without one, and the subject becomes the campaign label.",
      },
      {
        category: "Improved",
        text: "No-event campaigns are displayed by their subject in the campaign list and progress panel, while the stored event title is left unchanged so the EventName token stays stable for recipients not yet sent.",
      },
      {
        category: "Improved",
        text: "The audience selector reports fetched members, dropped missing emails, dropped by filter, and duplicates removed, and campaign lists show the newest campaigns first with readable audience labels and shimmer skeletons.",
      },
    ],
  },
  {
    version: "1.0.80",
    releaseDate: "2026-11-29",
    title: "Throttled Bulk Email Queue & Batch Guard",
    items: [
      {
        category: "Added",
        text: "Email blasts now queue into n8n Data Tables and drain through a 15-minute worker in batches of 10, capped at 9,000 recipients per rolling 24 hours so the Google Workspace SMTP relay limit is never exhausted.",
      },
      {
        category: "Added",
        text: "Every recipient row tracks its own pending, sent, or failed status, and a relay quota reply pauses sending for 3 hours instead of spending the daily budget.",
      },
      {
        category: "Improved",
        text: "Any dashboard batch above 50 recipients now asks before looping the single Send Email API and offers to use the throttled Bulk Email API instead; batches above 300 can no longer single-send.",
      },
      {
        category: "Improved",
        text: "Batch reject, waitlist, resend interest, cancel, and Venue Ticket delivery are covered by the guard, while payment-link regeneration warns only and batch approve stays transactional.",
      },
      {
        category: "Improved",
        text: "The n8n bulk email workflows now report failures through one shared error workflow that emails the workflow, execution link, failed node, and error message to info@gdgjakarta.org.",
      },
    ],
  },
  {
    version: "1.0.79",
    releaseDate: "2026-11-28",
    title: "Short Links Form & UX Polish",
    items: [
      {
        category: "Improved",
        text: "Added password generation, show/hide, and copy controls for link password protection, and aligned the Link Cloaking toggle cleanly with Redirect Type.",
      },
      {
        category: "Improved",
        text: "Replaced the native expiry input with the shared Date & Time picker, added a visual emoji icon selector for Link Bundle items, and added a random slug generator with live URL preview.",
      },
    ],
  },
  {
    version: "1.0.78",
    releaseDate: "2026-11-28",
    title: "In-House Cloudflare Shortlinks & Pro Edge Redirects",
    items: [
      {
        category: "Added",
        text: "Replaced Short.io Pro with an in-house Cloudflare Redirect Worker, KV cache, and D1 database for gdgjakarta.org, migrating 83 active links and 163,595 historical clicks.",
      },
      {
        category: "Added",
        text: "Added password-protected links, iframe cloaking, Android/iOS and country targeting, UTM merging, retargeting pixels, click-limit expiration, A/B split testing, link bundles, and mobile deep linking.",
      },
      {
        category: "Added",
        text: "Upgraded the Short Links dashboard with Pro targeting controls, real-time clickstream logs, offline SVG QR codes, and a protected /api/links/shorten endpoint.",
      },
      {
        category: "Changed",
        text: "Switched SHORTLINK_PROVIDER to cloudflare and removed legacy Short.io workspace configuration.",
      },
    ],
  },
  {
    version: "1.0.77",
    releaseDate: "2026-11-27",
    title: "Open Graph Domain Fix",
    items: [
      {
        category: "Fixed",
        text: "Updated the fallback app URL to gdgjakarta.com so Open Graph image and logo links resolve properly.",
      },
    ],
  },
  {
    version: "1.0.76",
    releaseDate: "2026-11-27",
    title: "Open Graph Logo Tag",
    items: [
      {
        category: "Added",
        text: "Added an og:logo meta tag so shared links show the GDG Jakarta logo in richer previews.",
      },
    ],
  },
  {
    version: "1.0.75",
    releaseDate: "2026-11-27",
    title: "Default Bank Account Name Update",
    items: [
      {
        category: "Changed",
        text: "Sponsor documents now default to FACHRIDAN TIO MUAFA as the bank account name, and saved templates using the previous name are updated automatically.",
      },
    ],
  },
  {
    version: "1.0.74",
    releaseDate: "2026-11-27",
    title: "Public Header Account Menu & Manage Event Shortcut",
    items: [
      {
        category: "Added",
        text: "Added a circular avatar account menu beside Dashboard in the public header showing your name and email with Dashboard and Sign out actions.",
      },
      {
        category: "Added",
        text: "Added a Manage Event button on live event pages for organizers and core team members that opens the event in the dashboard.",
      },
    ],
  },
  {
    version: "1.0.73",
    releaseDate: "2026-11-27",
    title: "Check-in Rate Optimization & Radial Ring UI",
    items: [
      {
        category: "Improved",
        text: "Added a 10-minute server TTL cache for Bevy check-in rates with per-row force refresh, batched Tier 1 Firestore lookups into a single IN query, fixed numeric bevy_member_id parsing, and made Algolia pre-warming lazy.",
      },
      {
        category: "Improved",
        text: "Redesigned the curation-mode Check-in Rate cell with a compact SVG radial progress ring, inline percentage and counts, hover-revealed force-refresh button, separate 0% (No-shows) vs No History (0/0) filters, and a 500-row hydration cap indicator.",
      },
      {
        category: "Fixed",
        text: "Hardened masked-email matching to enforce exact local-part length, clamped check-in rates to 0–100%, and fixed in-flight loading shimmer leaks when canceling hydration.",
      },
    ],
  },
  {
    version: "1.0.72",
    releaseDate: "2026-11-27",
    title: "Phase 1 Full-Stack Cost Optimization",
    items: [
      {
        category: "Fixed",
        text: "Fixed Google Maps Pinpoint Dialog re-creating the map and reverse-geocoding on every click or drag, eliminated duplicate geocoding after Places Details and POI selections, and tightened Places Autocomplete session-token lifecycle and debouncing.",
      },
      {
        category: "Fixed",
        text: "Disabled Mixpanel debug mode, autocapture, and heatmaps in production with session replay defaulting to 0% (overridable via env), and restricted the client API fetch logger to development only.",
      },
      {
        category: "Improved",
        text: "Cached Tickets analytics in R2, switched active dashboard user counts to Firestore REST COUNT aggregation, removed public CMS realtime listeners, eliminated duplicate initial registration reads across event tabs, bounded unscoped print-station queries, and added Firestore TTL timestamps for ephemeral stream docs.",
      },
      {
        category: "Improved",
        text: "Added Cloudflare Workers Observability sampling (10% logs, 5% traces), set 31-day image cache TTL, removed the heavy googleapis dependency in favor of native fetch, lazy-loaded @aws-sdk/client-s3, routed Print Worker assets through R2 CDN, and added caching for CekResi, GA4 OAuth tokens, and Resmi.ID info.",
      },
    ],
  },
  {
    version: "1.0.71",
    releaseDate: "2026-11-26",
    title: "Event Short Link Canonical Destination Fix",
    items: [
      {
        category: "Fixed",
        text: "Updated event live-page destination URLs to gdgjakarta.com so Short.io shortlink lookups, generation, and slug updates match existing gdgjakarta.org shortlinks.",
      },
    ],
  },
  {
    version: "1.0.70",
    releaseDate: "2026-11-26",
    title: "Auth Loop Fix, Dynamic Organizer RBAC & Firestore Rules Hardening",
    items: [
      {
        category: "Fixed",
        text: "Resolved sign-in and organizer-to-member redirect loops with fail-loud session cookie signaling, O(1) UID-first session restoration, auth listener race guards, and removal of the stale /dashboard to /dashboard/admin redirect.",
      },
      {
        category: "Fixed",
        text: "Refactored Firestore security rules to eliminate 1,000-expression evaluation crashes blocking community organizers and Regional Leads, removed all hardcoded organizer email allowlists, and closed a referral-points self-update edge case.",
      },
      {
        category: "Improved",
        text: "Hardened Bevy masked-email sync matching with exact length and unique-match validation so clean Firestore emails are never overwritten by masked Bevy emails, and added transient Bevy outage fallback to verified Firestore UID documents.",
      },
    ],
  },
  {
    version: "1.0.69",
    releaseDate: "2026-11-26",
    title: "High-Concurrency Registration, Check-In & Payment Counter Hardening",
    items: [
      {
        category: "Fixed",
        text: "Enforced venue, session, ticket, bundle, and merchandise stock quotas atomically inside Firestore transactions to eliminate overselling during flash ticket drops.",
      },
      {
        category: "Fixed",
        text: "Handled mid-submit sold-out races cleanly by auto-waitlisting free events (skipping Bevy auto-approve) and rejecting paid checkouts with best-effort DOKU invoice cancellation, plus friendly retry prompts on high contention.",
      },
      {
        category: "Improved",
        text: "Replaced full-collection check-in recounts with O(1) atomic increment on check-in and clamped 1-read decrement on undo, cutting check-in Firestore reads by over 99% at DevFest scale.",
      },
      {
        category: "Fixed",
        text: "Switched DOKU payment approval and referral point counters to atomic server increments to prevent lost updates or double-counting under concurrent webhook bursts.",
      },
    ],
  },
  {
    version: "1.0.68",
    releaseDate: "2026-11-26",
    title: "Restricted Event YouTube Stream Access",
    items: [
      {
        category: "Added",
        text: "Added an organizer Stream tab on Event Details with Public and Whitelisted access modes, auto-synced approved registrant whitelists, manual email whitelists, and live viewing session monitoring with 1-click revoke.",
      },
      {
        category: "Added",
        text: "Added the public event watch page with server-gated single-use email OTP codes (10-minute expiry, rate limits, prior-session revocation), jittered session heartbeats with organizer kill-switch support, and immediate session expiration on page leave.",
      },
      {
        category: "Added",
        text: "Added ProtectedYoutubePlayer with click-shield deterrence, custom accessible playback controls, player load retry recovery, and a moving viewer email watermark.",
      },
      {
        category: "Improved",
        text: "Stored whitelisted email hashes in an O(1) Firestore subcollection with AES-256-GCM event-bound video ID sealing, atomic optimistic concurrency on OTP redemption, and paginated registrant syncing past 5,000 attendees.",
      },
      {
        category: "Fixed",
        text: "Hardened video URL parsing (adding YouTube Live and youtube-nocookie support while blocking unsafe schemes), eliminated email regex ReDoS, escaped OTP email titles, and removed insecure secret fallbacks.",
      },
    ],
  },
  {
    version: "1.0.67",
    releaseDate: "2026-11-25",
    title: "Certificate Verification Badge Stamping & Firestore Rules",
    items: [
      {
        category: "Added",
        text: "Added Stamp Verification Badge & QR Code toggle and corner position selector for Attendance and Speaker certificates across Google Slides, Google Drawing, and built-in templates.",
      },
      {
        category: "Added",
        text: "Added verification_badge and qr_code placement placeholders for Google Slides (backed by slide layout coordinate inspection) and Google Drawing overlays for exact badge and QR positioning.",
      },
      {
        category: "Changed",
        text: "Standardized the certificate ID placeholder to certificate_id (keeping certificate_code backward-compatible), added a border around the Issued Certificates table, and updated the auto-unlock release label.",
      },
      {
        category: "Fixed",
        text: "Added missing Firestore security rules and schema validation for the event_certificates collection, fixing speaker and attendance certificate record persistence.",
      },
    ],
  },
  {
    version: "1.0.66",
    releaseDate: "2026-11-25",
    title: "Registrants CSV Export Column Alignment",
    items: [
      {
        category: "Fixed",
        text: "Updated registrants CSV export to respect visible standard column toggles from Column Customizer (in addition to selected custom questions), keeping Name and Email always included.",
      },
      {
        category: "Fixed",
        text: "Aligned exported CSV column order with the Registrants table, gated Session Track on events with sessions, and CSV-quoted headers so question labels with commas or quotes do not shift columns.",
      },
    ],
  },
  {
    version: "1.0.65",
    releaseDate: "2026-11-25",
    title: "PERURI e-Meterai Live Placement Precision & Preview Sizing",
    items: [
      {
        category: "Fixed",
        text: "Calibrated the live canvas preview box to the measured PERURI e-Meterai square dimensions (10% × 7% on A4, ~59 × 59 pt) and hid the resize handle on fixed-size e-Meterai overlays.",
      },
      {
        category: "Fixed",
        text: "Centered Resmi.ID's 22% × 8% (~131 × 67 pt) widget box on the preview square's center in sign-pdf.ts, eliminating horizontal and vertical centering offsets between the live preview and stamped PERURI seal.",
      },
      {
        category: "Fixed",
        text: "Compacted isValidPartnerSignedDocument in firestore.rules below Firestore's 1,000 CEL expression limit, fixed Resmi.ID top-left coordinate origin and mutually exclusive corner vs x/y submission, aligned Place Signature Beside e-Meterai to keep the QR uncovered, and removed button underline inside AlertDescription.",
      },
    ],
  },
  {
    version: "1.0.64",
    releaseDate: "2026-11-24",
    title: "Cloudflare Web Analytics Window & Retention Guard",
    items: [
      {
        category: "Fixed",
        text: "Enforced Cloudflare Web Analytics hard API constraints (90-day max single query span and 180-day trailing retention horizon), eliminating wider-than-13w2d errors on All Time and wide date filters.",
      },
      {
        category: "Fixed",
        text: "Added graceful zero-metric handling for historical windows before the 180-day retention horizon and bumped the website analytics cache key to v2 to invalidate stale cached error payloads.",
      },
    ],
  },
  {
    version: "1.0.63",
    releaseDate: "2026-11-24",
    title: "Partner Removal Persistence",
    items: [
      {
        category: "Fixed",
        text: "Recorded deleted Bevy sponsor IDs in system_settings/chapter_sponsors and skipped them during Bevy sync so removed partners do not reappear on page refresh.",
      },
    ],
  },
  {
    version: "1.0.62",
    releaseDate: "2026-11-24",
    title: "Unified Platform & Community Analytics Hub",
    items: [
      {
        category: "Added",
        text: "Added full-width Platform & Community Analytics hub on /dashboard/organizer with 5 data-grounded tabs (Website, Events, Tickets, Members, Instagram @gdgjakarta), All Time / Date Range / Monthly / Yearly filters, and R2-backed caching.",
      },
      {
        category: "Added",
        text: "Added interactive offline World Choropleth Map on the Website tab with Users/Visits vs Page Views toggle, backed by GA4 Data API, Cloudflare Web Analytics, and Firestore active members.",
      },
      {
        category: "Added",
        text: "Added Copy AI Prompt dropdown generating Markdown report prompts for Sponsor Proposal, Partner Impact Report, or the active tab.",
      },
      {
        category: "Added",
        text: "Added Instagram Insights & Meta Ads Boost Tracking with views, reach, interactions, followers, demographics, top posts, Active Ads & Ad Spend KPIs, per-post Ads badges, and a Boosted Posts spend breakdown.",
      },
      {
        category: "Added",
        text: "Expanded GDGUpcomingEvents into a full-height paginated card (10 per page) with clean scrollable overflow.",
      },
    ],
  },
  {
    version: "1.0.61",
    releaseDate: "2026-11-24",
    title: "Official PERURI e-Meterai via Resmi.ID & Bolder Signatures",
    items: [
      {
        category: "Added",
        text: "Added optional PERURI e-Meterai stamping via Resmi.ID in Sign Partner PDFs with automatic Sandbox vs Live detection, live pricing, Live-mode Rp10.500 confirmation modal, draggable canvas box with corner snap presets, document type selector, and Resmi.ID Dashboard / Top-up links.",
      },
      {
        category: "Added",
        text: "Implemented async R2 webhook staging, 3s organizer auto-polling, 1-click Retry Stamp, partner email lock until stamping completes, PERURI serial verification on public signed-document pages, and Firestore rules validation for emeterai_* fields.",
      },
      {
        category: "Added",
        text: "Added Bold signature strokes (~1px ink dilation), wider Freehand Draw pen width (4px default, max 8px), and Place Signature Above e-Meterai alignment.",
      },
      {
        category: "Changed",
        text: "Changed Append E-Certificate & Audit Page default from true to false in SignDocumentsTab and /api/partnership/sign-pdf.",
      },
    ],
  },
  {
    version: "1.0.60",
    releaseDate: "2026-11-24",
    title: "Prefill Invoice from Quotation",
    items: [
      {
        category: "Added",
        text: "Added 1-click Create Invoice from Quotation action on Quotation rows and a Prefill from Quotation selector in the Invoice editor to copy billing, event metadata, tier, currency, bank details, and line items.",
      },
    ],
  },
  {
    version: "1.0.59",
    releaseDate: "2026-11-24",
    title: "Separate Partner Signatory Fields & MOU Clause Formatting",
    items: [
      {
        category: "Added",
        text: "Added optional Partner Signatory Name and Title fields in SponsorDocumentsDialog with fallback to Contact Person / Title.",
      },
      {
        category: "Fixed",
        text: "Preserved multi-line line breaks and indentation in MOU clauses across live preview and public PDF view.",
      },
    ],
  },
  {
    version: "1.0.58",
    releaseDate: "2026-11-24",
    title: "Badge Overflow Protection, Readable Name Fitting, Clear Queue & Watcher Flood Fix",
    items: [
      {
        category: "Added",
        text: "Added Clear Queue button with confirmation dialog to batch-clear pending print jobs without touching printed or active jobs.",
      },
      {
        category: "Added",
        text: "Added shimmer loading skeletons to Print Queue Activity, Connected Print Stations, and Real-Time Print Queue rows.",
      },
      {
        category: "Improved",
        text: "Upgraded badge name fitting to preserve the first 2 words, shrink gently, and drop excess trailing initials instead of collapsing into all-initials.",
      },
      {
        category: "Improved",
        text: "Added primary-role extraction, Indonesian institution abbreviation, tighter default badge typography (8pt/6.8pt/15.5mm QR), and progressive overflow sacrifice (shrink → hide Event Name → hide Ref Code → zoom).",
      },
      {
        category: "Fixed",
        text: "Fixed Real-Time Check-In Watcher cache replay flood by waiting for server snapshots, enforcing a 2-minute check-in recency window, and capping single-snapshot bursts.",
      },
    ],
  },
  {
    version: "1.0.57",
    releaseDate: "2026-11-23",
    title: "Manual Print Badge Trigger on Registrants & Application Dossier",
    items: [
      {
        category: "Added",
        text: "Added 1-click Print Badge icon button and menu action on every row in the Registrants list, plus a Print Badge button in the Application Dossier header.",
      },
    ],
  },
  {
    version: "1.0.56",
    releaseDate: "2026-11-23",
    title: "Print Queue Organizer Attribution, Live Indicator & Manual Refresh",
    items: [
      {
        category: "Added",
        text: "Added Triggered by column in the Real-Time Print Queue automatically recording the organizer's name and email on every enqueued print job.",
      },
      {
        category: "Added",
        text: "Added pulsing Live status indicator with last-updated timestamp and a manual Refresh button to the Print Queue header.",
      },
    ],
  },
  {
    version: "1.0.55",
    releaseDate: "2026-11-23",
    title: "Printer Template Quick-Pick TypeScript Fix",
    items: [
      {
        category: "Fixed",
        text: "Widened ticket_type before fallback trim in ConfigurePrinterTemplateDataDialog for strict TypeScript production builds.",
      },
    ],
  },
  {
    version: "1.0.54",
    releaseDate: "2026-11-23",
    title: "Editable Responsive Shipping Labels, BLE Portrait Rotation & Queue Pagination",
    badge: "Major",
    items: [
      {
        category: "Added",
        text: "Added editable Shipping Labels HTML/CSS tab with token bar, live preview, Maps QR toggle, Save Current as Default, and automatic rescaling across all paper presets and orientations.",
      },
      {
        category: "Added",
        text: "Added Print Queue pagination (10 / 25 / 50 per page across 200 latest jobs), transactional Cancel Queued action, Speaker Thank-You Award icon, and Bevy capacity sync on event creation.",
      },
      {
        category: "Improved",
        text: "Updated GDG Print Station.app to v2.5.0 with 90° clockwise portrait rotation on 50×30mm rolls, fixed TSPL polarity and WKWebView sizing, centered Notch HUD pills, and published to R2.",
      },
      {
        category: "Improved",
        text: "Polished Shipping Label typography and overflow fitting, redesigned the Printers header toolbar into a single row, and balanced the delivery status dialog action buttons.",
      },
    ],
  },
  {
    version: "1.0.53",
    releaseDate: "2026-11-23",
    title: "Direct Bluetooth Thermal Printing (CT221B BLE) & MOU Clause Overrides",
    badge: "Major",
    items: [
      {
        category: "Added",
        text: "Added native CoreBluetooth BLE and Web Bluetooth TSPL printing for Clabel CT221B with configurable darkness and label gap settings.",
      },
      {
        category: "Added",
        text: "Added per-document MOU clause overrides for partner agreements.",
      },
      {
        category: "Fixed",
        text: "Sent relative logo paths to Bevy with explicit sync failure reporting, and fixed Web Bluetooth BufferSource typing.",
      },
    ],
  },
  {
    version: "1.0.52",
    releaseDate: "2026-11-23",
    title: "Consolidated Partner Document Creation Dropdown",
    items: [
      {
        category: "Improved",
        text: "Consolidated Invoice, Quotation, LOA, and MOU creation buttons into a single dropdown menu in SponsorDocumentsDialog.",
      },
    ],
  },
  {
    version: "1.0.51",
    releaseDate: "2026-11-20",
    title: "Per-Document LOA Clause Overrides & Workshop Toggle",
    items: [
      {
        category: "Added",
        text: "Added dynamic per-document LOA clause overrides and an optional workshop clause toggle when generating Letters of Agreement.",
      },
    ],
  },
  {
    version: "1.0.50",
    releaseDate: "2026-11-20",
    title: "Cloudflare Workers Bundle Size Optimization",
    items: [
      {
        category: "Fixed",
        text: "Disabled sourcemap upload in wrangler.jsonc to stay below the 60 MiB Workers deployment limit.",
      },
    ],
  },
  {
    version: "1.0.49",
    releaseDate: "2026-11-20",
    title: "PDF Fontkit Dependency Fix",
    items: [
      {
        category: "Fixed",
        text: "Added @pdf-lib/fontkit to package.json dependencies for production PDF generation builds.",
      },
    ],
  },
  {
    version: "1.0.48",
    releaseDate: "2026-11-20",
    title: "Partner Email Dialog Wrapping Fix",
    items: [
      {
        category: "Fixed",
        text: "Fixed content wrapping inside the Send Document via Email dialog.",
      },
    ],
  },
  {
    version: "1.0.47",
    releaseDate: "2026-11-20",
    title: "Default Partnership Website Update",
    items: [
      {
        category: "Changed",
        text: "Set default event website to https://gdgjakarta.org/ in partnership document templates.",
      },
    ],
  },
  {
    version: "1.0.46",
    releaseDate: "2026-11-20",
    title: "Compact Sponsor Document Email Action",
    items: [
      {
        category: "Improved",
        text: "Changed the sponsor document email trigger to a compact icon button.",
      },
    ],
  },
  {
    version: "1.0.45",
    releaseDate: "2026-11-20",
    title: "Attendance & Speaker Appreciation Certificates with PKCS#7 Signing",
    badge: "Major",
    items: [
      {
        category: "Added",
        text: "Added Attendance & Speaker Appreciation event certificates with PKCS#7 digital signing, R2 hosting, and n8n email workflows.",
      },
      {
        category: "Added",
        text: "Added direct Sign Document action, custom document titles, MOU Clause 6 overrides, and CC/BCC multi-recipient email API support.",
      },
    ],
  },
  {
    version: "1.0.44",
    releaseDate: "2026-11-20",
    title: "Public Partner Confirmation Firestore Write Fix",
    items: [
      {
        category: "Fixed",
        text: "Allowed public chapter_sponsors confirmation writes and surfaced Firestore write failures cleanly.",
      },
    ],
  },
  {
    version: "1.0.43",
    releaseDate: "2026-11-19",
    title: "Partnership Tab Loading Skeletons",
    items: [
      {
        category: "Improved",
        text: "Added skeleton shimmer states while loading brand guide URLs, email headers, and confirmation links in the Partnership tab.",
      },
    ],
  },
  {
    version: "1.0.42",
    releaseDate: "2026-11-19",
    title: "Email Note Spacing & PDF Signing Canvas Refinement",
    items: [
      {
        category: "Fixed",
        text: "Preserved line spacing and emphasis in partner email custom notes and refined the PDF signing canvas layout.",
      },
    ],
  },
  {
    version: "1.0.41",
    releaseDate: "2026-11-19",
    title: "Partner Email Custom Note Font Sanitization",
    items: [
      {
        category: "Fixed",
        text: "Stripped pasted inline font styles from partner email custom note HTML.",
      },
    ],
  },
  {
    version: "1.0.40",
    releaseDate: "2026-11-19",
    title: "Rich-Text Note Editor for Partner Emails",
    items: [
      {
        category: "Added",
        text: "Added a rich-text HTML note editor to the Partner Email dialog.",
      },
    ],
  },
  {
    version: "1.0.39",
    releaseDate: "2026-11-19",
    title: "Partner PDF Signage & X.509 E-Certificate Verification Portal",
    badge: "Major",
    items: [
      {
        category: "Added",
        text: "Launched the Sign Partner PDFs studio with visual signature placement, optional A4 audit trail page, PKCS#7 X.509 signing, R2 storage, and public verification portal.",
      },
    ],
  },
  {
    version: "1.0.38",
    releaseDate: "2026-11-19",
    title: "Brand Guide URL Setting for Chapter Sponsors",
    items: [
      {
        category: "Added",
        text: "Added a configurable Brand Guide URL setting and quick-open button for non-event sponsors.",
      },
    ],
  },
  {
    version: "1.0.37",
    releaseDate: "2026-11-19",
    title: "Partner & Sponsor Management Suite, Async Check-in Rate & Delivery Tracking Fixes",
    badge: "Major",
    items: [
      {
        category: "Added",
        text: "Launched Partner & Sponsor Management with Bevy chapter/event sync, 16:9 poster logo cropper, tokenized Invoice/Quotation/LOA/MOU PDF generator, and public confirmation portals.",
      },
      {
        category: "Added",
        text: "Added async check-in rate hydration column for curation mode on the Registrants list.",
      },
      {
        category: "Fixed",
        text: "Fixed merchandise delivery courier mapping, tracking history display, and dialog action buttons.",
      },
    ],
  },
  {
    version: "1.0.36",
    releaseDate: "2026-11-16",
    title: "Live Member Detail Check-in Rate on Registrants Tab",
    items: [
      {
        category: "Improved",
        text: "Resolve live attendance stats from member details on the Registrants Tab during curation mode without touching member sync or Firestore member storage.",
      },
    ],
  },
  {
    version: "1.0.35",
    releaseDate: "2026-11-16",
    title: "Member Profiles, Personal Info Social Autocomplete & Curation Check-in Rate Sorting",
    items: [
      {
        category: "Added",
        text: "Member detail inspection modal on /dashboard/members with direct WhatsApp messaging, brand-colored social profile pills, and attendance history.",
      },
      {
        category: "Added",
        text: "Social link profiles on account settings with auto-completion into matching event registration questions.",
      },
      {
        category: "Added",
        text: "Check-in rate badge with color indications (Emerald/Amber/Rose) for applicants during event curation mode.",
      },
      {
        category: "Added",
        text: "Interactive column header and filter dropdown sorting by check-in rate (Highest vs Lowest first).",
      },
    ],
  },
  {
    version: "1.0.34",
    releaseDate: "2026-11-16",
    title: "Short.io Dashboard Analytics, Advanced Link Options & Domains",
    items: [
      {
        category: "Added",
        text: "Full Short.io dashboard integration with click stats charts, password protection, link expiration, device targeting, and bulk CSV import.",
      },
    ],
  },
  {
    version: "1.0.33",
    releaseDate: "2026-11-15",
    title: "Thermal Shipping Label Printing & Cross-Laptop Printer Selection",
    items: [
      {
        category: "Added",
        text: "Thermal shipping label printing for merchandise delivery with 1:1 preview dialog and batch printing support.",
      },
      {
        category: "Added",
        text: "Conditional Google Maps QR code on shipping labels (SCAN MAPS) when pinpoint links are present, expanding full-width when absent.",
      },
      {
        category: "Added",
        text: "Cross-laptop remote thermal printing with live printer state, device name, and organizer ownership selection.",
      },
      {
        category: "Improved",
        text: "Auto-fitting multi-line recipient names and address details with dynamic zoom fitting to prevent paper edge clipping.",
      },
      {
        category: "Fixed",
        text: "Enforced strict thermal connection guard alerting organizers when no thermal printer is available instead of falling back to browser print dialogs.",
      },
    ],
  },
  {
    version: "1.0.32",
    releaseDate: "2026-11-15",
    title: "Native macOS Print Station Menu Bar App, Notch Dynamic Island HUD & USB Auto-Print",
    items: [
      {
        category: "Added",
        text: "Built native Swift Menu Bar app (GDG Print Station.app v2.4.0) with Notch and Floating Dynamic Island HUD, replacing legacy Terminal SEA worker.",
      },
      {
        category: "Added",
        text: "Packaged signed DMG and ZIP releases on Cloudflare R2 with one-line Terminal install and Gatekeeper bypass script.",
      },
      {
        category: "Added",
        text: "Integrated background print station runner in dashboard layout for continuous printing across tab navigation and universal QR check-in auto-print.",
      },
      {
        category: "Improved",
        text: "Implemented dual-index station deduplication (hardware ID + normalized name/model) to eliminate duplicate online/offline Mac station entries.",
      },
      {
        category: "Improved",
        text: "Updated printer device copywriting and enabled word-wrapping on notch HUD to eliminate text truncation.",
      },
      {
        category: "Fixed",
        text: "Enforced physical USB presence checks before CUPS submission to prevent false successful prints when USB cables are unplugged.",
      },
      {
        category: "Fixed",
        text: "Fixed UI thread lock contention and force-close crashes when clicking refresh printers with USB devices unplugged.",
      },
    ],
  },
  {
    version: "1.0.31",
    releaseDate: "2026-11-15",
    title: "Speaker Ecosystem Badges, GDGoC/GDSC Role, Image Cropper & Public Roster Sync",
    badge: "Update",
    items: [
      {
        category: "Added",
        text: "Added AdjustImageDialog with macOS Preview-style frosted glass backdrop for transparent avatars and 0.5x–3.0x zoom-out support.",
      },
      {
        category: "Added",
        text: "Added GDGoC / GDSC (Campus Chapter) as a Google Developer Ecosystem role across speaker confirmation forms, dashboard dialogs, and public event pages.",
      },
      {
        category: "Improved",
        text: "Styled public speaker ecosystem badges with distinct color palettes (GDE, Googler, WTM, GDG, GDGoC / GDSC) stacked vertically below speaker names.",
      },
      {
        category: "Fixed",
        text: "Merged Firestore event presenters into Bevy public event tabs so manually added speakers appear on live event pages with accurate speaker counts.",
      },
      {
        category: "Fixed",
        text: "Linked confirmation_id on manually added speakers in addManualSpeakerConfirmationAction so public ecosystem badges resolve directly from speaker confirmation records.",
      },
    ],
  },
  {
    version: "1.0.30",
    releaseDate: "2026-11-15",
    title: "Speaker Bevy #ID Badge & Confirmation Details",
    badge: "Update",
    items: [
      {
        category: "Added",
        text: "Displayed Bevy #ID badge on speaker items when bevy_person_id is present.",
      },
      {
        category: "Improved",
        text: "Unified dietary restrictions selector across Add Speaker and Edit Speaker dialogs.",
      },
    ],
  },
  {
    version: "1.0.29",
    releaseDate: "2026-11-15",
    title: "Partnership Dynamic Event Tokenizer, Bevy Binding & Sponsor FAQ Automation",
    badge: "Update",
    items: [
      {
        category: "Added",
        text: "Connected partnership featured event spotlight directly to live Bevy API events with automatic tag extraction and editorial narrative overrides.",
      },
      {
        category: "Added",
        text: "Introduced dynamic event and stat parameter tokenization across partnership lead paragraphs, highlight cards, and sponsor FAQs.",
      },
      {
        category: "Improved",
        text: "Enhanced mobile responsiveness, centered highlight cards, and upgraded homepage community pass spotlight with updated community-tier ticketing copy.",
      },
      {
        category: "Fixed",
        text: "Swapped Organizer Dashboard card order so Community Organizers precedes Referral Leaderboard, and resolved layout overflow issues in partnership dashboard controls.",
      },
    ],
  },
  {
    version: "1.0.28",
    releaseDate: "2026-11-14",
    title: "Organizer Role Bootstrap, Masked Email Matching & Role Sync",
    badge: "Update",
    items: [
      {
        category: "Fixed",
        text: "Resolved Firestore permission deadlock by introducing bootstrap organizer verification and Bevy masked email matching in security rules.",
      },
      {
        category: "Fixed",
        text: "Prevented accidental organizer/staff demotions during profile saves or transient Bevy API timeouts.",
      },
      {
        category: "Improved",
        text: "Standardized Bevy role resolution and regional lead handling via centralized isGooglerRole and added 1-click role sync actions.",
      },
    ],
  },
  {
    version: "1.0.27",
    releaseDate: "2026-11-13",
    title: "Organizer Role Authority & Chapter Role Persistence",
    items: [
      {
        category: "Fixed",
        text: "Resolved role display discrepancy on the account screen by prioritizing active session organizer and core team roles over stale Firestore member records.",
      },
      {
        category: "Fixed",
        text: "Updated member persistence in Firestore to retain and preserve chapter_role alongside user profile saves.",
      },
    ],
  },
  {
    version: "1.0.26",
    releaseDate: "2026-11-13",
    title: "Google Sign-In Redirect Loop & Popup Fallback Fix",
    items: [
      {
        category: "Fixed",
        text: "Restored popup mode as default with automatic redirect fallback when popups are blocked or unsupported by the browser.",
      },
      {
        category: "Fixed",
        text: "Memoized redirect result handling and synchronized onAuthStateChanged listener to eliminate auth race conditions and premature navigation.",
      },
    ],
  },
  {
    version: "1.0.25",
    releaseDate: "2026-11-12",
    title: "17.8k Member Server Pagination & Algolia Search Fix",
    items: [
      {
        category: "Fixed",
        text: "Corrected Bevy API Accept headers and protected auth paths for /config/algolia, enabling Algolia chapter member search and real-time search hits across 17.8k members.",
      },
      {
        category: "Improved",
        text: "Implemented server-driven manual pagination with multi-ellipsis support for thousands of pages, retaining member state across tab switches.",
      },
      {
        category: "Added",
        text: "Added pulsating shimmer skeleton loading states during pagination, remote searching, and deferred tab composition.",
      },
      {
        category: "Improved",
        text: "Enhanced Google Sign-In with redirect authentication mode and /__/auth/ rewrites for WebKit and custom browsers where popups fail.",
      },
    ],
  },
  {
    version: "1.0.24",
    releaseDate: "2026-11-12",
    title: "Algolia Fast-Path for Bulk Bevy Member Sync",
    items: [
      {
        category: "Improved",
        text: "Integrated Bevy's Algolia chapter member search as an instant fast-path for Bevy ID resolution, preventing 429 rate limits and speeding up bulk member sync.",
      },
    ],
  },
  {
    version: "1.0.23",
    releaseDate: "2026-11-12",
    title: "Bevy API Rate-Limit Circuit Breaker for Bulk Sync",
    items: [
      {
        category: "Fixed",
        text: "Added graceful rate-limit (429) circuit breaker during bulk Bevy member sync, immediately halting execution and surfacing the exact count of successfully synced members.",
      },
    ],
  },
  {
    version: "1.0.22",
    releaseDate: "2026-11-12",
    title: "Streamlined Member Table Actions",
    items: [
      {
        category: "Changed",
        text: "Removed global chapter-wide sync button from the members table header, prioritizing granular table row selection and bulk Bevy ID sync action bar.",
      },
    ],
  },
  {
    version: "1.0.21",
    releaseDate: "2026-11-12",
    title: "Deduplicated Bevy Member Sync & Higher Volume Ingestion",
    items: [
      {
        category: "Fixed",
        text: "Prevented duplicate member resurrection during Bevy sync by resolving incoming Bevy users against existing Auth UID documents instead of spawning numeric ID documents.",
      },
      {
        category: "Improved",
        text: "Expanded bulk member sync to paginate Bevy records up to 1,000 members with chunked 400-doc Firestore batches, overcoming the previous 230-member single-batch cap.",
      },
    ],
  },
  {
    version: "1.0.20",
    releaseDate: "2026-11-12",
    title: "Member Merge System & Bulk Bevy Sync",
    items: [
      {
        category: "Added",
        text: "Added individual and bulk duplicate member merge tools on the Members page with automatic cluster detection, registration re-linking, and clean secondary doc deletion.",
      },
      {
        category: "Added",
        text: "Added chapter-wide bulk sync button to refresh members and chapter team roster directly from Bevy into Firestore.",
      },
      {
        category: "Fixed",
        text: "Eliminated synthetic fallback Bevy User IDs in auth resolution to ensure unsynced accounts are cleanly marked as not synced and prevent ID collisions.",
      },
    ],
  },
  {
    version: "1.0.16",
    releaseDate: "2026-11-12",
    title: "Regional Lead & Community Manager Dashboard Access",
    items: [
      {
        category: "Fixed",
        text: "Normalized Bevy roleId=4 (Googler / Regional Lead) and custom titles (e.g. Community Manager) to executive organizer permissions.",
      },
      {
        category: "Fixed",
        text: "Ensured Community Managers and Regional Leads have full access to view event registrants, check-ins, and analytics on dashboard.",
      },
      {
        category: "Improved",
        text: "Added defensive session and Firestore doc guards so legacy sessions self-heal without requiring manual re-login.",
      },
    ],
  },
  {
    version: "1.0.15",
    releaseDate: "2026-11-11",
    title: "Transactions & QRIS Dashboard and Bulk Verification",
    items: [
      {
        category: "Added",
        text: "Real-time Transactions & QRIS Payments dashboard with DOKU webhook ingest and email status tracking.",
      },
      {
        category: "Added",
        text: "Individual and bulk live DOKU payment status checking with audit trail and auto-reconciliation.",
      },
      {
        category: "Improved",
        text: "Standardized table filtration container, status pill selectors, and batch action toolbar matching registrants tab.",
      },
    ],
  },
  {
    version: "1.0.14",
    releaseDate: "2026-11-11",
    title: "Agenda Slide Autofill & Domain Standard",
    badge: "Update",
    items: [
      {
        category: "Fixed",
        text: "Autofill presentation slides URL from confirmed speaker data with manual override support.",
      },
      {
        category: "Fixed",
        text: "Synchronize speaker confirmation session slot and slides URL when binding agenda activities.",
      },
      {
        category: "Fixed",
        text: "Updated speaker handbook links across invitation emails and templates to canonical gdgjakarta.com.",
      },
      {
        category: "Added",
        text: "Enforced domain usage standard reserving gdgjakarta.org strictly for Short.io redirects and gdgjakarta.com for web applications.",
      },
    ],
  },
  {
    version: "1.0.13",
    releaseDate: "2026-11-09",
    title: "Cloudflare Workers SSR Stream Hang Fix",
    badge: "Update",
    items: [
      {
        category: "Fixed",
        text: "Resolved Cloudflare Workers request cancellation by inlining NEXT_PUBLIC_FIREBASE_API_KEY into Next.js env and restoring resilient server-side resolution.",
      },
    ],
  },
  {
    version: "1.0.12",
    releaseDate: "2026-11-09",
    title: "Observability Issues & Config Hardening",
    badge: "Update",
    items: [
      {
        category: "Added",
        text: "Enabled real-time Issues tracking under Cloudflare Workers observability in wrangler.jsonc.",
      },
      {
        category: "Improved",
        text: "Enforced strict environment variable loading for Firebase configuration and synchronized wrangler variables.",
      },
    ],
  },
  {
    version: "1.0.11",
    releaseDate: "2026-11-09",
    title: "In-Person Event Creation Fix",
    badge: "Update",
    items: [
      {
        category: "Fixed",
        text: "Fixed in-person event creation failure by omitting virtual event fields from the Bevy payload for IN_PERSON events.",
      },
    ],
  },
  {
    version: "1.0.10",
    releaseDate: "2026-11-09",
    title: "Event Creation & Feedback Dialog Polish",
    badge: "Update",
    items: [
      {
        category: "Fixed",
        text: "Unchecked 'Show event on chapter page', 'Disable social sharing', and 'Allow automated emails' options by default during event creation.",
      },
      {
        category: "Fixed",
        text: "Added responsive spacing between Cancel and Give Feedback actions in the feedback modal.",
      },
    ],
  },
  {
    version: "1.0.9",
    releaseDate: "2026-11-09",
    title: "Jakarta e2-medium Migration & Container Logs Dialog Fix",
    badge: "Update",
    items: [
      {
        category: "Improved",
        text: "Migrated gdg-jakarta-automation stack to a 4 GB RAM (e2-medium) GCP instance in asia-southeast2-a (Jakarta) with gdg-gateway edge reverse proxy support.",
      },
      {
        category: "Fixed",
        text: "Fixed Docker container logs popup dialog width constraint on screens above 640px to ensure wide terminal display.",
      },
    ],
  },
  {
    version: "1.0.8",
    releaseDate: "2026-11-09",
    title: "Changelog Dialog Polish",
    badge: "Update",
    items: [
      {
        category: "Improved",
        text: "Cleaned up What's New / Changelog dialog UI by removing bottom action bar to maximize content view.",
      },
    ],
  },
  {
    version: "1.0.7",
    releaseDate: "2026-11-09",
    title: "System Health Redesign & HTML Error Inspection",
    badge: "Update",
    items: [
      {
        category: "Added",
        text: "One-click HTML Error Page inspection for public service health probes and Docker Ops Agent.",
      },
      {
        category: "Added",
        text: "Streamlined organizer System Health dashboard with real-time status chips and modal settings configuration.",
      },
      {
        category: "Improved",
        text: "Redesigned Auto-refresh toggle button with live pulsing status indicator and mono interval badge.",
      },
      {
        category: "Improved",
        text: "Added explicit Settings trigger action to manage public service URLs and probe parameters.",
      },
    ],
  },
  {
    version: "1.0.6",
    releaseDate: "2026-11-09",
    title: "Agenda Sync, Copy Agenda & System Health",
    badge: "Update",
    items: [
      {
        category: "Added",
        text: "Unified Agenda & Breakout Sessions synchronization with Bevy API live sessions.",
      },
      {
        category: "Added",
        text: "Interactive Copy Agenda Dialog to duplicate schedules across stages and dates.",
      },
      {
        category: "Added",
        text: "System Health Dashboard (/dashboard/health) with live Docker container metrics, logs, and 1-click PostgreSQL backup.",
      },
      {
        category: "Added",
        text: "Event Tags Input and rich Google Maps pinpoint picker for venue addresses.",
      },
      {
        category: "Improved",
        text: "Short link button generation for event URLs with instant click-to-copy.",
      },
      {
        category: "Improved",
        text: "Expanded date and time pickers with intuitive wheel and keyboard selection.",
      },
    ],
  },
  {
    version: "1.0.5",
    releaseDate: "2026-11-08",
    title: "Events Directory Search & Ticket Badges",
    badge: "Update",
    items: [
      {
        category: "Added",
        text: "Instant search and find features on the public events directory page (/events).",
      },
      {
        category: "Added",
        text: "Dynamic my-events email link interpolation with live attendee authentication context.",
      },
      {
        category: "Fixed",
        text: "Prevented ticket tier badge text from clipping and overflow on smaller cards.",
      },
      {
        category: "Fixed",
        text: "Ensured consistent ticket status badges across member event views.",
      },
    ],
  },
  {
    version: "1.0.4",
    releaseDate: "2026-11-07",
    title: "Voucher Cleanup & Event Hyperlinks",
    badge: "Update",
    items: [
      {
        category: "Added",
        text: "Automatic bundle voucher cleanup upon registration cancellation, deleting unredeemed friend vouchers.",
      },
      {
        category: "Added",
        text: "Pre-filled Bevy highlight video URL and enabled opening recap video in a new tab.",
      },
      {
        category: "Fixed",
        text: "Enforced styled blue hyperlinks and target='_blank' on public event description content.",
      },
      {
        category: "Fixed",
        text: "Hardened Firestore security rules for partner voucher redemptions and registration records.",
      },
    ],
  },
  {
    version: "1.0.3",
    releaseDate: "2026-11-04",
    title: "Chapter Team Management & Algolia Search",
    badge: "Update",
    items: [
      {
        category: "Added",
        text: "Full-chapter member search powered by Bevy's Algolia index across all chapter members.",
      },
      {
        category: "Added",
        text: "Dedicated Chapter Team Management tab with Add, Edit, and Delete team member dialogs.",
      },
      {
        category: "Added",
        text: "Real-time member sync with Bevy user lookup by email.",
      },
      {
        category: "Improved",
        text: "Display unmasked email addresses for verified organizers and check-in staff.",
      },
      {
        category: "Improved",
        text: "Masked emails in team roster table for attendees and privacy protection.",
      },
    ],
  },
  {
    version: "1.0.2",
    releaseDate: "2026-11-03",
    title: "Breakout Sessions & Delivery Counters",
    badge: "Update",
    items: [
      {
        category: "Added",
        text: "Merchandise delivery counters in event header and tabs (<total> Merchandise Delivery (<pending> pending)).",
      },
      {
        category: "Added",
        text: "Loading shimmer skeletons for breakout session registrant rosters.",
      },
      {
        category: "Added",
        text: "WhatsApp direct message and quick copy actions to breakout session attendee rosters.",
      },
      {
        category: "Added",
        text: "Preserved breakout session states during agenda edits and saves.",
      },
      {
        category: "Fixed",
        text: "Replaced nested scroll areas with native scroll containers to fix link truncation in links manager.",
      },
      {
        category: "Fixed",
        text: "Expanded bulk link action dialog sizing to prevent modal clipping.",
      },
      {
        category: "Fixed",
        text: "Excluded static partner fields from dynamic sponsorship tier parsing.",
      },
    ],
  },
  {
    version: "1.0.1",
    releaseDate: "2026-11-03",
    title: "Fulfillment Timeline & Recording Links",
    badge: "Update",
    items: [
      {
        category: "Added",
        text: "Configurable merchandise fulfillment and production timelines (lead time & courier shipping weeks).",
      },
      {
        category: "Added",
        text: "Attendee fulfillment announcement notes on registration and order dialogs.",
      },
      {
        category: "Added",
        text: "Automatic virtual stream button transition to 'View Recording' when event concludes.",
      },
      {
        category: "Added",
        text: "Excluded test and hidden events from public and member event listings.",
      },
      {
        category: "Fixed",
        text: "Handled Bevy pagination using pagination.next_page URL parameter.",
      },
      {
        category: "Fixed",
        text: "Adjusted event detail header counters to full width with drop percentage positioning.",
      },
    ],
  },
  {
    version: "1.0.0",
    releaseDate: "2026-11-02",
    title: "Maps Delivery, Variant Exchange & Printers",
    badge: "Major",
    items: [
      {
        category: "Added",
        text: "Google Maps interactive pinpointing and direct location link for merchandise delivery addresses.",
      },
      {
        category: "Added",
        text: "Merchandise variant exchange support on on-the-spot attendee item collection.",
      },
      {
        category: "Added",
        text: "Refund and delivery flows for uncollected merchandise post-event.",
      },
      {
        category: "Added",
        text: "Label Station and thermal printer setup configuration with local worker download guidance.",
      },
      {
        category: "Added",
        text: "Main Event default session selection and distinctive Bevy RSVP tags.",
      },
      {
        category: "Improved",
        text: "Moved merchandise delivery fee configuration into an organizer modal dialog.",
      },
      {
        category: "Improved",
        text: "Added entropy and deduplication for fallback attendee merchandise status logs.",
      },
    ],
  },
];

export const CURRENT_APP_VERSION = CHANGELOG_RELEASES[0]?.version ?? "1.0.5";
export const FIRST_SEEN_CUTOFF_DATE = "2026-11-02";
export const LAST_SEEN_VERSION_STORAGE_KEY = "gdg_last_seen_app_version";

/**
 * Compare two semantic versions (e.g., "1.0.3" and "1.0.5").
 * Returns:
 *  - negative if v1 < v2
 *  - 0 if v1 === v2
 *  - positive if v1 > v2
 */
export function compareSemver(v1: string, v2: string): number {
  const cleanV1 = v1.replace(/^v/, "").trim();
  const cleanV2 = v2.replace(/^v/, "").trim();

  const parts1 = cleanV1.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const parts2 = cleanV2.split(".").map((n) => Number.parseInt(n, 10) || 0);

  const length = Math.max(parts1.length, parts2.length);
  for (let i = 0; i < length; i++) {
    const p1 = parts1[i] ?? 0;
    const p2 = parts2[i] ?? 0;
    if (p1 !== p2) {
      return p1 - p2;
    }
  }
  return 0;
}

/**
 * Filter changelog releases:
 * - If lastSeenVersion is null or empty (first time opening):
 *   Return all releases from FIRST_SEEN_CUTOFF_DATE onwards.
 * - If lastSeenVersion is provided:
 *   Return releases where version > lastSeenVersion (up to latest).
 */
export function getChangelogDiff(lastSeenVersion: string | null): ChangelogRelease[] {
  if (!lastSeenVersion) {
    return CHANGELOG_RELEASES.filter((r) => r.releaseDate >= FIRST_SEEN_CUTOFF_DATE);
  }

  return CHANGELOG_RELEASES.filter((r) => compareSemver(r.version, lastSeenVersion) > 0);
}
