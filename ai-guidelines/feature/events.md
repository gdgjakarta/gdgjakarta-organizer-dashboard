# Events Feature

This guide outlines event management, Bevy-to-Firestore synchronization, event registration workflows, and live attendance metrics in the **GDG Jakarta Organizer Dashboard**.

---

## 1. Overview & Dual-Persona Capabilities

The Events feature serves both community members and chapter organizers:

- **Admin / Organizer**:
  - Create new events directly on Bevy with external registration link (`event_type: 40`, default `custom_tickets_url: https://gdgjakarta.com/events/{eventId}`).
  - Automatically synchronize Bevy's `custom_tickets_url` to Short.io short links when generating or changing event short links.
  - View all past, live, and upcoming chapter events.
  - Trigger one-click synchronization from Bevy API into Firestore.
  - Configure registration requirements (e.g. toggle `requires_approval`).
  - Attach custom registration questions (`custom_questions: CustomQuestion[]`).
  - Monitor real-time check-in and RSVP progress bars.
  - Select an active event for live on-site scanner operations.

- **Member / User**:
  - Browse published GDG Jakarta events with rich details, venue maps, and schedules (hidden `is_hidden` and test `is_test` events are excluded from public `/events`, homepage `/`, and `/dashboard/member` listings, while remaining accessible via direct `/events/[eventId]` link and in the Organizer Dashboard).
  - Filter events by type (In-Person, Virtual, Hybrid) and category (Workshop, Study Jam, etc.).
  - Register directly for events with modal questionnaires (`EventRegistrationModal`).
  - Track personal registration approval status (`pending`, `approved`, `waitlisted`).

---

## 2. Architecture & Data Flow

```
Bevy Platform (GET /chapter/{id}/event/)
                  │
                  ▼
         src/server/bevy-actions.ts
                  │
                  ▼
    src/lib/firestore/sync-service.ts
    (Merges upstream events into Firestore `events` collection)
                  │
                  ▼
         Firestore Client (`events`)
                  │
        ┌─────────┴─────────┐
        ▼                   ▼
Organizer Dashboard   Member Event Hub & Modal
(/dashboard/events)   (/events & EventRegistrationModal)
```

---

## 3. Key Components & Files

1. **Pages & Routes**:
   - `src/app/(main)/dashboard/events/page.tsx`: Organizer events table and card view.
   - `src/app/(external)/events/page.tsx`: Public / Member event catalog.
   - `src/components/calendar/event-calendar-views.tsx`: Interactive monthly/weekly event calendar.

2. **Components**:
   - `src/components/event-registration-modal.tsx`: Interactive modal for member registration, handling ticket selection and dynamic custom questions.
   - `src/app/(main)/dashboard/events/_components/`:
     - `events-table.tsx`: Sortable data table with status badges and attendee counters.
     - `event-sync-button.tsx`: Triggers `triggerEventsSyncAction()`.
     - `event-card.tsx`: Visual preview card with banner, date pill, and actions.

3. **Data & Server Actions**:
   - `src/server/bevy-actions.ts`: `fetchBevyChapterEventsAction(pageSize, page)`.
   - `src/lib/firestore/actions.ts`:
     - `triggerEventsSyncAction()`
     - `registerForEventAction(registration)`
     - `checkEventRegistrationAction(eventId, memberId, email)`
   - `src/lib/firestore/client.ts`: `getFirestoreEvents()`, `getFirestoreEventById()`, `saveFirestoreEvent()`.

---

## 4. Custom Questions Schema

Organizers can attach custom questionnaire schemas to events stored in Firestore:

```typescript
export interface CustomQuestion {
  id: string;
  label: string;
  type: "text" | "textarea" | "select" | "checkbox";
  options?: string[];
  required: boolean;
  placeholder?: string;
}
```

When a member registers, their answers are validated and stored in the `event_registrations.answers` document object.

---

## 5. Secret Late-Submission Invite Link

Organizers and Core Team (`isAuthorizedOrganizerSession()` / `isOrganizer()` in `firestore.rules`) can generate, copy, rotate, or revoke a secret late-registration link (`https://gdgjakarta.com/events/{eventId}?invite={token}`) from the **Registration Form** tab (`RegistrationLateInviteCard`):

- **Private Storage**: Plaintext `late_invite_token` lives in `event_registration_private/{eventId}` (never readable publicly).
- **Public Hash**: `events/{eventId}.registration_late_invite_token_hash` stores a domain-separated HMAC-SHA256 (`reg:{eventId}` scope via `src/lib/cfp/token-crypto.ts`), stripped from public RSC props and client `saveFirestoreEvent` merges.
- **Bypass Scope**: `getRegistrationWindowStatus(event, { hasValidLateInvite })` unlocks `Draft`, `Upcoming`, `Closed`, and `Ended` registration windows while still enforcing `Completed` events and ticket capacity/waitlist limits.
- **Submission Verification & Audit**: `EventRegistrationModal` calls `verifyRegistrationLateInviteAction` right before submit so rotated/revoked links fail closed, and tags the registration with `late_invite_used: true` (shown as a `Late Invite` badge in `registrants-tab.tsx`).

---

## 6. Automated Event Shared Drive Workspace

When creating an event in `CreateEventDialog`, organizers can automatically provision the event's Shared Drive folder structure and copy the Event Trix spreadsheet template.

- **Drive Service (`src/lib/google-drive/event-workspace.ts`)**: Cloudflare Workers-compatible pure `fetch` Drive v3 client reusing `getServiceAccountAccessToken` / `isServiceAccountConfigured` (`GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON` with fallback to `FIREBASE_SERVICE_ACCOUNT_JSON`). Every Drive API call passes `supportsAllDrives=true` (and listings also pass `includeItemsFromAllDrives=true`).
  - Creates the event root folder inside the selected program folder (under `GOOGLE_DRIVE_EVENTS_ROOT_FOLDER_ID` or default `1oVQvrA-rRAphHPN1P07a-Awr2HpZmNVf`).
  - Creates 6 top-level subfolders (`Documentationship`, `Designship`, `Sponsorship`, `Registrationship`, `Speakership`, `Post-Event`) and 4 `Documentationship` subfolders (`Best Photos`, `Video Highlight`, `CAM [Photographer Name 1]`, `CAM [Photographer Name 2]`).
  - Copies `GOOGLE_DRIVE_EVENT_TRIX_TEMPLATE_ID` (default `1YA15SzFzkR9Iu47w_pmuT-wMAu5mYmK9uNadcO87m7E`) into the event root folder and shares `Documentationship` as `anyone:reader` (non-fatal warning on failure).
- **Server Actions (`src/server/event-drive-actions.ts`)**: `listEventProgramFoldersAction`, `suggestEventDriveNamesAction` (Gemini naming matched against sibling folders + sample Trix names, with deterministic `buildFallbackDriveNames` fallback), and `provisionEventDriveWorkspaceAction` (patches `events/{eventId}.drive_workspace` + `photo_album_url`, and `event_reports/{eventId}` `drive_folder_url` / `best_photos_folder_url` / `best_photos`). All three are guarded by `isAuthorizedOrganizerSession()`.
- **Firestore Persistence**: `EventDriveWorkspace` type in `src/lib/firestore/types.ts`, `"drive_workspace"` allowlisted in `ALLOWED_EVENT_DOC_KEYS` (`src/lib/firestore/client.ts`), and preserved during SSR + live subscription merges in `events/[eventId]/page.tsx` and `event-detail-tabs.tsx`.
- **UI**: `EventDriveSetupSection` (`src/app/(main)/dashboard/events/_components/event-drive-setup-section.tsx`) uses `<Skeleton />` shimmer loading, debounced AI name generation with manual-edit locks, **Regenerate with AI**, and a folder tree preview. `CreateEventDialog` defaults workspace creation to `true`, auto-disables when `isTest` toggles `true` (overridable), and treats Drive provisioning failures as non-fatal warnings after Bevy event creation. `EventDetailHeader` surfaces quick-open **Event Drive** (`root_folder_url`) and **Event Trix** (`trix_file_url`) buttons inside the **Workspace** dropdown when present.

---

## 7. Event Details Sidebar Navigation & Consolidated Header

Event detail management (`/dashboard/events/[eventId]`) keeps the standard dashboard sidebar (`NavMain`) visible and nests event tabs directly under the **Events** item, paired with a consolidated 3-row header:

- **Tab Registry & Legacy Hash Compatibility (`src/app/(main)/dashboard/events/[eventId]/_components/event-tab-registry.ts`)**: Defines all 24 event tabs (including Live Agenda) in 5 workflow groups (`Attendees & Ops`, `Program & Content`, `Registration & Tickets`, `Merch & Commerce`, `Comms & Post-Event`) with `TAB_TO_HASH` / `HASH_TO_TAB` preserving legacy hashes (`#custom-form`, `#badge-printer`, `#event-report`, `#merchandise`, `#payment-gateway`, `#highlights-media`, `#email-templates`, etc.).
- **Zustand Bridge (`src/stores/event-sidebar-store.ts`)**: `EventDetailTabs` publishes RBAC-filtered groups, active tab, live count/warning badges, and tab-selection callback into `useEventSidebarStore`. `clearEventSidebar(eventId)` only clears when `state.eventId === eventId` to prevent unmount races from clobbering a newly mounted event.
- **Nested Event Navigation (`src/app/(main)/dashboard/_components/sidebar/event-nav.tsx` & `nav-main.tsx`)**: Inside `NavMain`, when pathname matches `/dashboard/events/[eventId]`, the **Events** item becomes collapsible and renders `EventNavSubmenu` (or `EventNavCollapsedDropdown` when desktop-collapsed) with the event title, live tab filter input, grouped tabs with badges, and `<Skeleton />` shimmer rows when `eventId !== routeEventId || groups.length === 0`. Clicking **Events** navigates back to `/dashboard/events`, while the chevron toggles the nested submenu. Each trigger retains `id="tab-trigger-<id>"` and `data-value="<id>"` for legacy DOM queries.
- **Option 1 Event Header (`event-detail-header.tsx` & `loading.tsx`)**:
  1. **Row 1**: Breadcrumb, searchable Event Switcher (`Popover` + `Command` with `<Shimmer />` loading rows), and 5 consolidated actions (`Edit`, `Sync`, `Share & Links` `Popover` wrapping `EventShortLinkButton` & `EventFeedbackLinkButton`, `Workspace` `DropdownMenu` for Google Drive/Trix & DOKU portals, and `Manage in Bevy`).
  2. **Row 2**: Event Hero Card displaying status/audience/curation badges, title, date/venue metadata, and a compact **Live Attendance** progress bar card.
  3. **Row 3**: 4-column clickable KPI strip (Total Registrants, Checked In & Drop Rate, Merchandise Delivery, Refund Requests) that switches tabs via `gdg:switch-tab` (with organizer gating on Delivery & Refunds).
  4. **Loading State (`loading.tsx`)**: Layout-matched `<Skeleton />` shimmer for all 3 header rows and full-width tab content card.
