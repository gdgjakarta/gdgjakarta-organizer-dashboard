"use client";

import { useMemo, useState } from "react";

import { Check, Copy, Folder, FolderOpen, FolderTree } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { DocumentationFolderNode } from "@/lib/content/types";
import { cn } from "@/lib/utils";

export interface FolderTreeGraphProps {
  rootName: string;
  nodes: DocumentationFolderNode[];
  title?: string;
  subtitle?: string;
  showCopyButton?: boolean;
  className?: string;
}

interface FlattenedTreeRow {
  id: string;
  prefix: string;
  connector: string;
  name: string;
  note?: string;
  hasChildren: boolean;
  isHighlighted: boolean;
}

function flattenTree(nodes: DocumentationFolderNode[], parentPrefix = ""): FlattenedTreeRow[] {
  const rows: FlattenedTreeRow[] = [];
  nodes.forEach((node, index) => {
    const isLast = index === nodes.length - 1;
    const connector = isLast ? "└── " : "├── ";
    const childPrefix = `${parentPrefix}${isLast ? "    " : "│   "}`;
    const hasChildren = Boolean(node.children && node.children.length > 0);
    const isHighlighted = node.name.trim().toLowerCase() === "best photos";

    rows.push({
      id: node.id,
      prefix: parentPrefix,
      connector,
      name: node.name,
      note: node.note,
      hasChildren,
      isHighlighted,
    });

    if (node.children && node.children.length > 0) {
      rows.push(...flattenTree(node.children, childPrefix));
    }
  });
  return rows;
}

export function buildAsciiFolderTree(rootName: string, nodes: DocumentationFolderNode[]): string {
  const rows = flattenTree(nodes);
  const lines = [`${rootName || "Root"}/`];
  for (const row of rows) {
    const noteSuffix = row.note ? `  [${row.note}]` : "";
    lines.push(`${row.prefix}${row.connector}${row.name}${noteSuffix}`);
  }
  return lines.join("\n");
}

export function FolderTreeGraph({
  rootName,
  nodes,
  title = "Google Drive Folder Structure",
  subtitle,
  showCopyButton = true,
  className,
}: FolderTreeGraphProps) {
  const [copied, setCopied] = useState(false);

  const rows = useMemo(() => flattenTree(nodes), [nodes]);
  const asciiTree = useMemo(() => buildAsciiFolderTree(rootName, nodes), [rootName, nodes]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(asciiTree);
      setCopied(true);
      toast.success("Folder structure copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Failed to copy folder structure");
    }
  };

  return (
    <Card
      className={cn(
        "min-w-0 overflow-hidden rounded-xl border-border bg-card print:border-border print:bg-background",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
            <FolderTree className="size-3.5" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold text-foreground text-xs sm:text-sm">{title}</p>
            {subtitle && <p className="truncate text-[11px] text-muted-foreground">{subtitle}</p>}
          </div>
        </div>

        {showCopyButton && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleCopy()}
            className="h-7 shrink-0 gap-1.5 px-2.5 text-xs print:hidden"
          >
            {copied ? (
              <>
                <Check className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="size-3.5" />
                <span>Copy Structure</span>
              </>
            )}
          </Button>
        )}
      </div>

      <div className="overflow-x-auto p-4">
        <div className="min-w-fit font-mono text-xs leading-relaxed sm:text-sm">
          {/* Root Row */}
          <div className="flex items-center gap-2 whitespace-nowrap py-0.5">
            <FolderOpen className="size-4 shrink-0 text-primary" />
            <span className="font-semibold text-foreground">{rootName || "Root"}</span>
            <Badge variant="outline" className="h-4 px-1.5 font-sans font-normal text-[10px] text-muted-foreground">
              Organizer Drive Root
            </Badge>
          </div>

          {/* Child Rows */}
          {rows.length > 0 ? (
            rows.map((row) => (
              <div key={row.id} className="flex items-center whitespace-nowrap py-0.5">
                <span className="whitespace-pre text-muted-foreground/60 select-none">
                  {row.prefix}
                  {row.connector}
                </span>
                {row.hasChildren ? (
                  <FolderOpen
                    className={cn(
                      "mr-1.5 size-3.5 shrink-0",
                      row.isHighlighted ? "text-primary" : "text-muted-foreground",
                    )}
                  />
                ) : (
                  <Folder
                    className={cn(
                      "mr-1.5 size-3.5 shrink-0",
                      row.isHighlighted ? "text-primary" : "text-muted-foreground",
                    )}
                  />
                )}
                <span
                  className={cn("font-medium", row.isHighlighted ? "font-semibold text-primary" : "text-foreground")}
                >
                  {row.name}
                </span>
                {row.note && (
                  <Badge
                    variant={row.isHighlighted ? "default" : "secondary"}
                    className="ml-2 h-4 px-1.5 font-sans font-normal text-[10px]"
                  >
                    {row.note}
                  </Badge>
                )}
              </div>
            ))
          ) : (
            <p className="mt-2 font-sans text-muted-foreground text-xs italic">No subfolders configured yet.</p>
          )}
        </div>
      </div>
    </Card>
  );
}
