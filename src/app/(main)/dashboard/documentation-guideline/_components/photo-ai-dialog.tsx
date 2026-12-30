"use client";

import { useEffect, useState } from "react";

import { Loader2, RefreshCw, Sparkles } from "lucide-react";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { DocumentationExamplePhoto } from "@/lib/content/types";
import {
  type DocumentationPhotoAiMode,
  generateDocumentationPhotoCopyAction,
} from "@/server/documentation-guideline-ai-actions";

interface PhotoAiDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  photo: DocumentationExamplePhoto | null;
  initialMode: DocumentationPhotoAiMode;
  onApply: (result: { title?: string; caption: string }) => void;
}

export function PhotoAiDialog({ open, onOpenChange, photo, initialMode, onApply }: PhotoAiDialogProps) {
  const [mode, setMode] = useState<DocumentationPhotoAiMode>(initialMode);
  const [context, setContext] = useState("");
  const [generating, setGenerating] = useState(false);
  const [generatedTitle, setGeneratedTitle] = useState("");
  const [generatedCaption, setGeneratedCaption] = useState("");
  const [hasGenerated, setHasGenerated] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setContext("");
    setGeneratedTitle(photo?.title ?? "");
    setGeneratedCaption(photo?.caption ?? "");
    setHasGenerated(false);
    setGenerating(false);
  }, [open, initialMode, photo?.title, photo?.caption]);

  const handleGenerate = async () => {
    if (!photo) return;
    setGenerating(true);
    try {
      const res = await generateDocumentationPhotoCopyAction({
        mode,
        imageUrl: photo.imageUrl,
        storageKey: photo.storageKey,
        category: photo.category,
        categoryLabel: photo.categoryLabel,
        currentTitle: photo.title,
        currentCaption: photo.caption,
        context,
      });

      if (!res.success || !res.caption) {
        toast.error("AI generation failed", {
          description: res.error ?? "Please try again or refine the photo context.",
        });
        return;
      }

      if (mode === "title_and_caption" && res.title) {
        setGeneratedTitle(res.title);
      }
      setGeneratedCaption(res.caption);
      setHasGenerated(true);
    } catch (err) {
      toast.error("AI generation failed", {
        description: err instanceof Error ? err.message : "Unexpected error while calling Gemini.",
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleApply = () => {
    const cleanCaption = generatedCaption.trim();
    if (!cleanCaption) return;

    if (mode === "title_and_caption") {
      onApply({
        title: generatedTitle.trim() || photo?.title || "",
        caption: cleanCaption,
      });
    } else {
      onApply({ caption: cleanCaption });
    }

    toast.success("AI copy applied to photo", {
      description: "Remember to save your changes to publish them live.",
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            Generate Photo Copy with AI
          </DialogTitle>
          <DialogDescription>
            Add optional context about this photo (speaker, session, or visual details to highlight) for more accurate
            vendor guidance.
          </DialogDescription>
        </DialogHeader>

        {photo && (
          <div className="space-y-4">
            {/* Photo preview & mode selector */}
            <div className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-3 sm:flex-row sm:items-center">
              <div className="relative h-20 w-full shrink-0 overflow-hidden rounded-md border bg-muted sm:w-28">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.imageUrl} alt={photo.title || "Example photo"} className="size-full object-cover" />
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className="text-[11px]">
                    {photo.categoryLabel}
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={mode === "title_and_caption" ? "default" : "outline"}
                    className="h-7 px-2.5 text-xs"
                    disabled={generating}
                    onClick={() => setMode("title_and_caption")}
                  >
                    Title &amp; Caption
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={mode === "caption_only" ? "default" : "outline"}
                    className="h-7 px-2.5 text-xs"
                    disabled={generating}
                    onClick={() => setMode("caption_only")}
                  >
                    Caption Only
                  </Button>
                </div>
              </div>
            </div>

            {/* Context input */}
            <div className="space-y-1.5">
              <Label htmlFor="photo-ai-context" className="text-xs font-medium">
                Photo Context (Optional)
              </Label>
              <Textarea
                id="photo-ai-context"
                rows={3}
                maxLength={600}
                value={context}
                onChange={(e) => setContext(e.target.value)}
                disabled={generating}
                placeholder="e.g., DevFest Jakarta keynote speaker Ibnu on stage with clean brightness, readable slide, and GDG Jakarta watermark in the bottom-right corner."
                className="text-xs"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span>Gemini also inspects the photo image when available.</span>
                <span className="shrink-0">{context.length}/600</span>
              </div>
            </div>

            {/* Loading skeleton or generated result */}
            {generating ? (
              <div aria-busy="true" className="space-y-3 rounded-lg border bg-muted/20 p-3">
                {mode === "title_and_caption" && (
                  <div className="space-y-1.5">
                    <Skeleton className="h-3.5 w-16" />
                    <Skeleton className="h-8 w-full" />
                  </div>
                )}
                <div className="space-y-1.5">
                  <Skeleton className="h-3.5 w-20" />
                  <Skeleton className="h-16 w-full" />
                </div>
              </div>
            ) : (
              hasGenerated && (
                <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
                  {mode === "title_and_caption" && (
                    <div className="space-y-1">
                      <Label htmlFor="photo-ai-title" className="text-xs">
                        Generated Title
                      </Label>
                      <Input
                        id="photo-ai-title"
                        value={generatedTitle}
                        onChange={(e) => setGeneratedTitle(e.target.value)}
                        className="h-8 text-xs"
                      />
                    </div>
                  )}
                  <div className="space-y-1">
                    <Label htmlFor="photo-ai-caption" className="text-xs">
                      Generated Caption
                    </Label>
                    <Textarea
                      id="photo-ai-caption"
                      rows={3}
                      value={generatedCaption}
                      onChange={(e) => setGeneratedCaption(e.target.value)}
                      className="text-xs"
                    />
                  </div>
                </div>
              )
            )}
          </div>
        )}

        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={generating}>
            Cancel
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={hasGenerated ? "outline" : "default"}
              size="sm"
              onClick={handleGenerate}
              disabled={generating || !photo}
            >
              {generating && (
                <>
                  <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                  Generating...
                </>
              )}
              {!generating && hasGenerated && (
                <>
                  <RefreshCw className="mr-1.5 size-3.5" />
                  Regenerate
                </>
              )}
              {!generating && !hasGenerated && (
                <>
                  <Sparkles className="mr-1.5 size-3.5" />
                  Generate
                </>
              )}
            </Button>
            {hasGenerated && !generating && (
              <Button type="button" size="sm" onClick={handleApply} disabled={!generatedCaption.trim()}>
                Apply to Photo
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
