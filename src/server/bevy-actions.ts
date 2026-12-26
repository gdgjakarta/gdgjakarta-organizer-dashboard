"use server";
import { revalidatePath } from "next/cache";

import {
  type AddBevyChapterTeamMemberParams,
  addBevyChapterTeamMember,
  type BevyPersonInput,
  type BevyPersonResponse,
  createBevyExternalEvent,
  createBevyPerson,
  deleteBevyAttendee,
  deleteBevyChapterTeamMember,
  ensureAlgoliaMemberConfig,
  findBevyAttendeeIdByEmail,
  generateBevyAiEventDetails,
  getAllBevyChapterEvents,
  getAllBevyEventAttendees,
  getBevyChapterEvents,
  getBevyChapterMemberById,
  getBevyChapterMembers,
  getBevyChapterTeams,
  getBevyEventAttendees,
  getBevyPerson,
  getCachedCheckInRate,
  getMemberById,
  importMemberToBevy,
  modifyBevyAiEventContent,
  normalizeBevyMemberId,
  putBevyAttendeeCheckIn,
  reorderBevyChapterTeam,
  resolveRegistrantCheckInRate,
  searchBevyChapterMembers,
  searchBevyPersons,
  type UpdateBevyChapterTeamMemberParams,
  updateBevyChapterTeamMember,
  updateBevyEvent,
  updateBevyPerson,
} from "@/lib/bevy/client";
import type {
  BevyAiContentModificationParams,
  BevyChapterTeamMember,
  BevyCreateEventInput,
  BevyUpdateEventInput,
  BevyUser,
  CheckInRateResult,
} from "@/lib/bevy/types";

/**
 * Server action to fetch Bevy chapter events safely on the server
 */
export async function fetchBevyChapterEventsAction(
  pageSize = 100,
  page = 1,
  includeHidden = true,
  status = "Published",
) {
  return await getBevyChapterEvents(undefined, pageSize, page, includeHidden, status);
}

/**
 * Server action to fetch all Bevy chapter events across all pages safely on the server
 */
export async function fetchAllBevyChapterEventsAction(includeHidden = true, status = "All") {
  return await getAllBevyChapterEvents(undefined, includeHidden, status);
}

export async function getAllEventsAction(includeHidden = true, status = "All") {
  return await fetchAllBevyChapterEventsAction(includeHidden, status);
}

import { isAuthorizedOrganizerSession } from "./auth-guard";

/**
 * Server action to fetch Bevy chapter members safely on the server.
 * Protected: requires an active organizer session.
 */
export async function fetchBevyChapterMembersAction(pageSize = 200, page = 1, orderBy = "-created_date") {
  if (!(await isAuthorizedOrganizerSession())) {
    console.warn("[Security] Blocked unauthorized attempt to fetch Bevy chapter members");
    return { count: 0, results: [] };
  }
  const [teamMembers, membersResponse] = await Promise.all([
    getBevyChapterTeams(),
    getBevyChapterMembers(undefined, pageSize, page, orderBy),
  ]);

  if (!membersResponse) {
    return { count: 0, results: [] };
  }

  interface TeamInfo {
    roleTitle: string;
    avatarUrl?: string;
    company?: string;
  }
  const teamMap = new Map<string, TeamInfo>();
  for (const tm of teamMembers || []) {
    const email = tm.user?.email?.toLowerCase();
    const userId = tm.user?.id ? String(tm.user.id) : String(tm.user_id || "");
    let roleTitle = "Organizer";

    if (typeof tm.role === "object" && tm.role !== null && "name" in tm.role && tm.role.name) {
      roleTitle = tm.role.name;
    } else if (typeof tm.role === "string" && tm.role) {
      roleTitle = tm.role;
    } else if (tm.title) {
      roleTitle = tm.title;
    }

    const teamInfo: TeamInfo = {
      roleTitle,
      avatarUrl: tm.user?.avatar?.url || tm.user?.avatar?.thumbnail_url,
      company: tm.user?.company,
    };

    if (email) teamMap.set(email, teamInfo);
    if (userId) teamMap.set(`id:${userId}`, teamInfo);
  }

  const { format, parseISO } = await import("date-fns");
  const { toTimezoneDate } = await import("@/lib/date-utils");
  const { splitFullName } = await import("@/lib/utils");

  const results = (membersResponse.results || []).map((m) => {
    const email = m.user.email || `user_${m.user.id}@community.dev`;
    const userId = String(m.user.id);
    const teamInfo = teamMap.get(email.toLowerCase()) || teamMap.get(`id:${userId}`) || null;
    const organizerRole = teamInfo?.roleTitle || null;
    const displayName = m.user.full_name?.trim() || email.split("@")[0] || "Community Member";
    const { firstName, lastName } = splitFullName(m.user.full_name?.trim() || displayName);

    let joinedDateFormatted = "Recent";
    if (m.created_date) {
      try {
        joinedDateFormatted = format(toTimezoneDate(parseISO(m.created_date)), "dd MMM yyyy, h:mm a");
      } catch {
        joinedDateFormatted = m.created_date;
      }
    }

    const role = organizerRole ? organizerRole : "Member";
    const team = organizerRole ? "Core Team" : "Community";

    return {
      id: m.id || m.user.id,
      bevyUserId: m.user.id,
      name: displayName,
      firstName: firstName || undefined,
      lastName: lastName || undefined,
      email: email,
      role: role,
      status: "Active" as const,
      team: team,
      joinedDate: joinedDateFormatted,
      rawCreatedDate: m.created_date,
      avatarUrl: teamInfo?.avatarUrl || m.user.avatar?.url,
      eventsCount: m.events_registered_count ?? 0,
      profileUrl: m.user.profile_url,
      isEmailVerified: Boolean(m.user.is_email_verified),
      company: teamInfo?.company,
      syncStatus: "synced" as const,
    };
  });

  return {
    count: membersResponse.count,
    results,
  };
}

/**
 * Server action to fetch all or paginated Bevy chapter members up to maxMembers safely on the server.
 * Protected: requires an active organizer session.
 */
export async function fetchAllBevyChapterMembersAction(maxMembers = 1000) {
  if (!(await isAuthorizedOrganizerSession())) {
    console.warn("[Security] Blocked unauthorized attempt to fetch all Bevy chapter members");
    return { success: false, results: [], count: 0, error: "Unauthorized" };
  }
  const { getAllBevyChapterMembers } = await import("@/lib/bevy/client");
  return await getAllBevyChapterMembers(undefined, maxMembers);
}

/**
 * Server action to search across all Bevy chapter members using Bevy's Algolia index.
 * Protected: requires an active organizer session.
 */
export async function searchBevyChapterMembersAction(query: string) {
  if (!(await isAuthorizedOrganizerSession())) {
    console.warn("[Security] Blocked unauthorized attempt to search Bevy chapter members");
    return [];
  }
  return await searchBevyChapterMembers(query);
}

/**
 * Server action to fetch Bevy chapter teams safely on the server.
 * Protected: requires an active organizer session.
 */
export async function fetchBevyChapterTeamsAction() {
  if (!(await isAuthorizedOrganizerSession())) {
    console.warn("[Security] Blocked unauthorized attempt to fetch Bevy chapter teams");
    return [];
  }
  return await getBevyChapterTeams();
}

/**
 * Server action to look up a user on Bevy by email.
 * Protected: requires an active organizer session.
 */
export async function findBevyUserByEmailAction(email: string): Promise<{
  success: boolean;
  data?: BevyUser | null;
  error?: string;
}> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized. Organizer session required." };
  }

  const cleanEmail = email?.trim().toLowerCase();
  if (!cleanEmail?.includes("@")) {
    return { success: false, error: "Please enter a valid email address." };
  }

  try {
    const result = await getMemberById(cleanEmail);
    if (!result.ok || !result.data) {
      return { success: false, error: "User not found on Bevy. They may need to create an account first." };
    }
    return { success: true, data: result.data };
  } catch (error) {
    console.error("[findBevyUserByEmailAction] Error:", error);
    return { success: false, error: "Failed to find user on Bevy." };
  }
}

/**
 * Server action to add a member to the Bevy chapter team.
 * Protected: requires an active organizer session.
 */
export async function addBevyChapterTeamMemberAction(params: AddBevyChapterTeamMemberParams): Promise<{
  success: boolean;
  data?: BevyChapterTeamMember | null;
  error?: string;
}> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized. Organizer session required." };
  }

  const result = await addBevyChapterTeamMember(params);
  if (result.success) {
    try {
      revalidatePath("/dashboard/members");
      revalidatePath("/dashboard/organizer");
    } catch (e) {
      console.debug("[revalidatePath] Cache revalidation skipped:", e);
    }
  }
  return result;
}

/**
 * Server action to remove a member from the Bevy chapter team.
 * Protected: requires an active organizer session.
 */
export async function deleteBevyChapterTeamMemberAction(teamMemberId: string | number): Promise<{
  success: boolean;
  error?: string;
}> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized. Organizer session required." };
  }

  const result = await deleteBevyChapterTeamMember(teamMemberId);
  if (result.success) {
    try {
      revalidatePath("/dashboard/members");
      revalidatePath("/dashboard/organizer");
    } catch (e) {
      console.debug("[revalidatePath] Cache revalidation skipped:", e);
    }
  }
  return result;
}

/**
 * Server action to update a member on the Bevy chapter team.
 * Protected: requires an active organizer session.
 */
export async function updateBevyChapterTeamMemberAction(params: UpdateBevyChapterTeamMemberParams): Promise<{
  success: boolean;
  data?: BevyChapterTeamMember | null;
  error?: string;
}> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized. Organizer session required." };
  }

  const result = await updateBevyChapterTeamMember(params);
  if (result.success) {
    try {
      revalidatePath("/dashboard/members");
      revalidatePath("/dashboard/organizer");
    } catch (e) {
      console.debug("[revalidatePath] Cache revalidation skipped:", e);
    }
  }
  return result;
}

/**
 * Server action to reorder chapter team members in Bevy.
 * Protected: requires an active organizer session.
 */
export async function reorderBevyChapterTeamAction(order: Array<number | string>): Promise<{
  success: boolean;
  data?: unknown;
  error?: string;
}> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized. Organizer session required." };
  }

  const result = await reorderBevyChapterTeam(order);
  if (result.success) {
    try {
      revalidatePath("/dashboard/members");
      revalidatePath("/dashboard/organizer");
      revalidatePath("/dashboard/team");
    } catch (e) {
      console.debug("[revalidatePath] Cache revalidation skipped:", e);
    }
  }
  return result;
}

/**
 * Server action to fetch a Bevy member by ID or email.
 * Protected: requires an active organizer session.
 */
export async function fetchBevyMemberByIdAction(identifier: string) {
  if (!(await isAuthorizedOrganizerSession())) {
    console.warn(`[Security] Blocked unauthorized attempt to fetch Bevy member by ID: ${identifier}`);
    return null;
  }
  return await getMemberById(identifier);
}

/**
 * Server action to import a new member into Bevy via the GDG Jakarta webhook
 */
export async function importBevyMemberAction(params: { firstName: string; lastName?: string; email: string }) {
  return await importMemberToBevy(params);
}

/**
 * Server action to fetch Bevy event attendees safely on the server.
 * Protected: requires an active organizer session.
 */
export async function fetchBevyEventAttendeesAction(eventId: string | number, pageSize = 200, page = 1) {
  if (!(await isAuthorizedOrganizerSession())) {
    console.warn("[Security] Blocked unauthorized attempt to fetch Bevy event attendees");
    return { count: 0, results: [] };
  }
  return await getBevyEventAttendees(eventId, undefined, { pageSize, page });
}

/**
 * Server action to fetch all Bevy event attendees across all pages safely on the server.
 * Protected: requires an active organizer session.
 */
export async function fetchAllBevyEventAttendeesAction(eventId: string | number) {
  if (!(await isAuthorizedOrganizerSession())) {
    console.warn("[Security] Blocked unauthorized attempt to fetch all Bevy event attendees");
    return { success: false, count: 0, results: [], error: "Unauthorized session" };
  }
  return await getAllBevyEventAttendees(eventId);
}

/**
 * Server action to toggle check-in for an attendee in Bevy.
 * Protected: requires an active organizer session.
 */
export async function checkInBevyAttendeeAction(eventId: string | number, attendeeId: number, isCheckedIn: boolean) {
  if (!(await isAuthorizedOrganizerSession())) {
    console.warn("[Security] Blocked unauthorized attempt to check in Bevy attendee");
    return { success: false, error: "Unauthorized session" };
  }
  return await putBevyAttendeeCheckIn(eventId, attendeeId, isCheckedIn);
}

/**
 * Server action to delete an attendee from Bevy using session spoofing.
 * Protected: requires an active organizer session.
 *
 * Endpoint: DELETE https://gdg.community.dev/api/attendee/{attendeeId}/
 */
export async function deleteBevyAttendeeAction(attendeeId: string | number, eventId?: string | number) {
  if (!(await isAuthorizedOrganizerSession())) {
    console.warn("[Security] Blocked unauthorized attempt to delete Bevy attendee");
    return { success: false, error: "Unauthorized session" };
  }
  return await deleteBevyAttendee(attendeeId, eventId);
}

/**
 * Server action to batch delete attendees from Bevy using session spoofing.
 * Protected: requires an active organizer session.
 */
export async function deleteBatchBevyAttendeesAction(attendeeIds: (string | number)[], eventId?: string | number) {
  if (!(await isAuthorizedOrganizerSession())) {
    console.warn("[Security] Blocked unauthorized attempt to batch delete Bevy attendees");
    return { success: false, error: "Unauthorized session" };
  }
  const results = await Promise.allSettled(attendeeIds.map((id) => deleteBevyAttendee(id, eventId)));
  const succeeded = results.filter((r) => r.status === "fulfilled" && r.value.success).length;
  return { success: true, count: succeeded, total: attendeeIds.length };
}

/**
 * Server action to remove an attendee from Bevy by attendee ID or email.
 * Always called before removing attendee registration from dashboard.
 *
 * Endpoint: DELETE https://gdg.community.dev/api/attendee/{attendeeId}/
 */
export async function removeAttendeeFromBevyAction(params: {
  eventId: string | number;
  attendeeId?: string | number | null;
  attendeeEmail?: string | null;
}): Promise<{ success: boolean; error?: string; attendeeId?: number | string | null; notFoundOnBevy?: boolean }> {
  try {
    const { eventId, attendeeId, attendeeEmail } = params;
    const cleanEmail = attendeeEmail?.toLowerCase().trim();

    let resolvedId = attendeeId ? String(attendeeId).trim() : null;

    // If attendee ID is not provided or empty, resolve it from Bevy by email
    if (!resolvedId && cleanEmail) {
      console.log(
        `[removeAttendeeFromBevyAction] Looking up Bevy attendee ID by email ${cleanEmail} for event ${eventId}...`,
      );
      const foundId = await findBevyAttendeeIdByEmail(eventId, cleanEmail);
      if (foundId) {
        resolvedId = String(foundId);
        console.log(`[removeAttendeeFromBevyAction] Resolved Bevy attendee ID ${resolvedId} for ${cleanEmail}`);
      } else {
        console.log(
          `[removeAttendeeFromBevyAction] Attendee ${cleanEmail} not found on Bevy for event ${eventId}. Already absent.`,
        );
        return { success: true, notFoundOnBevy: true };
      }
    }

    if (!resolvedId) {
      console.warn(
        `[removeAttendeeFromBevyAction] Neither attendeeId nor matching attendeeEmail found for event ${eventId}.`,
      );
      return { success: true, notFoundOnBevy: true };
    }

    console.log(`[removeAttendeeFromBevyAction] Removing attendee ${resolvedId} from Bevy for event ${eventId}...`);
    const result = await deleteBevyAttendee(resolvedId, eventId);

    // If deletion returned 404 (already deleted) or success: true
    if (result.success || result.status === 404) {
      return { success: true, attendeeId: resolvedId };
    }

    // If first attempt with passed ID returned non-404 error, and email is available, try looking up fresh ID
    if (cleanEmail && resolvedId === String(attendeeId)) {
      console.log(
        `[removeAttendeeFromBevyAction] Attempt with provided ID ${resolvedId} failed (${result.error}). Retrying lookup by email ${cleanEmail}...`,
      );
      const freshId = await findBevyAttendeeIdByEmail(eventId, cleanEmail);
      if (freshId && String(freshId) !== resolvedId) {
        const retryResult = await deleteBevyAttendee(freshId, eventId);
        if (retryResult.success || retryResult.status === 404) {
          return { success: true, attendeeId: freshId };
        }
      }
    }

    return { success: false, error: result.error, attendeeId: resolvedId };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "Failed to remove attendee from Bevy";
    console.error("[removeAttendeeFromBevyAction] error:", err);
    return { success: false, error: errorMsg };
  }
}

/**
 * Server action to fetch full Bevy event details (including agenda and speakers).
 */
export async function fetchBevyEventDetailAction(eventId: string | number) {
  const { getBevyEventById } = await import("@/lib/bevy/client");
  return await getBevyEventById(eventId);
}

/**
 * Server action to create a new Bevy event configured with external registration.
 */
export async function createBevyEventAction(input: BevyCreateEventInput) {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  const result = await createBevyExternalEvent(input);
  if (result.success && result.data?.id) {
    // Seed Firestore event capacity so Registration Settings ("Total Event Capacity") follows Bevy's initial capacity
    const rawCap = result.data.total_capacity ?? input.total_capacity;
    const parsedCap = Number(rawCap);
    if (Number.isFinite(parsedCap) && parsedCap > 0) {
      try {
        const { patchFirestoreDoc } = await import("@/server/firestore-admin");
        await patchFirestoreDoc(
          "events",
          String(result.data.id),
          { total_capacity: parsedCap, max_attendees: parsedCap },
          true,
        );
      } catch (fsErr) {
        console.warn("[createBevyEventAction] Non-fatal: failed to seed Firestore capacity:", fsErr);
      }
    }

    // Non-fatally initialize default feedback config & short links
    try {
      const { ensureEventFeedbackConfig } = await import("@/server/feedback-service");
      await ensureEventFeedbackConfig(String(result.data.id), {
        title: input.title,
        end_date: input.end_date,
      });
    } catch (fbErr) {
      console.warn("[createBevyEventAction] Non-fatal: failed to initialize feedback config:", fbErr);
    }

    revalidatePath("/dashboard/events");
    revalidatePath("/events");
    revalidatePath(`/dashboard/events/${result.data.id}`);
  }
  return result;
}

/**
 * Server action to update an existing Bevy event (capacity, external ticket link, etc.).
 */
export async function updateBevyEventAction(eventId: string | number, payload: BevyUpdateEventInput) {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  const result = await updateBevyEvent(eventId, payload);
  if (result.success) {
    const finalStatus = result.data?.status || payload.status;
    const finalTitle = result.data?.title || payload.title;

    // Sync patched fields to Firestore doc if available
    try {
      const { patchFirestoreDoc } = await import("@/server/firestore-admin");
      const fsPatch: Record<string, unknown> = {};
      if (finalTitle !== undefined) fsPatch.title = finalTitle;
      if (payload.description !== undefined) fsPatch.description = payload.description;
      if (payload.description_short !== undefined) fsPatch.description_short = payload.description_short;
      if (payload.total_capacity !== undefined) fsPatch.total_capacity = Number(payload.total_capacity);
      if (finalStatus !== undefined) fsPatch.status = finalStatus;
      if (payload.tags !== undefined) fsPatch.tags = payload.tags;
      if (payload.audience_type !== undefined) fsPatch.audience_type = payload.audience_type;
      if (payload.virtual_event_type !== undefined) fsPatch.virtual_event_type = payload.virtual_event_type;
      if (payload.virtual_venue_link !== undefined) fsPatch.attendee_virtual_venue_link = payload.virtual_venue_link;
      if (result.data?.join_virtual_event_url) {
        fsPatch.join_virtual_event_url = result.data.join_virtual_event_url;
      }
      if (payload.virtual_event_instructions !== undefined)
        fsPatch.virtual_event_instructions = payload.virtual_event_instructions;
      if (payload.automatically_record_event !== undefined)
        fsPatch.automatically_record_event = payload.automatically_record_event;
      if (payload.moderated_qa_enabled !== undefined) fsPatch.moderated_qa_enabled = payload.moderated_qa_enabled;
      if (payload.chat_disabled !== undefined) fsPatch.chat_disabled = payload.chat_disabled;
      if (payload.is_many_to_many_virtual_event !== undefined)
        fsPatch.is_many_to_many_virtual_event = payload.is_many_to_many_virtual_event;
      if (payload.start_date !== undefined) fsPatch.start_date = payload.start_date;
      if (payload.end_date !== undefined) fsPatch.end_date = payload.end_date;
      if (payload.is_test !== undefined) fsPatch.is_test = payload.is_test;
      if (payload.is_hidden !== undefined) fsPatch.is_hidden = payload.is_hidden;
      fsPatch.custom_tickets_url = payload.custom_tickets_url || `https://gdgjakarta.com/events/${eventId}`;
      if (payload.agenda !== undefined) {
        fsPatch.agenda = typeof payload.agenda === "string" ? JSON.parse(payload.agenda) : payload.agenda;
      }
      if (payload.venue_name || payload.venue_address || payload.venue_city || payload.venue_zip_code) {
        fsPatch.venue = {
          name: payload.venue_name || "",
          address: payload.venue_address || "",
          city: payload.venue_city || "",
          zip_code: payload.venue_zip_code || "",
          country: payload.venue_country || "ID",
          state: payload.venue_state || "Daerah Khusus Ibukota Jakarta",
          latitude: payload.venue_latitude,
          longitude: payload.venue_longitude,
        };
      }

      if (Object.keys(fsPatch).length > 0) {
        await patchFirestoreDoc("events", String(eventId), fsPatch, true);
      }
    } catch (fsErr) {
      console.warn("[updateBevyEventAction] Non-fatal: failed to patch firestore doc:", fsErr);
    }

    revalidatePath("/dashboard/events");
    revalidatePath("/events");
    revalidatePath(`/dashboard/events/${eventId}`);
    revalidatePath(`/events/${eventId}`);
    if (payload.agenda !== undefined) {
      revalidatePath(`/events/${eventId}/live-agenda`);
      revalidatePath("/events/live-agenda");
    }
  }
  return result;
}

/**
 * Server action to cancel an event on Bevy before it starts ({ status: "Canceled" }).
 */
export async function cancelBevyEventAction(eventId: string | number) {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  const result = await updateBevyEvent(eventId, { status: "Canceled" });
  if (result.success) {
    // Also mark in Firestore if doc exists
    try {
      const { patchFirestoreDoc } = await import("@/server/firestore-admin");
      await patchFirestoreDoc("events", String(eventId), { status: "Canceled" }, true);
    } catch (fsErr) {
      console.warn("[cancelBevyEventAction] Non-fatal: failed to patch firestore status:", fsErr);
    }

    revalidatePath("/dashboard/events");
    revalidatePath("/events");
    revalidatePath(`/dashboard/events/${eventId}`);
    revalidatePath(`/events/${eventId}`);
  }
  return result;
}

/**
 * Server action to generate event title and description using Bevy's AI endpoint.
 */
export async function generateBevyAiEventAction(topic: string) {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  return await generateBevyAiEventDetails(topic);
}

/**
 * Server action to modify (regenerate, shorten, rewrite) event title or description via Bevy AI.
 */
export async function modifyBevyAiEventContentAction(params: BevyAiContentModificationParams) {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }

  return await modifyBevyAiEventContent(params);
}

/**
 * Server action to create a speaker person on Bevy.
 */
export async function createBevySpeakerPersonAction(
  eventId: string | number,
  person: { first_name: string; last_name: string; title: string; bio?: string; picture?: string },
) {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }
  return await createBevyPerson(eventId, person);
}

/**
 * Server action to update a speaker person on Bevy.
 */
export async function updateBevySpeakerPersonAction(
  personId: string | number,
  eventId: string | number,
  person: Partial<BevyPersonInput>,
) {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }
  return await updateBevyPerson(personId, eventId, person);
}

/**
 * Server action to get a speaker person from Bevy.
 */
export async function getBevySpeakerPersonAction(personId: string | number, eventId: string | number) {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized: Organizer privileges required" };
  }
  return await getBevyPerson(personId, eventId);
}

/**
 * Server action to search Bevy speakers/persons using Algolia index.
 * Accessible for autocomplete in speaker confirmation and organizer manual add.
 */
export async function searchBevyPersonsAction(query: string, limit = 10) {
  return await searchBevyPersons(query, limit);
}

/**
 * Server action to fetch single event details directly from Bevy API,
 * extracting title, tags, description, dates, and venue for featured event synchronization.
 */
export async function fetchBevyEventDetailForSpotlightAction(eventId: string | number) {
  try {
    const { getBevyEventById } = await import("@/lib/bevy/client");
    const event = await getBevyEventById(eventId);
    if (!event) {
      return { success: false, error: "Event not found" };
    }

    // Clean description: strip HTML tags if present
    const rawDesc = event.description || event.description_short || "";
    const cleanDesc = rawDesc
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    // Extract tags
    const tags = Array.isArray(event.tags) ? event.tags.map((t) => String(t).trim()).filter(Boolean) : [];

    // Format start/end date and time
    let formattedDate = "";
    let formattedHours = "";
    if (event.start_date) {
      try {
        const { format, parseISO } = await import("date-fns");
        const parsedStart = parseISO(event.start_date);
        formattedDate = format(parsedStart, "EEE, d MMM yyyy");
        const startTime = format(parsedStart, "HH:mm");
        if (event.end_date) {
          const parsedEnd = parseISO(event.end_date);
          const endTime = format(parsedEnd, "HH:mm");
          formattedHours = `${startTime} - ${endTime} WIB`;
        } else {
          formattedHours = `${startTime} WIB`;
        }
      } catch {
        formattedDate = event.start_date;
      }
    }

    return {
      success: true,
      data: {
        id: String(event.id),
        title: event.title || "",
        description: cleanDesc,
        tags,
        startDate: event.start_date || "",
        endDate: event.end_date || "",
        formattedDate,
        formattedHours,
        venueName: event.venue_name || "",
        venueAddress: event.venue_address || "",
        isVirtual: Boolean(event.is_virtual_event),
        url: event.url || event.static_url || "",
        totalCapacity: event.total_capacity || 0,
        totalAttendees: event.total_attendees || 0,
      },
    };
  } catch (error) {
    console.error("[fetchBevyEventDetailForSpotlightAction] error:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to fetch event detail",
    };
  }
}

export async function fetchBevyChapterLiveMetricsAction() {
  const { getBevyChapterSlim, getBevyChapterEvents, getBevyChapterTeams } = await import("@/lib/bevy/client");

  const [slim, events, teams] = await Promise.all([
    getBevyChapterSlim().catch(() => null),
    getBevyChapterEvents(undefined, 1, 1, false, "Published").catch(() => null),
    getBevyChapterTeams().catch(() => []),
  ]);

  const membersCount = slim?.members_count ?? 17878;
  const eventsCount = events?.count ?? 121;
  const visibleTeamCount = Array.isArray(teams) ? teams.filter((t) => t.visible !== false).length : 11;

  // Format numbers nicely, e.g. 17878 -> "17.8K+"
  const formatMembers = (num: number) => {
    if (num >= 1000) {
      const k = (num / 1000).toFixed(1).replace(/\.0$/, "");
      return `${k}K+`;
    }
    return `${num}+`;
  };

  return {
    success: true,
    data: {
      rawMembersCount: membersCount,
      rawEventsCount: eventsCount,
      rawTeamCount: visibleTeamCount,
      formattedMembers: formatMembers(membersCount),
      formattedEvents: `${eventsCount}+`,
      formattedTeam: `${visibleTeamCount}+`,
    },
  };
}

/**
 * Fetch a Bevy chapter member's detail. Protected: organizer session required.
 */
export async function getBevyChapterMemberDetailAction(memberId: string | number) {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false as const, error: "Unauthorized" };
  }
  const data = await getBevyChapterMemberById(memberId);
  if (!data) return { success: false as const, error: "Member not found in Bevy or session expired." };
  return { success: true as const, data };
}

/**
 * Batch-resolve historical Bevy check-in rates for up to 12 unique registrant emails.
 * Protected: organizer session required.
 */
export async function fetchRegistrantsCheckInRatesAction(
  items: Array<{ email: string; memberId?: string; memberName?: string }>,
  chapterId?: string,
  options?: { forceRefresh?: boolean },
): Promise<
  | { success: false; error: string }
  | {
      success: true;
      results: Record<string, CheckInRateResult>;
      sessionExpired?: boolean;
      rateLimited?: boolean;
    }
> {
  if (!(await isAuthorizedOrganizerSession())) {
    return { success: false, error: "Unauthorized" };
  }

  const deduped: Array<{ email: string; memberId?: string; memberName?: string }> = [];
  const seen = new Set<string>();
  for (const item of items) {
    const email = item.email.trim().toLowerCase();
    if (!email || seen.has(email)) continue;
    seen.add(email);
    deduped.push({ email, memberId: item.memberId, memberName: item.memberName });
    if (deduped.length >= 12) break;
  }

  if (deduped.length === 0) {
    return { success: true, results: {} };
  }

  const forceRefresh = Boolean(options?.forceRefresh);
  const results: Record<string, CheckInRateResult> = {};
  const uncached: Array<{ email: string; memberId?: string; memberName?: string }> = [];
  for (const item of deduped) {
    const cached = forceRefresh ? null : getCachedCheckInRate(item.email, chapterId);
    if (cached) {
      results[item.email] = cached;
    } else {
      uncached.push(item);
    }
  }

  if (uncached.length === 0) {
    return { success: true, results };
  }

  // Tier 1: Batched Firestore lookup (1 IN query + fallback getDoc only for misses with a memberId)
  const memberIdByEmail = new Map<string, string>();
  try {
    const { getFirestoreDoc, queryFirestoreDocs } = await import("@/server/firestore-admin");
    const docs = await queryFirestoreDocs<{ email?: string; bevy_member_id?: unknown }>(
      "members",
      [
        {
          fieldFilter: {
            field: { fieldPath: "email" },
            op: "IN",
            value: { arrayValue: { values: uncached.map((u) => ({ stringValue: u.email })) } },
          },
        },
      ],
      30,
      undefined,
      { selectFields: ["email", "bevy_member_id"] },
    );
    for (const d of docs) {
      const email = typeof d.email === "string" ? d.email.trim().toLowerCase() : "";
      const bevyMemberId = normalizeBevyMemberId(d.bevy_member_id);
      if (email && bevyMemberId && !memberIdByEmail.has(email)) {
        memberIdByEmail.set(email, bevyMemberId);
      }
    }

    const missedWithId = uncached.filter(
      (item) => !memberIdByEmail.has(item.email) && item.memberId && !item.memberId.startsWith("manual_"),
    );
    if (missedWithId.length > 0) {
      const fallbackDocs = await Promise.all(
        missedWithId.map(async (item) => ({
          email: item.email,
          doc: await getFirestoreDoc("members", item.memberId as string),
        })),
      );
      for (const { email, doc } of fallbackDocs) {
        const bevyMemberId = normalizeBevyMemberId(doc?.bevy_member_id);
        if (bevyMemberId) {
          memberIdByEmail.set(email, bevyMemberId);
        }
      }
    }
  } catch {
    // Fall through to Tier 2
  }

  // Lazy Algolia pre-warm: only needed when at least one uncached item missed Tier 1
  let sessionExpired = false;
  let rateLimited = false;
  let toResolve = uncached;
  const needsAlgolia = uncached.some((item) => !memberIdByEmail.has(item.email));

  if (needsAlgolia) {
    const algoliaWarm = await ensureAlgoliaMemberConfig(chapterId);
    if (algoliaWarm.status === "auth_error") {
      for (const item of uncached) results[item.email] = { status: "auth_error" };
      return { success: true, results, sessionExpired: true };
    }
    if (algoliaWarm.status === "rate_limited") {
      rateLimited = true;
      toResolve = uncached.filter((item) => {
        if (memberIdByEmail.has(item.email)) return true;
        results[item.email] = { status: "rate_limited" };
        return false;
      });
    }
  }

  const WAVE_SIZE = 4;

  for (let i = 0; i < toResolve.length; i += WAVE_SIZE) {
    if (sessionExpired || (rateLimited && toResolve.slice(i).every((item) => !memberIdByEmail.has(item.email)))) {
      const remainingStatus: CheckInRateResult = sessionExpired ? { status: "auth_error" } : { status: "rate_limited" };
      for (let j = i; j < toResolve.length; j++) {
        results[toResolve[j].email] = remainingStatus;
      }
      break;
    }

    const wave = toResolve.slice(i, i + WAVE_SIZE);
    const waveResults = await Promise.all(
      wave.map(async (item) => {
        const chapterMemberId = memberIdByEmail.get(item.email) ?? null;
        const res = await resolveRegistrantCheckInRate(item, chapterId, chapterMemberId, forceRefresh);
        return { email: item.email, res };
      }),
    );

    for (const { email, res } of waveResults) {
      results[email] = res;
      if (res.status === "auth_error") sessionExpired = true;
      if (res.status === "rate_limited") rateLimited = true;
    }
  }

  return {
    success: true,
    results,
    ...(sessionExpired ? { sessionExpired: true } : {}),
    ...(rateLimited ? { rateLimited: true } : {}),
  };
}
