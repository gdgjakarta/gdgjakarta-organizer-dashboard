"use server";

import { revalidatePath } from "next/cache";

import { hashInviteToken, registrationInviteScope as inviteScope, verifyInviteTokenHash } from "@/lib/cfp/token-crypto";
import { isServiceAccountConfigured } from "@/lib/google-service-account";
import { extractApiMessage } from "@/lib/utils";

import { isAuthorizedExecutiveOrganizerSession } from "./auth-guard";
import {
  getFirestoreDoc,
  getFirestoreEventByIdServer,
  getFirestoreServiceToken,
  patchFirestoreDocDetailed,
} from "./firestore-admin";
import { randomBytes } from "node:crypto";

const PRIVATE_COLLECTION = "event_registration_private";
const UNAUTHORIZED = "Unauthorized: Executive Organizer privileges required.";

export async function getRegistrationLateInviteTokenAction(
  eventId: string | number,
): Promise<{ success: boolean; late_invite_token?: string | null; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) return { success: false, error: UNAUTHORIZED };
  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const doc = await getFirestoreDoc(PRIVATE_COLLECTION, String(eventId), serviceToken);
    const token = doc?.late_invite_token;
    return { success: true, late_invite_token: typeof token === "string" && token ? token : null };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to read registration invite token.") };
  }
}

async function writeLateInvite(eventId: string | number, rawToken: string | null, tokenHash: string | null) {
  const now = new Date().toISOString();
  const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
  const privateSaved = await patchFirestoreDocDetailed(
    PRIVATE_COLLECTION,
    String(eventId),
    { event_id: String(eventId), late_invite_token: rawToken, updated_at: now },
    false,
    serviceToken,
  );
  if (!privateSaved.ok) return privateSaved.error || "Failed to save private registration invite token.";

  const publicSaved = await patchFirestoreDocDetailed(
    "events",
    String(eventId),
    { registration_late_invite_token_hash: tokenHash, updated_at: now },
    true,
    serviceToken,
  );
  if (!publicSaved.ok) return publicSaved.error || "Failed to update registration invite token hash.";

  revalidatePath(`/dashboard/events/${eventId}`);
  revalidatePath(`/events/${eventId}`);
  return null;
}

export async function regenerateRegistrationLateInviteTokenAction(
  eventId: string | number,
): Promise<{ success: boolean; late_invite_token?: string; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) return { success: false, error: UNAUTHORIZED };
  try {
    const event = await getFirestoreEventByIdServer(String(eventId));
    if (!event) return { success: false, error: "Event not found." };

    const rawToken = `reginv_${randomBytes(16).toString("hex")}`;
    const error = await writeLateInvite(eventId, rawToken, hashInviteToken(inviteScope(eventId), rawToken));
    return error ? { success: false, error } : { success: true, late_invite_token: rawToken };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to generate registration invite link.") };
  }
}

export async function revokeRegistrationLateInviteTokenAction(
  eventId: string | number,
): Promise<{ success: boolean; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) return { success: false, error: UNAUTHORIZED };
  try {
    const error = await writeLateInvite(eventId, null, null);
    return error ? { success: false, error } : { success: true };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to revoke registration invite link.") };
  }
}

/** Server-only check (also used by the public event page) of a raw `?invite=` token against the stored hash. */
export async function verifyRegistrationLateInviteAction(
  eventId: string | number,
  inviteToken: string | null | undefined,
): Promise<{ valid: boolean }> {
  if (!inviteToken?.trim()) return { valid: false };
  try {
    const event = await getFirestoreEventByIdServer(String(eventId));
    return {
      valid: verifyInviteTokenHash(inviteScope(eventId), inviteToken, event?.registration_late_invite_token_hash),
    };
  } catch {
    return { valid: false };
  }
}
