"use client";

import * as React from "react";

import Editor, { type OnMount } from "@monaco-editor/react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  BookmarkCheck,
  Code,
  Columns2,
  Eye,
  Loader2,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Rows2,
  Trash2,
  X,
} from "lucide-react";
import { useTheme } from "next-themes";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  buildDefaultInventoryLabelTemplate,
  buildInventoryLabelHtml,
  DEFAULT_INVENTORY_HORIZONTAL_LOGO_URL,
  DEFAULT_INVENTORY_VERTICAL_LOGO_URL,
  getDefaultLogoUrlForLayout,
  INVENTORY_LOGO_PRESETS,
  INVENTORY_TAG_PRESETS,
  isBuiltinInventoryLogoPresetId,
  isValidInventoryLogoUrl,
  MAX_CUSTOM_INVENTORY_LOGO_PRESETS,
  MAX_CUSTOM_INVENTORY_TAG_PRESETS,
  normalizeInventoryLogoPresets,
  normalizeInventoryTagPresets,
  resolveInventoryLogoPresets,
  sanitizeInventoryLogoUrl,
} from "@/lib/printers/inventory-label";
import type {
  InventoryDescriptionAlign,
  InventoryLabelConfig,
  InventoryLogoLayout,
  InventoryLogoPreset,
  InventoryLogoSurface,
} from "@/lib/printers/types";

type EditorInstance = Parameters<OnMount>[0];

const PRINT_ASSET_ORIGIN = "https://gdgjakarta.com";

const INVENTORY_TOKENS = [
  { tag: "[[labelTag]]", label: "Label Tag" },
  { tag: "[[itemName]]", label: "Item Name" },
  { tag: "[[logoUrl]]", label: "Logo URL" },
  { tag: "[[logoSurfaceClass]]", label: "Surface Class (dark-bg)" },
  { tag: "[[logoLayoutClass]]", label: "Layout Class (layout-vertical)" },
  { tag: "[[logoImg]]", label: "Logo Image Element" },
];

export interface InventoryLabelEditorTabProps {
  value: string;
  customDefaultHtml?: string;
  labelConfig: InventoryLabelConfig;
  customPresets?: InventoryLogoPreset[];
  customTagPresets?: string[];
  onSaveCustomTagPresets?: (nextTags: string[]) => Promise<boolean>;
  onSaveCustomPresets?: (
    nextPresets: InventoryLogoPreset[],
    nextLabelConfig?: InventoryLabelConfig,
  ) => Promise<boolean>;
  onChangeHtml: (nextHtml: string) => void;
  onChangeConfig: (nextConfig: InventoryLabelConfig) => void;
  onSaveAsDefault: () => Promise<void>;
  isSavingDefault: boolean;
  onPrintLabel?: (renderedHtml: string, itemName: string, labelTag: string, copies: number) => Promise<void>;
  widthMm: number;
  heightMm: number;
  orientation: "portrait" | "landscape";
}

export function InventoryLabelEditorTab({
  value,
  customDefaultHtml,
  labelConfig,
  customPresets,
  customTagPresets,
  onSaveCustomTagPresets,
  onSaveCustomPresets,
  onChangeHtml,
  onChangeConfig,
  onSaveAsDefault,
  isSavingDefault,
  onPrintLabel,
  widthMm,
  heightMm,
  orientation,
}: InventoryLabelEditorTabProps) {
  const { resolvedTheme } = useTheme();
  const editorRef = React.useRef<EditorInstance | null>(null);
  const [copies, setCopies] = React.useState(1);
  const [isPrinting, setIsPrinting] = React.useState(false);
  const [presetDialogOpen, setPresetDialogOpen] = React.useState(false);
  const [editingPreset, setEditingPreset] = React.useState<InventoryLogoPreset | null>(null);
  const [isSavingPreset, setIsSavingPreset] = React.useState(false);
  const [isSavingTagPreset, setIsSavingTagPreset] = React.useState(false);
  const [presetLabel, setPresetLabel] = React.useState("");
  const [presetUrl, setPresetUrl] = React.useState("");
  const [presetLayout, setPresetLayout] = React.useState<InventoryLogoLayout>("horizontal");
  const [presetSurface, setPresetSurface] = React.useState<InventoryLogoSurface>("light");
  // Defer reading window.location.origin until mount to avoid SSR hydration mismatches on srcDoc.
  const [previewOrigin, setPreviewOrigin] = React.useState<string | undefined>(undefined);

  React.useEffect(() => {
    setPreviewOrigin(window.location.origin);
  }, []);

  const copiesInputId = React.useId();
  const logoPresetId = React.useId();
  const logoUrlId = React.useId();
  const logoUrlErrorId = React.useId();
  const labelTagId = React.useId();
  const itemNameId = React.useId();
  const includeLogoId = React.useId();
  const itemDescriptionId = React.useId();
  const newPresetLabelId = React.useId();
  const newPresetUrlId = React.useId();

  const effectiveHtml = value.trim() ? value : buildDefaultInventoryLabelTemplate(widthMm, heightMm, orientation);

  const normalizedCustomTagPresets = React.useMemo(
    () => normalizeInventoryTagPresets(customTagPresets),
    [customTagPresets],
  );
  const labelTagTrimmed = labelConfig.labelTag.trim();
  const canAddTagPreset =
    labelTagTrimmed.length > 0 &&
    normalizedCustomTagPresets.length < MAX_CUSTOM_INVENTORY_TAG_PRESETS &&
    !INVENTORY_TAG_PRESETS.some((t) => t.toLowerCase() === labelTagTrimmed.toLowerCase()) &&
    !normalizedCustomTagPresets.some((t) => t.toLowerCase() === labelTagTrimmed.toLowerCase());

  const handleAddTagPreset = async () => {
    if (!onSaveCustomTagPresets || !canAddTagPreset) return;
    setIsSavingTagPreset(true);
    try {
      await onSaveCustomTagPresets([...normalizedCustomTagPresets, labelTagTrimmed.slice(0, 60)]);
    } finally {
      setIsSavingTagPreset(false);
    }
  };

  const handleRemoveTagPreset = async (tagToRemove: string) => {
    if (!onSaveCustomTagPresets) return;
    setIsSavingTagPreset(true);
    try {
      await onSaveCustomTagPresets(
        normalizedCustomTagPresets.filter((tag) => tag.toLowerCase() !== tagToRemove.toLowerCase()),
      );
    } finally {
      setIsSavingTagPreset(false);
    }
  };

  const normalizedSavedPresets = React.useMemo(() => normalizeInventoryLogoPresets(customPresets), [customPresets]);
  const {
    builtinPresets,
    customPresets: normalizedCustomPresets,
    hasBuiltinOverrides,
  } = React.useMemo(() => resolveInventoryLogoPresets(normalizedSavedPresets), [normalizedSavedPresets]);
  const allPresets = React.useMemo(
    () => [...builtinPresets, ...normalizedCustomPresets],
    [builtinPresets, normalizedCustomPresets],
  );

  const includeLogo = labelConfig.includeLogo !== false;
  const logoUrlTrimmed = labelConfig.logoUrl.trim();
  const isLogoUrlInvalid = includeLogo && logoUrlTrimmed.length > 0 && !isValidInventoryLogoUrl(labelConfig.logoUrl);

  const matchedPreset = React.useMemo(
    () =>
      allPresets.find((preset) => preset.url === logoUrlTrimmed && preset.label === labelConfig.itemName.trim()) ??
      allPresets.find((preset) => preset.url === logoUrlTrimmed) ??
      null,
    [allPresets, logoUrlTrimmed, labelConfig.itemName],
  );
  const matchedPresetId = matchedPreset?.id ?? "";
  const isMatchedCustomPreset = React.useMemo(
    () => Boolean(matchedPreset && !isBuiltinInventoryLogoPresetId(matchedPreset.id)),
    [matchedPreset],
  );

  const renderedPreviewHtml = React.useMemo(
    () =>
      buildInventoryLabelHtml(labelConfig, {
        widthMm,
        heightMm,
        orientation,
        templateHtml: effectiveHtml,
        assetOrigin: previewOrigin,
      }),
    [labelConfig, widthMm, heightMm, orientation, effectiveHtml, previewOrigin],
  );

  const handleLayoutChange = (val: string) => {
    if (!val) return;
    const nextLayout = val as InventoryLogoLayout;
    const shouldAutoSwap =
      logoUrlTrimmed === "" ||
      logoUrlTrimmed === DEFAULT_INVENTORY_HORIZONTAL_LOGO_URL ||
      logoUrlTrimmed === DEFAULT_INVENTORY_VERTICAL_LOGO_URL;
    onChangeConfig({
      ...labelConfig,
      logoLayout: nextLayout,
      logoUrl: shouldAutoSwap ? getDefaultLogoUrlForLayout(nextLayout) : labelConfig.logoUrl,
    });
  };

  const handleSurfaceChange = (val: string) => {
    if (!val) return;
    onChangeConfig({
      ...labelConfig,
      logoSurface: val as InventoryLogoSurface,
    });
  };

  const handlePresetChange = (presetId: string) => {
    const preset = allPresets.find((item) => item.id === presetId);
    if (!preset) return;
    onChangeConfig({
      ...labelConfig,
      itemName: preset.label,
      logoUrl: preset.url,
      logoLayout: preset.layout,
      logoSurface: preset.surface,
    });
  };

  const handleOpenAddPreset = () => {
    setEditingPreset(null);
    setPresetLabel("");
    setPresetUrl(logoUrlTrimmed && !isLogoUrlInvalid ? logoUrlTrimmed : "");
    setPresetLayout(labelConfig.logoLayout);
    setPresetSurface(labelConfig.logoSurface);
    setPresetDialogOpen(true);
  };

  const handleOpenEditPreset = () => {
    if (!matchedPreset) return;
    setEditingPreset(matchedPreset);
    setPresetLabel(matchedPreset.label);
    setPresetUrl(matchedPreset.url);
    setPresetLayout(matchedPreset.layout);
    setPresetSurface(matchedPreset.surface);
    setPresetDialogOpen(true);
  };

  const presetUrlTrimmed = presetUrl.trim();
  const isPresetUrlInvalid = presetUrlTrimmed.length > 0 && !isValidInventoryLogoUrl(presetUrl);
  const isUpdatingExistingEntry =
    editingPreset !== null && normalizedSavedPresets.some((p) => p.id === editingPreset.id);
  const canSavePreset =
    presetLabel.trim().length > 0 &&
    presetUrlTrimmed.length > 0 &&
    !isPresetUrlInvalid &&
    (isUpdatingExistingEntry || normalizedSavedPresets.length < MAX_CUSTOM_INVENTORY_LOGO_PRESETS);

  const handleConfirmSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveCustomPresets || !canSavePreset) return;
    const cleanUrl = sanitizeInventoryLogoUrl(presetUrlTrimmed);
    if (!cleanUrl) return;
    const cleanLabel = presetLabel.trim().slice(0, 80);

    let nextPreset: InventoryLogoPreset;
    let nextSavedPresets: InventoryLogoPreset[];

    if (editingPreset) {
      nextPreset = {
        id: editingPreset.id,
        label: cleanLabel,
        url: cleanUrl,
        layout: presetLayout,
        surface: presetSurface,
      };
      nextSavedPresets = isUpdatingExistingEntry
        ? normalizedSavedPresets.map((p) => (p.id === editingPreset.id ? nextPreset : p))
        : [...normalizedSavedPresets, nextPreset];
    } else {
      const slug = cleanLabel
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 32);
      nextPreset = {
        id: `custom-${slug || "logo"}-${Date.now().toString(36)}`,
        label: cleanLabel,
        url: cleanUrl,
        layout: presetLayout,
        surface: presetSurface,
      };
      nextSavedPresets = [...normalizedSavedPresets, nextPreset];
    }

    const nextConfig: InventoryLabelConfig = {
      ...labelConfig,
      itemName: nextPreset.label,
      logoUrl: nextPreset.url,
      logoLayout: nextPreset.layout,
      logoSurface: nextPreset.surface,
    };

    setIsSavingPreset(true);
    try {
      const ok = await onSaveCustomPresets(nextSavedPresets, nextConfig);
      if (ok) {
        setPresetDialogOpen(false);
        setEditingPreset(null);
      }
    } finally {
      setIsSavingPreset(false);
    }
  };

  const handleDeleteSelectedPreset = async () => {
    if (!onSaveCustomPresets || !matchedPreset || !isMatchedCustomPreset) return;
    setIsSavingPreset(true);
    try {
      await onSaveCustomPresets(normalizedSavedPresets.filter((p) => p.id !== matchedPreset.id));
    } finally {
      setIsSavingPreset(false);
    }
  };

  const handleInsertToken = (tag: string) => {
    const editor = editorRef.current;
    if (!editor) {
      onChangeHtml(`${effectiveHtml}\n${tag}`);
      return;
    }
    const selection = editor.getSelection();
    if (selection) {
      editor.executeEdits("insert-inventory-token", [{ range: selection, text: tag, forceMoveMarkers: true }]);
      editor.focus();
    }
  };

  const handleResetToDefault = () => {
    const target = customDefaultHtml?.trim() || buildDefaultInventoryLabelTemplate(widthMm, heightMm, orientation);
    onChangeHtml(target);
  };

  const handleResetBuiltIn = async () => {
    const builtInHtml = buildDefaultInventoryLabelTemplate(widthMm, heightMm, orientation);
    if (hasBuiltinOverrides && onSaveCustomPresets) {
      const defaultMatchedBuiltin =
        matchedPreset && isBuiltinInventoryLogoPresetId(matchedPreset.id)
          ? (INVENTORY_LOGO_PRESETS.find((p) => p.id === matchedPreset.id) ?? null)
          : null;
      const restoredConfig: InventoryLabelConfig | undefined = defaultMatchedBuiltin
        ? {
            ...labelConfig,
            itemName: defaultMatchedBuiltin.label,
            logoUrl: defaultMatchedBuiltin.url,
            logoLayout: defaultMatchedBuiltin.layout,
            logoSurface: defaultMatchedBuiltin.surface,
          }
        : undefined;
      setIsSavingPreset(true);
      try {
        // Keep custom presets; only strip built-in Brand Kit overrides.
        const ok = await onSaveCustomPresets(normalizedCustomPresets, restoredConfig);
        if (!ok) return;
      } finally {
        setIsSavingPreset(false);
      }
    }
    onChangeHtml(builtInHtml);
  };

  const handlePrint = async () => {
    if (!onPrintLabel || isLogoUrlInvalid) return;
    const safeCopies = Math.max(1, Math.min(20, Math.round(copies) || 1));
    setIsPrinting(true);
    try {
      // Use canonical production origin so headless Chrome / WKWebView resolves relative /brand-guidelines/* URLs.
      const printHtml = buildInventoryLabelHtml(labelConfig, {
        widthMm,
        heightMm,
        orientation,
        templateHtml: effectiveHtml,
        assetOrigin: PRINT_ASSET_ORIGIN,
      });
      await onPrintLabel(printHtml, labelConfig.itemName, labelConfig.labelTag, safeCopies);
    } finally {
      setIsPrinting(false);
    }
  };

  // Scale preview frame to fit nicely on screen
  const pxPerMm = 3.7795;
  const rawW = widthMm * pxPerMm;
  const rawH = heightMm * pxPerMm;
  const previewScale = Math.min(2.2, 340 / Math.max(rawW, 1), 240 / Math.max(rawH, 1));

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            Inventory Label HTML Template &amp; Live Preview
            {customDefaultHtml?.trim() && (
              <Badge variant="outline" className="text-[10px] text-emerald-700 dark:text-emerald-300">
                Custom Default Saved
              </Badge>
            )}
          </CardTitle>
          <CardDescription className="text-xs">
            Design thermal asset labels for X-Banners, roll-ups, backdrops, and equipment. Configure logo layout and
            surface, click any token to insert it, or save your template as the organization default.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:ml-auto sm:justify-end">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            onClick={handleResetToDefault}
          >
            <RotateCcw className="size-3.5" />
            {customDefaultHtml?.trim() ? "Reset to Saved Default" : "Reset Default"}
          </Button>

          {(customDefaultHtml?.trim() || hasBuiltinOverrides) && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 text-muted-foreground text-xs"
              onClick={() => void handleResetBuiltIn()}
              disabled={isSavingPreset}
            >
              Restore Built-In
            </Button>
          )}

          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-8 gap-1.5 text-xs"
            onClick={() => void onSaveAsDefault()}
            disabled={isSavingDefault}
          >
            {isSavingDefault ? <Loader2 className="size-3.5 animate-spin" /> : <BookmarkCheck className="size-3.5" />}
            Save Current as Default
          </Button>

          {onPrintLabel && (
            <div className="flex items-center gap-1.5">
              <Label htmlFor={copiesInputId} className="text-muted-foreground text-xs">
                Copies
              </Label>
              <Input
                id={copiesInputId}
                type="number"
                min={1}
                max={20}
                value={copies}
                onChange={(e) => setCopies(Math.max(1, Math.min(20, Math.round(Number(e.target.value)) || 1)))}
                className="h-8 w-16 text-center text-xs tabular-nums"
                aria-label="Number of copies"
              />
              <Button
                type="button"
                size="sm"
                variant="default"
                className="h-8 gap-1.5 text-xs"
                onClick={() => void handlePrint()}
                disabled={isPrinting || isLogoUrlInvalid}
              >
                {isPrinting ? <Loader2 className="size-3.5 animate-spin" /> : <Printer className="size-3.5" />}
                Print Inventory Label
              </Button>
            </div>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Inventory Label Configurator Panel */}
        <div className="grid grid-cols-1 gap-4 rounded-lg border bg-muted/20 p-4 md:grid-cols-2 lg:grid-cols-12">
          <div className="space-y-1.5 lg:col-span-3">
            <Label className="text-xs font-medium">Logo Layout</Label>
            <ToggleGroup
              type="single"
              variant="outline"
              spacing={0}
              size="sm"
              value={labelConfig.logoLayout}
              onValueChange={handleLayoutChange}
              aria-label="Logo layout"
              className="w-full"
            >
              <ToggleGroupItem
                value="horizontal"
                className="flex-1 gap-1.5 text-xs data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
              >
                <Rows2 className="size-3.5" />
                Horizontal
              </ToggleGroupItem>
              <ToggleGroupItem
                value="vertical"
                className="flex-1 gap-1.5 text-xs data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
              >
                <Columns2 className="size-3.5" />
                Vertical
              </ToggleGroupItem>
            </ToggleGroup>
          </div>

          <div className="space-y-1.5 lg:col-span-3">
            <Label className="text-xs font-medium">Logo Surface</Label>
            <ToggleGroup
              type="single"
              variant="outline"
              spacing={0}
              size="sm"
              value={labelConfig.logoSurface}
              onValueChange={handleSurfaceChange}
              aria-label="Logo surface"
              className="w-full"
            >
              <ToggleGroupItem
                value="dark"
                className="flex-1 gap-1.5 text-xs data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
              >
                <span className="size-3 shrink-0 rounded-sm bg-zinc-950 ring-1 ring-border" aria-hidden="true" />
                Dark Surface
              </ToggleGroupItem>
              <ToggleGroupItem
                value="light"
                className="flex-1 gap-1.5 text-xs data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
              >
                <span className="size-3 shrink-0 rounded-sm border bg-white" aria-hidden="true" />
                Light Surface
              </ToggleGroupItem>
            </ToggleGroup>
          </div>

          <div className="space-y-1.5 lg:col-span-3">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor={logoPresetId} className="text-xs font-medium">
                Logo Preset
              </Label>
              {onSaveCustomPresets && (
                <div className="flex items-center gap-1">
                  {matchedPreset && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-6 text-muted-foreground hover:text-foreground"
                      onClick={handleOpenEditPreset}
                      disabled={isSavingPreset}
                      title="Edit selected preset"
                      aria-label="Edit selected preset"
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                  )}
                  {isMatchedCustomPreset && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-6 text-muted-foreground hover:text-destructive"
                      onClick={() => void handleDeleteSelectedPreset()}
                      disabled={isSavingPreset}
                      title="Delete selected custom preset"
                      aria-label="Delete selected custom preset"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 gap-1 px-1.5 text-[11px] text-primary hover:text-primary"
                    onClick={handleOpenAddPreset}
                    disabled={isSavingPreset || normalizedSavedPresets.length >= MAX_CUSTOM_INVENTORY_LOGO_PRESETS}
                  >
                    <Plus className="size-3" />
                    Add Preset
                  </Button>
                </div>
              )}
            </div>
            <Select value={matchedPresetId} onValueChange={handlePresetChange}>
              <SelectTrigger id={logoPresetId} className="w-full text-xs">
                <SelectValue placeholder="Custom / Choose preset" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectLabel className="text-[11px]">Brand Kit</SelectLabel>
                  {builtinPresets.map((preset) => (
                    <SelectItem key={preset.id} value={preset.id} className="text-xs">
                      {preset.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
                {normalizedCustomPresets.length > 0 && (
                  <>
                    <SelectSeparator />
                    <SelectGroup>
                      <SelectLabel className="text-[11px]">Custom Presets</SelectLabel>
                      {normalizedCustomPresets.map((preset) => (
                        <SelectItem key={preset.id} value={preset.id} className="text-xs">
                          {preset.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </>
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5 lg:col-span-3">
            <Label htmlFor={logoUrlId} className="text-xs font-medium">
              Logo URL
            </Label>
            <Input
              id={logoUrlId}
              type="url"
              value={labelConfig.logoUrl}
              onChange={(e) => onChangeConfig({ ...labelConfig, logoUrl: e.target.value })}
              placeholder="https://... or /brand-guidelines/..."
              aria-invalid={isLogoUrlInvalid}
              aria-describedby={isLogoUrlInvalid ? logoUrlErrorId : undefined}
              className="text-xs"
            />
            {isLogoUrlInvalid && (
              <p id={logoUrlErrorId} className="text-destructive text-xs">
                Enter a valid http(s):// URL or a relative /path with no spaces or quotes.
              </p>
            )}
          </div>

          <div className="space-y-1.5 md:col-span-2 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor={labelTagId} className="text-xs font-medium">
                Label Tag
              </Label>
              {onSaveCustomTagPresets && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 gap-1 px-1.5 text-[11px] text-primary hover:text-primary"
                  onClick={() => void handleAddTagPreset()}
                  disabled={isSavingTagPreset || !canAddTagPreset}
                  title={
                    canAddTagPreset
                      ? `Save "${labelTagTrimmed}" as a preset label`
                      : "Type a new label tag to save it as a preset"
                  }
                >
                  {isSavingTagPreset ? <Loader2 className="size-3 animate-spin" /> : <Plus className="size-3" />}
                  Save as Preset
                </Button>
              )}
            </div>
            <Input
              id={labelTagId}
              type="text"
              maxLength={60}
              value={labelConfig.labelTag}
              onChange={(e) => onChangeConfig({ ...labelConfig, labelTag: e.target.value })}
              placeholder="e.g. X-Banner"
              className="text-xs"
            />
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {INVENTORY_TAG_PRESETS.map((preset) => {
                const isSelected = labelTagTrimmed.toLowerCase() === preset.toLowerCase();
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onChangeConfig({ ...labelConfig, labelTag: preset })}
                    aria-pressed={isSelected}
                    className={`rounded-md border px-2 py-0.5 text-[11px] transition-colors ${
                      isSelected
                        ? "border-primary bg-primary/10 font-medium text-primary"
                        : "bg-background text-muted-foreground hover:border-primary/60 hover:text-foreground"
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
              {normalizedCustomTagPresets.map((preset) => {
                const isSelected = labelTagTrimmed.toLowerCase() === preset.toLowerCase();
                return (
                  <span
                    key={preset}
                    className={`inline-flex items-center overflow-hidden rounded-md border text-[11px] transition-colors ${
                      isSelected
                        ? "border-primary bg-primary/10 font-medium text-primary"
                        : "bg-background text-muted-foreground hover:border-primary/60 hover:text-foreground"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onChangeConfig({ ...labelConfig, labelTag: preset })}
                      aria-pressed={isSelected}
                      className="px-2 py-0.5"
                    >
                      {preset}
                    </button>
                    {onSaveCustomTagPresets && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveTagPreset(preset)}
                        disabled={isSavingTagPreset}
                        title={`Remove "${preset}" preset`}
                        aria-label={`Remove ${preset} preset`}
                        className="border-l px-1 py-0.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                      >
                        <X className="size-2.5" />
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5 md:col-span-2 lg:col-span-12">
            <div className="flex items-center gap-2">
              <Checkbox
                id={includeLogoId}
                checked={includeLogo}
                onCheckedChange={(checked) => onChangeConfig({ ...labelConfig, includeLogo: checked === true })}
              />
              <Label htmlFor={includeLogoId} className="cursor-pointer text-xs font-medium">
                Include Logo
              </Label>
            </div>
            {!includeLogo && (
              <div className="space-y-1.5 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor={itemDescriptionId} className="text-xs font-medium">
                    Item Description
                  </Label>
                  <ToggleGroup
                    type="single"
                    variant="outline"
                    spacing={0}
                    size="sm"
                    value={labelConfig.itemDescriptionAlign ?? "center"}
                    onValueChange={(val) => {
                      if (val === "left" || val === "center" || val === "right") {
                        onChangeConfig({ ...labelConfig, itemDescriptionAlign: val as InventoryDescriptionAlign });
                      }
                    }}
                    aria-label="Item description alignment"
                  >
                    <ToggleGroupItem
                      value="left"
                      className="h-7 px-2 data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
                      aria-label="Align left"
                      title="Align left"
                    >
                      <AlignLeft className="size-3.5" />
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value="center"
                      className="h-7 px-2 data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
                      aria-label="Align center"
                      title="Align center"
                    >
                      <AlignCenter className="size-3.5" />
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value="right"
                      className="h-7 px-2 data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
                      aria-label="Align right"
                      title="Align right"
                    >
                      <AlignRight className="size-3.5" />
                    </ToggleGroupItem>
                  </ToggleGroup>
                </div>
                <Textarea
                  id={itemDescriptionId}
                  maxLength={1000}
                  rows={3}
                  value={labelConfig.itemDescription ?? ""}
                  onChange={(e) => onChangeConfig({ ...labelConfig, itemDescription: e.target.value })}
                  placeholder="Enter one or more lines — font size auto-fits the label box"
                  className="text-xs"
                />
                <p className="text-[11px] text-muted-foreground">
                  Shown in place of the logo with preserved line breaks, alignment, and automatic font sizing.
                </p>
              </div>
            )}
          </div>

          <div className="space-y-1.5 md:col-span-2 lg:col-span-7">
            <Label htmlFor={itemNameId} className="text-xs font-medium">
              Item Name
            </Label>
            <Input
              id={itemNameId}
              type="text"
              maxLength={200}
              value={labelConfig.itemName}
              onChange={(e) => onChangeConfig({ ...labelConfig, itemName: e.target.value })}
              placeholder="e.g. GDG Jakarta - Primary Dark"
              className="text-xs"
            />
            <p className="text-[11px] text-muted-foreground">
              Displayed beside or above the logo box (wraps up to 2 lines in Horizontal, 4 lines in Vertical).
            </p>
          </div>
        </div>

        {/* Click-to-Insert Token Bar */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-muted/30 p-2.5">
          <span className="mr-1 font-medium text-[11px] text-muted-foreground">Insert Token:</span>
          {INVENTORY_TOKENS.map((t) => (
            <button
              key={t.tag}
              type="button"
              onClick={() => handleInsertToken(t.tag)}
              className="rounded-md border bg-background px-2 py-0.5 font-mono text-[11px] transition-colors hover:border-primary hover:bg-primary/5"
              title={`Insert ${t.tag} (${t.label})`}
            >
              {t.tag}
            </button>
          ))}
        </div>

        {/* Side-by-Side Editor & Live Preview */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="flex min-w-0 flex-col overflow-hidden rounded-lg border lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-1.5 text-xs">
              <span className="flex items-center gap-1.5 font-medium">
                <Code className="size-3.5 shrink-0 text-muted-foreground" />
                Inventory Label HTML / CSS
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                {widthMm}×{heightMm}mm ({orientation})
              </span>
            </div>
            <Editor
              height="440px"
              defaultLanguage="html"
              theme={resolvedTheme === "dark" ? "vs-dark" : "light"}
              value={effectiveHtml}
              onChange={(val) => onChangeHtml(val ?? "")}
              onMount={(editor) => {
                editorRef.current = editor;
              }}
              options={{
                minimap: { enabled: false },
                fontSize: 12,
                wordWrap: "on",
                scrollBeyondLastLine: false,
                automaticLayout: true,
                padding: { top: 10, bottom: 10 },
              }}
            />
          </div>

          <div className="flex min-w-0 flex-col overflow-hidden rounded-lg border lg:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-1.5 text-xs">
              <span className="flex items-center gap-1.5 font-medium">
                <Eye className="size-3.5 shrink-0 text-muted-foreground" />
                Live Thermal Preview
              </span>
              <div className="flex items-center gap-1.5">
                <Badge variant="outline" className="px-1.5 font-normal text-[10px] capitalize">
                  {labelConfig.logoLayout}
                </Badge>
                <Badge
                  variant="outline"
                  className={
                    labelConfig.logoSurface === "dark"
                      ? "border-zinc-700 bg-zinc-900 px-1.5 font-normal text-[10px] text-zinc-100"
                      : "border-zinc-300 bg-white px-1.5 font-normal text-[10px] text-zinc-900"
                  }
                >
                  {labelConfig.logoSurface === "dark" ? "Dark Surface" : "Light Surface"}
                </Badge>
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-center overflow-x-auto bg-muted/20 p-4 sm:p-6">
              <div
                className="mx-auto shrink-0 overflow-hidden rounded-md border bg-white shadow-md"
                style={{
                  width: `${Math.round(rawW * previewScale)}px`,
                  height: `${Math.round(rawH * previewScale)}px`,
                }}
              >
                <iframe
                  title="Inventory Label Live Preview"
                  srcDoc={renderedPreviewHtml}
                  sandbox=""
                  style={{
                    width: `${rawW}px`,
                    height: `${rawH}px`,
                    transform: `scale(${previewScale})`,
                    transformOrigin: "top left",
                    border: "none",
                    pointerEvents: "none",
                  }}
                />
              </div>
              <p className="mt-3 text-center text-[11px] text-muted-foreground">
                Prints resolve relative Brand Kit paths against <strong>{PRINT_ASSET_ORIGIN}</strong>.
              </p>
            </div>
          </div>
        </div>
      </CardContent>

      <Dialog
        open={presetDialogOpen}
        onOpenChange={(open) => {
          setPresetDialogOpen(open);
          if (!open) setEditingPreset(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingPreset ? "Edit Logo Preset" : "Add Logo Preset"}</DialogTitle>
            <DialogDescription className="text-xs">
              {editingPreset
                ? "Update this logo preset name, URL, layout, and surface for all organizers. The preset name is saved as Item Name."
                : "Save a reusable logo URL, layout, and surface combination for all organizers. The preset name is saved as Item Name."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleConfirmSavePreset(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor={newPresetLabelId} className="text-xs font-medium">
                Preset Name
              </Label>
              <Input
                id={newPresetLabelId}
                type="text"
                maxLength={80}
                required
                value={presetLabel}
                onChange={(e) => setPresetLabel(e.target.value)}
                placeholder="e.g. DevFest Jakarta 2026 Light"
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={newPresetUrlId} className="text-xs font-medium">
                Logo URL
              </Label>
              <Input
                id={newPresetUrlId}
                type="url"
                required
                value={presetUrl}
                onChange={(e) => setPresetUrl(e.target.value)}
                placeholder="https://... or /brand-guidelines/..."
                aria-invalid={isPresetUrlInvalid}
                className="text-xs"
              />
              {isPresetUrlInvalid && (
                <p className="text-destructive text-xs">
                  Enter a valid http(s):// URL or a relative /path with no spaces or quotes.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Logo Layout</Label>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  spacing={0}
                  size="sm"
                  value={presetLayout}
                  onValueChange={(val) => {
                    if (val === "horizontal" || val === "vertical") setPresetLayout(val);
                  }}
                  aria-label="Preset logo layout"
                  className="w-full"
                >
                  <ToggleGroupItem
                    value="horizontal"
                    className="flex-1 gap-1 text-xs data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
                  >
                    <Rows2 className="size-3.5" />
                    Horizontal
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="vertical"
                    className="flex-1 gap-1 text-xs data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
                  >
                    <Columns2 className="size-3.5" />
                    Vertical
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Logo Surface</Label>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  spacing={0}
                  size="sm"
                  value={presetSurface}
                  onValueChange={(val) => {
                    if (val === "dark" || val === "light") setPresetSurface(val);
                  }}
                  aria-label="Preset logo surface"
                  className="w-full"
                >
                  <ToggleGroupItem
                    value="dark"
                    className="flex-1 gap-1 text-xs data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
                  >
                    <span className="size-3 shrink-0 rounded-sm bg-zinc-950 ring-1 ring-border" aria-hidden="true" />
                    Dark
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="light"
                    className="flex-1 gap-1 text-xs data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
                  >
                    <span className="size-3 shrink-0 rounded-sm border bg-white" aria-hidden="true" />
                    Light
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setPresetDialogOpen(false);
                  setEditingPreset(null);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={!canSavePreset || isSavingPreset}>
                {isSavingPreset && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                {editingPreset ? "Save Changes" : "Save Preset"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
