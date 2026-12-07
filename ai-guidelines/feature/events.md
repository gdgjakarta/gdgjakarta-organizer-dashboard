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
