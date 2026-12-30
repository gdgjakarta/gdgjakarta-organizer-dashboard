"use client";

import { type KeyboardEvent, useEffect, useId, useState } from "react";

import { Globe, Loader2, Search, Sparkles } from "lucide-react";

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

export interface SpeakerBioAiGeneratePayload {
  fullName: string;
  websiteUrl: string;
  linkedinUrl: string;
}

export interface SpeakerBioAiGenerateResult {
  success: boolean;
  bio?: string;
  sourcesUsed?: string[];
  websiteCrawled?: boolean;
  normalizedWebsiteUrl?: string;
  normalizedLinkedinUrl?: string;
  warning?: string;
  error?: string;
}

interface SpeakerBioAiDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialFullName: string;
  initialWebsiteUrl: string;
  initialLinkedinUrl: string;
  jobTitle?: string;
  company?: string;
  hasExistingBio?: boolean;
  onGenerate: (payload: SpeakerBioAiGeneratePayload) => Promise<SpeakerBioAiGenerateResult>;
  onApply: (result: {
    bio: string;
    fullName: string;
    websiteUrl: string;
    linkedinUrl: string;
    sourcesUsed: string[];
    websiteCrawled?: boolean;
    warning?: string;
  }) => void;
}

export function SpeakerBioAiDialog({
  open,
  onOpenChange,
  initialFullName,
  initialWebsiteUrl,
  initialLinkedinUrl,
  jobTitle,
  company,
  hasExistingBio = false,
  onGenerate,
  onApply,
}: SpeakerBioAiDialogProps) {
  const idPrefix = useId();
  const websiteId = `${idPrefix}-website`;
  const websiteHelpId = `${idPrefix}-website-help`;
  const fullNameId = `${idPrefix}-full-name`;
  const linkedinId = `${idPrefix}-linkedin`;

  const [fullNameInput, setFullNameInput] = useState(initialFullName);
  const [websiteInput, setWebsiteInput] = useState(initialWebsiteUrl);
  const [linkedinInput, setLinkedinInput] = useState(initialLinkedinUrl);
  const [errorMsg, setErrorMsg] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFullNameInput(initialFullName);
    setWebsiteInput(initialWebsiteUrl);
    setLinkedinInput(initialLinkedinUrl);
    setErrorMsg("");
  }, [open, initialFullName, initialWebsiteUrl, initialLinkedinUrl]);

  const trimmedWebsite = websiteInput.trim();
  const trimmedLinkedin = linkedinInput.trim();
  const trimmedName = fullNameInput.trim();
  const contextHint = [jobTitle?.trim(), company?.trim()].filter(Boolean).join(" · ");

  const handleGenerate = async () => {
    if (isGenerating) return;
    if (trimmedName.length < 2) {
      setErrorMsg("Please enter your full name so AI can research your public profile.");
      return;
    }

    setErrorMsg("");
    setIsGenerating(true);
    try {
      const res = await onGenerate({
        fullName: trimmedName,
        websiteUrl: trimmedWebsite,
        linkedinUrl: trimmedLinkedin,
      });

      if (!res.success || !res.bio) {
        setErrorMsg(res.error || "Could not generate a speaker bio. Try adding your personal website or LinkedIn URL.");
        return;
      }

      onApply({
        bio: res.bio,
        fullName: trimmedName,
        websiteUrl: res.normalizedWebsiteUrl ?? trimmedWebsite,
        linkedinUrl: res.normalizedLinkedinUrl ?? trimmedLinkedin,
        sourcesUsed: res.sourcesUsed ?? [],
        websiteCrawled: res.websiteCrawled,
        warning: res.warning,
      });
      onOpenChange(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to generate speaker bio.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void handleGenerate();
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (!isGenerating ? onOpenChange(next) : undefined)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            {hasExistingBio ? "Regenerate Speaker Bio with AI" : "Generate Speaker Bio with AI"}
          </DialogTitle>
          <DialogDescription>
            Enter your personal website if you have one. With a website, AI combines your site, LinkedIn profile, and
            Google Search. Leave it blank to generate from Google Search and LinkedIn using your full name.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={websiteId}>Personal Website / Portfolio (Optional)</Label>
            <Input
              id={websiteId}
              type="url"
              inputMode="url"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-describedby={websiteHelpId}
              placeholder="https://yourdomain.com"
              value={websiteInput}
              disabled={isGenerating}
              onChange={(e) => {
                setWebsiteInput(e.target.value);
                if (errorMsg) setErrorMsg("");
              }}
              onKeyDown={handleKeyDown}
            />
            <p id={websiteHelpId} className="text-muted-foreground text-xs">
              {trimmedWebsite
                ? "AI will combine your personal website, LinkedIn profile, and Google Search results."
                : "No website? AI will crawl public results from Google Search using your full name and LinkedIn."}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={fullNameId}>
              Full Name <span className="text-destructive">*</span>
            </Label>
            <Input
              id={fullNameId}
              autoComplete="name"
              placeholder="e.g. Budi Santoso"
              value={fullNameInput}
              disabled={isGenerating}
              onChange={(e) => {
                setFullNameInput(e.target.value);
                if (errorMsg) setErrorMsg("");
              }}
              onKeyDown={handleKeyDown}
              aria-invalid={Boolean(errorMsg && trimmedName.length < 2)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={linkedinId}>LinkedIn Profile URL (Optional)</Label>
            <Input
              id={linkedinId}
              type="url"
              inputMode="url"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="https://linkedin.com/in/your-profile"
              value={linkedinInput}
              disabled={isGenerating}
              onChange={(e) => {
                setLinkedinInput(e.target.value);
                if (errorMsg) setErrorMsg("");
              }}
              onKeyDown={handleKeyDown}
            />
          </div>

          <div className="space-y-2 rounded-lg border border-border/60 bg-muted/30 p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 font-medium text-muted-foreground text-xs">Sources to combine:</span>
              <Badge variant="secondary" className="gap-1 text-xs">
                <Search className="size-3" />
                Google Search
              </Badge>
              {trimmedLinkedin && (
                <Badge variant="secondary" className="text-xs">
                  LinkedIn
                </Badge>
              )}
              {trimmedWebsite && (
                <Badge variant="default" className="gap-1 text-xs">
                  <Globe className="size-3" />
                  Personal Website
                </Badge>
              )}
            </div>
            {contextHint && (
              <p className="text-muted-foreground text-xs">Using form context for disambiguation: {contextHint}</p>
            )}
          </div>

          {isGenerating && (
            <p role="status" aria-live="polite" className="flex items-center gap-2 text-primary text-xs">
              <Loader2 className="size-3.5 animate-spin shrink-0" />
              {trimmedWebsite
                ? "Combining your website, LinkedIn, and Google Search..."
                : "Searching Google & LinkedIn for your profile..."}
            </p>
          )}

          {errorMsg && (
            <p role="alert" className="font-medium text-destructive text-xs">
              {errorMsg}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isGenerating}>
            Cancel
          </Button>
          <Button type="button" onClick={handleGenerate} disabled={isGenerating} className="gap-1.5">
            {isGenerating ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            {isGenerating ? "Generating..." : hasExistingBio ? "Regenerate Bio" : "Generate Bio"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
