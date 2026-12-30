"use client";

import { useState } from "react";

import { Camera, Loader2, Plus, Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";

import { AdjustImageDialog } from "@/components/ui/adjust-image-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { CfpCoSpeaker } from "@/lib/cfp/types";

interface CfpCoSpeakersFieldProps {
  eventId: string;
  value: CfpCoSpeaker[];
  onChange: (next: CfpCoSpeaker[]) => void;
  maxCoSpeakers?: number;
  disabled?: boolean;
}

const EMPTY_CO_SPEAKER: CfpCoSpeaker = {
  name: "",
  email: "",
  job_title: "",
  company: "",
  bio: "",
  avatar_url: "",
};

export function CfpCoSpeakersField({
  eventId,
  value,
  onChange,
  maxCoSpeakers = 2,
  disabled = false,
}: CfpCoSpeakersFieldProps) {
  const effectiveMax = Math.min(Math.max(maxCoSpeakers, 0), 2);
  const [cropIndex, setCropIndex] = useState<number | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [uploadingIndex, setUploadingIndex] = useState<number | null>(null);

  if (effectiveMax === 0) return null;

  const handleAdd = () => {
    if (value.length >= effectiveMax || disabled) return;
    onChange([...value, { ...EMPTY_CO_SPEAKER }]);
  };

  const handleRemove = (index: number) => {
    if (disabled) return;
    onChange(value.filter((_, idx) => idx !== index));
  };

  const handleFieldChange = (index: number, field: keyof CfpCoSpeaker, fieldValue: string) => {
    const next = value.map((item, idx) => (idx === index ? { ...item, [field]: fieldValue } : item));
    onChange(next);
  };

  const handleFileSelect = (index: number, file: File | undefined) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Only JPEG, PNG, or WebP images are allowed.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Photo size must be under 5 MB.");
      return;
    }
    setCropIndex(index);
    setCropFile(file);
  };

  const handleConfirmCroppedPhoto = async (blob: Blob) => {
    if (cropIndex === null) return;
    const targetIndex = cropIndex;
    setUploadingIndex(targetIndex);
    try {
      const formData = new FormData();
      const file = new File([blob], `co-speaker-${Date.now()}.jpg`, { type: "image/jpeg" });
      formData.append("file", file);
      formData.append("eventId", eventId);

      const res = await fetch("/api/events/upload-cfp-photo", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as { success?: boolean; url?: string; error?: string };
      if (!res.ok || !json.url) {
        throw new Error(json.error || "Failed to upload co-speaker photo.");
      }

      handleFieldChange(targetIndex, "avatar_url", json.url);
      toast.success("Co-speaker photo uploaded.");
      setCropIndex(null);
      setCropFile(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload co-speaker photo.");
    } finally {
      setUploadingIndex(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <Users className="size-4 shrink-0 text-primary" />
            <h4 className="font-semibold text-sm">Co-Speakers (Optional)</h4>
            <Badge variant="secondary" className="text-[11px]">
              {value.length} / {effectiveMax}
            </Badge>
          </div>
          <p className="text-muted-foreground text-xs">
            Add up to {effectiveMax} co-speaker{effectiveMax > 1 ? "s" : ""} if you are co-presenting this session.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleAdd}
          disabled={disabled || value.length >= effectiveMax}
          className="gap-1.5"
        >
          <UserPlus className="size-3.5" />
          Add Co-Speaker
        </Button>
      </div>

      {value.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-border/60 border-dashed bg-muted/20 px-4 py-6 text-center">
          <p className="text-muted-foreground text-xs">No co-speakers added. You will present solo.</p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleAdd}
            disabled={disabled}
            className="mt-2 gap-1.5 text-primary"
          >
            <Plus className="size-3.5" />
            Add a Co-Speaker
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {value.map((coSpeaker, index) => (
            <div key={`co-speaker-${index}`} className="space-y-4 rounded-xl border border-border/70 bg-muted/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-border/50 border-b pb-2.5">
                <span className="font-semibold text-xs uppercase tracking-wide text-muted-foreground">
                  Co-Speaker #{index + 1}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleRemove(index)}
                  disabled={disabled}
                  className="h-7 gap-1 text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                  Remove
                </Button>
              </div>

              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <Avatar className="size-14 border border-border/60">
                  <AvatarImage src={coSpeaker.avatar_url || undefined} alt={coSpeaker.name || "Co-speaker"} />
                  <AvatarFallback className="bg-primary/10 font-semibold text-primary text-sm">
                    {coSpeaker.name ? coSpeaker.name.slice(0, 2).toUpperCase() : `C${index + 1}`}
                  </AvatarFallback>
                </Avatar>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 font-medium text-xs transition-colors hover:bg-muted">
                    {uploadingIndex === index ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Camera className="size-3.5 text-muted-foreground" />
                    )}
                    {coSpeaker.avatar_url ? "Change Photo" : "Upload Photo (Optional)"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      disabled={disabled || uploadingIndex === index}
                      onChange={(e) => {
                        handleFileSelect(index, e.target.files?.[0]);
                        e.currentTarget.value = "";
                      }}
                    />
                  </label>
                  {coSpeaker.avatar_url && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={disabled}
                      onClick={() => handleFieldChange(index, "avatar_url", "")}
                      className="h-7 text-xs text-muted-foreground"
                    >
                      Clear
                    </Button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor={`co-name-${index}`} className="text-xs">
                    Full Name <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id={`co-name-${index}`}
                    placeholder="e.g. Siti Rahma"
                    value={coSpeaker.name}
                    disabled={disabled}
                    onChange={(e) => handleFieldChange(index, "name", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`co-email-${index}`} className="text-xs">
                    Email <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id={`co-email-${index}`}
                    type="email"
                    placeholder="siti@example.com"
                    value={coSpeaker.email}
                    disabled={disabled}
                    onChange={(e) => handleFieldChange(index, "email", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`co-title-${index}`} className="text-xs">
                    Job Title / Role
                  </Label>
                  <Input
                    id={`co-title-${index}`}
                    placeholder="e.g. Staff Android Engineer"
                    value={coSpeaker.job_title ?? ""}
                    disabled={disabled}
                    onChange={(e) => handleFieldChange(index, "job_title", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`co-company-${index}`} className="text-xs">
                    Company / Organization
                  </Label>
                  <Input
                    id={`co-company-${index}`}
                    placeholder="e.g. Tech Nusantara"
                    value={coSpeaker.company ?? ""}
                    disabled={disabled}
                    onChange={(e) => handleFieldChange(index, "company", e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={`co-bio-${index}`} className="text-xs">
                  Short Bio
                </Label>
                <Textarea
                  id={`co-bio-${index}`}
                  rows={2}
                  placeholder="Brief speaker bio and relevant experience..."
                  value={coSpeaker.bio ?? ""}
                  disabled={disabled}
                  onChange={(e) => handleFieldChange(index, "bio", e.target.value)}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <AdjustImageDialog
        open={cropFile !== null}
        onOpenChange={(open) => {
          if (!open) {
            setCropFile(null);
            setCropIndex(null);
          }
        }}
        imageFile={cropFile}
        aspectRatio={1}
        onConfirm={handleConfirmCroppedPhoto}
      />
    </div>
  );
}
