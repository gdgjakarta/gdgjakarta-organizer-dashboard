"use client";

import { useCallback, useMemo, useRef, useState } from "react";

import Link from "next/link";

import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  ExternalLink,
  FolderPlus,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";

import { FloatingSaveBar } from "@/app/(main)/dashboard/_components/floating-save-bar";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { UnsavedChangesDialog } from "@/components/unsaved-changes-dialog";
import { useHashTab } from "@/hooks/use-hash-tab";
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { DEFAULT_DOCUMENTATION_PHOTO_CATEGORIES } from "@/lib/content/defaults";
import { useDocumentationGuidelineContent } from "@/lib/content/hooks";
import type {
  DocumentationBestPhotoCriterion,
  DocumentationExamplePhoto,
  DocumentationFolderNode,
  DocumentationPhotoCategory,
  DocumentationPhotoCategoryOption,
  DocumentationPreEventTip,
} from "@/lib/content/types";
import type { MediaItem } from "@/lib/r2/types";
import { cn } from "@/lib/utils";
import type { DocumentationPhotoAiMode } from "@/server/documentation-guideline-ai-actions";

import { FolderTreeGraph } from "./folder-tree-graph";
import { PhotoAiDialog } from "./photo-ai-dialog";

const LIVE_PAGE_URL = "https://gdgjakarta.com/documentation-guideline";
const R2_EXAMPLES_PREFIX = "community-dashboard/documentation-guideline/examples";

function slugifyCategory(label: string): string {
  return label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function isValidHttpsUrl(value: string): boolean {
  if (!value.trim()) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function moveArrayItem<T>(items: T[], index: number, direction: "up" | "down"): T[] {
  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  const temp = next[index];
  next[index] = next[target];
  next[target] = temp;
  return next;
}

function updateFolderTreeNode(
  nodes: DocumentationFolderNode[],
  targetId: string,
  updater: (node: DocumentationFolderNode) => DocumentationFolderNode,
): DocumentationFolderNode[] {
  return nodes.map((node) => {
    if (node.id === targetId) {
      return updater(node);
    }
    if (node.children?.length) {
      return { ...node, children: updateFolderTreeNode(node.children, targetId, updater) };
    }
    return node;
  });
}

function addChildToFolderTree(
  nodes: DocumentationFolderNode[],
  parentId: string,
  newNode: DocumentationFolderNode,
): DocumentationFolderNode[] {
  return nodes.map((node) => {
    if (node.id === parentId) {
      return { ...node, children: [...(node.children ?? []), newNode] };
    }
    if (node.children?.length) {
      return { ...node, children: addChildToFolderTree(node.children, parentId, newNode) };
    }
    return node;
  });
}

function removeFolderTreeNode(nodes: DocumentationFolderNode[], targetId: string): DocumentationFolderNode[] {
  return nodes
    .filter((node) => node.id !== targetId)
    .map((node) =>
      node.children?.length ? { ...node, children: removeFolderTreeNode(node.children, targetId) } : node,
    );
}

function moveFolderTreeNode(
  nodes: DocumentationFolderNode[],
  targetId: string,
  direction: "up" | "down",
): DocumentationFolderNode[] {
  const idx = nodes.findIndex((n) => n.id === targetId);
  if (idx >= 0) {
    return moveArrayItem(nodes, idx, direction);
  }
  return nodes.map((node) =>
    node.children?.length ? { ...node, children: moveFolderTreeNode(node.children, targetId, direction) } : node,
  );
}

interface ExamplePhotoThumbnailProps {
  src: string;
  alt: string;
}

function ExamplePhotoThumbnail({ src, alt }: ExamplePhotoThumbnailProps) {
  const [loaded, setLoaded] = useState(false);
  const [errored, setErrored] = useState(false);

  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border bg-muted">
      {!loaded && !errored && <Skeleton className="absolute inset-0 h-full w-full rounded-none" />}
      {errored ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-3 text-center text-muted-foreground text-xs">
          <AlertTriangle className="size-4 text-amber-500" />
          <span>Preview unavailable</span>
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => setErrored(true)}
          className={cn(
            "h-full w-full object-cover transition-opacity duration-200",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </div>
  );
}

interface FolderNodeEditorProps {
  nodes: DocumentationFolderNode[];
  depth?: number;
  onUpdate: (id: string, patch: Partial<DocumentationFolderNode>) => void;
  onAddChild: (parentId: string) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: "up" | "down") => void;
}

function FolderNodeEditor({ nodes, depth = 0, onUpdate, onAddChild, onRemove, onMove }: FolderNodeEditorProps) {
  return (
    <div className={cn("space-y-2.5", depth > 0 && "mt-2 border-l-2 border-border/70 pl-3")}>
      {nodes.map((node, index) => (
        <div key={node.id} className="rounded-lg border bg-card/60 p-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
              <Input
                value={node.name}
                onChange={(e) => onUpdate(node.id, { name: e.target.value })}
                placeholder="Folder name"
                className="h-8 font-mono text-xs"
                aria-label="Folder name"
              />
              <Input
                value={node.note ?? ""}
                onChange={(e) => onUpdate(node.id, { note: e.target.value || undefined })}
                placeholder="Optional tag (e.g. 10 Photos ASAP)"
                className="h-8 text-xs"
                aria-label="Folder note"
              />
            </div>

            <div className="flex shrink-0 items-center justify-end gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                disabled={index === 0}
                onClick={() => onMove(node.id, "up")}
                title="Move up"
              >
                <ArrowUp className="size-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                disabled={index === nodes.length - 1}
                onClick={() => onMove(node.id, "down")}
                title="Move down"
              >
                <ArrowDown className="size-3.5" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 px-2 text-[11px]"
                onClick={() => onAddChild(node.id)}
                title="Add subfolder"
              >
                <FolderPlus className="size-3" />
                <span>Sub</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 text-destructive hover:text-destructive"
                onClick={() => onRemove(node.id)}
                title="Delete folder"
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          </div>

          {node.children && node.children.length > 0 && (
            <FolderNodeEditor
              nodes={node.children}
              depth={depth + 1}
              onUpdate={onUpdate}
              onAddChild={onAddChild}
              onRemove={onRemove}
              onMove={onMove}
            />
          )}
        </div>
      ))}
    </div>
  );
}

export function DocumentationGuidelineDashboard() {
  const { content, setContent, hasChanges, discardChanges, loading, saving, saveContent, resetToDefaults } =
    useDocumentationGuidelineContent();
  const [aiDialogPhoto, setAiDialogPhoto] = useState<DocumentationExamplePhoto | null>(null);
  const [aiDialogMode, setAiDialogMode] = useState<DocumentationPhotoAiMode>("title_and_caption");
  const [newCategoryLabel, setNewCategoryLabel] = useState("");

  const photoCategories = useMemo<DocumentationPhotoCategoryOption[]>(() => {
    const list = content.bestPhotosSpec.categories;
    return list && list.length > 0 ? list : DEFAULT_DOCUMENTATION_PHOTO_CATEGORIES;
  }, [content.bestPhotosSpec.categories]);

  const getCategoryLabel = useCallback(
    (category: DocumentationPhotoCategory): string => {
      return photoCategories.find((opt) => opt.value === category)?.label ?? photoCategories[0]?.label ?? "Speaker";
    },
    [photoCategories],
  );

  const handleAddCategory = () => {
    const trimmed = newCategoryLabel.trim();
    if (!trimmed) return;
    if (photoCategories.length >= 20) {
      toast.error("Maximum 20 photo categories allowed");
      return;
    }
    const slug = slugifyCategory(trimmed);
    if (!slug) {
      toast.error("Category name must include letters or numbers");
      return;
    }
    if (photoCategories.some((c) => c.value === slug || c.label.toLowerCase() === trimmed.toLowerCase())) {
      toast.error("A category with that name already exists");
      return;
    }
    const nextCategories = [...photoCategories, { value: slug, label: trimmed }];
    setContent({
      ...content,
      bestPhotosSpec: { ...content.bestPhotosSpec, categories: nextCategories },
    });
    setNewCategoryLabel("");
    toast.success(`Added category "${trimmed}"`);
  };

  const handleRenameCategory = (value: string, label: string) => {
    const nextCategories = photoCategories.map((c) => (c.value === value ? { ...c, label } : c));
    const nextPhotos = content.examplePhotos.map((p) => (p.category === value ? { ...p, categoryLabel: label } : p));
    setContent({
      ...content,
      bestPhotosSpec: { ...content.bestPhotosSpec, categories: nextCategories },
      examplePhotos: nextPhotos,
    });
  };

  const handleDeleteCategory = (value: string) => {
    if (photoCategories.length <= 1) {
      toast.error("At least one photo category is required");
      return;
    }
    const remaining = photoCategories.filter((c) => c.value !== value);
    const fallback = remaining[0];
    setContent({
      ...content,
      bestPhotosSpec: {
        ...content.bestPhotosSpec,
        categories: remaining,
        criteria: content.bestPhotosSpec.criteria.map((c) =>
          c.category === value ? { ...c, category: fallback.value } : c,
        ),
      },
      examplePhotos: content.examplePhotos.map((p) =>
        p.category === value ? { ...p, category: fallback.value, categoryLabel: fallback.label } : p,
      ),
    });
  };

  const {
    showPrompt: showUnsavedPrompt,
    setShowPrompt: setShowUnsavedPrompt,
    isSaving: isSavingAndLeaving,
    cancelNavigation,
    confirmDiscardAndLeave,
    confirmSaveAndLeave,
  } = useUnsavedChanges({
    hasChanges,
    onSave: async () => saveContent(content),
    onDiscard: discardChanges,
  });

  const [activeTab, setActiveTab] = useHashTab("overview");
  const [copiedLiveLink, setCopiedLiveLink] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [photoToDelete, setPhotoToDelete] = useState<DocumentationExamplePhoto | null>(null);

  // R2 upload state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);

  const handleCopyLiveLink = async () => {
    try {
      await navigator.clipboard.writeText(LIVE_PAGE_URL);
      setCopiedLiveLink(true);
      toast.success("Live Documentation Guideline link copied");
      setTimeout(() => setCopiedLiveLink(false), 2000);
    } catch {
      toast.error("Failed to copy link");
    }
  };

  const handleUploadFiles = useCallback(
    async (files: FileList | File[]) => {
      const imageFiles = Array.from(files).filter((file) => file.type.startsWith("image/"));
      if (imageFiles.length === 0) {
        toast.error("Please select image files (JPG, PNG, WebP)");
        return;
      }

      setUploadingCount(imageFiles.length);
      try {
        const formData = new FormData();
        formData.append("prefix", R2_EXAMPLES_PREFIX);
        for (const file of imageFiles) {
          formData.append("files", file);
        }

        const res = await fetch("/api/media/upload", {
          method: "POST",
          body: formData,
        });

        const data = (await res.json()) as {
          success?: boolean;
          items?: MediaItem[];
          errors?: string[];
          error?: string;
        };

        if (!res.ok || !data.success || !data.items) {
          throw new Error(data.error || "Upload failed");
        }

        const defaultCat = photoCategories[0]?.value ?? "speaker";
        const newPhotos: DocumentationExamplePhoto[] = data.items.map((item, idx) => {
          const cleanTitle = item.name.replace(/\.[^/.]+$/, "").replace(/[-_]+/g, " ");
          return {
            id: `example-${Date.now()}-${idx}`,
            title: cleanTitle || "Example Photo",
            caption: "",
            category: defaultCat,
            categoryLabel: getCategoryLabel(defaultCat),
            imageUrl: item.url,
            storageKey: item.key,
            order: content.examplePhotos.length + idx + 1,
            isActive: true,
          };
        });

        setContent((prev) => ({
          ...prev,
          examplePhotos: [...prev.examplePhotos, ...newPhotos],
        }));

        toast.success(`Uploaded ${newPhotos.length} example photo${newPhotos.length === 1 ? "" : "s"} to R2`);
        if (data.errors && data.errors.length > 0) {
          toast.warning(`Some files failed: ${data.errors.join(", ")}`);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to upload photos";
        toast.error(message);
      } finally {
        setUploadingCount(0);
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
      }
    },
    [content.examplePhotos.length, getCategoryLabel, photoCategories, setContent],
  );

  if (loading) {
    return (
      <div aria-busy="true" className="space-y-6 pb-24">
        <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-2">
            <Skeleton className="h-8 w-64 max-w-full" />
            <Skeleton className="h-4 w-80 max-w-full" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-8 w-32" />
          </div>
        </div>
        <div className="flex max-w-full gap-2 overflow-x-auto scrollbar-none">
          <Skeleton className="h-9 w-36 shrink-0" />
          <Skeleton className="h-9 w-36 shrink-0" />
          <Skeleton className="h-9 w-32 shrink-0" />
          <Skeleton className="h-9 w-32 shrink-0" />
          <Skeleton className="h-9 w-24 shrink-0" />
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Skeleton className="h-64 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  const albumUrlValid = isValidHttpsUrl(content.exampleAlbumUrl);

  return (
    <div className="space-y-6 pb-24">
      {/* Top Header & Actions Bar */}
      <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-bold text-foreground text-xl tracking-tight sm:text-2xl lg:text-3xl">
              Documentation Guideline
            </h1>
            <Badge variant="outline" className="hidden text-xs sm:inline-flex">
              Live Editor
            </Badge>
            {hasChanges && (
              <Badge
                variant="outline"
                className="inline-flex animate-in fade-in items-center gap-1.5 border-amber-500/40 bg-amber-500/10 font-medium text-amber-700 text-xs duration-200 dark:text-amber-300"
              >
                <span className="relative flex size-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
                  <span className="relative inline-flex size-1.5 rounded-full bg-amber-500" />
                </span>
                Unsaved Changes
              </Badge>
            )}
          </div>
          <p className="mt-1 text-muted-foreground text-xs sm:text-sm">
            Manage the GDG Jakarta vendor documentation brief, 10 Best Photos criteria, R2 example gallery, and folder
            tree.
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleCopyLiveLink()}
            className="flex-1 justify-center gap-1.5 text-xs sm:flex-none"
          >
            {copiedLiveLink ? (
              <>
                <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Copied Link</span>
              </>
            ) : (
              <>
                <Copy className="size-3.5" />
                <span>Copy Live Link</span>
              </>
            )}
          </Button>

          <Button variant="outline" size="sm" asChild className="flex-1 justify-center gap-1.5 text-xs sm:flex-none">
            <Link href="/documentation-guideline" target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-3.5" />
              <span>View Live Page</span>
            </Link>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setConfirmResetOpen(true)}
            className="flex-1 justify-center gap-1.5 text-muted-foreground text-xs hover:text-foreground sm:flex-none"
          >
            <RefreshCw className="size-3.5" />
            <span>Reset to Defaults</span>
          </Button>
        </div>
      </div>

      {/* Main 5-Tab Navigation */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <div className="w-full max-w-full overflow-x-auto scrollbar-none tabs-scroll-fade pb-1">
          <TabsList className="inline-flex h-9 w-max min-w-full justify-start gap-1 p-1 sm:min-w-0 sm:justify-center">
            <TabsTrigger value="overview" className="shrink-0 flex-none whitespace-nowrap px-3 py-1.5 text-xs sm:text-sm">
              Overview &amp; Pre-Event
            </TabsTrigger>
            <TabsTrigger value="best-photos" className="shrink-0 flex-none whitespace-nowrap px-3 py-1.5 text-xs sm:text-sm">
              Best Photos Criteria ({content.bestPhotosSpec.criteria.length})
            </TabsTrigger>
            <TabsTrigger value="example-photos" className="shrink-0 flex-none whitespace-nowrap px-3 py-1.5 text-xs sm:text-sm">
              Example Photos ({content.examplePhotos.length})
            </TabsTrigger>
            <TabsTrigger value="folder-structure" className="shrink-0 flex-none whitespace-nowrap px-3 py-1.5 text-xs sm:text-sm">
              Folder Structure
            </TabsTrigger>
            <TabsTrigger value="contact" className="shrink-0 flex-none whitespace-nowrap px-3 py-1.5 text-xs sm:text-sm">
              Contact
            </TabsTrigger>
          </TabsList>
        </div>

        {/* ── 1. Overview & Pre-Event Tab ── */}
        <TabsContent value="overview" className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Header Card */}
            <Card>
              <CardHeader className="p-4 sm:p-6">
                <CardTitle className="text-base">Hero &amp; Brief Header</CardTitle>
                <CardDescription className="text-xs">
                  Headline and vendor introduction displayed at the top of the public brief.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 p-4 pt-0 sm:p-6 sm:pt-0">
                <div className="space-y-1.5">
                  <Label htmlFor="doc-header-badge" className="text-xs">
                    Badge Label
                  </Label>
                  <Input
                    id="doc-header-badge"
                    value={content.header.badge}
                    onChange={(e) => setContent({ ...content, header: { ...content.header, badge: e.target.value } })}
                    placeholder="GDG Jakarta Documentation Brief"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="doc-header-title" className="text-xs">
                    Page Title
                  </Label>
                  <Input
                    id="doc-header-title"
                    value={content.header.title}
                    onChange={(e) => setContent({ ...content, header: { ...content.header, title: e.target.value } })}
                    placeholder="Documentation Guideline"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="doc-header-desc" className="text-xs">
                    Introduction Description
                  </Label>
                  <Textarea
                    id="doc-header-desc"
                    rows={3}
                    value={content.header.description}
                    onChange={(e) =>
                      setContent({ ...content, header: { ...content.header, description: e.target.value } })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="doc-header-note" className="text-xs">
                    Last Updated Note (Optional)
                  </Label>
                  <Input
                    id="doc-header-note"
                    value={content.header.lastUpdatedNote ?? ""}
                    onChange={(e) =>
                      setContent({ ...content, header: { ...content.header, lastUpdatedNote: e.target.value } })
                    }
                    placeholder="Official Google Developer Group Jakarta Media Standard"
                  />
                </div>
              </CardContent>
            </Card>

            {/* Organizer Google Drive Policy Card */}
            <Card>
              <CardHeader className="p-4 sm:p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <CardTitle className="text-base">Organizer Google Drive Policy</CardTitle>
                    <CardDescription className="text-xs">
                      Emphasizes that organizers provide the official Drive link (vendors must not create their own).
                    </CardDescription>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Label htmlFor="drive-policy-enabled" className="cursor-pointer text-xs">
                      Enabled
                    </Label>
                    <Switch
                      id="drive-policy-enabled"
                      checked={content.drivePolicy.enabled ?? true}
                      onCheckedChange={(checked) =>
                        setContent({ ...content, drivePolicy: { ...content.drivePolicy, enabled: checked } })
                      }
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 p-4 pt-0 sm:p-6 sm:pt-0">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="drive-policy-badge" className="text-xs">
                      Banner Badge
                    </Label>
                    <Input
                      id="drive-policy-badge"
                      value={content.drivePolicy.badge}
                      onChange={(e) =>
                        setContent({ ...content, drivePolicy: { ...content.drivePolicy, badge: e.target.value } })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="drive-policy-title" className="text-xs">
                      Policy Title
                    </Label>
                    <Input
                      id="drive-policy-title"
                      value={content.drivePolicy.title}
                      onChange={(e) =>
                        setContent({ ...content, drivePolicy: { ...content.drivePolicy, title: e.target.value } })
                      }
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="drive-policy-desc" className="text-xs">
                    Policy Description
                  </Label>
                  <Textarea
                    id="drive-policy-desc"
                    rows={3}
                    value={content.drivePolicy.description}
                    onChange={(e) =>
                      setContent({ ...content, drivePolicy: { ...content.drivePolicy, description: e.target.value } })
                    }
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="drive-do-items" className="text-xs">
                      Do Items (one per line)
                    </Label>
                    <Textarea
                      id="drive-do-items"
                      rows={3}
                      value={content.drivePolicy.doItems.join("\n")}
                      onChange={(e) =>
                        setContent({
                          ...content,
                          drivePolicy: {
                            ...content.drivePolicy,
                            doItems: e.target.value.split("\n").filter((l) => l.trim().length > 0),
                          },
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="drive-dont-items" className="text-xs">
                      Don&apos;t Items (one per line)
                    </Label>
                    <Textarea
                      id="drive-dont-items"
                      rows={3}
                      value={content.drivePolicy.dontItems.join("\n")}
                      onChange={(e) =>
                        setContent({
                          ...content,
                          drivePolicy: {
                            ...content.drivePolicy,
                            dontItems: e.target.value.split("\n").filter((l) => l.trim().length > 0),
                          },
                        })
                      }
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Pre-Event Planning Card */}
          <Card>
            <CardHeader className="p-4 sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-base">Pre-Event Planning &amp; Shot Selection</CardTitle>
                  <CardDescription className="text-xs">
                    Tips emphasizing shot planning and quality over quantity before the event starts.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    const newTip: DocumentationPreEventTip = {
                      id: `tip-${Date.now()}`,
                      title: "New Planning Tip",
                      description: "",
                      isActive: true,
                    };
                    setContent({
                      ...content,
                      preEventPlanning: {
                        ...content.preEventPlanning,
                        tips: [...content.preEventPlanning.tips, newTip],
                      },
                    });
                  }}
                  className="gap-1.5 text-xs"
                >
                  <Plus className="size-3.5" />
                  <span>Add Tip</span>
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-5 p-4 pt-0 sm:p-6 sm:pt-0">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="pre-event-title" className="text-xs">
                    Section Title
                  </Label>
                  <Input
                    id="pre-event-title"
                    value={content.preEventPlanning.title}
                    onChange={(e) =>
                      setContent({
                        ...content,
                        preEventPlanning: { ...content.preEventPlanning, title: e.target.value },
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pre-event-subtitle" className="text-xs">
                    Section Subtitle
                  </Label>
                  <Input
                    id="pre-event-subtitle"
                    value={content.preEventPlanning.subtitle}
                    onChange={(e) =>
                      setContent({
                        ...content,
                        preEventPlanning: { ...content.preEventPlanning, subtitle: e.target.value },
                      })
                    }
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pre-event-summary" className="text-xs">
                  Summary Callout
                </Label>
                <Textarea
                  id="pre-event-summary"
                  rows={2}
                  value={content.preEventPlanning.summary}
                  onChange={(e) =>
                    setContent({
                      ...content,
                      preEventPlanning: { ...content.preEventPlanning, summary: e.target.value },
                    })
                  }
                />
              </div>

              <div className="space-y-3">
                {content.preEventPlanning.tips.map((tip, index) => (
                  <div key={tip.id} className="space-y-3 rounded-xl border bg-muted/20 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="secondary" className="font-mono text-[11px]">
                        Tip #{index + 1}
                      </Badge>
                      <div className="flex items-center gap-1.5">
                        <Switch
                          checked={tip.isActive ?? true}
                          onCheckedChange={(checked) => {
                            const updated = content.preEventPlanning.tips.map((t) =>
                              t.id === tip.id ? { ...t, isActive: checked } : t,
                            );
                            setContent({
                              ...content,
                              preEventPlanning: { ...content.preEventPlanning, tips: updated },
                            });
                          }}
                          aria-label={`Toggle ${tip.title}`}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          disabled={index === 0}
                          onClick={() =>
                            setContent({
                              ...content,
                              preEventPlanning: {
                                ...content.preEventPlanning,
                                tips: moveArrayItem(content.preEventPlanning.tips, index, "up"),
                              },
                            })
                          }
                        >
                          <ArrowUp className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          disabled={index === content.preEventPlanning.tips.length - 1}
                          onClick={() =>
                            setContent({
                              ...content,
                              preEventPlanning: {
                                ...content.preEventPlanning,
                                tips: moveArrayItem(content.preEventPlanning.tips, index, "down"),
                              },
                            })
                          }
                        >
                          <ArrowDown className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-7 text-destructive hover:text-destructive"
                          onClick={() =>
                            setContent({
                              ...content,
                              preEventPlanning: {
                                ...content.preEventPlanning,
                                tips: content.preEventPlanning.tips.filter((t) => t.id !== tip.id),
                              },
                            })
                          }
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <Input
                        value={tip.title}
                        onChange={(e) => {
                          const updated = content.preEventPlanning.tips.map((t) =>
                            t.id === tip.id ? { ...t, title: e.target.value } : t,
                          );
                          setContent({
                            ...content,
                            preEventPlanning: { ...content.preEventPlanning, tips: updated },
                          });
                        }}
                        placeholder="Tip title"
                        className="text-xs sm:col-span-1"
                      />
                      <Textarea
                        rows={2}
                        value={tip.description}
                        onChange={(e) => {
                          const updated = content.preEventPlanning.tips.map((t) =>
                            t.id === tip.id ? { ...t, description: e.target.value } : t,
                          );
                          setContent({
                            ...content,
                            preEventPlanning: { ...content.preEventPlanning, tips: updated },
                          });
                        }}
                        placeholder="Tip description"
                        className="text-xs sm:col-span-2"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Photo Categories Manager */}
          <Card>
            <CardHeader className="flex flex-col gap-2 border-b p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
              <div className="space-y-0.5">
                <CardTitle className="text-sm sm:text-base">Photo Categories</CardTitle>
                <CardDescription className="text-xs">
                  Add, rename, or remove categories used in the gallery filter pills and criteria dropdowns.
                </CardDescription>
              </div>
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <Input
                  value={newCategoryLabel}
                  onChange={(e) => setNewCategoryLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCategory();
                    }
                  }}
                  placeholder="New category name..."
                  className="h-8 min-w-0 flex-1 text-xs sm:w-52"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAddCategory}
                  className="h-8 shrink-0 gap-1 text-xs"
                >
                  <Plus className="size-3.5" />
                  Add
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-4 sm:p-6">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {photoCategories.map((cat) => (
                  <div key={cat.value} className="flex items-center gap-1.5 rounded-lg border bg-muted/20 p-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <Input
                        value={cat.label}
                        onChange={(e) => handleRenameCategory(cat.value, e.target.value)}
                        className="h-7 bg-background text-xs"
                        aria-label={`Category label for ${cat.value}`}
                      />
                      <p className="truncate px-1 font-mono text-[10px] text-muted-foreground">{cat.value}</p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7 shrink-0 text-destructive hover:text-destructive"
                      disabled={photoCategories.length <= 1}
                      onClick={() => handleDeleteCategory(cat.value)}
                      title="Delete category"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── 2. Best Photos Criteria Tab ── */}
        <TabsContent value="best-photos" className="space-y-6">
          <Card>
            <CardHeader className="p-4 sm:p-6">
              <CardTitle className="text-base">10 Best Photos ASAP Highlight Settings</CardTitle>
              <CardDescription className="text-xs">
                Configure the target photo count, destination folder name, and ASAP delivery brief.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 p-4 pt-0 sm:p-6 sm:pt-0">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="best-badge" className="text-xs">
                    Highlight Badge
                  </Label>
                  <Input
                    id="best-badge"
                    value={content.bestPhotosSpec.badge}
                    onChange={(e) =>
                      setContent({
                        ...content,
                        bestPhotosSpec: { ...content.bestPhotosSpec, badge: e.target.value },
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="best-count" className="text-xs">
                    Target Photo Count
                  </Label>
                  <Input
                    id="best-count"
                    type="number"
                    min={1}
                    max={50}
                    value={content.bestPhotosSpec.targetCount}
                    onChange={(e) =>
                      setContent({
                        ...content,
                        bestPhotosSpec: {
                          ...content.bestPhotosSpec,
                          targetCount: Number(e.target.value) || 10,
                        },
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="best-folder" className="text-xs">
                    Target Folder Name
                  </Label>
                  <Input
                    id="best-folder"
                    value={content.bestPhotosSpec.targetFolderName}
                    onChange={(e) =>
                      setContent({
                        ...content,
                        bestPhotosSpec: { ...content.bestPhotosSpec, targetFolderName: e.target.value },
                      })
                    }
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="best-title" className="text-xs">
                  Section Title
                </Label>
                <Input
                  id="best-title"
                  value={content.bestPhotosSpec.title}
                  onChange={(e) =>
                    setContent({ ...content, bestPhotosSpec: { ...content.bestPhotosSpec, title: e.target.value } })
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="best-desc" className="text-xs">
                  ASAP Delivery Instructions
                </Label>
                <Textarea
                  id="best-desc"
                  rows={2}
                  value={content.bestPhotosSpec.description}
                  onChange={(e) =>
                    setContent({
                      ...content,
                      bestPhotosSpec: { ...content.bestPhotosSpec, description: e.target.value },
                    })
                  }
                />
              </div>
            </CardContent>
          </Card>

          {/* Photo Categories Manager */}
          <Card>
            <CardHeader className="flex flex-col gap-2 border-b p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
              <div className="space-y-0.5">
                <CardTitle className="text-sm sm:text-base">Photo Categories</CardTitle>
                <CardDescription className="text-xs">
                  Add, rename, or remove categories used in the gallery filter pills and criteria dropdowns.
                </CardDescription>
              </div>
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <Input
                  value={newCategoryLabel}
                  onChange={(e) => setNewCategoryLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCategory();
                    }
                  }}
                  placeholder="New category name..."
                  className="h-8 min-w-0 flex-1 text-xs sm:w-52"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAddCategory}
                  className="h-8 shrink-0 gap-1 text-xs"
                >
                  <Plus className="size-3.5" />
                  Add
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-4 sm:p-6">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {photoCategories.map((cat) => (
                  <div key={cat.value} className="flex items-center gap-1.5 rounded-lg border bg-muted/20 p-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <Input
                        value={cat.label}
                        onChange={(e) => handleRenameCategory(cat.value, e.target.value)}
                        className="h-7 bg-background text-xs"
                        aria-label={`Category label for ${cat.value}`}
                      />
                      <p className="truncate px-1 font-mono text-[10px] text-muted-foreground">{cat.value}</p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7 shrink-0 text-destructive hover:text-destructive"
                      disabled={photoCategories.length <= 1}
                      onClick={() => handleDeleteCategory(cat.value)}
                      title="Delete category"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 className="font-semibold text-foreground text-sm sm:text-base">Photo Criteria Cards</h2>
              <p className="text-muted-foreground text-xs">
                Requirements rendered as criteria cards on the public documentation brief.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                const newCriterion: DocumentationBestPhotoCriterion = {
                  id: `criterion-${Date.now()}`,
                  category: "speaker",
                  title: "New Criterion",
                  description: "",
                  requirements: [],
                  isActive: true,
                };
                setContent({
                  ...content,
                  bestPhotosSpec: {
                    ...content.bestPhotosSpec,
                    criteria: [...content.bestPhotosSpec.criteria, newCriterion],
                  },
                });
              }}
              className="shrink-0 gap-1.5 self-start text-xs sm:self-auto"
            >
              <Plus className="size-3.5" />
              <span>Add Criterion</span>
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {content.bestPhotosSpec.criteria.map((criterion, index) => (
              <Card key={criterion.id}>
                <CardHeader className="p-4 pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="outline" className="font-mono text-[11px]">
                      Criterion #{index + 1}
                    </Badge>
                    <div className="flex items-center gap-1">
                      <Switch
                        checked={criterion.isActive ?? true}
                        onCheckedChange={(checked) => {
                          const updated = content.bestPhotosSpec.criteria.map((c) =>
                            c.id === criterion.id ? { ...c, isActive: checked } : c,
                          );
                          setContent({
                            ...content,
                            bestPhotosSpec: { ...content.bestPhotosSpec, criteria: updated },
                          });
                        }}
                        aria-label={`Toggle ${criterion.title}`}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        disabled={index === 0}
                        onClick={() =>
                          setContent({
                            ...content,
                            bestPhotosSpec: {
                              ...content.bestPhotosSpec,
                              criteria: moveArrayItem(content.bestPhotosSpec.criteria, index, "up"),
                            },
                          })
                        }
                      >
                        <ArrowUp className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        disabled={index === content.bestPhotosSpec.criteria.length - 1}
                        onClick={() =>
                          setContent({
                            ...content,
                            bestPhotosSpec: {
                              ...content.bestPhotosSpec,
                              criteria: moveArrayItem(content.bestPhotosSpec.criteria, index, "down"),
                            },
                          })
                        }
                      >
                        <ArrowDown className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 text-destructive hover:text-destructive"
                        onClick={() =>
                          setContent({
                            ...content,
                            bestPhotosSpec: {
                              ...content.bestPhotosSpec,
                              criteria: content.bestPhotosSpec.criteria.filter((c) => c.id !== criterion.id),
                            },
                          })
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 p-4 pt-0">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Title</Label>
                      <Input
                        value={criterion.title}
                        onChange={(e) => {
                          const updated = content.bestPhotosSpec.criteria.map((c) =>
                            c.id === criterion.id ? { ...c, title: e.target.value } : c,
                          );
                          setContent({
                            ...content,
                            bestPhotosSpec: { ...content.bestPhotosSpec, criteria: updated },
                          });
                        }}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Category</Label>
                      <Select
                        value={criterion.category}
                        onValueChange={(value) => {
                          const updated = content.bestPhotosSpec.criteria.map((c) =>
                            c.id === criterion.id ? { ...c, category: value as DocumentationPhotoCategory } : c,
                          );
                          setContent({
                            ...content,
                            bestPhotosSpec: { ...content.bestPhotosSpec, criteria: updated },
                          });
                        }}
                      >
                        <SelectTrigger className="w-full text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent position="popper">
                          {photoCategories.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value} className="text-xs">
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs">Description</Label>
                    <Textarea
                      rows={2}
                      value={criterion.description}
                      onChange={(e) => {
                        const updated = content.bestPhotosSpec.criteria.map((c) =>
                          c.id === criterion.id ? { ...c, description: e.target.value } : c,
                        );
                        setContent({
                          ...content,
                          bestPhotosSpec: { ...content.bestPhotosSpec, criteria: updated },
                        });
                      }}
                      className="text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs">Requirements / Checklist Tags (comma separated)</Label>
                    <Input
                      value={criterion.requirements.join(", ")}
                      onChange={(e) => {
                        const reqs = e.target.value
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean);
                        const updated = content.bestPhotosSpec.criteria.map((c) =>
                          c.id === criterion.id ? { ...c, requirements: reqs } : c,
                        );
                        setContent({
                          ...content,
                          bestPhotosSpec: { ...content.bestPhotosSpec, criteria: updated },
                        });
                      }}
                      placeholder="Speaker Name, Speaker Title, Brightness, Event Watermark"
                      className="h-8 text-xs"
                    />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* ── 3. Example Photos Tab ── */}
        <TabsContent value="example-photos" className="space-y-6">
          <Card>
            <CardHeader className="flex flex-col gap-2 border-b p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base">Example Photos &amp; Reference Album</CardTitle>
                  <Badge variant="secondary" className="text-[11px] font-medium">
                    {content.examplePhotos.length} photos
                  </Badge>
                </div>
                <CardDescription className="text-xs">
                  Link the external Google Drive reference album and upload web-optimized gallery examples to Cloudflare
                  R2.
                </CardDescription>
              </div>
              <code className="max-w-full truncate rounded-md border bg-muted/50 px-2.5 py-1 font-mono text-[11px] text-muted-foreground">
                R2: {R2_EXAMPLES_PREFIX}
              </code>
            </CardHeader>

            <CardContent className="space-y-4 p-4 sm:p-6">
              {/* Reference Google Drive Album URL */}
              <div className="space-y-1.5">
                <Label htmlFor="example-album-url" className="text-xs font-medium">
                  Reference Google Drive Album URL (https://)
                </Label>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <Input
                    id="example-album-url"
                    type="url"
                    value={content.exampleAlbumUrl}
                    onChange={(e) => setContent({ ...content, exampleAlbumUrl: e.target.value })}
                    placeholder="https://drive.google.com/drive/folders/..."
                    className={cn("flex-1", !albumUrlValid && "border-destructive focus-visible:ring-destructive")}
                  />
                  {content.exampleAlbumUrl.trim() && albumUrlValid && (
                    <Button type="button" variant="outline" size="sm" asChild className="shrink-0 gap-1.5 text-xs">
                      <a href={content.exampleAlbumUrl.trim()} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="size-3.5" />
                        Open Album
                      </a>
                    </Button>
                  )}
                </div>
                {!albumUrlValid && <p className="text-destructive text-[11px]">URL must start with https://</p>}
              </div>

              {/* Compact Horizontal R2 Upload Dropzone */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void handleUploadFiles(e.target.files);
                  }
                }}
              />
              <section
                aria-label="Example photo dropzone"
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (e.dataTransfer.files?.length) {
                    void handleUploadFiles(e.dataTransfer.files);
                  }
                }}
                className={cn(
                  "flex flex-col items-start justify-between gap-3 rounded-xl border border-dashed bg-muted/20 px-4 py-3.5 transition-colors sm:flex-row sm:items-center",
                  isDragging
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-primary/50 hover:bg-muted/30",
                  uploadingCount > 0 && "pointer-events-none opacity-75",
                )}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    {uploadingCount > 0 ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <UploadCloud className="size-4" />
                    )}
                  </div>
                  <div className="min-w-0 space-y-0.5 text-left">
                    <p className="font-medium text-foreground text-xs sm:text-sm">
                      {uploadingCount > 0
                        ? `Uploading ${uploadingCount} photo${uploadingCount === 1 ? "" : "s"} to R2...`
                        : "Drag & drop example photos, or select files"}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Supports JPG, PNG, WebP. Remember to click Save Changes after uploading.
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  disabled={uploadingCount > 0}
                  onClick={(e) => {
                    e.stopPropagation();
                    fileInputRef.current?.click();
                  }}
                  className="w-full shrink-0 gap-1.5 text-xs sm:w-auto"
                >
                  <ImagePlus className="size-3.5" />
                  <span>Select Images</span>
                </Button>
              </section>
            </CardContent>
          </Card>

          {/* Photo Categories Manager */}
          <Card>
            <CardHeader className="flex flex-col gap-2 border-b p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
              <div className="space-y-0.5">
                <CardTitle className="text-sm sm:text-base">Photo Categories</CardTitle>
                <CardDescription className="text-xs">
                  Add, rename, or remove categories used in the gallery filter pills and criteria dropdowns.
                </CardDescription>
              </div>
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <Input
                  value={newCategoryLabel}
                  onChange={(e) => setNewCategoryLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCategory();
                    }
                  }}
                  placeholder="New category name..."
                  className="h-8 min-w-0 flex-1 text-xs sm:w-52"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAddCategory}
                  className="h-8 shrink-0 gap-1 text-xs"
                >
                  <Plus className="size-3.5" />
                  Add
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-4 sm:p-6">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {photoCategories.map((cat) => (
                  <div key={cat.value} className="flex items-center gap-1.5 rounded-lg border bg-muted/20 p-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <Input
                        value={cat.label}
                        onChange={(e) => handleRenameCategory(cat.value, e.target.value)}
                        className="h-7 bg-background text-xs"
                        aria-label={`Category label for ${cat.value}`}
                      />
                      <p className="truncate px-1 font-mono text-[10px] text-muted-foreground">{cat.value}</p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7 shrink-0 text-destructive hover:text-destructive"
                      disabled={photoCategories.length <= 1}
                      onClick={() => handleDeleteCategory(cat.value)}
                      title="Delete category"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Uploading Skeleton Placeholders */}
          {uploadingCount > 0 && (
            <div aria-busy="true" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: uploadingCount }).map((_, idx) => (
                <Card key={`uploading-skeleton-${idx}`} className="space-y-3 p-4">
                  <Skeleton className="aspect-[4/3] w-full rounded-lg" />
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </Card>
              ))}
            </div>
          )}

          {/* Photo Grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {content.examplePhotos.map((photo, index) => (
              <Card key={photo.id} className="flex flex-col justify-between overflow-hidden">
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="secondary" className="font-mono text-[11px]">
                      #{index + 1}
                    </Badge>
                    <div className="flex items-center gap-1">
                      <Switch
                        checked={photo.isActive ?? true}
                        onCheckedChange={(checked) => {
                          const updated = content.examplePhotos.map((p) =>
                            p.id === photo.id ? { ...p, isActive: checked } : p,
                          );
                          setContent({ ...content, examplePhotos: updated });
                        }}
                        aria-label={`Toggle ${photo.title}`}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        disabled={index === 0}
                        onClick={() =>
                          setContent({
                            ...content,
                            examplePhotos: moveArrayItem(content.examplePhotos, index, "up"),
                          })
                        }
                      >
                        <ArrowUp className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        disabled={index === content.examplePhotos.length - 1}
                        onClick={() =>
                          setContent({
                            ...content,
                            examplePhotos: moveArrayItem(content.examplePhotos, index, "down"),
                          })
                        }
                      >
                        <ArrowDown className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 text-destructive hover:text-destructive"
                        onClick={() => setPhotoToDelete(photo)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>

                  <ExamplePhotoThumbnail src={photo.imageUrl} alt={photo.title || "Example photo"} />

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 flex-1 gap-1 px-2 text-[11px]"
                      onClick={() => {
                        setAiDialogMode("title_and_caption");
                        setAiDialogPhoto(photo);
                      }}
                    >
                      <Sparkles className="size-3 text-primary" />
                      AI Title &amp; Caption
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 flex-1 gap-1 px-2 text-[11px]"
                      onClick={() => {
                        setAiDialogMode("caption_only");
                        setAiDialogPhoto(photo);
                      }}
                    >
                      <Sparkles className="size-3 text-primary" />
                      AI Caption
                    </Button>
                  </div>

                  <div className="space-y-2">
                    <div className="space-y-1">
                      <Label className="text-[11px]">Title</Label>
                      <Input
                        value={photo.title}
                        onChange={(e) => {
                          const updated = content.examplePhotos.map((p) =>
                            p.id === photo.id ? { ...p, title: e.target.value } : p,
                          );
                          setContent({ ...content, examplePhotos: updated });
                        }}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Category</Label>
                      <Select
                        value={photo.category}
                        onValueChange={(value) => {
                          const cat = value as DocumentationPhotoCategory;
                          const updated = content.examplePhotos.map((p) =>
                            p.id === photo.id ? { ...p, category: cat, categoryLabel: getCategoryLabel(cat) } : p,
                          );
                          setContent({ ...content, examplePhotos: updated });
                        }}
                      >
                        <SelectTrigger className="w-full text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent position="popper">
                          {photoCategories.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value} className="text-xs">
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Caption</Label>
                      <Textarea
                        rows={2}
                        value={photo.caption}
                        onChange={(e) => {
                          const updated = content.examplePhotos.map((p) =>
                            p.id === photo.id ? { ...p, caption: e.target.value } : p,
                          );
                          setContent({ ...content, examplePhotos: updated });
                        }}
                        placeholder="Explain what makes this shot a strong reference..."
                        className="text-xs"
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* ── 4. Folder Structure Tab ── */}
        <TabsContent value="folder-structure" className="space-y-6">
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
            {/* Left: Structured Node Editor */}
            <Card>
              <CardHeader className="p-4 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="text-base">Folder Tree Editor</CardTitle>
                    <CardDescription className="text-xs">
                      Configure the Google Drive folder hierarchy and notes for documentation teams.
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      const newNode: DocumentationFolderNode = {
                        id: `folder-${Date.now()}`,
                        name: "New Folder",
                        children: [],
                      };
                      setContent({
                        ...content,
                        folderStructure: {
                          ...content.folderStructure,
                          tree: [...content.folderStructure.tree, newNode],
                        },
                      });
                    }}
                    className="gap-1.5 text-xs"
                  >
                    <FolderPlus className="size-3.5" />
                    <span>Add Top Folder</span>
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 p-4 pt-0 sm:p-6 sm:pt-0">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="folder-section-title" className="text-xs">
                      Section Title
                    </Label>
                    <Input
                      id="folder-section-title"
                      value={content.folderStructure.title}
                      onChange={(e) =>
                        setContent({
                          ...content,
                          folderStructure: { ...content.folderStructure, title: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="folder-root-name" className="text-xs">
                      Root Folder Name
                    </Label>
                    <Input
                      id="folder-root-name"
                      value={content.folderStructure.rootName}
                      onChange={(e) =>
                        setContent({
                          ...content,
                          folderStructure: { ...content.folderStructure, rootName: e.target.value },
                        })
                      }
                      className="font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="folder-section-desc" className="text-xs">
                    Description
                  </Label>
                  <Textarea
                    id="folder-section-desc"
                    rows={2}
                    value={content.folderStructure.description}
                    onChange={(e) =>
                      setContent({
                        ...content,
                        folderStructure: { ...content.folderStructure, description: e.target.value },
                      })
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="folder-notes" className="text-xs">
                    Key Folder Notes (one per line)
                  </Label>
                  <Textarea
                    id="folder-notes"
                    rows={3}
                    value={content.folderStructure.notes.join("\n")}
                    onChange={(e) =>
                      setContent({
                        ...content,
                        folderStructure: {
                          ...content.folderStructure,
                          notes: e.target.value.split("\n").filter((l) => l.trim().length > 0),
                        },
                      })
                    }
                  />
                </div>

                <div className="border-t pt-4">
                  <Label className="mb-2 block text-xs">Hierarchy Nodes</Label>
                  <FolderNodeEditor
                    nodes={content.folderStructure.tree}
                    onUpdate={(id, patch) =>
                      setContent({
                        ...content,
                        folderStructure: {
                          ...content.folderStructure,
                          tree: updateFolderTreeNode(content.folderStructure.tree, id, (node) => ({
                            ...node,
                            ...patch,
                          })),
                        },
                      })
                    }
                    onAddChild={(parentId) =>
                      setContent({
                        ...content,
                        folderStructure: {
                          ...content.folderStructure,
                          tree: addChildToFolderTree(content.folderStructure.tree, parentId, {
                            id: `folder-${Date.now()}`,
                            name: "Subfolder",
                            children: [],
                          }),
                        },
                      })
                    }
                    onRemove={(id) =>
                      setContent({
                        ...content,
                        folderStructure: {
                          ...content.folderStructure,
                          tree: removeFolderTreeNode(content.folderStructure.tree, id),
                        },
                      })
                    }
                    onMove={(id, direction) =>
                      setContent({
                        ...content,
                        folderStructure: {
                          ...content.folderStructure,
                          tree: moveFolderTreeNode(content.folderStructure.tree, id, direction),
                        },
                      })
                    }
                  />
                </div>
              </CardContent>
            </Card>

            {/* Right: Live Sticky FolderTreeGraph Preview */}
            <div className="space-y-3 lg:sticky lg:top-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                  Live Graph Preview
                </span>
                <Badge variant="outline" className="text-[11px]">
                  Updates in real time
                </Badge>
              </div>
              <FolderTreeGraph
                rootName={content.folderStructure.rootName}
                nodes={content.folderStructure.tree}
                title={content.folderStructure.title}
                subtitle="Exact structure vendors see on /documentation-guideline"
              />
              {content.folderStructure.notes.length > 0 && (
                <Alert className="border-primary/20 bg-primary/5">
                  <AlertTitle className="text-xs font-semibold">Folder Notes Preview</AlertTitle>
                  <AlertDescription className="mt-1 space-y-1 text-xs text-muted-foreground">
                    {content.folderStructure.notes.map((note, idx) => (
                      <p key={idx}>• {note}</p>
                    ))}
                  </AlertDescription>
                </Alert>
              )}
            </div>
          </div>
        </TabsContent>

        {/* ── 5. Contact Tab ── */}
        <TabsContent value="contact" className="space-y-6">
          <Card>
            <CardHeader className="p-4 sm:p-6">
              <CardTitle className="text-base">Documentation PIC &amp; Support Contact</CardTitle>
              <CardDescription className="text-xs">
                Contact details shown at the bottom of the public documentation brief for vendors.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 p-4 pt-0 sm:p-6 sm:pt-0">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="doc-contact-title" className="text-xs">
                    Contact Headline
                  </Label>
                  <Input
                    id="doc-contact-title"
                    value={content.contact.title}
                    onChange={(e) => setContent({ ...content, contact: { ...content.contact, title: e.target.value } })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="doc-contact-pic" className="text-xs">
                    PIC / Team Name
                  </Label>
                  <Input
                    id="doc-contact-pic"
                    value={content.contact.picName ?? ""}
                    onChange={(e) =>
                      setContent({ ...content, contact: { ...content.contact, picName: e.target.value } })
                    }
                    placeholder="GDG Jakarta Documentation & Media Team"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="doc-contact-desc" className="text-xs">
                  Contact Description
                </Label>
                <Textarea
                  id="doc-contact-desc"
                  rows={2}
                  value={content.contact.description}
                  onChange={(e) =>
                    setContent({ ...content, contact: { ...content.contact, description: e.target.value } })
                  }
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="doc-contact-email" className="text-xs">
                    Official Email
                  </Label>
                  <Input
                    id="doc-contact-email"
                    type="email"
                    value={content.contact.email}
                    onChange={(e) => setContent({ ...content, contact: { ...content.contact, email: e.target.value } })}
                    placeholder="info@gdgjakarta.org"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="doc-contact-wa" className="text-xs">
                    WhatsApp / Phone (Optional)
                  </Label>
                  <Input
                    id="doc-contact-wa"
                    value={content.contact.whatsappOrPhone ?? ""}
                    onChange={(e) =>
                      setContent({ ...content, contact: { ...content.contact, whatsappOrPhone: e.target.value } })
                    }
                    placeholder="+62 ..."
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="doc-contact-ig" className="text-xs">
                    Instagram Handle
                  </Label>
                  <Input
                    id="doc-contact-ig"
                    value={content.contact.instagram}
                    onChange={(e) =>
                      setContent({ ...content, contact: { ...content.contact, instagram: e.target.value } })
                    }
                    placeholder="@gdgjakarta"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Photo Categories Manager */}
          <Card>
            <CardHeader className="flex flex-col gap-2 border-b p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
              <div className="space-y-0.5">
                <CardTitle className="text-sm sm:text-base">Photo Categories</CardTitle>
                <CardDescription className="text-xs">
                  Add, rename, or remove categories used in the gallery filter pills and criteria dropdowns.
                </CardDescription>
              </div>
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <Input
                  value={newCategoryLabel}
                  onChange={(e) => setNewCategoryLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCategory();
                    }
                  }}
                  placeholder="New category name..."
                  className="h-8 min-w-0 flex-1 text-xs sm:w-52"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAddCategory}
                  className="h-8 shrink-0 gap-1 text-xs"
                >
                  <Plus className="size-3.5" />
                  Add
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-4 sm:p-6">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {photoCategories.map((cat) => (
                  <div key={cat.value} className="flex items-center gap-1.5 rounded-lg border bg-muted/20 p-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <Input
                        value={cat.label}
                        onChange={(e) => handleRenameCategory(cat.value, e.target.value)}
                        className="h-7 bg-background text-xs"
                        aria-label={`Category label for ${cat.value}`}
                      />
                      <p className="truncate px-1 font-mono text-[10px] text-muted-foreground">{cat.value}</p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7 shrink-0 text-destructive hover:text-destructive"
                      disabled={photoCategories.length <= 1}
                      onClick={() => handleDeleteCategory(cat.value)}
                      title="Delete category"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Delete Example Photo Confirmation Dialog */}
      <AlertDialog open={Boolean(photoToDelete)} onOpenChange={(open) => !open && setPhotoToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this example photo?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes &quot;{photoToDelete?.title || "this photo"}&quot; from the Documentation Guideline gallery.
              Save changes to publish the update.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <AlertDialogCancel className="w-full sm:w-auto">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (photoToDelete) {
                  setContent({
                    ...content,
                    examplePhotos: content.examplePhotos.filter((p) => p.id !== photoToDelete.id),
                  });
                  setPhotoToDelete(null);
                }
              }}
              className="w-full bg-destructive text-destructive-foreground hover:bg-destructive/90 sm:w-auto"
            >
              Remove Photo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* AI Title & Caption Generator Dialog */}
      <PhotoAiDialog
        open={Boolean(aiDialogPhoto)}
        onOpenChange={(open) => {
          if (!open) setAiDialogPhoto(null);
        }}
        photo={aiDialogPhoto}
        initialMode={aiDialogMode}
        onApply={(result) => {
          if (!aiDialogPhoto) return;
          const updated = content.examplePhotos.map((p) =>
            p.id === aiDialogPhoto.id
              ? {
                  ...p,
                  ...(result.title !== undefined ? { title: result.title } : {}),
                  caption: result.caption,
                }
              : p,
          );
          setContent({ ...content, examplePhotos: updated });
        }}
      />

      {/* Reset to Defaults Confirmation Dialog */}
      <AlertDialog open={confirmResetOpen} onOpenChange={setConfirmResetOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset Documentation Guideline to defaults?</AlertDialogTitle>
            <AlertDialogDescription>
              This will overwrite all custom text, criteria, example photos, and folder structure with GDG
              Jakarta&apos;s default Documentation Guideline content.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <AlertDialogCancel className="w-full sm:w-auto">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="w-full sm:w-auto"
              onClick={() => {
                void resetToDefaults();
                setConfirmResetOpen(false);
              }}
            >
              Confirm Reset
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Unsaved Changes Warning Dialog */}
      <UnsavedChangesDialog
        open={showUnsavedPrompt}
        onOpenChange={setShowUnsavedPrompt}
        onCancel={cancelNavigation}
        onDiscard={confirmDiscardAndLeave}
        onSave={confirmSaveAndLeave}
        saving={isSavingAndLeaving}
        title="Unsaved Documentation Guideline Changes"
        description="You have unsaved changes in your Documentation Guideline configuration. If you leave without saving, your modifications will be discarded."
      />

      {/* Fixed Floating Bottom Save Bar */}
      <FloatingSaveBar
        isDirty={hasChanges}
        isSaving={saving}
        onSave={() => void saveContent(content)}
        onDiscard={discardChanges}
        discardLabel="Discard"
        saveLabel="Save Changes"
        savingLabel="Saving Guideline..."
        savedLabel="All Saved"
        statusInfo={`${content.bestPhotosSpec.criteria.length} Criteria, ${content.examplePhotos.length} Examples`}
        helperText="Updates will immediately reflect on /documentation-guideline."
      />
    </div>
  );
}
