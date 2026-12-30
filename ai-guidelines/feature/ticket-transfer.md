# Ticket Transfer with Signed Acknowledgement Feature

End-to-end documentation for the **Ticket Transfer with Signed Acknowledgement** feature in the **GDG Jakarta** (**Google Developer Group Jakarta**) Organizer Dashboard.

---

## 1. Overview & Goals

Ticket Transfer with Signed Acknowledgement allows a verified ticket holder (**Giver**) to transfer an eligible event registration to another person (**Receiver**) with dual handwritten/typed signatures, explicit acknowledgement of transfer terms, optional organizer approval, Bevy attendee re-issuance, QR invalidation of the original ticket, and a cryptographically signed PDF Acknowledgement stored in Cloudflare R2 with public SHA-256 verification.

### Key Capabilities
1. **Giver Initiation**: Eligible ticket holders initiate a transfer from their member event card, enter receiver details, accept the event's acknowledgement terms, and draw/type a PNG signature via `SignatureCreatorStudio`.
2. **Secret-Tokenized Receiver Claim**: The receiver opens `https://gdgjakarta.com/ticket-transfer/[transferId]?token=...`, signs in with Google matching `intended_receiver_email`, completes required registration fields (name, phone, accessibility, custom questions), accepts terms, and signs.
3. **Optional Organizer Approval**: Events can require manual organizer approval (`ticket_transfer_requires_approval`) before finalizing Bevy sync and issuing the new ticket, or auto-complete immediately upon receiver acceptance.
4. **Cryptographic Signed Acknowledgement PDF**: Generates a `pdf-lib` A4 document embedding both PNG signatures, transfer metadata, terms snapshot, and a vector QR pointing to `https://gdgjakarta.com/ticket-transfer/[transferId]/verify`, signed with the chapter's X.509 `.p12` certificate via `@signpdf/signpdf` (`signRawPdfBytesWithEnvP12`) and uploaded to Cloudflare R2.
5. **Bevy Sync & QR Invalidation**: Marks the source `event_registrations` record as `"transferred"`, removes the Giver from Bevy (`removeAttendeeFromBevyAction`), creates the Receiver's registration, and dispatches Bevy approval (`approveAttendeeWebhookAction`) so the Receiver receives a fresh QR ticket while the Giver's old QR is rejected at check-in.

---

## 2. Transfer Lifecycle & State Machine

```text
  [Giver Initiates]
         │
         ▼
  awaiting_receiver ──(Giver cancels)──► cancelled
         │
         ├──(TTL expires)──────────────► expired
         │
         ▼ (Receiver accepts & signs)
  ┌──────┴──────────────────────┐
  │ requires_approval === true  │ requires_approval === false
  ▼                             ▼
pending_approval            completed
  │                             ▲
  ├──(Organizer approves)───────┤
  ├──(Organizer rejects)───► rejected
  └──(Giver/Org cancels)───► cancelled
```

### Status Definitions (`TicketTransferStatus`)
| Status | Description | Source Registration | Target Registration |
|---|---|---|---|
| `awaiting_receiver` | Giver signed and initiated; claim email sent to `intended_receiver_email`. | Locked via `active_transfer_id` | Not yet created |
| `pending_approval` | Receiver signed and accepted; awaiting organizer review. | Locked via `active_transfer_id` | Not yet created |
| `completed` | Transfer finalized; Bevy synced, source invalidated, target created, signed PDF uploaded to R2. | `status: "transferred"`, `transferred_out_transfer_id` set | Created with `transferred_from_*` provenance |
| `rejected` | Organizer rejected the transfer during `pending_approval`; `active_transfer_id` cleared. | Restored to original eligible state | None |
| `cancelled` | Giver or Organizer cancelled before completion; `active_transfer_id` cleared. | Restored to original eligible state | None |
| `expired` | Claim token TTL (`expires_at`) elapsed before receiver acceptance; `active_transfer_id` cleared. | Restored to original eligible state | None |

---

## 3. Data Model & Collections

### 3.1 `events/{eventId}` Transfer Configuration Fields (`FirestoreEvent`)
- `ticket_transfer_enabled?: boolean` — Master toggle enabling transfers for the event.
- `ticket_transfer_requires_approval?: boolean` — When `true`, receiver acceptance transitions to `pending_approval` instead of `completed`.
- `ticket_transfer_deadline?: string | null` — Optional ISO cutoff timestamp after which new transfers are blocked.
- `ticket_transfer_terms?: string | null` — Optional custom acknowledgement terms; falls back to `DEFAULT_TICKET_TRANSFER_TERMS`.

### 3.2 `event_registrations/{registrationId}` Provenance Fields (`FirestoreRegistration`)
- `status`: Includes `"transferred"` in `RegistrationStatus`.
- `active_transfer_id?: string | null` — Lock field preventing concurrent transfers on the same registration.
- `transferred_out_transfer_id?: string | null` — Transfer ID that invalidated this source registration.
- `transferred_to_member_id?: string | null`
- `transferred_to_member_name?: string | null`
- `transferred_to_member_email?: string | null`
- `transferred_at?: string | null`
- `transferred_from_registration_id?: string | null` — Provenance link on the Receiver's new registration.
- `transferred_from_transfer_id?: string | null`
- `transferred_from_member_name?: string | null`
- `transferred_from_member_email?: string | null`

### 3.3 `ticket_transfers/{transferId}` (`TicketTransferRecord`)
Stores transfer metadata, party details, signature R2 keys, terms snapshot, approval/rejection audit, and signed PDF metadata:
- **Identity & Event**: `id`, `document_number`, `event_id`, `event_title`, `event_date?`, `event_location?`, `source_registration_id`, `target_registration_id?`, `ticket_id?`, `ticket_name?`, `ticket_tier?`, `ticket_type?`, `ticket_price?`.
- **Giver**: `giver_member_id`, `giver_name`, `giver_email`, `giver_signature_r2_key`, `giver_signature_mode`, `giver_signed_at`, `giver_consent_accepted`, `reason?`.
- **Receiver**: `intended_receiver_name`, `intended_receiver_email`, `receiver_member_id?`, `receiver_name?`, `receiver_email?`, `receiver_phone?`, `receiver_signature_r2_key?`, `receiver_signature_mode?`, `receiver_signed_at?`, `receiver_consent_accepted?`.
- **Governance & Audit**: `terms_snapshot`, `requires_approval`, `status`, `approved_by_id?`, `approved_by_name?`, `approved_at?`, `rejected_by_id?`, `rejected_by_name?`, `rejected_at?`, `rejection_reason?`, `cancelled_at?`, `cancellation_reason?`, `expires_at`, `completed_at?`, `created_at`, `updated_at`.
- **Signed PDF & E-Cert**: `pdf_r2_key?`, `pdf_url?`, `pdf_sha256?`, `ecert_status?: "signed" | "hash_only"`, `ecert_subject_cn?`, `ecert_serial?`.

### 3.4 `ticket_transfer_private/{transferId}`
Server-only private collection storing the scoped HMAC-SHA256 claim token hash (`claim_token_hash`), preventing client-side enumeration or token leakage.

---

## 4. Cryptographic PDF Signing & R2 Storage

- **Generator (`src/lib/pdf/ticket-transfer-pdf.ts`)**: `generateSignedTicketTransferPdf(params)` builds an A4 document with `pdf-lib` using `StandardFonts.Helvetica` and `StandardFonts.HelveticaBold` plus `toWinAnsiSafe` sanitization (ensuring Cloudflare Workers `workerd` compatibility without `@pdf-lib/fontkit` issues).
- **Embedded Content**: Event details, ticket tier, Giver and Receiver names/emails/timestamps, `terms_snapshot`, both embedded PNG signature assets (`embedPng`), document number, and a vector QR code (`buildQrMatrix` from `src/lib/printers/qr-svg.ts`) pointing to `https://gdgjakarta.com/ticket-transfer/${transferId}/verify`.
- **PKCS#7 Digital Signature**: Signed via `signRawPdfBytesWithEnvP12` (`src/lib/pdf/sign-pdf.ts`), which injects an `adbe.pkcs7.detached` placeholder (`@signpdf/placeholder-pdf-lib`), saves with `{ useObjectStreams: false }`, and signs using `P12Signer` + `SignPdf` (`PDF_SIGNING_P12_BASE64` / `PDF_SIGNING_P12_PASSPHRASE`). If P12 secrets are missing or expired, it falls back cleanly to `ecert_status: "hash_only"` with SHA-256 integrity hashing.
- **R2 Storage**: Signature PNGs and final signed PDFs are uploaded via `uploadMediaObject` (`src/lib/r2/client.ts`) to `MEDIA_BUCKET` (`gdgjakarta-assets`), served through `resolveMediaUrl` (`assets.gdgjakarta.org` / `/api/media/[...path]`).
- **Public Verification (`/ticket-transfer/[transferId]/verify`)**: Calls `getTicketTransferVerificationAction(transferId)` to display document validity, document number, event title, masked party names, signing timestamps, and e-cert CN/serial, paired with a client-side `crypto.subtle.digest("SHA-256")` drag-and-drop PDF integrity verifier.

---

## 5. Bevy Sync & QR Invalidation Rules

1. **Source Ticket Invalidation**: Upon completion, the source `event_registrations` doc transitions to `status: "transferred"` and records `transferred_to_member_*` and `transferred_out_transfer_id`.
2. **QR Check-In Scanner Guard (`qr-checkin-scanner-dialog.tsx`)**: `resolveRegistration` and the check-in handler explicitly reject any scan resolving to a registration with `status === "transferred"`, surfacing `"This ticket was transferred to <receiver> and is no longer valid."`
3. **Bevy Removal & Re-Issuance**:
   - If the Giver already had a `bevy_attendee_id`, `removeAttendeeFromBevyAction` removes the Giver from Bevy so their old Bevy QR code is invalidated upstream.
   - A new `event_registrations` document (`${eventId}_${receiverMemberId}`) is created with `transferred_from_*` provenance fields, and `approveAttendeeWebhookAction` dispatches to n8n to register the Receiver in Bevy and email their new QR ticket.
4. **Transactional Emails**: Claim link emails (`awaiting_receiver`), approval notifications, rejection/cancellation notices, and completed signed acknowledgement PDF links are sent server-side via `sendEmailDirectInternal` (`src/server/email-template-actions.ts`) using `https://gdgjakarta.com` links.

---

## 6. Security Invariants

1. **Firestore Rules (`firestore.rules`)**:
   - `ticket_transfer_private`: Denied to all client reads/writes (`allow read, write: if false;` / Admin SDK only via `getFirestoreServiceToken()`).
   - `ticket_transfers`: Client writes are denied; all state transitions (`initiate`, `accept`, `cancel`, `review`) run exclusively inside authenticated Next.js Server Actions (`src/server/ticket-transfer-actions.ts`).
   - `event_registrations` & `events`: All new `ticket_transfer_*` and `transferred_*` fields are allowlisted in `isValidEvent` and `isValidRegistration`; members cannot self-modify transfer provenance or `status: "transferred"`.
2. **Scoped Claim Token Verification**: Claim tokens are verified in constant time via `hashScopedToken` / `verifyScopedTokenHash` (`src/lib/cfp/token-crypto.ts`), failing closed when `SESSION_SECRET` is unset.
3. **Authenticated Receiver Email Match**: `acceptTicketTransferAction` requires a verified Firebase Google Sign-In session whose normalized email strictly matches `intended_receiver_email` (and prevents self-transfer to the Giver).
4. **Exclusive Transfer Lock**: `checkTicketTransferEligibility(event, registration)` and server-side initiation reject registrations that already have `active_transfer_id`, are already `"transferred"`, are checked in, or are past `ticket_transfer_deadline`.
5. **Public Verification PII Minimization**: `getTicketTransferVerificationAction` returns masked party names and certificate metadata only — never raw emails, phone numbers, or signature R2 keys.

---

## 7. Architecture & File Reference

| Layer | File | Purpose |
|---|---|---|
| **Domain & Helpers** | [`src/lib/events/ticket-transfer.ts`](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/src/lib/events/ticket-transfer.ts) | `DEFAULT_TICKET_TRANSFER_TERMS`, `TRANSFERABLE_REGISTRATION_STATUSES`, `checkTicketTransferEligibility`, `validateSignaturePngDataUrl`, `formatTransferDocumentNumber`. |
| **Data Types** | [`src/lib/firestore/types.ts`](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/src/lib/firestore/types.ts) | `TicketTransferStatus`, `TicketTransferRecord`, `RegistrationStatus` (`"transferred"`), `FirestoreEvent` & `FirestoreRegistration` transfer fields. |
| **PDF Signing** | [`src/lib/pdf/ticket-transfer-pdf.ts`](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/src/lib/pdf/ticket-transfer-pdf.ts) | `generateSignedTicketTransferPdf` (`pdf-lib` + vector QR + `signRawPdfBytesWithEnvP12`). |
| **Server Actions** | [`src/server/ticket-transfer-actions.ts`](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/src/server/ticket-transfer-actions.ts) | `initiateTicketTransferAction`, `getTicketTransferForClaimAction`, `acceptTicketTransferAction`, `cancelTicketTransferAction`, `reviewTicketTransferAction`, `updateEventTransferConfigAction`, `getTicketTransferVerificationAction`, `getMemberTicketTransfersAction`, `getEventTicketTransfersAction`. |
| **Shared Signature UI** | [`src/components/signature-creator-studio.tsx`](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/src/components/signature-creator-studio.tsx) | Reusable `SignatureCreatorStudio` & `CreatedSignatureAsset` with `allowedModes` (`"draw" \| "type" \| "upload"`). |
| **Member UI** | [`src/components/events/ticket-transfer-request-dialog.tsx`](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/src/components/events/ticket-transfer-request-dialog.tsx) | Giver transfer initiation dialog, terms consent, and signature pad. |
| **Member Status UI** | [`src/components/events/ticket-transfer-status-dialog.tsx`](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/src/components/events/ticket-transfer-status-dialog.tsx) | Transfer status timeline, Giver cancellation, and Signed PDF download. |
| **Member Event Card** | [`src/components/events/event-card-item.tsx`](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/src/components/events/event-card-item.tsx) | Transfer Ticket / Transfer Pending / Transferred badges and PDF link. |
| **External Claim Page** | [`src/app/(external)/ticket-transfer/[transferId]/page.tsx`](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/src/app/(external)/ticket-transfer/[transferId]/page.tsx) | Receiver claim portal (`/ticket-transfer/[transferId]?token=...`) with Google Sign-In email match & signature capture. |
| **Public Verify Page** | [`src/app/(external)/ticket-transfer/[transferId]/verify/page.tsx`](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/src/app/(external)/ticket-transfer/[transferId]/verify/page.tsx) | Public e-cert metadata & client-side SHA-256 PDF integrity verifier. |
| **Organizer Settings** | [`src/app/(main)/dashboard/events/[eventId]/_components/tickets-tab.tsx`](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/src/app/(main)/dashboard/events/[eventId]/_components/tickets-tab.tsx) | Event-level Ticket Transfer Settings card (enable, approval requirement, deadline, custom terms). |
| **Organizer Transfers Tab** | [`src/app/(main)/dashboard/events/[eventId]/_components/transfers-tab.tsx`](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/src/app/(main)/dashboard/events/[eventId]/_components/transfers-tab.tsx) | Organizer KPIs, transfer table, Approve / Reject / Cancel actions, and PDF downloads. |
| **Check-In Guard** | [`src/app/(main)/dashboard/events/[eventId]/_components/qr-checkin-scanner-dialog.tsx`](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/src/app/(main)/dashboard/events/[eventId]/_components/qr-checkin-scanner-dialog.tsx) | Explicit check-in rejection for `"transferred"` registrations. |
| **Security Rules** | [`firestore.rules`](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/firestore.rules) | `ticket_transfers`, `ticket_transfer_private`, and allowlisted transfer fields on `events` / `event_registrations`. |
| **Unit Tests** | [`tests/events/ticket-transfer.test.mjs`](file:///Users/fachridantm/IdeaProjects/gdgjakarta-organizer-dashboard/tests/events/ticket-transfer.test.mjs) | Eligibility, PNG signature validation, document number formatting, and PDF signing tests (`node --test`). |
