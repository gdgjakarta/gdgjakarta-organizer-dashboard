"use client";

import * as React from "react";

import { Check, Code, Copy, Download, Edit2, ExternalLink, Move, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { MediaItem } from "@/lib/r2/types";
import { formatFileSize } from "@/lib/r2/utils";
import { cn } from "@/lib/utils";

interface MediaDetailSheetProps {
  item: MediaItem | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onRename: (item: MediaItem) => void;
  onMove: (item: MediaItem) => void;
  onDelete: (item: MediaItem) => void;
}

export function MediaDetailSheet({ item, isOpen, onOpenChange, onRename, onMove, onDelete }: MediaDetailSheetProps) {
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);

  if (!item) return null;

  const fullUrl =
    typeof window !== "undefined" && item.url.startsWith("/") ? `${window.location.origin}${item.url}` : item.url;

  const copyToClipboard = (text: string, label: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedKey(label);
    toast.success(`${label} copied to clipboard`);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleDownload = () => {
    const downloadUrl = `${item.url}${item.url.includes("?") ? "&" : "?"}download=1`;
    window.open(downloadUrl, "_blank");
  };

  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-md">
        <SheetHeader className="gap-1.5 border-b px-6 pt-3 pb-5">
          <div className="flex items-center justify-between gap-2 pr-7">
            <Badge variant="outline" className="text-[11px] uppercase">
              {item.category}
            </Badge>
            <Button variant="ghost" size="icon-sm" asChild className="shrink-0">
              <a href={item.url} target="_blank" rel="noopener noreferrer" title="Open original URL">
                <ExternalLink className="h-4 w-4" />
              </a>
            </Button>
          </div>
          <SheetTitle className="truncate text-left font-semibold text-lg" title={item.name}>
            {item.name}
          </SheetTitle>
          <SheetDescription className="break-all text-left font-mono text-muted-foreground text-xs">
            {item.key}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-6 px-6 py-6">
          {/* Media Preview Box */}
          <div
            className={cn(
              "flex max-h-72 min-h-48 w-full items-center justify-center overflow-hidden rounded-lg border p-4",
              item.category === "image" ? "bg-transparency-grid" : "bg-muted/40",
            )}
          >
            {(() => {
              if (item.category === "image") {
                return (
                  // biome-ignore lint/performance/noImgElement: R2 asset direct preview
                  <img src={item.url} alt={item.name} className="max-h-64 w-auto max-w-full rounded object-contain" />
                );
              }
              if (item.category === "video") {
                return (
                  <video controls src={item.url} className="max-h-64 w-full rounded">
                    <track kind="captions" />
                  </video>
                );
              }
              if (item.category === "audio") {
                return (
                  <audio controls src={item.url} className="w-full">
                    <track kind="captions" />
                  </audio>
                );
              }
              return (
                <div className="flex flex-col items-center gap-2 p-6 text-center text-muted-foreground">
                  <span className="font-mono text-xs uppercase">{item.contentType}</span>
                  <p className="text-sm">Direct preview not available for this format</p>
                </div>
              );
            })()}
          </div>

          {/* Quick Embed Snippets */}
          <div className="flex flex-col gap-2.5 rounded-lg border bg-muted/20 p-4">
            <p className="font-medium text-foreground text-xs">Quick Embed Links</p>

            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground text-xs">Direct URL</span>
              <Button
                variant="outline"
                size="xs"
                onClick={() => copyToClipboard(fullUrl, "Direct URL")}
                className="gap-1 text-xs"
              >
                {copiedKey === "Direct URL" ? (
                  <Check className="h-3 w-3 text-emerald-500" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                Copy URL
              </Button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground text-xs">Markdown Tag</span>
              <Button
                variant="outline"
                size="xs"
                onClick={() => copyToClipboard(`![${item.name}](${fullUrl})`, "Markdown")}
                className="gap-1 text-xs"
              >
                {copiedKey === "Markdown" ? <Check className="h-3 w-3 text-emerald-500" /> : <Code className="h-3 w-3" />}
                Markdown
              </Button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground text-xs">HTML &lt;img&gt;</span>
              <Button
                variant="outline"
                size="xs"
                onClick={() => copyToClipboard(`<img src="${fullUrl}" alt="${item.name}" />`, "HTML")}
                className="gap-1 text-xs"
              >
                {copiedKey === "HTML" ? <Check className="h-3 w-3 text-emerald-500" /> : <Code className="h-3 w-3" />}
                HTML Tag
              </Button>
            </div>
          </div>

          {/* Technical Details */}
          <div className="space-y-2.5 text-xs">
            <p className="font-medium text-foreground">File Details</p>
            <div className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-4">
              <div className="min-w-0">
                <p className="text-muted-foreground">Size</p>
                <p className="font-medium font-mono">{formatFileSize(item.size)}</p>
              </div>
              <div className="min-w-0">
                <p className="text-muted-foreground">MIME Type</p>
                <p className="truncate font-medium font-mono" title={item.contentType}>
                  {item.contentType}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-muted-foreground">Uploaded</p>
                <p className="font-medium">
                  {new Date(item.updatedAt).toLocaleString("en-US", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-muted-foreground">ETag</p>
                <p className="truncate font-medium font-mono" title={item.etag}>
                  {item.etag ?? "—"}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Actions Footer */}
        <SheetFooter className="border-t px-6 py-5">
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" size="sm" onClick={() => onRename(item)} className="gap-1.5">
              <Edit2 className="h-3.5 w-3.5" /> Rename
            </Button>
            <Button variant="outline" size="sm" onClick={() => onMove(item)} className="gap-1.5">
              <Move className="h-3.5 w-3.5" /> Move
            </Button>
          </div>
          <Button variant="secondary" size="sm" onClick={handleDownload} className="w-full gap-1.5">
            <Download className="h-3.5 w-3.5" /> Download File
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              onOpenChange(false);
              onDelete(item);
            }}
            className="w-full gap-1.5"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete from R2
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
