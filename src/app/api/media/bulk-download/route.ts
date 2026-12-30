import { type NextRequest, NextResponse } from "next/server";

import { getMediaObjectStream } from "@/lib/r2/client";
import { sanitizeStorageName, splitStorageKey } from "@/lib/r2/utils";
import { createZipStream, deduplicateZipEntryName, type ZipStreamEntry } from "@/lib/r2/zip";
import { isAuthorizedExecutiveOrganizerSession as isAuthorizedOrganizerSession } from "@/server/auth-guard";

export const dynamic = "force-dynamic";

const MAX_BULK_DOWNLOAD_FILES = 100;

function isSafeFileKey(key: unknown): key is string {
  return (
    typeof key === "string" &&
    key.length > 0 &&
    !key.startsWith("/") &&
    !key.endsWith("/") &&
    !key.includes("..") &&
    !key.includes("\0")
  );
}

/**
 * POST /api/media/bulk-download
 * Streams selected Cloudflare R2 objects as a single uncompressed ZIP archive.
 */
export async function POST(request: NextRequest) {
  if (!(await isAuthorizedOrganizerSession())) {
    return NextResponse.json({ error: "Unauthorized: Organizer privileges required" }, { status: 401 });
  }

  let body: { keys?: unknown; archiveName?: unknown };
  try {
    body = (await request.json()) as { keys?: unknown; archiveName?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  if (!Array.isArray(body.keys)) {
    return NextResponse.json({ error: "keys must be an array" }, { status: 400 });
  }

  const uniqueKeys = Array.from(new Set(body.keys.filter(isSafeFileKey)));
  if (uniqueKeys.length === 0) {
    return NextResponse.json({ error: "No valid files selected for download" }, { status: 400 });
  }

  if (uniqueKeys.length > MAX_BULK_DOWNLOAD_FILES) {
    return NextResponse.json(
      { error: `You can download up to ${MAX_BULK_DOWNLOAD_FILES} files at once` },
      { status: 400 },
    );
  }

  // Locate at least one existing object before starting the ZIP stream so missing-only requests return 404.
  let firstObject: R2ObjectBody | null = null;
  let firstKey = "";
  let nextIndex = 0;

  while (nextIndex < uniqueKeys.length && !firstObject) {
    const candidateKey = uniqueKeys[nextIndex];
    nextIndex++;
    const obj = await getMediaObjectStream(candidateKey);
    if (obj) {
      firstObject = obj;
      firstKey = candidateKey;
    }
  }

  if (!firstObject) {
    return NextResponse.json({ error: "None of the selected files were found in storage" }, { status: 404 });
  }

  const remainingKeys = uniqueKeys.slice(nextIndex);
  const usedNames = new Set<string>();

  async function* zipEntries(): AsyncGenerator<ZipStreamEntry> {
    if (firstObject) {
      const { name } = splitStorageKey(firstKey);
      yield {
        name: deduplicateZipEntryName(name, usedNames),
        body: firstObject.body as unknown as ReadableStream<Uint8Array>,
        lastModified: firstObject.uploaded,
      };
    }

    for (const key of remainingKeys) {
      const obj = await getMediaObjectStream(key);
      if (!obj) continue;
      const { name } = splitStorageKey(key);
      yield {
        name: deduplicateZipEntryName(name, usedNames),
        body: obj.body as unknown as ReadableStream<Uint8Array>,
        lastModified: obj.uploaded,
      };
    }
  }

  const rawArchiveName = typeof body.archiveName === "string" ? body.archiveName : "gdg-jakarta-media";
  const cleanArchiveBase = sanitizeStorageName(rawArchiveName.replace(/\.zip$/i, ""), true) || "gdg-jakarta-media";

  const zipStream = createZipStream(zipEntries());

  return new Response(zipStream, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${cleanArchiveBase}.zip"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
