"use client";

import { useState } from "react";

import { ImageIcon, Loader2, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_PARTNERSHIP_CONTENT } from "@/lib/content/defaults";
import type {
  PartnershipBrandVisibilityPhoto,
  PartnershipExperienceConfig,
  PartnershipExperienceFormat,
} from "@/lib/content/types";
import type { MediaItem } from "@/lib/r2/types";

const R2_EXPERIENCE_PREFIX = "community-dashboard/partnership/experience";
const MAX_FORMATS = 6;
const MAX_PHOTOS = 10;

// Keep in sync with EXPERIENCE_ICON_MAP in (external)/partnership/_components/partnership-experience.tsx
const ICON_OPTIONS = [
  { value: "Mic", label: "Microphone" },
  { value: "Wrench", label: "Wrench (Hands-On)" },
  { value: "Megaphone", label: "Megaphone" },
  { value: "Users", label: "People (Panel)" },
  { value: "Presentation", label: "Presentation" },
  { value: "Store", label: "Store (Booth)" },
  { value: "Laptop", label: "Laptop" },
  { value: "Camera", label: "Camera" },
  { value: "Sparkles", label: "Sparkles" },
];

interface ExperienceEditorProps {
  value?: PartnershipExperienceConfig;
  onChange: (next: PartnershipExperienceConfig) => void;
}

export function ExperienceEditor({ value, onChange }: ExperienceEditorProps) {
  const config: PartnershipExperienceConfig = value ??
    DEFAULT_PARTNERSHIP_CONTENT.experience ?? {
      visible: true,
      eyebrow: "",
      heading: "",
      description: "",
      formats: [],
      photos: [],
    };

  const [uploadingPhotoId, setUploadingPhotoId] = useState<string | null>(null);

  const updateFormat = (idx: number, patch: Partial<PartnershipExperienceFormat>) => {
    const formats = [...config.formats];
    formats[idx] = { ...formats[idx], ...patch };
    onChange({ ...config, formats });
  };

  const updatePhoto = (idx: number, patch: Partial<PartnershipBrandVisibilityPhoto>) => {
    const photos = [...config.photos];
    photos[idx] = { ...photos[idx], ...patch };
    onChange({ ...config, photos });
  };

  const handleUploadPhoto = async (photoIdx: number, photoId: string, file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file (JPG, PNG, WebP)");
      return;
    }

    setUploadingPhotoId(photoId);
    try {
      const formData = new FormData();
      formData.append("prefix", R2_EXPERIENCE_PREFIX);
      formData.append("file", file);

      const res = await fetch("/api/media/upload", { method: "POST", body: formData });
      const data = (await res.json()) as { success?: boolean; items?: MediaItem[]; error?: string };

      if (!res.ok || !data.success || !data.items?.[0]) {
        throw new Error(data.error || "Upload failed");
      }

      updatePhoto(photoIdx, { imageUrl: data.items[0].url, storageKey: data.items[0].key });
      toast.success("Activity photo uploaded to R2");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload photo");
    } finally {
      setUploadingPhotoId(null);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-base">
            Event Experience (&ldquo;A Full Day to Learn, Share &amp; Connect&rdquo;)
          </CardTitle>
          <CardDescription>
            Event format tiles and on-site activity photos shown below the featured event on{" "}
            <code className="text-xs">/partnership</code>.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Switch
            id="experience-enabled"
            checked={config.visible !== false}
            onCheckedChange={(checked) => onChange({ ...config, visible: checked })}
          />
          <Label htmlFor="experience-enabled" className="cursor-pointer text-xs">
            {config.visible !== false ? "Visible" : "Hidden"}
          </Label>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Section Header Copy */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="experience-eyebrow" className="text-xs">
              Eyebrow Badge
            </Label>
            <Input
              id="experience-eyebrow"
              value={config.eyebrow}
              onChange={(e) => onChange({ ...config, eyebrow: e.target.value })}
              placeholder="The Event Experience"
              className="h-8 text-xs"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="experience-heading" className="text-xs">
              Heading
            </Label>
            <Input
              id="experience-heading"
              value={config.heading}
              onChange={(e) => onChange({ ...config, heading: e.target.value })}
              placeholder="A Full Day to Learn, Share & Connect"
              className="h-8 text-xs"
            />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="experience-description" className="text-xs">
              Description
            </Label>
            <Textarea
              id="experience-description"
              value={config.description}
              onChange={(e) => onChange({ ...config, description: e.target.value })}
              rows={2}
              className="text-xs"
            />
          </div>
        </div>

        {/* Event Format Tiles */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h4 className="font-semibold text-sm">Event Format Tiles</h4>
              <p className="text-muted-foreground text-xs">Icon tiles row (max {MAX_FORMATS}).</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={config.formats.length >= MAX_FORMATS}
              onClick={() =>
                onChange({
                  ...config,
                  formats: [
                    ...config.formats,
                    { id: `exp-fmt-${Date.now()}`, iconName: "Sparkles", label: "New Format", tag: "" },
                  ],
                })
              }
              className="h-8 shrink-0 gap-1 text-xs"
            >
              <Plus className="size-3.5" />
              Add Format ({config.formats.length}/{MAX_FORMATS})
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {config.formats.map((format, idx) => (
              <div key={format.id || idx} className="flex flex-wrap items-end gap-2 rounded-lg border bg-muted/20 p-3 sm:flex-nowrap">
                <div className="w-full space-y-1 sm:w-36 sm:shrink-0">
                  <Label className="text-[11px] text-muted-foreground">Icon</Label>
                  <Select value={format.iconName} onValueChange={(iconName) => updateFormat(idx, { iconName })}>
                    <SelectTrigger className="h-8 w-full bg-background text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ICON_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="min-w-[100px] flex-1 space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Label</Label>
                  <Input
                    value={format.label}
                    onChange={(e) => updateFormat(idx, { label: e.target.value })}
                    placeholder="Keynotes"
                    className="h-8 bg-background text-xs"
                  />
                </div>
                <div className="min-w-[100px] flex-1 space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Tag</Label>
                  <Input
                    value={format.tag}
                    onChange={(e) => updateFormat(idx, { tag: e.target.value })}
                    placeholder="Main Stage"
                    className="h-8 bg-background text-xs"
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
                  onClick={() => onChange({ ...config, formats: config.formats.filter((_, i) => i !== idx) })}
                  aria-label={`Remove ${format.label || "format"}`}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))}
          </div>
        </div>

        {/* Activity Photos */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h4 className="font-semibold text-sm">On-site Activity Photos</h4>
              <p className="text-muted-foreground text-xs">4:3 photo strip with labels (max {MAX_PHOTOS}).</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={config.photos.length >= MAX_PHOTOS}
              onClick={() =>
                onChange({
                  ...config,
                  photos: [...config.photos, { id: `exp-photo-${Date.now()}`, label: "", imageUrl: "", alt: "" }],
                })
              }
              className="h-8 gap-1 text-xs"
            >
              <Plus className="size-3.5" />
              Add Photo ({config.photos.length}/{MAX_PHOTOS})
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {config.photos.map((photo, idx) => {
              const isUploading = uploadingPhotoId === photo.id;
              return (
                <div key={photo.id || idx} className="overflow-hidden rounded-lg border bg-muted/20">
                  <div className="relative aspect-[4/3] bg-muted">
                    {photo.imageUrl ? (
                      <img src={photo.imageUrl} alt={photo.alt || photo.label} className="size-full object-cover" />
                    ) : (
                      <div className="flex size-full items-center justify-center text-muted-foreground">
                        <ImageIcon className="size-6" />
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 p-3">
                    <div className="flex items-center gap-2">
                      <Input
                        value={photo.label}
                        onChange={(e) => updatePhoto(idx, { label: e.target.value })}
                        placeholder="Label (e.g. Keynotes)"
                        className="h-7 bg-background text-xs"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => onChange({ ...config, photos: config.photos.filter((_, i) => i !== idx) })}
                        aria-label={`Remove ${photo.label || "photo"}`}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>

                    <Input
                      value={photo.alt ?? ""}
                      onChange={(e) => updatePhoto(idx, { alt: e.target.value })}
                      placeholder="Alt text / caption"
                      className="h-7 bg-background text-xs"
                    />

                    <Input
                      value={photo.imageUrl}
                      onChange={(e) => updatePhoto(idx, { imageUrl: e.target.value, storageKey: undefined })}
                      placeholder="https://... or upload below"
                      className="h-7 bg-background text-xs"
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      <Label
                        htmlFor={`exp-upload-${photo.id}`}
                        className="inline-flex h-7 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border bg-background px-2.5 font-medium text-xs transition-colors hover:bg-accent"
                      >
                        {isUploading ? (
                          <>
                            <Loader2 className="size-3.5 animate-spin" />
                            Uploading...
                          </>
                        ) : (
                          <>
                            <Upload className="size-3.5" />
                            Upload Photo
                          </>
                        )}
                      </Label>
                      <input
                        id={`exp-upload-${photo.id}`}
                        type="file"
                        accept="image/*"
                        disabled={isUploading}
                        className="sr-only"
                        onChange={(e) => {
                          void handleUploadPhoto(idx, photo.id, e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                      {photo.imageUrl && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => updatePhoto(idx, { imageUrl: "", storageKey: undefined })}
                        >
                          Clear
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
