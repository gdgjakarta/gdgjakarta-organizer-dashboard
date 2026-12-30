"use client";

import { useState } from "react";

import { FolderOpen, ImageIcon, Loader2, Plus, Trash2, Upload } from "lucide-react";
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
  PartnershipBrandVisibilityConfig,
  PartnershipBrandVisibilityGroup,
  PartnershipBrandVisibilityPhoto,
} from "@/lib/content/types";
import { pickDriveImageFiles } from "@/lib/google-drive/picker";
import { requestDriveAccessToken } from "@/lib/google-drive/venue-tickets";
import type { MediaItem } from "@/lib/r2/types";

const R2_BRAND_VISIBILITY_PREFIX = "community-dashboard/partnership/brand-visibility";

const ICON_OPTIONS = [
  { value: "Megaphone", label: "Megaphone (Stage & Venue)" },
  { value: "MonitorPlay", label: "Video Screen (Digital & Content)" },
  { value: "Presentation", label: "Presentation" },
  { value: "Camera", label: "Camera" },
  { value: "Sparkles", label: "Sparkles" },
];

interface BrandVisibilityEditorProps {
  value?: PartnershipBrandVisibilityConfig;
  onChange: (next: PartnershipBrandVisibilityConfig) => void;
}

export function BrandVisibilityEditor({ value, onChange }: BrandVisibilityEditorProps) {
  const config: PartnershipBrandVisibilityConfig = value ??
    DEFAULT_PARTNERSHIP_CONTENT.brandVisibility ?? {
      visible: true,
      eyebrow: "Where your brand meets Jakarta's tech community",
      heading: "Where your brand",
      headingAccent: "appears.",
      description: "Bring your brand into the places attendees see, learn, and connect throughout GDG Jakarta events.",
      groups: [],
      photos: [],
    };

  const [uploadingPhotoId, setUploadingPhotoId] = useState<string | null>(null);

  const updateGroup = (idx: number, patch: Partial<PartnershipBrandVisibilityGroup>) => {
    const groups = [...config.groups];
    groups[idx] = { ...groups[idx], ...patch };
    onChange({ ...config, groups });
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
      formData.append("prefix", R2_BRAND_VISIBILITY_PREFIX);
      formData.append("file", file);

      const res = await fetch("/api/media/upload", {
        method: "POST",
        body: formData,
      });

      const data = (await res.json()) as {
        success?: boolean;
        items?: MediaItem[];
        error?: string;
      };

      if (!res.ok || !data.success || !data.items?.[0]) {
        throw new Error(data.error || "Upload failed");
      }

      const uploaded = data.items[0];
      updatePhoto(photoIdx, {
        imageUrl: uploaded.url,
        storageKey: uploaded.key,
      });
      toast.success("Showcase photo uploaded to R2");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload photo");
    } finally {
      setUploadingPhotoId(null);
    }
  };

  const handlePickFromDrive = async (photoIdx: number, photoId: string) => {
    setUploadingPhotoId(photoId);
    try {
      const token = await requestDriveAccessToken();
      const picked = await pickDriveImageFiles({
        accessToken: token,
        title: "Select Showcase Photo from Google Drive",
      });
      if (!picked || picked.length === 0) {
        setUploadingPhotoId(null);
        return;
      }

      const selected = picked[0];
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(selected.id)}?alt=media`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!res.ok) {
        throw new Error(`Failed to download from Google Drive (${res.status})`);
      }
      const blob = await res.blob();
      const file = new File([blob], selected.name || "drive-photo.jpg", {
        type: selected.mimeType || blob.type || "image/jpeg",
      });
      await handleUploadPhoto(photoIdx, photoId, file);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to import photo from Google Drive");
      setUploadingPhotoId(null);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-base">
            Brand Visibility Showcase (&ldquo;Where your brand appears.&rdquo;)
          </CardTitle>
          <CardDescription>
            Highlight stage, venue, and digital brand placements with real event showcase photos on{" "}
            <code className="text-xs">/partnership</code>.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Switch
            id="brand-visibility-enabled"
            checked={config.visible !== false}
            onCheckedChange={(checked) => onChange({ ...config, visible: checked })}
          />
          <Label htmlFor="brand-visibility-enabled" className="cursor-pointer text-xs">
            {config.visible !== false ? "Visible" : "Hidden"}
          </Label>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Section Header Copy */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Eyebrow Label</Label>
            <Input
              value={config.eyebrow}
              onChange={(e) => onChange({ ...config, eyebrow: e.target.value })}
              placeholder="Where your brand meets Jakarta's tech community"
              className="h-8 text-xs"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Heading (Regular)</Label>
            <Input
              value={config.heading}
              onChange={(e) => onChange({ ...config, heading: e.target.value })}
              placeholder="Where your brand"
              className="h-8 text-xs"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Heading Accent (Bold)</Label>
            <Input
              value={config.headingAccent ?? ""}
              onChange={(e) => onChange({ ...config, headingAccent: e.target.value })}
              placeholder="appears."
              className="h-8 text-xs"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">Section Subtitle</Label>
          <Textarea
            value={config.description}
            onChange={(e) => onChange({ ...config, description: e.target.value })}
            rows={2}
            className="text-xs"
          />
        </div>

        {/* Placement Groups */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className="font-semibold text-xs">Placement Cards</Label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 shrink-0 gap-1 text-xs"
              onClick={() =>
                onChange({
                  ...config,
                  groups: [
                    ...config.groups,
                    {
                      id: `bv-group-${Date.now()}`,
                      iconName: "Megaphone",
                      title: "New placement group",
                      items: ["Placement item"],
                    },
                  ],
                })
              }
            >
              <Plus className="size-3.5" />
              Add Group
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {config.groups.map((group, idx) => (
              <div key={group.id || idx} className="space-y-3 rounded-lg border bg-muted/20 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Input
                    value={group.title}
                    onChange={(e) => updateGroup(idx, { title: e.target.value })}
                    placeholder="Stage & venue"
                    className="h-8 min-w-[140px] flex-1 bg-background font-semibold text-xs"
                  />
                  <Select value={group.iconName} onValueChange={(iconName) => updateGroup(idx, { iconName })}>
                    <SelectTrigger className="h-8 w-full bg-background text-xs sm:w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ICON_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value} className="text-xs">
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0 text-destructive hover:text-destructive"
                    onClick={() =>
                      onChange({
                        ...config,
                        groups: config.groups.filter((_, gIdx) => gIdx !== idx),
                      })
                    }
                    title="Remove group"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[11px] text-muted-foreground">Checklist Items (one per line)</Label>
                  <Textarea
                    value={group.items.join("\n")}
                    onChange={(e) =>
                      updateGroup(idx, {
                        items: e.target.value.split("\n"),
                      })
                    }
                    onBlur={(e) =>
                      updateGroup(idx, {
                        items: e.target.value
                          .split("\n")
                          .map((line) => line.trim())
                          .filter(Boolean),
                      })
                    }
                    rows={4}
                    className="bg-background text-xs"
                    placeholder={"Main stage backdrop & screens\nVenue banners & signage\nOfficial event T-shirt"}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Showcase Photos */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <Label className="font-semibold text-xs">Showcase Photos</Label>
              <p className="text-[11px] text-muted-foreground">
                Upload real event photos to R2 or paste an image URL for each placement pill.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 shrink-0 gap-1 text-xs"
              onClick={() =>
                onChange({
                  ...config,
                  photos: [
                    ...config.photos,
                    {
                      id: `bv-photo-${Date.now()}`,
                      label: "New Showcase",
                      imageUrl: "",
                      alt: "",
                    },
                  ],
                })
              }
            >
              <Plus className="size-3.5" />
              Add Photo Card
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {config.photos.map((photo, idx) => {
              const isUploading = uploadingPhotoId === photo.id;
              const handlePickFromDrive = async (photoIdx: number, photoId: string) => {
                setUploadingPhotoId(photoId);
                try {
                  const token = await requestDriveAccessToken();
                  const picked = await pickDriveImageFiles({
                    accessToken: token,
                    title: "Select Showcase Photo from Google Drive",
                  });
                  if (!picked || picked.length === 0) {
                    setUploadingPhotoId(null);
                    return;
                  }

                  const selected = picked[0];
                  const res = await fetch(
                    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(selected.id)}?alt=media`,
                    {
                      headers: { Authorization: `Bearer ${token}` },
                    },
                  );
                  if (!res.ok) {
                    throw new Error(`Failed to download from Google Drive (${res.status})`);
                  }
                  const blob = await res.blob();
                  const file = new File([blob], selected.name || "drive-photo.jpg", {
                    type: selected.mimeType || blob.type || "image/jpeg",
                  });
                  await handleUploadPhoto(photoIdx, photoId, file);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Failed to import photo from Google Drive");
                  setUploadingPhotoId(null);
                }
              };

              return (
                <div key={photo.id || idx} className="space-y-3 rounded-lg border bg-muted/20 p-3">
                  <div className="relative aspect-[16/10] overflow-hidden rounded-lg border bg-muted/40">
                    {photo.imageUrl ? (
                      <img src={photo.imageUrl} alt={photo.alt || photo.label} className="size-full object-cover" />
                    ) : (
                      <div className="flex size-full flex-col items-center justify-center gap-1.5 text-muted-foreground">
                        <ImageIcon className="size-5 opacity-60" />
                        <span className="text-[11px]">No photo uploaded</span>
                      </div>
                    )}
                    {photo.label && (
                      <span className="absolute bottom-2 left-2 rounded-full bg-background/95 px-2.5 py-0.5 font-semibold text-[10px] text-foreground shadow-xs">
                        {photo.label}
                      </span>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5">
                      <Input
                        value={photo.label}
                        onChange={(e) => updatePhoto(idx, { label: e.target.value })}
                        placeholder="Label (e.g. Main stage screen)"
                        className="h-7 bg-background text-xs"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 shrink-0 text-destructive hover:text-destructive"
                        onClick={() =>
                          onChange({
                            ...config,
                            photos: config.photos.filter((_, pIdx) => pIdx !== idx),
                          })
                        }
                        title="Remove photo card"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>

                    <Input
                      value={photo.imageUrl}
                      onChange={(e) => updatePhoto(idx, { imageUrl: e.target.value })}
                      placeholder="https://... or upload below"
                      className="h-7 bg-background text-xs"
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      <Label
                        htmlFor={`bv-upload-${photo.id}`}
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
                        id={`bv-upload-${photo.id}`}
                        type="file"
                        accept="image/*"
                        disabled={isUploading}
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          void handleUploadPhoto(idx, photo.id, file);
                          e.target.value = "";
                        }}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isUploading}
                        onClick={() => void handlePickFromDrive(idx, photo.id)}
                        className="h-7 px-2.5 text-xs"
                        title="Browse photo from Google Drive"
                      >
                        <FolderOpen className="mr-1 size-3.5" />
                        Drive
                      </Button>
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
