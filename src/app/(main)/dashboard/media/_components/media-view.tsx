"use client";

import * as React from "react";

import { useRouter } from "next/navigation";

import {
  Download,
  FileArchive,
  FileText,
  FileVideo,
  FolderPlus,
  Grid,
  HardDrive,
  ImageIcon,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  Move,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";

import { Shimmer } from "@/components/shimmer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Kbd } from "@/components/ui/kbd";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useHashTab } from "@/hooks/use-hash-tab";
import { isExecutiveOrganizer } from "@/lib/auth-roles";
import type { FolderItem, MediaItem, R2DirectoryContent } from "@/lib/r2/types";
import { formatFileSize } from "@/lib/r2/utils";
import { fetchMediaDirectoryAction } from "@/server/media-actions";
import { useAuthStore } from "@/stores/auth/auth-provider";

import { BulkDeleteDialog } from "./bulk-delete-dialog";
import { CreateFolderDialog } from "./create-folder-dialog";
import { DeleteMediaDialog } from "./delete-media-dialog";
import { MediaBreadcrumbs } from "./media-breadcrumbs";
import { MediaDetailSheet } from "./media-detail-sheet";
import { FolderCard, MediaCard } from "./media-grid-item";
import { MediaListTable } from "./media-list-table";
import { MoveMediaDialog } from "./move-media-dialog";
import { RenameMediaDialog } from "./rename-media-dialog";
import { UploadMediaDialog } from "./upload-media-dialog";

interface MediaViewProps {
  initialContent: R2DirectoryContent;
}

export function MediaView({ initialContent }: MediaViewProps) {
  const user = useAuthStore((s) => s.user);
  const router = useRouter();

  React.useEffect(() => {
    if (user && !isExecutiveOrganizer(user)) {
      router.replace("/dashboard/member");
    }
  }, [user, router]);

  const [content, setContent] = React.useState<R2DirectoryContent>(initialContent);
  const [currentPrefix, setCurrentPrefix] = React.useState<string>(initialContent.currentPrefix);
  const [isLoading, setIsLoading] = React.useState(false);

  // Filters & display
  const [searchQuery, setSearchQuery] = React.useState("");
  const [categoryFilter, setCategoryFilter] = useHashTab<string>("all");
  const [viewMode, setViewMode] = React.useState<"grid" | "list">("grid");

  // Selection
  const [selectedKeys, setSelectedKeys] = React.useState<Set<string>>(new Set());

  // Dialog triggers
  const [isUploadOpen, setIsUploadOpen] = React.useState(false);
  const [isCreateFolderOpen, setIsCreateFolderOpen] = React.useState(false);
  const [previewItem, setPreviewItem] = React.useState<MediaItem | null>(null);
  const [renamingItem, setRenamingItem] = React.useState<MediaItem | null>(null);
  const [movingItems, setMovingItems] = React.useState<MediaItem[]>([]);
  const [deletingItem, setDeletingItem] = React.useState<MediaItem | null>(null);
  const [deletingFolder, setDeletingFolder] = React.useState<FolderItem | null>(null);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = React.useState(false);
  const [isBulkDownloading, setIsBulkDownloading] = React.useState(false);

  const searchInputRef = React.useRef<HTMLInputElement>(null);

  // Keyboard shortcut (⌘K) to focus search
  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const refreshDirectory = React.useCallback(
    async (prefixToLoad = currentPrefix) => {
      setIsLoading(true);
      try {
        const res = await fetchMediaDirectoryAction(prefixToLoad);
        if (res.success && res.data) {
          setContent(res.data);
          setCurrentPrefix(prefixToLoad);
          setSelectedKeys(new Set());
        } else {
          toast.error(res.error ?? "Failed to load R2 directory");
        }
      } catch {
        toast.error("Network error while loading files");
      } finally {
        setIsLoading(false);
      }
    },
    [currentPrefix],
  );

  const handleNavigate = (prefix: string) => {
    void refreshDirectory(prefix);
  };

  const toggleSelectKey = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    if (selectedKeys.size === filteredItems.length) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(filteredItems.map((i) => i.key)));
    }
  };

  // Filtered files based on search and category
  const filteredItems = React.useMemo(() => {
    return content.items.filter((item) => {
      const matchesSearch = item.name.toLowerCase().includes(searchQuery.toLowerCase().trim());
      const matchesCategory = categoryFilter === "all" || item.category === categoryFilter;
      return matchesSearch && matchesCategory;
    });
  }, [content.items, searchQuery, categoryFilter]);

  const filteredFolders = React.useMemo(() => {
    if (categoryFilter !== "all") return [];
    return content.folders.filter((f) => f.name.toLowerCase().includes(searchQuery.toLowerCase().trim()));
  }, [content.folders, searchQuery, categoryFilter]);

  // Aggregate stats
  const totalSizeBytes = React.useMemo(() => {
    return content.items.reduce((acc, it) => acc + it.size, 0);
  }, [content.items]);

  const selectedItems = React.useMemo(() => {
    return content.items.filter((item) => selectedKeys.has(item.key));
  }, [content.items, selectedKeys]);

  const handleBulkDownload = async () => {
    if (selectedItems.length === 0 || isBulkDownloading) return;

    if (selectedItems.length === 1) {
      const single = selectedItems[0];
      const downloadUrl = `${single.url}${single.url.includes("?") ? "&" : "?"}download=1`;
      window.open(downloadUrl, "_blank");
      return;
    }

    setIsBulkDownloading(true);
    try {
      const folderSegment = currentPrefix.replace(/\/+$/, "").split("/").filter(Boolean).pop();
      const archiveName = folderSegment ? `gdg-jakarta-${folderSegment}` : "gdg-jakarta-media";

      const response = await fetch("/api/media/bulk-download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keys: selectedItems.map((it) => it.key),
          archiveName,
        }),
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => null)) as { error?: string } | null;
        toast.error(errPayload?.error ?? "Failed to download selected files");
        return;
      }

      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = `${archiveName}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(blobUrl);

      toast.success(`Downloaded ${selectedItems.length} files as ${archiveName}.zip`);
    } catch {
      toast.error("Network error while downloading files");
    } finally {
      setIsBulkDownloading(false);
    }
  };

  if (user && !isExecutiveOrganizer(user)) {
    return null;
  }

  return (
    <div className="flex min-w-0 flex-col gap-6 p-4 md:p-6">
      {/* Header section */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-bold text-2xl text-foreground tracking-tight sm:text-3xl">Bucket Storage</h1>
            <Badge variant="outline" className="border-primary/30 text-primary text-xs">
              Cloudflare R2
            </Badge>
          </div>
          <p className="mt-1 text-muted-foreground text-sm">
            Manage directory folders, upload assets, organize media, and distribute GDG Jakarta CDN links.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void refreshDirectory(currentPrefix)}
            disabled={isLoading}
            className="gap-1.5"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={() => setIsCreateFolderOpen(true)} className="gap-1.5">
            <FolderPlus className="h-4 w-4" />
            New Folder
          </Button>
          <Button size="sm" onClick={() => setIsUploadOpen(true)} className="gap-1.5">
            <UploadCloud className="h-4 w-4" />
            Upload Files
          </Button>
        </div>
      </div>

      {/* Overview Stats Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="font-medium text-muted-foreground text-xs">Active Directory</CardTitle>
            <HardDrive className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="truncate font-bold font-mono text-foreground text-lg" title={currentPrefix || "/ (Root)"}>
              {currentPrefix ? `/${currentPrefix}` : "/ (Root)"}
            </div>
            <p className="mt-1 text-muted-foreground text-xs">Current storage location</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="font-medium text-muted-foreground text-xs">Total Subfolders</CardTitle>
            <FolderPlus className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="font-bold text-2xl text-foreground">{content.folders.length}</div>
            <p className="mt-1 text-muted-foreground text-xs">Folders in this directory</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="font-medium text-muted-foreground text-xs">Total Files</CardTitle>
            <Layers className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="font-bold text-2xl text-foreground">{content.items.length}</div>
            <p className="mt-1 text-muted-foreground text-xs">{filteredItems.length} files displayed</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="font-medium text-muted-foreground text-xs">Total File Size</CardTitle>
            <LayoutGrid className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="font-bold font-mono text-2xl text-foreground">{formatFileSize(totalSizeBytes)}</div>
            <p className="mt-1 text-muted-foreground text-xs">Accumulated size of this directory</p>
          </CardContent>
        </Card>
      </div>

      {/* Directory Navigation & Action Toolbar */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-4">
          {/* Breadcrumb row */}
          <div className="border-b pb-3">
            <MediaBreadcrumbs currentPrefix={currentPrefix} onNavigate={handleNavigate} />
          </div>

          {/* Search, Filter & View Mode controls */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 flex-1 flex-col gap-2 lg:flex-row lg:items-center">
              <InputGroup className="w-full lg:max-w-xs">
                <InputGroupAddon>
                  <Search className="h-4 w-4 text-muted-foreground" />
                </InputGroupAddon>
                <InputGroupInput
                  ref={searchInputRef}
                  placeholder="Search files or folders..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <InputGroupAddon>
                  <Kbd>⌘K</Kbd>
                </InputGroupAddon>
              </InputGroup>

              {/* Category Filter Tabs */}
              <div className="w-full max-w-full overflow-x-auto scrollbar-none tabs-scroll-fade pb-1 lg:w-auto lg:pb-0">
                <Tabs value={categoryFilter} onValueChange={setCategoryFilter}>
                  <TabsList className="inline-flex h-9 w-max justify-start">
                    <TabsTrigger value="all" className="shrink-0 flex-none whitespace-nowrap px-3">
                      All
                    </TabsTrigger>
                    <TabsTrigger value="image" className="shrink-0 flex-none whitespace-nowrap gap-1 px-3">
                      <ImageIcon className="h-3.5 w-3.5" /> Images
                    </TabsTrigger>
                    <TabsTrigger value="video" className="shrink-0 flex-none whitespace-nowrap gap-1 px-3">
                      <FileVideo className="h-3.5 w-3.5" /> Videos
                    </TabsTrigger>
                    <TabsTrigger value="document" className="shrink-0 flex-none whitespace-nowrap gap-1 px-3">
                      <FileText className="h-3.5 w-3.5" /> Documents
                    </TabsTrigger>
                    <TabsTrigger value="archive" className="shrink-0 flex-none whitespace-nowrap gap-1 px-3">
                      <FileArchive className="h-3.5 w-3.5" /> Archives
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>
            </div>

            {/* View Mode Toggle */}
            <div className="flex shrink-0 items-center justify-end gap-2">
              <div className="flex rounded-lg border bg-muted/40 p-0.5">
                <Button
                  variant={viewMode === "grid" ? "secondary" : "ghost"}
                  size="icon-xs"
                  onClick={() => setViewMode("grid")}
                  title="Grid View"
                >
                  <Grid className="h-4 w-4" />
                </Button>
                <Button
                  variant={viewMode === "list" ? "secondary" : "ghost"}
                  size="icon-xs"
                  onClick={() => setViewMode("list")}
                  title="List View"
                >
                  <List className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Floating/Sticky Bulk Selection Bar */}
      {selectedKeys.size > 0 && (
        <div className="sticky top-4 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/20 bg-background/95 p-3 shadow-lg backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default" className="text-xs">
              {selectedKeys.size} Selected
            </Badge>
            <span className="text-muted-foreground text-xs">Actions for selected items:</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="xs" onClick={() => setSelectedKeys(new Set())} className="text-xs">
              Deselect All
            </Button>
            <Button
              variant="outline"
              size="xs"
              onClick={() => void handleBulkDownload()}
              disabled={isBulkDownloading}
              className="gap-1 text-xs"
            >
              {isBulkDownloading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {selectedKeys.size > 1 ? `Download ZIP (${selectedKeys.size})` : "Download"}
            </Button>
            <Button
              variant="outline"
              size="xs"
              onClick={() => setMovingItems(selectedItems)}
              disabled={selectedItems.length === 0}
              className="gap-1 text-xs"
            >
              <Move className="h-3.5 w-3.5" />
              Move ({selectedKeys.size})
            </Button>
            <Button variant="destructive" size="xs" onClick={() => setIsBulkDeleteOpen(true)} className="gap-1 text-xs">
              <Trash2 className="h-3.5 w-3.5" />
              Delete ({selectedKeys.size}) Files
            </Button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      {(() => {
        if (isLoading) {
          return (
            <div
              className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
              role="status"
              aria-busy="true"
              aria-label="Loading files"
            >
              <Shimmer className="h-44 rounded-xl" />
              <Shimmer className="h-44 rounded-xl" />
              <Shimmer className="h-44 rounded-xl" />
              <Shimmer className="h-44 rounded-xl" />
              <Shimmer className="h-44 rounded-xl" />
              <Shimmer className="h-44 rounded-xl" />
              <Shimmer className="h-44 rounded-xl" />
              <Shimmer className="h-44 rounded-xl" />
            </div>
          );
        }

        if (filteredFolders.length === 0 && filteredItems.length === 0) {
          return (
            <Card className="flex min-h-72 flex-col items-center justify-center p-8 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-primary">
                <HardDrive className="h-8 w-8" />
              </div>
              <CardTitle className="mt-4 text-base">This directory is empty</CardTitle>
              <CardDescription className="mt-1 max-w-sm text-xs">
                There are no files or folders in this directory yet. Start by creating a new folder or uploading media.
              </CardDescription>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <Button variant="outline" size="sm" onClick={() => setIsCreateFolderOpen(true)} className="gap-1.5">
                  <FolderPlus className="h-4 w-4" /> New Folder
                </Button>
                <Button size="sm" onClick={() => setIsUploadOpen(true)} className="gap-1.5">
                  <UploadCloud className="h-4 w-4" /> Upload Files
                </Button>
              </div>
            </Card>
          );
        }

        if (viewMode === "grid") {
          return (
            <div className="space-y-6">
              {/* Folders Section in Grid */}
              {filteredFolders.length > 0 && (
                <div className="space-y-3">
                  <h2 className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                    Folders ({filteredFolders.length})
                  </h2>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                    {filteredFolders.map((folder) => (
                      <FolderCard
                        key={folder.prefix}
                        folder={folder}
                        onOpen={handleNavigate}
                        onDelete={(f) => setDeletingFolder(f)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Media Items in Grid */}
              {filteredItems.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                      Media Files ({filteredItems.length})
                    </h2>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={handleToggleSelectAll}
                      className="text-muted-foreground text-xs hover:text-foreground"
                    >
                      {selectedKeys.size === filteredItems.length ? "Deselect All" : "Select All"}
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                    {filteredItems.map((item) => (
                      <MediaCard
                        key={item.key}
                        item={item}
                        isSelected={selectedKeys.has(item.key)}
                        onToggleSelect={toggleSelectKey}
                        onPreview={(it) => setPreviewItem(it)}
                        onRename={(it) => setRenamingItem(it)}
                        onMove={(it) => setMovingItems([it])}
                        onDelete={(it) => setDeletingItem(it)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        }

        return (
          /* List / Table Mode */
          <MediaListTable
            folders={filteredFolders}
            items={filteredItems}
            selectedKeys={selectedKeys}
            onToggleSelect={toggleSelectKey}
            onToggleSelectAll={handleToggleSelectAll}
            onOpenFolder={handleNavigate}
            onDeleteFolder={(f) => setDeletingFolder(f)}
            onPreview={(it) => setPreviewItem(it)}
            onRename={(it) => setRenamingItem(it)}
            onMove={(it) => setMovingItems([it])}
            onDelete={(it) => setDeletingItem(it)}
          />
        );
      })()}

      {/* Modal Dialogs and Inspection Sheet */}
      <CreateFolderDialog
        currentPrefix={currentPrefix}
        isOpen={isCreateFolderOpen}
        onOpenChange={setIsCreateFolderOpen}
        onSuccess={() => void refreshDirectory(currentPrefix)}
      />

      <UploadMediaDialog
        currentPrefix={currentPrefix}
        isOpen={isUploadOpen}
        onOpenChange={setIsUploadOpen}
        onSuccess={() => void refreshDirectory(currentPrefix)}
      />

      <MediaDetailSheet
        item={previewItem}
        isOpen={Boolean(previewItem)}
        onOpenChange={(open) => !open && setPreviewItem(null)}
        onRename={(it) => setRenamingItem(it)}
        onMove={(it) => setMovingItems([it])}
        onDelete={(it) => setDeletingItem(it)}
      />

      <RenameMediaDialog
        item={renamingItem}
        isOpen={Boolean(renamingItem)}
        onOpenChange={(open) => !open && setRenamingItem(null)}
        onSuccess={() => void refreshDirectory(currentPrefix)}
      />

      <MoveMediaDialog
        items={movingItems}
        currentPrefix={currentPrefix}
        availableFolders={content.folders}
        isOpen={movingItems.length > 0}
        onOpenChange={(open) => !open && setMovingItems([])}
        onSuccess={() => void refreshDirectory(currentPrefix)}
      />

      <DeleteMediaDialog
        item={deletingItem}
        folder={deletingFolder}
        isOpen={Boolean(deletingItem || deletingFolder)}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingItem(null);
            setDeletingFolder(null);
          }
        }}
        onSuccess={() => void refreshDirectory(currentPrefix)}
      />

      <BulkDeleteDialog
        selectedKeys={Array.from(selectedKeys)}
        isOpen={isBulkDeleteOpen}
        onOpenChange={setIsBulkDeleteOpen}
        onSuccess={() => void refreshDirectory(currentPrefix)}
      />
    </div>
  );
}
