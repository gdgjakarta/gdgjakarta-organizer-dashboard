# Attendee Companies Feature

## Overview

Showcases top-tier companies represented by all-time GDG Jakarta event attendees on the public Partnership page (`/partnership#attendee-companies`), managed by Executive Organizers at `/dashboard/attendee-companies`.

## Architecture & Key Files

- **Content Types & Hook**: `src/lib/content/types.ts` (`AttendeeCompaniesContent`, `AttendeeCompanyItem`), `src/lib/content/defaults.ts` (`DEFAULT_ATTENDEE_COMPANIES_CONTENT`), `src/lib/content/hooks.ts` (`useAttendeeCompaniesContent`), `src/lib/firestore/client.ts` (`content_settings/attendee_companies`).
- **Firestore Security Rules**: `firestore.rules` (`isValidAttendeeCompaniesSettings` wired into `isValidContentSettings`, public read, capped at 100 companies).
- **Pure Aggregation & Figma Catalog**:
  - `src/lib/partnership/figma-logo-catalog.ts`: 294 indexed logos from Figma file `xHBF6BLWwv9P0hcqQvvvtp`, with 62 pre-exported clean vector SVGs in `public/logos/figma/*.svg`.
  - `src/lib/partnership/attendee-companies.ts`: `normalizeCompanyKey`, `isJunkCompanyName`, `aggregateAttendeeCompanies`, `matchFigmaLogo`, `searchFigmaLogos`, and SSRF-safe `isSafePublicLogoUrl`.
- **Server Actions (`src/server/attendee-companies-actions.ts`)**: All guarded by `isAuthorizedExecutiveOrganizerSession()`:
  - `fetchAllTimeAttendeeCompaniesAction`: Paginated service-account scan of `event_registrations` aggregating unique attendees per company.
  - `curateTopTierCompaniesWithAiAction`: Gemini AI deduplication & top-tier brand filtering, automatically matching Figma logos first.
  - `findCompanyLogoWithAiAction`: Figma-first lookup, falling back to Gemini + Google Search grounding with server-side `image/*` verification.
  - `importLogoUrlToR2Action` & `exportFigmaNodeToR2Action`: SSRF-safe download & upload to R2 under `community-dashboard/attendee-companies/`.
- **Dashboard CMS (`/dashboard/attendee-companies`)**:
  - Protected in `src/middleware.ts` (`EXECUTIVE_ORGANIZER_ONLY_PREFIXES`) and listed under `Content Management` in `src/navigation/sidebar/sidebar-items.ts`.
  - `attendee-companies-dashboard.tsx`: Global & per-company Show/Hide toggles, AI fetch & curate, batch missing-logo AI finder, reorder/edit/delete, `FloatingSaveBar`, and `UnsavedChangesDialog`.
  - `logo-manager-dialog.tsx`: 4-tab logo manager (Figma Library, Find with AI, Upload/Ctrl+V Paste to R2, Direct Image URL).
- **Public Section (`/partnership`)**: `src/app/(external)/partnership/_components/partnership-attendee-companies.tsx` mounted below `PartnershipDevfest` with shimmer `<Skeleton />` loading and monochrome-to-color hover cards.
