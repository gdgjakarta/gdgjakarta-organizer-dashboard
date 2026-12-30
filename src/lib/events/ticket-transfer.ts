import type { FirestoreEvent, FirestoreRegistration, RegistrationStatus } from "@/lib/firestore/types";

export const DEFAULT_TICKET_TRANSFER_TERMS = [
  "1. Voluntary & Permanent Transfer: By signing this acknowledgement, the Transferor (current ticket holder) permanently relinquishes all rights, entry access, and benefits associated with this event registration once the transfer is completed.",
  "2. Transferee Responsibility: The Transferee (new ticket holder) confirms their identity, contact details, and accessibility requirements are accurate and agrees to abide by the Google Developer Group (GDG) Jakarta Code of Conduct and event policies.",
  "3. Non-Commercial Policy: Ticket transfers are strictly for personal re-assignment to another community member. Resale above face value or commercial scalping is prohibited and may result in cancellation without refund.",
  "4. Organizer Review & Deadlines: Where organizer approval is required, the transfer takes effect only after organizer approval. Transfers cannot be initiated or completed after the event transfer deadline or once the ticket has been checked in.",
  "5. Signed Digital Record: Both parties consent to the generation of a digitally signed PDF acknowledgement stored by GDG Jakarta for event check-in verification and audit purposes.",
].join("\n\n");

export const TRANSFERABLE_REGISTRATION_STATUSES: readonly RegistrationStatus[] = [
  "approved",
  "registered",
  "paid_and_registered",
];

export type TicketTransferEligibilityCode =
  | "TRANSFER_DISABLED"
  | "EVENT_NOT_PUBLISHED"
  | "EVENT_ALREADY_STARTED"
  | "DEADLINE_PASSED"
  | "STATUS_NOT_ELIGIBLE"
  | "ALREADY_CHECKED_IN"
  | "ALREADY_TRANSFERRED"
  | "ACTIVE_TRANSFER_EXISTS";

export interface TicketTransferEligibilityResult {
  eligible: boolean;
  reason?: string;
  code?: TicketTransferEligibilityCode;
}

/**
 * Evaluates whether a registration is eligible to initiate a ticket transfer.
 */
export function checkTicketTransferEligibility(
  event: Pick<
    FirestoreEvent,
    "status" | "start_date" | "ticket_transfer_enabled" | "ticket_transfer_deadline"
  >,
  registration: Pick<
    FirestoreRegistration,
    "status" | "is_checked_in" | "active_transfer_id" | "transferred_out_transfer_id"
  >,
  now: Date = new Date(),
): TicketTransferEligibilityResult {
  if (!event.ticket_transfer_enabled) {
    return {
      eligible: false,
      code: "TRANSFER_DISABLED",
      reason: "Ticket transfers are not enabled for this event.",
    };
  }

  if (event.status !== "Published") {
    return {
      eligible: false,
      code: "EVENT_NOT_PUBLISHED",
      reason: "Ticket transfers are only available for published events.",
    };
  }

  if (registration.status === "transferred" || registration.transferred_out_transfer_id) {
    return {
      eligible: false,
      code: "ALREADY_TRANSFERRED",
      reason: "This ticket has already been transferred.",
    };
  }

  if (registration.active_transfer_id) {
    return {
      eligible: false,
      code: "ACTIVE_TRANSFER_EXISTS",
      reason: "An active transfer request is already in progress for this ticket.",
    };
  }

  if (registration.is_checked_in) {
    return {
      eligible: false,
      code: "ALREADY_CHECKED_IN",
      reason: "Checked-in tickets cannot be transferred.",
    };
  }

  if (!TRANSFERABLE_REGISTRATION_STATUSES.includes(registration.status)) {
    return {
      eligible: false,
      code: "STATUS_NOT_ELIGIBLE",
      reason: `Tickets with status "${registration.status}" cannot be transferred.`,
    };
  }

  const nowMs = now.getTime();

  if (event.ticket_transfer_deadline) {
    const deadlineMs = Date.parse(event.ticket_transfer_deadline);
    if (!Number.isNaN(deadlineMs) && nowMs > deadlineMs) {
      return {
        eligible: false,
        code: "DEADLINE_PASSED",
        reason: "The ticket transfer deadline for this event has passed.",
      };
    }
  }

  if (event.start_date) {
    const startMs = Date.parse(event.start_date);
    if (!Number.isNaN(startMs) && nowMs >= startMs) {
      return {
        eligible: false,
        code: "EVENT_ALREADY_STARTED",
        reason: "Tickets cannot be transferred after the event has started.",
      };
    }
  }

  return { eligible: true };
}

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const MAX_SIGNATURE_PNG_BYTES = 2 * 1024 * 1024; // 2 MB
const MIN_SIGNATURE_PNG_BYTES = 64;

export type SignaturePngValidationResult =
  | { valid: true; bytes: Uint8Array }
  | { valid: false; error: string };

/**
 * Validates a base64 PNG signature data URL (`data:image/png;base64,...`) and decodes its raw PNG bytes.
 */
export function validateSignaturePngDataUrl(dataUrl: string): SignaturePngValidationResult {
  if (typeof dataUrl !== "string") {
    return { valid: false, error: "Signature data URL must be a string." };
  }

  const trimmed = dataUrl.trim();
  const prefix = "data:image/png;base64,";
  if (!trimmed.startsWith(prefix)) {
    return { valid: false, error: "Signature must be a PNG data URL (data:image/png;base64,...)." };
  }

  const base64Part = trimmed.slice(prefix.length).replace(/\s+/g, "");
  if (!base64Part || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64Part) || base64Part.length % 4 !== 0) {
    return { valid: false, error: "Signature PNG base64 payload is malformed." };
  }

  let bytes: Uint8Array;
  try {
    const buf = Buffer.from(base64Part, "base64");
    bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  } catch {
    return { valid: false, error: "Failed to decode signature PNG base64 payload." };
  }

  if (bytes.byteLength < MIN_SIGNATURE_PNG_BYTES) {
    return { valid: false, error: "Signature image is too small or empty." };
  }
  if (bytes.byteLength > MAX_SIGNATURE_PNG_BYTES) {
    return { valid: false, error: "Signature image exceeds the 2 MB size limit." };
  }

  for (let i = 0; i < PNG_MAGIC.length; i++) {
    if (bytes[i] !== PNG_MAGIC[i]) {
      return { valid: false, error: "Signature payload does not have a valid PNG header." };
    }
  }

  return { valid: true, bytes };
}

/**
 * Formats a human-readable document number for a ticket transfer acknowledgement.
 * Example: `GDGJKT-TRF-20261231-A1B2C3`
 */
export function formatTransferDocumentNumber(transferId: string, dateIso?: string): string {
  const parsedDate = dateIso ? new Date(dateIso) : new Date();
  const effectiveDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const yyyy = effectiveDate.getUTCFullYear();
  const mm = String(effectiveDate.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(effectiveDate.getUTCDate()).padStart(2, "0");

  const cleanCode = transferId.replace(/^trf_?/i, "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const suffix = (cleanCode.slice(-6) || "000000").padStart(6, "0");

  return `GDGJKT-TRF-${yyyy}${mm}${dd}-${suffix}`;
}
