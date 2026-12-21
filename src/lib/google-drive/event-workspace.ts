import type { EventDriveWorkspace } from "@/lib/firestore/types";
import {
  FIREBASE_SERVICE_ACCOUNT_ENV,
  getServiceAccountAccessToken,
  isServiceAccountConfigured,
} from "@/lib/google-service-account";

export const GOOGLE_DRIVE_SERVICE_ACCOUNT_ENV = "GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON";
export const GOOGLE_DRIVE_EVENTS_ROOT_FOLDER_ENV = "GOOGLE_DRIVE_EVENTS_ROOT_FOLDER_ID";
export const GOOGLE_DRIVE_EVENT_TRIX_TEMPLATE_ENV = "GOOGLE_DRIVE_EVENT_TRIX_TEMPLATE_ID";

export const DEFAULT_EVENT_DRIVE_ROOT_FOLDER_ID = "1oVQvrA-rRAphHPN1P07a-Awr2HpZmNVf";
export const DEFAULT_EVENT_TRIX_TEMPLATE_FILE_ID = "1YA15SzFzkR9Iu47w_pmuT-wMAu5mYmK9uNadcO87m7E";

export const EVENT_WORKSPACE_SUBFOLDERS = [
  "Documentationship",
  "Designship",
  "Sponsorship",
  "Registrationship",
  "Speakership",
  "Post-Event",
] as const;

export const DOCUMENTATIONSHIP_SUBFOLDERS = [
  "Best Photos",
  "Video Highlight",
  "CAM [Photographer Name 1]",
  "CAM [Photographer Name 2]",
] as const;

const DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";
const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";
const DRIVE_SPREADSHEET_MIME = "application/vnd.google-apps.spreadsheet";
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";

export interface DriveFolderSummary {
  id: string;
  name: string;
  url: string;
  modifiedTime?: string;
}

export interface DriveCreatedItem {
  id: string;
  name: string;
  url: string;
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function driveFolderUrl(folderId: string): string {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
}

function driveFileUrl(fileId: string, mimeType?: string): string {
  if (mimeType === DRIVE_SPREADSHEET_MIME) {
    return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(fileId)}/edit`;
  }
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`;
}

function getCurrentJakartaYear(): string {
  try {
    const formatted = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
    }).format(new Date());
    if (/^\d{4}$/.test(formatted)) {
      return formatted;
    }
  } catch {
    // Fallback below
  }
  return String(new Date().getUTCFullYear());
}

export function getEventDriveRootFolderId(): string {
  return process.env[GOOGLE_DRIVE_EVENTS_ROOT_FOLDER_ENV]?.trim() || DEFAULT_EVENT_DRIVE_ROOT_FOLDER_ID;
}

export function getEventTrixTemplateFileId(): string {
  return process.env[GOOGLE_DRIVE_EVENT_TRIX_TEMPLATE_ENV]?.trim() || DEFAULT_EVENT_TRIX_TEMPLATE_FILE_ID;
}

export function getEventDriveRootFolderUrl(): string {
  return driveFolderUrl(getEventDriveRootFolderId());
}

export function extractEventYear(startDate?: string | null): string {
  if (typeof startDate === "string") {
    const trimmed = startDate.trim();
    const match = trimmed.match(/(?:^|\D)(20\d{2}|19\d{2})(?:\D|$)/);
    if (match?.[1]) {
      return match[1];
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      try {
        const year = new Intl.DateTimeFormat("en-US", {
          timeZone: "Asia/Jakarta",
          year: "numeric",
        }).format(parsed);
        if (/^\d{4}$/.test(year)) {
          return year;
        }
      } catch {
        return String(parsed.getUTCFullYear());
      }
    }
  }
  return getCurrentJakartaYear();
}

function stripControlChars(value: string): string {
  let result = "";
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    result += code <= 0x1f || code === 0x7f ? " " : value[i];
  }
  return result;
}

export function sanitizeDriveItemName(name: string, fallback: string): string {
  const clean = stripControlChars(String(name ?? ""))
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 150)
    .trim();
  if (clean) return clean;
  return stripControlChars(String(fallback ?? "Untitled Event"))
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 150)
    .trim();
}

export function buildFallbackDriveNames(
  eventTitle: string,
  startDate?: string | null,
): { folderName: string; trixName: string } {
  const year = extractEventYear(startDate);
  const cleanTitle = sanitizeDriveItemName(eventTitle, "GDG Jakarta Event");
  const endsWithYear = new RegExp(`(?:^|\\s)${year}$`).test(cleanTitle);
  const folderName = sanitizeDriveItemName(
    endsWithYear ? cleanTitle : `${cleanTitle} ${year}`,
    `GDG Jakarta Event ${year}`,
  );
  const trixName = sanitizeDriveItemName(`[Trix] ${folderName}`, `[Trix] ${folderName}`);
  return { folderName, trixName };
}

export function isEventDriveServiceAccountConfigured(): boolean {
  return (
    isServiceAccountConfigured(GOOGLE_DRIVE_SERVICE_ACCOUNT_ENV) ||
    isServiceAccountConfigured(FIREBASE_SERVICE_ACCOUNT_ENV)
  );
}

export async function getEventDriveAccessToken(): Promise<string> {
  const envVar = isServiceAccountConfigured(GOOGLE_DRIVE_SERVICE_ACCOUNT_ENV)
    ? GOOGLE_DRIVE_SERVICE_ACCOUNT_ENV
    : FIREBASE_SERVICE_ACCOUNT_ENV;
  return getServiceAccountAccessToken(DRIVE_SCOPE, envVar);
}

async function parseDriveError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: { message?: string } };
    if (data?.error?.message) {
      return data.error.message;
    }
  } catch {
    // Ignore non-JSON error bodies
  }
  return `${fallback} (HTTP ${res.status})`;
}

export async function listDriveChildFolders(parentId: string, accessToken: string): Promise<DriveFolderSummary[]> {
  const cleanParent = parentId.trim();
  if (!cleanParent) return [];

  const q = `'${escapeDriveQueryValue(cleanParent)}' in parents and mimeType = '${DRIVE_FOLDER_MIME}' and trashed = false`;
  const params = new URLSearchParams({
    q,
    fields: "files(id,name,webViewLink,modifiedTime)",
    orderBy: "name_natural",
    pageSize: "100",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });

  const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
    signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(12_000) : undefined,
  });

  if (!res.ok) {
    throw new Error(await parseDriveError(res, "Failed to list Google Drive folders"));
  }

  const data = (await res.json()) as {
    files?: Array<{ id?: string; name?: string; webViewLink?: string; modifiedTime?: string }>;
  };

  return (data.files ?? [])
    .filter((f): f is { id: string; name: string; webViewLink?: string; modifiedTime?: string } =>
      Boolean(f.id && f.name),
    )
    .map((f) => ({
      id: f.id,
      name: f.name,
      url: f.webViewLink || driveFolderUrl(f.id),
      modifiedTime: f.modifiedTime,
    }));
}

export async function listSampleSiblingTrixNames(siblingFolderIds: string[], accessToken: string): Promise<string[]> {
  const targetIds = siblingFolderIds
    .map((id) => id.trim())
    .filter(Boolean)
    .slice(0, 5);
  if (targetIds.length === 0) return [];

  const results = await Promise.allSettled(
    targetIds.map(async (folderId) => {
      const q = `'${escapeDriveQueryValue(folderId)}' in parents and mimeType = '${DRIVE_SPREADSHEET_MIME}' and trashed = false`;
      const params = new URLSearchParams({
        q,
        fields: "files(name)",
        pageSize: "10",
        supportsAllDrives: "true",
        includeItemsFromAllDrives: "true",
      });
      const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/json",
        },
        signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(8_000) : undefined,
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { files?: Array<{ name?: string }> };
      return (data.files ?? []).map((f) => f.name?.trim()).filter((name): name is string => Boolean(name));
    }),
  );

  const uniqueNames = new Set<string>();
  for (const result of results) {
    if (result.status !== "fulfilled") continue;
    for (const name of result.value) {
      uniqueNames.add(name);
    }
  }
  return Array.from(uniqueNames).slice(0, 15);
}

export async function createDriveFolder(
  name: string,
  parentId: string,
  accessToken: string,
): Promise<DriveCreatedItem> {
  const cleanName = sanitizeDriveItemName(name, "New Folder");
  const params = new URLSearchParams({
    fields: "id,name,webViewLink",
    supportsAllDrives: "true",
  });

  const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      name: cleanName,
      mimeType: DRIVE_FOLDER_MIME,
      parents: [parentId.trim()],
    }),
    signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(15_000) : undefined,
  });

  if (!res.ok) {
    throw new Error(await parseDriveError(res, `Failed to create folder "${cleanName}"`));
  }

  const data = (await res.json()) as { id?: string; name?: string; webViewLink?: string };
  if (!data.id) {
    throw new Error(`Google Drive did not return an ID for folder "${cleanName}".`);
  }

  return {
    id: data.id,
    name: data.name || cleanName,
    url: data.webViewLink || driveFolderUrl(data.id),
  };
}

export async function copyDriveFile(
  sourceFileId: string,
  name: string,
  parentId: string,
  accessToken: string,
): Promise<DriveCreatedItem> {
  const cleanName = sanitizeDriveItemName(name, "[Trix] Event");
  const params = new URLSearchParams({
    fields: "id,name,webViewLink,mimeType",
    supportsAllDrives: "true",
  });

  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(sourceFileId.trim())}/copy?${params.toString()}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        name: cleanName,
        parents: [parentId.trim()],
      }),
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(20_000) : undefined,
    },
  );

  if (!res.ok) {
    throw new Error(await parseDriveError(res, `Failed to copy template file as "${cleanName}"`));
  }

  const data = (await res.json()) as { id?: string; name?: string; webViewLink?: string; mimeType?: string };
  if (!data.id) {
    throw new Error(`Google Drive did not return an ID for copied file "${cleanName}".`);
  }

  return {
    id: data.id,
    name: data.name || cleanName,
    url: data.webViewLink || driveFileUrl(data.id, data.mimeType || DRIVE_SPREADSHEET_MIME),
  };
}

export async function shareDriveFileAnyoneReader(
  fileId: string,
  accessToken: string,
): Promise<{ ok: boolean; warning?: string }> {
  try {
    const params = new URLSearchParams({ supportsAllDrives: "true" });
    const res = await fetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId.trim())}/permissions?${params.toString()}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          role: "reader",
          type: "anyone",
        }),
        signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(10_000) : undefined,
      },
    );

    if (!res.ok) {
      const msg = await parseDriveError(res, "Could not set public view access on Documentationship folder");
      return { ok: false, warning: msg };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      warning: err instanceof Error ? err.message : "Could not set public view access on Documentationship folder",
    };
  }
}

export async function createEventDriveWorkspace(input: {
  programFolderId: string;
  programFolderName: string;
  folderName: string;
  trixName: string;
}): Promise<{ workspace: EventDriveWorkspace; publicShareWarning?: string }> {
  const programFolderId = input.programFolderId.trim();
  const programFolderName = sanitizeDriveItemName(input.programFolderName, "Program");
  const folderName = sanitizeDriveItemName(input.folderName, "GDG Jakarta Event");
  const trixName = sanitizeDriveItemName(input.trixName, `[Trix] ${folderName}`);

  if (!programFolderId) {
    throw new Error("Please select a target program folder in Google Drive.");
  }

  const accessToken = await getEventDriveAccessToken();
  const templateFileId = getEventTrixTemplateFileId();

  // 1. Create the event root folder inside the selected program folder
  const rootFolder = await createDriveFolder(folderName, programFolderId, accessToken);

  // 2. Create the 6 top-level workspace subfolders in parallel
  const topLevelResults = await Promise.all(
    EVENT_WORKSPACE_SUBFOLDERS.map(async (subName) => createDriveFolder(subName, rootFolder.id, accessToken)),
  );

  const subfoldersMap: Record<string, { id: string; name: string; url: string }> = {};
  for (const item of topLevelResults) {
    subfoldersMap[item.name] = {
      id: item.id,
      name: item.name,
      url: item.url,
    };
  }

  const docFolder = subfoldersMap.Documentationship;
  const postEventFolder = subfoldersMap["Post-Event"];
  if (!docFolder || !postEventFolder) {
    throw new Error("Failed to resolve required workspace subfolders (Documentationship / Post-Event).");
  }

  // 3. In parallel: create Documentationship subfolders, share Documentationship anyone:reader, copy template Trix
  const [docSubfolders, shareResult, trixFile] = await Promise.all([
    Promise.all(
      DOCUMENTATIONSHIP_SUBFOLDERS.map(async (subName) => createDriveFolder(subName, docFolder.id, accessToken)),
    ),
    shareDriveFileAnyoneReader(docFolder.id, accessToken),
    copyDriveFile(templateFileId, trixName, rootFolder.id, accessToken),
  ]);

  const docSubMap = new Map<string, DriveCreatedItem>();
  for (const item of docSubfolders) {
    docSubMap.set(item.name, item);
  }
  const bestPhotosFolder = docSubMap.get("Best Photos");
  const videoHighlightFolder = docSubMap.get("Video Highlight");

  if (!bestPhotosFolder || !videoHighlightFolder) {
    throw new Error("Failed to resolve Documentationship subfolders (Best Photos / Video Highlight).");
  }

  const workspace: EventDriveWorkspace = {
    program_folder_id: programFolderId,
    program_folder_name: programFolderName,
    root_folder_id: rootFolder.id,
    root_folder_name: rootFolder.name,
    root_folder_url: rootFolder.url,
    trix_file_id: trixFile.id,
    trix_file_name: trixFile.name,
    trix_file_url: trixFile.url,
    documentationship_folder_id: docFolder.id,
    documentationship_folder_url: docFolder.url,
    best_photos_folder_id: bestPhotosFolder.id,
    best_photos_folder_url: bestPhotosFolder.url,
    video_highlight_folder_id: videoHighlightFolder.id,
    video_highlight_folder_url: videoHighlightFolder.url,
    post_event_folder_id: postEventFolder.id,
    post_event_folder_url: postEventFolder.url,
    subfolders: subfoldersMap,
    documentationship_public_shared: shareResult.ok,
    ...(shareResult.warning ? { public_share_warning: shareResult.warning } : {}),
    created_at: new Date().toISOString(),
  };

  return {
    workspace,
    ...(shareResult.warning ? { publicShareWarning: shareResult.warning } : {}),
  };
}
