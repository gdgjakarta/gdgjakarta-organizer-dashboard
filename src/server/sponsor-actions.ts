"use server";

import { revalidatePath } from "next/cache";

import {
  createBevySponsor,
  deleteBevySponsor,
  getBevyChapterDetails,
  getBevySponsorsList,
  patchBevyEventSponsors,
  updateBevyChapterSponsorLists,
  updateBevySponsor,
} from "@/lib/bevy/client";
import type { BevyEventSponsorMappingPayload, BevySponsor } from "@/lib/bevy/types";
import { validateEmailRecipients } from "@/lib/email-recipients";
import {
  EMAIL_TEMPLATES_CONFIG,
  getCleanDefaultTemplateDataForType,
  getDefaultTemplateByKey,
  interpolateTemplateHtml,
  interpolateTemplateSubject,
  type TemplateSimulatedData,
} from "@/lib/events/email-templates";
import {
  buildBevyChapterListsPayload,
  getDefaultBevyPlacement,
  moveSponsorInChapterLists,
  resolveBevyChapterItemState,
  resolveBevyPlacement,
} from "@/lib/sponsor-placement";
import { extractApiMessage } from "@/lib/utils";
import type {
  BevyChapterPlacement,
  ChapterSponsorConfig,
  FirestoreSponsor,
  SponsorCategory,
  SponsorProposalSession,
  SponsorProposalStatus,
} from "@/types/sponsor";

import { isAuthorizedExecutiveOrganizerSession } from "./auth-guard";
import { sendEmailDirectInternal } from "./email-template-actions";
import {
  deleteFirestoreDoc,
  getFirestoreDoc,
  getFirestoreEventByIdServer,
  getFirestoreServiceToken,
  patchFirestoreDoc,
  queryFirestoreDocs,
} from "./firestore-admin";
import { randomBytes, timingSafeEqual } from "node:crypto";

const generateToken = (prefix: string, bytes = 12) => `${prefix}_${randomBytes(bytes).toString("hex")}`;

function tokensMatch(expected?: string | null, provided?: string | null): boolean {
  const a = expected?.trim() ?? "";
  const b = provided?.trim() ?? "";
  if (!a || !b) return false;
  const bufA = Buffer.from(a, "utf-8");
  const bufB = Buffer.from(b, "utf-8");
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

const isSafeDocId = (id: string) =>
  Boolean(id) && id.length <= 128 && id !== "." && !id.includes("/") && !id.includes("..");

export type PublicChapterSponsorConfig = Omit<ChapterSponsorConfig, "share_token">;

function toPublicChapterSponsorConfig(config: ChapterSponsorConfig): PublicChapterSponsorConfig {
  return {
    enabled: config.enabled,
    default_tier: config.default_tier,
    allow_company_description: config.allow_company_description,
    allow_company_url: config.allow_company_url,
    allowed_tiers: config.allowed_tiers,
    brand_guide_url: config.brand_guide_url,
    email_header_url: config.email_header_url,
    updated_at: config.updated_at,
  };
}

/**
 * Get all chapter sponsors, syncing from Bevy and Firestore
 */
export async function getChapterSponsorsAction(): Promise<{
  success: boolean;
  sponsors?: FirestoreSponsor[];
  bevySynced?: boolean;
  bevyError?: string;
  error?: string;
}> {
  try {
    const isAuth = await isAuthorizedExecutiveOrganizerSession();
    if (!isAuth) {
      return { success: false, error: "Unauthorized." };
    }

    // 1. Fetch live chapter partners & sponsors directly from Bevy API
    let bevySponsors: Awaited<ReturnType<typeof getBevySponsorsList>> = [];
    let chapterDetails: Awaited<ReturnType<typeof getBevyChapterDetails>> = null;
    let bevySynced = true;
    let bevyError: string | undefined;

    try {
      const [sponsorsRes, chapterRes] = await Promise.allSettled([
        getBevySponsorsList({
          chapterId: 642,
          global: false,
          pageSize: 500,
        }),
        getBevyChapterDetails(642),
      ]);
      if (sponsorsRes.status === "fulfilled") {
        bevySponsors = sponsorsRes.value;
      } else {
        bevySynced = false;
        bevyError = extractApiMessage(sponsorsRes.reason, "Failed to fetch sponsors from Bevy.");
      }
      if (chapterRes.status === "fulfilled" && chapterRes.value) {
        chapterDetails = chapterRes.value;
      } else {
        bevySynced = false;
        bevyError = bevyError || "Failed to fetch Bevy chapter sponsor lists.";
      }
    } catch (bevyErr) {
      bevySynced = false;
      bevyError = extractApiMessage(bevyErr, "Failed to fetch sponsors/chapter from Bevy.");
      console.warn("[getChapterSponsorsAction] Failed to fetch sponsors/chapter from Bevy:", bevyErr);
    }

    // 2. Fetch locally persisted sponsors from Firestore & deleted Bevy IDs
    const serviceToken = await getFirestoreServiceToken();
    const [docsRaw, chapterConfigRaw] = await Promise.all([
      queryFirestoreDocs<FirestoreSponsor>("chapter_sponsors", [], undefined, serviceToken),
      getFirestoreDoc("system_settings", "chapter_sponsors", serviceToken),
    ]);
    const docs = docsRaw || [];
    const deletedBevyIds = new Set<number>(
      Array.isArray((chapterConfigRaw as { deleted_bevy_ids?: unknown[] } | null)?.deleted_bevy_ids)
        ? (chapterConfigRaw as { deleted_bevy_ids: unknown[] }).deleted_bevy_ids.map(Number)
        : [],
    );
    const docMapByBevyId = new Map<number, FirestoreSponsor>();
    const docMapByCompany = new Map<string, FirestoreSponsor>();

    for (const doc of docs) {
      if (!doc.bevy_placement) {
        doc.bevy_placement = getDefaultBevyPlacement(doc.tier);
      }
      if (doc.bevy_id != null) {
        docMapByBevyId.set(Number(doc.bevy_id), doc);
      }
      if (doc.company) {
        docMapByCompany.set(doc.company.trim().toLowerCase(), doc);
      }
    }

    const mergedList: FirestoreSponsor[] = [...docs];
    const newSponsorsToPersist: FirestoreSponsor[] = [];
    const now = new Date().toISOString();

    if (Array.isArray(bevySponsors) && bevySponsors.length > 0) {
      for (const bSponsor of bevySponsors) {
        if (!bSponsor || !bSponsor.id) continue;
        if (deletedBevyIds.has(Number(bSponsor.id))) continue;
        const companyKey = (bSponsor.company || "").trim().toLowerCase();
        const existing =
          docMapByBevyId.get(Number(bSponsor.id)) || (companyKey ? docMapByCompany.get(companyKey) : undefined);

        const logoUrl =
          typeof bSponsor.logo === "object" && bSponsor.logo !== null
            ? bSponsor.logo.url || bSponsor.logo.thumbnail_url || ""
            : typeof bSponsor.logo === "string"
              ? bSponsor.logo
              : "";

        const numBevyId = Number(bSponsor.id);
        const bevyState = resolveBevyChapterItemState(numBevyId, chapterDetails, existing?.tier);

        if (existing) {
          // Update missing bevy_id or placement/order/active state from Bevy without overriding tier/status
          let changed = false;
          if (!existing.bevy_id) {
            existing.bevy_id = bSponsor.id;
            changed = true;
          }
          if (!existing.logo && logoUrl) {
            existing.logo = logoUrl;
            changed = true;
          }
          if (bevyState.foundInBevy && existing.bevy_placement !== bevyState.placement) {
            existing.bevy_placement = bevyState.placement;
            changed = true;
          }
          if (
            existing.is_active === undefined ||
            (bevyState.foundInBevy && existing.is_active !== bevyState.isActive)
          ) {
            existing.is_active = bevyState.isActive;
            changed = true;
          }
          if (
            bevyState.foundInBevy &&
            bevyState.displayOrder >= 0 &&
            (existing.display_order === undefined || existing.display_order !== bevyState.displayOrder)
          ) {
            existing.display_order = bevyState.displayOrder;
            changed = true;
          }
          if (changed) {
            newSponsorsToPersist.push(existing);
          }
        } else {
          // Sponsor exists in Bevy but not yet in Firestore -> synthesize and backfill
          const docId = `sps_${bSponsor.id}`;
          const newSponsor: FirestoreSponsor = {
            id: docId,
            bevy_id: bSponsor.id,
            bevy_placement: bevyState.placement,
            company: bSponsor.company?.trim() || `Sponsor #${bSponsor.id}`,
            url: bSponsor.url || "",
            description: bSponsor.description || "",
            logo: logoUrl,
            tier: "partner",
            status: "confirmed",
            contact_name: bSponsor.contact_name || "",
            contact_email: bSponsor.contact_email || "",
            contact_phone: bSponsor.contact_phone || "",
            notes: "",
            is_active: bevyState.isActive,
            display_order: bevyState.displayOrder,
            created_at: now,
            updated_at: now,
          };
          mergedList.push(newSponsor);
          newSponsorsToPersist.push(newSponsor);
          if (newSponsor.bevy_id) {
            docMapByBevyId.set(Number(newSponsor.bevy_id), newSponsor);
          }
          if (newSponsor.company) {
            docMapByCompany.set(newSponsor.company.trim().toLowerCase(), newSponsor);
          }
        }
      }
    }

    // Backfill any newly discovered Bevy sponsors into Firestore in the background
    if (newSponsorsToPersist.length > 0) {
      Promise.allSettled(
        newSponsorsToPersist.map((sp) =>
          patchFirestoreDoc("chapter_sponsors", sp.id, sp as unknown as Record<string, unknown>, true, serviceToken),
        ),
      ).catch((err) => {
        console.error("[getChapterSponsorsAction] Error backfilling sponsors to Firestore:", err);
      });
    }

    // Sort: active sponsors first ordered by display_order ascending, then inactive sponsors
    mergedList.sort((a, b) => {
      const aActive = a.is_active ?? true;
      const bActive = b.is_active ?? true;
      if (aActive !== bActive) return aActive ? -1 : 1;
      const aOrder = a.display_order ?? 9999;
      const bOrder = b.display_order ?? 9999;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return (a.company || "").localeCompare(b.company || "");
    });

    return { success: true, sponsors: mergedList, bevySynced, bevyError };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to load sponsors.") };
  }
}

async function recordDeletedBevySponsorId(bevyId: number): Promise<void> {
  const configRes = await getOrInitChapterSponsorConfigAction();
  if (configRes.success && configRes.config) {
    const existingDeleted = Array.isArray((configRes.config as { deleted_bevy_ids?: number[] }).deleted_bevy_ids)
      ? ((configRes.config as { deleted_bevy_ids?: number[] }).deleted_bevy_ids ?? [])
      : [];
    if (!existingDeleted.includes(Number(bevyId))) {
      const serviceToken = await getFirestoreServiceToken();
      await patchFirestoreDoc(
        "system_settings",
        "chapter_sponsors",
        { deleted_bevy_ids: [...existingDeleted, Number(bevyId)] },
        true,
        serviceToken,
      );
    }
  }
}

/**
 * Safely migrate a chapter sponsor/partner between Bevy's Local Sponsors (`sponsors`)
 * and Partners (`media_partners`) using create-then-swap:
 * 1. If already in targetPlacement on Bevy, only update active/inactive status.
 * 2. Otherwise create a new Bevy record with the target sponsor_type, attach and verify it in
 *    the target Bevy chapter array, and only then remove/deactivate the old Bevy ID.
 */
async function migrateChapterSponsorPlacementInBevy(
  sponsor: {
    company: string;
    url?: string;
    description?: string;
    contact_name?: string;
    contact_email?: string;
    contact_phone?: string;
    logo?: string;
    bevy_id?: number | null;
  },
  targetPlacement: BevyChapterPlacement,
  targetIsActive: boolean,
  chapterId = 642,
): Promise<{ success: boolean; newBevyId?: number; error?: string }> {
  const initialChapter = await getBevyChapterDetails(chapterId);
  if (!initialChapter) {
    return { success: false, error: "Could not fetch Bevy chapter lists." };
  }

  const oldBevyId = sponsor.bevy_id != null ? Number(sponsor.bevy_id) : null;
  if (oldBevyId != null) {
    const currentState = resolveBevyChapterItemState(oldBevyId, initialChapter);
    if (currentState.foundInBevy && currentState.placement === targetPlacement) {
      if (currentState.isActive === targetIsActive) {
        return { success: true, newBevyId: oldBevyId };
      }
      const nextLists = moveSponsorInChapterLists(initialChapter, oldBevyId, targetPlacement, targetIsActive);
      const patchRes = await updateBevyChapterSponsorLists(nextLists, chapterId);
      if (!patchRes.success) {
        return { success: false, error: patchRes.error || "Failed to update Bevy chapter status." };
      }
      return { success: true, newBevyId: oldBevyId };
    }
  }

  // Cross-section move (or orphaned/missing Bevy record): create target record first
  const createRes = await createBevySponsor(
    {
      company: sponsor.company,
      url: sponsor.url || "",
      description: sponsor.description || "",
      contact_name: sponsor.contact_name || "",
      contact_email: sponsor.contact_email || "",
      contact_phone: sponsor.contact_phone || "",
      logo: sponsor.logo || null,
      placement: targetPlacement,
    },
    chapterId,
  );

  if (!createRes.success || !createRes.data?.id) {
    return {
      success: false,
      error: createRes.error || "Failed to create target record in Bevy; existing entry left untouched.",
    };
  }

  const newBevyId = Number(createRes.data.id);
  const latestChapter = (await getBevyChapterDetails(chapterId)) ?? initialChapter;
  const attachLists = moveSponsorInChapterLists(latestChapter, newBevyId, targetPlacement, targetIsActive);
  const attachRes = await updateBevyChapterSponsorLists(attachLists, chapterId);
  if (!attachRes.success) {
    return {
      success: false,
      error: attachRes.error || "Created Bevy record, but failed to attach to chapter list.",
    };
  }

  if (attachRes.data && resolveBevyChapterItemState(newBevyId, attachRes.data).placement !== targetPlacement) {
    return {
      success: false,
      error: "Bevy accepted the request but did not persist the target chapter placement.",
    };
  }

  if (oldBevyId != null && oldBevyId !== newBevyId) {
    await deleteBevySponsor(oldBevyId, chapterId).catch((err) => {
      console.warn(`[migrateChapterSponsorPlacementInBevy] Cleanup warning for old Bevy ID ${oldBevyId}:`, err);
    });
    await recordDeletedBevySponsorId(oldBevyId).catch((err) => {
      console.warn(`[migrateChapterSponsorPlacementInBevy] Could not record deleted_bevy_ids ${oldBevyId}:`, err);
    });
  }

  return { success: true, newBevyId };
}

/**
 * Save or update sponsor in Firestore and optionally create in Bevy
 */
export async function saveChapterSponsorAction(data: Partial<FirestoreSponsor> & { company: string }): Promise<{
  success: boolean;
  sponsor?: FirestoreSponsor;
  bevySynced?: boolean;
  bevyError?: string;
  error?: string;
}> {
  try {
    const isAuth = await isAuthorizedExecutiveOrganizerSession();
    if (!isAuth) {
      return { success: false, error: "Unauthorized." };
    }

    const docId =
      data.id ||
      (data.bevy_id ? `sps_${data.bevy_id}` : undefined) ||
      `sps_${data.company
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "_")
        .slice(0, 60)}`;
    if (!isSafeDocId(docId)) {
      return { success: false, error: "Invalid sponsor ID." };
    }

    const serviceToken = await getFirestoreServiceToken();
    const rawExisting = await getFirestoreDoc("chapter_sponsors", docId, serviceToken);
    const existing = rawExisting as unknown as FirestoreSponsor | null;
    const now = new Date().toISOString();

    const targetTier = data.tier || existing?.tier || "community";
    const targetPlacement = data.bevy_placement ?? existing?.bevy_placement ?? getDefaultBevyPlacement(targetTier);
    const targetIsActive = data.is_active ?? existing?.is_active ?? true;

    let bevyId = data.bevy_id != null ? Number(data.bevy_id) : existing?.bevy_id;
    let bevySynced = false;
    let bevyError: string | undefined;

    // If no bevy_id yet, create in Bevy with targetPlacement. If bevy_id exists, update in Bevy.
    if (!bevyId) {
      const bevyRes = await createBevySponsor({
        company: data.company,
        url: data.url || "",
        description: data.description || "",
        contact_name: data.contact_name || "",
        contact_email: data.contact_email || "",
        contact_phone: data.contact_phone || "",
        logo: data.logo || null,
        placement: targetPlacement,
      });

      if (bevyRes.success && bevyRes.data?.id) {
        bevyId = bevyRes.data.id;
        bevySynced = true;
      } else {
        bevyError = bevyRes.error || "Bevy did not return a sponsor ID.";
        console.warn(`[saveChapterSponsorAction] Could not create sponsor "${data.company}" in Bevy:`, bevyError);
      }
    } else {
      const updateRes = await updateBevySponsor(bevyId, {
        company: data.company,
        url: data.url || "",
        description: data.description || "",
        contact_name: data.contact_name || "",
        contact_email: data.contact_email || "",
        contact_phone: data.contact_phone || "",
        logo: data.logo !== undefined ? data.logo : undefined,
      }).catch((bevyErr) => ({
        success: false,
        error: extractApiMessage(bevyErr, "Failed to update sponsor in Bevy."),
      }));

      if (updateRes.success) {
        bevySynced = true;
      } else {
        bevyError = updateRes.error || "Failed to update sponsor in Bevy.";
        console.warn(`[saveChapterSponsorAction] Could not update sponsor ${bevyId} in Bevy:`, bevyError);
      }
    }

    const isNewBevyRecord = !existing?.bevy_id && bevyId != null;

    if (bevyId != null && (isNewBevyRecord || data.bevy_placement !== undefined)) {
      const migrateRes = await migrateChapterSponsorPlacementInBevy(
        {
          company: data.company,
          url: data.url ?? existing?.url,
          description: data.description ?? existing?.description,
          contact_name: data.contact_name ?? existing?.contact_name,
          contact_email: data.contact_email ?? existing?.contact_email,
          contact_phone: data.contact_phone ?? existing?.contact_phone,
          logo: data.logo ?? existing?.logo,
          bevy_id: bevyId,
        },
        targetPlacement,
        targetIsActive,
        642,
      );
      if (migrateRes.success && migrateRes.newBevyId != null) {
        bevyId = migrateRes.newBevyId;
      } else {
        bevySynced = false;
        bevyError = migrateRes.error || "Saved sponsor, but failed to assign Bevy chapter placement.";
      }
    }

    const sponsorData: FirestoreSponsor = {
      id: docId,
      company: data.company.trim(),
      company_legal_name: data.company_legal_name?.trim() ?? existing?.company_legal_name ?? "",
      company_address: data.company_address?.trim() ?? existing?.company_address ?? "",
      url: data.url || "",
      description: data.description || "",
      logo: data.logo || "",
      tier: targetTier,
      status: data.status || "confirmed",
      contact_name: data.contact_name || "",
      contact_title: data.contact_title?.trim() ?? existing?.contact_title ?? "",
      contact_email: data.contact_email || "",
      contact_phone: data.contact_phone || "",
      notes: data.notes || "",
      bevy_id: bevyId,
      bevy_placement: targetPlacement,
      is_active: targetIsActive,
      display_order: data.display_order ?? existing?.display_order ?? 999,
      created_at: existing?.created_at || now,
      updated_at: now,
    };

    const saveOk = await patchFirestoreDoc(
      "chapter_sponsors",
      docId,
      sponsorData as unknown as Record<string, unknown>,
      true,
      serviceToken,
    );
    if (!saveOk) {
      console.error(`[saveChapterSponsorAction] Failed to persist sponsor ${docId} to database.`);
      return { success: false, error: "Failed to save sponsor details. Please try again." };
    }

    revalidatePath("/dashboard/partnership");
    return { success: true, sponsor: sponsorData, bevySynced, bevyError };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to save sponsor.") };
  }
}

/**
 * Delete a sponsor from Firestore and Bevy
 */
export async function deleteChapterSponsorAction(
  sponsorId: string,
  bevyId?: number,
): Promise<{ success: boolean; error?: string }> {
  try {
    const isAuth = await isAuthorizedExecutiveOrganizerSession();
    if (!isAuth) {
      return { success: false, error: "Unauthorized." };
    }
    if (!isSafeDocId(sponsorId)) {
      return { success: false, error: "Invalid sponsor ID." };
    }

    const serviceToken = await getFirestoreServiceToken();
    await deleteFirestoreDoc("chapter_sponsors", sponsorId, serviceToken);

    if (bevyId) {
      // Record deleted Bevy ID so getChapterSponsorsAction never re-synthesizes it from Bevy's list
      await recordDeletedBevySponsorId(Number(bevyId));

      const bevyRes = await deleteBevySponsor(bevyId);
      if (!bevyRes.success) {
        revalidatePath("/dashboard/partnership");
        revalidatePath("/partnership");
        revalidatePath("/");
        return {
          success: false,
          error: bevyRes.error || "Removed from dashboard, but failed to remove from Bevy.",
        };
      }
    }

    revalidatePath("/dashboard/partnership");
    revalidatePath("/partnership");
    revalidatePath("/");
    return { success: true };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to delete sponsor.") };
  }
}

/**
 * Send Sponsor Proposal Email via n8n with tokenized proposal URL
 * Uses saved `event_proposal` email template for the target event
 */
export async function sendSponsorProposalEmailAction(input: {
  eventId: string | number;
  companyName: string;
  recipientEmail: string;
  cc?: string;
  bcc?: string;
  recipientName?: string;
  sponsorTier?: SponsorCategory;
  proposalDeckUrl?: string;
  customMessage?: string;
}): Promise<{ success: boolean; proposalSession?: SponsorProposalSession; error?: string }> {
  try {
    const isAuth = await isAuthorizedExecutiveOrganizerSession();
    if (!isAuth) {
      return { success: false, error: "Unauthorized." };
    }

    const event = await getFirestoreEventByIdServer(String(input.eventId));
    if (!event) {
      return { success: false, error: "Event not found." };
    }

    const proposalToken = generateToken("prop", 16);
    const proposalUrl = `https://gdgjakarta.com/partnership/proposals/${proposalToken}`;
    const confirmationUrl = event.sponsor_config?.share_token
      ? `https://gdgjakarta.com/events/${event.id}/partner-confirmation?token=${event.sponsor_config.share_token}`
      : `https://gdgjakarta.com/events/${event.id}/partner-confirmation`;

    const toValidation = validateEmailRecipients(input.recipientEmail, { required: true, label: "Recipient email" });
    if (!toValidation.valid) {
      return { success: false, error: toValidation.error || "Valid recipient email is required." };
    }
    const ccValidation = validateEmailRecipients(input.cc, { required: false, label: "CC" });
    if (!ccValidation.valid) {
      return { success: false, error: ccValidation.error || "Invalid CC email address." };
    }
    const bccValidation = validateEmailRecipients(input.bcc, { required: false, label: "BCC" });
    if (!bccValidation.valid) {
      return { success: false, error: bccValidation.error || "Invalid BCC email address." };
    }

    // 1. Persist proposal session
    const proposalSession: SponsorProposalSession = {
      id: proposalToken,
      token: proposalToken,
      event_id: String(event.id),
      event_title: event.title,
      company_name: input.companyName,
      recipient_email: toValidation.formatted,
      recipient_name: input.recipientName || input.companyName,
      status: "proposal_sent",
      deck_url: input.proposalDeckUrl || "",
      tier: input.sponsorTier || "community",
      sent_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const serviceToken = await getFirestoreServiceToken();
    await patchFirestoreDoc(
      "sponsor_proposals",
      proposalToken,
      proposalSession as unknown as Record<string, unknown>,
      true,
      serviceToken,
    );

    // 2. Resolve email template
    const templateHtml = event.email_templates?.event_proposal || getDefaultTemplateByKey("event_proposal");

    const templateData = getCleanDefaultTemplateDataForType("event_proposal", event);

    const mergedData: TemplateSimulatedData = {
      ...templateData,
      proposalUrl,
      deckUrl: input.proposalDeckUrl || "",
      confirmationUrl,
      sponsorTier: input.sponsorTier || "community",
      companyName: input.companyName,
      attendee: {
        name: input.recipientName || input.companyName,
        email: input.recipientEmail,
      },
      event: {
        headerEmailUrl: event.banner_url || event.picture_url || templateData.event.headerEmailUrl,
        eventName: event.title,
        eventCtaUrl: `https://gdgjakarta.com/events/${event.id}`,
        eventChecklistItems: templateData.event.eventChecklistItems,
      },
    };

    const interpolatedHtml = interpolateTemplateHtml(templateHtml, mergedData);

    const subject =
      event.email_templates?.event_proposal_subject ||
      `Partnership & Sponsorship Invitation — ${event.title} | GDG Jakarta`;

    // 3. Dispatch email via n8n
    const [firstName, ...rest] = (input.recipientName || input.companyName).trim().split(/\s+/);
    const lastName = rest.join(" ") || "-";

    const sendResult = await sendEmailDirectInternal({
      first_name: firstName || "Partner",
      last_name: lastName,
      email: toValidation.formatted,
      cc: ccValidation.formatted || undefined,
      bcc: bccValidation.formatted || undefined,
      subjectEmail: subject,
      bodyEmail: interpolatedHtml,
    });

    if (!sendResult.success) {
      return { success: false, error: sendResult.error || "Failed to dispatch email via n8n." };
    }

    // Update status in chapter_sponsors if exists
    const sponsorDocId = `sps_${input.companyName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "_")
      .slice(0, 60)}`;
    const existing = await getFirestoreDoc("chapter_sponsors", sponsorDocId, serviceToken);
    if (existing) {
      await patchFirestoreDoc(
        "chapter_sponsors",
        sponsorDocId,
        {
          status: "proposal_sent",
          updated_at: new Date().toISOString(),
        },
        true,
        serviceToken,
      );
    }

    revalidatePath(`/dashboard/events/${event.id}`);
    revalidatePath(`/dashboard/partnership`);
    return { success: true, proposalSession };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to send proposal email.") };
  }
}

/**
 * Move a chapter sponsor between Bevy Local Sponsors and Partners atomically
 */
export async function moveChapterSponsorPlacementAction(
  sponsorId: string,
  targetPlacement: BevyChapterPlacement,
): Promise<{
  success: boolean;
  sponsor?: FirestoreSponsor;
  bevySynced?: boolean;
  bevyError?: string;
  error?: string;
}> {
  try {
    const isAuth = await isAuthorizedExecutiveOrganizerSession();
    if (!isAuth) {
      return { success: false, error: "Unauthorized." };
    }
    if (!isSafeDocId(sponsorId)) {
      return { success: false, error: "Invalid sponsor ID." };
    }

    const serviceToken = await getFirestoreServiceToken();
    const rawExisting = await getFirestoreDoc("chapter_sponsors", sponsorId, serviceToken);
    const existing = rawExisting as unknown as FirestoreSponsor | null;
    if (!existing) {
      return { success: false, error: "Sponsor not found." };
    }

    let bevySynced = false;
    let bevyError: string | undefined;
    let nextBevyId = existing.bevy_id ?? null;

    if (existing.bevy_id != null) {
      const migrateRes = await migrateChapterSponsorPlacementInBevy(
        existing,
        targetPlacement,
        existing.is_active ?? true,
        642,
      );
      if (!migrateRes.success || migrateRes.newBevyId == null) {
        return {
          success: false,
          bevySynced: false,
          error: migrateRes.error || "Failed to move Bevy chapter placement.",
        };
      }
      nextBevyId = migrateRes.newBevyId;
      bevySynced = true;
    } else {
      bevyError = "No Bevy ID linked; placement updated in dashboard only.";
    }

    const now = new Date().toISOString();
    const saveOk = await patchFirestoreDoc(
      "chapter_sponsors",
      sponsorId,
      {
        bevy_id: nextBevyId,
        bevy_placement: targetPlacement,
        updated_at: now,
      },
      true,
      serviceToken,
    );
    if (!saveOk) {
      return { success: false, error: "Failed to save placement to database." };
    }

    revalidatePath("/dashboard/partnership");
    return {
      success: true,
      sponsor: { ...existing, bevy_id: nextBevyId, bevy_placement: targetPlacement, updated_at: now },
      bevySynced,
      bevyError,
    };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to move sponsor placement.") };
  }
}

/**
 * Reorder chapter sponsors and update active/inactive state across both Bevy sections
 */
export async function reorderChapterSponsorsAction(
  items: Array<{
    id: string;
    bevy_id?: number | null;
    bevy_placement?: BevyChapterPlacement;
    tier?: SponsorCategory;
    is_active: boolean;
    display_order: number;
  }>,
): Promise<{ success: boolean; bevySynced?: boolean; bevyError?: string; error?: string }> {
  try {
    const isAuth = await isAuthorizedExecutiveOrganizerSession();
    if (!isAuth) {
      return { success: false, error: "Unauthorized." };
    }

    if (!Array.isArray(items) || items.length === 0) {
      return { success: true, bevySynced: true };
    }

    const now = new Date().toISOString();
    const lists = buildBevyChapterListsPayload(items);

    // 1. Sync both sponsors & media_partners (active + inactive) to Bevy chapter endpoint
    const bevyRes = await updateBevyChapterSponsorLists(lists, 642);
    if (!bevyRes.success) {
      console.warn("[reorderChapterSponsorsAction] Could not sync with Bevy chapter endpoint:", bevyRes.error);
    }

    // 2. Persist order, placement, and active status to Firestore
    const serviceToken = await getFirestoreServiceToken();
    await Promise.allSettled(
      items.map((item) =>
        patchFirestoreDoc(
          "chapter_sponsors",
          item.id,
          {
            is_active: item.is_active,
            display_order: item.display_order,
            bevy_placement: resolveBevyPlacement(item),
            updated_at: now,
          },
          true,
          serviceToken,
        ),
      ),
    );

    revalidatePath("/dashboard/partnership");
    return {
      success: true,
      bevySynced: bevyRes.success,
      bevyError: bevyRes.success ? undefined : bevyRes.error,
    };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to update sponsor positions.") };
  }
}

/**
 * Server helper: Verifies a chapter sponsor share token against system_settings/chapter_sponsors
 * via serviceToken and returns public config without exposing share_token or internal settings.
 */
export async function verifyChapterSponsorShareToken(token: string): Promise<{
  valid: boolean;
  config?: PublicChapterSponsorConfig;
  error?: string;
}> {
  try {
    const cleanToken = token?.trim() ?? "";
    if (!cleanToken) {
      return { valid: false, error: "Missing verification token." };
    }

    const serviceToken = await getFirestoreServiceToken();
    const raw = await getFirestoreDoc("system_settings", "chapter_sponsors", serviceToken);
    const existing = raw as unknown as ChapterSponsorConfig | null;
    if (!existing || !tokensMatch(existing.share_token, cleanToken)) {
      return { valid: false, error: "Invalid or expired sponsor confirmation token." };
    }

    if (existing.enabled === false) {
      return { valid: false, error: "Sponsor confirmations are currently closed." };
    }

    return { valid: true, config: toPublicChapterSponsorConfig(existing) };
  } catch (err) {
    return { valid: false, error: extractApiMessage(err, "Failed to verify sponsor confirmation token.") };
  }
}

/**
 * Gets or initializes chapter-level sponsor configuration (organizer only)
 */
export async function getOrInitChapterSponsorConfigAction(): Promise<{
  success: boolean;
  config?: ChapterSponsorConfig;
  error?: string;
}> {
  try {
    const isAuth = await isAuthorizedExecutiveOrganizerSession();
    if (!isAuth) {
      return { success: false, error: "Unauthorized. Organizer access required." };
    }

    const serviceToken = await getFirestoreServiceToken();
    const raw = await getFirestoreDoc("system_settings", "chapter_sponsors", serviceToken);
    const existing = raw as unknown as ChapterSponsorConfig | null;

    if (existing && existing.share_token) {
      return { success: true, config: existing };
    }

    const initialConfig: ChapterSponsorConfig = {
      enabled: true,
      share_token: generateToken("sps_chp", 16),
      default_tier: "partner",
      allow_company_description: true,
      allow_company_url: true,
      updated_at: new Date().toISOString(),
    };

    await patchFirestoreDoc(
      "system_settings",
      "chapter_sponsors",
      initialConfig as unknown as Record<string, unknown>,
      true,
      serviceToken,
    );

    return { success: true, config: initialConfig };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to load chapter sponsor configuration.") };
  }
}

const VALID_SPONSOR_CATEGORIES = new Set<SponsorCategory>([
  "platinum",
  "gold",
  "silver",
  "bronze",
  "community",
  "partner",
  "media_partner",
]);

function sanitizeSafeHttpUrl(val: unknown, maxLen = 2048): string | undefined {
  if (typeof val !== "string") return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > maxLen) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return undefined;
    return trimmed;
  } catch {
    return undefined;
  }
}

/**
 * Updates chapter-level sponsor configuration (explicitly allowlisted fields only).
 */
export async function updateChapterSponsorConfigAction(
  updates: Partial<ChapterSponsorConfig>,
): Promise<{ success: boolean; config?: ChapterSponsorConfig; error?: string }> {
  try {
    const isAuth = await isAuthorizedExecutiveOrganizerSession();
    if (!isAuth) {
      return { success: false, error: "Unauthorized. Organizer access required." };
    }

    const currentRes = await getOrInitChapterSponsorConfigAction();
    const baseConfig: ChapterSponsorConfig = currentRes.config || {
      enabled: true,
      share_token: generateToken("sps_chp", 16),
      default_tier: "partner",
      allow_company_description: true,
      allow_company_url: true,
    };

    const nextConfig: ChapterSponsorConfig = {
      enabled: typeof updates.enabled === "boolean" ? updates.enabled : baseConfig.enabled,
      share_token: baseConfig.share_token,
      default_tier:
        updates.default_tier && VALID_SPONSOR_CATEGORIES.has(updates.default_tier)
          ? updates.default_tier
          : baseConfig.default_tier,
      allow_company_description:
        typeof updates.allow_company_description === "boolean"
          ? updates.allow_company_description
          : baseConfig.allow_company_description,
      allow_company_url:
        typeof updates.allow_company_url === "boolean" ? updates.allow_company_url : baseConfig.allow_company_url,
      ...(Array.isArray(updates.allowed_tiers)
        ? {
            allowed_tiers: updates.allowed_tiers
              .filter((t): t is string => typeof t === "string" && VALID_SPONSOR_CATEGORIES.has(t as SponsorCategory))
              .slice(0, 10),
          }
        : baseConfig.allowed_tiers
          ? { allowed_tiers: baseConfig.allowed_tiers }
          : {}),
      updated_at: new Date().toISOString(),
    };

    if (updates.brand_guide_url !== undefined) {
      const trimmed = String(updates.brand_guide_url ?? "").trim();
      if (trimmed) {
        const safe = sanitizeSafeHttpUrl(trimmed);
        if (!safe) {
          return { success: false, error: "Brand guide URL must be a valid http(s) URL." };
        }
        nextConfig.brand_guide_url = safe;
      } else {
        nextConfig.brand_guide_url = "";
      }
    } else if (baseConfig.brand_guide_url !== undefined) {
      nextConfig.brand_guide_url = baseConfig.brand_guide_url;
    }

    if (updates.email_header_url !== undefined) {
      const trimmed = String(updates.email_header_url ?? "").trim();
      if (trimmed) {
        const safe = sanitizeSafeHttpUrl(trimmed);
        if (!safe) {
          return { success: false, error: "Email header URL must be a valid http(s) URL." };
        }
        nextConfig.email_header_url = safe;
      } else {
        nextConfig.email_header_url = "";
      }
    } else if (baseConfig.email_header_url !== undefined) {
      nextConfig.email_header_url = baseConfig.email_header_url;
    }

    const serviceToken = await getFirestoreServiceToken();
    await patchFirestoreDoc(
      "system_settings",
      "chapter_sponsors",
      nextConfig as unknown as Record<string, unknown>,
      true,
      serviceToken,
    );
    revalidatePath("/dashboard/partnership");
    return { success: true, config: nextConfig };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to update chapter sponsor configuration.") };
  }
}

/**
 * Regenerates the share token for chapter sponsor confirmation
 */
export async function regenerateChapterSponsorShareTokenAction(): Promise<{
  success: boolean;
  share_token?: string;
  error?: string;
}> {
  try {
    const isAuth = await isAuthorizedExecutiveOrganizerSession();
    if (!isAuth) {
      return { success: false, error: "Unauthorized." };
    }

    const newToken = generateToken("sps_chp", 16);
    const now = new Date().toISOString();

    const serviceToken = await getFirestoreServiceToken();
    await patchFirestoreDoc(
      "system_settings",
      "chapter_sponsors",
      {
        share_token: newToken,
        updated_at: now,
      },
      true,
      serviceToken,
    );

    revalidatePath("/dashboard/partnership");
    return { success: true, share_token: newToken };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to regenerate chapter sponsor share token.") };
  }
}

/**
 * Public: Lookup existing chapter sponsor submission by email (strips phone, address, legal name, and internal notes).
 */
export async function lookupChapterSponsorByEmailAction(
  email: string,
  token: string,
): Promise<{ success: boolean; sponsor?: Partial<FirestoreSponsor> | null; error?: string }> {
  try {
    const cleanEmail = email?.trim().toLowerCase() ?? "";
    if (!cleanEmail || !cleanEmail.includes("@")) {
      return { success: false, error: "Email address is required." };
    }

    const serviceToken = await getFirestoreServiceToken();
    const rawConfig = await getFirestoreDoc("system_settings", "chapter_sponsors", serviceToken);
    const config = rawConfig as unknown as ChapterSponsorConfig | null;
    if (!config || !tokensMatch(config.share_token, token)) {
      return { success: false, error: "Invalid sponsor confirmation link token." };
    }
    if (config.enabled === false) {
      return { success: false, error: "Sponsor confirmations are currently closed." };
    }

    const allSponsors =
      (await queryFirestoreDocs<FirestoreSponsor>("chapter_sponsors", [], undefined, serviceToken)) || [];
    const found = allSponsors.find((s) => (s.contact_email || "").trim().toLowerCase() === cleanEmail);

    if (!found) {
      return { success: true, sponsor: null };
    }

    return {
      success: true,
      sponsor: {
        id: found.id,
        company: found.company,
        url: sanitizeSafeHttpUrl(found.url) ?? "",
        description: found.description ?? "",
        logo: sanitizeSafeHttpUrl(found.logo) ?? "",
        tier: found.tier,
        contact_name: found.contact_name ?? "",
        contact_title: found.contact_title ?? "",
        contact_email: found.contact_email ?? "",
      },
    };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to lookup sponsor profile.") };
  }
}

/**
 * Public: Submit non-event chapter sponsor confirmation
 * Saves directly into `chapter_sponsors` master directory and revalidates live pages.
 */
export async function submitChapterSponsorConfirmationAction(
  token: string,
  data: {
    email: string;
    company_name: string;
    company_legal_name?: string;
    company_address?: string;
    company_url?: string;
    company_description?: string;
    company_logo_url: string;
    contact_name?: string;
    contact_title?: string;
    contact_email?: string;
    contact_phone?: string;
    selected_tier?: SponsorCategory;
  },
): Promise<{ success: boolean; sponsor?: Partial<FirestoreSponsor>; error?: string }> {
  try {
    const serviceToken = await getFirestoreServiceToken();
    const rawConfig = await getFirestoreDoc("system_settings", "chapter_sponsors", serviceToken);
    const config = rawConfig as unknown as ChapterSponsorConfig | null;
    if (!config || !tokensMatch(config.share_token, token)) {
      return { success: false, error: "Invalid sponsor confirmation link token." };
    }

    if (config.enabled === false) {
      return { success: false, error: "Sponsor confirmations are currently closed." };
    }

    const submitterEmail = (data.email || "").trim().toLowerCase();
    if (!submitterEmail || !submitterEmail.includes("@") || submitterEmail.length > 150) {
      return { success: false, error: "A valid email address is required." };
    }

    if (!data.company_name?.trim() || !data.company_logo_url?.trim()) {
      return { success: false, error: "Missing required company name or logo." };
    }

    const safeLogoUrl = sanitizeSafeHttpUrl(data.company_logo_url);
    if (!safeLogoUrl) {
      return { success: false, error: "Company logo URL must be a valid http(s) URL." };
    }

    let safeCompanyUrl = "";
    if (data.company_url?.trim()) {
      const validated = sanitizeSafeHttpUrl(data.company_url);
      if (!validated) {
        return { success: false, error: "Company website URL must be a valid http(s) URL." };
      }
      safeCompanyUrl = validated;
    }

    const companyClean = data.company_name.trim().slice(0, 150);
    const slug = companyClean
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 60);
    if (!slug) {
      return { success: false, error: "Company name must contain alphanumeric characters." };
    }
    const docId = `sps_${slug}`;

    const rawExisting = await getFirestoreDoc("chapter_sponsors", docId, serviceToken);
    const existing = rawExisting as unknown as FirestoreSponsor | null;
    if (existing) {
      const existingEmail = (existing.contact_email || "").trim().toLowerCase();
      if (!existingEmail || existingEmail !== submitterEmail) {
        return {
          success: false,
          error:
            "A partner profile for this company already exists. Please use the registered contact email or contact the GDG Jakarta team to update it.",
        };
      }
    }

    const allowedTiers =
      Array.isArray(config.allowed_tiers) && config.allowed_tiers.length > 0 ? new Set(config.allowed_tiers) : null;
    const requestedTier =
      data.selected_tier &&
      VALID_SPONSOR_CATEGORIES.has(data.selected_tier) &&
      (!allowedTiers || allowedTiers.has(data.selected_tier))
        ? data.selected_tier
        : undefined;
    const safeTier: SponsorCategory = existing
      ? existing.tier
      : requestedTier ||
        (config.default_tier && VALID_SPONSOR_CATEGORIES.has(config.default_tier) ? config.default_tier : "partner");

    const now = new Date().toISOString();
    const sponsorData: FirestoreSponsor = {
      id: docId,
      company: companyClean,
      company_legal_name: (data.company_legal_name?.trim() || existing?.company_legal_name || "").slice(0, 200),
      company_address: (data.company_address?.trim() || existing?.company_address || "").slice(0, 500),
      url: config.allow_company_url === false ? (existing?.url ?? "") : safeCompanyUrl,
      description:
        config.allow_company_description === false
          ? (existing?.description ?? "")
          : (data.company_description?.trim() || "").slice(0, 2000),
      logo: safeLogoUrl,
      tier: safeTier,
      status: existing?.status || "confirmed",
      contact_name: (data.contact_name?.trim() || "").slice(0, 150),
      contact_title: (data.contact_title?.trim() || existing?.contact_title || "").slice(0, 150),
      contact_email: existing
        ? submitterEmail
        : (data.contact_email?.trim() || submitterEmail).toLowerCase().slice(0, 150),
      contact_phone: (data.contact_phone?.trim() || existing?.contact_phone || "").slice(0, 40),
      is_active: existing?.is_active ?? true,
      display_order: existing?.display_order ?? 999,
      bevy_id: existing?.bevy_id || null,
      ...(existing?.notes ? { notes: existing.notes } : {}),
      created_at: existing?.created_at || now,
      updated_at: now,
    };

    const saved = await patchFirestoreDoc(
      "chapter_sponsors",
      docId,
      sponsorData as unknown as Record<string, unknown>,
      true,
      serviceToken,
    );
    if (!saved) {
      return {
        success: false,
        error: "Failed to save your partner confirmation. Please try again or contact the GDG Jakarta team.",
      };
    }

    // Send automated Partner Confirmation Thank You Email (Chapter-wide / Non-event bound)
    const recipientEmail = sponsorData.contact_email || data.email?.trim();
    if (recipientEmail) {
      try {
        const rawTemplateHtml = getDefaultTemplateByKey("partner_confirmation");
        const defaultMeta = EMAIL_TEMPLATES_CONFIG.find((m) => m.key === "partner_confirmation");
        const rawSubject =
          defaultMeta?.subjectDefault || "Thank You for Supporting {{ $('event-params').item.json.eventName }}!";

        const configuredBrandGuideUrl = config.brand_guide_url || "https://gdgjakarta.org/brand-guide";
        const configuredEmailHeaderUrl =
          config.email_header_url ||
          "https://assets.gdgjakarta.org/gdg-jakarta/email-header/gdg-jakarta-emailheaders-1244x388-blue.png";
        const confirmationShareUrl = `https://gdgjakarta.com/partnership/partner-confirmation?token=${encodeURIComponent(token.trim())}`;

        const simData: TemplateSimulatedData = {
          attendee: {
            name: sponsorData.contact_name || sponsorData.company,
            email: recipientEmail,
          },
          event: {
            headerEmailUrl: configuredEmailHeaderUrl,
            eventName: "GDG Jakarta Community",
            eventCtaUrl: "https://gdgjakarta.com",
            eventChecklistItems: [
              "Brand & Logo Assets: Review GDG Jakarta's Logo & Brand Guidelines below to coordinate promotional co-branding.",
              "Agreement & Deliverables Coordination: Our partnership team will reach out regarding your Letter of Agreement (LOA) or MOU and promotional timeline.",
              "Update Anytime: If you need to update your logo or contact details, click the Review Submission link above and use Load My Response.",
            ],
          },
          companyName: sponsorData.company,
          sponsorTier: sponsorData.tier,
          confirmationUrl: confirmationShareUrl,
          brandGuideUrl: configuredBrandGuideUrl,
        };

        const bodyHtml = interpolateTemplateHtml(rawTemplateHtml, simData);
        const subjectEmail = interpolateTemplateSubject(rawSubject, simData);

        const [firstName, ...rest] = (sponsorData.contact_name || sponsorData.company).trim().split(/\s+/);
        const lastName = rest.join(" ") || "-";

        await sendEmailDirectInternal({
          first_name: firstName || "Partner",
          last_name: lastName,
          email: recipientEmail,
          subjectEmail,
          bodyEmail: bodyHtml,
        });
      } catch (emailErr) {
        console.warn("[submitChapterSponsorConfirmationAction] Failed to dispatch thank you email:", emailErr);
      }
    }

    // Revalidate live home page, partnership page, and organizer dashboard
    revalidatePath("/");
    revalidatePath("/partnership");
    revalidatePath("/dashboard/partnership");

    return {
      success: true,
      sponsor: {
        id: sponsorData.id,
        company: sponsorData.company,
        url: sponsorData.url,
        description: sponsorData.description,
        logo: sponsorData.logo,
        tier: sponsorData.tier,
        contact_name: sponsorData.contact_name,
        contact_title: sponsorData.contact_title,
        contact_email: sponsorData.contact_email,
      },
    };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to submit sponsor confirmation.") };
  }
}

/**
 * Public: Fetch merged active sponsors for live public pages (Home & /partnership).
 * Combines Bevy chapter sponsors with approved active Firestore sponsors (e.g., from public confirmation).
 * Strips all contact/address PII and returns only safe public showcase fields.
 */
export async function getLivePublicChapterSponsorsAction(): Promise<BevySponsor[]> {
  try {
    const { getBevyChapterSponsors } = await import("@/lib/bevy/client");
    const { BEVY_CONFIG } = await import("@/config/bevy-config");
    const serviceToken = await getFirestoreServiceToken();

    const [bevySponsors, firestoreDocs] = await Promise.all([
      getBevyChapterSponsors(BEVY_CONFIG.chapterSlug || BEVY_CONFIG.chapterId).catch(() => []),
      queryFirestoreDocs<FirestoreSponsor>("chapter_sponsors", [], undefined, serviceToken).catch(() => []),
    ]);

    const seenCompanies = new Set<string>();
    const results: BevySponsor[] = [];

    // 1. Add active Firestore sponsors first (ensures custom logo/data takes precedence)
    const activeFirestore = firestoreDocs.filter((s) => s.is_active !== false && s.status === "confirmed" && s.logo);
    activeFirestore.sort((a, b) => (a.display_order ?? 999) - (b.display_order ?? 999));

    for (const fs of activeFirestore) {
      const norm = fs.company.trim().toLowerCase();
      if (!seenCompanies.has(norm)) {
        seenCompanies.add(norm);
        results.push({
          id: fs.id,
          company: fs.company,
          url: fs.url || null,
          logo: fs.logo || null,
          tier: fs.tier || "media_partner",
          display_order: fs.display_order ?? 999,
          is_active: true,
          status: fs.status,
          description: fs.description || null,
        } as unknown as BevySponsor);
      }
    }

    // 2. Add Bevy chapter sponsors (strip PII fields as well)
    for (const bs of bevySponsors) {
      if (!bs.company || !bs.logo) continue;
      const norm = bs.company.trim().toLowerCase();
      if (!seenCompanies.has(norm)) {
        seenCompanies.add(norm);
        results.push({
          id: bs.id,
          company: bs.company,
          url: bs.url || null,
          logo: bs.logo || null,
          tier: bs.sponsor_type || "media_partner",
          display_order: 999,
          is_active: true,
          status: "confirmed",
          description: bs.description || null,
        } as unknown as BevySponsor);
      }
    }

    return results;
  } catch (err) {
    console.error("[getLivePublicChapterSponsorsAction] Failed to load public sponsors:", err);
    return [];
  }
}
