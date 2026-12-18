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
  - Supports drag-and-drop multi-file R2 uploads, URL entry, 1-click **Import from Docs Guideline** (`useDocumentationGuidelineContent().content.examplePhotos`), ordering controls, and `FloatingSaveBar` + `UnsavedChangesDialog`.
- **Public Homepage Section**: `src/app/(external)/_components/captured-moments-section.tsx`, mounted directly below `FeaturedEventsSection` in `src/app/(external)/page.tsx`.
  - Renders shimmer `<Skeleton />` strip while loading; renders `null` when disabled or empty.
  - Full-width horizontal snap-scrolling `4:3` strip (`snap-x snap-mandatory`), grayscale by default transitioning to full color + subtle zoom on hover/focus, and a keyboard-navigable Lightbox `Dialog` (`ArrowLeft`/`ArrowRight`).
