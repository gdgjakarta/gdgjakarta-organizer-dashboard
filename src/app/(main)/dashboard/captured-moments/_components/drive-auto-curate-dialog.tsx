"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { AlertCircle, Check, FolderOpen, HardDrive, Images, Loader2, Sparkles, UploadCloud } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import type { CapturedMomentPhoto } from "@/lib/content/types";
import {
  type DriveImageFile,
  fetchDriveImageBlob,
  listDriveFolderImages,
  resizeImageBlobToJpeg,
} from "@/lib/google-drive/drive-images";
import { pickDriveFolder, pickDriveImageFiles } from "@/lib/google-drive/picker";
import { extractDriveFolderId, requestDriveAccessToken } from "@/lib/google-drive/venue-tickets";
import type { MediaItem } from "@/lib/r2/types";
import { cn } from "@/lib/utils";
import { type CuratedMomentRecommendation, curateCapturedMomentsAction } from "@/server/captured-moments-ai-actions";
import { useAuthStore } from "@/stores/auth/auth-provider";

const R2_PREFIX = "community-dashboard/captured-moments";
const MAX_SCAN_CANDIDATES = 24;

interface ScannedCandidate {
  file: DriveImageFile;
  previewUrl: string;
  thumbBase64: string;
  width: number;
  height: number;
  ai?: CuratedMomentRecommendation;
  title: string;
  caption: string;
}

interface DriveAutoCurateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  remainingSlots: number;
  onImportPhotos: (photos: CapturedMomentPhoto[]) => void;
}

function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function cleanTitleFromFilename(name: string) {
  return name
    .replace(/\.[^/.]+$/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function DriveAutoCurateDialog({
  open,
  onOpenChange,
  remainingSlots,
  onImportPhotos,
}: DriveAutoCurateDialogProps) {
  const userEmail = useAuthStore((s) => s.user?.email);

  const [folderInput, setFolderInput] = useState("");
  const [eventName, setEventName] = useState("");
  const [focusPrompt, setFocusPrompt] = useState("");
  const [targetCount, setTargetCount] = useState(Math.min(8, Math.max(1, remainingSlots)));

  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [stage, setStage] = useState<"setup" | "curating" | "review" | "importing">("setup");
  const [statusMessage, setStatusMessage] = useState("");
  const [progress, setProgress] = useState(0);
  const [privateFolderHint, setPrivateFolderHint] = useState<string | null>(null);
  const [subfolderNote, setSubfolderNote] = useState<string | null>(null);

  const [candidates, setCandidates] = useState<ScannedCandidate[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const previewUrlsRef = useRef<string[]>([]);

  const revokePreviews = useCallback(() => {
    for (const url of previewUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    previewUrlsRef.current = [];
  }, []);

  useEffect(() => {
    if (!open) {
      revokePreviews();
      setStage("setup");
      setStatusMessage("");
      setProgress(0);
      setPrivateFolderHint(null);
      setSubfolderNote(null);
      setCandidates([]);
      setSelectedIds(new Set());
    } else {
      setTargetCount((prev) => Math.min(Math.max(1, prev), Math.max(1, Math.min(20, remainingSlots))));
    }
  }, [open, remainingSlots, revokePreviews]);

  const ensureDriveToken = async (): Promise<string> => {
    if (accessToken) return accessToken;
    const token = await requestDriveAccessToken(userEmail);
    setAccessToken(token);
    return token;
  };

  const handleBrowseFolder = async () => {
    try {
      const token = await ensureDriveToken();
      const picked = await pickDriveFolder({
        accessToken: token,
        title: "Select Event Photo Folder in Google Drive",
      });
      if (!picked) return;
      setFolderInput(picked.url);
      if (!eventName.trim() && picked.name) {
        setEventName(picked.name);
      }
      setPrivateFolderHint(null);
    } catch (err) {
      toast.error("Could not open Google Drive folder picker", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    }
  };

  const runCurationOnFiles = async (files: DriveImageFile[], token: string | null) => {
    const batch = files.slice(0, MAX_SCAN_CANDIDATES);
    if (batch.length === 0) {
      setStage("setup");
      return;
    }

    revokePreviews();
    setStage("curating");
    setProgress(5);
    setStatusMessage(`Preparing ${batch.length} photo thumbnails for Gemini AI...`);

    const prepared: ScannedCandidate[] = [];
    for (let i = 0; i < batch.length; i++) {
      const file = batch[i];
      setStatusMessage(`Loading thumbnail ${i + 1} of ${batch.length}: ${file.name}`);
      setProgress(5 + Math.round(((i + 1) / batch.length) * 55));

      try {
        const rawBlob = await fetchDriveImageBlob(file.id, token);
        const resized = await resizeImageBlobToJpeg(rawBlob, 512, 0.72);
        const previewUrl = URL.createObjectURL(resized.blob);
        previewUrlsRef.current.push(previewUrl);

        prepared.push({
          file,
          previewUrl,
          thumbBase64: resized.base64,
          width: resized.width,
          height: resized.height,
          title: cleanTitleFromFilename(file.name) || "Community Moment",
          caption: "",
        });
      } catch (err) {
        console.warn("[DriveAutoCurate] skipped unreadable image:", file.name, err);
      }
    }

    if (prepared.length === 0) {
      setStage("setup");
      setPrivateFolderHint(
        "Could not read image data from those Drive files. Use 'Pick Photos in Google Picker' so Google grants access to the selected images.",
      );
      return;
    }

    setProgress(70);
    setStatusMessage(`Analyzing ${prepared.length} photos with Gemini 3.5 Flash Lite...`);

    const aiRes = await curateCapturedMomentsAction({
      candidates: prepared.map((c) => ({
        id: c.file.id,
        name: c.file.name,
        base64: c.thumbBase64,
        width: c.width,
        height: c.height,
      })),
      targetCount: Math.min(targetCount, remainingSlots, prepared.length),
      eventName: eventName.trim() || undefined,
      focusPrompt: focusPrompt.trim() || undefined,
    });

    if (!aiRes.success || !aiRes.recommendations) {
      toast.error("AI auto-curation failed", {
        description: aiRes.error ?? "You can still select photos manually below.",
      });
      setCandidates(prepared);
      setSelectedIds(new Set(prepared.slice(0, Math.min(targetCount, remainingSlots)).map((c) => c.file.id)));
      setStage("review");
      setProgress(100);
      return;
    }

    const recMap = new Map(aiRes.recommendations.map((r) => [r.id, r]));
    const enriched = prepared
      .map((c) => {
        const rec = recMap.get(c.file.id);
        return rec
          ? {
              ...c,
              ai: rec,
              title: rec.title || c.title,
              caption: rec.caption || c.caption,
            }
          : c;
      })
      .sort((a, b) => {
        if (a.ai && !b.ai) return -1;
        if (!a.ai && b.ai) return 1;
        if (a.ai && b.ai) return b.ai.score - a.ai.score;
        return 0;
      });

    setCandidates(enriched);
    setSelectedIds(new Set(aiRes.recommendations.map((r) => r.id)));
    setProgress(100);
    setStage("review");
  };

  const handleScanFolderAndCurate = async () => {
    const folderId = extractDriveFolderId(folderInput);
    if (!folderId) {
      toast.error("Please paste a valid Google Drive folder URL or ID, or browse for one.");
      return;
    }

    setPrivateFolderHint(null);
    setSubfolderNote(null);
    setStage("curating");
    setProgress(2);
    setStatusMessage("Scanning Google Drive folder for images...");

    try {
      const { files, usedSubfolderName } = await listDriveFolderImages(folderId, {
        accessToken,
        maxFiles: MAX_SCAN_CANDIDATES,
      });

      if (usedSubfolderName) {
        setSubfolderNote(`Auto-detected "${usedSubfolderName}" subfolder.`);
      }

      if (files.length === 0) {
        setStage("setup");
        setPrivateFolderHint(
          "No accessible images were listed in this folder. For private folders under Google's drive.file permission, click 'Select Photos in Picker' to open this folder and pick the photos directly (Cmd+A works!).",
        );
        return;
      }

      await runCurationOnFiles(files, accessToken);
    } catch (err) {
      setStage("setup");
      setPrivateFolderHint(
        err instanceof Error
          ? `${err.message} — If this folder is private, use 'Select Photos in Picker' below.`
          : "Could not list folder directly. Use 'Select Photos in Picker' below.",
      );
    }
  };

  const handlePickPhotosDirectly = async () => {
    try {
      const token = await ensureDriveToken();
      const folderId = extractDriveFolderId(folderInput) ?? undefined;
      const picked = await pickDriveImageFiles({
        accessToken: token,
        parentFolderId: folderId,
        title: "Select Photos to Auto-Curate (Cmd+A to select all)",
      });
      if (!picked || picked.length === 0) return;

      setPrivateFolderHint(null);
      setSubfolderNote(null);
      await runCurationOnFiles(
        picked.map((p) => ({
          id: p.id,
          name: p.name,
          mimeType: p.mimeType,
          webViewLink: p.webViewLink,
        })),
        token,
      );
    } catch (err) {
      toast.error("Could not open Google Drive photo picker", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        if (next.size >= remainingSlots) {
          toast.warning(`You can import at most ${remainingSlots} more photo(s).`);
          return prev;
        }
        next.add(id);
      }
      return next;
    });
  };

  const updateCandidateCopy = (id: string, patch: { title?: string; caption?: string }) => {
    setCandidates((prev) => prev.map((c) => (c.file.id === id ? { ...c, ...patch } : c)));
  };

  const handleImportSelectedToR2 = async () => {
    const chosen = candidates.filter((c) => selectedIds.has(c.file.id)).slice(0, remainingSlots);
    if (chosen.length === 0) return;

    setStage("importing");
    setProgress(5);
    const importedPhotos: CapturedMomentPhoto[] = [];

    for (let i = 0; i < chosen.length; i++) {
      const item = chosen[i];
      setStatusMessage(`Optimizing & uploading ${i + 1} of ${chosen.length} to Cloudflare R2...`);
      setProgress(5 + Math.round(((i + 1) / chosen.length) * 90));

      try {
        const rawBlob = await fetchDriveImageBlob(item.file.id, accessToken);
        const optimized = await resizeImageBlobToJpeg(rawBlob, 1600, 0.85);
        const safeName = `${item.file.name.replace(/\.[^/.]+$/, "")}.jpg`;
        const uploadFile = new File([optimized.blob], safeName, { type: "image/jpeg" });

        const formData = new FormData();
        formData.append("prefix", R2_PREFIX);
        formData.append("file", uploadFile);

        const res = await fetch("/api/media/upload", {
          method: "POST",
          body: formData,
        });
        const data = (await res.json()) as { success?: boolean; items?: MediaItem[]; error?: string };

        if (!res.ok || !data.success || !data.items?.[0]) {
          throw new Error(data.error || `Failed to upload ${item.file.name}`);
        }

        const uploaded = data.items[0];
        importedPhotos.push({
          id: makeId("moment"),
          title: item.title.trim() || "Community Moment",
          caption: item.caption.trim(),
          eventName: eventName.trim(),
          imageUrl: uploaded.url,
          storageKey: uploaded.key,
        });
      } catch (err) {
        console.error("[DriveAutoCurate] R2 upload failed:", item.file.name, err);
        toast.error(`Skipped ${item.file.name}`, {
          description: err instanceof Error ? err.message : "Upload failed.",
        });
      }
    }

    if (importedPhotos.length > 0) {
      onImportPhotos(importedPhotos);
      toast.success(`Imported ${importedPhotos.length} AI-curated photo${importedPhotos.length > 1 ? "s" : ""} to R2`, {
        description: "Remember to save your changes to publish on the live homepage.",
      });
      onOpenChange(false);
    } else {
      setStage("review");
      toast.error("No photos could be uploaded to R2.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => stage !== "importing" && onOpenChange(next)}>
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            Auto-Curate Photos from Google Drive
          </DialogTitle>
          <DialogDescription>
            Scan a Google Drive folder (or pick photos directly), let Gemini 3.5 Flash Lite select the sharpest 4:3
            community moments with titles and captions, and upload your picks to Cloudflare R2.
          </DialogDescription>
        </DialogHeader>

        {/* SETUP STAGE */}
        {stage === "setup" && (
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto py-2">
            <div className="space-y-1.5">
              <Label htmlFor="drive-folder-url">Google Drive Folder URL or ID</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="drive-folder-url"
                  value={folderInput}
                  onChange={(e) => {
                    setFolderInput(e.target.value);
                    setPrivateFolderHint(null);
                  }}
                  placeholder="https://drive.google.com/drive/folders/..."
                />
                <Button type="button" variant="outline" onClick={handleBrowseFolder} className="shrink-0">
                  <FolderOpen className="mr-2 size-4" />
                  Browse Folder
                </Button>
              </div>
              <p className="text-muted-foreground text-xs">
                Works directly on shared (&ldquo;Anyone with the link&rdquo;) folders and auto-detects a{" "}
                <code>Best Photos</code> subfolder. For private folders, use <strong>Select Photos in Picker</strong>{" "}
                below.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="drive-event-name">Event Tag (optional)</Label>
                <Input
                  id="drive-event-name"
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  placeholder="e.g. DevFest Jakarta 2025"
                  maxLength={120}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="drive-target-count">Photos to Curate</Label>
                <Input
                  id="drive-target-count"
                  type="number"
                  min={1}
                  max={Math.max(1, Math.min(20, remainingSlots))}
                  value={targetCount}
                  onChange={(e) => setTargetCount(Number(e.target.value) || 6)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="drive-focus-prompt">Curation Focus (optional)</Label>
              <Input
                id="drive-focus-prompt"
                value={focusPrompt}
                onChange={(e) => setFocusPrompt(e.target.value)}
                placeholder="e.g. Prioritize keynote speakers, hands-on workshops, and energetic crowd shots"
                maxLength={400}
              />
            </div>

            {privateFolderHint && (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <div className="space-y-2">
                  <p>{privateFolderHint}</p>
                  <Button type="button" size="sm" variant="secondary" onClick={handlePickPhotosDirectly}>
                    <Images className="mr-1.5 size-3.5" />
                    Select Photos in Google Picker
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* CURATING / IMPORTING STAGE */}
        {(stage === "curating" || stage === "importing") && (
          <div aria-busy="true" className="min-h-0 flex-1 space-y-5 overflow-y-auto py-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="flex min-w-0 items-center gap-2 font-medium">
                  <Loader2 className="size-4 shrink-0 animate-spin text-primary" />
                  <span className="min-w-0 break-words">{statusMessage || "Processing..."}</span>
                </span>
                <span className="shrink-0 text-muted-foreground text-xs">{progress}%</span>
              </div>
              <Progress value={progress} className="h-2" />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {["curate-sk-1", "curate-sk-2", "curate-sk-3", "curate-sk-4", "curate-sk-5", "curate-sk-6"].map((id) => (
                <div key={id} className="overflow-hidden rounded-xl border bg-card">
                  <Skeleton className="aspect-[4/3] w-full" />
                  <div className="space-y-1.5 p-3">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-full" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* REVIEW STAGE */}
        {stage === "review" && (
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden py-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">
                  {selectedIds.size} selected of {candidates.length} scanned
                </Badge>
                {subfolderNote && <span>{subfolderNote}</span>}
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => setStage("setup")}>
                Scan another folder
              </Button>
            </div>

            <div className="grid flex-1 gap-4 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
              {candidates.map((item) => {
                const isSelected = selectedIds.has(item.file.id);
                return (
                  <div
                    key={item.file.id}
                    className={cn(
                      "flex flex-col overflow-hidden rounded-xl border bg-card transition-all",
                      isSelected ? "border-primary ring-2 ring-primary/25" : "opacity-80 hover:opacity-100",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSelect(item.file.id)}
                      className="group relative aspect-[4/3] w-full overflow-hidden bg-muted text-left"
                    >
                      {/* Local object URL preview from browser canvas */}
                      {/* biome-ignore lint/performance/noImgElement: blob object URL preview */}
                      <img
                        src={item.previewUrl}
                        alt={item.title}
                        className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <div className="absolute top-2 left-2 flex items-center gap-1.5">
                        {item.ai ? (
                          <Badge className="bg-primary/90 text-primary-foreground text-[11px] backdrop-blur-xs">
                            <Sparkles className="mr-1 size-3" />
                            AI {item.ai.score}/10
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="bg-black/60 text-white text-[11px]">
                            Candidate
                          </Badge>
                        )}
                      </div>
                      <div
                        className={cn(
                          "absolute top-2 right-2 flex size-6 items-center justify-center rounded-full border shadow-xs transition-colors",
                          isSelected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-white/70 bg-black/40 text-transparent",
                        )}
                      >
                        <Check className="size-3.5" />
                      </div>
                    </button>

                    <div className="flex flex-1 flex-col gap-2 p-3">
                      {item.ai?.reason && <p className="line-clamp-2 text-[11px] text-primary/90">{item.ai.reason}</p>}
                      <Input
                        value={item.title}
                        onChange={(e) => updateCandidateCopy(item.file.id, { title: e.target.value })}
                        placeholder="Photo title"
                        className="h-7 text-xs"
                        maxLength={120}
                      />
                      <Input
                        value={item.caption}
                        onChange={(e) => updateCandidateCopy(item.file.id, { caption: e.target.value })}
                        placeholder="Optional lightbox caption"
                        className="h-7 text-xs"
                        maxLength={300}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          {stage === "setup" && (
            <>
              <Button type="button" variant="outline" onClick={handlePickPhotosDirectly} className="w-full sm:w-auto">
                <HardDrive className="mr-2 size-4" />
                Select Photos in Picker
              </Button>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
                <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} className="w-full sm:w-auto">
                  Cancel
                </Button>
                <Button type="button" onClick={handleScanFolderAndCurate} disabled={!folderInput.trim()} className="w-full sm:w-auto">
                  <Sparkles className="mr-2 size-4" />
                  Scan &amp; Auto-Curate
                </Button>
              </div>
            </>
          )}

          {stage === "review" && (
            <>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="w-full sm:w-auto">
                Cancel
              </Button>
              <Button type="button" onClick={handleImportSelectedToR2} disabled={selectedIds.size === 0} className="w-full sm:w-auto">
                <UploadCloud className="mr-2 size-4" />
                Import Selected to R2 ({selectedIds.size})
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
