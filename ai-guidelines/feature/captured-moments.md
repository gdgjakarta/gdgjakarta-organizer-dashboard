# Captured Moments Feature

Homepage activity photo gallery (`/#captured-moments`) and Organizer CMS (`/dashboard/captured-moments`) for showcasing GDG Jakarta community activities.

## Data Model & Storage

- **Firestore Document**: `content_settings/captured_moments`
  - Publicly readable (`allow read: if true;`), writable by `hasTeamAccess() || isOrganizer()` validated via `isValidCapturedMomentsSettings(data)` in `firestore.rules`.
  - Schema (`CapturedMomentsContent` in `src/lib/content/types.ts`):
    - `enabled: boolean` — toggles section visibility on the homepage.
    - `badge: string` (`<= 120` chars)
    - `title: string` (`<= 200` chars)
    - `description: string` (`<= 1000` chars)
    - `photos: CapturedMomentPhoto[]` (`<= 40` items) — `{ id, title, caption?, eventName?, imageUrl, storageKey?, order? }`
- **Cloudflare R2 Prefix**: `community-dashboard/captured-moments` via `POST /api/media/upload`.
- **Client Hook**: `useCapturedMomentsContent()` in `src/lib/content/hooks.ts` (cache key `gdg_captured_moments_content_cache`, revalidates `/` and `/dashboard/captured-moments`).

## Routes & Components

- **CMS Route**: `src/app/(main)/dashboard/captured-moments/` (`page.tsx`, `loading.tsx`, `_components/captured-moments-dashboard.tsx`).
  - Guarded by `EXECUTIVE_ORGANIZER_ONLY_PREFIXES` in `src/middleware.ts` and listed under `Content Management` in `src/navigation/sidebar/sidebar-items.ts`.
  - Supports drag-and-drop multi-file R2 uploads, URL entry, 1-click **Import from Docs Guideline** (`useDocumentationGuidelineContent().content.examplePhotos`), **Auto-Curate from Google Drive** (`drive-auto-curate-dialog.tsx`), ordering controls, and `FloatingSaveBar` + `UnsavedChangesDialog`.

## Auto-Curate from Google Drive (Gemini 3.5 Flash Lite)

- **Drive Access (`drive.file` compliant)**: Uses the existing `drive.file` OAuth scope + Google Picker (`pickDriveFolder`, `pickDriveImageFiles` in `src/lib/google-drive/picker.ts`) and `src/lib/google-drive/drive-images.ts`.
  - Directly lists images from shared ("Anyone with the link") folders and auto-detects a `Best Photos` subfolder if the root folder contains only subfolders.
  - For private folders, prompts 1-click **Select Photos in Google Picker** (`multiselect: true`, opened directly inside the selected folder when available).
- **AI Curation (`src/server/captured-moments-ai-actions.ts`)**: `curateCapturedMomentsAction` (Executive-Organizer-only) sends up to 24 client-downscaled `512px` JPEG thumbnails to `gemini-3.5-flash-lite` to rank the sharpest, most varied `4:3` community shots and generate titles, lightbox captions, and curator reasons.
- **R2 Upload**: Selected photos are downscaled client-side to `1600px` web-optimized JPEGs and uploaded via `POST /api/media/upload` to `community-dashboard/captured-moments`.
- **Public Homepage Section**: `src/app/(external)/_components/captured-moments-section.tsx`, mounted directly below `FeaturedEventsSection` in `src/app/(external)/page.tsx`.
  - Renders shimmer `<Skeleton />` strip while loading; renders `null` when disabled or empty.
  - Full-width horizontal snap-scrolling `4:3` strip (`snap-x snap-mandatory`), grayscale by default transitioning to full color + subtle zoom on hover/focus, and a keyboard-navigable Lightbox `Dialog` (`ArrowLeft`/`ArrowRight`).
