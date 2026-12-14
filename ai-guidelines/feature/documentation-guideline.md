# Documentation Guideline Feature

## Overview
The **Documentation Guideline** feature provides a live-editable CMS for GDG Jakarta Executive Organizers (`/dashboard/documentation-guideline`) and a public, print-friendly vendor brief (`/documentation-guideline`) for photographers and videographers covering Google Developer Group Jakarta events.

## Routes & Key Files
- **Organizer Dashboard**:
  - `src/app/(main)/dashboard/documentation-guideline/page.tsx`
  - `src/app/(main)/dashboard/documentation-guideline/loading.tsx`
  - `src/app/(main)/dashboard/documentation-guideline/_components/documentation-guideline-dashboard.tsx`
  - `src/app/(main)/dashboard/documentation-guideline/_components/folder-tree-graph.tsx`
- **Public Vendor Brief**:
  - `src/app/(external)/documentation-guideline/page.tsx`
  - `src/app/(external)/documentation-guideline/loading.tsx`
  - `src/app/(external)/documentation-guideline/_components/documentation-guideline-view.tsx`
- **Data, Hooks & Security**:
  - `src/lib/content/types.ts` (`DocumentationGuidelineContent` & nested interfaces)
  - `src/lib/content/defaults.ts` (`DEFAULT_DOCUMENTATION_GUIDELINE_CONTENT` with 18 R2 example photos)
  - `src/lib/content/hooks.ts` (`useDocumentationGuidelineContent`)
  - `src/lib/firestore/client.ts` (`getDocumentationGuidelineContentDoc`, `saveDocumentationGuidelineContentDoc`, `subscribeDocumentationGuidelineContentDoc`)
  - `src/navigation/sidebar/sidebar-items.ts` (under `Content Management`)
  - `src/middleware.ts` (`EXECUTIVE_ORGANIZER_ONLY_PREFIXES` includes `"/dashboard/documentation-guideline"`)
  - `firestore.rules` (`content_settings/documentation_guideline` schema & size bounds)

## Key Capabilities
1. **5-Tab Organizer CMS**:
   - **Overview & Pre-Event**: Hero header, pre-event shot planning tips (quality over quantity), and Organizer Google Drive Policy banner (vendors must use the organizer-provided Drive link and never create their own).
   - **Best Photos Criteria**: Configures the **10 Best Photos ASAP** target (`Best Photos` folder inside Root) and 4 criteria cards (`Speaker`, `Audience Ambience`, `Facilitator & Audience Interaction`, `Audience Photos`).
   - **Example Photos**: Drag-and-drop / multi-file upload directly to Cloudflare R2 (`POST /api/media/upload` with `prefix = "community-dashboard/documentation-guideline/examples"`), reference Drive album URL (`https://`), category assignment, captioning, and ordering.
   - **Folder Structure**: Split-pane recursive node editor with a sticky live `FolderTreeGraph` preview.
   - **Contact**: Documentation PIC name, email, WhatsApp/phone, and Instagram handle.
   - Protected by `FloatingSaveBar` and `UnsavedChangesDialog`.
2. **Public Vendor Brief (`/documentation-guideline`)**:
   - Top utility bar with **Print / Save PDF** (`window.print()`) and smooth-scroll section jump links.
   - Category-filtered Example Photos gallery with `<Skeleton />` shimmer image placeholders and a keyboard-navigable (`ArrowLeft` / `ArrowRight` / `Escape`) Lightbox `Dialog`.
   - `FolderTreeGraph` rendering crisp `├──` / `└──` / `│` connectors with a 1-click **Copy Structure** button.
