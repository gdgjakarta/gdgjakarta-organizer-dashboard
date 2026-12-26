# Live Agenda Feature Guide

A real-time, per-event public live agenda board for **GDG Jakarta** (**Google Developer Group Jakarta**) venue TV screens, backed by Firestore (`event_live_agenda/{eventId}` + `events/{eventId}`) and managed from the organizer dashboard's **Live Agenda** (`#live-agenda`) tab.

Public boards live under the `(external)` layout (showing the public header/footer until toggled into fullscreen) and require no sign-in.

---

## Routes

### Canonical Per-Event Board — `/events/[eventId]/live-agenda`
- Server Component (`force-dynamic`) that loads combined Bevy + Firestore event data, unified stages, normalized `event_live_agenda/{eventId}` config, and fallback defaults via `loadEventLiveAgendaContext(eventId)`.
- Returns `notFound()` when neither Bevy nor Firestore has the event.
- Uses zero hardcoded DevFest defaults: empty/missing branding falls back cleanly to the **Google Developer Group Jakarta** wordmark, event title, and the selected theme preset's Tailwind gradient.
- Renders a layout-matched 3-column shimmer `<Skeleton />` loader (`loading.tsx`, `aria-busy="true"`).
- Note: Do not add public board buttons to `/events/[eventId]` or Member My Events unless explicitly requested; boards are opened from the organizer dashboard and smart resolver.

### Smart Resolver — `/events/live-agenda`
- `?eventId=<id>` (sanitized: rejects `/`, `\`, `..`, whitespace, control chars, `> 128` chars): redirects to `/events/[eventId]/live-agenda`.
- No query param: calls `resolveNearestLiveEventIds()` to find running/upcoming published Bevy events (`endDay >= today` in `Asia/Jakarta`) sharing the nearest `startDay`.
  - **1 match**: redirects to `/events/[eventId]/live-agenda`.
  - **2+ matches (parallel multi-event mode)**: combines stages across events, joins unique event titles with `" & "`, omits `eventId` on `LiveAgendaView` (disabling single-event `onSnapshot` listeners), scopes `config.stage_overrides`, `config.stage_controls`, and `config.global_offset_minutes` strictly to `config.event_id` to prevent `stageKey` collisions, and renders quick links to each event's dedicated `/events/[eventId]/live-agenda` board.
  - **0 matches (empty state)**: renders a clean **GDG Jakarta** board with zero stages and `"No agenda scheduled"`.
- Uses the same 3-column shimmer `<Skeleton />` loader (`loading.tsx`).

---

## Real-Time Sync

When viewing a single event (`/events/[eventId]/live-agenda`), `LiveAgendaView` dynamically imports `@/lib/firestore/client` and subscribes to two Firestore documents via `onSnapshot`:

1. **`event_live_agenda/{eventId}`** (`subscribeEventLiveAgenda`):
   - Streams theme preset, image/link overrides, display toggles, stage overrides, global/per-stage minute offsets, pin/pause controls, and the live announcement banner.
   - Emits `null` when the doc does not exist yet; normalized via `normalizeEventLiveAgendaConfig(null, eventId)`.
2. **`events/{eventId}`** (`subscribeFirestoreEventDoc`):
   - Rebuilds live stages via `buildLiveAgendaStages` when `agenda` or `sessions` are present, preserving richer Bevy-sourced items when Firestore only holds bare `session-item-*` shells.
   - Updates `eventName`, `venueMapUrl`, `venueMapCaption`, and `fullAgendaUrl` defaults (keeping existing Bevy-sourced `venueMapUrl` when Firestore omits it).

The dashboard `LiveAgendaTab` also subscribes via `subscribeEventLiveAgenda`, guarding slow initial server action responses with `hasRealtimeSnapshotRef` so fresher `onSnapshot` updates are never overwritten. Both listeners degrade gracefully on error with `console.warn` / `"Manual Sync"` badge.

---

## Split RBAC

| Surface / Action | Team (`hasTeamAccess()` / `isAuthorizedOrganizerSession()`) | Executive Organizer (`isStrictOrganizer()` / `isAuthorizedExecutiveOrganizerSession()`) | Public (`get` only) |
| --- | --- | --- | --- |
| `event_live_agenda/{eventId}` `get` | Yes | Yes | Yes (venue TV `onSnapshot`) |
| `event_live_agenda/{eventId}` `list` | Yes | Yes | No |
| `event_live_agenda/{eventId}` `create` | Runtime fields + `event_id` only, when `events/{eventId}` exists | Full schema (including Bevy-only events) | No |
| `event_live_agenda/{eventId}` `update` | Runtime `affectedKeys` only (`global_offset_minutes`, `stage_controls`, `announcement`, `updated_at`, `updated_by_name`) | Full schema; immutable `event_id` | No |
| `event_live_agenda/{eventId}` `delete` | No | Yes | No |
| `getEventLiveAgendaConfigAction` | Yes | Yes | No |
| `updateLiveAgendaRuntimeAction` | Yes (strict runtime-only key allowlist; drops config keys) | Yes | No |
| `resetLiveAgendaRuntimeAction` | Yes | Yes | No |
| `saveLiveAgendaConfigAction` | No | Yes (strict URL/enum/bounds validation) | No |
| `POST /api/media/upload` (R2 assets) | No | Yes | No |
| Dashboard `#live-agenda` → **Run-of-Show Controls** | Read/write | Read/write | N/A |
| Dashboard `#live-agenda` → **Board & Track Settings** | Read-only (amber `<Alert />`) | Read/write (`FloatingSaveBar` + `UnsavedChangesDialog`) | N/A |

All server actions validate `eventId` (rejecting `/`, `\`, `..`, whitespace, control chars, `> 128` chars), stamp `event_id`, `updated_at`, and `updated_by_name`, replace top-level nested maps (`stage_controls`, `stage_overrides`, `announcement`) cleanly via `patchFirestoreDocDetailed` `updateMask`, reject prototype-pollution keys (`__proto__`, `constructor`, `prototype`), and revalidate `/events/${eventId}/live-agenda` and `/events/live-agenda`.

---

## Runtime Controls (Run-of-Show Panel)

Changes push immediately via `updateLiveAgendaRuntimeAction` / `resetLiveAgendaRuntimeAction`:

- **Live Announcement Banner**: enable/disable toggle, tone (`info`, `warning`, `urgent`), message (`<= 240` chars, required when `enabled === true` to match `firestore.rules` `isValidLiveAgendaAnnouncement`), **Broadcast** and **Clear** actions. Rendered with `role="status"` (`polite`) for info/warning and `role="alert"` (`assertive`) for urgent.
- **Global Schedule Offset**: integer minutes clamped to `[-180, 180]` (quick nudges `-15m`, `-10m`, `-5m`, `On Time`, `+5m`, `+10m`, `+15m`, `+30m`). Combined with per-stage offsets (`clampOffsetMinutes(global + stage)`).
- **Per-Stage Live Controls**:
  - **Auto**: clock-driven highlight using `resolveStageLiveState` with shifted time windows (`formatShiftedTimeRange`).
  - **Pin Session**: locks a stage to any agenda item (timed or untimed, works before/during/after event day for dry runs) with `<Select>`, **Prev** / **Next** steppers, and **Pin Current** / **Pin Next** shortcuts from Auto mode.
  - **Pause / Hold**: displays a custom hold message (`<= 240` chars; default `"Session temporarily paused"`) plus optional `Up next` preview.
  - **Per-Stage Offset**: `-10m`, `-5m`, `0m`, `+5m`, `+10m`, `+15m` showing both stage and combined effective offset.
  - Returning a stage to `auto` + `0m` with no pin/pause message removes its key from the merged `stage_controls` payload so no stale keys remain.
- **Reset All Live Overrides**: `AlertDialog` confirmation (`variant="destructive"`) calling `resetLiveAgendaRuntimeAction` to reset `global_offset_minutes: 0`, `stage_controls: {}`, and `announcement: null`.

---

## Board Customization (Board & Track Settings)

Executive Organizers edit board settings inside `BoardConfigPanel` using `FloatingSaveBar`, `UnsavedChangesDialog`, and `useUnsavedChanges` (draft state stays isolated from unrelated live runtime ticks and raises an external-change conflict `<Alert />` if another organizer edits config keys while dirty):

- **Theme Presets** (`LIVE_AGENDA_THEME_PRESETS`, named Tailwind palette classes only — zero arbitrary hex/RGB/HSL/OKLCH values):
  - `emerald` (default)
  - `google-blue`
  - `slate`
  - `amber`
  - `devfest` (includes optional default `LIVE_AGENDA_BACKGROUND_URL` and `LIVE_AGENDA_LOGO_URL` artwork on `assets.gdgjakarta.org/devfest/`)
- **R2 Asset Uploads**: background image, header logo, and venue map override support direct HTTPS URLs or upload to Cloudflare R2 via `POST /api/media/upload` under prefix `community-dashboard/live-agenda/${eventId}` (client-side image type and 10 MB size checks). Dynamic images render via plain `<img>` elements (no CSS `url(...)` injection and no `next/image` host restrictions).
- **Display Toggles**: `show_speakers`, `show_up_next`, `show_stage_location`.
- **Side Columns & Link Overrides** (all URLs validated with `isSafePublicHttpUrl`, `http:`/`https:` only, max 2000 chars; blank inherits defaults):
  - **Venue Map**: `show_venue_map`, `venue_map_url` (inherits `events.venue_map_url` / `venue.venue_map_url` / Bevy `venue_map_url`), `venue_map_caption` (`<= 240`, inherits venue name + city). Hides and collapses the grid automatically on missing or failed image load.
  - **Feedback QR**: `show_feedback`, `feedback_url` (inherits `event_feedback_configs/{eventId}.attendee.short_url` or `https://gdgjakarta.com/events/${eventId}/feedback`), `feedback_title` (`<= 120`), `feedback_subtitle` (`<= 240`). Rendered offline with `generateQrSvgDataUrl`; unencodable URLs (above QR Version 5 capacity) collapse the column cleanly. Preset `qrTextClass` tokens map to WCAG-AA shades on the white QR card.
  - **Full Agenda Link**: `full_agenda_url` (inherits `events.live_short_url` or `https://gdgjakarta.com/events/${eventId}#agenda`).
  - Adaptive desktop grid: `lg:grid-cols-3` (both side columns visible), `lg:grid-cols-2` (one side column), or centered `max-w-2xl grid-cols-1` (center column only). Mobile DOM order always puts time + stages first.
- **Stage Overrides** (`stage_overrides`, max 30 keys): reorder columns (`order`), hide/show (`hidden`), custom `display_name` (`<= 120`), and room `location` override (`<= 160`). Applied consistently on both public screens and Run-of-Show via `applyStageOverrides`.

---

## Dashboard Entry Points

- **`#live-agenda` Tab** (`event-detail-tabs.tsx` → `LiveAgendaTab`): visible to all `hasTeamAccess()` members right beside **Breakout Session**. Shows the canonical `https://gdgjakarta.com/events/${eventId}/live-agenda` URL, live sync badge (`Live Connected` / `Connecting` / `Manual Sync`), `Copy Link`, `Open Live Board`, last-updated metadata, and sub-tabs (**Run-of-Show Controls** / **Board & Track Settings** with `forceMount` so unsaved drafts survive sub-tab switches).
- **Header Quick Action** (`event-detail-header.tsx`): `hasTeamAccess()` button opening `/events/[eventId]/live-agenda` in a new tab, plus **Open Live Agenda** and **Copy Live Agenda Link** items inside **Preview & Share**.

---

## Key Files

- `src/lib/events/live-agenda-types.ts`: shared runtime-free types (`EventLiveAgendaConfig`, `LiveAgendaRuntimePatch`, `LiveAgendaConfigPatch`, `LiveAgendaStage`, `ResolvedStageLiveState`, `ResolvedLiveAgendaEventContext`, etc.).
- `src/lib/events/live-agenda.ts`: pure helpers, constants, `LIVE_AGENDA_THEME_PRESETS`, `clampOffsetMinutes`, `isSafePublicHttpUrl`, `formatMinutesAsClock`, `formatShiftedTimeRange`, `formatOffsetLabel`, `normalizeEventLiveAgendaConfig`, `applyStageOverrides`, `buildLiveAgendaStages`, `parseTimeLabel`, `getMinutesInTimeZone`, `getDateKeyInTimeZone`, `getEventPhase`, `getStageHighlight`, and `resolveStageLiveState`.
- `src/lib/events/live-agenda-server.ts`: server-only loaders (`loadEventLiveAgendaContext`, `resolveNearestLiveEventIds`). Do not import in `"use client"` files.
- `src/server/live-agenda-actions.ts`: `"use server"` actions (`getEventLiveAgendaConfigAction`, `updateLiveAgendaRuntimeAction`, `resetLiveAgendaRuntimeAction`, `saveLiveAgendaConfigAction`).
- `src/lib/firestore/client.ts`: `subscribeEventLiveAgenda` real-time listener.
- `src/server/bevy-actions.ts`: revalidates `/events/${eventId}/live-agenda` and `/events/live-agenda` when `payload.agenda !== undefined`.
- `firestore.rules`: `match /event_live_agenda/{eventId}` and validators (`isValidLiveAgendaEventId`, `isValidLiveAgendaAnnouncement`, `isValidLiveAgendaRuntimeFields`, `isValidEventLiveAgendaDoc`, `optBool`, `optHttpUrlOrEmpty`).
- `src/app/(external)/events/[eventId]/live-agenda/{page.tsx,loading.tsx}`: canonical per-event board route.
- `src/app/(external)/events/live-agenda/{page.tsx,loading.tsx}`: smart resolver and shared 3-column shimmer loader.
- `src/app/(external)/events/live-agenda/_components/{live-agenda-view,current-time-column,venue-map-column,feedback-column}.tsx`: public board UI components.
- `src/app/(main)/dashboard/events/[eventId]/_components/live-agenda-tab.tsx`: organizer Live Agenda tab shell.
- `src/app/(main)/dashboard/events/[eventId]/_components/live-agenda/{run-of-show-panel,board-config-panel}.tsx`: Run-of-Show runtime controls and Executive-Organizer customization panels.
- `src/app/(main)/dashboard/events/[eventId]/_components/{event-detail-tabs,event-detail-header}.tsx`: `#live-agenda` tab wiring and header quick actions.

---

## `parseTimeLabel` Reuse & Time Parsing Rules

- `parseTimeLabel(label: string): { start: number; end: number | null } | null` in `src/lib/events/live-agenda.ts` is **shared with CFP scheduling validation** (`src/lib/cfp/validation.ts` — Zod time-range refinement and `findAgendaSlotConflicts`). Keep its signature and return shape strictly backward-compatible.
- Accepts `"09:05 WIB"`, `"08:15 - 12:00"`, `"9:00 AM – 10:30 AM"`; shifts `WITA` (`-60m`) and `WIT` (`-120m`) into `Asia/Jakarta` (`WIB`).
- Missing end times run until the next item's start time, or `+60m` for the last item.
- `buildLiveAgendaStages` keeps unified groups that have items **or** a parseable breakout-session `timeRange` (synthesizing `session-item-${group.id}` when no child items exist), extracts `speakers` (with single-speaker fallback), and resolves `location` (falling back to `defaultSessionLocation` for single-session events).
- On event days (`startDay`..`endDay`, WIB), `resolveStageLiveState` shifts windows by `effectiveOffsetMinutes` (positive = running behind, negative = running early). Before the event day, Auto mode shows the first item as `Up next`; after it, Auto mode shows the last item as `Finished`. `Pinned` mode works on any date for dry runs.
