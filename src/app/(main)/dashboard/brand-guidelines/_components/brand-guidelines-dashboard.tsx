"use client";

import { useRef, useState } from "react";

import Link from "next/link";

import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";

import { FloatingSaveBar } from "@/app/(main)/dashboard/_components/floating-save-bar";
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
import { useBrandGuidelinesContent } from "@/lib/content/hooks";
import type {
  BrandCoBrandingLockup,
  BrandColorGroup,
  BrandColorSwatch,
  BrandLogoDontItem,
  BrandLogoVariant,
  BrandTypographyStyle,
} from "@/lib/content/types";

const LIVE_PAGE_URL = "https://gdgjakarta.com/brand-guidelines";
const R2_BRAND_PREFIX = "community-dashboard/brand-guidelines";
const TABS = ["overview", "typography", "logos", "colors", "cobranding"] as const;

function moveItem<T>(items: T[], index: number, direction: "up" | "down"): T[] {
  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

interface ImageFieldWithUploadProps {
  id: string;
  label: string;
  value: string;
  onChange: (url: string) => void;
  placeholder?: string;
}

function ImageFieldWithUpload({ id, label, value, onChange, placeholder }: ImageFieldWithUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleUpload = async (file: File) => {
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("prefix", R2_BRAND_PREFIX);
      const res = await fetch("/api/media/upload", { method: "POST", body: formData });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || "Upload failed");
      }
      onChange(data.url);
      toast.success("Asset uploaded to R2", { description: "Remember to click Save Changes." });
    } catch (err) {
      toast.error("Failed to upload asset", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder || "/brand-guidelines/... or https://..."}
        />
        <input
          ref={inputRef}
          type="file"
          accept="image/svg+xml,image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleUpload(file);
            e.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          title="Upload to Cloudflare R2"
        >
          {uploading ? <Loader2 className="size-4 animate-spin" /> : <UploadCloud className="size-4" />}
        </Button>
      </div>
    </div>
  );
}

export function BrandGuidelinesDashboard() {
  const { content, setContent, hasChanges, discardChanges, loading, saving, saveContent, resetToDefaults } =
    useBrandGuidelinesContent();
  const [activeTab, setActiveTab] = useHashTab<string>("overview", TABS);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);

  const unsaved = useUnsavedChanges({
    hasChanges,
    onSave: () => saveContent(content),
    onDiscard: discardChanges,
  });

  const handleCopyLiveUrl = async () => {
    try {
      await navigator.clipboard.writeText(LIVE_PAGE_URL);
      setCopiedUrl(true);
      toast.success("Live URL copied", { description: LIVE_PAGE_URL });
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      toast.error("Failed to copy URL");
    }
  };

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-2">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-4 w-96 max-w-full" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-9 w-28" />
            <Skeleton className="h-9 w-36" />
          </div>
        </div>
        <Skeleton className="h-10 w-full max-w-2xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-24">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-semibold text-2xl tracking-tight">Brand Guidelines</h1>
            <Badge variant="secondary" className="text-xs">
              {content.header.version || "Document version 1.0"}
            </Badge>
          </div>
          <p className="text-muted-foreground text-sm">
            Manage the live public page at <span className="font-mono text-foreground text-xs">{LIVE_PAGE_URL}</span>.
            Changes apply after clicking Save Changes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleCopyLiveUrl}>
            {copiedUrl ? <Check className="size-4" /> : <Copy className="size-4" />}
            {copiedUrl ? "Copied" : "Copy URL"}
          </Button>
          <Button type="button" variant="outline" size="sm" asChild>
            <Link href="/brand-guidelines" target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-4" />
              Open Live Page
            </Link>
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setResetDialogOpen(true)}>
            <RefreshCw className="size-4" />
            Reset to Defaults
          </Button>
        </div>
      </div>

      {/* Editor Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1">
          <TabsTrigger value="overview">Overview &amp; Messaging</TabsTrigger>
          <TabsTrigger value="typography">Typography</TabsTrigger>
          <TabsTrigger value="logos">Logos &amp; Don&apos;ts</TabsTrigger>
          <TabsTrigger value="colors">Colors</TabsTrigger>
          <TabsTrigger value="cobranding">Co-Branding &amp; Legal</TabsTrigger>
        </TabsList>

        {/* Tab 1: Overview & Messaging */}
        <TabsContent value="overview" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Header &amp; Hero</CardTitle>
              <CardDescription>Displayed at the top of /brand-guidelines.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="bg-badge">Badge</Label>
                <Input
                  id="bg-badge"
                  value={content.header.badge}
                  onChange={(e) => setContent({ ...content, header: { ...content.header, badge: e.target.value } })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bg-version">Document Version</Label>
                <Input
                  id="bg-version"
                  value={content.header.version}
                  onChange={(e) => setContent({ ...content, header: { ...content.header, version: e.target.value } })}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="bg-title">Page Title</Label>
                <Input
                  id="bg-title"
                  value={content.header.title}
                  onChange={(e) => setContent({ ...content, header: { ...content.header, title: e.target.value } })}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="bg-subtitle">Subtitle</Label>
                <Textarea
                  id="bg-subtitle"
                  rows={2}
                  value={content.header.subtitle}
                  onChange={(e) => setContent({ ...content, header: { ...content.header, subtitle: e.target.value } })}
                />
              </div>
              <ImageFieldWithUpload
                id="bg-hero-light"
                label="Hero Primary Logo (Light mode)"
                value={content.header.primaryLogoLightUrl}
                onChange={(url) => setContent({ ...content, header: { ...content.header, primaryLogoLightUrl: url } })}
              />
              <ImageFieldWithUpload
                id="bg-hero-dark"
                label="Hero Primary Logo (Dark mode)"
                value={content.header.primaryLogoDarkUrl}
                onChange={(url) => setContent({ ...content, header: { ...content.header, primaryLogoDarkUrl: url } })}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Brand Messaging</CardTitle>
              <CardDescription>Voice, chapter naming rules, and boilerplate copy.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="msg-title">Section Title</Label>
                <Input
                  id="msg-title"
                  value={content.messaging.title}
                  onChange={(e) =>
                    setContent({ ...content, messaging: { ...content.messaging, title: e.target.value } })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="msg-body">Main Copy</Label>
                <Textarea
                  id="msg-body"
                  rows={5}
                  value={content.messaging.body}
                  onChange={(e) =>
                    setContent({ ...content, messaging: { ...content.messaging, body: e.target.value } })
                  }
                />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Key Rules</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setContent({
                        ...content,
                        messaging: { ...content.messaging, keyRules: [...content.messaging.keyRules, ""] },
                      })
                    }
                  >
                    <Plus className="size-3.5" />
                    Add Rule
                  </Button>
                </div>
                {content.messaging.keyRules.map((rule, idx) => (
                  <div key={`msg-rule-${idx}`} className="flex gap-2">
                    <Input
                      value={rule}
                      onChange={(e) => {
                        const next = [...content.messaging.keyRules];
                        next[idx] = e.target.value;
                        setContent({ ...content, messaging: { ...content.messaging, keyRules: next } });
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        const next = content.messaging.keyRules.filter((_, i) => i !== idx);
                        setContent({ ...content, messaging: { ...content.messaging, keyRules: next } });
                      }}
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Thank You &amp; Contact</CardTitle>
              <CardDescription>Closing CTA block shown at the bottom of the public page.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="contact-heading">Heading</Label>
                <Input
                  id="contact-heading"
                  value={content.contact.heading}
                  onChange={(e) => setContent({ ...content, contact: { ...content.contact, heading: e.target.value } })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="contact-label">Label</Label>
                <Input
                  id="contact-label"
                  value={content.contact.label}
                  onChange={(e) => setContent({ ...content, contact: { ...content.contact, label: e.target.value } })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="contact-email">Email</Label>
                <Input
                  id="contact-email"
                  type="email"
                  value={content.contact.email}
                  onChange={(e) => setContent({ ...content, contact: { ...content.contact, email: e.target.value } })}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="contact-note">Helper Note</Label>
                <Textarea
                  id="contact-note"
                  rows={2}
                  value={content.contact.note}
                  onChange={(e) => setContent({ ...content, contact: { ...content.contact, note: e.target.value } })}
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Typography */}
        <TabsContent value="typography" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Brand Typeface</CardTitle>
              <CardDescription>Configure the primary typeface specimen, download link, and glyph map.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="type-title">Section Title</Label>
                <Input
                  id="type-title"
                  value={content.typography.title}
                  onChange={(e) =>
                    setContent({ ...content, typography: { ...content.typography, title: e.target.value } })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="type-font">Font Family Name</Label>
                <Input
                  id="type-font"
                  value={content.typography.fontName}
                  onChange={(e) =>
                    setContent({ ...content, typography: { ...content.typography, fontName: e.target.value } })
                  }
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="type-desc">Description</Label>
                <Textarea
                  id="type-desc"
                  rows={3}
                  value={content.typography.description}
                  onChange={(e) =>
                    setContent({ ...content, typography: { ...content.typography, description: e.target.value } })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="type-dl-label">Download Button Label</Label>
                <Input
                  id="type-dl-label"
                  value={content.typography.downloadLabel}
                  onChange={(e) =>
                    setContent({ ...content, typography: { ...content.typography, downloadLabel: e.target.value } })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="type-dl-url">Download URL</Label>
                <Input
                  id="type-dl-url"
                  value={content.typography.downloadUrl}
                  onChange={(e) =>
                    setContent({ ...content, typography: { ...content.typography, downloadUrl: e.target.value } })
                  }
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border p-3 sm:col-span-2">
                <div>
                  <p className="font-medium text-sm">Show Interactive Glyph Map</p>
                  <p className="text-muted-foreground text-xs">Display A–Z, a–z, numbers, and punctuation preview.</p>
                </div>
                <Switch
                  checked={content.typography.showGlyphMap}
                  onCheckedChange={(checked) =>
                    setContent({ ...content, typography: { ...content.typography, showGlyphMap: checked } })
                  }
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-4">
              <div>
                <CardTitle>Typography Styles</CardTitle>
                <CardDescription>Weights and usage guidance shown alongside the glyph map.</CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const newStyle: BrandTypographyStyle = {
                    id: makeId("style"),
                    name: "New Style",
                    weight: 400,
                    description: "",
                    isActive: true,
                  };
                  setContent({
                    ...content,
                    typography: { ...content.typography, styles: [...content.typography.styles, newStyle] },
                  });
                }}
              >
                <Plus className="size-4" />
                Add Style
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {content.typography.styles.map((style, idx) => {
                const updateStyle = (patch: Partial<BrandTypographyStyle>) => {
                  const next = content.typography.styles.map((s, i) => (i === idx ? { ...s, ...patch } : s));
                  setContent({ ...content, typography: { ...content.typography, styles: next } });
                };
                return (
                  <div key={style.id} className="space-y-3 rounded-xl border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={style.isActive !== false}
                          onCheckedChange={(checked) => updateStyle({ isActive: checked })}
                        />
                        <span className="font-medium text-sm">{style.name || "Untitled Style"}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={idx === 0}
                          onClick={() =>
                            setContent({
                              ...content,
                              typography: {
                                ...content.typography,
                                styles: moveItem(content.typography.styles, idx, "up"),
                              },
                            })
                          }
                        >
                          <ArrowUp className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={idx === content.typography.styles.length - 1}
                          onClick={() =>
                            setContent({
                              ...content,
                              typography: {
                                ...content.typography,
                                styles: moveItem(content.typography.styles, idx, "down"),
                              },
                            })
                          }
                        >
                          <ArrowDown className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() =>
                            setContent({
                              ...content,
                              typography: {
                                ...content.typography,
                                styles: content.typography.styles.filter((_, i) => i !== idx),
                              },
                            })
                          }
                        >
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="space-y-1.5 sm:col-span-2">
                        <Label>Style Name</Label>
                        <Input value={style.name} onChange={(e) => updateStyle({ name: e.target.value })} />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Font Weight</Label>
                        <Input
                          type="number"
                          min={100}
                          max={900}
                          step={100}
                          value={style.weight}
                          onChange={(e) => updateStyle({ weight: Number(e.target.value) || 400 })}
                        />
                      </div>
                      <div className="space-y-1.5 sm:col-span-3">
                        <Label>Usage Description</Label>
                        <Textarea
                          rows={2}
                          value={style.description}
                          onChange={(e) => updateStyle({ description: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Logos & Don'ts */}
        <TabsContent value="logos" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Logos Section Copy</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="logos-title">Title</Label>
                <Input
                  id="logos-title"
                  value={content.logos.title}
                  onChange={(e) => setContent({ ...content, logos: { ...content.logos, title: e.target.value } })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="logos-intro">Intro</Label>
                <Textarea
                  id="logos-intro"
                  rows={2}
                  value={content.logos.intro}
                  onChange={(e) => setContent({ ...content, logos: { ...content.logos, intro: e.target.value } })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="logos-disclaimer">Disclaimer</Label>
                <Input
                  id="logos-disclaimer"
                  value={content.logos.disclaimer}
                  onChange={(e) => setContent({ ...content, logos: { ...content.logos, disclaimer: e.target.value } })}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-4">
              <div>
                <CardTitle>Logo Variants</CardTitle>
                <CardDescription>Primary, Secondary, Tertiary, or custom uploaded logo lockups.</CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const newVariant: BrandLogoVariant = {
                    id: makeId("logo"),
                    name: "New Logo Variant",
                    layoutType: "custom",
                    description: "",
                    lightImageUrl: "",
                    darkImageUrl: "",
                    downloadLabel: "Get current logo",
                    downloadUrl: "",
                    isActive: true,
                  };
                  setContent({
                    ...content,
                    logos: { ...content.logos, variants: [...content.logos.variants, newVariant] },
                  });
                }}
              >
                <Plus className="size-4" />
                Add Variant
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {content.logos.variants.map((variant, idx) => {
                const updateVariant = (patch: Partial<BrandLogoVariant>) => {
                  const next = content.logos.variants.map((v, i) => (i === idx ? { ...v, ...patch } : v));
                  setContent({ ...content, logos: { ...content.logos, variants: next } });
                };
                return (
                  <div key={variant.id} className="space-y-3 rounded-xl border p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={variant.isActive !== false}
                          onCheckedChange={(checked) => updateVariant({ isActive: checked })}
                        />
                        <span className="font-medium text-sm">{variant.name}</span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() =>
                          setContent({
                            ...content,
                            logos: {
                              ...content.logos,
                              variants: content.logos.variants.filter((_, i) => i !== idx),
                            },
                          })
                        }
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label>Variant Name</Label>
                        <Input value={variant.name} onChange={(e) => updateVariant({ name: e.target.value })} />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Layout Type</Label>
                        <Select
                          value={variant.layoutType}
                          onValueChange={(val) => updateVariant({ layoutType: val as BrandLogoVariant["layoutType"] })}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="primary">Primary</SelectItem>
                            <SelectItem value="secondary">Secondary (2-line lockup)</SelectItem>
                            <SelectItem value="tertiary">Tertiary (stacked lockup)</SelectItem>
                            <SelectItem value="custom">Custom Image</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5 sm:col-span-2">
                        <Label>Description</Label>
                        <Input
                          value={variant.description}
                          onChange={(e) => updateVariant({ description: e.target.value })}
                        />
                      </div>
                      <ImageFieldWithUpload
                        id={`logo-light-${variant.id}`}
                        label="Light Surface Image URL"
                        value={variant.lightImageUrl}
                        onChange={(url) => updateVariant({ lightImageUrl: url })}
                      />
                      <ImageFieldWithUpload
                        id={`logo-dark-${variant.id}`}
                        label="Dark Surface Image URL"
                        value={variant.darkImageUrl}
                        onChange={(url) => updateVariant({ darkImageUrl: url })}
                      />
                      <div className="space-y-1.5 sm:col-span-2">
                        <Label>Download Button Label</Label>
                        <Input
                          value={variant.downloadLabel}
                          onChange={(e) => updateVariant({ downloadLabel: e.target.value })}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Light Surface Download URL</Label>
                        <Input
                          value={variant.lightDownloadUrl || ""}
                          placeholder="Defaults to Light surface image URL"
                          onChange={(e) => updateVariant({ lightDownloadUrl: e.target.value })}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Dark Surface Download URL</Label>
                        <Input
                          value={variant.darkDownloadUrl || ""}
                          placeholder="Defaults to Dark surface image URL"
                          onChange={(e) => updateVariant({ darkDownloadUrl: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-4">
              <div>
                <CardTitle>What You Shouldn&apos;t Do</CardTitle>
                <CardDescription>Logo misuse warnings shown in red cards.</CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const newDont: BrandLogoDontItem = {
                    id: makeId("dont"),
                    label: "Don’t misuse the logo",
                    exampleType: "custom",
                    imageUrl: "",
                    isActive: true,
                  };
                  setContent({ ...content, logos: { ...content.logos, donts: [...content.logos.donts, newDont] } });
                }}
              >
                <Plus className="size-4" />
                Add Don&apos;t
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Section Title</Label>
                  <Input
                    value={content.logos.dontsTitle}
                    onChange={(e) =>
                      setContent({ ...content, logos: { ...content.logos, dontsTitle: e.target.value } })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Intro</Label>
                  <Input
                    value={content.logos.dontsIntro}
                    onChange={(e) =>
                      setContent({ ...content, logos: { ...content.logos, dontsIntro: e.target.value } })
                    }
                  />
                </div>
              </div>
              {content.logos.donts.map((item, idx) => {
                const updateDont = (patch: Partial<BrandLogoDontItem>) => {
                  const next = content.logos.donts.map((d, i) => (i === idx ? { ...d, ...patch } : d));
                  setContent({ ...content, logos: { ...content.logos, donts: next } });
                };
                return (
                  <div key={item.id} className="space-y-3 rounded-xl border p-4">
                    <div className="flex items-center justify-between gap-2">
                      <Switch
                        checked={item.isActive !== false}
                        onCheckedChange={(checked) => updateDont({ isActive: checked })}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() =>
                          setContent({
                            ...content,
                            logos: { ...content.logos, donts: content.logos.donts.filter((_, i) => i !== idx) },
                          })
                        }
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5 sm:col-span-2">
                        <Label>Warning Caption</Label>
                        <Input value={item.label} onChange={(e) => updateDont({ label: e.target.value })} />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Example Type</Label>
                        <Select
                          value={item.exampleType}
                          onValueChange={(val) => updateDont({ exampleType: val as BrandLogoDontItem["exampleType"] })}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="layout">Built-in Layout Misuse</SelectItem>
                            <SelectItem value="low-contrast">Low Contrast</SelectItem>
                            <SelectItem value="custom">Custom Image</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <ImageFieldWithUpload
                        id={`dont-img-${item.id}`}
                        label="Image URL (optional for built-in)"
                        value={item.imageUrl || ""}
                        onChange={(url) => updateDont({ imageUrl: url })}
                      />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 4: Colors */}
        <TabsContent value="colors" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Colors Section Copy</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="colors-title">Title</Label>
                <Input
                  id="colors-title"
                  value={content.colors.title}
                  onChange={(e) => setContent({ ...content, colors: { ...content.colors, title: e.target.value } })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="colors-intro">Intro</Label>
                <Textarea
                  id="colors-intro"
                  rows={3}
                  value={content.colors.intro}
                  onChange={(e) => setContent({ ...content, colors: { ...content.colors, intro: e.target.value } })}
                />
              </div>
            </CardContent>
          </Card>

          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const newGroup: BrandColorGroup = {
                  id: makeId("group"),
                  name: "New Color Group",
                  description: "",
                  swatches: [{ id: makeId("swatch"), name: "New Swatch", hex: "#4285F4", textTone: "light" }],
                };
                setContent({
                  ...content,
                  colors: { ...content.colors, groups: [...content.colors.groups, newGroup] },
                });
              }}
            >
              <Plus className="size-4" />
              Add Color Group
            </Button>
          </div>

          {content.colors.groups.map((group, gIdx) => {
            const updateGroup = (patch: Partial<BrandColorGroup>) => {
              const next = content.colors.groups.map((g, i) => (i === gIdx ? { ...g, ...patch } : g));
              setContent({ ...content, colors: { ...content.colors, groups: next } });
            };
            const updateSwatch = (sIdx: number, patch: Partial<BrandColorSwatch>) => {
              const nextSwatches = group.swatches.map((s, i) => (i === sIdx ? { ...s, ...patch } : s));
              updateGroup({ swatches: nextSwatches });
            };
            return (
              <Card key={group.id}>
                <CardHeader className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-lg">{group.name || "Untitled Group"}</CardTitle>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          updateGroup({
                            swatches: [
                              ...group.swatches,
                              { id: makeId("swatch"), name: "New Color", hex: "#34A853", textTone: "light" },
                            ],
                          })
                        }
                      >
                        <Plus className="size-3.5" />
                        Add Swatch
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() =>
                          setContent({
                            ...content,
                            colors: { ...content.colors, groups: content.colors.groups.filter((_, i) => i !== gIdx) },
                          })
                        }
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      placeholder="Group Name"
                      value={group.name}
                      onChange={(e) => updateGroup({ name: e.target.value })}
                    />
                    <Input
                      placeholder="Group Description"
                      value={group.description}
                      onChange={(e) => updateGroup({ description: e.target.value })}
                    />
                  </div>
                </CardHeader>
                <CardContent className="grid gap-3 sm:grid-cols-2">
                  {group.swatches.map((swatch, sIdx) => (
                    <div key={swatch.id} className="space-y-2.5 rounded-xl border p-3.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={/^#[0-9a-fA-F]{6}$/.test(swatch.hex) ? swatch.hex : "#4285F4"}
                          onChange={(e) => updateSwatch(sIdx, { hex: e.target.value.toUpperCase() })}
                          className="size-9 shrink-0 cursor-pointer rounded border bg-transparent p-0.5"
                          aria-label={`${swatch.name} color picker`}
                        />
                        <Input
                          value={swatch.name}
                          placeholder="Swatch name"
                          onChange={(e) => updateSwatch(sIdx, { name: e.target.value })}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => updateGroup({ swatches: group.swatches.filter((_, i) => i !== sIdx) })}
                        >
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Input
                          value={swatch.hex}
                          className="font-mono"
                          placeholder="#EA4335"
                          onChange={(e) => updateSwatch(sIdx, { hex: e.target.value })}
                        />
                        <Select
                          value={swatch.textTone}
                          onValueChange={(val) => updateSwatch(sIdx, { textTone: val as "light" | "dark" })}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="light">Light Text</SelectItem>
                            <SelectItem value="dark">Dark Text</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <Input
                        value={swatch.usage || ""}
                        placeholder="Optional usage note"
                        onChange={(e) => updateSwatch(sIdx, { usage: e.target.value })}
                      />
                    </div>
                  ))}
                </CardContent>
              </Card>
            );
          })}
        </TabsContent>

        {/* Tab 5: Co-Branding & Legal */}
        <TabsContent value="cobranding" className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-4">
              <div>
                <CardTitle>Co-Branding &amp; Clearspace</CardTitle>
                <CardDescription>Partner lockup suggestions and minimum clearspace diagrams.</CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const newLockup: BrandCoBrandingLockup = {
                    id: makeId("lockup"),
                    title: "New Lockup Suggestion",
                    description: "",
                    imageUrl: "",
                    isActive: true,
                  };
                  setContent({
                    ...content,
                    coBranding: { ...content.coBranding, lockups: [...content.coBranding.lockups, newLockup] },
                  });
                }}
              >
                <Plus className="size-4" />
                Add Lockup
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Section Title</Label>
                  <Input
                    value={content.coBranding.title}
                    onChange={(e) =>
                      setContent({ ...content, coBranding: { ...content.coBranding, title: e.target.value } })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Clearspace Subheading</Label>
                  <Input
                    value={content.coBranding.clearspaceTitle}
                    onChange={(e) =>
                      setContent({
                        ...content,
                        coBranding: { ...content.coBranding, clearspaceTitle: e.target.value },
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Intro</Label>
                  <Textarea
                    rows={2}
                    value={content.coBranding.intro}
                    onChange={(e) =>
                      setContent({ ...content, coBranding: { ...content.coBranding, intro: e.target.value } })
                    }
                  />
                </div>
              </div>

              {content.coBranding.lockups.map((lockup, idx) => {
                const updateLockup = (patch: Partial<BrandCoBrandingLockup>) => {
                  const next = content.coBranding.lockups.map((l, i) => (i === idx ? { ...l, ...patch } : l));
                  setContent({ ...content, coBranding: { ...content.coBranding, lockups: next } });
                };
                return (
                  <div key={lockup.id} className="space-y-3 rounded-xl border p-4">
                    <div className="flex items-center justify-between gap-2">
                      <Switch
                        checked={lockup.isActive !== false}
                        onCheckedChange={(checked) => updateLockup({ isActive: checked })}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() =>
                          setContent({
                            ...content,
                            coBranding: {
                              ...content.coBranding,
                              lockups: content.coBranding.lockups.filter((_, i) => i !== idx),
                            },
                          })
                        }
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    </div>
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <Label>Title</Label>
                        <Input value={lockup.title} onChange={(e) => updateLockup({ title: e.target.value })} />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Description</Label>
                        <Textarea
                          rows={2}
                          value={lockup.description}
                          onChange={(e) => updateLockup({ description: e.target.value })}
                        />
                      </div>
                      <ImageFieldWithUpload
                        id={`lockup-img-${lockup.id}`}
                        label="Diagram Image URL"
                        value={lockup.imageUrl}
                        onChange={(url) => updateLockup({ imageUrl: url })}
                      />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-4">
              <div>
                <CardTitle>Legal &amp; Regulatory Brand Guidelines</CardTitle>
                <CardDescription>Trademark and written-agreement disclaimer paragraphs.</CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setContent({
                    ...content,
                    legal: { ...content.legal, paragraphs: [...content.legal.paragraphs, ""] },
                  })
                }
              >
                <Plus className="size-4" />
                Add Paragraph
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label>Section Title</Label>
                <Input
                  value={content.legal.title}
                  onChange={(e) => setContent({ ...content, legal: { ...content.legal, title: e.target.value } })}
                />
              </div>
              {content.legal.paragraphs.map((paragraph, idx) => (
                <div key={`legal-p-${idx}`} className="flex gap-2">
                  <Textarea
                    rows={4}
                    value={paragraph}
                    onChange={(e) => {
                      const next = [...content.legal.paragraphs];
                      next[idx] = e.target.value;
                      setContent({ ...content, legal: { ...content.legal, paragraphs: next } });
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() =>
                      setContent({
                        ...content,
                        legal: { ...content.legal, paragraphs: content.legal.paragraphs.filter((_, i) => i !== idx) },
                      })
                    }
                  >
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <FloatingSaveBar
        isDirty={hasChanges}
        isSaving={saving}
        onSave={() => void saveContent(content)}
        onDiscard={discardChanges}
        helperText="Updates will immediately reflect on /brand-guidelines."
      />

      <UnsavedChangesDialog
        open={unsaved.showPrompt}
        onOpenChange={unsaved.setShowPrompt}
        onCancel={unsaved.cancelNavigation}
        onDiscard={unsaved.confirmDiscardAndLeave}
        onSave={unsaved.confirmSaveAndLeave}
        saving={unsaved.isSaving}
      />

      <AlertDialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset Brand Guidelines to Defaults?</AlertDialogTitle>
            <AlertDialogDescription>
              This will overwrite the saved Brand Guidelines content in Firestore with the default Figma deck copy and
              assets.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                void resetToDefaults();
                setResetDialogOpen(false);
              }}
            >
              Reset &amp; Save
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
