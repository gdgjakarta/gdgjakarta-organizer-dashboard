"use client";

export interface DriveImageFile {
  id: string;
  name: string;
  mimeType: string;
  thumbnailLink?: string;
  webViewLink?: string;
  width?: number;
  height?: number;
}

const IMAGE_MIME_QUERY = "(mimeType='image/jpeg' or mimeType='image/png' or mimeType='image/webp')";

function getWorkspaceApiKey(): string {
  return (process.env.NEXT_PUBLIC_GOOGLE_WORKSPACE_API_KEY || process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "").trim();
}

interface DriveListApiResponse {
  files?: Array<{
    id?: string;
    name?: string;
    mimeType?: string;
    thumbnailLink?: string;
    webViewLink?: string;
    imageMediaMetadata?: { width?: number; height?: number };
  }>;
  nextPageToken?: string;
  error?: { message?: string };
}

async function queryDriveFiles(
  q: string,
  accessToken?: string | null,
  pageSize = 60,
): Promise<NonNullable<DriveListApiResponse["files"]>> {
  const params = new URLSearchParams({
    q,
    fields: "files(id,name,mimeType,thumbnailLink,webViewLink,imageMediaMetadata(width,height)),nextPageToken",
    pageSize: String(pageSize),
    orderBy: "modifiedTime desc",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });

  const apiKey = getWorkspaceApiKey();
  const headers: Record<string, string> = {};
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  } else if (apiKey) {
    params.set("key", apiKey);
  }

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, { headers });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Drive API error (${res.status}): ${errText.slice(0, 180)}`);
  }

  const data = (await res.json()) as DriveListApiResponse;
  return data.files ?? [];
}

/**
 * Lists image files inside a Google Drive folder (up to maxFiles).
 * Supports publicly shared folders via API key and OAuth-authorized folders via accessToken.
 * If the root folder has no direct images, automatically checks a "Best Photos" subfolder first.
 */
export async function listDriveFolderImages(
  folderId: string,
  options: { accessToken?: string | null; maxFiles?: number } = {},
): Promise<{ files: DriveImageFile[]; usedSubfolderName?: string }> {
  const maxFiles = options.maxFiles ?? 40;
  const safeFolderId = folderId.replace(/'/g, "\\'");
  const imageQuery = `'${safeFolderId}' in parents and ${IMAGE_MIME_QUERY} and trashed=false`;

  const tryFetch = async (q: string) => {
    // Try API key first (works for "Anyone with the link" folders without needing extra scopes),
    // then fall back to the OAuth access token if provided.
    const apiKey = getWorkspaceApiKey();
    if (apiKey) {
      try {
        const publicFiles = await queryDriveFiles(q, null, maxFiles);
        if (publicFiles.length > 0) return publicFiles;
      } catch {
        // Fall through to OAuth token attempt
      }
    }
    if (options.accessToken) {
      return queryDriveFiles(q, options.accessToken, maxFiles);
    }
    if (!apiKey) {
      throw new Error("Missing Google Workspace API key or Drive access token.");
    }
    return [];
  };

  let rawFiles = await tryFetch(imageQuery);
  let usedSubfolderName: string | undefined;

  // If root has no direct images, check for a "Best Photos" subfolder (GDG Jakarta documentation convention)
  if (rawFiles.length === 0) {
    const subfolderQuery = `'${safeFolderId}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`;
    const subfolders = await tryFetch(subfolderQuery).catch(() => []);
    const bestPhotosFolder =
      subfolders.find((f) => f.name?.trim().toLowerCase().includes("best photo")) ?? subfolders[0];
    if (bestPhotosFolder?.id) {
      const subId = bestPhotosFolder.id.replace(/'/g, "\\'");
      const subImages = await tryFetch(`'${subId}' in parents and ${IMAGE_MIME_QUERY} and trashed=false`).catch(
        () => [],
      );
      if (subImages.length > 0) {
        rawFiles = subImages;
        usedSubfolderName = bestPhotosFolder.name || undefined;
      }
    }
  }

  const files: DriveImageFile[] = rawFiles
    .filter((f): f is typeof f & { id: string; name: string } => Boolean(f.id && f.name))
    .slice(0, maxFiles)
    .map((f) => ({
      id: f.id,
      name: f.name,
      mimeType: f.mimeType || "image/jpeg",
      thumbnailLink: f.thumbnailLink,
      webViewLink: f.webViewLink,
      width: f.imageMediaMetadata?.width,
      height: f.imageMediaMetadata?.height,
    }));

  return { files, usedSubfolderName };
}

/**
 * Downloads a Drive image file as a Blob (via OAuth token or public API key).
 */
export async function fetchDriveImageBlob(fileId: string, accessToken?: string | null): Promise<Blob> {
  const apiKey = getWorkspaceApiKey();
  const baseUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;

  if (accessToken) {
    const res = await fetch(baseUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (res.ok) {
      return res.blob();
    }
  }

  if (apiKey) {
    const res = await fetch(`${baseUrl}&key=${encodeURIComponent(apiKey)}`);
    if (res.ok) {
      return res.blob();
    }
  }

  throw new Error(`Unable to download image (${fileId}) from Google Drive.`);
}

/**
 * Resizes an image Blob in the browser using <canvas> into a web-optimized JPEG
 * (used both for fast 512px Gemini curation thumbnails and 1600px R2 uploads).
 */
export async function resizeImageBlobToJpeg(
  blob: Blob,
  maxDimension: number,
  quality = 0.82,
): Promise<{ blob: Blob; base64: string; width: number; height: number }> {
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const targetW = Math.max(1, Math.round(bitmap.width * scale));
    const targetH = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context unavailable.");
    }
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);

    const outBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Failed to encode JPEG blob."))), "image/jpeg", quality);
    });

    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;

    return { blob: outBlob, base64, width: targetW, height: targetH };
  } finally {
    bitmap.close();
  }
}
