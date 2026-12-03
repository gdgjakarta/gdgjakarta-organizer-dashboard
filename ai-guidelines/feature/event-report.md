# Event Report Builder & Google Docs Generator

## Overview
The **Event Report** tab inside `/dashboard/events/[eventId]` enables **Executive Organizers** (`GDG Organizer` / `Googler` / `Co-Organizer`) to compile official post-event reports matching the GDG Event Report template, save private drafts in Firestore (`event_reports/{eventId}`), copy AI prompts for narrative highlights, and generate formatted Google Docs directly in Google Drive.

## Architecture & Security
- **Access Control**:
  - UI tab in `src/app/(main)/dashboard/events/[eventId]/_components/event-detail-tabs.tsx` is gated by `isOrganizer` (`isExecutiveOrganizer`).
  - Server actions in `src/server/event-report-actions.ts` (`getEventReportAction`, `saveEventReportAction`) fail closed via `isAuthorizedExecutiveOrganizerSession()`.
  - Firestore collection `event_reports/{eventId}` is restricted to `allow read, write: if isOrganizer();` in `firestore.rules` so internal survey URLs, draft notes, and generated Doc links are never exposed on the public `events/{eventId}` document.
- **Auto-Computed Metrics (`src/lib/events/event-report.ts`)**:
  - `#Inperson Attendees`, `#Female Attendees`, and `#ProDev Attendees` (enterprise, startup, freelancer personas) are derived strictly from **checked-in** registrations (`is_checked_in === true || status === "checked_in" || Boolean(checked_in_at)`).
  - `#Speakers`, `#Googler Speakers`, and `#GDE Speakers` are deduplicated across `event_speaker_confirmations` and `event.speakers`.
  - `Products Covered` (24 official Google products across 3 columns + `Others`) are auto-suggested via keyword/alias matching across speaker talks, tags, and agenda items.
- **Direct Google Docs Creation (`src/lib/google-drive/event-report-docs.ts`)**:
  - Uses Firebase `GoogleAuthProvider` OAuth popup with `https://www.googleapis.com/auth/drive` and `https://www.googleapis.com/auth/documents` scopes, cached separately under `gdg_docs_drive_access_token_v1` (50-min TTL).
  - Performs a **2-pass `batchUpdate`**: Pass 1 writes the blue chapter header, event title, metadata, 16-item `Key Event Details` bullet list (highlighting `#Credit Claimed (Filled by CM)` and `#Credit Usage (Filled by CM)` in red), and inserts a `1×4` table; Pass 2 reads back exact server-assigned table cell `startIndex` values and populates `10 Best Photos` + the 4 table columns in strictly descending index order to prevent UTF-16 offset drift.
  - Optionally moves the created Google Doc into a specified Drive Folder ID/URL via `extractDriveFolderId` (`supportsAllDrives=true`).
