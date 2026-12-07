import { type NextRequest, NextResponse } from "next/server";

import { uploadMediaObject } from "@/lib/r2/client";
import { sanitizeStorageName } from "@/lib/r2/utils";
import { getAuthenticatedSessionUser } from "@/server/auth-guard";
import { getFirestoreEventByIdServer } from "@/server/firestore-admin";

export const dynamic = "force-dynamic";

const MAX_CFP_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_IMAGE_MIME_TYPES: Record<string, true> = {
  "image/jpeg": true,
  "image/png": true,
  "image/webp": true,
};

const ALLOWED_IMAGE_EXTENSIONS: Record<string, true> = {
  jpg: true,
  jpeg: true,
  png: true,
  webp: true,
};

/**
 * POST /api/events/upload-cfp-photo
 * Uploads a CFP speaker or co-speaker headshot to Cloudflare R2:
 * cfp/<event-id>/<uid>-<timestamp>.<ext>
 *
 * Gated by Firebase Auth session (`auth_token` cookie) and `event.cfp_config.enabled`.
 */
export async function POST(request: NextRequest) {
  try {
    const authUser = await getAuthenticatedSessionUser();
    if (!authUser?.id || !authUser.email) {
      return NextResponse.json(
        { error: "Authentication required. Please sign in with Google to upload a speaker photo." },
        { status: 401 },
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const eventId = formData.get("eventId")?.toString()?.trim() || "";

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "No image file provided." }, { status: 400 });
    }
    if (!eventId) {
      return NextResponse.json({ error: "Missing event ID." }, { status: 400 });
    }

    const event = await getFirestoreEventByIdServer(eventId);
    if (!event) {
      return NextResponse.json({ error: "Event not found." }, { status: 404 });
    }
    if (!event.cfp_config?.enabled) {
      return NextResponse.json({ error: "Call for Speakers is not enabled for this event." }, { status: 403 });
    }

    if (file.name.includes("..") || file.name.includes("/") || file.name.includes("\\")) {
      return NextResponse.json({ error: "Invalid filename." }, { status: 400 });
    }

    const mimeType = (file.type || "").toLowerCase().trim();
    if (!ALLOWED_IMAGE_MIME_TYPES[mimeType]) {
      return NextResponse.json(
        { error: "Disallowed file type. Only JPEG, PNG, and WebP images are allowed." },
        { status: 400 },
      );
    }

    const lastDot = file.name.lastIndexOf(".");
    const rawExt =
      lastDot > 0
        ? file.name
            .slice(lastDot + 1)
            .toLowerCase()
            .trim()
        : "";
    if (!ALLOWED_IMAGE_EXTENSIONS[rawExt]) {
      return NextResponse.json(
        { error: "Disallowed file extension. Only .jpg, .jpeg, .png, and .webp are allowed." },
        { status: 400 },
      );
    }

    if (file.size > MAX_CFP_PHOTO_BYTES) {
      return NextResponse.json(
        { error: `Photo size (${(file.size / (1024 * 1024)).toFixed(1)} MB) exceeds the 5 MB limit.` },
        { status: 400 },
      );
    }

    const sanitizedEventId = sanitizeStorageName(eventId, true) || "event";
    const sanitizedUid = sanitizeStorageName(authUser.id, true) || "speaker";
    const cleanExt = sanitizeStorageName(rawExt, false) || "jpg";
    const prefix = `cfp/${sanitizedEventId}/`;
    const fileName = `${sanitizedUid}-${Date.now()}.${cleanExt}`;

    const arrayBuffer = await file.arrayBuffer();
    const res = await uploadMediaObject(prefix, fileName, arrayBuffer, {
      contentType: mimeType,
      customMetadata: {
        originalName: file.name,
        eventId,
        uploaderUid: authUser.id,
        uploadedAt: new Date().toISOString(),
      },
    });

    if (!res.success || !res.item) {
      return NextResponse.json({ error: res.error ?? "Failed to upload photo to storage." }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      url: res.item.url,
      key: res.item.key,
      name: res.item.name,
      size: res.item.size,
      contentType: res.item.contentType,
    });
  } catch (error) {
    console.error("[CFP Photo Upload API] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal Server Error" },
      { status: 500 },
    );
  }
}
