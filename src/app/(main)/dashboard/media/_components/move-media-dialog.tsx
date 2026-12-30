"use client";

import * as React from "react";

import { CornerLeftUp, Folder, HardDrive, Loader2, Move } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { FolderItem, MediaItem } from "@/lib/r2/types";
import { normalizePrefix, splitStorageKey } from "@/lib/r2/utils";
import { bulkMoveMediaAction, moveMediaObjectAction } from "@/server/media-actions";

interface MoveMediaDialogProps {
  items: MediaItem[];
  currentPrefix: string;
  availableFolders: FolderItem[];
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

export function MoveMediaDialog({
  items,
  currentPrefix,
  availableFolders,
  isOpen,
  onOpenChange,
  onSuccess,
}: MoveMediaDialogProps) {
  const [selectedFolderPrefix, setSelectedFolderPrefix] = React.useState<string>("");
  const [isPending, setIsPending] = React.useState(false);

  const normalizedCurrent = normalizePrefix(items[0]?.folder ?? currentPrefix);

  React.useEffect(() => {
    if (isOpen && items.length > 0) {
      setSelectedFolderPrefix(normalizePrefix(items[0].folder));
    }
  }, [isOpen, items]);

  if (items.length === 0) return null;

  const isBulk = items.length > 1;
  const parentPrefix = normalizedCurrent ? splitStorageKey(normalizedCurrent).folder : "";
  const showParentOption = Boolean(normalizedCurrent && parentPrefix && parentPrefix !== normalizedCurrent);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFolderPrefix === normalizedCurrent) {
      onOpenChange(false);
      return;
    }

    const destLabel = selectedFolderPrefix ? `/${selectedFolderPrefix}` : "/Root";
    setIsPending(true);
    try {
      if (!isBulk) {
        const res = await moveMediaObjectAction(items[0].key, selectedFolderPrefix);
        if (res.success) {
          toast.success(`File moved to ${destLabel}`);
          onOpenChange(false);
          onSuccess();
        } else {
          toast.error(res.error ?? "Failed to move file");
        }
        return;
      }

      const res = await bulkMoveMediaAction(
        items.map((it) => it.key),
        selectedFolderPrefix,
      );
      if (res.success) {
        if (res.failedCount > 0) {
          toast.warning(`Moved ${res.movedCount} file(s) to ${destLabel}; ${res.failedCount} failed`);
        } else {
          toast.success(`Moved ${res.movedCount} file(s) to ${destLabel}`);
        }
        onOpenChange(false);
        onSuccess();
      } else {
        toast.error(res.error ?? "Failed to move selected files");
      }
    } catch {
      toast.error(isBulk ? "Error moving selected files" : "Error moving file");
    } finally {
      setIsPending(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Move className="h-5 w-5 text-primary" />
              {isBulk ? `Move (${items.length}) Files` : "Move File"}
            </DialogTitle>
            <DialogDescription>
              {isBulk ? (
                <>
                  Select destination folder to move{" "}
                  <span className="font-medium text-foreground">{items.length} selected files</span>.
                </>
              ) : (
                <>
                  Select destination folder to move file{" "}
                  <span className="break-all font-medium text-foreground">{items[0].name}</span>.
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <Label>Select Destination Directory</Label>
            <RadioGroup
              value={selectedFolderPrefix}
              onValueChange={setSelectedFolderPrefix}
              className="max-h-60 space-y-1.5 overflow-y-auto rounded-lg border p-2"
            >
              {/* Root option */}
              <div
                className={`flex min-w-0 items-center space-x-2.5 rounded-md p-2 transition-colors hover:bg-muted ${
                  selectedFolderPrefix === "" ? "bg-muted font-medium" : ""
                }`}
              >
                <RadioGroupItem value="" id="folder-root" className="shrink-0" />
                <Label
                  htmlFor="folder-root"
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 font-normal text-xs"
                >
                  <HardDrive className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">/ (Root Directory)</span>
                </Label>
              </div>

              {/* Parent directory option when nested */}
              {showParentOption && (
                <div
                  className={`flex min-w-0 items-center space-x-2.5 rounded-md p-2 transition-colors hover:bg-muted ${
                    selectedFolderPrefix === parentPrefix ? "bg-muted font-medium" : ""
                  }`}
                >
                  <RadioGroupItem value={parentPrefix} id="folder-parent" className="shrink-0" />
                  <Label
                    htmlFor="folder-parent"
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 truncate font-normal text-xs"
                  >
                    <CornerLeftUp className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">/{parentPrefix} (Parent)</span>
                  </Label>
                </div>
              )}

              {/* Subfolders */}
              {availableFolders.map((folder) => (
                <div
                  key={folder.prefix}
                  className={`flex min-w-0 items-center space-x-2.5 rounded-md p-2 transition-colors hover:bg-muted ${
                    selectedFolderPrefix === folder.prefix ? "bg-muted font-medium" : ""
                  }`}
                >
                  <RadioGroupItem value={folder.prefix} id={`folder-${folder.prefix}`} className="shrink-0" />
                  <Label
                    htmlFor={`folder-${folder.prefix}`}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 truncate font-normal text-xs"
                  >
                    <Folder className="h-4 w-4 shrink-0 fill-primary/20 text-primary" />
                    <span className="truncate">/{folder.prefix}</span>
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending || selectedFolderPrefix === normalizedCurrent}>
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {isBulk ? `Move ${items.length} Files` : "Move"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
