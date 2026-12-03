"use client";

import { useCallback, useEffect, useState } from "react";

import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Search,
  X,
} from "lucide-react";

import { Shimmer } from "@/components/shimmer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  clearCachedDocsAccessToken,
  type DriveFolderItem,
  GoogleDocsApiError,
  listDriveFolders,
  requestDocsAndDriveAccessToken,
} from "@/lib/google-drive/event-report-docs";

interface FolderBreadcrumbItem {
  id: string;
  name: string;
  webViewLink: string;
}

interface DriveFolderPickerProps {
  valueUrl?: string;
  valueName?: string;
  placeholder?: string;
  allowRootDefault?: boolean;
  userEmail?: string | null;
  onSelect: (folder: { url: string; name: string } | null) => void;
}

export function DriveFolderPicker({
  valueUrl,
  valueName,
  placeholder = "Select Google Drive Folder...",
  allowRootDefault = false,
  userEmail,
  onSelect,
}: DriveFolderPickerProps) {
  const [open, setOpen] = useState(false);
  const [pathStack, setPathStack] = useState<FolderBreadcrumbItem[]>([]);
  const [search, setSearch] = useState("");
  const [folders, setFolders] = useState<DriveFolderItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentFolder = pathStack.length > 0 ? pathStack[pathStack.length - 1] : null;

  const fetchFolders = useCallback(
    async (query: string, parentId?: string, forceConsent = false) => {
      setIsLoading(true);
      setError(null);
      try {
        if (forceConsent) clearCachedDocsAccessToken();
        let token = await requestDocsAndDriveAccessToken(userEmail, forceConsent);
        try {
          const items = await listDriveFolders(token, { searchQuery: query, parentId });
          setFolders(items);
        } catch (err) {
          if (!forceConsent && err instanceof GoogleDocsApiError && err.status === 401) {
            token = await requestDocsAndDriveAccessToken(userEmail, true);
            const items = await listDriveFolders(token, { searchQuery: query, parentId });
            setFolders(items);
          } else {
            throw err;
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load Google Drive folders.");
      } finally {
        setIsLoading(false);
      }
    },
    [userEmail],
  );

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      void fetchFolders(search, currentFolder?.id);
    }, 250);
    return () => clearTimeout(timer);
  }, [open, search, currentFolder?.id, fetchFolders]);

  const handleOpenFolder = (folder: DriveFolderItem) => {
    setPathStack((prev) => [...prev, { id: folder.id, name: folder.name, webViewLink: folder.webViewLink }]);
    setSearch("");
  };

  const handleBack = () => {
    setPathStack((prev) => prev.slice(0, -1));
    setSearch("");
  };

  const handleSelectCurrent = () => {
    if (currentFolder) {
      onSelect({
        url: currentFolder.webViewLink,
        name: pathStack.map((p) => p.name).join(" / "),
      });
      setOpen(false);
      return;
    }
    if (allowRootDefault) {
      onSelect(null);
      setOpen(false);
    }
  };

  const displayLabel = valueName || (valueUrl ? valueUrl : null);

  let footerLabel = "Open a folder to select";
  if (currentFolder) {
    footerLabel = `Current: ${currentFolder.name}`;
  } else if (allowRootDefault) {
    footerLabel = "Current: My Drive (Root)";
  }

  let selectButtonLabel = "Select Folder";
  if (currentFolder) {
    selectButtonLabel = "Select This Folder";
  } else if (allowRootDefault) {
    selectButtonLabel = "Use My Drive";
  }

  const renderFolderList = () => {
    if (isLoading) {
      return (
        <div className="space-y-1.5 py-1" role="status" aria-busy="true" aria-label="Loading Google Drive folders">
          <Shimmer className="h-9 w-full" />
          <Shimmer className="h-9 w-full" />
          <Shimmer className="h-9 w-full" />
          <Shimmer className="h-9 w-full" />
        </div>
      );
    }
    if (error) {
      return (
        <div className="space-y-2 rounded-md border border-destructive/30 bg-destructive/5 p-2.5 text-xs">
          <p className="text-destructive">{error}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 w-full text-xs"
            onClick={() => void fetchFolders(search, currentFolder?.id, true)}
          >
            Reconnect Google Drive
          </Button>
        </div>
      );
    }
    if (folders.length === 0) {
      return (
        <p className="py-6 text-center text-muted-foreground text-xs">
          {search.trim() ? "No folders match your search." : "No subfolders here."}
        </p>
      );
    }
    return folders.map((folder) => {
      const isSelected = valueUrl?.includes(folder.id) ?? false;
      return (
        <button
          key={folder.id}
          type="button"
          onClick={() => handleOpenFolder(folder)}
          className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-accent"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {folder.isSharedDrive ? (
              <HardDrive className="size-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
            ) : (
              <FolderOpen className="size-3.5 shrink-0 text-muted-foreground" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-medium">{folder.name}</span>
                {folder.isSharedDrive && (
                  <Badge variant="secondary" className="h-4 px-1 text-[9px]">
                    Shared Drive
                  </Badge>
                )}
              </div>
              {folder.modifiedTime && (
                <p className="truncate text-[10px] text-muted-foreground">
                  Modified {new Date(folder.modifiedTime).toLocaleDateString()}
                </p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {isSelected && <Check className="size-3.5 text-primary" />}
            <ChevronRight className="size-3.5 text-muted-foreground" />
          </div>
        </button>
      );
    });
  };

  return (
    <div className="flex items-center gap-1.5">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="h-9 flex-1 justify-between px-3 font-normal text-xs"
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              <FolderOpen className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">
                {displayLabel ?? <span className="text-muted-foreground">{placeholder}</span>}
              </span>
            </span>
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
          </Button>
        </PopoverTrigger>

        <PopoverContent align="start" className="w-[380px] p-0">
          {/* Navigation Header: Back + Breadcrumb */}
          <div className="flex items-center gap-1.5 border-b px-2.5 py-2">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={handleBack}
              disabled={pathStack.length === 0}
              title="Back to parent folder"
              aria-label="Back to parent folder"
              className="size-7 shrink-0"
            >
              <ArrowLeft className="size-3.5" />
            </Button>

            <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto text-xs whitespace-nowrap">
              <button
                type="button"
                onClick={() => {
                  setPathStack([]);
                  setSearch("");
                }}
                className={`rounded px-1.5 py-0.5 hover:bg-accent ${
                  pathStack.length === 0 ? "font-semibold text-foreground" : "text-muted-foreground"
                }`}
              >
                Drive
              </button>
              {pathStack.map((crumb, idx) => {
                const isLast = idx === pathStack.length - 1;
                return (
                  <div key={crumb.id} className="flex items-center gap-1 min-w-0">
                    <ChevronRight className="size-3 shrink-0 text-muted-foreground" />
                    <button
                      type="button"
                      onClick={() => {
                        setPathStack((prev) => prev.slice(0, idx + 1));
                        setSearch("");
                      }}
                      className={`max-w-[110px] truncate rounded px-1.5 py-0.5 hover:bg-accent ${
                        isLast ? "font-semibold text-foreground" : "text-muted-foreground"
                      }`}
                      title={crumb.name}
                    >
                      {crumb.name}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Search Input */}
          <div className="p-2 pb-1.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted-foreground" />
              <Input
                placeholder="Search all folders..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8 pl-8 text-xs"
              />
            </div>
          </div>

          {/* Folder List */}
          <div className="max-h-60 space-y-1 overflow-y-auto px-2 pb-2">{renderFolderList()}</div>

          {/* Sticky Footer: Select This Folder */}
          <div className="flex items-center justify-between gap-2 border-t bg-muted/30 px-2.5 py-2">
            <span className="min-w-0 truncate text-[11px] text-muted-foreground">{footerLabel}</span>
            <Button
              type="button"
              size="sm"
              disabled={!currentFolder && !allowRootDefault}
              onClick={handleSelectCurrent}
              className="h-7 shrink-0 gap-1 text-xs"
            >
              <Check className="size-3" />
              {selectButtonLabel}
            </Button>
          </div>
        </PopoverContent>
      </Popover>

      {valueUrl ? (
        <>
          <Button asChild type="button" variant="ghost" size="icon-sm" title="Open Google Drive Folder">
            <a href={valueUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-3.5 text-muted-foreground" />
            </a>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => onSelect(null)}
            title="Clear selected folder"
            aria-label="Clear selected folder"
          >
            <X className="size-3.5 text-muted-foreground" />
          </Button>
        </>
      ) : null}
    </div>
  );
}
