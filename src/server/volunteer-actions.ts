"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

import { hasTeamOperationalAccess, isExecutiveOrganizer } from "@/lib/auth-roles";
import { hashInviteToken, verifyInviteTokenHash, volunteerInviteScope } from "@/lib/cfp/token-crypto";
import {
  getCleanDefaultTemplateDataForType,
  getDefaultTemplateByKey,
  interpolateTemplateHtml,
  splitFullName,
} from "@/lib/events/email-templates";
import type { EmailTemplateKey, FirestoreEvent } from "@/lib/firestore/types";
import { isServiceAccountConfigured } from "@/lib/google-service-account";
import { extractApiMessage } from "@/lib/utils";
import { createDefaultVolunteerConfig } from "@/lib/volunteers/defaults";
import type {
  EventVolunteerConfig,
  EventVolunteerPrivateConfig,
  VolunteerApplicantGender,
  VolunteerApplicantRoleBadge,
  VolunteerApplication,
  VolunteerApplicationStatus,
  VolunteerCohortShortlist,
  VolunteerCurationRecord,
  VolunteerJoinedApplication,
  VolunteerRoleQuotaStat,
  VolunteerSocialLink,
  VolunteerWindowState,
} from "@/lib/volunteers/types";
import {
  canApplicantEditApplication,
  computeRoleQuotaStats,
  computeVolunteerContentHash,
  findMissingRequiredSocialPlatforms,
  getRequiredSocialPlatformsForRoles,
  getVolunteerWindowState,
  isPortfolioRequiredForRoles,
  isVolunteerQuestionRequiredForRoles,
  resolveVolunteerEffectiveRole,
  resolveVolunteerWhatsAppLink,
  SOCIAL_PLATFORM_LABELS,
  sanitizePublicVolunteerConfig,
  serializeVolunteerSocialLinks,
  type VolunteerApplicationInput,
  type VolunteerCurationUpdateInput,
  type VolunteerPrivateConfigInput,
  type VolunteerPublicConfigInput,
  volunteerApplicationSchema,
  volunteerCurationUpdateSchema,
  volunteerPrivateConfigSchema,
  volunteerPublicConfigSchema,
} from "@/lib/volunteers/validation";

import { verifyFirebaseIdToken } from "./auth-actions";
import {
  getAuthenticatedSessionUser,
  getVerifiedSessionRole,
  isAuthorizedExecutiveOrganizerSession,
} from "./auth-guard";
import { sendEmailDirectInternal } from "./email-template-actions";
import {
  getFirestoreDoc,
  getFirestoreEventByIdServer,
  getFirestoreServiceToken,
  patchFirestoreDocDetailed,
  queryFirestoreDocs,
} from "./firestore-admin";
import { randomBytes } from "node:crypto";

const DEFAULT_REPLY_CONTACT = "info@gdgjakarta.org";

async function getVerifiedSessionIdentity(): Promise<{ uid: string; email?: string; emailVerified: boolean } | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("auth_token")?.value?.trim();
    if (!token) return null;
    const verified = await verifyFirebaseIdToken(token);
    if (!verified.valid || !verified.uid) return null;
    return { uid: verified.uid, email: verified.email, emailVerified: verified.emailVerified === true };
  } catch {
    return null;
  }
}

async function getTypedDoc<T>(collectionName: string, docId: string, token?: string): Promise<T | null> {
  const doc = await getFirestoreDoc(collectionName, docId, token);
  return doc as T | null;
}

function buildApplicationId(eventId: string | number, uid: string): string {
  return `${String(eventId)}_${uid}`;
}

async function resolveApplicantRoleBadge(uid: string, token?: string): Promise<VolunteerApplicantRoleBadge> {
  const verifiedRole = await getVerifiedSessionRole();
  if (verifiedRole) {
    if (isExecutiveOrganizer(verifiedRole)) return "organizer";
    if (hasTeamOperationalAccess(verifiedRole)) return "core_team";
  }
  try {
    const memberDoc = await getTypedDoc<{ role?: string; chapter_role?: string }>("members", uid, token);
    const roleStr = memberDoc?.chapter_role || memberDoc?.role || "";
    if (isExecutiveOrganizer(roleStr)) return "organizer";
    if (hasTeamOperationalAccess(roleStr)) return "core_team";
  } catch {
    // Best-effort badge lookup
  }
  return "member";
}

function formatSubjectWithTokens(
  subjectTemplate: string,
  vars: {
    eventName: string;
    volunteerRole: string;
    applicantName: string;
  },
): string {
  return subjectTemplate
    .replaceAll("[[EventName]]", vars.eventName)
    .replaceAll("[[VolunteerRole]]", vars.volunteerRole)
    .replaceAll("[[Name]]", vars.applicantName);
}

// ---------------------------------------------------------------------------
// 1. Public & Applicant Actions
// ---------------------------------------------------------------------------

export interface VolunteerMemberPrefill {
  name?: string;
  email?: string;
  whatsapp_number?: string;
  gender?: VolunteerApplicantGender;
  domicile?: string;
  institution?: string;
  linkedin_url?: string;
  other_social_media?: string;
}

function normalizeMemberGender(raw: unknown): VolunteerApplicantGender | undefined {
  if (typeof raw !== "string") return undefined;
  const lower = raw.trim().toLowerCase();
  if (lower === "male" || lower === "m" || lower === "laki-laki") return "Male";
  if (lower === "female" || lower === "f" || lower === "perempuan") return "Female";
  if (lower === "prefer not to say") return "Prefer not to say";
  return undefined;
}

export async function getEventVolunteerPublicAction(
  eventId: string | number,
  inviteToken?: string | null,
): Promise<{
  success: boolean;
  event?: Pick<
    FirestoreEvent,
    "id" | "title" | "start_date" | "end_date" | "banner_url" | "picture_url" | "venue" | "status"
  >;
  config?: Omit<EventVolunteerConfig, "late_invite_token_hash">;
  windowState?: VolunteerWindowState;
  canSubmit?: boolean;
  hasValidLateInvite?: boolean;
  existingApplication?: VolunteerApplication | null;
  memberPrefill?: VolunteerMemberPrefill | null;
  error?: string;
}> {
  try {
    const event = await getFirestoreEventByIdServer(String(eventId));
    if (!event) {
      return { success: false, error: "Event not found." };
    }
    const isRestrictedEvent =
      String(event.status ?? "").toLowerCase() === "draft" ||
      event.is_hidden === true ||
      (event as { hidden?: boolean }).hidden === true ||
      event.is_test === true;
    if (isRestrictedEvent && !(await isAuthorizedExecutiveOrganizerSession())) {
      return { success: false, error: "Event not found." };
    }

    const config = event.volunteer_config ?? createDefaultVolunteerConfig(event.title);
    const hasValidLateInvite = verifyInviteTokenHash(
      volunteerInviteScope(eventId),
      inviteToken,
      config.late_invite_token_hash,
    );
    const windowCheck = getVolunteerWindowState(config, new Date(), hasValidLateInvite);

    let existingApplication: VolunteerApplication | null = null;
    let memberPrefill: VolunteerMemberPrefill | null = null;
    const identity = await getVerifiedSessionIdentity();
    if (identity?.uid) {
      const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
      const [appDoc, memberDoc] = await Promise.all([
        getTypedDoc<VolunteerApplication>(
          "volunteer_applications",
          buildApplicationId(eventId, identity.uid),
          serviceToken,
        ),
        getFirestoreDoc("members", identity.uid, serviceToken),
      ]);
      existingApplication = appDoc && appDoc.applicant_uid === identity.uid ? appDoc : null;
      const authUser = !memberDoc?.name ? await getAuthenticatedSessionUser() : null;
      const fallbackName = authUser?.id === identity.uid ? authUser.name || undefined : undefined;
      if (memberDoc) {
        const prefillLinks: VolunteerSocialLink[] = [];
        const pushPrefillLink = (platform: VolunteerSocialLink["platform"], rawVal: unknown, label?: string) => {
          if (typeof rawVal === "string" && rawVal.trim()) {
            prefillLinks.push({ platform, ...(label ? { label } : {}), url: rawVal.trim() });
          }
        };
        pushPrefillLink("instagram", memberDoc.instagram_url);
        pushPrefillLink("x", memberDoc.x_url || memberDoc.twitter);
        pushPrefillLink("github", memberDoc.github_url || memberDoc.github);
        pushPrefillLink("website", memberDoc.website_url);
        pushPrefillLink("other", memberDoc.threads_url, "Threads");

        memberPrefill = {
          name: (typeof memberDoc.name === "string" && memberDoc.name.trim()) || fallbackName,
          email: (typeof memberDoc.email === "string" && memberDoc.email.trim()) || identity.email || undefined,
          whatsapp_number:
            (typeof memberDoc.phone === "string" && memberDoc.phone.trim()) ||
            (typeof memberDoc.whatsapp === "string" && memberDoc.whatsapp.trim()) ||
            (typeof memberDoc.whatsapp_number === "string" && memberDoc.whatsapp_number.trim()) ||
            undefined,
          gender: normalizeMemberGender(memberDoc.gender),
          domicile:
            (typeof memberDoc.domicile === "string" && memberDoc.domicile.trim()) ||
            (typeof memberDoc.city === "string" && memberDoc.city.trim()) ||
            undefined,
          institution:
            (typeof memberDoc.company_or_institution === "string" && memberDoc.company_or_institution.trim()) ||
            (typeof memberDoc.company === "string" && memberDoc.company.trim()) ||
            undefined,
          linkedin_url:
            (typeof memberDoc.linkedin_url === "string" && memberDoc.linkedin_url.trim()) ||
            (typeof memberDoc.linkedin === "string" && memberDoc.linkedin.trim()) ||
            undefined,
          other_social_media: serializeVolunteerSocialLinks(prefillLinks) || undefined,
        };
      } else {
        memberPrefill = {
          name: fallbackName,
          email: identity.email || undefined,
        };
      }
    }

    return {
      success: true,
      event: {
        id: event.id,
        title: event.title,
        start_date: event.start_date,
        end_date: event.end_date,
        banner_url: event.banner_url,
        picture_url: event.picture_url,
        venue: event.venue,
        status: event.status,
      },
      config: sanitizePublicVolunteerConfig(config),
      windowState: windowCheck.state,
      canSubmit: windowCheck.open,
      hasValidLateInvite,
      existingApplication,
      memberPrefill,
    };
  } catch (err) {
    return {
      success: false,
      error: extractApiMessage(err, "Failed to load volunteer application details."),
    };
  }
}

export async function submitOrUpdateVolunteerApplicationAction(input: {
  eventId: string | number;
  inviteToken?: string | null;
  data: VolunteerApplicationInput;
}): Promise<{
  success: boolean;
  applicationId?: string;
  isUpdate?: boolean;
  emailSent?: boolean;
  error?: string;
}> {
  const identity = await getVerifiedSessionIdentity();
  if (!identity) {
    return { success: false, error: "You must be signed in to apply as a volunteer." };
  }
  if (!identity.emailVerified) {
    return { success: false, error: "Please verify your email address before applying as a volunteer." };
  }
  const verifiedEmail = identity.email?.toLowerCase().trim();
  if (!verifiedEmail) {
    return { success: false, error: "A verified email address is required to apply as a volunteer." };
  }

  const parsed = volunteerApplicationSchema.safeParse(input.data);
  if (!parsed.success) {
    const firstErr = parsed.error.issues[0]?.message || "Invalid volunteer application data.";
    return { success: false, error: firstErr };
  }

  const eventIdStr = String(input.eventId).trim();
  if (!eventIdStr || eventIdStr.includes("/")) {
    return { success: false, error: "Invalid event ID." };
  }
  const applicationId = buildApplicationId(eventIdStr, identity.uid);

  try {
    const event = await getFirestoreEventByIdServer(eventIdStr);
    if (!event) {
      return { success: false, error: "Event not found." };
    }

    const isRestrictedEvent =
      String(event.status ?? "").toLowerCase() === "draft" ||
      event.is_hidden === true ||
      (event as { hidden?: boolean }).hidden === true ||
      event.is_test === true;
    const config = event.volunteer_config ?? createDefaultVolunteerConfig(event.title);
    const hasValidLateInvite = verifyInviteTokenHash(
      volunteerInviteScope(eventIdStr),
      input.inviteToken,
      config.late_invite_token_hash,
    );
    if (isRestrictedEvent && !hasValidLateInvite && !(await isAuthorizedExecutiveOrganizerSession())) {
      return { success: false, error: "Event not found." };
    }
    const windowCheck = getVolunteerWindowState(config, new Date(), hasValidLateInvite);

    const data = parsed.data;
    const primaryRole = config.roles.find((r) => r.id === data.primary_role_id);
    if (!primaryRole) {
      return { success: false, error: "Selected primary volunteer role is invalid." };
    }

    let secondaryRoleName: string | null = null;
    const cleanSecondaryId = data.secondary_role_id?.trim() || null;
    if (cleanSecondaryId) {
      if (cleanSecondaryId === data.primary_role_id) {
        return { success: false, error: "Secondary role must be different from primary role." };
      }
      const secondaryRole = config.roles.find((r) => r.id === cleanSecondaryId);
      if (!secondaryRole) {
        return { success: false, error: "Selected secondary volunteer role is invalid." };
      }
      secondaryRoleName = secondaryRole.name;
    }

    const selectedRoleIds = [primaryRole.id, cleanSecondaryId];
    const requiredSocials = getRequiredSocialPlatformsForRoles(config, selectedRoleIds);
    const missingSocials = findMissingRequiredSocialPlatforms(
      requiredSocials.platforms,
      data.linkedin_url,
      data.other_social_media,
    );
    if (missingSocials.length > 0) {
      const labels = missingSocials.map((p) => SOCIAL_PLATFORM_LABELS[p]).join(", ");
      return {
        success: false,
        error: `Please provide your required social media link(s): ${labels}.`,
      };
    }

    if (isPortfolioRequiredForRoles(config, selectedRoleIds).required && !data.portfolio_or_stories?.trim()) {
      return {
        success: false,
        error: "Portfolio or past creation stories are required for your selected volunteer role.",
      };
    }

    for (const q of config.custom_questions) {
      if (isVolunteerQuestionRequiredForRoles(q, selectedRoleIds).required) {
        const ans = data.custom_answers?.[q.id];
        const isEmpty = Array.isArray(ans) ? ans.length === 0 : !String(ans ?? "").trim();
        if (isEmpty) {
          return {
            success: false,
            error: `Please answer the required question: "${q.label}"`,
          };
        }
      }
    }

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const existing = await getTypedDoc<VolunteerApplication>("volunteer_applications", applicationId, serviceToken);
    const now = new Date().toISOString();

    const contentHash = computeVolunteerContentHash({
      applicant_name: data.applicant_name,
      whatsapp_number: data.whatsapp_number,
      gender: data.gender,
      domicile: data.domicile,
      institution: data.institution,
      linkedin_url: data.linkedin_url || null,
      other_social_media: data.other_social_media || null,
      primary_role_id: primaryRole.id,
      secondary_role_id: cleanSecondaryId,
      interest_reason: data.interest_reason,
      relevant_experience: data.relevant_experience,
      why_choose_you: data.why_choose_you,
      portfolio_or_stories: data.portfolio_or_stories || null,
      questions_or_comments: data.questions_or_comments || null,
      custom_answers: data.custom_answers ?? {},
    });

    if (existing) {
      if (existing.applicant_uid !== identity.uid) {
        return { success: false, error: "Unauthorized to update this application." };
      }
      if (
        !canApplicantEditApplication(existing.status, windowCheck.open, existing.late_invite_used || hasValidLateInvite)
      ) {
        return {
          success: false,
          error:
            "Your application can no longer be edited because it has already been finalized or the window is closed.",
        };
      }

      const updatedFields: Partial<VolunteerApplication> = {
        applicant_name: data.applicant_name,
        applicant_email: verifiedEmail,
        whatsapp_number: data.whatsapp_number,
        gender: data.gender,
        domicile: data.domicile,
        institution: data.institution,
        linkedin_url: data.linkedin_url || null,
        other_social_media: data.other_social_media || null,
        primary_role_id: primaryRole.id,
        primary_role_name: primaryRole.name,
        secondary_role_id: cleanSecondaryId,
        secondary_role_name: secondaryRoleName,
        interest_reason: data.interest_reason,
        relevant_experience: data.relevant_experience,
        why_choose_you: data.why_choose_you,
        portfolio_or_stories: data.portfolio_or_stories || null,
        questions_or_comments: data.questions_or_comments || null,
        custom_answers: data.custom_answers ?? {},
        confirmation_jobdesc: data.confirmation_jobdesc,
        confirmation_updates: data.confirmation_updates,
        accessibility_status: data.accessibility_status,
        accessibility_needs: data.accessibility_needs,
        accessibility_notes: data.accessibility_notes,
        late_invite_used: Boolean(existing.late_invite_used || hasValidLateInvite),
        content_hash: contentHash,
        updated_at: now,
      };

      const res = await patchFirestoreDocDetailed(
        "volunteer_applications",
        applicationId,
        updatedFields,
        true,
        serviceToken,
      );
      if (!res.ok) {
        return { success: false, error: res.error || "Failed to update volunteer application." };
      }

      revalidatePath(`/events/${eventIdStr}/volunteer`);
      revalidatePath(`/dashboard/events/${eventIdStr}`);
      revalidatePath("/dashboard/member/my-events");
      return { success: true, applicationId, isUpdate: true };
    }

    if (!windowCheck.open) {
      return { success: false, error: "Volunteer applications are currently closed for this event." };
    }

    const [roleBadge, memberDoc] = await Promise.all([
      resolveApplicantRoleBadge(identity.uid, serviceToken),
      getTypedDoc<{ avatar_url?: string; photo_url?: string }>("members", identity.uid, serviceToken).catch(() => null),
    ]);

    const newApplication: VolunteerApplication = {
      id: applicationId,
      event_id: eventIdStr,
      applicant_uid: identity.uid,
      applicant_name: data.applicant_name,
      applicant_email: verifiedEmail,
      applicant_avatar_url: memberDoc?.avatar_url || memberDoc?.photo_url || null,
      applicant_role_badge: roleBadge,
      whatsapp_number: data.whatsapp_number,
      gender: data.gender,
      domicile: data.domicile,
      institution: data.institution,
      linkedin_url: data.linkedin_url || null,
      other_social_media: data.other_social_media || null,
      primary_role_id: primaryRole.id,
      primary_role_name: primaryRole.name,
      secondary_role_id: cleanSecondaryId,
      secondary_role_name: secondaryRoleName,
      interest_reason: data.interest_reason,
      relevant_experience: data.relevant_experience,
      why_choose_you: data.why_choose_you,
      portfolio_or_stories: data.portfolio_or_stories || null,
      questions_or_comments: data.questions_or_comments || null,
      custom_answers: data.custom_answers ?? {},
      confirmation_jobdesc: data.confirmation_jobdesc,
      confirmation_updates: data.confirmation_updates,
      accessibility_status: data.accessibility_status,
      accessibility_needs: data.accessibility_needs,
      accessibility_notes: data.accessibility_notes,
      status: "submitted",
      assigned_role_id: null,
      assigned_role_name: null,
      notification_status: "unsent",
      notification_sent_at: null,
      notification_error: null,
      late_invite_used: hasValidLateInvite,
      content_hash: contentHash,
      created_at: now,
      updated_at: now,
    };

    const saveRes = await patchFirestoreDocDetailed(
      "volunteer_applications",
      applicationId,
      newApplication as unknown as Record<string, unknown>,
      false,
      serviceToken,
    );
    if (!saveRes.ok) {
      return { success: false, error: saveRes.error || "Failed to submit volunteer application." };
    }

    // Best-effort non-blocking receipt email
    let emailSent = false;
    try {
      const recipientEmail = identity.email?.toLowerCase().trim();
      if (recipientEmail) {
        const privateConfig = await getTypedDoc<EventVolunteerPrivateConfig>(
          "event_volunteer_private",
          eventIdStr,
          serviceToken,
        ).catch(() => null);
        const replyContact = privateConfig?.reply_contact_email?.trim() || DEFAULT_REPLY_CONTACT;
        const templateHtml = event.email_templates?.volunteer_received || getDefaultTemplateByKey("volunteer_received");
        const baseData = getCleanDefaultTemplateDataForType("volunteer_received", event);
        const editApplicationUrl = `https://gdgjakarta.com/events/${eventIdStr}/volunteer`;
        const renderedHtml = interpolateTemplateHtml(templateHtml, {
          ...baseData,
          attendee: { name: newApplication.applicant_name, email: recipientEmail },
          volunteerRole: primaryRole.name,
          replyContactEmail: replyContact,
          editApplicationUrl,
        });
        const subjectTemplate =
          event.email_templates?.volunteer_received_subject?.trim() || "Volunteer Application Received — [[EventName]]";
        const subject = formatSubjectWithTokens(subjectTemplate, {
          eventName: event.title,
          volunteerRole: primaryRole.name,
          applicantName: newApplication.applicant_name,
        });
        const { firstName, lastName } = splitFullName(newApplication.applicant_name);
        const mailRes = await sendEmailDirectInternal({
          first_name: firstName,
          last_name: lastName,
          email: recipientEmail,
          subjectEmail: subject,
          bodyEmail: renderedHtml,
        });
        emailSent = mailRes.success;
      }
    } catch (mailErr) {
      console.warn("[Volunteer] Auto-receipt email failed:", mailErr);
    }

    revalidatePath(`/events/${eventIdStr}/volunteer`);
    revalidatePath(`/dashboard/events/${eventIdStr}`);
    revalidatePath("/dashboard/member/my-events");
    return { success: true, applicationId, isUpdate: false, emailSent };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to submit volunteer application.") };
  }
}

export async function withdrawOwnVolunteerApplicationAction(
  eventId: string | number,
): Promise<{ success: boolean; error?: string }> {
  const identity = await getVerifiedSessionIdentity();
  if (!identity) {
    return { success: false, error: "Authentication required." };
  }
  if (!identity.emailVerified) {
    return { success: false, error: "Please verify your email address before withdrawing your application." };
  }

  const eventIdStr = String(eventId).trim();
  if (!eventIdStr || eventIdStr.includes("/")) {
    return { success: false, error: "Invalid event ID." };
  }
  const applicationId = buildApplicationId(eventIdStr, identity.uid);

  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const existing = await getTypedDoc<VolunteerApplication>("volunteer_applications", applicationId, serviceToken);
    if (!existing) {
      return { success: false, error: "Volunteer application not found." };
    }
    if (existing.applicant_uid !== identity.uid) {
      return { success: false, error: "Unauthorized to withdraw this application." };
    }
    if (existing.status === "withdrawn" || existing.status === "cancelled") {
      return { success: false, error: "Application is already withdrawn or cancelled." };
    }
    if (existing.status !== "submitted" && existing.status !== "shortlisted") {
      return { success: false, error: "Finalized volunteer applications can no longer be withdrawn." };
    }

    const res = await patchFirestoreDocDetailed(
      "volunteer_applications",
      applicationId,
      { status: "withdrawn", updated_at: new Date().toISOString() },
      true,
      serviceToken,
    );
    if (!res.ok) {
      return { success: false, error: res.error || "Failed to withdraw volunteer application." };
    }

    revalidatePath(`/events/${eventIdStr}/volunteer`);
    revalidatePath(`/dashboard/events/${eventIdStr}`);
    revalidatePath("/dashboard/member/my-events");
    return { success: true };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to withdraw volunteer application.") };
  }
}

export async function listMyVolunteerApplicationsAction(): Promise<{
  success: boolean;
  applications: Array<VolunteerJoinedApplication & { can_edit?: boolean }>;
  error?: string;
}> {
  const identity = await getVerifiedSessionIdentity();
  if (!identity?.uid) {
    return { success: false, applications: [], error: "Authentication required." };
  }

  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const apps = await queryFirestoreDocs<VolunteerApplication>(
      "volunteer_applications",
      [
        {
          fieldFilter: {
            field: { fieldPath: "applicant_uid" },
            op: "EQUAL",
            value: { stringValue: identity.uid },
          },
        },
      ],
      100,
      serviceToken,
    );

    const uniqueEventIds = Array.from(new Set(apps.map((a) => a.event_id)));
    const eventPairs = await Promise.all(
      uniqueEventIds.map(async (evId) => [evId, await getFirestoreEventByIdServer(evId)] as const),
    );
    const eventMap = new Map(eventPairs);

    const enriched = apps
      .map((app) => {
        const ev = eventMap.get(app.event_id);
        const windowCheck = getVolunteerWindowState(ev?.volunteer_config, new Date(), Boolean(app.late_invite_used));
        return {
          ...app,
          event_title: ev?.title || `Event ${app.event_id}`,
          event_start_date: ev?.start_date,
          can_edit: canApplicantEditApplication(app.status, windowCheck.open, app.late_invite_used),
        };
      })
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

    return { success: true, applications: enriched };
  } catch (err) {
    return {
      success: false,
      applications: [],
      error: extractApiMessage(err, "Failed to load your volunteer applications."),
    };
  }
}

// ---------------------------------------------------------------------------
// 2. Organizer-Only Config & Late Invite Actions (Fail-Closed)
// ---------------------------------------------------------------------------

export async function getOrganizerVolunteerConfigAction(eventId: string | number): Promise<{
  success: boolean;
  publicConfig?: EventVolunteerConfig;
  privateConfig?: EventVolunteerPrivateConfig | null;
  error?: string;
}> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer access required." };
  }

  const eventIdStr = String(eventId);
  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const [event, privateDoc] = await Promise.all([
      getFirestoreEventByIdServer(eventIdStr),
      getTypedDoc<EventVolunteerPrivateConfig>("event_volunteer_private", eventIdStr, serviceToken),
    ]);
    if (!event) {
      return { success: false, error: "Event not found." };
    }

    const publicConfig = event.volunteer_config ?? createDefaultVolunteerConfig(event.title);
    return {
      success: true,
      publicConfig,
      privateConfig: privateDoc ?? {
        event_id: eventIdStr,
        whatsapp_group_link: "",
        role_whatsapp_links: {},
        reply_contact_email: DEFAULT_REPLY_CONTACT,
        late_invite_token: null,
        updated_at: new Date().toISOString(),
      },
    };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to load volunteer configuration.") };
  }
}

export async function saveOrganizerVolunteerConfigAction(
  eventId: string | number,
  publicConfigInput: VolunteerPublicConfigInput,
  privateConfigInput: VolunteerPrivateConfigInput,
): Promise<{ success: boolean; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer access required." };
  }

  const parsedPub = volunteerPublicConfigSchema.safeParse(publicConfigInput);
  if (!parsedPub.success) {
    return { success: false, error: parsedPub.error.issues[0]?.message || "Invalid public volunteer configuration." };
  }

  const parsedPriv = volunteerPrivateConfigSchema.safeParse(privateConfigInput);
  if (!parsedPriv.success) {
    return { success: false, error: parsedPriv.error.issues[0]?.message || "Invalid private volunteer configuration." };
  }

  const eventIdStr = String(eventId);
  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const [event, existingPrivate] = await Promise.all([
      getFirestoreEventByIdServer(eventIdStr),
      getTypedDoc<EventVolunteerPrivateConfig>("event_volunteer_private", eventIdStr, serviceToken),
    ]);
    if (!event) {
      return { success: false, error: "Event not found." };
    }

    const now = new Date().toISOString();
    const pub = parsedPub.data;
    const closeMillis =
      typeof pub.close_at_millis === "number"
        ? pub.close_at_millis
        : pub.close_at
          ? Date.parse(pub.close_at) || null
          : null;

    const nextPublicConfig: EventVolunteerConfig = {
      enabled: pub.enabled,
      status: pub.status,
      open_at: pub.open_at || null,
      close_at: pub.close_at || null,
      close_at_millis: closeMillis,
      headline: pub.headline,
      intro_markdown: pub.intro_markdown,
      guidelines_markdown: pub.guidelines_markdown,
      perks_markdown: pub.perks_markdown,
      roles: pub.roles,
      custom_questions: pub.custom_questions,
      portfolio_required_role_ids: pub.portfolio_required_role_ids ?? [],
      required_social_platforms: pub.required_social_platforms ?? [],
      role_required_social_platforms: pub.role_required_social_platforms ?? {},
      // Preserve existing hash — never store plaintext invite token on public events doc
      late_invite_token_hash: event.volunteer_config?.late_invite_token_hash ?? null,
      updated_at: now,
    };

    const nextPrivateConfig: EventVolunteerPrivateConfig = {
      event_id: eventIdStr,
      whatsapp_group_link: parsedPriv.data.whatsapp_group_link,
      role_whatsapp_links: parsedPriv.data.role_whatsapp_links ?? {},
      reply_contact_email: parsedPriv.data.reply_contact_email || DEFAULT_REPLY_CONTACT,
      late_invite_token: existingPrivate?.late_invite_token ?? null,
      updated_at: now,
    };

    const [eventSaveRes, privateSaveRes] = await Promise.all([
      patchFirestoreDocDetailed(
        "events",
        eventIdStr,
        { volunteer_config: nextPublicConfig, updated_at: now } as unknown as Record<string, unknown>,
        true,
        serviceToken,
      ),
      patchFirestoreDocDetailed(
        "event_volunteer_private",
        eventIdStr,
        nextPrivateConfig as unknown as Record<string, unknown>,
        true,
        serviceToken,
      ),
    ]);

    if (!eventSaveRes.ok || !privateSaveRes.ok) {
      return {
        success: false,
        error: eventSaveRes.error || privateSaveRes.error || "Failed to save volunteer configuration.",
      };
    }

    revalidatePath(`/events/${eventIdStr}/volunteer`);
    revalidatePath(`/dashboard/events/${eventIdStr}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to save volunteer configuration.") };
  }
}

export async function regenerateVolunteerLateInviteTokenAction(
  eventId: string | number,
): Promise<{ success: boolean; late_invite_token?: string; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer access required." };
  }

  const eventIdStr = String(eventId);
  try {
    const event = await getFirestoreEventByIdServer(eventIdStr);
    if (!event) {
      return { success: false, error: "Event not found." };
    }

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const rawToken = `volinv_${randomBytes(18).toString("hex")}`;
    const tokenHash = hashInviteToken(volunteerInviteScope(eventIdStr), rawToken);
    const now = new Date().toISOString();
    const baseConfig = event.volunteer_config ?? createDefaultVolunteerConfig(event.title);

    const [privRes, evRes] = await Promise.all([
      patchFirestoreDocDetailed(
        "event_volunteer_private",
        eventIdStr,
        {
          event_id: eventIdStr,
          late_invite_token: rawToken,
          updated_at: now,
        },
        true,
        serviceToken,
      ),
      patchFirestoreDocDetailed(
        "events",
        eventIdStr,
        {
          volunteer_config: {
            ...baseConfig,
            late_invite_token_hash: tokenHash,
            updated_at: now,
          },
          updated_at: now,
        } as unknown as Record<string, unknown>,
        true,
        serviceToken,
      ),
    ]);

    if (!privRes.ok || !evRes.ok) {
      return {
        success: false,
        error: privRes.error || evRes.error || "Failed to generate volunteer invite token.",
      };
    }

    revalidatePath(`/dashboard/events/${eventIdStr}`);
    return { success: true, late_invite_token: rawToken };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to regenerate volunteer invite token.") };
  }
}

export async function revokeVolunteerLateInviteTokenAction(
  eventId: string | number,
): Promise<{ success: boolean; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer access required." };
  }

  const eventIdStr = String(eventId);
  try {
    const event = await getFirestoreEventByIdServer(eventIdStr);
    if (!event) {
      return { success: false, error: "Event not found." };
    }

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const now = new Date().toISOString();
    const baseConfig = event.volunteer_config ?? createDefaultVolunteerConfig(event.title);

    const [privRes, evRes] = await Promise.all([
      patchFirestoreDocDetailed(
        "event_volunteer_private",
        eventIdStr,
        {
          event_id: eventIdStr,
          late_invite_token: null,
          updated_at: now,
        },
        true,
        serviceToken,
      ),
      patchFirestoreDocDetailed(
        "events",
        eventIdStr,
        {
          volunteer_config: {
            ...baseConfig,
            late_invite_token_hash: null,
            updated_at: now,
          },
          updated_at: now,
        } as unknown as Record<string, unknown>,
        true,
        serviceToken,
      ),
    ]);

    if (!privRes.ok || !evRes.ok) {
      return {
        success: false,
        error: privRes.error || evRes.error || "Failed to revoke volunteer invite token.",
      };
    }

    revalidatePath(`/dashboard/events/${eventIdStr}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to revoke volunteer invite token.") };
  }
}

// ---------------------------------------------------------------------------
// 3. Organizer Curation, Role Assignment & Email Dispatch (Fail-Closed)
// ---------------------------------------------------------------------------

export async function listEventVolunteerApplicationsAction(eventId: string | number): Promise<{
  success: boolean;
  applications: VolunteerJoinedApplication[];
  roleStats: VolunteerRoleQuotaStat[];
  shortlist: VolunteerCohortShortlist | null;
  error?: string;
}> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return {
      success: false,
      applications: [],
      roleStats: [],
      shortlist: null,
      error: "Unauthorized: Executive Organizer access required.",
    };
  }

  const eventIdStr = String(eventId);
  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const [event, apps, curations, shortlist] = await Promise.all([
      getFirestoreEventByIdServer(eventIdStr),
      queryFirestoreDocs<VolunteerApplication>(
        "volunteer_applications",
        [
          {
            fieldFilter: {
              field: { fieldPath: "event_id" },
              op: "EQUAL",
              value: { stringValue: eventIdStr },
            },
          },
        ],
        500,
        serviceToken,
      ),
      queryFirestoreDocs<VolunteerCurationRecord>(
        "volunteer_curation",
        [
          {
            fieldFilter: {
              field: { fieldPath: "event_id" },
              op: "EQUAL",
              value: { stringValue: eventIdStr },
            },
          },
        ],
        500,
        serviceToken,
      ),
      getTypedDoc<VolunteerCohortShortlist>("event_volunteer_ai_shortlists", eventIdStr, serviceToken),
    ]);

    const curationMap = new Map(curations.map((c) => [c.application_id || c.id, c]));
    const roles = event?.volunteer_config?.roles ?? createDefaultVolunteerConfig(event?.title).roles;

    const joined: VolunteerJoinedApplication[] = apps
      .map((app) => {
        const curation = curationMap.get(app.id) ?? null;
        const isAiStale = Boolean(curation?.ai_input_hash && curation.ai_input_hash !== app.content_hash);
        return {
          ...app,
          curation,
          is_ai_stale: isAiStale,
          event_title: event?.title,
          event_start_date: event?.start_date,
        };
      })
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

    const roleStats = computeRoleQuotaStats(roles, apps);

    return {
      success: true,
      applications: joined,
      roleStats,
      shortlist: shortlist ?? null,
    };
  } catch (err) {
    return {
      success: false,
      applications: [],
      roleStats: [],
      shortlist: null,
      error: extractApiMessage(err, "Failed to load volunteer applications."),
    };
  }
}

export async function updateVolunteerCurationAction(
  input: VolunteerCurationUpdateInput & {
    eventId: string | number;
    applicationId: string;
  },
): Promise<{
  success: boolean;
  emailSent?: boolean;
  emailError?: string;
  error?: string;
}> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer access required." };
  }

  const parsed = volunteerCurationUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message || "Invalid curation update payload." };
  }

  const eventIdStr = String(input.eventId);
  const applicationId = String(input.applicationId);

  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const [event, app, existingCuration, organizer] = await Promise.all([
      getFirestoreEventByIdServer(eventIdStr),
      getTypedDoc<VolunteerApplication>("volunteer_applications", applicationId, serviceToken),
      getTypedDoc<VolunteerCurationRecord>("volunteer_curation", applicationId, serviceToken),
      getAuthenticatedSessionUser(),
    ]);

    if (!event) {
      return { success: false, error: "Event not found." };
    }
    if (!app || app.event_id !== eventIdStr) {
      return { success: false, error: "Volunteer application not found for this event." };
    }

    const roles = event.volunteer_config?.roles ?? createDefaultVolunteerConfig(event.title).roles;
    const data = parsed.data;
    const now = new Date().toISOString();

    const nextStatus = data.status ?? app.status;
    let nextAssignedRoleId = app.assigned_role_id ?? null;
    let nextAssignedRoleName = app.assigned_role_name ?? null;

    if (data.assigned_role_id !== undefined) {
      const cleanRoleId = data.assigned_role_id?.trim() || null;
      if (cleanRoleId) {
        const matchedRole = roles.find((r) => r.id === cleanRoleId);
        if (!matchedRole) {
          return { success: false, error: "Selected assigned role is invalid." };
        }
        nextAssignedRoleId = matchedRole.id;
        nextAssignedRoleName = matchedRole.name;
      } else {
        nextAssignedRoleId = null;
        nextAssignedRoleName = null;
      }
    }

    const statusChanged = nextStatus !== app.status;
    const roleChanged = nextAssignedRoleId !== (app.assigned_role_id ?? null);
    const shouldResetNotification = app.notification_status === "sent" && (statusChanged || roleChanged);

    const appUpdates: Partial<VolunteerApplication> = {
      status: nextStatus,
      assigned_role_id: nextAssignedRoleId,
      assigned_role_name: nextAssignedRoleName,
      updated_at: now,
    };

    if (shouldResetNotification) {
      appUpdates.notification_status = "unsent";
      appUpdates.notification_sent_at = null;
      appUpdates.notification_error = null;
    }

    const curationUpdates: Partial<VolunteerCurationRecord> = {
      id: applicationId,
      event_id: eventIdStr,
      application_id: applicationId,
      updated_at: now,
    };

    if (data.organizer_notes !== undefined) {
      curationUpdates.organizer_notes = data.organizer_notes ?? null;
    } else if (existingCuration?.organizer_notes !== undefined) {
      curationUpdates.organizer_notes = existingCuration.organizer_notes;
    }

    if (statusChanged || roleChanged) {
      curationUpdates.decision_by_id = organizer?.id ?? "organizer";
      curationUpdates.decision_by_name = organizer?.name ?? "Event Organizer";
      curationUpdates.decision_at = now;
    }

    const [appRes, curationRes] = await Promise.all([
      patchFirestoreDocDetailed(
        "volunteer_applications",
        applicationId,
        appUpdates as unknown as Record<string, unknown>,
        true,
        serviceToken,
      ),
      patchFirestoreDocDetailed(
        "volunteer_curation",
        applicationId,
        curationUpdates as unknown as Record<string, unknown>,
        true,
        serviceToken,
      ),
    ]);

    if (!appRes.ok || !curationRes.ok) {
      return {
        success: false,
        error: appRes.error || curationRes.error || "Failed to update volunteer curation.",
      };
    }

    let emailSent = false;
    let emailError: string | undefined;

    if (data.sendEmailNow && (nextStatus === "approved" || nextStatus === "rejected")) {
      const mailRes = await sendVolunteerDecisionEmailAction(eventIdStr, applicationId);
      emailSent = mailRes.success;
      if (!mailRes.success) {
        emailError = mailRes.error;
      }
    }

    revalidatePath(`/dashboard/events/${eventIdStr}`);
    revalidatePath(`/events/${eventIdStr}/volunteer`);
    revalidatePath("/dashboard/member/my-events");
    return { success: true, emailSent, emailError };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to update volunteer curation.") };
  }
}

async function renderAndSendVolunteerDecisionEmail(params: {
  event: FirestoreEvent;
  app: VolunteerApplication;
  privateConfig: EventVolunteerPrivateConfig | null;
}): Promise<{ success: boolean; error?: string }> {
  const { event, app, privateConfig } = params;
  const templateKey: EmailTemplateKey | null =
    app.status === "approved" ? "volunteer_approved" : app.status === "rejected" ? "volunteer_rejected" : null;

  if (!templateKey) {
    return {
      success: false,
      error: `Cannot send decision email while status is "${app.status}". Set status to approved or rejected first.`,
    };
  }

  const roles = event.volunteer_config?.roles ?? createDefaultVolunteerConfig(event.title).roles;
  const effectiveRole = resolveVolunteerEffectiveRole(app, roles);
  const whatsappLink = resolveVolunteerWhatsAppLink(privateConfig, effectiveRole.roleId);

  if (templateKey === "volunteer_approved" && !whatsappLink) {
    return {
      success: false,
      error:
        "WhatsApp group link is not configured. Add a WhatsApp group link in Volunteer Settings before sending approval emails.",
    };
  }

  const replyContact = privateConfig?.reply_contact_email?.trim() || DEFAULT_REPLY_CONTACT;
  const templateHtml = event.email_templates?.[templateKey] || getDefaultTemplateByKey(templateKey);
  const baseData = getCleanDefaultTemplateDataForType(templateKey, event);
  const renderedHtml = interpolateTemplateHtml(templateHtml, {
    ...baseData,
    attendee: { name: app.applicant_name, email: app.applicant_email },
    volunteerRole: effectiveRole.roleName,
    whatsappGroupLink: whatsappLink,
    replyContactEmail: replyContact,
    editApplicationUrl: `https://gdgjakarta.com/events/${event.id}/volunteer`,
  });

  const subjectTemplate =
    templateKey === "volunteer_approved"
      ? event.email_templates?.volunteer_approved_subject?.trim() ||
        "You're In! Volunteer Crew for [[EventName]] ([[VolunteerRole]])"
      : event.email_templates?.volunteer_rejected_subject?.trim() ||
        "Update on Your Volunteer Application for [[EventName]]";

  const subject = formatSubjectWithTokens(subjectTemplate, {
    eventName: event.title,
    volunteerRole: effectiveRole.roleName,
    applicantName: app.applicant_name,
  });

  const { firstName, lastName } = splitFullName(app.applicant_name);
  return sendEmailDirectInternal({
    first_name: firstName,
    last_name: lastName,
    email: app.applicant_email,
    subjectEmail: subject,
    bodyEmail: renderedHtml,
  });
}

export async function sendVolunteerDecisionEmailAction(
  eventId: string | number,
  applicationId: string,
): Promise<{ success: boolean; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer access required." };
  }

  const eventIdStr = String(eventId);
  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const [event, app, privateConfig] = await Promise.all([
      getFirestoreEventByIdServer(eventIdStr),
      getTypedDoc<VolunteerApplication>("volunteer_applications", applicationId, serviceToken),
      getTypedDoc<EventVolunteerPrivateConfig>("event_volunteer_private", eventIdStr, serviceToken),
    ]);

    if (!event) {
      return { success: false, error: "Event not found." };
    }
    if (!app || app.event_id !== eventIdStr) {
      return { success: false, error: "Volunteer application not found." };
    }

    const mailRes = await renderAndSendVolunteerDecisionEmail({ event, app, privateConfig });
    const now = new Date().toISOString();

    await patchFirestoreDocDetailed(
      "volunteer_applications",
      applicationId,
      {
        notification_status: mailRes.success ? "sent" : "failed",
        notification_sent_at: mailRes.success ? now : (app.notification_sent_at ?? null),
        notification_error: mailRes.success ? null : (mailRes.error ?? "Email dispatch failed").slice(0, 500),
        updated_at: now,
      },
      true,
      serviceToken,
    );

    revalidatePath(`/dashboard/events/${eventIdStr}`);
    if (!mailRes.success) {
      return { success: false, error: mailRes.error || "Failed to send volunteer decision email." };
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to send volunteer decision email.") };
  }
}

export async function dispatchBulkVolunteerDecisionEmailsAction(
  eventId: string | number,
  filterStatus?: Extract<VolunteerApplicationStatus, "approved" | "rejected">,
): Promise<{
  success: boolean;
  sentCount: number;
  failedCount: number;
  error?: string;
}> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return {
      success: false,
      sentCount: 0,
      failedCount: 0,
      error: "Unauthorized: Executive Organizer access required.",
    };
  }

  const eventIdStr = String(eventId);
  try {
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const [event, apps, privateConfig] = await Promise.all([
      getFirestoreEventByIdServer(eventIdStr),
      queryFirestoreDocs<VolunteerApplication>(
        "volunteer_applications",
        [
          {
            fieldFilter: {
              field: { fieldPath: "event_id" },
              op: "EQUAL",
              value: { stringValue: eventIdStr },
            },
          },
        ],
        500,
        serviceToken,
      ),
      getTypedDoc<EventVolunteerPrivateConfig>("event_volunteer_private", eventIdStr, serviceToken),
    ]);

    if (!event) {
      return { success: false, sentCount: 0, failedCount: 0, error: "Event not found." };
    }

    const targets = apps.filter((app) => {
      if (app.notification_status === "sent") return false;
      if (filterStatus) return app.status === filterStatus;
      return app.status === "approved" || app.status === "rejected";
    });

    if (targets.length === 0) {
      return {
        success: false,
        sentCount: 0,
        failedCount: 0,
        error: "No unsent approved or rejected volunteer applications matched.",
      };
    }

    const roles = event.volunteer_config?.roles ?? createDefaultVolunteerConfig(event.title).roles;
    const missingWa = targets.find((app) => {
      if (app.status !== "approved") return false;
      const effectiveRole = resolveVolunteerEffectiveRole(app, roles);
      return !resolveVolunteerWhatsAppLink(privateConfig, effectiveRole.roleId);
    });
    if (missingWa) {
      return {
        success: false,
        sentCount: 0,
        failedCount: 0,
        error:
          "WhatsApp group link is missing for one or more approved roles. Configure it in Volunteer Settings first.",
      };
    }

    let sentCount = 0;
    let failedCount = 0;
    const now = new Date().toISOString();

    await Promise.all(
      targets.map(async (app) => {
        const res = await renderAndSendVolunteerDecisionEmail({ event, app, privateConfig });
        if (res.success) {
          sentCount += 1;
        } else {
          failedCount += 1;
        }
        await patchFirestoreDocDetailed(
          "volunteer_applications",
          app.id,
          {
            notification_status: res.success ? "sent" : "failed",
            notification_sent_at: res.success ? now : (app.notification_sent_at ?? null),
            notification_error: res.success ? null : (res.error ?? "Bulk dispatch failed").slice(0, 500),
            updated_at: now,
          },
          true,
          serviceToken,
        );
      }),
    );

    revalidatePath(`/dashboard/events/${eventIdStr}`);
    return {
      success: sentCount > 0,
      sentCount,
      failedCount,
      error: failedCount > 0 ? `${failedCount} email(s) failed to send.` : undefined,
    };
  } catch (err) {
    return {
      success: false,
      sentCount: 0,
      failedCount: 0,
      error: extractApiMessage(err, "Failed to dispatch bulk volunteer decision emails."),
    };
  }
}
