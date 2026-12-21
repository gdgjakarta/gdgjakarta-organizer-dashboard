"use server";

import { revalidatePath } from "next/cache";

import type { EventDriveWorkspace } from "@/lib/firestore/types";
import {
  buildFallbackDriveNames,
  createEventDriveWorkspace,
  type DriveFolderSummary,
  getEventDriveAccessToken,
  getEventDriveRootFolderId,
  getEventDriveRootFolderUrl,
  isEventDriveServiceAccountConfigured,
  listDriveChildFolders,
  listSampleSiblingTrixNames,
  sanitizeDriveItemName,
} from "@/lib/google-drive/event-workspace";
import { isAuthorizedOrganizerSession } from "@/server/auth-guard";
import { patchFirestoreDoc } from "@/server/firestore-admin";
import { generateGeminiContent } from "@/server/gemini";

export interface ListEventProgramFoldersResult {
  success: boolean;
  configured: boolean;
  folders: DriveFolderSummary[];
  rootUrl: string;
  error?: string;
}

export interface SuggestEventDriveNamesInput {
  programFolderId: string;
  programFolderName?: string;
  eventTitle: string;
  startDate?: string;
}

export interface SuggestEventDriveNamesResult {
  success: boolean;
  folderName: string;
  trixName: string;
  reasoning: string;
  existingFolderCount: number;
  usedAi: boolean;
  error?: string;
}

export interface ProvisionEventDriveWorkspaceInput {
  eventId: string;
  programFolderId: string;
  programFolderName: string;
  folderName: string;
  trixName: string;
}

export interface ProvisionEventDriveWorkspaceResult {
  success: boolean;
  workspace?: EventDriveWorkspace;
  publicShareWarning?: string;
  error?: string;
}

export async function listEventProgramFoldersAction(): Promise<ListEventProgramFoldersResult> {
  const rootUrl = getEventDriveRootFolderUrl();
  const configured = isEventDriveServiceAccountConfigured();

  const authorized = await isAuthorizedOrganizerSession();
  if (!authorized) {
    return {
      success: false,
      configured,
      folders: [],
      rootUrl,
      error: "Unauthorized: Organizer access required.",
    };
  }

  if (!configured) {
    return {
      success: false,
      configured: false,
      folders: [],
      rootUrl,
      error: "Google Drive service account is not configured on the server.",
    };
  }

  try {
    const accessToken = await getEventDriveAccessToken();
    const folders = await listDriveChildFolders(getEventDriveRootFolderId(), accessToken);
    return {
      success: true,
      configured: true,
      folders,
      rootUrl,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to list Google Drive program folders.";
    console.error("[listEventProgramFoldersAction] error:", message);
    return {
      success: false,
      configured: true,
      folders: [],
      rootUrl,
      error: message,
    };
  }
}

export async function suggestEventDriveNamesAction(
  input: SuggestEventDriveNamesInput,
): Promise<SuggestEventDriveNamesResult> {
  const fallback = buildFallbackDriveNames(input.eventTitle, input.startDate);

  const authorized = await isAuthorizedOrganizerSession();
  if (!authorized) {
    return {
      success: false,
      folderName: fallback.folderName,
      trixName: fallback.trixName,
      reasoning: "Unauthorized.",
      existingFolderCount: 0,
      usedAi: false,
      error: "Unauthorized: Organizer access required.",
    };
  }

  let existingFolders: DriveFolderSummary[] = [];
  let sampleTrixNames: string[] = [];

  const programFolderId = String(input.programFolderId ?? "").trim();
  if (programFolderId && isEventDriveServiceAccountConfigured()) {
    try {
      const accessToken = await getEventDriveAccessToken();
      existingFolders = await listDriveChildFolders(programFolderId, accessToken);
      const recentSiblingIds = [...existingFolders]
        .sort((a, b) => (b.modifiedTime ?? "").localeCompare(a.modifiedTime ?? ""))
        .slice(0, 5)
        .map((f) => f.id);
      if (recentSiblingIds.length > 0) {
        sampleTrixNames = await listSampleSiblingTrixNames(recentSiblingIds, accessToken);
      }
    } catch (err) {
      console.warn("[suggestEventDriveNamesAction] Drive listing warning:", err);
    }
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      success: true,
      folderName: fallback.folderName,
      trixName: fallback.trixName,
      reasoning: "Using default naming convention (AI suggestions unavailable).",
      existingFolderCount: existingFolders.length,
      usedAi: false,
    };
  }

  const folderSample = existingFolders.map((f) => f.name).slice(0, 30);
  const prompt = [
    "You are helping Google Developer Group Jakarta organizers name a new event folder and tracking spreadsheet (Trix) inside Google Drive.",
    "Match the exact naming convention used by existing sibling folders and spreadsheets in this program folder.",
    "Avoid duplicate names if a similar folder already exists.",
    "",
    `Program folder: ${input.programFolderName?.trim() || "GDG Jakarta Events"}`,
    `New event title: ${input.eventTitle?.trim() || "GDG Jakarta Event"}`,
    `Event start date: ${input.startDate?.trim() || "Unknown"}`,
    `Existing sibling folders (${existingFolders.length}): ${JSON.stringify(folderSample)}`,
    `Sample existing Trix spreadsheet names: ${JSON.stringify(sampleTrixNames)}`,
    "",
    `Default fallback if no pattern is clear: folderName="${fallback.folderName}", trixName="${fallback.trixName}".`,
    'Return strict JSON with keys: "folderName" (string), "trixName" (string), "reasoning" (short 1-sentence string).',
  ].join("\n");

  const gemini = await generateGeminiContent(apiKey, {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: "application/json",
    },
  });

  if (!gemini.ok) {
    console.warn("[suggestEventDriveNamesAction] Gemini fallback:", gemini.error);
    return {
      success: true,
      folderName: fallback.folderName,
      trixName: fallback.trixName,
      reasoning: "Using default naming convention (AI request fell back).",
      existingFolderCount: existingFolders.length,
      usedAi: false,
    };
  }

  try {
    const parsed = JSON.parse(gemini.text) as {
      folderName?: unknown;
      trixName?: unknown;
      reasoning?: unknown;
    };
    const folderName = sanitizeDriveItemName(
      typeof parsed.folderName === "string" ? parsed.folderName : "",
      fallback.folderName,
    );
    const trixName = sanitizeDriveItemName(
      typeof parsed.trixName === "string" ? parsed.trixName : "",
      `[Trix] ${folderName}`,
    );
    const reasoning =
      typeof parsed.reasoning === "string" && parsed.reasoning.trim()
        ? parsed.reasoning.trim().slice(0, 240)
        : "Matched existing program folder naming convention.";

    return {
      success: true,
      folderName,
      trixName,
      reasoning,
      existingFolderCount: existingFolders.length,
      usedAi: true,
    };
  } catch {
    return {
      success: true,
      folderName: fallback.folderName,
      trixName: fallback.trixName,
      reasoning: "Using default naming convention (could not parse AI response).",
      existingFolderCount: existingFolders.length,
      usedAi: false,
    };
  }
}

export async function provisionEventDriveWorkspaceAction(
  input: ProvisionEventDriveWorkspaceInput,
): Promise<ProvisionEventDriveWorkspaceResult> {
  const authorized = await isAuthorizedOrganizerSession();
  if (!authorized) {
    return {
      success: false,
      error: "Unauthorized: Organizer access required.",
    };
  }

  const cleanEventId = String(input.eventId ?? "").trim();
  const programFolderId = String(input.programFolderId ?? "").trim();
  const programFolderName = sanitizeDriveItemName(input.programFolderName, "Program");
  const folderName = sanitizeDriveItemName(input.folderName, "GDG Jakarta Event");
  const trixName = sanitizeDriveItemName(input.trixName, `[Trix] ${folderName}`);

  if (!cleanEventId) {
    return { success: false, error: "Missing eventId." };
  }
  if (!programFolderId) {
    return { success: false, error: "Please select a Google Drive program folder." };
  }
  if (!isEventDriveServiceAccountConfigured()) {
    return {
      success: false,
      error: "Google Drive service account is not configured on the server.",
    };
  }

  try {
    const { workspace, publicShareWarning } = await createEventDriveWorkspace({
      programFolderId,
      programFolderName,
      folderName,
      trixName,
    });

    const [eventPatched, reportPatched] = await Promise.all([
      patchFirestoreDoc(
        "events",
        cleanEventId,
        {
          photo_album_url: workspace.documentationship_folder_url,
          photo_album_title: "Official Event Photo Album",
          drive_workspace: workspace,
        },
        true,
      ),
      patchFirestoreDoc(
        "event_reports",
        cleanEventId,
        {
          drive_folder_url: workspace.post_event_folder_url,
          drive_folder_name: "Post-Event",
          best_photos_folder_url: workspace.best_photos_folder_url,
          best_photos_folder_name: "Best Photos",
          best_photos: [workspace.best_photos_folder_url],
        },
        true,
      ),
    ]);

    if (!eventPatched || !reportPatched) {
      console.warn("[provisionEventDriveWorkspaceAction] Partial Firestore patch:", {
        eventId: cleanEventId,
        eventPatched,
        reportPatched,
      });
    }

    revalidatePath(`/dashboard/events/${cleanEventId}`);
    revalidatePath("/dashboard/events");

    return {
      success: true,
      workspace,
      ...(publicShareWarning ? { publicShareWarning } : {}),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to provision Google Drive workspace.";
    console.error("[provisionEventDriveWorkspaceAction] error:", message);
    return {
      success: false,
      error: message,
    };
  }
}
