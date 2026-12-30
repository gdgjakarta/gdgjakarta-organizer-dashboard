"use server";

import { cookies } from "next/headers";

import { z } from "zod";

import type { AccessibilityNeedOption, AccessibilityStatus } from "@/lib/accessibility/schema";
import { hashScopedToken, verifyScopedTokenHash } from "@/lib/cfp/token-crypto";
import { buildApprovedAttendeePayload } from "@/lib/events/approved-attendee-webhook";
import {
  checkTicketTransferEligibility,
  DEFAULT_TICKET_TRANSFER_TERMS,
  formatTransferDocumentNumber,
  validateSignaturePngDataUrl,
} from "@/lib/events/ticket-transfer";
import type {
  FirestoreEvent,
  FirestoreRegistration,
  RegistrationStatusLog,
  TicketTransferRecord,
  TicketTransferStatus,
} from "@/lib/firestore/types";
import { generateSignedTicketTransferPdf } from "@/lib/pdf/ticket-transfer-pdf";
import { getMediaObjectStream, uploadMediaObject } from "@/lib/r2/client";

import { getAuthenticatedSessionUser, isAuthorizedOrganizerSession, verifyFirebaseIdTokenInternal } from "./auth-guard";
import { removeAttendeeFromBevyAction } from "./bevy-actions";
import { sendEmailDirectInternal } from "./email-template-actions";
import {
  getFirestoreDoc,
  getFirestoreServiceToken,
  patchFirestoreDoc,
  patchFirestoreDocDetailed,
  queryFirestoreDocs,
} from "./firestore-admin";
import { approveAttendeeWebhookAction } from "./registration-actions";
import { randomBytes, randomUUID } from "node:crypto";

const TRANSFER_COLLECTION = "ticket_transfers";
const REGISTRATION_COLLECTION = "event_registrations";
const EVENT_COLLECTION = "events";
const R2_TRANSFER_PREFIX = "ticket-transfers";

type StoredTicketTransferDoc = TicketTransferRecord & {
  claim_token_hash?: string;
};

function ticketTransferTokenScope(transferId: string): string {
  return `ticket_transfer:${transferId}`;
}

function stripInternalTransferFields(doc: StoredTicketTransferDoc): TicketTransferRecord {
  const { claim_token_hash: _omitted, ...publicRecord } = doc;
  return publicRecord;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function splitFirstLastName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: "Attendee", lastName: "-" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "-" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

function formatEventLocation(event: FirestoreEvent): string | undefined {
  if (event.is_virtual || event.audience_type === "VIRTUAL") {
    return "Online / Virtual";
  }
  const parts = [event.venue?.name, event.venue?.city].filter((p) => typeof p === "string" && p.trim().length > 0);
  return parts.length > 0 ? parts.join(", ") : event.default_session_location || undefined;
}

async function resolveVerifiedMemberCaller(): Promise<{
  uid: string;
  email: string;
  name: string;
} | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("auth_token")?.value;
    if (!token) return null;
    const verified = await verifyFirebaseIdTokenInternal(token);
    if (!verified.valid || !verified.uid || !verified.email) {
      return null;
    }
    const sessionUser = await getAuthenticatedSessionUser();
    return {
      uid: verified.uid,
      email: verified.email.toLowerCase().trim(),
      name: sessionUser?.name || verified.email.split("@")[0] || "Community Member",
    };
  } catch {
    return null;
  }
}

async function readR2PngBytes(key: string): Promise<Uint8Array | null> {
  const obj = await getMediaObjectStream(key);
  if (!obj) return null;
  const buf = await obj.arrayBuffer();
  return new Uint8Array(buf);
}

const initiateTransferSchema = z.object({
  sourceRegistrationId: z.string().trim().min(1, "Source registration ID is required."),
  receiverName: z.string().trim().min(2, "Receiver name must be at least 2 characters.").max(120),
  receiverEmail: z.string().trim().email("Valid receiver email is required.").max(180),
  reason: z.string().trim().max(500).optional(),
  signatureDataUrl: z.string().min(1, "Giver signature is required."),
  signatureMode: z.enum(["draw", "type"]),
  consentAccepted: z.literal(true, {
    message: "You must accept the ticket transfer terms to proceed.",
  }),
});

export interface InitiateTicketTransferInput {
  sourceRegistrationId: string;
  receiverName: string;
  receiverEmail: string;
  reason?: string;
  signatureDataUrl: string;
  signatureMode: "draw" | "type";
  consentAccepted: boolean;
}

export interface InitiateTicketTransferResult {
  success: boolean;
  transferId?: string;
  documentNumber?: string;
  expiresAt?: string;
  error?: string;
}

export async function initiateTicketTransferAction(
  input: InitiateTicketTransferInput,
): Promise<InitiateTicketTransferResult> {
  const caller = await resolveVerifiedMemberCaller();
  if (!caller) {
    return { success: false, error: "Please sign in to initiate a ticket transfer." };
  }

  const parsed = initiateTransferSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || "Invalid transfer request." };
  }

  const sigCheck = validateSignaturePngDataUrl(parsed.data.signatureDataUrl);
  if (!sigCheck.valid) {
    return { success: false, error: sigCheck.error };
  }

  const serviceToken = await getFirestoreServiceToken();
  const rawReg = await getFirestoreDoc(REGISTRATION_COLLECTION, parsed.data.sourceRegistrationId, serviceToken);
  if (!rawReg) {
    return { success: false, error: "Registration not found." };
  }
  const registration = { id: parsed.data.sourceRegistrationId, ...rawReg } as unknown as FirestoreRegistration;

  const isOwner =
    registration.member_id === caller.uid || registration.member_email?.toLowerCase().trim() === caller.email;
  if (!isOwner) {
    return { success: false, error: "Unauthorized: You can only transfer your own ticket." };
  }

  const targetEmail = parsed.data.receiverEmail.toLowerCase().trim();
  if (targetEmail === caller.email || targetEmail === registration.member_email?.toLowerCase().trim()) {
    return { success: false, error: "You cannot transfer a ticket to your own email address." };
  }

  const rawEvent = await getFirestoreDoc(EVENT_COLLECTION, registration.event_id, serviceToken);
  if (!rawEvent) {
    return { success: false, error: "Associated event not found." };
  }
  const event = { id: registration.event_id, ...rawEvent } as unknown as FirestoreEvent;

  const now = new Date();
  const eligibility = checkTicketTransferEligibility(event, registration, now);
  if (!eligibility.eligible) {
    return { success: false, error: eligibility.reason || "Ticket is not eligible for transfer." };
  }

  const transferId = `trf_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const nowIso = now.toISOString();
  const documentNumber = formatTransferDocumentNumber(transferId, nowIso);
  const rawToken = randomBytes(24).toString("base64url");
  const claimTokenHash = hashScopedToken(ticketTransferTokenScope(transferId), rawToken);

  const uploadRes = await uploadMediaObject(
    `${R2_TRANSFER_PREFIX}/${transferId}`,
    "giver-signature.png",
    sigCheck.bytes,
    {
      contentType: "image/png",
      customMetadata: {
        transferId,
        role: "giver",
      },
    },
  );
  if (!uploadRes.success || !uploadRes.item) {
    return { success: false, error: uploadRes.error || "Failed to store giver signature." };
  }

  // Expiry: 72 hours or event transfer deadline / start date, whichever is earlier
  const defaultExpiryMs = now.getTime() + 72 * 60 * 60 * 1000;
  const candidateExpiries = [defaultExpiryMs];
  if (event.ticket_transfer_deadline) {
    const ms = Date.parse(event.ticket_transfer_deadline);
    if (!Number.isNaN(ms)) candidateExpiries.push(ms);
  }
  if (event.start_date) {
    const ms = Date.parse(event.start_date);
    if (!Number.isNaN(ms)) candidateExpiries.push(ms);
  }
  const expiresAt = new Date(Math.min(...candidateExpiries)).toISOString();

  const termsSnapshot = event.ticket_transfer_terms?.trim() || DEFAULT_TICKET_TRANSFER_TERMS;
  const requiresApproval = Boolean(event.ticket_transfer_requires_approval);

  const transferDoc: StoredTicketTransferDoc = {
    id: transferId,
    document_number: documentNumber,
    event_id: event.id,
    event_title: event.title,
    event_date: event.start_date,
    event_location: formatEventLocation(event),
    source_registration_id: registration.id,
    ticket_id: registration.ticket_id ?? undefined,
    ticket_name: registration.ticket_name ?? undefined,
    ticket_tier: registration.ticket_tier ?? undefined,
    ticket_type: registration.ticket_type ?? undefined,
    ticket_price: registration.ticket_price ?? undefined,
    giver_member_id: registration.member_id || caller.uid,
    giver_name: registration.member_name || caller.name,
    giver_email: registration.member_email || caller.email,
    giver_signature_r2_key: uploadRes.item.key,
    giver_signature_mode: parsed.data.signatureMode,
    giver_signed_at: nowIso,
    giver_consent_accepted: true,
    reason: parsed.data.reason || undefined,
    intended_receiver_name: parsed.data.receiverName,
    intended_receiver_email: targetEmail,
    terms_snapshot: termsSnapshot,
    requires_approval: requiresApproval,
    status: "awaiting_receiver",
    expires_at: expiresAt,
    created_at: nowIso,
    updated_at: nowIso,
    claim_token_hash: claimTokenHash,
  };

  const writeRes = await patchFirestoreDocDetailed(
    TRANSFER_COLLECTION,
    transferId,
    transferDoc as unknown as Record<string, unknown>,
    false,
    serviceToken,
  );
  if (!writeRes.ok) {
    return { success: false, error: writeRes.error || "Failed to create ticket transfer record." };
  }

  await patchFirestoreDoc(
    REGISTRATION_COLLECTION,
    registration.id,
    {
      active_transfer_id: transferId,
      updated_at: nowIso,
    },
    true,
    serviceToken,
  );

  const claimUrl = `https://gdgjakarta.com/ticket-transfer/${transferId}?token=${encodeURIComponent(rawToken)}`;
  const { firstName, lastName } = splitFirstLastName(parsed.data.receiverName);

  await sendEmailDirectInternal({
    first_name: firstName,
    last_name: lastName,
    email: targetEmail,
    subjectEmail: `Ticket Transfer Invitation: ${event.title} (${documentNumber})`,
    bodyEmail: `<!DOCTYPE html>
<html>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #1f2937; max-width: 600px; margin: 0 auto; padding: 20px;">
  <h2 style="color: #1d4ed8;">You've Received a Ticket Transfer</h2>
  <p>Hi ${escapeHtml(parsed.data.receiverName)},</p>
  <p><strong>${escapeHtml(transferDoc.giver_name)}</strong> (${escapeHtml(transferDoc.giver_email)}) has initiated a ticket transfer to you for <strong>${escapeHtml(event.title)}</strong> organized by <strong>Google Developer Group (GDG) Jakarta</strong>.</p>
  <p><strong>Document Reference:</strong> ${escapeHtml(documentNumber)}<br/>
  <strong>Ticket:</strong> ${escapeHtml(transferDoc.ticket_name || "General Admission")}<br/>
  <strong>Expires:</strong> ${escapeHtml(expiresAt)}</p>
  <p style="margin: 24px 0;">
    <a href="${claimUrl}" style="background-color: #1d4ed8; color: #ffffff; padding: 12px 20px; text-decoration: none; border-radius: 6px; font-weight: bold;">Review &amp; Claim Ticket</a>
  </p>
  <p style="font-size: 13px; color: #6b7280;">If the button doesn't work, open: <a href="${claimUrl}">${claimUrl}</a></p>
</body>
</html>`,
  }).catch((err) => console.warn("[initiateTicketTransferAction] Email send warning:", err));

  return {
    success: true,
    transferId,
    documentNumber,
    expiresAt,
  };
}

export interface GetTicketTransferForClaimResult {
  success: boolean;
  transfer?: TicketTransferRecord;
  event?: {
    id: string;
    title: string;
    start_date: string;
    end_date: string;
    venue?: FirestoreEvent["venue"];
    custom_questions?: FirestoreEvent["custom_questions"];
    ticket_transfer_terms?: string | null;
    ticket_transfer_requires_approval?: boolean;
  };
  error?: string;
}

export async function getTicketTransferForClaimAction(
  transferId: string,
  token: string,
): Promise<GetTicketTransferForClaimResult> {
  if (!transferId?.trim() || !token?.trim()) {
    return { success: false, error: "Transfer ID and claim token are required." };
  }

  const serviceToken = await getFirestoreServiceToken();
  const rawTransfer = await getFirestoreDoc(TRANSFER_COLLECTION, transferId.trim(), serviceToken);
  if (!rawTransfer) {
    return { success: false, error: "Ticket transfer not found." };
  }

  const stored = { id: transferId.trim(), ...rawTransfer } as unknown as StoredTicketTransferDoc;
  if (!verifyScopedTokenHash(ticketTransferTokenScope(stored.id), token, stored.claim_token_hash)) {
    return { success: false, error: "Invalid or unauthorized claim token." };
  }

  if (stored.status === "awaiting_receiver" && Date.now() > Date.parse(stored.expires_at)) {
    const nowIso = new Date().toISOString();
    stored.status = "expired";
    stored.updated_at = nowIso;
    await patchFirestoreDoc(
      TRANSFER_COLLECTION,
      stored.id,
      { status: "expired", updated_at: nowIso },
      true,
      serviceToken,
    );
    await patchFirestoreDoc(
      REGISTRATION_COLLECTION,
      stored.source_registration_id,
      { active_transfer_id: null, updated_at: nowIso },
      true,
      serviceToken,
    );
  }

  const rawEvent = await getFirestoreDoc(EVENT_COLLECTION, stored.event_id, serviceToken);
  const event = rawEvent ? ({ id: stored.event_id, ...rawEvent } as unknown as FirestoreEvent) : null;

  return {
    success: true,
    transfer: stripInternalTransferFields(stored),
    event: event
      ? {
          id: event.id,
          title: event.title,
          start_date: event.start_date,
          end_date: event.end_date,
          venue: event.venue,
          custom_questions: event.custom_questions,
          ticket_transfer_terms: event.ticket_transfer_terms,
          ticket_transfer_requires_approval: event.ticket_transfer_requires_approval,
        }
      : undefined,
  };
}

const acceptTransferSchema = z.object({
  transferId: z.string().trim().min(1),
  token: z.string().trim().min(1),
  receiverName: z.string().trim().min(2, "Full name is required.").max(120),
  receiverPhone: z.string().trim().min(5, "Phone number is required.").max(40),
  accessibilityStatus: z.string().trim().min(1),
  accessibilityNeeds: z.string().trim().max(500).optional(),
  answers: z.record(z.string(), z.unknown()).optional(),
  signatureDataUrl: z.string().min(1, "Receiver signature is required."),
  signatureMode: z.enum(["draw", "type"]),
  consentAccepted: z.literal(true, {
    message: "You must accept the ticket transfer terms to claim this ticket.",
  }),
});

export interface AcceptTicketTransferInput {
  transferId: string;
  token: string;
  receiverName: string;
  receiverPhone: string;
  accessibilityStatus: string;
  accessibilityNeeds?: string;
  answers?: Record<string, unknown>;
  signatureDataUrl: string;
  signatureMode: "draw" | "type";
  consentAccepted: boolean;
}

export interface AcceptTicketTransferResult {
  success: boolean;
  status?: TicketTransferStatus;
  transferId?: string;
  targetRegistrationId?: string;
  pdfUrl?: string;
  error?: string;
}

async function completeTicketTransferInternal(params: {
  stored: StoredTicketTransferDoc;
  event: FirestoreEvent;
  sourceRegistration: FirestoreRegistration;
  receiverSignatureBytes: Uint8Array;
  serviceToken: string;
  approver?: { id: string; name: string };
}): Promise<{
  success: boolean;
  targetRegistrationId?: string;
  pdfUrl?: string;
  error?: string;
}> {
  const { stored, event, sourceRegistration, receiverSignatureBytes, serviceToken, approver } = params;
  const nowIso = new Date().toISOString();

  const giverSignatureBytes = await readR2PngBytes(stored.giver_signature_r2_key);
  if (!giverSignatureBytes) {
    return { success: false, error: "Could not load giver signature image from storage." };
  }

  const receiverMemberId = stored.receiver_member_id || `trf_${stored.id}`;
  const receiverEmail = (stored.receiver_email || stored.intended_receiver_email).toLowerCase().trim();
  const receiverName = stored.receiver_name || stored.intended_receiver_name;

  // Determine target registration doc ID
  let targetRegId = `${event.id}_${receiverMemberId}`;
  const existingTarget = await getFirestoreDoc(REGISTRATION_COLLECTION, targetRegId, serviceToken);
  if (
    existingTarget &&
    typeof existingTarget.status === "string" &&
    !["cancelled", "canceled", "rejected", "expired", "transferred"].includes(existingTarget.status)
  ) {
    return {
      success: false,
      error: "The receiver already has an active registration for this event.",
    };
  }
  if (existingTarget) {
    targetRegId = `${event.id}_${receiverMemberId}_${stored.id.slice(-6)}`;
  }

  // Generate & sign PDF acknowledgement
  const pdfResult = await generateSignedTicketTransferPdf({
    transferId: stored.id,
    documentNumber: stored.document_number,
    eventTitle: event.title,
    eventDate: event.start_date,
    eventLocation: stored.event_location || formatEventLocation(event),
    ticketName: stored.ticket_name || sourceRegistration.ticket_name || undefined,
    ticketType: stored.ticket_type || sourceRegistration.ticket_type || undefined,
    ticketPrice: stored.ticket_price ?? sourceRegistration.ticket_price ?? undefined,
    giverName: stored.giver_name,
    giverEmail: stored.giver_email,
    giverSignedAt: stored.giver_signed_at,
    giverSignaturePng: giverSignatureBytes,
    receiverName,
    receiverEmail,
    receiverPhone: stored.receiver_phone,
    receiverSignedAt: stored.receiver_signed_at || nowIso,
    receiverSignaturePng: receiverSignatureBytes,
    termsSnapshot: stored.terms_snapshot,
    reason: stored.reason,
    approvedByName: approver?.name,
    approvedAt: approver ? nowIso : undefined,
    completedAt: nowIso,
  });

  const pdfUpload = await uploadMediaObject(
    `${R2_TRANSFER_PREFIX}/${stored.id}`,
    "signed-acknowledgement.pdf",
    pdfResult.pdfBytes,
    {
      contentType: "application/pdf",
      customMetadata: {
        transferId: stored.id,
        documentNumber: stored.document_number,
        sha256: pdfResult.sha256,
      },
    },
  );
  if (!pdfUpload.success || !pdfUpload.item) {
    return { success: false, error: pdfUpload.error || "Failed to upload signed PDF acknowledgement." };
  }

  // 1. Update source registration -> "transferred"
  const sourceLogs: RegistrationStatusLog[] = Array.isArray(sourceRegistration.status_logs)
    ? [...sourceRegistration.status_logs]
    : [];
  sourceLogs.push({
    id: `log_${randomUUID().slice(0, 8)}`,
    status: "transferred",
    previous_status: sourceRegistration.status,
    changed_at: nowIso,
    changed_by_id: approver?.id || stored.giver_member_id,
    changed_by_name: approver?.name || stored.giver_name,
    notes: `Ticket transferred to ${receiverName} (${receiverEmail}) via ${stored.document_number}`,
  });

  await patchFirestoreDoc(
    REGISTRATION_COLLECTION,
    sourceRegistration.id,
    {
      status: "transferred",
      active_transfer_id: null,
      transferred_out_transfer_id: stored.id,
      transferred_to_member_id: receiverMemberId,
      transferred_to_member_name: receiverName,
      transferred_to_member_email: receiverEmail,
      transferred_at: nowIso,
      status_logs: sourceLogs,
      updated_at: nowIso,
    },
    true,
    serviceToken,
  );

  // 2. Create target registration
  const targetStatus = sourceRegistration.status === "paid_and_registered" ? "paid_and_registered" : "approved";
  const targetRegistration: Record<string, unknown> = {
    id: targetRegId,
    event_id: event.id,
    event_title: event.title,
    event_picture_url: event.picture_url ?? sourceRegistration.event_picture_url ?? null,
    event_banner_url: event.banner_url ?? sourceRegistration.event_banner_url ?? null,
    member_id: receiverMemberId,
    member_name: receiverName,
    member_email: receiverEmail,
    member_phone: stored.receiver_phone || "",
    status: targetStatus,
    answers: (stored as unknown as { receiver_answers?: Record<string, unknown> }).receiver_answers || {},
    session_id: sourceRegistration.session_id ?? null,
    session_title: sourceRegistration.session_title ?? null,
    breakout_session_ids: sourceRegistration.breakout_session_ids ?? [],
    ticket_tier: sourceRegistration.ticket_tier ?? undefined,
    ticket_id: sourceRegistration.ticket_id ?? null,
    ticket_name: sourceRegistration.ticket_name ?? null,
    ticket_type: sourceRegistration.ticket_type ?? undefined,
    ticket_price: sourceRegistration.ticket_price ?? undefined,
    accessibility_status:
      ((stored as unknown as { receiver_accessibility_status?: string })
        .receiver_accessibility_status as AccessibilityStatus) || "none",
    accessibility_needs: (stored as unknown as { receiver_accessibility_needs?: AccessibilityNeedOption[] })
      .receiver_accessibility_needs,
    accessibility_notes: (stored as unknown as { receiver_accessibility_notes?: string }).receiver_accessibility_notes,
    registered_at: nowIso,
    registered_at_millis: Date.now(),
    reviewed_at: nowIso,
    reviewed_by_id: approver?.id || "ticket-transfer",
    reviewed_by_name: approver?.name || "Ticket Transfer System",
    transferred_from_registration_id: sourceRegistration.id,
    transferred_from_transfer_id: stored.id,
    transferred_from_member_name: stored.giver_name,
    transferred_from_member_email: stored.giver_email,
    status_logs: [
      {
        id: `log_${randomUUID().slice(0, 8)}`,
        status: targetStatus,
        changed_at: nowIso,
        changed_by_id: approver?.id || receiverMemberId,
        changed_by_name: approver?.name || receiverName,
        notes: `Received via ticket transfer ${stored.document_number} from ${stored.giver_name}`,
      },
    ],
    updated_at: nowIso,
  };

  const targetWriteRes = await patchFirestoreDocDetailed(
    REGISTRATION_COLLECTION,
    targetRegId,
    targetRegistration,
    false,
    serviceToken,
  );
  if (!targetWriteRes.ok) {
    return { success: false, error: targetWriteRes.error || "Failed to create receiver registration." };
  }

  // 3. Update transfer record -> "completed"
  await patchFirestoreDoc(
    TRANSFER_COLLECTION,
    stored.id,
    {
      status: "completed",
      target_registration_id: targetRegId,
      completed_at: nowIso,
      approved_by_id: approver?.id ?? stored.approved_by_id,
      approved_by_name: approver?.name ?? stored.approved_by_name,
      approved_at: approver ? nowIso : stored.approved_at,
      pdf_r2_key: pdfUpload.item.key,
      pdf_url: pdfUpload.item.url,
      pdf_sha256: pdfResult.sha256,
      ecert_status: pdfResult.ecertStatus,
      ecert_subject_cn: pdfResult.ecertSubjectCn ?? null,
      ecert_serial: pdfResult.ecertSerial ?? null,
      updated_at: nowIso,
    },
    true,
    serviceToken,
  );

  // 4. Sync Bevy best-effort (remove giver, approve receiver)
  removeAttendeeFromBevyAction({
    eventId: event.id,
    attendeeId: sourceRegistration.bevy_attendee_id,
    attendeeEmail: stored.giver_email,
  }).catch((err) => console.warn("[completeTicketTransferInternal] Bevy remove warning:", err));

  const webhookPayload = buildApprovedAttendeePayload(targetRegistration as unknown as FirestoreRegistration, event);
  approveAttendeeWebhookAction(webhookPayload).catch((err) =>
    console.warn("[completeTicketTransferInternal] Bevy approve warning:", err),
  );

  // 5. Notify both parties
  const verifyUrl = `https://gdgjakarta.com/ticket-transfer/${stored.id}/verify`;
  const giverNames = splitFirstLastName(stored.giver_name);
  const receiverNames = splitFirstLastName(receiverName);

  await Promise.allSettled([
    sendEmailDirectInternal({
      first_name: giverNames.firstName,
      last_name: giverNames.lastName,
      email: stored.giver_email,
      subjectEmail: `Ticket Transfer Completed: ${event.title} (${stored.document_number})`,
      bodyEmail: `<p>Hi ${escapeHtml(stored.giver_name)},</p><p>Your ticket transfer for <strong>${escapeHtml(event.title)}</strong> to <strong>${escapeHtml(receiverName)}</strong> is now complete.</p><p>Signed Acknowledgement PDF: <a href="${pdfUpload.item.url}">Download PDF</a> | <a href="${verifyUrl}">Verify Document</a></p>`,
    }),
    sendEmailDirectInternal({
      first_name: receiverNames.firstName,
      last_name: receiverNames.lastName,
      email: receiverEmail,
      subjectEmail: `Ticket Transfer Confirmed: ${event.title} (${stored.document_number})`,
      bodyEmail: `<p>Hi ${escapeHtml(receiverName)},</p><p>Your ticket for <strong>${escapeHtml(event.title)}</strong> from <strong>${escapeHtml(stored.giver_name)}</strong> is now active under Google Developer Group (GDG) Jakarta.</p><p>Signed Acknowledgement PDF: <a href="${pdfUpload.item.url}">Download PDF</a> | <a href="${verifyUrl}">Verify Document</a></p>`,
    }),
  ]);

  return {
    success: true,
    targetRegistrationId: targetRegId,
    pdfUrl: pdfUpload.item.url,
  };
}

export async function acceptTicketTransferAction(
  input: AcceptTicketTransferInput,
): Promise<AcceptTicketTransferResult> {
  const parsed = acceptTransferSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || "Invalid claim submission." };
  }

  const caller = await resolveVerifiedMemberCaller();
  if (!caller) {
    return { success: false, error: "Please sign in with your Google account to claim this ticket." };
  }

  const sigCheck = validateSignaturePngDataUrl(parsed.data.signatureDataUrl);
  if (!sigCheck.valid) {
    return { success: false, error: sigCheck.error };
  }

  const serviceToken = await getFirestoreServiceToken();
  const rawTransfer = await getFirestoreDoc(TRANSFER_COLLECTION, parsed.data.transferId, serviceToken);
  if (!rawTransfer) {
    return { success: false, error: "Ticket transfer not found." };
  }
  const stored = { id: parsed.data.transferId, ...rawTransfer } as unknown as StoredTicketTransferDoc;

  if (!verifyScopedTokenHash(ticketTransferTokenScope(stored.id), parsed.data.token, stored.claim_token_hash)) {
    return { success: false, error: "Invalid or unauthorized claim token." };
  }

  if (stored.status !== "awaiting_receiver") {
    return { success: false, error: `This transfer cannot be claimed (current status: ${stored.status}).` };
  }

  if (Date.now() > Date.parse(stored.expires_at)) {
    return { success: false, error: "This ticket transfer invitation has expired." };
  }

  if (caller.email !== stored.intended_receiver_email.toLowerCase().trim()) {
    return {
      success: false,
      error: `Please sign in as ${stored.intended_receiver_email} to claim this ticket.`,
    };
  }

  const [rawEvent, rawSourceReg] = await Promise.all([
    getFirestoreDoc(EVENT_COLLECTION, stored.event_id, serviceToken),
    getFirestoreDoc(REGISTRATION_COLLECTION, stored.source_registration_id, serviceToken),
  ]);
  if (!rawEvent || !rawSourceReg) {
    return { success: false, error: "Event or source registration no longer exists." };
  }
  const event = { id: stored.event_id, ...rawEvent } as unknown as FirestoreEvent;
  const sourceRegistration = { id: stored.source_registration_id, ...rawSourceReg } as unknown as FirestoreRegistration;

  const uploadRes = await uploadMediaObject(
    `${R2_TRANSFER_PREFIX}/${stored.id}`,
    "receiver-signature.png",
    sigCheck.bytes,
    {
      contentType: "image/png",
      customMetadata: {
        transferId: stored.id,
        role: "receiver",
      },
    },
  );
  if (!uploadRes.success || !uploadRes.item) {
    return { success: false, error: uploadRes.error || "Failed to store receiver signature." };
  }

  const nowIso = new Date().toISOString();
  const nextStatus: TicketTransferStatus = stored.requires_approval ? "pending_approval" : "awaiting_receiver";

  const receiverPatch: Record<string, unknown> = {
    receiver_member_id: caller.uid,
    receiver_name: parsed.data.receiverName,
    receiver_email: caller.email,
    receiver_phone: parsed.data.receiverPhone,
    receiver_signature_r2_key: uploadRes.item.key,
    receiver_signature_mode: parsed.data.signatureMode,
    receiver_signed_at: nowIso,
    receiver_consent_accepted: true,
    receiver_accessibility_status: parsed.data.accessibilityStatus,
    receiver_accessibility_notes: parsed.data.accessibilityNeeds || "",
    receiver_answers: parsed.data.answers || {},
    status: nextStatus,
    updated_at: nowIso,
  };

  await patchFirestoreDoc(TRANSFER_COLLECTION, stored.id, receiverPatch, true, serviceToken);

  const updatedStored: StoredTicketTransferDoc = {
    ...stored,
    ...(receiverPatch as Partial<StoredTicketTransferDoc>),
  };

  if (stored.requires_approval) {
    return {
      success: true,
      status: "pending_approval",
      transferId: stored.id,
    };
  }

  const completion = await completeTicketTransferInternal({
    stored: updatedStored,
    event,
    sourceRegistration,
    receiverSignatureBytes: sigCheck.bytes,
    serviceToken,
  });

  if (!completion.success) {
    return { success: false, error: completion.error };
  }

  return {
    success: true,
    status: "completed",
    transferId: stored.id,
    targetRegistrationId: completion.targetRegistrationId,
    pdfUrl: completion.pdfUrl,
  };
}

export async function cancelTicketTransferAction(
  transferId: string,
  reason?: string,
): Promise<{ success: boolean; error?: string }> {
  if (!transferId?.trim()) {
    return { success: false, error: "Transfer ID is required." };
  }

  const [caller, isOrganizer] = await Promise.all([resolveVerifiedMemberCaller(), isAuthorizedOrganizerSession()]);
  if (!caller && !isOrganizer) {
    return { success: false, error: "Unauthorized." };
  }

  const serviceToken = await getFirestoreServiceToken();
  const rawTransfer = await getFirestoreDoc(TRANSFER_COLLECTION, transferId.trim(), serviceToken);
  if (!rawTransfer) {
    return { success: false, error: "Ticket transfer not found." };
  }
  const stored = { id: transferId.trim(), ...rawTransfer } as unknown as StoredTicketTransferDoc;

  if (!isOrganizer && caller?.uid !== stored.giver_member_id && caller?.email !== stored.giver_email.toLowerCase()) {
    return {
      success: false,
      error: "Unauthorized: Only the transfer initiator or an organizer can cancel this transfer.",
    };
  }

  if (stored.status !== "awaiting_receiver" && stored.status !== "pending_approval") {
    return { success: false, error: `Cannot cancel transfer in status "${stored.status}".` };
  }

  const nowIso = new Date().toISOString();
  await patchFirestoreDoc(
    TRANSFER_COLLECTION,
    stored.id,
    {
      status: "cancelled",
      cancelled_at: nowIso,
      cancellation_reason: reason?.trim() || undefined,
      updated_at: nowIso,
    },
    true,
    serviceToken,
  );

  await patchFirestoreDoc(
    REGISTRATION_COLLECTION,
    stored.source_registration_id,
    { active_transfer_id: null, updated_at: nowIso },
    true,
    serviceToken,
  );

  return { success: true };
}

export async function reviewTicketTransferAction(
  transferId: string,
  decision: "approve" | "reject",
  notes?: string,
): Promise<{
  success: boolean;
  status?: TicketTransferStatus;
  targetRegistrationId?: string;
  pdfUrl?: string;
  error?: string;
}> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer session required." };
  }

  const caller = await resolveVerifiedMemberCaller();
  const actorId = caller?.uid || "organizer";
  const actorName = caller?.name || "GDG Jakarta Organizer";

  const serviceToken = await getFirestoreServiceToken();
  const rawTransfer = await getFirestoreDoc(TRANSFER_COLLECTION, transferId.trim(), serviceToken);
  if (!rawTransfer) {
    return { success: false, error: "Ticket transfer not found." };
  }
  const stored = { id: transferId.trim(), ...rawTransfer } as unknown as StoredTicketTransferDoc;

  if (stored.status !== "pending_approval") {
    return { success: false, error: `Transfer is not pending approval (current status: ${stored.status}).` };
  }

  const nowIso = new Date().toISOString();

  if (decision === "reject") {
    await patchFirestoreDoc(
      TRANSFER_COLLECTION,
      stored.id,
      {
        status: "rejected",
        rejected_by_id: actorId,
        rejected_by_name: actorName,
        rejected_at: nowIso,
        rejection_reason: notes?.trim() || undefined,
        updated_at: nowIso,
      },
      true,
      serviceToken,
    );

    await patchFirestoreDoc(
      REGISTRATION_COLLECTION,
      stored.source_registration_id,
      { active_transfer_id: null, updated_at: nowIso },
      true,
      serviceToken,
    );

    const giverNames = splitFirstLastName(stored.giver_name);
    await sendEmailDirectInternal({
      first_name: giverNames.firstName,
      last_name: giverNames.lastName,
      email: stored.giver_email,
      subjectEmail: `Ticket Transfer Declined: ${stored.event_title} (${stored.document_number})`,
      bodyEmail: `<p>Hi ${escapeHtml(stored.giver_name)},</p><p>Your ticket transfer request (${escapeHtml(stored.document_number)}) for <strong>${escapeHtml(stored.event_title)}</strong> was not approved by the organizers.${notes?.trim() ? ` Reason: ${escapeHtml(notes.trim())}` : ""}</p><p>Your original ticket remains active.</p>`,
    }).catch(() => {
      /* non-fatal */
    });

    return { success: true, status: "rejected" };
  }

  const [rawEvent, rawSourceReg] = await Promise.all([
    getFirestoreDoc(EVENT_COLLECTION, stored.event_id, serviceToken),
    getFirestoreDoc(REGISTRATION_COLLECTION, stored.source_registration_id, serviceToken),
  ]);
  if (!rawEvent || !rawSourceReg) {
    return { success: false, error: "Event or source registration not found." };
  }
  const event = { id: stored.event_id, ...rawEvent } as unknown as FirestoreEvent;
  const sourceRegistration = { id: stored.source_registration_id, ...rawSourceReg } as unknown as FirestoreRegistration;

  if (!stored.receiver_signature_r2_key) {
    return { success: false, error: "Receiver signature is missing." };
  }
  const receiverSigBytes = await readR2PngBytes(stored.receiver_signature_r2_key);
  if (!receiverSigBytes) {
    return { success: false, error: "Failed to load receiver signature from storage." };
  }

  const completion = await completeTicketTransferInternal({
    stored,
    event,
    sourceRegistration,
    receiverSignatureBytes: receiverSigBytes,
    serviceToken,
    approver: { id: actorId, name: actorName },
  });

  if (!completion.success) {
    return { success: false, error: completion.error };
  }

  return {
    success: true,
    status: "completed",
    targetRegistrationId: completion.targetRegistrationId,
    pdfUrl: completion.pdfUrl,
  };
}

const updateConfigSchema = z.object({
  ticket_transfer_enabled: z.boolean(),
  ticket_transfer_requires_approval: z.boolean(),
  ticket_transfer_deadline: z.string().nullable(),
  ticket_transfer_terms: z.string().max(10000).nullable(),
});

export async function updateEventTransferConfigAction(
  eventId: string,
  config: {
    ticket_transfer_enabled: boolean;
    ticket_transfer_requires_approval: boolean;
    ticket_transfer_deadline: string | null;
    ticket_transfer_terms: string | null;
  },
): Promise<{ success: boolean; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer session required." };
  }

  const parsed = updateConfigSchema.safeParse(config);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || "Invalid transfer configuration." };
  }

  const serviceToken = await getFirestoreServiceToken();
  const ok = await patchFirestoreDoc(
    EVENT_COLLECTION,
    eventId.trim(),
    {
      ...parsed.data,
      updated_at: new Date().toISOString(),
    },
    true,
    serviceToken,
  );

  return ok ? { success: true } : { success: false, error: "Failed to update event transfer configuration." };
}

export interface TicketTransferVerificationData {
  id: string;
  document_number: string;
  status: TicketTransferStatus;
  event_id: string;
  event_title: string;
  event_date?: string;
  event_location?: string;
  ticket_name?: string;
  giver_name: string;
  giver_signed_at: string;
  receiver_name?: string;
  receiver_signed_at?: string;
  approved_by_name?: string;
  approved_at?: string;
  completed_at?: string;
  pdf_url?: string;
  pdf_sha256?: string;
  ecert_status?: "signed" | "signed_p12" | "hash_only";
  ecert_subject_cn?: string;
  ecert_serial?: string;
}

export async function getTicketTransferVerificationAction(
  transferId: string,
): Promise<{ success: boolean; verification?: TicketTransferVerificationData; error?: string }> {
  if (!transferId?.trim()) {
    return { success: false, error: "Transfer ID is required." };
  }

  const serviceToken = await getFirestoreServiceToken();
  const rawTransfer = await getFirestoreDoc(TRANSFER_COLLECTION, transferId.trim(), serviceToken);
  if (!rawTransfer) {
    return { success: false, error: "Ticket transfer record not found." };
  }

  const stored = { id: transferId.trim(), ...rawTransfer } as unknown as StoredTicketTransferDoc;
  return {
    success: true,
    verification: {
      id: stored.id,
      document_number: stored.document_number,
      status: stored.status,
      event_id: stored.event_id,
      event_title: stored.event_title,
      event_date: stored.event_date,
      event_location: stored.event_location,
      ticket_name: stored.ticket_name,
      giver_name: stored.giver_name,
      giver_signed_at: stored.giver_signed_at,
      receiver_name: stored.receiver_name || stored.intended_receiver_name,
      receiver_signed_at: stored.receiver_signed_at,
      approved_by_name: stored.approved_by_name,
      approved_at: stored.approved_at,
      completed_at: stored.completed_at,
      pdf_url: stored.pdf_url,
      pdf_sha256: stored.pdf_sha256,
      ecert_status: stored.ecert_status,
      ecert_subject_cn: stored.ecert_subject_cn,
      ecert_serial: stored.ecert_serial,
    },
  };
}

export async function getMemberTicketTransfersAction(): Promise<{
  success: boolean;
  sent: TicketTransferRecord[];
  received: TicketTransferRecord[];
  error?: string;
}> {
  const caller = await resolveVerifiedMemberCaller();
  if (!caller) {
    return { success: false, sent: [], received: [], error: "Please sign in to view your ticket transfers." };
  }

  const serviceToken = await getFirestoreServiceToken();
  const [sentDocs, receivedByUid, receivedByEmail] = await Promise.all([
    queryFirestoreDocs<StoredTicketTransferDoc>(
      TRANSFER_COLLECTION,
      [{ fieldFilter: { field: { fieldPath: "giver_member_id" }, op: "EQUAL", value: { stringValue: caller.uid } } }],
      100,
      serviceToken,
    ),
    queryFirestoreDocs<StoredTicketTransferDoc>(
      TRANSFER_COLLECTION,
      [
        {
          fieldFilter: { field: { fieldPath: "receiver_member_id" }, op: "EQUAL", value: { stringValue: caller.uid } },
        },
      ],
      100,
      serviceToken,
    ),
    queryFirestoreDocs<StoredTicketTransferDoc>(
      TRANSFER_COLLECTION,
      [
        {
          fieldFilter: {
            field: { fieldPath: "intended_receiver_email" },
            op: "EQUAL",
            value: { stringValue: caller.email },
          },
        },
      ],
      100,
      serviceToken,
    ),
  ]);

  const receivedMap = new Map<string, TicketTransferRecord>();
  for (const doc of [...receivedByUid, ...receivedByEmail]) {
    receivedMap.set(doc.id, stripInternalTransferFields(doc));
  }

  const sortDesc = (a: TicketTransferRecord, b: TicketTransferRecord) => b.created_at.localeCompare(a.created_at);

  return {
    success: true,
    sent: sentDocs.map(stripInternalTransferFields).sort(sortDesc),
    received: Array.from(receivedMap.values()).sort(sortDesc),
  };
}

export async function getEventTicketTransfersAction(
  eventId: string,
): Promise<{ success: boolean; transfers: TicketTransferRecord[]; error?: string }> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, transfers: [], error: "Unauthorized: Organizer session required." };
  }

  if (!eventId?.trim()) {
    return { success: false, transfers: [], error: "Event ID is required." };
  }

  const serviceToken = await getFirestoreServiceToken();
  const docs = await queryFirestoreDocs<StoredTicketTransferDoc>(
    TRANSFER_COLLECTION,
    [{ fieldFilter: { field: { fieldPath: "event_id" }, op: "EQUAL", value: { stringValue: eventId.trim() } } }],
    500,
    serviceToken,
  );

  const transfers = docs.map(stripInternalTransferFields).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { success: true, transfers };
}
