"use server";

import { revalidatePath } from "next/cache";

import { validateEmailRecipients } from "@/lib/email-recipients";
import { getResmiEMeteraiInfo, inspectResmiEMeteraiStatus, submitResmiEMeteraiStamp } from "@/lib/pdf/resmi-emeterai";
import { inspectConfiguredCertificate } from "@/lib/pdf/sign-pdf";
import { deleteMediaObject, getMediaBucket } from "@/lib/r2/client";
import { extractApiMessage } from "@/lib/utils";
import type {
  EMeteraiProviderStatus,
  PartnerSignedDocument,
  PartnerSignedDocumentStatus,
  SigningCertificateStatus,
} from "@/types/partner-signage";

import { isAuthorizedExecutiveOrganizerSession } from "./auth-guard";
import { sendEmailDirectInternal } from "./email-template-actions";
import { finalizeEMeteraiDocument, readStagedEMeteraiManifest } from "./emeterai-finalizer";
import {
  deleteFirestoreDoc,
  getFirestoreDoc,
  getFirestoreServiceToken,
  patchFirestoreDoc,
  queryFirestoreDocs,
} from "./firestore-admin";

const PARTNER_SIGNED_TOKEN_REGEX = /^(?:psgn_)?[a-f0-9]{32}$/;

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Organizer: Inspects the configured X.509 PKCS#7 e-certificate status (without exposing private key data).
 */
export async function getSigningCertificateStatusAction(): Promise<{
  success: boolean;
  status?: SigningCertificateStatus;
  error?: string;
}> {
  try {
    if (!(await isAuthorizedExecutiveOrganizerSession())) {
      return { success: false, error: "Unauthorized." };
    }
    return {
      success: true,
      status: inspectConfiguredCertificate(),
    };
  } catch (err) {
    return {
      success: false,
      error: extractApiMessage(err, "Failed to inspect e-certificate status."),
    };
  }
}

/**
 * Organizer: Inspects Resmi.ID e-Meterai configuration status (live / test / unconfigured) without exposing keys.
 */
export async function getEMeteraiProviderStatusAction(): Promise<{
  success: boolean;
  status?: EMeteraiProviderStatus;
  error?: string;
}> {
  try {
    if (!(await isAuthorizedExecutiveOrganizerSession())) {
      return { success: false, error: "Unauthorized." };
    }
    const status = inspectResmiEMeteraiStatus();
    if (status.configured) {
      const info = await getResmiEMeteraiInfo();
      status.priceIdr = info.priceIdr;
    }
    return {
      success: true,
      status,
    };
  } catch (err) {
    return {
      success: false,
      error: extractApiMessage(err, "Failed to inspect Resmi.ID e-Meterai status."),
    };
  }
}

/**
 * Organizer: Polls Resmi.ID (or staged R2 manifest) for a document's e-Meterai status and finalizes into R2 when ready.
 */
export async function syncPartnerEMeteraiStatusAction(docId: string): Promise<{
  success: boolean;
  document?: PartnerSignedDocument;
  error?: string;
}> {
  try {
    if (!(await isAuthorizedExecutiveOrganizerSession())) {
      return { success: false, error: "Unauthorized." };
    }

    const res = await finalizeEMeteraiDocument(docId);
    if (!res.ok) {
      return { success: false, document: res.document, error: res.error };
    }
    return { success: true, document: res.document };
  } catch (err) {
    return {
      success: false,
      error: extractApiMessage(err, "Failed to sync e-Meterai status."),
    };
  }
}

/**
 * Organizer: Retries Resmi.ID e-Meterai stamping for a failed document using the saved pre-stamped PDF in R2.
 */
export async function retryPartnerEMeteraiStampAction(docId: string): Promise<{
  success: boolean;
  document?: PartnerSignedDocument;
  error?: string;
}> {
  try {
    if (!(await isAuthorizedExecutiveOrganizerSession())) {
      return { success: false, error: "Unauthorized." };
    }

    const cleanId = docId.trim();
    if (!cleanId) {
      return { success: false, error: "Document ID is required." };
    }

    const providerStatus = inspectResmiEMeteraiStatus();
    if (!providerStatus.configured || providerStatus.mode === "unconfigured") {
      return { success: false, error: "RESMI_API_KEY is not configured." };
    }

    const serviceToken = await getFirestoreServiceToken();
    const rawDoc = await getFirestoreDoc("partner_signed_documents", cleanId, serviceToken);
    if (!rawDoc) {
      return { success: false, error: "Signed document record not found." };
    }
    const doc = rawDoc as unknown as PartnerSignedDocument;

    if (doc.emeterai_status !== "failed") {
      return { success: false, error: "Only failed e-Meterai stamping jobs can be retried." };
    }
    if (!doc.emeterai_placement) {
      return { success: false, error: "Original e-Meterai placement coordinates are missing." };
    }

    let pdfBytes: Uint8Array | null = null;
    if (doc.signed_pdf_key) {
      const bucket = await getMediaBucket();
      const obj = await bucket.get(doc.signed_pdf_key);
      if (obj) {
        pdfBytes = new Uint8Array(await obj.arrayBuffer());
      }
    }

    if (!pdfBytes && doc.signed_pdf_url) {
      const res = await fetch(doc.signed_pdf_url, { cache: "no-store" });
      if (res.ok) {
        pdfBytes = new Uint8Array(await res.arrayBuffer());
      }
    }

    if (!pdfBytes || pdfBytes.byteLength === 0) {
      return { success: false, error: "Could not load pre-stamped PDF bytes from storage to retry." };
    }

    const submitRes = await submitResmiEMeteraiStamp({
      pdfBytes,
      fileName: doc.signed_file_name || "partner-document-signed.pdf",
      documentType: doc.emeterai_doc_type || "Surat Perjanjian",
      placement: doc.emeterai_placement,
      idempotencyKey: `${doc.id}-retry-${Date.now()}`,
    });

    const now = new Date().toISOString();
    const updates: Partial<PartnerSignedDocument> = {
      emeterai_status: submitRes.status,
      emeterai_provider: "resmi_id",
      emeterai_mode: providerStatus.mode,
      emeterai_request_id: (submitRes.requestId || doc.emeterai_request_id || "").slice(0, 150),
      emeterai_serial_number: (submitRes.serialNumber || doc.emeterai_serial_number || "").slice(0, 128),
      emeterai_price_idr: submitRes.priceIdr,
      emeterai_error: (submitRes.error || "").slice(0, 500),
      updated_at: now,
    };

    const ok = await patchFirestoreDoc(
      "partner_signed_documents",
      cleanId,
      updates as Record<string, unknown>,
      true,
      serviceToken,
    );
    if (!ok) {
      return { success: false, error: "Failed to save retry state in Firestore." };
    }

    if (submitRes.status === "stamped" && submitRes.requestId) {
      const finalized = await finalizeEMeteraiDocument(cleanId, {
        status: "stamped",
        serialNumber: submitRes.serialNumber,
      });
      if (finalized.ok && finalized.document) {
        return { success: true, document: finalized.document };
      }
    }

    revalidatePath("/dashboard/partnership");
    return {
      success: submitRes.ok,
      document: { ...doc, ...updates },
      error: submitRes.error,
    };
  } catch (err) {
    return {
      success: false,
      error: extractApiMessage(err, "Failed to retry e-Meterai stamping."),
    };
  }
}

/**
 * Organizer: Lists partner signed PDFs from Firestore with optional filtering by sponsorId or eventId.
 */
export async function getPartnerSignedDocumentsAction(filters?: { sponsorId?: string; eventId?: string }): Promise<{
  success: boolean;
  documents?: PartnerSignedDocument[];
  error?: string;
}> {
  try {
    if (!(await isAuthorizedExecutiveOrganizerSession())) {
      return { success: false, error: "Unauthorized." };
    }

    const queryFilters: Array<{
      fieldFilter: {
        field: { fieldPath: string };
        op: string;
        value: Record<string, unknown>;
      };
    }> = [];

    if (filters?.sponsorId) {
      queryFilters.push({
        fieldFilter: {
          field: { fieldPath: "sponsor_id" },
          op: "EQUAL",
          value: { stringValue: String(filters.sponsorId) },
        },
      });
    }

    if (filters?.eventId) {
      queryFilters.push({
        fieldFilter: {
          field: { fieldPath: "event_id" },
          op: "EQUAL",
          value: { stringValue: String(filters.eventId) },
        },
      });
    }

    const serviceToken = await getFirestoreServiceToken();
    const docs =
      (await queryFirestoreDocs<PartnerSignedDocument>(
        "partner_signed_documents",
        queryFilters,
        undefined,
        serviceToken,
      )) || [];
    docs.sort((a, b) => (b.signed_at || b.created_at || "").localeCompare(a.signed_at || a.created_at || ""));

    return { success: true, documents: docs };
  } catch (err) {
    return {
      success: false,
      error: extractApiMessage(err, "Failed to load signed partner documents."),
    };
  }
}

/**
 * Public: Retrieves a signed document verification record by its opaque token for /partnership/signed-documents/[token].
 */
export async function getPublicPartnerSignedDocumentByTokenAction(token: string): Promise<{
  success: boolean;
  document?: PartnerSignedDocument | null;
  error?: string;
}> {
  try {
    const cleanToken = token?.trim() ?? "";
    if (!PARTNER_SIGNED_TOKEN_REGEX.test(cleanToken)) {
      return { success: false, error: "Invalid verification token." };
    }

    const docId = cleanToken.startsWith("psgn_") ? cleanToken : `psgn_${cleanToken}`;
    const serviceToken = await getFirestoreServiceToken();

    let doc = (await getFirestoreDoc(
      "partner_signed_documents",
      docId,
      serviceToken,
    )) as unknown as PartnerSignedDocument | null;
    if (!doc) {
      doc = (await getFirestoreDoc(
        "partner_signed_documents",
        cleanToken,
        serviceToken,
      )) as unknown as PartnerSignedDocument | null;
    }

    if (!doc || (doc.token !== cleanToken && doc.id !== cleanToken)) {
      return { success: false, error: "Signed document record not found or invalid verification link." };
    }

    if (doc.emeterai_request_id && (doc.emeterai_status === "queued" || doc.emeterai_status === "processing")) {
      try {
        const staged = await readStagedEMeteraiManifest(doc.emeterai_request_id);
        if (staged?.status === "stamped" && staged.stagedPdfUrl && staged.stagedSha256) {
          doc = {
            ...doc,
            signed_pdf_url: staged.stagedPdfUrl,
            signed_pdf_key: staged.stagedPdfKey || doc.signed_pdf_key,
            signed_file_name: staged.stagedFileName || doc.signed_file_name,
            signed_pdf_size_bytes: staged.stagedSizeBytes || doc.signed_pdf_size_bytes,
            signed_sha256: staged.stagedSha256,
            emeterai_status: "stamped",
            emeterai_serial_number: staged.serialNumber || doc.emeterai_serial_number || "",
            emeterai_stamped_at: staged.stampedAt || doc.emeterai_stamped_at,
          };
        }
      } catch {
        // Never block public verification if R2 staging lookup fails
      }
    }

    return { success: true, document: doc };
  } catch (err) {
    return {
      success: false,
      error: extractApiMessage(err, "Failed to load signed document verification details."),
    };
  }
}

/**
 * Organizer: Dispatches the signed PDF bucket URL and verification link to a partner via n8n email webhook.
 */
export async function sendPartnerSignedDocumentEmailAction(input: {
  docId: string;
  recipientEmail: string;
  cc?: string;
  bcc?: string;
  customSubject?: string;
  customMessage?: string;
}): Promise<{
  success: boolean;
  document?: PartnerSignedDocument;
  error?: string;
}> {
  try {
    if (!(await isAuthorizedExecutiveOrganizerSession())) {
      return { success: false, error: "Unauthorized." };
    }

    const docId = input.docId.trim();
    if (!docId) {
      return { success: false, error: "Document ID is required." };
    }

    const serviceToken = await getFirestoreServiceToken();
    const rawDoc = await getFirestoreDoc("partner_signed_documents", docId, serviceToken);
    if (!rawDoc) {
      return { success: false, error: "Signed document record not found." };
    }
    const doc = rawDoc as unknown as PartnerSignedDocument;

    if (doc.emeterai_status === "queued" || doc.emeterai_status === "processing" || doc.emeterai_status === "failed") {
      return {
        success: false,
        error:
          "Cannot email partner while e-Meterai stamping is still in progress or failed. Wait for completion or retry stamping first.",
      };
    }

    const toValidation = validateEmailRecipients(input.recipientEmail || doc.contact_email || "", {
      required: true,
      label: "Recipient email",
    });
    if (!toValidation.valid) {
      return { success: false, error: toValidation.error || "Valid recipient email is required." };
    }
    const ccValidation = validateEmailRecipients(input.cc, { required: false, label: "CC" });
    if (!ccValidation.valid) {
      return { success: false, error: ccValidation.error || "Invalid CC email address." };
    }
    const bccValidation = validateEmailRecipients(input.bcc, { required: false, label: "BCC" });
    if (!bccValidation.valid) {
      return { success: false, error: bccValidation.error || "Invalid BCC email address." };
    }
    const targetEmail = toValidation.formatted;

    const verifyUrl = `https://gdgjakarta.com/partnership/signed-documents/${doc.token}`;
    const subject =
      input.customSubject?.trim() || `Signed Document: ${doc.document_title} — ${doc.company_name} | GDG Jakarta`;

    const greetingName = escapeHtml(doc.contact_name || doc.company_name || "Partner");
    const safeDocTitle = escapeHtml(doc.document_title);
    const safeCompany = escapeHtml(doc.company_name);
    const safeSignerName = escapeHtml(doc.signer_name);
    const safeSignerTitle = escapeHtml(doc.signer_title || "GDG Jakarta Organizer");
    const signedDateFormatted = new Date(doc.signed_at).toLocaleString("en-GB", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const ecertBadgeText =
      doc.ecert_status === "signed_p12"
        ? "X.509 PKCS#7 Digital E-Certificate"
        : "SHA-256 Tamper-Evident Integrity Seal";
    const shaSnippet = doc.signed_sha256 ? `${doc.signed_sha256.slice(0, 16)}...${doc.signed_sha256.slice(-8)}` : "-";

    const keepSafeInlineStyles = (styleVal: string): string => {
      const kept: string[] = [];
      for (const decl of styleVal.split(";")) {
        const [rawProp, ...rawRest] = decl.split(":");
        if (!rawProp || rawRest.length === 0) continue;
        const prop = rawProp.trim().toLowerCase();
        const val = rawRest.join(":").trim();
        if (
          (prop === "font-weight" && /^(?:bold|bolder|[6-9]00)$/i.test(val)) ||
          (prop === "font-style" && /^italic$/i.test(val)) ||
          (prop === "text-decoration" && /\bunderline\b/i.test(val))
        ) {
          kept.push(`${prop}:${val}`);
        }
      }
      return kept.length > 0 ? ` style="${kept.join(";")}"` : "";
    };

    const sanitizeEmailNoteHtml = (raw: string): string => {
      let cleaned = raw
        .replace(/<(script|iframe|object|embed|style|form|input|button)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
        .replace(/<(script|iframe|object|embed|style|form|input|button)\b[^>]*\/?>/gi, "")
        .replace(/<\/?font\b[^>]*>/gi, "")
        .replace(/\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi, (_, d, s, u) =>
          keepSafeInlineStyles(d ?? s ?? u ?? ""),
        )
        .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
        .replace(/javascript:/gi, "");

      // Preserve blank lines (<div><br></div>, <p><br></p>, &nbsp;) that email clients otherwise collapse
      cleaned = cleaned.replace(
        /<(div|p)\b[^>]*>((?:\s|<br\s*\/?>|&nbsp;|\u00a0)+)<\/\1>/gi,
        (match, _tag, inner: string) => {
          if (!/(?:<br\s*\/?>|&nbsp;|\u00a0)/i.test(inner)) return match;
          const brCount = (inner.match(/<br\s*\/?>/gi) || []).length;
          const height = Math.max(1, brCount) * 14;
          return `<div style="height:${height}px;line-height:${height}px;font-size:1px;">&nbsp;</div>`;
        },
      );

      // Give <p> explicit inline bottom margin because email clients often reset default <p> margins to 0
      cleaned = cleaned.replace(/<p\b([^>]*)>/gi, (_match, attrs: string) => {
        if (/\sstyle\s*=\s*"/i.test(attrs)) {
          return `<p${attrs.replace(/\sstyle\s*=\s*"/i, ' style="margin:0 0 12px 0;')}>`;
        }
        return `<p${attrs} style="margin:0 0 12px 0;">`;
      });

      const hasBlockHtml = /<(?:p|div|ul|ol|li|br|table|h[1-6]|blockquote|hr)\b/i.test(cleaned);
      return hasBlockHtml ? cleaned : cleaned.replace(/\r?\n/g, "<br/>");
    };

    const introParagraph = input.customMessage?.trim()
      ? sanitizeEmailNoteHtml(input.customMessage.trim())
      : `Please find the countersigned PDF copy of <strong>${safeDocTitle}</strong> from <strong>Google Developer Group (GDG) Jakarta</strong>${doc.event_title ? ` regarding <strong>${escapeHtml(doc.event_title)}</strong>` : ""}. The document is cryptographically protected and ready for download via the direct link below.`;

    const htmlBody = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2937;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f6f9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;box-shadow:0 4px 12px rgba(0,0,0,0.04);">
          <tr>
            <td style="padding:28px 32px;background:linear-gradient(135deg,#1a73e8 0%,#0d47a1 100%);color:#ffffff;">
              <div style="font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;opacity:0.9;">Google Developer Group (GDG) Jakarta</div>
              <h1 style="margin:8px 0 0 0;font-size:21px;font-weight:700;line-height:1.3;">Signed Partnership Document</h1>
              <p style="margin:4px 0 0 0;font-size:13px;opacity:0.9;">${safeDocTitle}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;">Dear <strong>${greetingName}</strong>,</p>
              <div style="margin:0 0 20px 0;font-size:14px;line-height:1.6;color:#374151;">${introParagraph}</div>

              <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:24px;">
                <tr>
                  <td style="padding:16px 20px;">
                    <table width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;line-height:1.8;">
                      <tr>
                        <td style="color:#64748b;width:40%;">Document:</td>
                        <td style="font-weight:600;color:#0f172a;">${safeDocTitle}</td>
                      </tr>
                      <tr>
                        <td style="color:#64748b;">Partner / Organization:</td>
                        <td style="font-weight:600;color:#0f172a;">${safeCompany}</td>
                      </tr>
                      <tr>
                        <td style="color:#64748b;">Signed By:</td>
                        <td style="font-weight:600;color:#0f172a;">${safeSignerName} (${safeSignerTitle})</td>
                      </tr>
                      <tr>
                        <td style="color:#64748b;">Signed At:</td>
                        <td style="font-weight:600;color:#0f172a;">${escapeHtml(signedDateFormatted)} WIB</td>
                      </tr>
                      <tr>
                        <td style="color:#64748b;">E-Certificate:</td>
                        <td style="font-weight:600;color:#059669;">${ecertBadgeText}</td>
                      </tr>
                      <tr>
                        <td style="color:#64748b;">PDF SHA-256:</td>
                        <td style="font-family:monospace;font-size:12px;color:#0f172a;">${shaSnippet}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <table width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0 16px 0;">
                <tr>
                  <td align="center">
                    <a href="${doc.signed_pdf_url}" target="_blank" style="display:inline-block;background-color:#1a73e8;color:#ffffff;font-weight:600;font-size:14px;text-decoration:none;padding:14px 28px;border-radius:8px;">
                      Download Signed PDF
                    </a>
                  </td>
                </tr>
              </table>

              <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px 0;">
                <tr>
                  <td align="center">
                    <a href="${verifyUrl}" target="_blank" style="display:inline-block;color:#1a73e8;font-weight:600;font-size:13px;text-decoration:underline;">
                      Verify Digital E-Certificate &amp; Authenticity
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 10px 0;font-size:12px;line-height:1.6;color:#6b7280;">
                Direct PDF Bucket URL:<br/>
                <a href="${doc.signed_pdf_url}" style="color:#1a73e8;word-break:break-all;">${doc.signed_pdf_url}</a>
              </p>
              <p style="margin:0 0 12px 0;font-size:12px;line-height:1.6;color:#6b7280;">
                Authenticity Verification Portal:<br/>
                <a href="${verifyUrl}" style="color:#1a73e8;word-break:break-all;">${verifyUrl}</a>
              </p>

              <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0;" />
              <p style="margin:0;font-size:12px;color:#6b7280;line-height:1.5;">
                Warm regards,<br/>
                <strong>${safeSignerName}</strong><br/>
                ${safeSignerTitle} — Google Developer Group (GDG) Jakarta
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

    const [firstName, ...rest] = (doc.contact_name || doc.company_name || "Partner").trim().split(/\s+/);
    const lastName = rest.join(" ") || "-";

    const sendRes = await sendEmailDirectInternal({
      first_name: firstName || "Partner",
      last_name: lastName,
      email: targetEmail,
      cc: ccValidation.formatted || undefined,
      bcc: bccValidation.formatted || undefined,
      subjectEmail: subject,
      bodyEmail: htmlBody,
    });

    const now = new Date().toISOString();
    if (!sendRes.success) {
      await patchFirestoreDoc(
        "partner_signed_documents",
        docId,
        {
          email_status: "failed",
          updated_at: now,
        },
        true,
        serviceToken,
      );
      return { success: false, error: sendRes.error || "Failed to dispatch email via n8n." };
    }

    const nextStatus: PartnerSignedDocumentStatus = doc.status === "signed" ? "sent" : doc.status;
    const updates = {
      email_status: "sent" as const,
      email_sent_at: now,
      email_recipient: targetEmail,
      status: nextStatus,
      updated_at: now,
    };

    await patchFirestoreDoc("partner_signed_documents", docId, updates, true, serviceToken);
    revalidatePath("/dashboard/partnership");

    return {
      success: true,
      document: {
        ...doc,
        ...updates,
      },
    };
  } catch (err) {
    return {
      success: false,
      error: extractApiMessage(err, "Failed to send signed document email."),
    };
  }
}

/**
 * Organizer: Updates metadata fields (title, partner, contact email, event, signer) on an existing signed document
 * without replacing or re-signing the PDF file in R2.
 */
export async function updatePartnerSignedDocumentMetadataAction(input: {
  docId: string;
  documentTitle: string;
  sponsorId?: string | null;
  companyName: string;
  contactName?: string;
  contactEmail?: string;
  eventId?: string | null;
  eventTitle?: string;
  signerName: string;
  signerTitle?: string;
}): Promise<{
  success: boolean;
  document?: PartnerSignedDocument;
  error?: string;
}> {
  try {
    if (!(await isAuthorizedExecutiveOrganizerSession())) {
      return { success: false, error: "Unauthorized." };
    }

    const docId = input.docId.trim();
    if (!docId) {
      return { success: false, error: "Document ID is required." };
    }

    const serviceToken = await getFirestoreServiceToken();
    const rawDoc = await getFirestoreDoc("partner_signed_documents", docId, serviceToken);
    if (!rawDoc) {
      return { success: false, error: "Signed document record not found." };
    }
    const existing = rawDoc as unknown as PartnerSignedDocument;

    const cleanTitle = input.documentTitle.trim().slice(0, 200);
    const cleanCompany = input.companyName.trim().slice(0, 200);
    const cleanSignerName = input.signerName.trim().slice(0, 150);
    const cleanEmail = (input.contactEmail || "").trim().toLowerCase().slice(0, 150);

    if (!cleanTitle || !cleanCompany || !cleanSignerName) {
      return { success: false, error: "Document title, company name, and signer name are required." };
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { success: false, error: "Invalid partner email address." };
    }

    const updates = {
      document_title: cleanTitle,
      sponsor_id: input.sponsorId ?? null,
      company_name: cleanCompany,
      contact_name: (input.contactName || "").trim().slice(0, 150),
      contact_email: cleanEmail,
      event_id: input.eventId ?? null,
      event_title: (input.eventTitle || "").trim().slice(0, 300),
      signer_name: cleanSignerName,
      signer_title: (input.signerTitle || "GDG Jakarta Organizer").trim().slice(0, 150),
      updated_at: new Date().toISOString(),
    };

    const ok = await patchFirestoreDoc("partner_signed_documents", docId, updates, true, serviceToken);
    if (!ok) {
      return { success: false, error: "Failed to update document metadata." };
    }

    revalidatePath("/dashboard/partnership");
    revalidatePath(`/partnership/signed-documents/${existing.token}`);

    return {
      success: true,
      document: {
        ...existing,
        ...updates,
      },
    };
  } catch (err) {
    return {
      success: false,
      error: extractApiMessage(err, "Failed to update document metadata."),
    };
  }
}

/**
 * Organizer: Deletes both the signed PDF in R2 bucket storage and its Firestore metadata record.
 */
export async function deletePartnerSignedDocumentAction(docId: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    if (!(await isAuthorizedExecutiveOrganizerSession())) {
      return { success: false, error: "Unauthorized." };
    }

    const cleanId = docId.trim();
    if (!cleanId) {
      return { success: false, error: "Document ID is required." };
    }

    const serviceToken = await getFirestoreServiceToken();
    const rawDoc = await getFirestoreDoc("partner_signed_documents", cleanId, serviceToken);
    const doc = rawDoc as unknown as PartnerSignedDocument | null;

    if (doc?.signed_pdf_key) {
      await deleteMediaObject(doc.signed_pdf_key).catch((err) => {
        console.warn("[PartnerSignage] Failed to delete R2 object (continuing Firestore cleanup):", err);
      });
    }

    const deletedOk = await deleteFirestoreDoc("partner_signed_documents", cleanId, serviceToken);
    if (!deletedOk) {
      return { success: false, error: "Failed to delete signed document record." };
    }

    revalidatePath("/dashboard/partnership");
    if (doc?.token) {
      revalidatePath(`/partnership/signed-documents/${doc.token}`);
    }

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: extractApiMessage(err, "Failed to delete signed document."),
    };
  }
}
