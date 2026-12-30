"use client";

import * as React from "react";

import {
  AlertTriangle,
  ExternalLink,
  FileSpreadsheet,
  Folder,
  FolderOpen,
  HardDrive,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { listEventProgramFoldersAction, suggestEventDriveNamesAction } from "@/server/event-drive-actions";

const DEFAULT_ROOT_DRIVE_URL = "https://drive.google.com/drive/folders/1oVQvrA-rRAphHPN1P07a-Awr2HpZmNVf";

interface DriveFolderOption {
  id: string;
  name: string;
  url?: string;
}

export interface EventDriveSetupSectionProps {
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  programFolderId: string;
  programFolderName: string;
  onProgramFolderChange: (id: string, name: string) => void;
  folderName: string;
  onFolderNameChange: (name: string) => void;
  trixName: string;
  onTrixNameChange: (name: string) => void;
  eventTitle: string;
  startDate: string;
  isTest: boolean;
  disabled?: boolean;
  dialogOpen: boolean;
}

export function EventDriveSetupSection({
  enabled,
  onEnabledChange,
  programFolderId,
  programFolderName,
  onProgramFolderChange,
  folderName,
  onFolderNameChange,
  trixName,
  onTrixNameChange,
  eventTitle,
  startDate,
  isTest,
  disabled = false,
  dialogOpen,
}: EventDriveSetupSectionProps) {
  const [folders, setFolders] = React.useState<DriveFolderOption[]>([]);
  const [rootUrl, setRootUrl] = React.useState<string>(DEFAULT_ROOT_DRIVE_URL);
  const [isLoadingFolders, setIsLoadingFolders] = React.useState(false);
  const [isRefreshingFolders, setIsRefreshingFolders] = React.useState(false);
  const [isConfigured, setIsConfigured] = React.useState<boolean | null>(null);
  const [folderError, setFolderError] = React.useState<string | null>(null);

  const [isSuggesting, setIsSuggesting] = React.useState(false);
  const [aiReasoning, setAiReasoning] = React.useState<string | null>(null);
  const [suggestError, setSuggestError] = React.useState<string | null>(null);

  const hasFetchedRef = React.useRef(false);
  const folderNameManuallyEditedRef = React.useRef(false);
  const trixNameManuallyEditedRef = React.useRef(false);
  const suggestRequestIdRef = React.useRef(0);
  const latestOnFolderNameChangeRef = React.useRef(onFolderNameChange);
  const latestOnTrixNameChangeRef = React.useRef(onTrixNameChange);

  React.useEffect(() => {
    latestOnFolderNameChangeRef.current = onFolderNameChange;
    latestOnTrixNameChangeRef.current = onTrixNameChange;
  }, [onFolderNameChange, onTrixNameChange]);

  const fetchProgramFolders = React.useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setIsRefreshingFolders(true);
    } else {
      setIsLoadingFolders(true);
    }
    setFolderError(null);

    try {
      const res = await listEventProgramFoldersAction();
      if (res.rootUrl) {
        setRootUrl(res.rootUrl);
      }
      setIsConfigured(res.configured);
      if (res.success) {
        setFolders(res.folders);
      } else {
        setFolders([]);
        setFolderError(res.error || "Unable to load program folders from Google Drive.");
      }
    } catch (err) {
      setFolders([]);
      setFolderError(err instanceof Error ? err.message : "Failed to load Google Drive program folders.");
    } finally {
      setIsLoadingFolders(false);
      setIsRefreshingFolders(false);
    }
  }, []);

  React.useEffect(() => {
    if (!dialogOpen) {
      hasFetchedRef.current = false;
      folderNameManuallyEditedRef.current = false;
      trixNameManuallyEditedRef.current = false;
      setAiReasoning(null);
      setSuggestError(null);
      return;
    }

    if (!hasFetchedRef.current) {
      hasFetchedRef.current = true;
      void fetchProgramFolders(false);
    }
  }, [dialogOpen, fetchProgramFolders]);

  const runNameSuggestion = React.useCallback(
    async (options: { forceOverwrite?: boolean } = {}) => {
      const cleanTitle = eventTitle.trim();
      if (!programFolderId || !cleanTitle) return;

      const requestId = ++suggestRequestIdRef.current;
      setIsSuggesting(true);
      setSuggestError(null);

      try {
        const res = await suggestEventDriveNamesAction({
          programFolderId,
          programFolderName: programFolderName || undefined,
          eventTitle: cleanTitle,
          startDate: startDate || undefined,
        });

        if (requestId !== suggestRequestIdRef.current) return;

        if (res.success) {
          if (options.forceOverwrite || !folderNameManuallyEditedRef.current) {
            latestOnFolderNameChangeRef.current(res.folderName);
          }
          if (options.forceOverwrite || !trixNameManuallyEditedRef.current) {
            latestOnTrixNameChangeRef.current(res.trixName);
          }
          setAiReasoning(res.reasoning || null);
        } else {
          setSuggestError("Could not suggest names automatically. You can type them manually.");
        }
      } catch (err) {
        if (requestId !== suggestRequestIdRef.current) return;
        setSuggestError(err instanceof Error ? err.message : "Failed to generate Drive name suggestions.");
      } finally {
        if (requestId === suggestRequestIdRef.current) {
          setIsSuggesting(false);
        }
      }
    },
    [programFolderId, programFolderName, eventTitle, startDate],
  );

  // Debounced auto-generation (600ms) when programFolderId + eventTitle change
  React.useEffect(() => {
    if (!dialogOpen || !enabled) return;
    if (!programFolderId || !eventTitle.trim()) return;
    if (folderNameManuallyEditedRef.current && trixNameManuallyEditedRef.current) return;

    const timer = window.setTimeout(() => {
      void runNameSuggestion({ forceOverwrite: false });
    }, 600);

    return () => {
      window.clearTimeout(timer);
    };
  }, [dialogOpen, enabled, programFolderId, eventTitle, runNameSuggestion]);

  const handleRegenerate = () => {
    folderNameManuallyEditedRef.current = false;
    trixNameManuallyEditedRef.current = false;
    void runNameSuggestion({ forceOverwrite: true });
  };

  const handleFolderNameInput = (value: string) => {
    folderNameManuallyEditedRef.current = true;
    onFolderNameChange(value);
  };

  const handleTrixNameInput = (value: string) => {
    trixNameManuallyEditedRef.current = true;
    onTrixNameChange(value);
  };

  const previewFolderName = folderName.trim() || "<Event Folder Name>";
  const previewTrixName = trixName.trim() || "<Trix Name>";
  const canSuggest = Boolean(programFolderId && eventTitle.trim()) && !disabled && !isSuggesting;

  return (
    <div className="space-y-3 rounded-lg border bg-card p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 font-medium text-sm">
            <HardDrive className="size-4 shrink-0 text-primary" />
            <span>Create Shared Drive Workspace</span>
          </div>
          <p className="text-muted-foreground text-xs">
            Automatically create event folders and copy the Event Trix spreadsheet in the GDG Jakarta Shared Drive.
          </p>
        </div>
        <Switch
          checked={enabled}
          onCheckedChange={onEnabledChange}
          disabled={disabled}
          aria-label="Create Shared Drive Workspace"
        />
      </div>

      {isTest && enabled && (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-amber-700 text-xs dark:text-amber-300">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          <span>This event is marked as a Test Event. Drive workspace creation is enabled by your override.</span>
        </div>
      )}

      {enabled && (
        <div className="space-y-3 border-t pt-3">
          {/* Program folder selector row */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="drive-program-folder" className="text-xs">
                Program Folder *
              </Label>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void fetchProgramFolders(true)}
                  disabled={disabled || isLoadingFolders || isRefreshingFolders}
                  className="h-6 gap-1 px-2 text-muted-foreground text-xs hover:text-foreground"
                >
                  <RefreshCw className={isRefreshingFolders ? "size-3 animate-spin" : "size-3"} />
                  Refresh
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  asChild
                  className="h-6 gap-1 px-2 text-muted-foreground text-xs hover:text-foreground"
                >
                  <a href={rootUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="size-3" />
                    Open Root Drive
                  </a>
                </Button>
              </div>
            </div>

            {isLoadingFolders ? (
              <div
                className="space-y-2"
                role="status"
                aria-busy="true"
                aria-label="Loading Google Drive program folders"
              >
                <Skeleton className="h-9 w-full rounded-md" />
              </div>
            ) : isConfigured === false ? (
              <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-800 text-xs dark:text-amber-200">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <div className="space-y-1">
                  <div className="font-medium">Google Drive Service Account not configured</div>
                  <p className="text-amber-700/90 dark:text-amber-200/80">
                    {folderError ||
                      "Add GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON (or FIREBASE_SERVICE_ACCOUNT_JSON with Shared Drive access) to list program folders and provision workspaces."}
                  </p>
                </div>
              </div>
            ) : folderError ? (
              <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-2.5 text-destructive text-xs">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <div className="space-y-1">
                  <div className="font-medium">Failed to load program folders</div>
                  <p>{folderError}</p>
                </div>
              </div>
            ) : (
              <Select
                value={programFolderId}
                onValueChange={(value) => {
                  const selected = folders.find((f) => f.id === value);
                  onProgramFolderChange(value, selected?.name ?? "");
                }}
                disabled={disabled || folders.length === 0}
              >
                <SelectTrigger id="drive-program-folder" className="w-full bg-background">
                  <SelectValue
                    placeholder={
                      folders.length === 0 ? "No program folders found in Shared Drive" : "Select program folder..."
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {folders.map((folder) => (
                    <SelectItem key={folder.id} value={folder.id}>
                      {folder.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {/* AI naming fields */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-muted-foreground text-xs uppercase tracking-wider">
                Workspace &amp; Trix Naming
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleRegenerate}
                disabled={!canSuggest}
                className="h-6 shrink-0 gap-1 px-2 text-primary text-xs hover:text-primary"
                title="Reset manual edits and regenerate both names with AI"
              >
                {isSuggesting ? <Loader2 className="size-3 animate-spin" /> : <Sparkles className="size-3" />}
                Regenerate with AI
              </Button>
            </div>

            {isSuggesting && !folderName.trim() && !trixName.trim() ? (
              <div
                className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                role="status"
                aria-busy="true"
                aria-label="Generating Drive names"
              >
                <div className="space-y-1.5">
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="h-9 w-full rounded-md" />
                </div>
                <div className="space-y-1.5">
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-9 w-full rounded-md" />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="drive-folder-name" className="text-xs">
                    Event Folder Name *
                  </Label>
                  <Input
                    id="drive-folder-name"
                    placeholder="e.g. GDG Jakarta Meetup 2026"
                    value={folderName}
                    onChange={(e) => handleFolderNameInput(e.target.value)}
                    disabled={disabled}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="drive-trix-name" className="text-xs">
                    Trix Spreadsheet Name
                  </Label>
                  <Input
                    id="drive-trix-name"
                    placeholder="e.g. [Trix] GDG Jakarta Meetup 2026"
                    value={trixName}
                    onChange={(e) => handleTrixNameInput(e.target.value)}
                    disabled={disabled}
                  />
                </div>
              </div>
            )}

            {aiReasoning && (
              <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
                <Sparkles className="mt-0.5 size-3 shrink-0 text-primary" />
                <span>{aiReasoning}</span>
              </p>
            )}

            {suggestError && <p className="text-[11px] text-amber-600 dark:text-amber-400">{suggestError}</p>}
          </div>

          {/* Compact Folder Tree Preview */}
          <div className="space-y-2 rounded-md border bg-muted/20 p-2.5">
            <div className="font-medium text-[11px] text-muted-foreground uppercase tracking-wider">
              Folder Structure Preview
            </div>
            <div className="space-y-1 font-mono text-xs">
              <div className="flex items-center gap-1.5 font-medium text-foreground">
                <FolderOpen className="size-3.5 shrink-0 text-primary" />
                <span className="truncate">{previewFolderName}</span>
              </div>

              <div className="ml-2 space-y-1 border-border border-l pl-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-foreground">
                    <FolderOpen className="size-3.5 shrink-0 text-muted-foreground" />
                    <span>Documentationship</span>
                    <Badge variant="secondary" className="h-4 px-1.5 font-sans font-normal text-[10px]">
                      Highlights &amp; Media
                    </Badge>
                  </div>
                  <div className="ml-2 space-y-1 border-border border-l pl-3 text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Folder className="size-3 shrink-0" />
                      <span className="text-foreground">Best Photos</span>
                      <Badge variant="outline" className="h-4 px-1.5 font-sans font-normal text-[10px]">
                        Event Report
                      </Badge>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Folder className="size-3 shrink-0" />
                      <span>Video Highlight</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Folder className="size-3 shrink-0" />
                      <span>CAM [Photographer Name 1]</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Folder className="size-3 shrink-0" />
                      <span>CAM [Photographer Name 2]</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <Folder className="size-3.5 shrink-0" />
                  <span>Designship, Sponsorship, Registrationship, Speakership</span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-foreground">
                  <Folder className="size-3.5 shrink-0 text-muted-foreground" />
                  <span>Post-Event</span>
                  <Badge variant="outline" className="h-4 px-1.5 font-sans font-normal text-[10px]">
                    Event Report
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-foreground">
                  <FileSpreadsheet className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span className="truncate">{previewTrixName}</span>
                  <span className="font-sans text-[10px] text-muted-foreground">(copy of template sheet)</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
