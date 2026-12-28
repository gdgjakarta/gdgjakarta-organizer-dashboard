import { z } from "zod";

import {
  type CancelOrderDispatchResult,
  DEFAULT_PAYMENT_HEADER_EMAIL_URL,
  type DokuCancelOrderRequest,
  type DokuCancelOrderResponse,
  type DokuCheckStatusResponse,
  type DokuPaymentLinkRequest,
  type DokuPaymentLinkResponse,
  type DokuStatusCheckResult,
  isDokuPaymentSuccess,
  type PaymentDispatchResult,
  resolveCancelPaymentLinkWebhookUrl,
  resolveDokuNotificationWebhookUrl,
  resolvePaymentLinkWebhookUrl,
} from "@/lib/events/doku-payment";
import type { FirestoreRegistration, RegistrationStatusLog } from "@/lib/firestore/types";
import { assertSafeWebhookUrl } from "@/lib/security/webhook-validator";
import { extractApiMessage } from "@/lib/utils";
import {
  buildDokuCheckStatusHeaders,
  buildDokuNotificationHeaders,
  buildNotificationPayloadFromCheckStatus,
} from "@/server/doku-service";
import {
  commitFirestoreDocIfMatch,
  findRegistrationDoc,
  getFirestoreDoc,
  getFirestoreDocDetailed,
  getFirestoreServiceToken,
  recordPaymentTransaction,
  updateMerchandiseOrderFromPayment,
  updateRegistrationFromPayment,
} from "@/server/firestore-admin";
import { revalidateDashboardPath } from "@/server/server-actions";

// Internal server-only helper module (NO "use server").
// Do not re-export internal payment functions from `"use server"` files.

export type PaymentInvoicePurpose = "registration" | "delivery" | "merchandise_order";

const isSafeDocId = (id: string) =>
  Boolean(id) && id.length <= 128 && id !== "." && !id.includes("/") && !id.includes("..");

const paymentItemSchema = z.object({
  id: z.string().max(128).optional(),
  name: z.string().min(1, "Item name is required").max(200),
  quantity: z.number().int().min(1, "Quantity must be at least 1").max(50),
  price: z.number().finite().min(0, "Price must be non-negative").max(50_000_000),
  catalogPrice: z.number().finite().min(0, "Catalog price must be non-negative").max(50_000_000).optional(),
  imageUrl: z.string().max(3000).optional(),
  description: z.string().max(500).optional(),
  type: z.string().max(50).optional().default("Merchandise"),
});

const paymentFeeSchema = z.object({
  label: z.string().min(1, "Fee label is required").max(120),
  type: z.enum(["fixed", "percent"]),
  value: z.number().finite().min(0, "Fee value must be non-negative").max(5_000_000),
  desc: z.string().max(300).optional(),
});

export const dokuPaymentRequestSchema = z.object({
  customer: z.object({
    name: z.string().min(1, "Customer name is required").max(150),
    email: z.string().email("Valid customer email is required").max(150),
    phone: z.string().min(1, "Customer phone number is required").max(40),
  }),
  event: z.object({
    id: z.string().max(128).optional(),
    title: z.string().min(1, "Event title is required").max(200),
    headerEmailUrl: z
      .string()
      .max(3000)
      .optional()
      .transform((val) => (val && val.trim().length > 0 ? val.trim() : DEFAULT_PAYMENT_HEADER_EMAIL_URL)),
    paymentDeadlineMinutes: z.number().int().min(15).max(43200).optional().default(1440),
  }),
  items: z.array(paymentItemSchema).min(1, "At least one item is required").max(20),
  fees: z.array(paymentFeeSchema).max(5).optional(),
  payment: z
    .object({
      paymentMethodTypes: z.array(z.string().max(40)).min(1).max(10).optional().default(["QRIS"]),
      sendEmail: z.boolean().optional().default(true),
      emailTemplate: z.string().max(100).optional(),
    })
    .optional(),
  voucherCode: z.string().max(64).optional(),
  referralCode: z.string().max(64).optional(),
  referenceId: z.string().max(128).optional(),
  requestId: z.string().max(128).optional(),
  isProduction: z.boolean().optional(),
});

export type DokuPaymentRequestInput = z.input<typeof dokuPaymentRequestSchema>;

export const dokuCancelOrderRequestSchema = z.object({
  invoiceNumber: z.string().min(1, "Invoice number is required").max(128),
  originalRequestId: z.string().max(128).optional(),
  requestId: z.string().max(128).optional(),
  reason: z.string().max(500).optional(),
  customer: z
    .object({
      name: z.string().max(150).optional(),
      email: z.string().max(150).optional(),
      phone: z.string().max(40).optional(),
    })
    .optional(),
  event: z
    .object({
      id: z.string().max(128).optional(),
      title: z.string().max(200).optional(),
    })
    .optional(),
  referenceId: z.string().max(128).optional(),
  isProduction: z.boolean().optional(),
});

export type DokuCancelOrderRequestInput = z.input<typeof dokuCancelOrderRequestSchema>;

export const checkPaymentStatusInputSchema = z.object({
  invoiceNumber: z.string().min(1, "Invoice number is required"),
  eventId: z.string().optional(),
  registrationId: z.string().optional(),
  isProduction: z.boolean().optional(),
  idToken: z.string().optional(),
});

export type CheckPaymentStatusInput = z.input<typeof checkPaymentStatusInputSchema>;

/**
 * Generates a DOKU payment link via the GDG Jakarta n8n Webhook API and persists
 * an authoritative `payment_invoices/{invoiceNumber}` ledger record (fail-closed).
 */
export async function generatePaymentLinkInternal(
  input: DokuPaymentRequestInput,
  meta?: {
    purpose?: PaymentInvoicePurpose;
    creatorUid?: string | null;
    creatorEmail?: string | null;
    registrationId?: string | null;
    serviceToken?: string;
    isProductionOverride?: boolean;
  },
): Promise<PaymentDispatchResult> {
  const parsed = dokuPaymentRequestSchema.safeParse(input);
  if (!parsed.success) {
    const errorMsg = parsed.error.issues.map((i) => i.message).join(", ");
    return { success: false, error: errorMsg };
  }

  let cachedServiceToken = meta?.serviceToken;
  let isProduction = meta?.isProductionOverride ?? parsed.data.isProduction;
  if (isProduction === undefined && (parsed.data.event?.id || parsed.data.referenceId)) {
    try {
      cachedServiceToken = cachedServiceToken ?? (await getFirestoreServiceToken());
      if (parsed.data.event?.id && isSafeDocId(String(parsed.data.event.id))) {
        const eventDoc = await getFirestoreDoc("events", String(parsed.data.event.id), cachedServiceToken);
        if (eventDoc?.payment_environment === "production") {
          isProduction = true;
        } else if (eventDoc?.payment_environment === "sandbox") {
          isProduction = false;
        } else if (eventDoc?.is_test !== undefined) {
          isProduction = !eventDoc.is_test;
        }
      }
      if (isProduction === undefined && parsed.data.referenceId && isSafeDocId(parsed.data.referenceId)) {
        const reg = await getFirestoreDoc("event_registrations", parsed.data.referenceId, cachedServiceToken);
        if (reg?.payment_environment === "production") {
          isProduction = true;
        } else if (reg?.payment_environment === "sandbox") {
          isProduction = false;
        }
      }
    } catch {
      // Ignore lookup failure and default below
    }
  }
  if (isProduction === undefined) {
    isProduction = true;
  }

  const itemsTotal = parsed.data.items.reduce((acc, it) => acc + it.price * it.quantity, 0);
  const feesTotal = (parsed.data.fees ?? []).reduce((acc, f) => {
    if (f.type === "fixed") return acc + f.value;
    if (f.type === "percent") return acc + Math.round((itemsTotal * f.value) / 100);
    return acc;
  }, 0);
  const totalAmount = itemsTotal + feesTotal;

  if (totalAmount <= 0) {
    console.log(
      `[DOKU Payment] Skipped generate payment link for ${parsed.data.customer.email}: Total amount is Rp 0 or free.`,
    );
    return {
      success: false,
      error: "Payment link cannot be generated for zero or free total amount.",
    };
  }

  const webhookUrl = assertSafeWebhookUrl(
    resolvePaymentLinkWebhookUrl(undefined, isProduction),
    "https://n8n.gdgjakarta.com/webhook/api/generate-payment-link",
  );
  const apiKey =
    process.env.N8N_PAYMENT_LINK_API_KEY || process.env.N8N_WEBHOOK_API_KEY || process.env.N8N_AUTH_SECRET || "";

  console.log(
    `[DOKU Payment] POST ${webhookUrl} (mode: ${isProduction ? "production" : "sandbox"}, purpose: ${meta?.purpose ?? "registration"}) for ${parsed.data.customer.email}...`,
  );

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "User-Agent": "GDG-Jakarta-Dashboard/1.0",
    };

    if (apiKey) {
      headers["x-api-key"] = apiKey;
    }

    const payload: DokuPaymentLinkRequest = {
      customer: parsed.data.customer,
      event: parsed.data.event,
      items: parsed.data.items,
      fees: parsed.data.fees,
      payment: parsed.data.payment,
      referenceId: parsed.data.referenceId,
      requestId: parsed.data.requestId,
      isProduction,
    };

    const response = await fetch(webhookUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      redirect: "error",
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const responseText = await response.text();
    let responseData: DokuPaymentLinkResponse | null = null;

    try {
      responseData = JSON.parse(responseText) as DokuPaymentLinkResponse;
    } catch {
      // response might not be valid JSON
    }

    if (!response.ok) {
      const errorMsg = extractApiMessage(
        responseData ?? responseText,
        `n8n webhook error: HTTP ${response.status} ${response.statusText}`,
      );
      console.error(`[DOKU Payment] Failed (HTTP ${response.status}):`, responseText);
      return {
        success: false,
        error: errorMsg,
        details: responseData ?? responseText,
      };
    }

    if (responseData && responseData.status === false) {
      return {
        success: false,
        error: extractApiMessage(responseData, "Failed to generate payment link via DOKU."),
        details: responseData,
      };
    }

    const rawRes = responseData as Record<string, unknown> | null;
    const resolvedReqId =
      (typeof rawRes?.requestId === "string" && rawRes.requestId.trim()) ||
      (typeof rawRes?.originalRequestId === "string" && rawRes.originalRequestId.trim()) ||
      (typeof rawRes?.request_id === "string" && rawRes.request_id.trim()) ||
      (typeof rawRes?.original_request_id === "string" && rawRes.original_request_id.trim()) ||
      parsed.data.requestId;

    if (responseData?.paymentUrl && !responseData?.invoiceNumber?.trim()) {
      console.error("[DOKU Payment] Gateway returned paymentUrl without invoiceNumber.");
      return {
        success: false,
        error: "Payment gateway response is missing an invoice number.",
      };
    }

    if (responseData?.paymentUrl && responseData?.invoiceNumber) {
      const cleanInvoiceNumber = responseData.invoiceNumber.trim();
      if (!isSafeDocId(cleanInvoiceNumber)) {
        return {
          success: false,
          error: "Payment gateway returned an invalid invoice number.",
        };
      }
      const creatorEmail = (meta?.creatorEmail || parsed.data.customer.email).toLowerCase().trim();
      try {
        const serviceToken = cachedServiceToken ?? (await getFirestoreServiceToken());
        const createRes = await commitFirestoreDocIfMatch(
          "payment_invoices",
          cleanInvoiceNumber,
          {
            invoice_number: cleanInvoiceNumber,
            request_id: resolvedReqId || null,
            payment_url: responseData.paymentUrl,
            event_id: parsed.data.event.id ? String(parsed.data.event.id) : null,
            purpose: meta?.purpose ?? "registration",
            expected_amount: totalAmount,
            payment_fee_amount: feesTotal,
            payment_environment: isProduction ? "production" : "sandbox",
            expired_datetime: responseData.expiredDatetime || null,
            creator_uid: meta?.creatorUid ?? null,
            creator_email: creatorEmail,
            registration_id: meta?.registrationId ?? null,
            created_at: new Date().toISOString(),
          },
          null,
          false,
          serviceToken,
        );
        if (!createRes.ok) {
          console.error(`[DOKU Payment] payment_invoices/${cleanInvoiceNumber} atomic create failed:`, createRes.error);
          return {
            success: false,
            error: createRes.conflict
              ? "Payment invoice number collision detected. Please try again."
              : "Failed to persist payment invoice record. Please try again.",
          };
        }
      } catch (bindErr) {
        console.error(`[DOKU Payment] Failed persisting payment_invoices/${cleanInvoiceNumber}:`, bindErr);
        return {
          success: false,
          error: "Failed to persist payment invoice record. Please try again.",
        };
      }
    }

    return {
      success: true,
      paymentUrl: responseData?.paymentUrl,
      invoiceNumber: responseData?.invoiceNumber,
      requestId: resolvedReqId,
      amount: responseData?.amount,
      expiredDatetime: responseData?.expiredDatetime,
      message: responseData?.message ?? "Payment link generated successfully.",
      details: responseData,
    };
  } catch (err: unknown) {
    console.error("[DOKU Payment] Network / Dispatch error:", err);
    const errorMsg = extractApiMessage(err, "Failed to connect to n8n payment webhook.");
    return {
      success: false,
      error: errorMsg,
      details: err,
    };
  }
}

/**
 * Cancels an active DOKU checkout order via the GDG Jakarta n8n Webhook API.
 */
export async function cancelPaymentLinkInternal(
  input: DokuCancelOrderRequestInput,
  options?: { isProductionOverride?: boolean; serviceToken?: string },
): Promise<CancelOrderDispatchResult> {
  const parsed = dokuCancelOrderRequestSchema.safeParse(input);
  if (!parsed.success) {
    const errorMsg = parsed.error.issues.map((i) => i.message).join(", ");
    return { success: false, error: errorMsg };
  }

  let isProduction = options?.isProductionOverride ?? parsed.data.isProduction;
  if (isProduction === undefined && (parsed.data.event?.id || parsed.data.referenceId)) {
    try {
      const serviceToken = options?.serviceToken ?? (await getFirestoreServiceToken());
      if (parsed.data.event?.id && isSafeDocId(String(parsed.data.event.id))) {
        const eventDoc = await getFirestoreDoc("events", String(parsed.data.event.id), serviceToken);
        if (eventDoc?.payment_environment === "production") {
          isProduction = true;
        } else if (eventDoc?.payment_environment === "sandbox") {
          isProduction = false;
        } else if (eventDoc?.is_test !== undefined) {
          isProduction = !eventDoc.is_test;
        }
      }
      if (isProduction === undefined && parsed.data.referenceId && isSafeDocId(parsed.data.referenceId)) {
        const reg = await getFirestoreDoc("event_registrations", parsed.data.referenceId, serviceToken);
        if (reg?.payment_environment === "production") {
          isProduction = true;
        } else if (reg?.payment_environment === "sandbox") {
          isProduction = false;
        }
      }
    } catch {
      // Ignore lookup failure
    }
  }
  if (isProduction === undefined) {
    isProduction = true;
  }

  const webhookUrl = assertSafeWebhookUrl(
    resolveCancelPaymentLinkWebhookUrl(undefined, isProduction),
    "https://n8n.gdgjakarta.com/webhook/api/cancel-payment-link",
  );
  const apiKey =
    process.env.N8N_PAYMENT_LINK_API_KEY || process.env.N8N_WEBHOOK_API_KEY || process.env.N8N_AUTH_SECRET || "";

  console.log(
    `[DOKU Cancel Payment] POST ${webhookUrl} (mode: ${isProduction ? "production" : "sandbox"}) for invoice ${parsed.data.invoiceNumber}...`,
  );

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "User-Agent": "GDG-Jakarta-Dashboard/1.0",
    };

    if (apiKey) {
      headers["x-api-key"] = apiKey;
    }

    const resolvedRequestId =
      parsed.data.originalRequestId?.trim() || parsed.data.requestId?.trim() || `REQ-${parsed.data.invoiceNumber}`;

    const payload: DokuCancelOrderRequest & { requestId: string } = {
      invoiceNumber: parsed.data.invoiceNumber,
      originalRequestId: resolvedRequestId,
      requestId: resolvedRequestId,
      reason: parsed.data.reason ?? "Cancelled order via GDG Jakarta Dashboard",
      customer: parsed.data.customer,
      event: parsed.data.event,
      referenceId: parsed.data.referenceId,
      isProduction,
    };

    const response = await fetch(webhookUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      redirect: "error",
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const responseText = await response.text();
    let responseData: DokuCancelOrderResponse | null = null;

    try {
      responseData = JSON.parse(responseText) as DokuCancelOrderResponse;
    } catch {
      // response might not be valid JSON
    }

    if (!response.ok) {
      const errorMsg = extractApiMessage(
        responseData ?? responseText,
        `n8n webhook error: HTTP ${response.status} ${response.statusText}`,
      );
      console.error(`[DOKU Cancel Payment] Failed (HTTP ${response.status}):`, responseText);
      return {
        success: false,
        error: errorMsg,
        details: responseData ?? responseText,
      };
    }

    if (responseData && responseData.status === false) {
      return {
        success: false,
        error: extractApiMessage(responseData, "Failed to cancel order via DOKU."),
        details: responseData,
      };
    }

    return {
      success: true,
      invoiceNumber: responseData?.invoiceNumber ?? parsed.data.invoiceNumber,
      message: responseData?.message ?? "Order cancelled successfully.",
      details: responseData,
    };
  } catch (err: unknown) {
    console.error("[DOKU Cancel Payment] Network / Dispatch error:", err);
    const errorMsg = extractApiMessage(err, "Failed to connect to n8n cancel payment webhook.");
    return {
      success: false,
      error: errorMsg,
      details: err,
    };
  }
}

/**
 * Helper to sanitize DOKU response before returning to clients, stripping sensitive customer PII.
 */
function sanitizeDokuResponseForClient(data: DokuCheckStatusResponse | null | string): unknown {
  if (!data || typeof data !== "object") return data;
  const copy = { ...data } as Record<string, unknown>;
  if (copy.customer && typeof copy.customer === "object") {
    const cust = { ...(copy.customer as Record<string, unknown>) };
    if (typeof cust.email === "string") {
      const [local, domain] = cust.email.split("@");
      cust.email = `${local.slice(0, 2)}***@${domain || ""}`;
    }
    if (typeof cust.phone === "string") {
      cust.phone = `${cust.phone.slice(0, 4)}****${cust.phone.slice(-3)}`;
    }
    copy.customer = cust;
  }
  if (copy.emoney_payment && typeof copy.emoney_payment === "object") {
    const em = { ...(copy.emoney_payment as Record<string, unknown>) };
    delete em.account_id;
    copy.emoney_payment = em;
  }
  return copy;
}

/**
 * Internal helper to query DOKU's Check Status API and reconcile payment.
 * Must only be invoked from authenticated server code after caller authorization.
 */
export async function checkDokuPaymentStatusInternal(
  input: CheckPaymentStatusInput,
  isTeamAccess: boolean,
  serviceToken?: string,
  options?: { skipFirestoreWrites?: boolean; expectedPurpose?: PaymentInvoicePurpose },
): Promise<DokuStatusCheckResult> {
  const parsed = checkPaymentStatusInputSchema.safeParse(input);
  if (!parsed.success) {
    const errorMsg = parsed.error.issues.map((i) => i.message).join(", ");
    return {
      success: false,
      isPaid: false,
      invoiceNumber: input.invoiceNumber || "",
      dokuStatus: "ERROR",
      message: errorMsg,
      error: errorMsg,
    };
  }

  const { invoiceNumber, eventId, registrationId, idToken } = parsed.data;
  const dbToken = serviceToken ?? idToken;

  let existingRegistration: Partial<FirestoreRegistration> | null = null;
  try {
    if (registrationId && isSafeDocId(registrationId)) {
      const direct = await getFirestoreDoc("event_registrations", registrationId, dbToken);
      if (direct) {
        existingRegistration = { id: registrationId, ...direct } as unknown as Partial<FirestoreRegistration>;
      }
    }
    if (!existingRegistration) {
      const doc = await findRegistrationDoc(invoiceNumber, dbToken);
      if (doc?.data) {
        existingRegistration = doc.data;
      }
    }
  } catch (err) {
    console.warn(`[DOKU Check Status] Could not resolve attendee for invoice ${invoiceNumber}:`, err);
  }

  let isProduction = parsed.data.isProduction;
  if (isProduction === undefined) {
    if (existingRegistration?.payment_environment === "production") {
      isProduction = true;
    } else if (existingRegistration?.payment_environment === "sandbox") {
      isProduction = false;
    } else {
      const targetEventId = eventId || existingRegistration?.event_id;
      if (targetEventId && isSafeDocId(String(targetEventId))) {
        try {
          const ev = await getFirestoreDoc("events", String(targetEventId), dbToken);
          if (ev?.payment_environment === "production") {
            isProduction = true;
          } else if (ev?.payment_environment === "sandbox") {
            isProduction = false;
          } else if (ev?.is_test !== undefined) {
            isProduction = !ev.is_test;
          }
        } catch {
          // Ignore event lookup error
        }
      }
    }
  }
  if (isProduction === undefined) {
    isProduction = true;
  }

  const { url, headers, requestId } = buildDokuCheckStatusHeaders(invoiceNumber, { isProduction });

  console.log(
    `[DOKU Check Status] GET ${url} (mode: ${isProduction ? "production" : "sandbox"}, requestId: ${requestId})...`,
  );

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    const dokuResponse = await fetch(url, {
      method: "GET",
      headers,
      redirect: "error",
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const responseText = await dokuResponse.text();
    let dokuData: DokuCheckStatusResponse | null = null;
    try {
      dokuData = JSON.parse(responseText) as DokuCheckStatusResponse;
    } catch {
      // Non-JSON response
    }

    if (!dokuResponse.ok) {
      const errorMsg =
        dokuData?.error?.message ??
        `DOKU Check Status API returned HTTP ${dokuResponse.status} ${dokuResponse.statusText}`;
      console.error(`[DOKU Check Status] HTTP ${dokuResponse.status} error:`, responseText);
      return {
        success: false,
        isPaid: false,
        invoiceNumber,
        dokuStatus: "ERROR",
        dokuResponse: dokuData ?? responseText,
        message: errorMsg,
        error: errorMsg,
      };
    }

    const txStatus = (dokuData?.transaction?.status ?? dokuData?.order?.status ?? "PENDING").toUpperCase().trim();
    const isPaid = isDokuPaymentSuccess(dokuData);
    const amount = dokuData?.order?.amount;
    const paymentChannel = dokuData?.channel?.id ?? dokuData?.service?.id ?? "QRIS";
    const paidAt = dokuData?.transaction?.date ?? dokuData?.order?.date ?? new Date().toISOString();
    const approvalCode = dokuData?.emoney_payment?.approval_code;

    let n8nDispatched = false;
    let n8nResult: unknown = null;

    if (isPaid) {
      let updatedStatusLogs: RegistrationStatusLog[] | undefined;
      let newLogEntry: RegistrationStatusLog | undefined;

      // Always verify payment_invoices binding (fail-closed on unsafe doc IDs or transient errors) regardless of skipFirestoreWrites.
      if (!isSafeDocId(invoiceNumber)) {
        return {
          success: false,
          isPaid: false,
          invoiceNumber,
          dokuStatus: "INVOICE_MISMATCH",
          message: "Invalid payment invoice identifier.",
          error: "INVOICE_MISMATCH",
        };
      }
      const invRes = await getFirestoreDocDetailed("payment_invoices", invoiceNumber, dbToken);
      if (!invRes.ok) {
        console.error(
          `[DOKU Check Status] Failed reading payment_invoices/${invoiceNumber} (${invRes.status ?? "network"}):`,
          invRes.error,
        );
        return {
          success: false,
          isPaid: false,
          invoiceNumber,
          dokuStatus: "ERROR",
          message: "Unable to verify payment invoice record right now. Please try again.",
          error: "INVOICE_LOOKUP_FAILED",
        };
      }
      const invoiceDoc = invRes.data;

      const invPurpose = typeof invoiceDoc?.purpose === "string" ? invoiceDoc.purpose.trim() : "";

      if (options?.expectedPurpose && invPurpose && invPurpose !== options.expectedPurpose) {
        return {
          success: false,
          isPaid: false,
          invoiceNumber,
          dokuStatus: "INVOICE_MISMATCH",
          message: "Payment invoice purpose does not match this request.",
          error: "INVOICE_MISMATCH",
        };
      }

      if (invPurpose === "delivery" && options?.expectedPurpose !== "delivery") {
        if (options?.skipFirestoreWrites) {
          return {
            success: false,
            isPaid: false,
            invoiceNumber,
            dokuStatus: "INVOICE_MISMATCH",
            message: "Delivery fee invoice cannot settle a registration or merchandise order.",
            error: "INVOICE_MISMATCH",
          };
        }
        try {
          await recordPaymentTransaction(
            {
              invoice_number: invoiceNumber,
              customer_name: (dokuData?.customer?.name || existingRegistration?.member_name || "Customer").trim(),
              customer_email: dokuData?.customer?.email || existingRegistration?.member_email || "",
              customer_phone: dokuData?.customer?.phone || existingRegistration?.member_phone || null,
              amount: typeof amount === "number" && Number.isFinite(amount) ? amount : 0,
              issuer: dokuData?.issuer?.name || dokuData?.channel?.id || "QRIS",
              payment_channel: paymentChannel,
              payment_status: "paid",
              transaction_date: paidAt,
              raw_payload: dokuData as unknown as Record<string, unknown>,
            },
            dbToken,
          );
          await revalidateDashboardPath("/dashboard/payments");
        } catch (txErr) {
          console.warn("[DOKU Check Status] Failed to record delivery payment transaction:", txErr);
        }
        return {
          success: true,
          isPaid: true,
          invoiceNumber,
          dokuStatus: "SUCCESS",
          amount,
          paymentChannel,
          paidAt,
          approvalCode,
          dokuResponse: sanitizeDokuResponseForClient(dokuData),
          n8nDispatched: false,
          message:
            "Payment is confirmed SUCCESS for a merchandise delivery fee invoice (registration status unchanged).",
        };
      }

      if (!options?.skipFirestoreWrites) {
        const rawExpected: unknown =
          invoiceDoc && invoiceDoc.expected_amount !== undefined && invoiceDoc.expected_amount !== null
            ? invoiceDoc.expected_amount
            : existingRegistration?.payment_amount;
        const expectedAmount =
          rawExpected == null || (typeof rawExpected === "string" && rawExpected.trim() === "")
            ? 0
            : Number(rawExpected);
        if (
          !Number.isFinite(expectedAmount) ||
          expectedAmount < 0 ||
          typeof amount !== "number" ||
          !Number.isFinite(amount) ||
          amount < 0 ||
          (expectedAmount > 0 && amount < expectedAmount)
        ) {
          console.error(
            `[Security Alert] Blocked reconciliation for invoice ${invoiceNumber}: expected ${String(expectedAmount)}, received ${String(amount)}`,
          );
          return {
            success: false,
            isPaid: false,
            invoiceNumber,
            dokuStatus: "AMOUNT_MISMATCH",
            message: "Verified DOKU payment amount is lower than expected invoice total.",
            error: "AMOUNT_MISMATCH",
          };
        }

        console.log(`[DOKU Check Status] Invoice ${invoiceNumber} is SUCCESS/PAID. Dispatching to n8n webhook...`);

        const notificationPayload = buildNotificationPayloadFromCheckStatus(
          dokuData ?? {},
          invoiceNumber,
          existingRegistration,
        );

        const n8nWebhookUrl = resolveDokuNotificationWebhookUrl();
        const { headers: n8nHeaders, rawBody } = buildDokuNotificationHeaders(notificationPayload, {
          isProduction,
        });

        const apiKey = process.env.PAYMENT_WEBHOOK_SECRET ?? process.env.N8N_WEBHOOK_API_KEY ?? "";
        if (apiKey) {
          n8nHeaders["x-api-key"] = apiKey;
        }

        try {
          const n8nController = new AbortController();
          const n8nTimeout = setTimeout(() => n8nController.abort(), 15000);

          const n8nRes = await fetch(n8nWebhookUrl, {
            method: "POST",
            headers: n8nHeaders,
            body: rawBody,
            redirect: "error",
            signal: n8nController.signal,
          });

          clearTimeout(n8nTimeout);

          const n8nResText = await n8nRes.text();
          try {
            n8nResult = JSON.parse(n8nResText);
          } catch {
            n8nResult = n8nResText;
          }

          if (n8nRes.ok) {
            n8nDispatched = true;
            console.log(`[DOKU Check Status] Successfully forwarded to n8n:`, n8nResult);
          } else {
            console.warn(`[DOKU Check Status] n8n returned HTTP ${n8nRes.status}:`, n8nResText);
          }
        } catch (n8nErr) {
          console.error(`[DOKU Check Status] Failed to call n8n notification webhook:`, n8nErr);
          n8nResult = n8nErr instanceof Error ? n8nErr.message : String(n8nErr);
        }

        try {
          const updateResult = await updateRegistrationFromPayment(
            {
              invoiceNumber,
              registrationId: registrationId || existingRegistration?.id,
              status: "paid_and_registered",
              amount: amount ?? notificationPayload.order.amount,
              paymentChannel,
              paidAt,
              isTeamAccess,
            },
            dbToken,
          );
          if (updateResult.success) {
            updatedStatusLogs = updateResult.statusLogs;
            newLogEntry = updateResult.logEntry;
          } else {
            await updateMerchandiseOrderFromPayment(
              {
                invoiceNumber,
                amount: amount ?? notificationPayload.order.amount,
                paymentChannel,
                paidAt,
                isTeamAccess,
              },
              dbToken,
            );
          }
        } catch (dbErr) {
          console.error(`[DOKU Check Status] Failed to update Firestore registration:`, dbErr);
        }

        try {
          await recordPaymentTransaction(
            {
              invoice_number: invoiceNumber,
              customer_name: (dokuData?.customer?.name || existingRegistration?.member_name || "Customer").trim(),
              customer_email: dokuData?.customer?.email || existingRegistration?.member_email || "",
              customer_phone: dokuData?.customer?.phone || existingRegistration?.member_phone || null,
              amount: amount ?? notificationPayload.order.amount ?? 0,
              issuer: dokuData?.issuer?.name || dokuData?.channel?.id || "QRIS",
              payment_channel: paymentChannel,
              payment_status: "paid",
              transaction_date: paidAt,
              raw_payload: dokuData as unknown as Record<string, unknown>,
            },
            dbToken,
          );
        } catch (txErr) {
          console.warn("[DOKU Check Status] Failed to record payment transaction:", txErr);
        }

        try {
          await revalidateDashboardPath("/dashboard/payments");
          await revalidateDashboardPath("/dashboard/events");
          if (eventId) {
            await revalidateDashboardPath(`/dashboard/events/${eventId}`);
          }
        } catch {
          // Ignore revalidation in edge context
        }
      }

      return {
        success: true,
        isPaid: true,
        invoiceNumber,
        dokuStatus: "SUCCESS",
        amount,
        paymentChannel,
        paidAt,
        approvalCode,
        dokuResponse: sanitizeDokuResponseForClient(dokuData),
        n8nDispatched,
        n8nResult,
        statusLogs: updatedStatusLogs,
        logEntry: newLogEntry,
        message: n8nDispatched
          ? "Payment is confirmed SUCCESS! Attendee status has been updated and synced via n8n."
          : "Payment is confirmed SUCCESS! Attendee status updated in database.",
      };
    }

    let message = `Payment status is ${txStatus}.`;
    if (txStatus === "PENDING" || txStatus === "ORDER_GENERATED") {
      message = "Payment is still pending. The attendee has not completed the checkout yet.";
    } else if (txStatus === "ORDER_EXPIRED" || txStatus === "EXPIRED") {
      message = "Payment has expired. The attendee did not complete payment before the deadline.";
    } else if (txStatus === "FAILED") {
      message = "Payment failed or was declined by the issuer.";
    }

    if (!options?.skipFirestoreWrites) {
      try {
        let resolvedStatus = "pending";
        const s = txStatus.toLowerCase();
        if (s === "order_expired" || s === "expired") {
          resolvedStatus = "expired";
        } else if (s === "failed") {
          resolvedStatus = "failed";
        }

        await recordPaymentTransaction(
          {
            invoice_number: invoiceNumber,
            customer_name: (dokuData?.customer?.name || existingRegistration?.member_name || "Customer").trim(),
            customer_email: dokuData?.customer?.email || existingRegistration?.member_email || "",
            customer_phone: dokuData?.customer?.phone || existingRegistration?.member_phone || null,
            amount: amount ?? 0,
            issuer: dokuData?.issuer?.name || dokuData?.channel?.id || "QRIS",
            payment_channel: paymentChannel,
            payment_status: resolvedStatus,
            transaction_date: dokuData?.transaction?.date ?? new Date().toISOString(),
            raw_payload: dokuData as unknown as Record<string, unknown>,
          },
          dbToken,
        );

        await revalidateDashboardPath("/dashboard/payments");
      } catch (txErr) {
        console.warn("[DOKU Check Status] Failed to record pending/failed payment transaction:", txErr);
      }
    }

    return {
      success: true,
      isPaid: false,
      invoiceNumber,
      dokuStatus: txStatus,
      amount,
      paymentChannel,
      dokuResponse: sanitizeDokuResponseForClient(dokuData),
      n8nDispatched: false,
      message,
    };
  } catch (err: unknown) {
    console.error(`[DOKU Check Status] Request error:`, err);
    const errorMsg = extractApiMessage(err, "Failed to connect to DOKU Check Status API.");
    return {
      success: false,
      isPaid: false,
      invoiceNumber,
      dokuStatus: "ERROR",
      message: errorMsg,
      error: errorMsg,
      dokuResponse: err,
    };
  }
}
