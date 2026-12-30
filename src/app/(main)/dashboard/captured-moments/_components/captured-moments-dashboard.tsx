"use client";

import { useCallback, useRef, useState } from "react";

import Image from "next/image";
import Link from "next/link";

import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ExternalLink,
  FolderInput,
  ImagePlus,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";

import { FloatingSaveBar } from "@/app/(main)/dashboard/_components/floating-save-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { UnsavedChangesDialog } from "@/components/unsaved-changes-dialog";
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { useCapturedMomentsContent, useDocumentationGuidelineContent } from "@/lib/content/hooks";
import type { CapturedMomentPhoto } from "@/lib/content/types";
import type { MediaItem } from "@/lib/r2/types";
import { cn } from "@/lib/utils";

import { DriveAutoCurateDialog } from "./drive-auto-curate-dialog";

const R2_PREFIX = "community-dashboard/captured-moments";
const MAX_PHOTOS = 40;

function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function titleFromFilename(name: string) {
  return name
    .replace(/\.[^/.]+$/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function CapturedMomentsDashboard() {
  const { content, setContent, hasChanges, discardChanges, loading, saving, saveContent } = useCapturedMomentsContent();
  const { content: docGuideline } = useDocumentationGuidelineContent();

  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [driveCurateOpen, setDriveCurateOpen] = useState(false);
  const [selectedImportIds, setSelectedImportIds] = useState<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const {
    showPrompt: showUnsavedPrompt,
    setShowPrompt: setShowUnsavedPrompt,
    isSaving: isSavingAndLeaving,
    confirmSaveAndLeave,
    confirmDiscardAndLeave,
    cancelNavigation,
  } = useUnsavedChanges({
    hasChanges,
    onSave: async () => saveContent(content),
    onDiscard: discardChanges,
  });

  const handleUploadFiles = useCallback(
    async (files: FileList | File[]) => {
      const imageFiles = Array.from(files).filter((f) => f.type.startsWith("image/"));
      if (imageFiles.length === 0) {
        toast.error("Please select image files (JPG, PNG, WebP).");
        return;
      }

      const remainingSlots = MAX_PHOTOS - content.photos.length;
      if (remainingSlots <= 0) {
        toast.error(`Maximum of ${MAX_PHOTOS} photos reached.`);
        return;
      }

      const batch = imageFiles.slice(0, remainingSlots);
      if (batch.length < imageFiles.length) {
        toast.warning(
          `Only uploading the first ${batch.length} image(s) to stay within the ${MAX_PHOTOS}-photo limit.`,
        );
      }

      setUploading(true);
      try {
        const formData = new FormData();
        formData.append("prefix", R2_PREFIX);
        for (const file of batch) {
          formData.append("files", file);
        }

        const res = await fetch("/api/media/upload", {
          method: "POST",
          body: formData,
        });

        const data = (await res.json()) as {
          success?: boolean;
          items?: MediaItem[];
          error?: string;
        };

        if (!res.ok || !data.success || !data.items) {
          throw new Error(data.error || "Failed to upload photos");
        }

        const newPhotos: CapturedMomentPhoto[] = data.items.map((item, idx) => ({
          id: makeId("moment"),
          title: titleFromFilename(item.name) || "Community Moment",
          caption: "",
          eventName: "",
          imageUrl: item.url,
          storageKey: item.key,
          order: content.photos.length + idx,
        }));

        setContent((prev) => ({
          ...prev,
          photos: [...prev.photos, ...newPhotos],
        }));

        toast.success(`Uploaded ${newPhotos.length} photo${newPhotos.length > 1 ? "s" : ""}`, {
          description: "Remember to save your changes to publish on the homepage.",
        });
      } catch (err) {
        console.error("[CapturedMoments] upload error:", err);
        toast.error(err instanceof Error ? err.message : "Failed to upload photos");
      } finally {
        setUploading(false);
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
      }
    },
    [content.photos.length, setContent],
  );

  const handleAddByUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    if (!/^https?:\/\/.+/i.test(trimmed) && !trimmed.startsWith("/api/media/")) {
      toast.error("Please enter a valid http(s) image URL.");
      return;
    }
    if (content.photos.length >= MAX_PHOTOS) {
      toast.error(`Maximum of ${MAX_PHOTOS} photos reached.`);
      return;
    }

    setContent((prev) => ({
      ...prev,
      photos: [
        ...prev.photos,
        {
          id: makeId("moment"),
          title: "Community Moment",
          caption: "",
          eventName: "",
          imageUrl: trimmed,
          order: prev.photos.length,
        },
      ],
    }));
    setUrlInput("");
  };

  const updatePhoto = (id: string, patch: Partial<CapturedMomentPhoto>) => {
    setContent((prev) => ({
      ...prev,
      photos: prev.photos.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  };

  const removePhoto = (id: string) => {
    setContent((prev) => ({
      ...prev,
      photos: prev.photos.filter((p) => p.id !== id).map((p, idx) => ({ ...p, order: idx })),
    }));
  };

  const movePhoto = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= content.photos.length) return;
    setContent((prev) => {
      const next = [...prev.photos];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return {
        ...prev,
        photos: next.map((p, idx) => ({ ...p, order: idx })),
      };
    });
  };

  const existingUrls = new Set(content.photos.map((p) => p.imageUrl));
  const importableDocPhotos = (docGuideline.examplePhotos ?? []).filter((p) => Boolean(p.imageUrl));

  const toggleImportSelection = (id: string) => {
    setSelectedImportIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleConfirmImport = () => {
    const picked = importableDocPhotos.filter((p) => selectedImportIds.has(p.id));
    if (picked.length === 0) {
      setImportOpen(false);
      return;
    }

    const remainingSlots = MAX_PHOTOS - content.photos.length;
    const toAdd = picked.slice(0, Math.max(0, remainingSlots));

    if (toAdd.length === 0) {
      toast.error(`Maximum of ${MAX_PHOTOS} photos reached.`);
      return;
    }

    setContent((prev) => ({
      ...prev,
      photos: [
        ...prev.photos,
        ...toAdd.map((p, idx) => ({
          id: makeId("moment"),
          title: p.title || "Community Moment",
          caption: p.caption || "",
          eventName: "",
          imageUrl: p.imageUrl,
          storageKey: p.storageKey,
          order: prev.photos.length + idx,
        })),
      ],
    }));

    toast.success(`Imported ${toAdd.length} photo${toAdd.length > 1 ? "s" : ""} from Documentation Guideline`);
    setSelectedImportIds(new Set());
    setImportOpen(false);
  };

  if (loading) {
    return (
      <div aria-busy="true" className="space-y-6 pb-24">
        <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2 min-w-0">
            <Skeleton className="h-8 w-56 max-w-full" />
            <Skeleton className="h-4 w-96 max-w-full" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-9 w-48 max-w-full" />
            <Skeleton className="h-9 w-32" />
          </div>
        </div>
        <div className="rounded-xl border bg-card p-6 space-y-4">
          <Skeleton className="h-5 w-44" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
          <Skeleton className="h-20 w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-28">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-semibold text-2xl tracking-tight">Captured Moments</h1>
            <Badge variant={content.enabled ? "default" : "secondary"}>
              {content.enabled ? "Visible on Home" : "Hidden"}
            </Badge>
          </div>
          <p className="mt-1 text-muted-foreground text-sm">
            Curate activity photos displayed in the horizontal gallery strip on the live GDG Jakarta homepage.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() => setDriveCurateOpen(true)}
            disabled={content.photos.length >= MAX_PHOTOS}
          >
            <Sparkles className="mr-2 size-4" />
            Auto-Curate from Drive
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setSelectedImportIds(new Set());
              setImportOpen(true);
            }}
            disabled={importableDocPhotos.length === 0}
          >
            <FolderInput className="mr-2 size-4" />
            Import from Docs Guideline
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/#captured-moments" target="_blank">
              <ExternalLink className="mr-2 size-4" />
              View Live Home
            </Link>
          </Button>
        </div>
      </div>

      {/* Section Settings Card */}
      <Card>
        <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="min-w-0">
            <CardTitle className="text-base">Section Settings</CardTitle>
            <CardDescription>Control visibility and heading copy on the public homepage.</CardDescription>
          </div>
          <div className="flex shrink-0 items-center justify-between gap-2.5 sm:justify-end">
            <Label htmlFor="captured-moments-enabled" className="text-sm font-medium">
              Show on Homepage
            </Label>
            <Switch
              id="captured-moments-enabled"
              checked={content.enabled}
              onCheckedChange={(checked) => setContent((prev) => ({ ...prev, enabled: checked }))}
            />
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cm-badge">Badge</Label>
              <Input
                id="cm-badge"
                value={content.badge}
                onChange={(e) => setContent((prev) => ({ ...prev, badge: e.target.value }))}
                placeholder="Community Gallery"
                maxLength={120}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cm-title">Section Title</Label>
              <Input
                id="cm-title"
                value={content.title}
                onChange={(e) => setContent((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="Captured Moments"
                maxLength={200}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cm-description">Description</Label>
            <Textarea
              id="cm-description"
              value={content.description}
              onChange={(e) => setContent((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Highlights from our meetups, hands-on workshops, study jams, and DevFest gatherings across Jakarta."
              rows={2}
              maxLength={1000}
            />
          </div>
        </CardContent>
      </Card>

      {/* Upload & Gallery Management Card */}
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Camera className="size-4 text-primary" />
              Activity Photos
              <Badge variant="secondary" className="font-normal">
                {content.photos.length} / {MAX_PHOTOS}
              </Badge>
            </CardTitle>
            <CardDescription>
              Upload web-optimized 4:3 landscape photos to Cloudflare R2. Cards render grayscale by default and reveal
              full color on hover, with full-screen lightbox captions on click.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Dropzone */}
          <section
            aria-label="Upload activity photos"
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files.length > 0) {
                void handleUploadFiles(e.dataTransfer.files);
              }
            }}
            className={cn(
              "flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-5 text-center transition-colors sm:p-8",
              isDragging ? "border-primary bg-primary/5" : "border-border bg-muted/20 hover:border-primary/50",
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void handleUploadFiles(e.target.files);
                }
              }}
            />
            <div className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
              {uploading ? <Loader2 className="size-5 animate-spin" /> : <UploadCloud className="size-5" />}
            </div>
            <div className="min-w-0 space-y-1">
              <p className="font-medium text-sm">
                {uploading ? "Uploading photos to Cloudflare R2..." : "Drag & drop activity photos, or browse files"}
              </p>
              <p className="text-muted-foreground text-xs">
                JPG, PNG, or WebP recommended (4:3 landscape works best). Uploaded to{" "}
                <code className="break-all">{R2_PREFIX}</code>.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={uploading || content.photos.length >= MAX_PHOTOS}
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus className="mr-2 size-4" />
                Select Images
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploading || content.photos.length >= MAX_PHOTOS}
                onClick={() => setDriveCurateOpen(true)}
              >
                <Sparkles className="mr-2 size-4" />
                Auto-Curate from Drive
              </Button>
            </div>
          </section>

          {/* Add by URL */}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Or paste an existing image URL (https://...)"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddByUrl();
                }
              }}
            />
            <Button
              type="button"
              variant="outline"
              onClick={handleAddByUrl}
              disabled={!urlInput.trim() || content.photos.length >= MAX_PHOTOS}
            >
              <Plus className="mr-1.5 size-4" />
              Add URL
            </Button>
          </div>

          {/* Photo List */}
          {content.photos.length === 0 ? (
            <div className="rounded-xl border border-dashed py-12 text-center">
              <Camera className="mx-auto mb-3 size-8 text-muted-foreground/50" />
              <p className="font-medium text-sm">No captured moments yet</p>
              <p className="mt-1 text-muted-foreground text-xs">
                Upload photos above or import existing shots from Documentation Guideline to display this gallery on the
                live homepage.
              </p>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {content.photos.map((photo, index) => (
                <div key={photo.id} className="group flex flex-col overflow-hidden rounded-xl border bg-card">
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted">
                    <Image
                      src={photo.imageUrl}
                      alt={photo.title || "Captured moment"}
                      fill
                      sizes="(max-width: 768px) 100vw, 33vw"
                      className="object-cover grayscale transition-all duration-500 group-hover:scale-105 group-hover:grayscale-0"
                    />
                    <div className="absolute top-2 left-2 rounded-full bg-black/65 px-2.5 py-0.5 font-medium text-white text-xs backdrop-blur-xs">
                      #{index + 1}
                    </div>
                    <div className="absolute top-2 right-2 flex items-center gap-1">
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        className="size-7 bg-black/65 text-white hover:bg-black/85"
                        disabled={index === 0}
                        onClick={() => movePhoto(index, -1)}
                        aria-label="Move photo earlier"
                      >
                        <ArrowLeft className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        className="size-7 bg-black/65 text-white hover:bg-black/85"
                        disabled={index === content.photos.length - 1}
                        onClick={() => movePhoto(index, 1)}
                        aria-label="Move photo later"
                      >
                        <ArrowRight className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="icon"
                        className="size-7"
                        onClick={() => removePhoto(photo.id)}
                        aria-label="Remove photo"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col gap-2.5 p-4">
                    <div className="space-y-1">
                      <Label htmlFor={`title-${photo.id}`} className="text-xs text-muted-foreground">
                        Title (shown in lightbox)
                      </Label>
                      <Input
                        id={`title-${photo.id}`}
                        value={photo.title}
                        onChange={(e) => updatePhoto(photo.id, { title: e.target.value })}
                        placeholder="e.g. Community Networking"
                        className="h-8 text-sm"
                        maxLength={120}
                      />
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor={`event-${photo.id}`} className="text-xs text-muted-foreground">
                        Event Tag (optional)
                      </Label>
                      <Input
                        id={`event-${photo.id}`}
                        value={photo.eventName ?? ""}
                        onChange={(e) => updatePhoto(photo.id, { eventName: e.target.value })}
                        placeholder="e.g. DevFest Jakarta 2025"
                        className="h-8 text-sm"
                        maxLength={120}
                      />
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor={`caption-${photo.id}`} className="text-xs text-muted-foreground">
                        Caption (optional)
                      </Label>
                      <Textarea
                        id={`caption-${photo.id}`}
                        value={photo.caption ?? ""}
                        onChange={(e) => updatePhoto(photo.id, { caption: e.target.value })}
                        placeholder="Short description shown when opened in lightbox"
                        rows={2}
                        className="text-xs"
                        maxLength={300}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Auto-Curate from Google Drive Dialog */}
      <DriveAutoCurateDialog
        open={driveCurateOpen}
        onOpenChange={setDriveCurateOpen}
        remainingSlots={Math.max(0, MAX_PHOTOS - content.photos.length)}
        onImportPhotos={(imported) => {
          setContent((prev) => ({
            ...prev,
            photos: [...prev.photos, ...imported.map((p, idx) => ({ ...p, order: prev.photos.length + idx }))].slice(
              0,
              MAX_PHOTOS,
            ),
          }));
        }}
      />

      {/* Import from Documentation Guideline Dialog */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[85dvh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Import from Documentation Guideline</DialogTitle>
            <DialogDescription>
              Select photos already uploaded to your Documentation Guideline gallery to reuse on the homepage.
            </DialogDescription>
          </DialogHeader>

          <div className="grid flex-1 gap-3 overflow-y-auto py-2 sm:grid-cols-2 md:grid-cols-3">
            {importableDocPhotos.map((photo) => {
              const alreadyAdded = existingUrls.has(photo.imageUrl);
              const isSelected = selectedImportIds.has(photo.id);
              return (
                <button
                  key={photo.id}
                  type="button"
                  disabled={alreadyAdded}
                  onClick={() => toggleImportSelection(photo.id)}
                  className={cn(
                    "group relative overflow-hidden rounded-xl border text-left transition-all",
                    alreadyAdded
                      ? "cursor-not-allowed opacity-55"
                      : isSelected
                        ? "border-primary ring-2 ring-primary/30"
                        : "hover:border-primary/50",
                  )}
                >
                  <div className="relative aspect-[4/3] w-full bg-muted">
                    <Image
                      src={photo.imageUrl}
                      alt={photo.title || "Example photo"}
                      fill
                      sizes="(max-width: 768px) 50vw, 240px"
                      className="object-cover"
                    />
                    {isSelected && (
                      <div className="absolute top-2 right-2 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                        <Check className="size-3.5" />
                      </div>
                    )}
                    {alreadyAdded && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                        <Badge variant="secondary">Already added</Badge>
                      </div>
                    )}
                  </div>
                  <div className="p-2.5">
                    <p className="truncate font-medium text-xs">{photo.title || "Untitled photo"}</p>
                    {photo.categoryLabel && (
                      <p className="truncate text-[11px] text-muted-foreground">{photo.categoryLabel}</p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleConfirmImport} disabled={selectedImportIds.size === 0}>
              Import {selectedImportIds.size > 0 ? `(${selectedImportIds.size})` : ""}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <FloatingSaveBar
        isDirty={hasChanges}
        isSaving={saving}
        onSave={() => saveContent(content)}
        onDiscard={discardChanges}
      />

      <UnsavedChangesDialog
        open={showUnsavedPrompt}
        onOpenChange={setShowUnsavedPrompt}
        onDiscard={confirmDiscardAndLeave}
        onSave={confirmSaveAndLeave}
        onCancel={cancelNavigation}
        saving={isSavingAndLeaving}
      />
    </div>
  );
}
