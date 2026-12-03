"use client";

import { GoogleAuthProvider, reauthenticateWithPopup, signInWithPopup } from "firebase/auth";

import { auth } from "@/config/firebase";
import { type EventReportData, formatReportPct, GOOGLE_REPORT_PRODUCT_COLUMNS } from "@/lib/events/event-report";
import { extractDriveFolderId } from "@/lib/google-drive/venue-tickets";

const DOCS_TOKEN_STORAGE_KEY = "gdg_docs_drive_access_token_v1";
const DOCS_TOKEN_TTL_MS = 50 * 60 * 1000;

interface StoredDocsToken {
  accessToken: string;
  expiresAt: number;
  email?: string;
}

export function getCachedDocsAccessToken(expectedEmail?: string | null): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(DOCS_TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDocsToken;
    if (!parsed.accessToken || typeof parsed.expiresAt !== "number") return null;
    if (Date.now() >= parsed.expiresAt) {
      window.sessionStorage.removeItem(DOCS_TOKEN_STORAGE_KEY);
      return null;
    }
    if (expectedEmail && parsed.email && parsed.email.trim().toLowerCase() !== expectedEmail.trim().toLowerCase()) {
      return null;
    }
    return parsed.accessToken;
  } catch {
    return null;
  }
}

export function clearCachedDocsAccessToken(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(DOCS_TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function requestDocsAndDriveAccessToken(userEmail?: string | null, forceConsent = false): Promise<string> {
  if (!forceConsent) {
    const cached = getCachedDocsAccessToken(userEmail);
    if (cached) return cached;
  }

  const provider = new GoogleAuthProvider();
  provider.addScope("https://www.googleapis.com/auth/drive");
  provider.addScope("https://www.googleapis.com/auth/documents");

  const hintEmail = userEmail || auth.currentUser?.email || undefined;
  const customParams: Record<string, string> = {};
  if (hintEmail) customParams.login_hint = hintEmail;
  if (forceConsent) customParams.prompt = "consent";
  if (Object.keys(customParams).length > 0) {
    provider.setCustomParameters(customParams);
  }

  const result = auth.currentUser
    ? await reauthenticateWithPopup(auth.currentUser, provider).catch(() => signInWithPopup(auth, provider))
    : await signInWithPopup(auth, provider);

  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken;
  if (!accessToken) {
    throw new Error("Could not obtain Google Docs & Drive access token from Google sign-in.");
  }

  if (typeof window !== "undefined") {
    const payload: StoredDocsToken = {
      accessToken,
      expiresAt: Date.now() + DOCS_TOKEN_TTL_MS,
      email: result.user.email || hintEmail,
    };
    try {
      window.sessionStorage.setItem(DOCS_TOKEN_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota errors
    }
  }

  return accessToken;
}

export interface DriveFolderItem {
  id: string;
  name: string;
  webViewLink: string;
  modifiedTime?: string;
  isSharedDrive?: boolean;
}

export interface ListDriveFoldersOptions {
  searchQuery?: string;
  parentId?: string;
}

/**
 * Lists Google Drive folders hierarchically (My Drive root + Shared Drives, a specific parent folder, or global search).
 */
export async function listDriveFolders(
  accessToken: string,
  options?: ListDriveFoldersOptions,
): Promise<DriveFolderItem[]> {
  const escapedQuery = (options?.searchQuery || "").trim().replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const parentId = (options?.parentId || "").trim().replace(/\\/g, "\\\\").replace(/'/g, "\\'");

  const headers = {
    Authorization: `Bearer ${accessToken}`,
    Accept: "application/json",
  };

  if (escapedQuery) {
    const params = new URLSearchParams({
      q: `mimeType = 'application/vnd.google-apps.folder' and trashed = false and name contains '${escapedQuery}'`,
      fields: "files(id, name, webViewLink, modifiedTime)",
      orderBy: "viewedByMeTime desc,modifiedTime desc",
      pageSize: "30",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });

    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, { headers });
    if (!res.ok) {
      throw await parseGoogleApiError(res, "Failed to search Google Drive folders");
    }
    const data = (await res.json()) as {
      files?: Array<{ id: string; name: string; webViewLink?: string; modifiedTime?: string }>;
    };
    return (data.files ?? []).map((f) => ({
      id: f.id,
      name: f.name,
      webViewLink: f.webViewLink || `https://drive.google.com/drive/folders/${f.id}`,
      modifiedTime: f.modifiedTime,
    }));
  }

  const targetParent = parentId || "root";
  const folderParams = new URLSearchParams({
    q: `'${targetParent}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    fields: "files(id, name, webViewLink, modifiedTime)",
    orderBy: "name",
    pageSize: "100",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });

  const [filesRes, drivesRes] = await Promise.all([
    fetch(`https://www.googleapis.com/drive/v3/files?${folderParams.toString()}`, { headers }),
    !parentId
      ? fetch("https://www.googleapis.com/drive/v3/drives?pageSize=50", { headers }).catch(() => null)
      : Promise.resolve(null),
  ]);

  if (!filesRes.ok) {
    throw await parseGoogleApiError(filesRes, "Failed to list Google Drive folders");
  }

  const filesData = (await filesRes.json()) as {
    files?: Array<{ id: string; name: string; webViewLink?: string; modifiedTime?: string }>;
  };

  const sharedDrives: DriveFolderItem[] = [];
  if (drivesRes && drivesRes.ok) {
    const drivesData = (await drivesRes.json()) as { drives?: Array<{ id: string; name: string }> };
    for (const d of drivesData.drives ?? []) {
      sharedDrives.push({
        id: d.id,
        name: d.name,
        webViewLink: `https://drive.google.com/drive/folders/${d.id}`,
        isSharedDrive: true,
      });
    }
  }

  const childFolders: DriveFolderItem[] = (filesData.files ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    webViewLink: f.webViewLink || `https://drive.google.com/drive/folders/${f.id}`,
    modifiedTime: f.modifiedTime,
  }));

  return [...sharedDrives, ...childFolders];
}

export class GoogleDocsApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "GoogleDocsApiError";
    this.status = status;
  }
}

async function parseGoogleApiError(res: Response, fallback: string): Promise<GoogleDocsApiError> {
  const raw = await res.text().catch(() => "");
  if (res.status === 401) {
    clearCachedDocsAccessToken();
    return new GoogleDocsApiError("Google OAuth session expired. Please reconnect and try again.", 401);
  }
  if (res.status === 403 && (raw.includes("SERVICE_DISABLED") || raw.includes("accessNotConfigured"))) {
    return new GoogleDocsApiError(
      "Google Docs API (docs.googleapis.com) is not enabled in this Google Cloud project. Enable it in GCP Console and retry.",
      403,
    );
  }
  return new GoogleDocsApiError(
    raw ? `${fallback}: ${raw.slice(0, 300)}` : `${fallback} (HTTP ${res.status})`,
    res.status,
  );
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\/\S+$/i.test(value.trim());
}

interface DocsParagraphElement {
  startIndex?: number;
  endIndex?: number;
}

interface DocsStructuralElement {
  startIndex?: number;
  endIndex?: number;
  paragraph?: { elements?: DocsParagraphElement[] };
  table?: {
    tableRows?: Array<{
      tableCells?: Array<{
        content?: DocsStructuralElement[];
      }>;
    }>;
  };
}

interface DocsDocumentResponse {
  documentId: string;
  body?: { content?: DocsStructuralElement[] };
}

/**
 * Creates a formatted Google Doc matching the GDG Event Report layout
 * using a 2-pass batchUpdate (to avoid UTF-16 index drift inside tables).
 */
export async function createEventReportGoogleDoc(
  report: EventReportData,
  accessToken: string,
): Promise<{ docId: string; docUrl: string }> {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  // 1. Create empty document
  const chapter = report.chapter_name || "GDG Jakarta";
  const docTitle = `Event Report - ${chapter} - ${report.event_name || "Untitled Event"}`;
  const createRes = await fetch("https://docs.googleapis.com/v1/documents", {
    method: "POST",
    headers,
    body: JSON.stringify({ title: docTitle }),
  });
  if (!createRes.ok) {
    throw await parseGoogleApiError(createRes, "Failed to create Google Doc");
  }
  const created = (await createRes.json()) as DocsDocumentResponse;
  const docId = created.documentId;

  // 2. Pass 1: Build header, metadata, Key Event Details bullet list, Products heading, and 1x4 table
  const pass1Requests: Array<Record<string, unknown>> = [];
  let cursor = 1;

  const appendText = (
    text: string,
    style?: Record<string, unknown>,
    paragraphStyle?: Record<string, unknown>,
  ): { start: number; end: number } => {
    const start = cursor;
    const end = start + text.length;
    pass1Requests.push({
      insertText: { location: { index: start }, text },
    });
    if (style && Object.keys(style).length > 0) {
      pass1Requests.push({
        updateTextStyle: {
          range: { startIndex: start, endIndex: end },
          textStyle: style,
          fields: Object.keys(style).join(","),
        },
      });
    }
    if (paragraphStyle && Object.keys(paragraphStyle).length > 0) {
      pass1Requests.push({
        updateParagraphStyle: {
          range: { startIndex: start, endIndex: end },
          paragraphStyle,
          fields: Object.keys(paragraphStyle).join(","),
        },
      });
    }
    cursor = end;
    return { start, end };
  };

  // Blue Chapter Header
  appendText(
    `${chapter}\n`,
    {
      fontSize: { magnitude: 20, unit: "PT" },
      foregroundColor: { color: { rgbColor: { red: 0.259, green: 0.522, blue: 0.957 } } },
    },
    { spaceBelow: { magnitude: 4, unit: "PT" } },
  );

  // Event Title
  appendText(
    `${report.event_name || "Event"}\n`,
    {
      bold: true,
      fontSize: { magnitude: 16, unit: "PT" },
      foregroundColor: { color: { rgbColor: { red: 0.125, green: 0.129, blue: 0.141 } } },
    },
    { spaceBelow: { magnitude: 4, unit: "PT" } },
  );

  // Event Date & Status line
  appendText(
    `Event Date: ${report.event_date_label || "-"}  |  Event Status: ${report.event_status || "Completed"}\n\n`,
    {
      fontSize: { magnitude: 10.5, unit: "PT" },
      foregroundColor: { color: { rgbColor: { red: 0.235, green: 0.251, blue: 0.263 } } },
    },
  );

  // Key Event Details Heading
  const detailsHeadingLabel = "Key Event Details: ";
  const detailsHeadingSub = "Provide the key numbers and summary of the insights collected.\n";
  const detailsHeadingStart = cursor;
  appendText(detailsHeadingLabel, { bold: true, fontSize: { magnitude: 11, unit: "PT" } });
  appendText(detailsHeadingSub, { italic: true, fontSize: { magnitude: 10.5, unit: "PT" } });
  pass1Requests.push({
    updateParagraphStyle: {
      range: { startIndex: detailsHeadingStart, endIndex: cursor },
      paragraphStyle: { spaceBelow: { magnitude: 4, unit: "PT" } },
      fields: "spaceBelow",
    },
  });

  // Key Event Details Bullets
  const bulletsStart = cursor;
  const redHighlight = {
    backgroundColor: { color: { rgbColor: { red: 0.918, green: 0.263, blue: 0.208 } } },
    foregroundColor: { color: { rgbColor: { red: 1, green: 1, blue: 1 } } },
    bold: true,
  };

  const mediaMentions = (report.media_mentions ?? []).map((u) => u.trim()).filter(Boolean);
  const mediaMentionsLineText =
    mediaMentions.length > 0
      ? `#Media Mentions: ${mediaMentions.length} (${mediaMentions.join(", ")})`
      : `#Media Mentions: ${report.media_mentions_count || 0}`;

  const dropRatePct =
    report.confirmed_attendees && report.confirmed_attendees > 0
      ? formatReportPct(Math.max(0, report.confirmed_attendees - report.inperson_attendees), report.confirmed_attendees)
      : null;
  const proDevPct = formatReportPct(report.prodev_attendees, report.inperson_attendees);
  const femalePct = formatReportPct(report.female_attendees, report.inperson_attendees);

  const detailLines: Array<{
    text: string;
    style?: Record<string, unknown>;
    linkUrl?: string;
    linkPrefix?: string;
    linkUrls?: string[];
  }> = [
    { text: `Date: ${report.event_date_label || "-"}` },
    { text: `Event Name: ${report.event_name || "-"}` },
    { text: `#In-Person Attendees: ${report.inperson_attendees}${dropRatePct ? ` (${dropRatePct} drop rate)` : ""}` },
    { text: `#Online Attendees: ${report.online_attendees}` },
    { text: `#ProDev Attendees: ${report.prodev_attendees}${proDevPct ? ` (${proDevPct})` : ""}` },
    { text: "#Credit Claimed (Filled by CM)", style: redHighlight },
    { text: "#Credit Usage (Filled by CM)", style: redHighlight },
    { text: `#Female Attendees: ${report.female_attendees}${femalePct ? ` (${femalePct})` : ""}` },
    { text: `#Speakers: ${report.speakers_count}` },
    { text: `#Female Speakers: ${report.female_speakers_count}` },
    { text: `#Googler Speakers: ${report.googler_speakers_count}` },
    { text: `#GDE Speakers: ${report.gde_speakers_count}` },
    { text: mediaMentionsLineText, linkUrls: mediaMentions.filter(isHttpUrl) },
    { text: `#Content Covered: ${report.content_covered || "-"}` },
    {
      text: `Event Survey Sheet link: ${report.survey_sheet_url || "-"}`,
      linkPrefix: "Event Survey Sheet link: ",
      linkUrl: isHttpUrl(report.survey_sheet_url) ? report.survey_sheet_url.trim() : undefined,
    },
    { text: `Insights & highlight from the event: ${report.insights_highlight || "-"}` },
  ];

  for (const item of detailLines) {
    const lineRange = appendText(`${item.text}\n`, {
      fontSize: { magnitude: 10.5, unit: "PT" },
      ...(item.style ?? {}),
    });
    if (item.linkUrl && item.linkPrefix) {
      const urlStart = lineRange.start + item.linkPrefix.length;
      const urlEnd = lineRange.end - 1;
      if (urlEnd > urlStart) {
        pass1Requests.push({
          updateTextStyle: {
            range: { startIndex: urlStart, endIndex: urlEnd },
            textStyle: { link: { url: item.linkUrl } },
            fields: "link",
          },
        });
      }
    }
    if (item.linkUrls && item.linkUrls.length > 0) {
      let searchFrom = 0;
      for (const u of item.linkUrls) {
        const idx = item.text.indexOf(u, searchFrom);
        if (idx >= 0) {
          pass1Requests.push({
            updateTextStyle: {
              range: { startIndex: lineRange.start + idx, endIndex: lineRange.start + idx + u.length },
              textStyle: { link: { url: u } },
              fields: "link",
            },
          });
          searchFrom = idx + u.length;
        }
      }
    }
  }
  const bulletsEnd = cursor;

  pass1Requests.push({
    createParagraphBullets: {
      range: { startIndex: bulletsStart, endIndex: bulletsEnd },
      bulletPreset: "BULLET_DISC_CIRCLE_SQUARE",
    },
  });

  // Products covered heading
  appendText("\n", { fontSize: { magnitude: 10, unit: "PT" } });
  appendText("Products covered: ", { bold: true, fontSize: { magnitude: 11, unit: "PT" } });
  appendText("Check the product being covered in the event.\n", {
    italic: true,
    fontSize: { magnitude: 10.5, unit: "PT" },
  });

  // Insert 1x4 table at end of Pass 1
  pass1Requests.push({
    insertTable: {
      rows: 1,
      columns: 4,
      location: { index: cursor },
    },
  });

  const pass1Res = await fetch(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}:batchUpdate`, {
    method: "POST",
    headers,
    body: JSON.stringify({ requests: pass1Requests }),
  });
  if (!pass1Res.ok) {
    throw await parseGoogleApiError(pass1Res, "Failed to write report body to Google Doc");
  }

  // 3. Read back document to get exact table cell startIndex values and trailing index
  const getRes = await fetch(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}`, {
    method: "GET",
    headers,
  });
  if (!getRes.ok) {
    throw await parseGoogleApiError(getRes, "Failed to read back Google Doc structure");
  }
  const docJson = (await getRes.json()) as DocsDocumentResponse;
  const content = docJson.body?.content ?? [];
  const tableEl = content.find((el) => Boolean(el.table));
  const tableCells = tableEl?.table?.tableRows?.[0]?.tableCells ?? [];
  const trailingEl = content[content.length - 1];
  const trailingIndex = trailingEl?.startIndex ?? (trailingEl?.endIndex ? trailingEl.endIndex - 1 : null);

  // 4. Pass 2: Populate trailing "10 Best Photos" first, then table columns in reverse index order
  const pass2Requests: Array<Record<string, unknown>> = [];

  if (trailingIndex !== null) {
    let pCursor = trailingIndex;
    const photosHeading = "\n10 Best Photos:\n";
    pass2Requests.push({
      insertText: { location: { index: pCursor }, text: photosHeading },
    });
    pass2Requests.push({
      updateTextStyle: {
        range: { startIndex: pCursor + 1, endIndex: pCursor + photosHeading.length },
        textStyle: { bold: true, fontSize: { magnitude: 11, unit: "PT" } },
        fields: "bold,fontSize",
      },
    });
    pCursor += photosHeading.length;

    const folderUrl = report.best_photos_folder_url?.trim();
    const photos = folderUrl ? [folderUrl] : report.best_photos.length > 0 ? report.best_photos.slice(0, 10) : [" "];
    const photosBulletsStart = pCursor;
    for (const photo of photos) {
      const lineText = `${photo}\n`;
      const start = pCursor;
      const end = start + lineText.length;
      pass2Requests.push({ insertText: { location: { index: start }, text: lineText } });
      pass2Requests.push({
        updateTextStyle: {
          range: { startIndex: start, endIndex: end },
          textStyle: {
            fontSize: { magnitude: 10, unit: "PT" },
            ...(isHttpUrl(photo) ? { link: { url: photo.trim() } } : {}),
          },
          fields: isHttpUrl(photo) ? "fontSize,link" : "fontSize",
        },
      });
      pCursor = end;
    }
    pass2Requests.push({
      createParagraphBullets: {
        range: { startIndex: photosBulletsStart, endIndex: pCursor },
        bulletPreset: "BULLET_DISC_CIRCLE_SQUARE",
      },
    });
  }

  const selectedSet = new Set(report.products_covered ?? []);
  const columnTexts = [
    GOOGLE_REPORT_PRODUCT_COLUMNS[0].map((p) => `${selectedSet.has(p) ? "☑" : "☐"} ${p}`).join("\n"),
    GOOGLE_REPORT_PRODUCT_COLUMNS[1].map((p) => `${selectedSet.has(p) ? "☑" : "☐"} ${p}`).join("\n"),
    GOOGLE_REPORT_PRODUCT_COLUMNS[2].map((p) => `${selectedSet.has(p) ? "☑" : "☐"} ${p}`).join("\n"),
    `Others: List other products covered that are not listed.\n${report.other_products_covered?.trim() ? `\n${report.other_products_covered.trim()}` : ""}`,
  ];

  // Insert in reverse cell order (Col 4 -> Col 3 -> Col 2 -> Col 1) so earlier indices stay valid
  for (let colIdx = Math.min(3, tableCells.length - 1); colIdx >= 0; colIdx--) {
    const cellStart = tableCells[colIdx]?.content?.[0]?.startIndex;
    if (typeof cellStart !== "number") continue;
    const text = columnTexts[colIdx];
    pass2Requests.push({
      insertText: { location: { index: cellStart }, text },
    });
    pass2Requests.push({
      updateTextStyle: {
        range: { startIndex: cellStart, endIndex: cellStart + text.length },
        textStyle: { fontSize: { magnitude: 9.5, unit: "PT" } },
        fields: "fontSize",
      },
    });
    if (colIdx === 3) {
      pass2Requests.push({
        updateTextStyle: {
          range: { startIndex: cellStart, endIndex: cellStart + "Others:".length },
          textStyle: { bold: true },
          fields: "bold",
        },
      });
    }
  }

  if (pass2Requests.length > 0) {
    const pass2Res = await fetch(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}:batchUpdate`, {
      method: "POST",
      headers,
      body: JSON.stringify({ requests: pass2Requests }),
    });
    if (!pass2Res.ok) {
      throw await parseGoogleApiError(pass2Res, "Failed to populate products table in Google Doc");
    }
  }

  // 5. Optional: Move doc into specified Google Drive folder
  const rawFolder = report.drive_folder_url?.trim();
  if (rawFolder) {
    const folderId = extractDriveFolderId(rawFolder);
    if (folderId) {
      const metaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(docId)}?fields=parents&supportsAllDrives=true`,
        { method: "GET", headers },
      );
      if (metaRes.ok) {
        const meta = (await metaRes.json()) as { parents?: string[] };
        const prevParents = (meta.parents ?? []).join(",");
        const moveParams = new URLSearchParams({
          addParents: folderId,
          supportsAllDrives: "true",
        });
        if (prevParents) {
          moveParams.set("removeParents", prevParents);
        }
        const moveRes = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(docId)}?${moveParams.toString()}`,
          { method: "PATCH", headers },
        );
        if (!moveRes.ok) {
          throw await parseGoogleApiError(moveRes, "Created doc, but failed to move it into the target Drive folder");
        }
      }
    }
  }

  return {
    docId,
    docUrl: `https://docs.google.com/document/d/${docId}/edit`,
  };
}
