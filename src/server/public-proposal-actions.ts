"use server";

import { revalidatePath } from "next/cache";

import { extractApiMessage } from "@/lib/utils";
import type { SponsorProposalSession, SponsorProposalStatus } from "@/types/sponsor";

import { getFirestoreDoc, getFirestoreServiceToken, patchFirestoreDoc } from "./firestore-admin";

const TERMINAL_PROPOSAL_STATUSES = new Set<SponsorProposalStatus>(["confirmed", "declined", "cancelled"]);

function isValidProposalToken(token: string): boolean {
  return token.length > 0 && !token.includes("/") && token !== "." && token !== "..";
}

/**
 * Public: Load proposal session data by token
 */
export async function getProposalByTokenAction(
  token: string,
): Promise<{ success: boolean; proposal?: SponsorProposalSession | null; error?: string }> {
  try {
    const cleanToken = token?.trim() ?? "";
    if (!isValidProposalToken(cleanToken)) {
      return { success: false, error: "Missing proposal token." };
    }

    const serviceToken = await getFirestoreServiceToken();
    const raw = await getFirestoreDoc("sponsor_proposals", cleanToken, serviceToken);
    if (!raw) {
      return { success: false, error: "Proposal not found or invalid link." };
    }

    const proposal = raw as unknown as SponsorProposalSession;
    return { success: true, proposal };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to load proposal.") };
  }
}

/**
 * Public: Submit decision on proposal ("confirmed" to tap in or "declined")
 */
export async function submitProposalDecisionAction(
  token: string,
  decision: "confirmed" | "declined",
  notes?: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanToken = token?.trim() ?? "";
    if (!isValidProposalToken(cleanToken)) {
      return { success: false, error: "Missing proposal token." };
    }

    if (decision !== "confirmed" && decision !== "declined") {
      return { success: false, error: "Invalid proposal decision." };
    }

    const serviceToken = await getFirestoreServiceToken();
    const rawProposal = await getFirestoreDoc("sponsor_proposals", cleanToken, serviceToken);
    if (!rawProposal) {
      return { success: false, error: "Proposal not found." };
    }
    const proposal = rawProposal as unknown as SponsorProposalSession;

    if (TERMINAL_PROPOSAL_STATUSES.has(proposal.status)) {
      return { success: false, error: "A decision has already been recorded for this proposal." };
    }

    const safeNotes = typeof notes === "string" ? notes.trim().slice(0, 2000) : "";
    const now = new Date().toISOString();
    const updatedProposal = await patchFirestoreDoc(
      "sponsor_proposals",
      cleanToken,
      {
        status: decision,
        notes: safeNotes || proposal.notes || "",
        updated_at: now,
      },
      true,
      serviceToken,
    );
    if (!updatedProposal) {
      return { success: false, error: "Failed to record decision." };
    }

    // Also update chapter_sponsors if matching company exists
    const sanitizedCompany = (proposal.company_name || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "_")
      .slice(0, 60);
    if (sanitizedCompany) {
      const sponsorDocId = `sps_${sanitizedCompany}`;
      const existingSponsor = await getFirestoreDoc("chapter_sponsors", sponsorDocId, serviceToken);
      if (existingSponsor) {
        await patchFirestoreDoc(
          "chapter_sponsors",
          sponsorDocId,
          {
            status: decision,
            updated_at: now,
          },
          true,
          serviceToken,
        );
      }
    }

    revalidatePath(`/partnership/proposals/${cleanToken}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to record decision.") };
  }
}
