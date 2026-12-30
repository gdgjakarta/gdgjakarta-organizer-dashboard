"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import Link from "next/link";

import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FolderCheck,
  HardDrive,
  Image as ImageIcon,
  Mail,
  MessageCircle,
  Printer,
  ShieldAlert,
  Sparkles,
  Users,
  XCircle,
} from "lucide-react";

import { FolderTreeGraph } from "@/app/(main)/dashboard/documentation-guideline/_components/folder-tree-graph";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { DEFAULT_DOCUMENTATION_PHOTO_CATEGORIES } from "@/lib/content/defaults";
import { useDocumentationGuidelineContent } from "@/lib/content/hooks";
import type { DocumentationExamplePhoto, DocumentationPhotoCategory } from "@/lib/content/types";
import { cn } from "@/lib/utils";

function InstagramIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

const JUMP_LINKS = [
  { href: "#pre-event", label: "Pre-Event" },
  { href: "#drive-policy", label: "Drive Policy" },
  { href: "#best-photos", label: "10 Best Photos" },
  { href: "#examples", label: "Examples" },
  { href: "#folder-tree", label: "Folder Tree" },
  { href: "#contact", label: "Contact" },
];

interface GalleryTileProps {
  photo: DocumentationExamplePhoto;
  categoryLabel: string;
  onClick: () => void;
}

function GalleryTile({ photo, categoryLabel, onClick }: GalleryTileProps) {
  const [loaded, setLoaded] = useState(false);

  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative aspect-[4/3] w-full cursor-pointer overflow-hidden rounded-xl border border-border/70 bg-muted text-left transition-all hover:border-primary/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {!loaded && <Skeleton className="absolute inset-0 h-full w-full rounded-none" />}
      <img
        src={photo.imageUrl}
        alt={photo.title || "GDG Jakarta documentation example"}
        loading="lazy"
        onLoad={() => setLoaded(true)}
        className={cn(
          "h-full w-full object-cover transition-transform duration-300 group-hover:scale-105",
          loaded ? "opacity-100" : "opacity-0",
        )}
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-background/90 via-background/50 to-transparent p-3 pt-8">
        <Badge variant="secondary" className="mb-1 h-4 px-1.5 font-normal text-[10px]">
          {categoryLabel}
        </Badge>
        <p className="line-clamp-1 font-medium text-foreground text-xs">{photo.title}</p>
      </div>
    </button>
  );
}

export function DocumentationGuidelineView() {
  const { content, loading } = useDocumentationGuidelineContent();
  const [selectedCategory, setSelectedCategory] = useState<"all" | DocumentationPhotoCategory>("all");
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [lightboxImageLoaded, setLightboxImageLoaded] = useState(false);

  const activeTips = useMemo(
    () => content.preEventPlanning.tips.filter((t) => t.isActive !== false),
    [content.preEventPlanning.tips],
  );

  const activeCriteria = useMemo(
    () => content.bestPhotosSpec.criteria.filter((c) => c.isActive !== false),
    [content.bestPhotosSpec.criteria],
  );

  const activePhotos = useMemo(
    () => content.examplePhotos.filter((p) => p.isActive !== false),
    [content.examplePhotos],
  );

  const photoCategories = useMemo(
    () =>
      content.bestPhotosSpec.categories && content.bestPhotosSpec.categories.length > 0
        ? content.bestPhotosSpec.categories
        : DEFAULT_DOCUMENTATION_PHOTO_CATEGORIES,
    [content.bestPhotosSpec.categories],
  );

  const categoryFilters = useMemo<{ key: "all" | DocumentationPhotoCategory; label: string }[]>(
    () => [{ key: "all", label: "All" }, ...photoCategories.map((c) => ({ key: c.value, label: c.label }))],
    [photoCategories],
  );

  const categoryLabelMap = useMemo(() => new Map(photoCategories.map((c) => [c.value, c.label])), [photoCategories]);

  const filteredPhotos = useMemo(() => {
    if (selectedCategory === "all") return activePhotos;
    return activePhotos.filter((p) => p.category === selectedCategory);
  }, [activePhotos, selectedCategory]);

  const currentLightboxPhoto =
    lightboxIndex !== null && lightboxIndex >= 0 && lightboxIndex < filteredPhotos.length
      ? filteredPhotos[lightboxIndex]
      : null;

  const handlePrev = useCallback(() => {
    setLightboxImageLoaded(false);
    setLightboxIndex((prev) => {
      if (prev === null || filteredPhotos.length === 0) return null;
      return (prev - 1 + filteredPhotos.length) % filteredPhotos.length;
    });
  }, [filteredPhotos.length]);

  const handleNext = useCallback(() => {
    setLightboxImageLoaded(false);
    setLightboxIndex((prev) => {
      if (prev === null || filteredPhotos.length === 0) return null;
      return (prev + 1) % filteredPhotos.length;
    });
  }, [filteredPhotos.length]);

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        handlePrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleNext();
      } else if (e.key === "Escape") {
        setLightboxIndex(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxIndex, handlePrev, handleNext]);

  const safeAlbumUrl = safeExternalUrl(content.exampleAlbumUrl);
  const instagramHandle = (content.contact.instagram || "gdgjakarta")
    .trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
    .split(/[/?#]/)[0]
    .replace(/^@+/, "");
  const whatsappClean = content.contact.whatsappOrPhone?.replace(/[^\d]/g, "");

  if (loading) {
    return (
      <div aria-busy="true" className="container mx-auto max-w-5xl space-y-10 px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-8 w-36" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-6 w-52 max-w-full rounded-full" />
          <Skeleton className="h-11 w-80 max-w-full" />
          <Skeleton className="h-5 w-full max-w-2xl" />
        </div>
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-36 w-full rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-44 w-full rounded-xl" />
          <Skeleton className="h-44 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto max-w-5xl space-y-10 px-4 py-10 sm:px-6 lg:px-8">
      {/* Top Utility Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Button variant="ghost" size="sm" asChild className="gap-2 text-muted-foreground hover:text-foreground">
          <Link href="/">
            <ArrowLeft className="size-4" />
            <span>Back to Home</span>
          </Link>
        </Button>

        <Button variant="outline" size="sm" onClick={() => window.print()} className="gap-1.5 text-xs">
          <Printer className="size-3.5" />
          <span>Print / Save PDF</span>
        </Button>
      </div>

      {/* Hero Section */}
      <header className="space-y-4">
        <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3.5 py-1 font-medium text-primary text-xs">
          <Camera className="size-3.5 shrink-0" />
          <span>{content.header.badge || "GDG Jakarta Documentation Brief"}</span>
        </div>

        <div className="space-y-2">
          <h1 className="break-words font-extrabold text-3xl text-foreground tracking-tight sm:text-4xl lg:text-5xl">
            {content.header.title || "Documentation Guideline"}
          </h1>
          <p className="max-w-3xl text-muted-foreground text-sm leading-relaxed sm:text-base">
            {content.header.description}
          </p>
          {content.header.lastUpdatedNote && (
            <p className="text-muted-foreground text-xs">{content.header.lastUpdatedNote}</p>
          )}
        </div>

        {/* Section Jump Links */}
        <nav aria-label="Section navigation" className="flex flex-wrap items-center gap-2 pt-2 print:hidden">
          {JUMP_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="inline-flex items-center rounded-full border border-border bg-muted/50 px-3 py-1 font-medium text-muted-foreground text-xs transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
            >
              {item.label}
            </a>
          ))}
        </nav>
      </header>

      {/* 1. Pre-Event Planning Card */}
      <section id="pre-event" className="scroll-mt-8">
        <Card className="break-inside-avoid">
          <CardHeader>
            <div className="flex items-center gap-2 text-primary">
              <Sparkles className="size-4" />
              <span className="font-semibold text-xs uppercase tracking-wider">Pre-Event Preparation</span>
            </div>
            <CardTitle className="text-xl sm:text-2xl">{content.preEventPlanning.title}</CardTitle>
            <CardDescription className="text-xs sm:text-sm">{content.preEventPlanning.subtitle}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-foreground text-xs leading-relaxed sm:text-sm">
              {content.preEventPlanning.summary}
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              {activeTips.map((tip, index) => (
                <div key={tip.id} className="space-y-2 rounded-xl border bg-muted/20 p-4">
                  <div className="flex items-center gap-2">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 font-mono font-semibold text-primary text-xs">
                      {index + 1}
                    </span>
                    <h3 className="font-semibold text-foreground text-sm">{tip.title}</h3>
                  </div>
                  <p className="text-muted-foreground text-xs leading-relaxed">{tip.description}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </section>

      {/* 2. Organizer Google Drive Policy Banner */}
      {(content.drivePolicy.enabled ?? true) && (
        <section id="drive-policy" className="scroll-mt-8">
          <Alert className="break-inside-avoid border-amber-500/30 bg-amber-500/10 p-4 text-amber-950 sm:p-5 dark:text-amber-200">
            <ShieldAlert className="size-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <AlertTitle className="font-bold text-amber-900 text-base dark:text-amber-100">
                  {content.drivePolicy.title}
                </AlertTitle>
                <Badge
                  variant="outline"
                  className="h-auto max-w-full whitespace-normal border-amber-500/40 bg-amber-500/15 py-0.5 text-amber-900 text-[11px] dark:text-amber-200"
                >
                  {content.drivePolicy.badge}
                </Badge>
              </div>
              <AlertDescription className="min-w-0 space-y-4 text-amber-900 text-xs leading-relaxed sm:text-sm dark:text-amber-200/90">
                <p>{content.drivePolicy.description}</p>
                <div className="grid gap-4 pt-1 sm:grid-cols-2">
                  <div className="min-w-0 space-y-1.5 rounded-lg border border-emerald-500/25 bg-background/60 p-3">
                    <p className="flex items-center gap-1.5 font-semibold text-emerald-700 text-xs dark:text-emerald-400">
                      <CheckCircle2 className="size-3.5 shrink-0" />
                      <span>Do</span>
                    </p>
                    <ul className="space-y-1 text-foreground text-xs">
                      {content.drivePolicy.doItems.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="mt-1 size-1 shrink-0 rounded-full bg-emerald-500" />
                          <span className="min-w-0 break-words">{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="min-w-0 space-y-1.5 rounded-lg border border-destructive/25 bg-background/60 p-3">
                    <p className="flex items-center gap-1.5 font-semibold text-destructive text-xs">
                      <XCircle className="size-3.5 shrink-0" />
                      <span>Don&apos;t</span>
                    </p>
                    <ul className="space-y-1 text-foreground text-xs">
                      {content.drivePolicy.dontItems.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="mt-1 size-1 shrink-0 rounded-full bg-destructive" />
                          <span className="min-w-0 break-words">{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </AlertDescription>
            </div>
          </Alert>
        </section>
      )}

      {/* 3. 10 Best Photos ASAP + 4 Criteria */}
      <section id="best-photos" className="scroll-mt-8 space-y-5">
        <Card className="break-inside-avoid border-primary/25 bg-primary/5">
          <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="h-auto max-w-full whitespace-normal py-0.5 text-xs">{content.bestPhotosSpec.badge}</Badge>
                <Badge variant="outline" className="h-auto max-w-full whitespace-normal break-all py-0.5 font-mono text-xs">
                  Folder: {content.bestPhotosSpec.targetFolderName}
                </Badge>
              </div>
              <h2 className="break-words font-bold text-foreground text-xl sm:text-2xl">{content.bestPhotosSpec.title}</h2>
              <p className="max-w-3xl text-muted-foreground text-xs leading-relaxed sm:text-sm">
                {content.bestPhotosSpec.description}
              </p>
            </div>
            <div className="flex w-fit shrink-0 items-center gap-3 rounded-xl border bg-background px-4 py-3">
              <FolderCheck className="size-6 shrink-0 text-primary" />
              <div>
                <p className="font-bold font-mono text-foreground text-2xl leading-none">
                  {content.bestPhotosSpec.targetCount}
                </p>
                <p className="text-[11px] text-muted-foreground">Best Photos ASAP</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-4 sm:grid-cols-2">
          {activeCriteria.map((criterion, index) => (
            <Card key={criterion.id} className="break-inside-avoid">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="secondary" className="font-mono text-[11px]">
                    Criteria #{index + 1}
                  </Badge>
                  {criterion.minCount && (
                    <span className="text-[11px] text-muted-foreground">Min {criterion.minCount} shots</span>
                  )}
                </div>
                <CardTitle className="break-words text-base sm:text-lg">{criterion.title}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-muted-foreground text-xs leading-relaxed sm:text-sm">{criterion.description}</p>
                {criterion.requirements.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {criterion.requirements.map((req, rIdx) => (
                      <Badge key={rIdx} variant="outline" className="font-normal text-[11px]">
                        {req}
                      </Badge>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* 4. Example Photos Gallery */}
      <section id="examples" className="scroll-mt-8 space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-primary">
              <ImageIcon className="size-4" />
              <span className="font-semibold text-xs uppercase tracking-wider">Visual References</span>
            </div>
            <h2 className="font-bold text-foreground text-xl sm:text-2xl">Example Photos Gallery</h2>
            <p className="text-muted-foreground text-xs sm:text-sm">
              Reference shots from past GDG Jakarta events. Click any photo to inspect full-size details.
            </p>
          </div>

          {safeAlbumUrl && (
            <Button variant="outline" size="sm" asChild className="w-fit shrink-0 gap-1.5 text-xs print:hidden">
              <a href={safeAlbumUrl} target="_blank" rel="noopener noreferrer">
                <HardDrive className="size-3.5" />
                <span>Open Reference Album</span>
                <ExternalLink className="size-3" />
              </a>
            </Button>
          )}
        </div>

        {/* Category Filter Pills */}
        <div className="w-full max-w-full overflow-x-auto scrollbar-none tabs-scroll-fade flex items-center gap-2 pb-1 print:hidden">
          {categoryFilters.map((cat) => {
            const isActive = selectedCategory === cat.key;
            const count =
              cat.key === "all" ? activePhotos.length : activePhotos.filter((p) => p.category === cat.key).length;

            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setSelectedCategory(cat.key)}
                className={cn(
                  "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 font-medium text-xs transition-all",
                  isActive
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <span>{cat.label}</span>
                <span className={cn("text-[10px]", isActive ? "text-primary-foreground/80" : "text-muted-foreground")}>
                  ({count})
                </span>
              </button>
            );
          })}
        </div>

        {/* Gallery Grid */}
        {filteredPhotos.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
            {filteredPhotos.map((photo, index) => (
              <GalleryTile
                key={photo.id}
                photo={photo}
                categoryLabel={categoryLabelMap.get(photo.category) ?? photo.categoryLabel}
                onClick={() => {
                  setLightboxImageLoaded(false);
                  setLightboxIndex(index);
                }}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed p-10 text-center">
            <ImageIcon className="mx-auto mb-2 size-8 text-muted-foreground/40" />
            <p className="font-medium text-foreground text-sm">No example photos in this category</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedCategory("all")}
              className="mt-3 text-xs"
            >
              Show All
            </Button>
          </div>
        )}
      </section>

      {/* 5. Folder Tree Graph */}
      <section id="folder-tree" className="scroll-mt-8 space-y-4 break-inside-avoid">
        <div className="space-y-1">
          <h2 className="font-bold text-foreground text-xl sm:text-2xl">{content.folderStructure.title}</h2>
          <p className="text-muted-foreground text-xs sm:text-sm">{content.folderStructure.description}</p>
        </div>

        <FolderTreeGraph
          rootName={content.folderStructure.rootName}
          nodes={content.folderStructure.tree}
          title={content.folderStructure.title}
          subtitle="Organize raw and preview files into this exact hierarchy"
          showCopyButton
        />

        {content.folderStructure.notes.length > 0 && (
          <Card className="bg-card">
            <CardContent className="space-y-1.5 p-4 text-muted-foreground text-xs sm:text-sm">
              {content.folderStructure.notes.map((note, idx) => (
                <p key={idx} className="flex items-start gap-2">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
                  <span className="min-w-0 break-words">{note}</span>
                </p>
              ))}
            </CardContent>
          </Card>
        )}
      </section>

      {/* 6. Contact Card */}
      <section id="contact" className="scroll-mt-8">
        <div className="break-inside-avoid rounded-2xl border bg-card p-5 sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1.5">
              <div className="flex items-center gap-2 text-primary">
                <Users className="size-4 shrink-0" />
                <span className="min-w-0 break-words font-semibold text-xs uppercase tracking-wider">
                  {content.contact.picName || "GDG Jakarta Documentation & Media Team"}
                </span>
              </div>
              <h3 className="break-words font-bold text-foreground text-lg sm:text-xl">{content.contact.title}</h3>
              <p className="max-w-md text-muted-foreground text-xs sm:text-sm">{content.contact.description}</p>
            </div>

            <div className="flex flex-wrap gap-2.5 print:hidden">
              {content.contact.email && (
                <Button size="sm" asChild className="h-auto min-h-8 max-w-full py-1.5 whitespace-normal break-all">
                  <a href={`mailto:${content.contact.email}`} className="gap-2">
                    <Mail className="size-3.5 shrink-0" />
                    <span>{content.contact.email}</span>
                  </a>
                </Button>
              )}

              {whatsappClean && (
                <Button size="sm" variant="outline" asChild className="max-w-full">
                  <a
                    href={`https://wa.me/${whatsappClean}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="gap-2"
                  >
                    <MessageCircle className="size-3.5 shrink-0" />
                    <span>WhatsApp PIC</span>
                  </a>
                </Button>
              )}

              {instagramHandle && (
                <Button size="sm" variant="outline" asChild className="max-w-full">
                  <a
                    href={`https://instagram.com/${instagramHandle}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="gap-2"
                  >
                    <InstagramIcon className="size-3.5 shrink-0" />
                    <span>@{instagramHandle}</span>
                  </a>
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Lightbox Dialog */}
      <Dialog open={Boolean(currentLightboxPhoto)} onOpenChange={(open) => !open && setLightboxIndex(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl">
          {currentLightboxPhoto && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" className="text-xs">
                      {categoryLabelMap.get(currentLightboxPhoto.category) ?? currentLightboxPhoto.categoryLabel}
                    </Badge>
                    <span className="font-mono text-muted-foreground text-xs">
                      {(lightboxIndex ?? 0) + 1} / {filteredPhotos.length}
                    </span>
                  </div>
                </div>
                <DialogTitle className="break-words text-base sm:text-lg">{currentLightboxPhoto.title}</DialogTitle>
                {currentLightboxPhoto.caption && (
                  <DialogDescription className="break-words text-xs sm:text-sm">{currentLightboxPhoto.caption}</DialogDescription>
                )}
              </DialogHeader>

              <div className="relative overflow-hidden rounded-xl border bg-muted">
                {!lightboxImageLoaded && <Skeleton className="aspect-[16/10] w-full rounded-none" />}
                <img
                  src={currentLightboxPhoto.imageUrl}
                  alt={currentLightboxPhoto.title}
                  onLoad={() => setLightboxImageLoaded(true)}
                  className={cn(
                    "max-h-[60dvh] w-full object-contain transition-opacity duration-200 sm:max-h-[65dvh]",
                    lightboxImageLoaded ? "opacity-100" : "opacity-0",
                  )}
                />
              </div>

              {filteredPhotos.length > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Button type="button" variant="outline" size="sm" onClick={handlePrev} className="gap-1.5 text-xs">
                    <ChevronLeft className="size-4 shrink-0" />
                    <span>Previous</span>
                  </Button>
                  <span className="hidden text-muted-foreground text-xs sm:inline">
                    Use Arrow Left / Arrow Right keys to navigate
                  </span>
                  <Button type="button" variant="outline" size="sm" onClick={handleNext} className="gap-1.5 text-xs">
                    <span>Next</span>
                    <ChevronRight className="size-4 shrink-0" />
                  </Button>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
