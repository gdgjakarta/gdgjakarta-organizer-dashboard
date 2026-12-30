"use server";

import { z } from "zod";

import { injectChapterUnsubscribeFooter } from "@/lib/unsubscribe/email-footer";
import { buildUnsubscribeUrl, signUnsubscribeToken } from "@/lib/unsubscribe/token";
import { isChapterMemberAudience } from "@/lib/unsubscribe/types";
import { extractApiMessage } from "@/lib/utils";
import { filterSuppressedRecipients } from "@/server/email-suppression";

// Extra string keys are kept so the bulk worker can fill per-recipient [[Key]] tokens.
const recipientItemSchema = z
  .object({
    name: z.string(),
    email: z.string().email(),
    firstName: z.string().optional(),
    lastName: z.string().optional(),
    ticketType: z.string().optional(),
    status: z.string().optional(),
  })
  .catchall(z.string());

const bulkEmailSchema = z.object({
  eventId: z.string().optional().default(""),
  eventTitle: z.string().optional(),
  recipientSource: z.enum(["audience", "spreadsheet"]).default("audience"),
  audienceType: z.string().optional(),
  audienceLabel: z.string().optional(),
  spreadsheetUrl: z.string().url().optional().or(z.literal("")),
  sheetName: z.string().optional(),
  headerRow: z.number().int().min(1).optional(),
  sheetRowCount: z.number().int().min(0).optional(),
  subject: z.string().min(1, "Subject is required"),
  headerUrl: z.string().optional(),
  body: z.string().min(1, "Email body HTML is required"),
  recipients: z.array(recipientItemSchema).optional(),
});

/** A bulk recipient row: the standard fields plus any extra string key used as a [[token]]. */
export type BulkEmailRecipient = {
  name: string;
  email: string;
  firstName?: string;
  lastName?: string;
  ticketType?: string;
  status?: string;
  [token: string]: string | undefined;
};

export type BulkEmailInput = Omit<z.infer<typeof bulkEmailSchema>, "recipients"> & {
  recipients?: BulkEmailRecipient[];
};

export async function sendEmailBlast(data: BulkEmailInput) {
  // Validate the incoming data securely on the server
  const parsed = bulkEmailSchema.safeParse(data);
  if (!parsed.success) {
    const errorMsg = parsed.error.issues.map((i) => i.message).join(", ");
    return { success: false, error: `Invalid form data: ${errorMsg}` };
  }

  const { data: validData } = parsed;

  // Validation checks based on source
  const isSheet = validData.recipientSource === "spreadsheet";
  if (isSheet) {
    if (!validData.spreadsheetUrl) {
      return { success: false, error: "Spreadsheet URL is required when using Google Sheets source." };
    }
    if (!validData.sheetName) {
      return { success: false, error: "Sheet Tab Name is required when using Google Sheets source." };
    }
  } else {
    // Audience source
    if (!validData.audienceType) {
      return { success: false, error: "Audience segment selection is required." };
    }
    if (!validData.recipients || validData.recipients.length === 0) {
      return { success: false, error: "No recipients found for the selected audience segment." };
    }
  }

  const customBaseUrl = process.env.N8N_WEBHOOK_BASE_URL ?? process.env.N8N_BASE_URL;
  const webhookUrl =
    process.env.N8N_BULK_EMAIL_WEBHOOK_URL ||
    (customBaseUrl
      ? `${customBaseUrl.trim().replace(/\/+$/, "")}/send-bulk-email`
      : "https://n8n.gdgjakarta.com/webhook/api/send-bulk-email");
  const apiKey =
    process.env.N8N_WEBHOOK_API_KEY ||
    process.env.EVENT_REGISTRATION_WEBHOOK_API_KEY ||
    process.env.N8N_AUTH_SECRET ||
    "";

  if (!apiKey) {
    console.error("[sendEmailBlast] Authentication error: N8N_WEBHOOK_API_KEY is not configured.");
    return {
      success: false,
      error:
        "Authentication key (N8N_WEBHOOK_API_KEY) is missing on the server. Please check your environment variables.",
    };
  }

  let audienceLabel = "";
  if (isSheet) {
    audienceLabel = validData.sheetName ? `Google Sheet (${validData.sheetName})` : "Google Sheet";
  } else {
    audienceLabel = validData.audienceLabel || "";
  }

  let bodyEmail = validData.body;
  let recipientsPayload = isSheet ? [] : validData.recipients || [];
  let suppressedSkipped = 0;

  if (!isSheet && recipientsPayload.length > 0) {
    const filtered = await filterSuppressedRecipients(recipientsPayload);
    recipientsPayload = filtered.allowed;
    suppressedSkipped = filtered.skippedCount;
    if (recipientsPayload.length === 0) {
      return {
        success: false,
        error: `All ${suppressedSkipped.toLocaleString()} selected recipient${suppressedSkipped === 1 ? " has" : "s have"} unsubscribed and were skipped.`,
      };
    }
  }

  const totalCount = isSheet ? (validData.sheetRowCount ?? 0) : recipientsPayload.length;

  // For chapter-member audiences, auto-inject the unsubscribe footer and mint a signed per-recipient URL.
  if (!isSheet && isChapterMemberAudience(validData.audienceType)) {
    try {
      bodyEmail = injectChapterUnsubscribeFooter(bodyEmail);
      recipientsPayload = await Promise.all(
        recipientsPayload.map(async (recipient) => {
          const signedToken = await signUnsubscribeToken({
            email: recipient.email,
            bevyMemberId: recipient.bevyMemberId,
          });
          return {
            ...recipient,
            UnsubscribeUrl: buildUnsubscribeUrl(signedToken),
          };
        }),
      );
    } catch (tokenErr) {
      console.error("[sendEmailBlast] Failed to mint chapter unsubscribe links:", tokenErr);
      return {
        success: false,
        error: "Unable to generate chapter unsubscribe links (SESSION_SECRET may not be configured).",
      };
    }
  }

  const payload = {
    eventId: validData.eventId,
    eventTitle: validData.eventTitle || validData.subject,
    recipientSource: validData.recipientSource,
    audience: isSheet ? "" : validData.audienceType || "",
    audienceLabel,
    spreadsheetUrl: validData.spreadsheetUrl || "",
    sheetName: validData.sheetName || "",
    headerRow: validData.headerRow ?? 1,
    subjectEmail: validData.subject,
    headerUrl:
      validData.headerUrl ||
      "https://assets.gdgjakarta.org/gdg-jakarta/email-header/gdg-jakarta-emailheaders-1244x388-blue.png",
    bodyEmail,
    totalRecipients: totalCount,
    recipients: recipientsPayload,
  };

  console.log(
    `[sendEmailBlast] Dispatching bulk email request for event "${validData.eventId}" (${totalCount} recipients via ${validData.recipientSource}) to ${webhookUrl}...`,
  );

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000); // 30s timeout

    const authHeaderName = process.env.N8N_WEBHOOK_HEADER_NAME ?? process.env.N8N_AUTH_HEADER_NAME ?? "x-api-key";

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "User-Agent": "GDG-Jakarta-Dashboard/1.0",
      [authHeaderName]: apiKey,
    };

    const response = await fetch(webhookUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const responseText = await response.text();
    let responseJson: unknown = null;
    try {
      responseJson = JSON.parse(responseText);
    } catch {
      // not JSON format
    }

    if (!response.ok) {
      console.error(`n8n Webhook Error (${response.status} ${response.statusText}):`, responseText);
      const cleanError = extractApiMessage(
        responseJson || responseText,
        `Bulk email service returned status ${response.status}.`,
      );
      return {
        success: false,
        error: cleanError,
      };
    }

    const skippedSuffix =
      suppressedSkipped > 0
        ? ` (${suppressedSkipped.toLocaleString()} unsubscribed recipient${suppressedSkipped === 1 ? "" : "s"} skipped)`
        : "";
    const defaultSuccessMessage = isSheet
      ? `Successfully queued bulk email campaign for Google Sheet tab "${validData.sheetName}"${totalCount > 0 ? ` (${totalCount.toLocaleString()} recipients)` : ""}.`
      : `Successfully queued bulk email campaign for ${totalCount.toLocaleString()} recipients${skippedSuffix}.`;

    const cleanSuccessMessage = extractApiMessage(responseJson || responseText, defaultSuccessMessage);
    const campaign = (responseJson ?? {}) as { campaignId?: string; totalRecipients?: number };

    return {
      success: true,
      queued: true,
      message: cleanSuccessMessage,
      campaignId: campaign.campaignId,
      totalRecipients: campaign.totalRecipients ?? totalCount,
      suppressedSkipped,
    };
  } catch (error) {
    console.error("[sendEmailBlast] Exception:", error);
    if (error instanceof Error && error.name === "AbortError") {
      const skippedSuffix =
        suppressedSkipped > 0
          ? ` (${suppressedSkipped.toLocaleString()} unsubscribed recipient${suppressedSkipped === 1 ? "" : "s"} skipped)`
          : "";
      const defaultMsg = isSheet
        ? `Request dispatched. Email campaign is queued and processing in bulk for sheet "${validData.sheetName}"${totalCount > 0 ? ` (${totalCount.toLocaleString()} recipients)` : ""}. Check execution progress in n8n.`
        : `Request dispatched. Email campaign is queued and sending in bulk to ${totalCount.toLocaleString()} recipients${skippedSuffix}. Check execution progress in n8n.`;

      return {
        success: true,
        queued: true,
        message: defaultMsg,
        totalRecipients: totalCount,
        suppressedSkipped,
      };
    }
    const cleanError = extractApiMessage(error, "An unexpected error occurred while dispatching bulk emails.");
    return { success: false, error: cleanError };
  }
}
