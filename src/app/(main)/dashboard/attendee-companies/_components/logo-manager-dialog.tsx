"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  Check,
  ClipboardPaste,
  CloudUpload,
  Globe,
  Link2,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { AttendeeCompanyItem, AttendeeCompanyLogoSource } from "@/lib/content/types";
import { isSafePublicLogoUrl, searchFigmaLogos } from "@/lib/partnership/attendee-companies";
import type { FigmaLogoCatalogEntry } from "@/lib/partnership/figma-logo-catalog";
import type { MediaItem } from "@/lib/r2/types";
import { cn } from "@/lib/utils";
import {
  exportFigmaNodeToR2Action,
  findCompanyLogoWithAiAction,
  importLogoUrlToR2Action,
} from "@/server/attendee-companies-actions";

const R2_PREFIX = "community-dashboard/attendee-companies";

interface LogoManagerDialogProps {
  company: AttendeeCompanyItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApplyLogo: (update: {
    logoUrl: string;
    logoSource: AttendeeCompanyLogoSource;
    storageKey?: string;
    figmaNodeId?: string;
    websiteUrl?: string;
  }) => void;
  onRemoveLogo?: () => void;
}

export function LogoManagerDialog({ company, open, onOpenChange, onApplyLogo, onRemoveLogo }: LogoManagerDialogProps) {
  const [activeTab, setActiveTab] = useState("figma");
  const [figmaQuery, setFigmaQuery] = useState("");
  const [exportingNodeId, setExportingNodeId] = useState<string | null>(null);

  const [aiSearching, setAiSearching] = useState(false);
  const [aiCandidates, setAiCandidates] = useState<string[]>([]);
  const [aiWebsite, setAiWebsite] = useState<string | undefined>(undefined);
  const [savingToR2Url, setSavingToR2Url] = useState<string | null>(null);

  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [urlInput, setUrlInput] = useState("");

  useEffect(() => {
    if (open && company) {
      setFigmaQuery(company.name);
      setUrlInput(company.logoUrl ?? "");
      setAiCandidates([]);
      setAiWebsite(company.websiteUrl);
      setActiveTab("figma");
    }
  }, [open, company]);

  const figmaMatches = useMemo(() => searchFigmaLogos(figmaQuery, 48), [figmaQuery]);

  const handleUploadFile = useCallback(
    async (file: File) => {
      if (!company) return;
      if (!file.type.startsWith("image/")) {
        toast.error("Please provide an image file (SVG, PNG, WebP, or JPG).");
        return;
      }

      setUploading(true);
      try {
        const formData = new FormData();
        formData.append("prefix", R2_PREFIX);
        const safeName =
          file.name && file.name !== "image.png"
            ? file.name
            : `${company.normalizedKey.replace(/\s+/g, "-") || "company"}-logo.${file.type.includes("svg") ? "svg" : file.type.includes("webp") ? "webp" : "png"}`;
        formData.append("file", new File([file], safeName, { type: file.type }));

        const res = await fetch("/api/media/upload", {
          method: "POST",
          body: formData,
        });
        const data = (await res.json()) as { success?: boolean; items?: MediaItem[]; error?: string };
        if (!res.ok || !data.success || !data.items?.[0]) {
          throw new Error(data.error ?? "Upload failed");
        }

        const uploaded = data.items[0];
        onApplyLogo({
          logoUrl: uploaded.url,
          logoSource: "upload",
          storageKey: uploaded.key,
        });
        toast.success(`Uploaded logo for ${company.name} to R2`);
        onOpenChange(false);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to upload logo.");
      } finally {
        setUploading(false);
      }
    },
    [company, onApplyLogo, onOpenChange],
  );

  // Support Ctrl+V / Cmd+V clipboard image paste anywhere inside the open dialog
  useEffect(() => {
    if (!open || !company) return;

    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void handleUploadFile(file);
            return;
          }
        }
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [open, company, handleUploadFile]);

  const handleSelectFigmaEntry = async (entry: FigmaLogoCatalogEntry) => {
    if (!company) return;
    if (entry.localSvgPath) {
      onApplyLogo({
        logoUrl: entry.localSvgPath,
        logoSource: "figma",
        figmaNodeId: entry.figmaNodeId,
      });
      toast.success(`Applied "${entry.name}" logo from Figma library`);
      onOpenChange(false);
      return;
    }

    setExportingNodeId(entry.figmaNodeId);
    try {
      const res = await exportFigmaNodeToR2Action({
        figmaNodeId: entry.figmaNodeId,
        companyName: company.name,
      });
      if (!res.success || !res.url) {
        toast.error(res.error ?? "Could not export logo from Figma.");
        return;
      }
      onApplyLogo({
        logoUrl: res.url,
        logoSource: "figma",
        storageKey: res.storageKey,
        figmaNodeId: entry.figmaNodeId,
      });
      toast.success(`Exported "${entry.name}" from Figma to R2`);
      onOpenChange(false);
    } finally {
      setExportingNodeId(null);
    }
  };

  const handleFindWithAi = async () => {
    if (!company) return;
    setAiSearching(true);
    try {
      const res = await findCompanyLogoWithAiAction({
        companyName: company.name,
        websiteUrl: company.websiteUrl,
        skipFigma: true,
      });
      if (!res.success || !res.candidates?.length) {
        toast.error(res.error ?? "No verified logo found on the internet.");
        setAiCandidates([]);
        return;
      }
      setAiCandidates(res.candidates);
      if (res.websiteUrl) setAiWebsite(res.websiteUrl);
      toast.success(`Found ${res.candidates.length} verified logo candidate(s)`);
    } finally {
      setAiSearching(false);
    }
  };

  const handleSaveExternalUrlToR2 = async (externalUrl: string, source: AttendeeCompanyLogoSource) => {
    if (!company) return;
    setSavingToR2Url(externalUrl);
    try {
      const res = await importLogoUrlToR2Action({
        imageUrl: externalUrl,
        companyName: company.name,
      });
      if (!res.success || !res.url) {
        toast.error(res.error ?? "Failed to copy logo into R2 bucket.");
        return;
      }
      onApplyLogo({
        logoUrl: res.url,
        logoSource: source === "ai_web" ? "ai_web" : "upload",
        storageKey: res.storageKey,
        websiteUrl: aiWebsite,
      });
      toast.success("Logo saved to R2 bucket and applied");
      onOpenChange(false);
    } finally {
      setSavingToR2Url(null);
    }
  };

  const handleApplyDirectUrl = () => {
    const trimmed = urlInput.trim();
    if (!isSafePublicLogoUrl(trimmed)) {
      toast.error("Please enter a valid public HTTPS image URL.");
      return;
    }
    onApplyLogo({
      logoUrl: trimmed,
      logoSource: "url",
    });
    toast.success("Logo URL applied");
    onOpenChange(false);
  };

  if (!company) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90dvh] flex flex-col overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 min-w-0">
            <span className="break-words">Manage Logo — {company.name}</span>
          </DialogTitle>
          <DialogDescription>
            Pick from the Figma Logo Library first, search online with AI, paste/upload directly to R2 (Ctrl+V / Cmd+V),
            or enter an image URL.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="min-w-0 flex-1 min-h-0 flex flex-col">
          <div className="w-full max-w-full overflow-x-auto scrollbar-none tabs-scroll-fade pb-1">
            <TabsList className="inline-flex h-9 w-max min-w-full justify-start sm:grid sm:w-full sm:grid-cols-4">
              <TabsTrigger value="figma" className="shrink-0 flex-none whitespace-nowrap px-3 text-xs sm:text-sm">
                Figma Library
              </TabsTrigger>
              <TabsTrigger value="ai" className="shrink-0 flex-none whitespace-nowrap px-3 text-xs sm:text-sm">
                Find with AI
              </TabsTrigger>
              <TabsTrigger value="upload" className="shrink-0 flex-none whitespace-nowrap px-3 text-xs sm:text-sm">
                Upload / Paste
              </TabsTrigger>
              <TabsTrigger value="url" className="shrink-0 flex-none whitespace-nowrap px-3 text-xs sm:text-sm">
                Image URL
              </TabsTrigger>
            </TabsList>
          </div>

          {/* 1. Figma Library Tab */}
          <TabsContent value="figma" className="mt-4 flex-1 min-h-0 flex flex-col gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={figmaQuery}
                onChange={(e) => setFigmaQuery(e.target.value)}
                placeholder="Search Figma Logo Library (e.g. BCA, Tokopedia, Telkomsel, GoPay)..."
                className="pl-9"
              />
            </div>

            <div className="grid max-h-[340px] grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3">
              {figmaMatches.length === 0 ? (
                <div className="col-span-full rounded-lg border border-dashed p-6 text-center text-muted-foreground text-sm">
                  No match in Figma Logo Library for &ldquo;{figmaQuery}&rdquo;. Try the{" "}
                  <button
                    type="button"
                    className="font-medium text-primary underline"
                    onClick={() => setActiveTab("ai")}
                  >
                    Find with AI
                  </button>{" "}
                  or{" "}
                  <button
                    type="button"
                    className="font-medium text-primary underline"
                    onClick={() => setActiveTab("upload")}
                  >
                    Upload / Paste
                  </button>{" "}
                  tab.
                </div>
              ) : (
                figmaMatches.map((entry) => {
                  const isSelected = company.figmaNodeId === entry.figmaNodeId && Boolean(company.logoUrl);
                  const isExporting = exportingNodeId === entry.figmaNodeId;
                  return (
                    <button
                      key={`${entry.slug}-${entry.figmaNodeId}`}
                      type="button"
                      disabled={isExporting}
                      onClick={() => void handleSelectFigmaEntry(entry)}
                      className={cn(
                        "group relative flex flex-col items-center justify-between gap-2 rounded-lg border bg-card p-3 text-left transition-all hover:border-primary/60 hover:bg-muted/40",
                        isSelected && "border-primary ring-1 ring-primary",
                      )}
                    >
                      <div className="flex h-12 w-full items-center justify-center rounded bg-background/80 p-1.5">
                        {entry.localSvgPath ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={entry.localSvgPath}
                            alt={entry.name}
                            className="max-h-10 max-w-full object-contain"
                          />
                        ) : (
                          <span className="text-[11px] text-muted-foreground">
                            {isExporting ? "Exporting..." : "Figma API Export"}
                          </span>
                        )}
                      </div>
                      <div className="w-full space-y-0.5">
                        <div className="truncate font-medium text-xs text-foreground">{entry.name}</div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-[10px] text-muted-foreground">{entry.category}</span>
                          {entry.localSvgPath ? (
                            <Badge variant="secondary" className="h-4 shrink-0 px-1 text-[9px]">
                              SVG Ready
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="h-4 shrink-0 px-1 text-[9px]">
                              API
                            </Badge>
                          )}
                        </div>
                      </div>
                      {isSelected && (
                        <span className="absolute top-1.5 right-1.5 rounded-full bg-primary p-0.5 text-primary-foreground">
                          <Check className="size-3" />
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </TabsContent>

          {/* 2. AI Internet Search Tab */}
          <TabsContent value="ai" className="mt-4 space-y-4">
            <div className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1">
                <p className="font-medium text-sm">Search the internet with Gemini AI</p>
                <p className="text-muted-foreground text-xs">
                  Finds official transparent SVG/PNG logos for <strong>{company.name}</strong> and verifies they load.
                </p>
              </div>
              <Button onClick={() => void handleFindWithAi()} disabled={aiSearching} className="shrink-0">
                {aiSearching ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" />
                    Searching...
                  </>
                ) : (
                  <>
                    <Sparkles className="mr-2 size-4" />
                    Find Logo with AI
                  </>
                )}
              </Button>
            </div>

            {aiCandidates.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {aiCandidates.map((candidate) => {
                  const isCopying = savingToR2Url === candidate;
                  return (
                    <div key={candidate} className="flex min-w-0 flex-col justify-between gap-3 rounded-lg border bg-card p-3">
                      <div className="flex h-20 items-center justify-center rounded-md bg-muted/40 p-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={candidate}
                          alt={`${company.name} candidate logo`}
                          className="max-h-14 max-w-full object-contain"
                        />
                      </div>
                      <p className="truncate text-[11px] text-muted-foreground" title={candidate}>
                        {candidate}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant="default"
                          className="flex-1"
                          disabled={isCopying}
                          onClick={() => void handleSaveExternalUrlToR2(candidate, "ai_web")}
                        >
                          {isCopying ? (
                            <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                          ) : (
                            <CloudUpload className="mr-1.5 size-3.5" />
                          )}
                          Save to R2
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isCopying}
                          onClick={() => {
                            onApplyLogo({
                              logoUrl: candidate,
                              logoSource: "ai_web",
                              websiteUrl: aiWebsite,
                            });
                            toast.success("AI logo applied");
                            onOpenChange(false);
                          }}
                        >
                          Use URL
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed p-6 text-center text-muted-foreground text-xs">
                <Globe className="mx-auto mb-2 size-6 opacity-50" />
                Click <strong>Find Logo with AI</strong> to search for official logos online.
              </div>
            )}
          </TabsContent>

          {/* 3. Upload / Copy-Paste to R2 Bucket Tab */}
          <TabsContent value="upload" className="mt-4 space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/svg+xml,image/png,image/webp,image/jpeg"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadFile(file);
                e.target.value = "";
              }}
            />
            <section
              aria-label="Logo upload dropzone"
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void handleUploadFile(file);
              }}
              className={cn(
                "flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-5 text-center transition-colors sm:p-8",
                isDragging ? "border-primary bg-primary/5" : "border-border bg-muted/20",
              )}
            >
              {uploading ? (
                <>
                  <Loader2 className="size-8 animate-spin text-primary" />
                  <p className="font-medium text-sm">Uploading logo to Cloudflare R2...</p>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <UploadCloud className="size-7" />
                    <ClipboardPaste className="size-6" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="font-medium text-sm">Paste an image (Ctrl+V / Cmd+V), drag & drop, or browse</p>
                    <p className="text-muted-foreground text-xs">
                      Uploads directly to <code className="break-all rounded bg-muted px-1 py-0.5">{R2_PREFIX}</code>. SVG or
                      transparent PNG recommended.
                    </p>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
                    Choose Logo File
                  </Button>
                </>
              )}
            </section>
          </TabsContent>

          {/* 4. Direct Image URL Tab */}
          <TabsContent value="url" className="mt-4 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="logo-direct-url">Logo Image URL (HTTPS)</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="logo-direct-url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://example.com/company-logo.svg"
                  className="min-w-0 flex-1"
                />
                <Button type="button" onClick={handleApplyDirectUrl} className="shrink-0">
                  <Link2 className="mr-1.5 size-4" />
                  Apply URL
                </Button>
              </div>
            </div>

            {isSafePublicLogoUrl(urlInput) && (
              <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
                <div className="flex h-20 items-center justify-center rounded bg-background p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={urlInput.trim()} alt="Logo URL preview" className="max-h-14 max-w-full object-contain" />
                </div>
                {urlInput.trim().startsWith("https://") && (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <span className="min-w-0 text-muted-foreground text-xs">
                      Optionally copy this external image into R2 so it never breaks.
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0"
                      disabled={savingToR2Url === urlInput.trim()}
                      onClick={() => void handleSaveExternalUrlToR2(urlInput.trim(), "upload")}
                    >
                      {savingToR2Url === urlInput.trim() ? (
                        <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                      ) : (
                        <CloudUpload className="mr-1.5 size-3.5" />
                      )}
                      Save Copy to R2
                    </Button>
                  </div>
                )}
              </div>
            )}
          </TabsContent>
        </Tabs>

        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          {company.logoUrl && onRemoveLogo ? (
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                onRemoveLogo();
                toast.success(`Removed logo for ${company.name}`);
                onOpenChange(false);
              }}
            >
              <Trash2 className="mr-1.5 size-3.5" />
              Remove Logo
            </Button>
          ) : (
            <span className="hidden sm:inline" />
          )}
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
