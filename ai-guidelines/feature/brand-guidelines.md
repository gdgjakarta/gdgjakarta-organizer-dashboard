# Brand Guidelines Feature

Public **External Brand Guidelines** page (`/brand-guidelines`) and Executive-Organizer-only CMS (`/dashboard/brand-guidelines`), modeled after the GDG Jakarta Figma Brand Guidelines deck (`PrCRAv0VzQgHEXByexxAzX`, node `2008:2`).

## Storage & Security Rules
- **Firestore document**: `content_settings/brand_guidelines`
- **Public read**: Allowed in `firestore.rules` alongside `documentation_guideline`, `captured_moments`, and `attendee_companies`.
- **Write access**: Restricted to `isStrictOrganizer()` with top-level key allowlist (`header`, `messaging`, `typography`, `logos`, `colors`, `coBranding`, `legal`, `contact`, `updatedAt`, `updatedBy`).
- **Assets**:
  - Default Figma SVG exports stored locally under `public/brand-guidelines/` (no temporary Figma URLs at runtime).
  - Custom uploaded assets stored in Cloudflare R2 under `community-dashboard/brand-guidelines`.

## Key Files
- `src/lib/content/types.ts` — `BrandGuidelinesContent` and nested interfaces.
- `src/lib/content/defaults.ts` — `DEFAULT_BRAND_GUIDELINES_CONTENT` matching the Figma v1.0 deck copy and exact color hex values.
- `src/lib/firestore/client.ts` — `getBrandGuidelinesContentDoc`, `saveBrandGuidelinesContentDoc`, `subscribeBrandGuidelinesContentDoc`.
- `src/lib/content/hooks.ts` — `useBrandGuidelinesContent()` hook with localStorage caching and path revalidation (`/brand-guidelines`, `/dashboard/brand-guidelines`).
- `src/app/(external)/brand-guidelines/` — Public page (`page.tsx`), shimmer `loading.tsx`, and `brand-guidelines-view.tsx` (Hero, sticky jump nav, Brand Messaging, Google Sans Flex specimen + interactive glyph map, Primary/Secondary/Tertiary logo light/dark previews, misuse don'ts, 1-click copy hex color swatches, co-branding clearspace diagrams, legal notice, and Thank You contact CTA).
- `src/app/(main)/dashboard/brand-guidelines/` — Organizer CMS (`page.tsx`), shimmer `loading.tsx`, and `brand-guidelines-dashboard.tsx` (5 tabs: `overview`, `typography`, `logos`, `colors`, `cobranding`, wired to `FloatingSaveBar`, `UnsavedChangesDialog`, R2 upload, and Reset to Defaults).
- Navigation & middleware: `src/navigation/sidebar/sidebar-items.ts` (under `Content Management`), `src/middleware.ts` (`EXECUTIVE_ORGANIZER_ONLY_PREFIXES`), and `src/app/(external)/_components/public-footer.tsx`.
