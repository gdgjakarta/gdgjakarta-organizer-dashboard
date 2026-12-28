import { NextResponse } from "next/server";

import { type EventStreamSessionDoc, isValidStreamEventId } from "@/lib/events/stream-access";
import { getFirestoreDoc, getFirestoreServiceToken, patchFirestoreDocDetailed } from "@/server/firestore-admin";

const MAX_BEACON_BODY_BYTES = 1024;
const SESSION_ID_REGEX = /^strm_[a-f0-9]{32}$/;

/**
 * Beacon / keepalive endpoint called on `pagehide` / `beforeunload` to expire an active viewing session immediately.
 */
export async function POST(request: Request, context: { params: Promise<{ eventId: string }> }) {
  try {
    const { eventId } = await context.params;
    if (!isValidStreamEventId(eventId)) {
      return NextResponse.json({ ok: false, error: "Invalid eventId" }, { status: 400 });
    }

    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_BEACON_BODY_BYTES) {
      return NextResponse.json({ ok: false, error: "Payload too large" }, { status: 413 });
    }

    const rawBody = await request.text();
    if (!rawBody) {
      return NextResponse.json({ ok: false, error: "Empty body" }, { status: 400 });
    }
    if (rawBody.length > MAX_BEACON_BODY_BYTES) {
      return NextResponse.json({ ok: false, error: "Payload too large" }, { status: 413 });
    }

    let parsed: { sessionId?: unknown };
    try {
      const json: unknown = JSON.parse(rawBody);
      if (!json || typeof json !== "object" || Array.isArray(json)) {
        return NextResponse.json({ ok: false, error: "Invalid payload" }, { status: 400 });
      }
      parsed = json as { sessionId?: unknown };
    } catch {
      return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
    }

    const sessionId = typeof parsed.sessionId === "string" ? parsed.sessionId.trim() : "";

    if (!SESSION_ID_REGEX.test(sessionId)) {
      return NextResponse.json({ ok: false, error: "Invalid sessionId" }, { status: 400 });
    }

    const serviceToken = await getFirestoreServiceToken();
    const doc = (await getFirestoreDoc(
      "event_stream_sessions",
      sessionId,
      serviceToken,
    )) as EventStreamSessionDoc | null;
    if (!doc || doc.event_id !== eventId) {
      return NextResponse.json({ ok: true, expired: false });
    }

    if (doc.status !== "active") {
      return NextResponse.json({ ok: true, expired: false });
    }

    const now = Date.now();
    const patchRes = await patchFirestoreDocDetailed(
      "event_stream_sessions",
      sessionId,
      {
        status: "expired",
        last_heartbeat_at: now,
        ended_at: now,
      },
      true,
      serviceToken,
    );
    if (!patchRes.ok) {
      return NextResponse.json({ ok: false }, { status: 500 });
    }

    return NextResponse.json({ ok: true, expired: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
