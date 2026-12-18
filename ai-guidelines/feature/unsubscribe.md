# Chapter Member Unsubscribe & Leave Feature

This document specifies the **GDG Jakarta** chapter member unsubscribe and chapter-leave flow across Email Manager (`/dashboard/email-manager`) and the public `/unsubscribe` page on `gdgjakarta.com`.

## 1. Email Footer Injection (Chapter-Member Broadcasts)

- **Scope**: Applied automatically in `src/app/(main)/dashboard/email-manager/_actions/send-email-blast.ts` for the 3 chapter-member audience segments (`chapter_members`, `chapter_members_without_ticket`, `chapter_members_never_registered`).
- **Per-Recipient Signed Link**:
  - `resolve-audience-recipients.ts` preserves `bevyMemberId` (`BevyChapterMember.id`) on each resolved chapter member row.
  - `sendEmailBlast` mints a stateless HMAC-SHA256 signed token via `signUnsubscribeToken` (`src/lib/unsubscribe/token.ts`, fail-closed on `SESSION_SECRET`, domain prefix `chapter-unsubscribe:v1:`, 30-day TTL) and attaches `UnsubscribeUrl: https://gdgjakarta.com/unsubscribe?token=<token>` to each recipient row.
  - `injectChapterUnsubscribeFooter` (`src/lib/unsubscribe/email-footer.ts`) idempotently inserts the membership notice directly below the GDG Jakarta bubble signature inside `.footer` using `[[UnsubscribeUrl]]`.
- **Brand & Domain Compliance**: Uses `Google Developer Group Jakarta (GDG Jakarta)` (singular) and links strictly to `https://gdgjakarta.com/unsubscribe`.

## 2. Public Unsubscribe Page (`/unsubscribe`)

- **Routes**:
  - `src/app/(external)/unsubscribe/page.tsx` (`force-dynamic`, `robots: noindex`, `referrer: no-referrer`) — verifies `?token=` read-only during SSR (never mutates on `GET` to prevent email-scanner prefetch deletions).
  - `src/app/(external)/unsubscribe/loading.tsx` — layout-matched `<Shimmer />` skeleton (`aria-busy="true"`).
  - `src/app/(external)/unsubscribe/_components/unsubscribe-client.tsx` — handles verified form (required reason radio group + conditional `Other` textarea + explicit permanent-action checkbox), Google Sign-In fallback (`verifySignedInMemberForUnsubscribeAction`), Organizer/Core Team guard, success state (triggers client `signOut(auth)`), and retryable error state.

## 3. Backend Deletion Pipeline (`src/server/chapter-unsubscribe-actions.ts`)

1. **Identity & Validation**: Strict Zod validation (`submitUnsubscribeSchema`) + verified email from signed `?token=` OR Firebase ID token (`verifyFirebaseIdToken`).
2. **Concurrency & Rate Limit**: Atomic CAS lock (`createFirestoreDocAsService`) + hourly per-hashed-email cap (`5/hour`) inside `chapter_leave_logs`.
3. **Chapter Team Guard**: Hard-blocks active GDG Organizers, Core Team, Check-in Staff, and Googlers (`hasTeamOperationalAccess` across all matched `members` docs + Bevy chapter team cross-check).
4. **Bevy FIRST**: Resolves chapter member ID (`token.m` → `members.bevy_member_id` → Algolia `searchBevyChapterMembersWithStatus`) and calls `deleteBevyChapterMember` (`DELETE /api/chapter/{chapterId}/member/{memberId}/` in `src/lib/bevy/client.ts`). If Bevy returns a transient error (`401`/`403`/5xx), aborts cleanly BEFORE touching Firestore or Firebase Auth.
5. **Firestore `members` Deletion**: Deletes ALL matching `members` docs (queried by `email`, Firebase `uid`, and linked `bevy_user_id`) via `deleteFirestoreDocAsService`, preserving historical event/payment/CFP/volunteer records.
6. **Firebase Auth Deletion**: Cloudflare-Workers-compatible Identity Toolkit REST API (`src/server/firebase-auth-admin.ts`: `lookupFirebaseUserByEmail` + `deleteFirebaseUserByUid` using `getServiceAccountAccessToken("https://www.googleapis.com/auth/identitytoolkit")`).
7. **Session Cleanup & Anonymized Audit Log**: Clears active browser auth cookies if matching, and records anonymized feedback (`reason_code`, `reason_details`, `email_hash`, `masked_email`, `left_at`, `source`, `deletion_status`) in `chapter_leave_logs` (strict organizer read, server-only write).

## 4. Organizer Dashboard Surface (`/dashboard/members#leave-feedback`)

- **Access Control**: Executive-Organizer-only (`/dashboard/members` middleware gate + `isAuthorizedExecutiveOrganizerSession()` inside `fetchChapterLeaveLogsAction` in `src/server/chapter-unsubscribe-actions.ts`).
- **Component**: `src/app/(main)/dashboard/members/_components/chapter-leave-feedback-tab.tsx` mounted lazily as the **Leave Feedback** tab in `src/app/(main)/dashboard/members/_components/members.tsx` (URL hash `#leave-feedback` / legacy `?tab=leave-feedback`).
- **Capabilities**: Reads anonymized records from `chapter_leave_logs` (filtering out transient `type: "lock"` docs), displays KPI summary cards (total unsubscribes + 30-day count, top reason, removal health), interactive clickable reason breakdown bars, search + reason/source filters, CSV export (with formula-injection neutralization), and per-step cleanup status badges (`Bevy`, `DB`, `Auth`).

## 5. Verification

```bash
node --test tests/unsubscribe/unsubscribe-invariants.test.mjs
```
