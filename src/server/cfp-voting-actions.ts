"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

import type {
  CfpOrganizerCommentView,
  CfpPublicComment,
  CfpPublicCommentView,
  CfpPublicShowcaseProposal,
  CfpPublicVote,
  CfpSubmission,
  CfpSubmissionIdentity,
  CfpVotingWindowEvaluation,
  EventCfpConfig,
} from "@/lib/cfp/types";
import {
  aggregatePublicVotes,
  buildDefaultEventCfpConfig,
  buildPublicShowcaseFromCfp,
  cfpCommentModerationSchema,
  cfpPublicCommentInputSchema,
  cfpPublicVoteInputSchema,
  isCfpVotingWindowOpen,
  projectOrganizerComment,
  projectPublicComment,
  sanitizePublicCfpConfig,
} from "@/lib/cfp/validation";
import { sanitizePublicEventForClient } from "@/lib/firestore/event-sanitizer";
import type { FirestoreEvent } from "@/lib/firestore/types";
import { getServiceAccountAccessToken, isServiceAccountConfigured } from "@/lib/google-service-account";
import { extractApiMessage } from "@/lib/utils";

import { verifyFirebaseIdToken } from "./auth-actions";
import { getAuthenticatedSessionUser, isAuthorizedExecutiveOrganizerSession } from "./auth-guard";
import {
  deleteFirestoreDoc,
  getFirestoreDoc,
  getFirestoreDocDetailed,
  getFirestoreEventByIdServer,
  getFirestoreServiceToken,
  patchFirestoreDocDetailed,
  queryFirestoreDocs,
} from "./firestore-admin";
import {
  deleteFirestoreDocAsService,
  getFirestoreDocAsService,
  queryFirestoreDocsAsService,
  setFirestoreDocAsService,
} from "./firestore-service";
import { randomBytes } from "node:crypto";

const DATASTORE_SCOPE = "https://www.googleapis.com/auth/datastore";
const MAX_SHOWCASE_QUERY = 200;
const MAX_VOTES_QUERY = 5000;
const MAX_COMMENTS_QUERY = 2000;
const MAX_SUBMISSIONS_QUERY = 1000;
const MAX_COMMENTS_PER_PROPOSAL = 5;
const MAX_COMMENTS_PER_EVENT = 20;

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

export type PublicShowcaseEvent = Omit<
  FirestoreEvent,
  "vouchers" | "speaker_config" | "cfp_config" | "registration_late_invite_token_hash" | "volunteer_config"
>;

function eventIdFilter(eventId: string) {
  return {
    fieldFilter: {
      field: { fieldPath: "event_id" },
      op: "EQUAL",
      value: { stringValue: String(eventId) },
    },
  };
}

function sortShowcaseProposals(proposals: CfpPublicShowcaseProposal[]): CfpPublicShowcaseProposal[] {
  return [...proposals].sort((a, b) => {
    const tA = Date.parse(a.showcased_at || "");
    const tB = Date.parse(b.showcased_at || "");
    const validA = Number.isFinite(tA);
    const validB = Number.isFinite(tB);
    if (validA && validB && tA !== tB) return tA - tB;
    return a.title.localeCompare(b.title);
  });
}

function revalidateVotingPaths(eventId: string | number, includeDirectory = false): void {
  const id = String(eventId);
  revalidatePath(`/dashboard/events/${id}`);
  revalidatePath(`/events/${id}/cfp/vote`);
  if (includeDirectory) {
    revalidatePath(`/events/${id}/cfp`);
    revalidatePath(`/events/${id}`);
    revalidatePath("/cfp");
  }
}

async function readCollectionByEventForServer<T>(
  collectionId: string,
  eventId: string,
  limit = MAX_VOTES_QUERY,
): Promise<{ ok: boolean; data: T[]; unavailable?: boolean }> {
  const id = String(eventId);
  if (!isServiceAccountConfigured()) {
    console.warn(`[CFP Voting] FIREBASE_SERVICE_ACCOUNT_JSON not configured; skipping server read on ${collectionId}.`);
    return { ok: false, data: [], unavailable: true };
  }

  try {
    const token = await getServiceAccountAccessToken(DATASTORE_SCOPE);
    const docs = await queryFirestoreDocsAsService(collectionId, [eventIdFilter(id)], limit, token);
    return { ok: true, data: docs as unknown as T[] };
  } catch (err) {
    console.warn(`[CFP Voting] Service-account read failed for ${collectionId} (event=${id}):`, err);
    return { ok: false, data: [], unavailable: true };
  }
}

async function loadPublishedShowcasedIds(eventId: string): Promise<{ ok: boolean; ids: Set<string> }> {
  const res = await readCollectionByEventForServer<CfpPublicShowcaseProposal>(
    "cfp_public_showcase",
    eventId,
    MAX_SHOWCASE_QUERY,
  );
  if (!res.ok) return { ok: false, ids: new Set<string>() };
  return {
    ok: true,
    ids: new Set(res.data.filter((p) => p.published === true).map((p) => p.id)),
  };
}

// ---------------------------------------------------------------------------
// 1. Public Showcase Read (Zero-PII & Blind-Tally Safe)
// ---------------------------------------------------------------------------

export async function getEventCfpPublicShowcaseAction(eventId: string | number): Promise<{
  success: boolean;
  event?: PublicShowcaseEvent;
  config?: Omit<EventCfpConfig, "late_invite_token_hash">;
  votingWindow?: CfpVotingWindowEvaluation;
  proposals?: CfpPublicShowcaseProposal[];
  myVotedSubmissionId?: string | null;
  myVoteProposalRemoved?: boolean;
  voteCounts?: Record<string, number>;
  totalVotes?: number;
  countsUnavailable?: boolean;
  commentsBySubmission?: Record<string, CfpPublicCommentView[]>;
  commentsUnavailable?: boolean;
  error?: string;
}> {
  try {
    const id = String(eventId).trim();
    if (!id || id.includes("/")) {
      return { success: false, error: "Invalid event ID." };
    }
    const event = await getFirestoreEventByIdServer(id);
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

    const config = event.cfp_config ?? buildDefaultEventCfpConfig(event.title);
    const votingWindow = isCfpVotingWindowOpen(config);
    const safeEvent = sanitizePublicEventForClient(event, { includeVirtualLinks: false });
    const safeConfig = sanitizePublicCfpConfig(config);

    if (!votingWindow.canViewShowcase) {
      return {
        success: true,
        event: safeEvent,
        config: safeConfig,
        votingWindow,
        proposals: [],
        myVotedSubmissionId: null,
        commentsBySubmission: {},
      };
    }

    const [showcaseRes, authUser, commentsRes, votesRes] = await Promise.all([
      readCollectionByEventForServer<CfpPublicShowcaseProposal>("cfp_public_showcase", id, MAX_SHOWCASE_QUERY),
      getAuthenticatedSessionUser(),
      readCollectionByEventForServer<CfpPublicComment>("cfp_public_comments", id, MAX_COMMENTS_QUERY),
      votingWindow.canViewCounts
        ? readCollectionByEventForServer<CfpPublicVote>("cfp_public_votes", id, MAX_VOTES_QUERY)
        : Promise.resolve(null),
    ]);

    let rawProposals = showcaseRes.ok ? showcaseRes.data : [];
    if (!showcaseRes.ok) {
      // Non-team list rules on cfp_public_showcase require constraining published == true alongside event_id.
      rawProposals = await queryFirestoreDocs<CfpPublicShowcaseProposal>(
        "cfp_public_showcase",
        [
          eventIdFilter(id),
          {
            fieldFilter: {
              field: { fieldPath: "published" },
              op: "EQUAL",
              value: { booleanValue: true },
            },
          },
        ],
        MAX_SHOWCASE_QUERY,
      );
    }

    const proposals = sortShowcaseProposals(rawProposals.filter((p) => p.published === true));
    const showcasedIds = new Set(proposals.map((p) => p.id));

    let myVotedSubmissionId: string | null = null;
    const myCommentIds = new Set<string>();
    if (authUser?.id) {
      // Query with caller's auth_token so Firestore cryptographically verifies the JWT
      // instead of trusting the unverified decoded UID from getAuthenticatedSessionUser().
      const [voteDoc, ownComments] = await Promise.all([
        getFirestoreDoc("cfp_public_votes", `${id}_${authUser.id}`),
        commentsRes.ok
          ? queryFirestoreDocs<CfpPublicComment>(
              "cfp_public_comments",
              [
                eventIdFilter(id),
                {
                  fieldFilter: {
                    field: { fieldPath: "author_uid" },
                    op: "EQUAL",
                    value: { stringValue: authUser.id },
                  },
                },
              ],
              200,
            )
          : Promise.resolve([] as CfpPublicComment[]),
      ]);
      if (typeof voteDoc?.submission_id === "string" && voteDoc.submission_id.trim()) {
        myVotedSubmissionId = voteDoc.submission_id;
      }
      for (const own of ownComments) {
        if (own.id) myCommentIds.add(own.id);
      }
    }
    const myVoteProposalRemoved = Boolean(myVotedSubmissionId && !showcasedIds.has(myVotedSubmissionId));

    const commentsBySubmission: Record<string, CfpPublicCommentView[]> = {};
    if (commentsRes.ok) {
      const visibleComments = commentsRes.data
        .filter((c) => c.status === "visible" && showcasedIds.has(c.submission_id))
        .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));

      for (const comment of visibleComments) {
        const view: CfpPublicCommentView = {
          ...projectPublicComment(comment, null),
          is_mine: myCommentIds.has(comment.id),
        };
        const list = Object.hasOwn(commentsBySubmission, comment.submission_id)
          ? commentsBySubmission[comment.submission_id]
          : [];
        list.push(view);
        commentsBySubmission[comment.submission_id] = list;
      }
    }

    const basePayload = {
      success: true,
      event: safeEvent,
      config: safeConfig,
      votingWindow,
      proposals,
      myVotedSubmissionId,
      myVoteProposalRemoved,
      commentsBySubmission,
      commentsUnavailable: !commentsRes.ok,
    };

    // Omit voteCounts, totalVotes, and countsUnavailable entirely during blind tally.
    if (!votingWindow.canViewCounts) {
      return basePayload;
    }

    if (votesRes?.ok) {
      const { counts, totalVotes } = aggregatePublicVotes(votesRes.data, showcasedIds);
      return {
        ...basePayload,
        voteCounts: counts,
        totalVotes,
      };
    }

    return {
      ...basePayload,
      countsUnavailable: true,
    };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to load community voting showcase.") };
  }
}

// ---------------------------------------------------------------------------
// 2. End-User Vote & Comment Writes (ALWAYS User Auth Token — Never Service Account)
// ---------------------------------------------------------------------------

export async function castCfpPublicVoteAction(
  eventId: string | number,
  submissionId: string,
): Promise<{
  success: boolean;
  myVotedSubmissionId?: string;
  voteCounts?: Record<string, number>;
  totalVotes?: number;
  error?: string;
}> {
  const authUser = await getAuthenticatedSessionUser();
  if (!authUser?.id) {
    return { success: false, error: "Please sign in with Google to vote." };
  }

  const parsed = cfpPublicVoteInputSchema.safeParse({
    event_id: String(eventId),
    submission_id: submissionId,
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues.map((i) => i.message).join(", ") };
  }

  try {
    const { event_id: parsedEventId, submission_id: parsedSubmissionId } = parsed.data;
    const event = await getFirestoreEventByIdServer(parsedEventId);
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
    const votingWindow = isCfpVotingWindowOpen(event.cfp_config);
    if (!votingWindow.canVote) {
      return { success: false, error: "Community voting is not currently open for this event." };
    }

    const showcaseDoc = await getFirestoreDoc("cfp_public_showcase", parsedSubmissionId);
    if (showcaseDoc?.published !== true || showcaseDoc.event_id !== parsedEventId) {
      return { success: false, error: "This proposal is not available for voting." };
    }

    const voteId = `${parsedEventId}_${authUser.id}`;
    const existingRes = await getFirestoreDocDetailed("cfp_public_votes", voteId);
    if (!existingRes.ok) {
      return { success: false, error: existingRes.error || "Unable to verify existing vote. Please try again." };
    }

    const now = new Date().toISOString();
    const existingCreatedAt =
      typeof existingRes.data?.created_at === "string" && existingRes.data.created_at.trim()
        ? existingRes.data.created_at
        : now;

    const voteDoc: CfpPublicVote = {
      id: voteId,
      event_id: parsedEventId,
      submission_id: parsedSubmissionId,
      voter_uid: authUser.id,
      created_at: existingCreatedAt,
      updated_at: now,
    };

    const writeRes = await patchFirestoreDocDetailed(
      "cfp_public_votes",
      voteId,
      voteDoc as unknown as Record<string, unknown>,
      false,
    );
    if (!writeRes.ok) {
      return { success: false, error: writeRes.error || "Failed to record your vote." };
    }

    revalidateVotingPaths(parsedEventId);

    if (votingWindow.canViewCounts) {
      const [votesRes, showcasedRes] = await Promise.all([
        readCollectionByEventForServer<CfpPublicVote>("cfp_public_votes", parsedEventId, MAX_VOTES_QUERY),
        loadPublishedShowcasedIds(parsedEventId),
      ]);
      if (votesRes.ok && showcasedRes.ok) {
        const { counts, totalVotes } = aggregatePublicVotes(votesRes.data, showcasedRes.ids);
        return { success: true, myVotedSubmissionId: parsedSubmissionId, voteCounts: counts, totalVotes };
      }
    }

    return { success: true, myVotedSubmissionId: parsedSubmissionId };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to record your vote.") };
  }
}

export async function removeCfpPublicVoteAction(eventId: string | number): Promise<{
  success: boolean;
  myVotedSubmissionId?: null;
  voteCounts?: Record<string, number>;
  totalVotes?: number;
  error?: string;
}> {
  const authUser = await getAuthenticatedSessionUser();
  if (!authUser?.id) {
    return { success: false, error: "Please sign in with Google to manage your vote." };
  }

  try {
    const id = String(eventId).trim();
    if (!id || id.includes("/")) {
      return { success: false, error: "Invalid event ID." };
    }
    const event = await getFirestoreEventByIdServer(id);
    const votingWindow = isCfpVotingWindowOpen(event?.cfp_config);
    if (!votingWindow.canVote) {
      return { success: false, error: "Community voting is not currently open for this event." };
    }

    const deleted = await deleteFirestoreDoc("cfp_public_votes", `${id}_${authUser.id}`);
    if (!deleted) {
      return { success: false, error: "Failed to remove your vote." };
    }

    revalidateVotingPaths(id);

    if (votingWindow.canViewCounts) {
      const [votesRes, showcasedRes] = await Promise.all([
        readCollectionByEventForServer<CfpPublicVote>("cfp_public_votes", id, MAX_VOTES_QUERY),
        loadPublishedShowcasedIds(id),
      ]);
      if (votesRes.ok && showcasedRes.ok) {
        const { counts, totalVotes } = aggregatePublicVotes(votesRes.data, showcasedRes.ids);
        return { success: true, myVotedSubmissionId: null, voteCounts: counts, totalVotes };
      }
    }

    return { success: true, myVotedSubmissionId: null };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to remove your vote.") };
  }
}

export async function createCfpPublicCommentAction(input: {
  event_id: string;
  submission_id: string;
  body: string;
}): Promise<{ success: boolean; comment?: CfpPublicCommentView; error?: string }> {
  const identity = await getVerifiedSessionIdentity();
  if (!identity) {
    return { success: false, error: "Please sign in with Google to share feedback." };
  }
  if (!identity.emailVerified) {
    return { success: false, error: "Please verify your email address before sharing feedback." };
  }

  const parsed = cfpPublicCommentInputSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues.map((i) => i.message).join(", ") };
  }

  try {
    const { event_id: eventId, submission_id: submissionId, body } = parsed.data;
    const event = await getFirestoreEventByIdServer(eventId);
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
    const votingWindow = isCfpVotingWindowOpen(event.cfp_config);
    if (!votingWindow.canComment) {
      return { success: false, error: "Feedback comments are not currently open for this event." };
    }

    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const showcaseDoc = await getFirestoreDoc("cfp_public_showcase", submissionId, serviceToken);
    if (showcaseDoc?.published !== true || showcaseDoc.event_id !== eventId) {
      return { success: false, error: "This proposal is not available for feedback." };
    }

    // Filter by both event_id and author_uid so comments on other events cannot push past the 200-doc limit and bypass the per-event cap.
    const authorFilter = {
      fieldFilter: {
        field: { fieldPath: "author_uid" },
        op: "EQUAL",
        value: { stringValue: identity.uid },
      },
    };
    const quotaFilters = [eventIdFilter(eventId), authorFilter];
    const existingMine = serviceToken
      ? ((await queryFirestoreDocsAsService(
          "cfp_public_comments",
          quotaFilters,
          200,
          serviceToken,
        )) as unknown as CfpPublicComment[])
      : await queryFirestoreDocs<CfpPublicComment>("cfp_public_comments", quotaFilters, 200);

    const sameEventComments = existingMine.filter((c) => c.event_id === eventId);
    const sameProposalCount = sameEventComments.filter((c) => c.submission_id === submissionId).length;
    if (sameProposalCount >= MAX_COMMENTS_PER_PROPOSAL) {
      return {
        success: false,
        error: `You have reached the limit of ${MAX_COMMENTS_PER_PROPOSAL} feedback comments for this proposal.`,
      };
    }
    if (sameEventComments.length >= MAX_COMMENTS_PER_EVENT) {
      return {
        success: false,
        error: `You have reached the limit of ${MAX_COMMENTS_PER_EVENT} feedback comments for this event.`,
      };
    }

    const commentId = `cfpcmt_${randomBytes(12).toString("hex")}`;
    const now = new Date().toISOString();
    const commentDoc: CfpPublicComment = {
      id: commentId,
      event_id: eventId,
      submission_id: submissionId,
      author_uid: identity.uid,
      display_label: "Community Member",
      body,
      status: "visible",
      moderated_at: null,
      moderated_by_id: null,
      moderation_reason: null,
      created_at: now,
      updated_at: now,
    };

    const writeRes = await patchFirestoreDocDetailed(
      "cfp_public_comments",
      commentId,
      commentDoc as unknown as Record<string, unknown>,
      false,
      serviceToken,
    );
    if (!writeRes.ok) {
      return { success: false, error: writeRes.error || "Failed to post your feedback comment." };
    }

    revalidateVotingPaths(eventId);
    return { success: true, comment: projectPublicComment(commentDoc, identity.uid) };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to post your feedback comment.") };
  }
}

export async function deleteOwnCfpPublicCommentAction(
  commentId: string,
): Promise<{ success: boolean; error?: string }> {
  const authUser = await getAuthenticatedSessionUser();
  if (!authUser?.id) {
    return { success: false, error: "Authentication required." };
  }

  const trimmedId = commentId.trim();
  if (!trimmedId || trimmedId.includes("/")) {
    return { success: false, error: "Invalid comment ID." };
  }

  try {
    const existingRes = await getFirestoreDocDetailed("cfp_public_comments", trimmedId);
    if (!existingRes.ok) {
      return { success: false, error: existingRes.error || "Unable to verify comment ownership. Please try again." };
    }
    const existing = existingRes.data as unknown as CfpPublicComment | null;
    if (!existing) {
      return { success: true };
    }
    if (existing.author_uid !== authUser.id) {
      return { success: false, error: "Unauthorized: You can only delete your own comment." };
    }

    const deleted = await deleteFirestoreDoc("cfp_public_comments", trimmedId);
    if (!deleted) {
      return { success: false, error: "Failed to delete comment." };
    }

    revalidateVotingPaths(existing.event_id);
    return { success: true };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to delete comment.") };
  }
}

// ---------------------------------------------------------------------------
// 3. Executive Organizer Showcase, Dashboard & Moderation Actions
// ---------------------------------------------------------------------------

export async function setCfpProposalsShowcaseAction(
  eventId: string | number,
  submissionIds: string[],
  showcase: boolean,
): Promise<{ success: boolean; updatedCount?: number; skippedCount?: number; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer privileges required." };
  }

  const uniqueIds = Array.from(new Set(submissionIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) {
    return { success: false, error: "Select at least one proposal." };
  }

  try {
    const id = String(eventId);
    const filter = [eventIdFilter(id)];
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const [subs, identities, existingShowcase] = await Promise.all([
      queryFirestoreDocs<CfpSubmission>("cfp_submissions", filter, MAX_SUBMISSIONS_QUERY, serviceToken),
      showcase
        ? queryFirestoreDocs<CfpSubmissionIdentity>(
            "cfp_submission_identities",
            filter,
            MAX_SUBMISSIONS_QUERY,
            serviceToken,
          )
        : Promise.resolve([] as CfpSubmissionIdentity[]),
      showcase
        ? queryFirestoreDocs<CfpPublicShowcaseProposal>("cfp_public_showcase", filter, MAX_SHOWCASE_QUERY, serviceToken)
        : Promise.resolve([] as CfpPublicShowcaseProposal[]),
    ]);

    const subMap = new Map(subs.map((s) => [s.id, s]));
    const identityMap = new Map(identities.map((doc) => [doc.id, doc]));
    const existingShowcaseMap = new Map(existingShowcase.map((doc) => [doc.id, doc]));
    const now = new Date().toISOString();

    let updatedCount = 0;
    let skippedCount = 0;
    let firstWriteError: string | undefined;

    for (const subId of uniqueIds) {
      const submission = subMap.get(subId);
      if (!submission) {
        skippedCount += 1;
        continue;
      }

      if (showcase) {
        const identity = identityMap.get(subId);
        if (submission.status === "withdrawn" || !identity) {
          skippedCount += 1;
          continue;
        }
        const preservedShowcasedAt = existingShowcaseMap.get(subId)?.showcased_at || submission.showcased_at || now;
        const showcaseDoc = buildPublicShowcaseFromCfp({
          submission: { ...submission, showcased_at: preservedShowcasedAt },
          identity,
          nowIso: now,
        });
        const showcaseRes = await patchFirestoreDocDetailed(
          "cfp_public_showcase",
          subId,
          showcaseDoc as unknown as Record<string, unknown>,
          false,
          serviceToken,
        );
        if (!showcaseRes.ok) {
          skippedCount += 1;
          firstWriteError ??= showcaseRes.error || "Failed to publish showcase proposal.";
          continue;
        }
        const subRes = await patchFirestoreDocDetailed(
          "cfp_submissions",
          subId,
          {
            showcase_for_voting: true,
            showcased_at: preservedShowcasedAt,
            updated_at: now,
          },
          true,
          serviceToken,
        );
        if (!subRes.ok) {
          firstWriteError ??= subRes.error || "Failed to update submission showcase flag.";
          skippedCount += 1;
          continue;
        }
        updatedCount += 1;
      } else {
        const deleted = await deleteFirestoreDoc("cfp_public_showcase", subId, serviceToken);
        if (!deleted) {
          skippedCount += 1;
          firstWriteError ??= "Failed to remove proposal from public showcase.";
          continue;
        }
        const subRes = await patchFirestoreDocDetailed(
          "cfp_submissions",
          subId,
          {
            showcase_for_voting: false,
            showcased_at: null,
            updated_at: now,
          },
          true,
          serviceToken,
        );
        if (!subRes.ok) {
          skippedCount += 1;
          firstWriteError ??= subRes.error || "Failed to clear submission showcase flag.";
          continue;
        }
        updatedCount += 1;
      }
    }

    revalidateVotingPaths(id, true);

    if (updatedCount === 0 && firstWriteError) {
      return { success: false, updatedCount, skippedCount, error: firstWriteError };
    }

    return { success: true, updatedCount, skippedCount };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to update showcase status.") };
  }
}

export async function syncCfpShowcaseSnapshotsAction(
  eventId: string | number,
): Promise<{ success: boolean; syncedCount?: number; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer privileges required." };
  }

  try {
    const id = String(eventId).trim();
    if (!id || id.includes("/")) {
      return { success: false, error: "Invalid event ID." };
    }
    const filter = [eventIdFilter(id)];
    const serviceToken = isServiceAccountConfigured() ? await getFirestoreServiceToken() : undefined;
    const [subs, identities, existingShowcase] = await Promise.all([
      queryFirestoreDocs<CfpSubmission>("cfp_submissions", filter, MAX_SUBMISSIONS_QUERY, serviceToken),
      queryFirestoreDocs<CfpSubmissionIdentity>(
        "cfp_submission_identities",
        filter,
        MAX_SUBMISSIONS_QUERY,
        serviceToken,
      ),
      queryFirestoreDocs<CfpPublicShowcaseProposal>("cfp_public_showcase", filter, MAX_SHOWCASE_QUERY, serviceToken),
    ]);

    const identityMap = new Map(identities.map((doc) => [doc.id, doc]));
    const existingShowcaseMap = new Map(existingShowcase.map((doc) => [doc.id, doc]));
    const intendedActiveIds = new Set<string>();
    const now = new Date().toISOString();
    let syncedCount = 0;

    for (const sub of subs) {
      if (sub.showcase_for_voting !== true || sub.status === "withdrawn") continue;
      // Record intent before identity lookup/patching so a transient failure never deletes a live snapshot.
      intendedActiveIds.add(sub.id);
      const identity = identityMap.get(sub.id);
      if (!identity) continue;

      const preservedShowcasedAt = existingShowcaseMap.get(sub.id)?.showcased_at || sub.showcased_at || now;
      const showcaseDoc = buildPublicShowcaseFromCfp({
        submission: { ...sub, showcased_at: preservedShowcasedAt },
        identity,
        nowIso: now,
      });
      const res = await patchFirestoreDocDetailed(
        "cfp_public_showcase",
        sub.id,
        showcaseDoc as unknown as Record<string, unknown>,
        false,
        serviceToken,
      );
      if (res.ok) {
        syncedCount += 1;
      }
    }

    // Skip orphan cleanup if submission read may have failed (empty) or been truncated at the query limit.
    if (subs.length > 0 && subs.length < MAX_SUBMISSIONS_QUERY) {
      const orphanDeletes = existingShowcase
        .filter((doc) => !intendedActiveIds.has(doc.id))
        .map((doc) => deleteFirestoreDoc("cfp_public_showcase", doc.id, serviceToken));
      await Promise.all(orphanDeletes);
    }

    revalidateVotingPaths(id, true);
    return { success: true, syncedCount };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to sync showcase snapshots.") };
  }
}

export async function getEventCfpVotingDashboardAction(eventId: string | number): Promise<{
  success: boolean;
  showcasedProposals?: CfpPublicShowcaseProposal[];
  proposalMeta?: Record<string, { status: string; avg_score: number; review_count: number }>;
  voteCounts?: Record<string, number>;
  totalVotes?: number;
  comments?: CfpOrganizerCommentView[];
  error?: string;
}> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer privileges required." };
  }
  if (!isServiceAccountConfigured()) {
    return {
      success: false,
      error: "FIREBASE_SERVICE_ACCOUNT_JSON is required to load anonymous vote tallies and feedback comments.",
    };
  }

  try {
    const id = String(eventId).trim();
    if (!id || id.includes("/")) {
      return { success: false, error: "Invalid event ID." };
    }
    const filter = [eventIdFilter(id)];
    const serviceToken = await getServiceAccountAccessToken(DATASTORE_SCOPE);
    const [showcaseDocs, voteDocs, commentDocs, subs] = await Promise.all([
      queryFirestoreDocs<CfpPublicShowcaseProposal>("cfp_public_showcase", filter, MAX_SHOWCASE_QUERY, serviceToken),
      queryFirestoreDocsAsService("cfp_public_votes", filter, MAX_VOTES_QUERY, serviceToken),
      queryFirestoreDocsAsService("cfp_public_comments", filter, MAX_COMMENTS_QUERY, serviceToken),
      queryFirestoreDocs<CfpSubmission>("cfp_submissions", filter, MAX_SUBMISSIONS_QUERY, serviceToken),
    ]);

    const votes = voteDocs as unknown as CfpPublicVote[];
    const rawComments = commentDocs as unknown as CfpPublicComment[];

    const showcasedProposals = sortShowcaseProposals(showcaseDocs.filter((p) => p.published === true));
    const showcasedIds = new Set(showcasedProposals.map((p) => p.id));
    const { counts: voteCounts, totalVotes } = aggregatePublicVotes(votes, showcasedIds);

    const proposalMeta: Record<string, { status: string; avg_score: number; review_count: number }> = {};
    for (const sub of subs) {
      if (!sub.id || sub.id === "__proto__" || sub.id === "constructor" || sub.id === "prototype") continue;
      proposalMeta[sub.id] = {
        status: sub.status,
        avg_score: typeof sub.avg_score === "number" ? sub.avg_score : 0,
        review_count: typeof sub.review_count === "number" ? sub.review_count : 0,
      };
    }

    const comments = rawComments
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .map((c) => projectOrganizerComment(c));

    return {
      success: true,
      showcasedProposals,
      proposalMeta,
      voteCounts,
      totalVotes,
      comments,
    };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to load public voting dashboard.") };
  }
}

export async function moderateCfpPublicCommentAction(
  commentId: string,
  input: { status: "visible" | "hidden"; moderation_reason?: string | null },
): Promise<{ success: boolean; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer privileges required." };
  }
  if (!isServiceAccountConfigured()) {
    return { success: false, error: "FIREBASE_SERVICE_ACCOUNT_JSON is required to moderate feedback comments." };
  }

  const trimmedId = commentId.trim();
  if (!trimmedId || trimmedId.includes("/")) {
    return { success: false, error: "Invalid comment ID." };
  }

  const parsed = cfpCommentModerationSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues.map((i) => i.message).join(", ") };
  }

  try {
    const [serviceToken, authUser] = await Promise.all([
      getServiceAccountAccessToken(DATASTORE_SCOPE),
      getAuthenticatedSessionUser(),
    ]);
    const existing = (await getFirestoreDocAsService(
      "cfp_public_comments",
      trimmedId,
      serviceToken,
    )) as unknown as CfpPublicComment | null;
    if (!existing) {
      return { success: false, error: "Comment not found." };
    }

    const now = new Date().toISOString();
    const updated: CfpPublicComment = {
      ...existing,
      id: existing.id || trimmedId,
      status: parsed.data.status,
      moderated_at: now,
      moderated_by_id: authUser?.id || null,
      moderation_reason: parsed.data.moderation_reason || null,
      updated_at: now,
    };
    await setFirestoreDocAsService(
      "cfp_public_comments",
      trimmedId,
      updated as unknown as Record<string, unknown>,
      serviceToken,
    );

    revalidateVotingPaths(existing.event_id);
    return { success: true };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to moderate comment.") };
  }
}

export async function deleteCfpPublicCommentAction(commentId: string): Promise<{ success: boolean; error?: string }> {
  if (!(await isAuthorizedExecutiveOrganizerSession())) {
    return { success: false, error: "Unauthorized: Executive Organizer privileges required." };
  }
  if (!isServiceAccountConfigured()) {
    return { success: false, error: "FIREBASE_SERVICE_ACCOUNT_JSON is required to delete feedback comments." };
  }

  const trimmedId = commentId.trim();
  if (!trimmedId || trimmedId.includes("/")) {
    return { success: false, error: "Invalid comment ID." };
  }

  try {
    const serviceToken = await getServiceAccountAccessToken(DATASTORE_SCOPE);
    const existing = (await getFirestoreDocAsService(
      "cfp_public_comments",
      trimmedId,
      serviceToken,
    )) as unknown as CfpPublicComment | null;
    if (!existing) {
      return { success: true };
    }

    await deleteFirestoreDocAsService("cfp_public_comments", trimmedId, serviceToken);
    revalidateVotingPaths(existing.event_id);
    return { success: true };
  } catch (err) {
    return { success: false, error: extractApiMessage(err, "Failed to delete comment.") };
  }
}
