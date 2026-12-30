"use client";

import { useMemo, useState } from "react";

import Link from "next/link";

import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  Lock,
  Mail,
  Palette,
  Printer,
  ShieldCheck,
  Type,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useBrandGuidelinesContent } from "@/lib/content/hooks";
import type { BrandLogoDontItem, BrandLogoVariant } from "@/lib/content/types";
import { cn } from "@/lib/utils";

const JUMP_LINKS = [
  { href: "#messaging", label: "Messaging" },
  { href: "#typeface", label: "Typeface" },
  { href: "#logos", label: "Logos" },
  { href: "#donts", label: "Don'ts" },
  { href: "#colors", label: "Colors" },
  { href: "#co-branding", label: "Co-Branding" },
  { href: "#legal", label: "Legal" },
  { href: "#contact", label: "Contact" },
];

const GLYPH_UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const GLYPH_LOWER = "abcdefghijklmnopqrstuvwxyz".split("");
const GLYPH_NUMS = "0123456789.,&?!".split("");

function safeUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function LogoPreviewCard({ variant, tone }: { variant: BrandLogoVariant; tone: "light" | "dark" }) {
  const isDark = tone === "dark";
  const imageUrl = isDark ? variant.darkImageUrl : variant.lightImageUrl;
  const safeImg = safeUrl(imageUrl);
  const surfaceClass = isDark
    ? "border-neutral-800 bg-[#121212] text-[#FEFEFE]"
    : "border-border bg-[#FEFEFE] text-[#1E1E1E]";

  return (
    <div
      className={cn(
        "relative flex min-h-[240px] flex-col items-center justify-center rounded-2xl border p-8 transition-colors sm:min-h-[280px] sm:p-10",
        surfaceClass,
      )}
    >
      <span
        className={cn(
          "absolute top-3 left-3 rounded-full px-2.5 py-0.5 font-medium text-[11px]",
          isDark ? "bg-white/10 text-white/80" : "bg-black/5 text-black/60",
        )}
      >
        {isDark ? "Dark surface (#121212)" : "Light surface (#FEFEFE)"}
      </span>

      {variant.layoutType === "secondary" && safeImg === "/brand-guidelines/gdg-bracket-mark.svg" ? (
        <div className="flex max-w-full items-center gap-4 sm:gap-5">
          <img src={safeImg} alt={`${variant.name} mark`} className="h-11 w-auto shrink-0 sm:h-14" draggable={false} />
          <div
            className={cn(
              "font-['Google_Sans_Flex',sans-serif] text-xl leading-tight tracking-[-0.01em] sm:text-3xl",
              isDark ? "text-[#FEFEFE]" : "text-[#1E1E1E]",
            )}
          >
            <p className="m-0">Google Developer Group</p>
            <p className="m-0">Jakarta</p>
          </div>
        </div>
      ) : variant.layoutType === "tertiary" && safeImg === "/brand-guidelines/gdg-bracket-mark.svg" ? (
        <div className="flex flex-col items-start gap-2.5">
          <img src={safeImg} alt={`${variant.name} mark`} className="h-12 w-auto sm:h-14" draggable={false} />
          <div
            className={cn(
              "font-['Google_Sans_Flex',sans-serif] text-3xl leading-[1.08] tracking-[-0.02em] sm:text-4xl",
              isDark ? "text-[#FEFEFE]" : "text-[#1E1E1E]",
            )}
          >
            <p className="m-0">Google</p>
            <p className="m-0">Developer</p>
            <p className="m-0">Group</p>
            <p className="m-0">Jakarta</p>
          </div>
        </div>
      ) : safeImg ? (
        <img
          src={safeImg}
          alt={`${variant.name} (${tone})`}
          className="max-h-24 w-auto max-w-full object-contain sm:max-h-28"
          draggable={false}
        />
      ) : (
        <p className="text-sm opacity-60">No logo image configured</p>
      )}
    </div>
  );
}

function DontExampleCard({ item }: { item: BrandLogoDontItem }) {
  const customImg = safeUrl(item.imageUrl);

  return (
    <Card className="overflow-hidden border-destructive/30">
      <div className="relative flex min-h-[210px] items-center justify-center bg-muted/60 p-8">
        {item.exampleType === "layout" && !customImg ? (
          <div className="relative flex flex-col items-start gap-4">
            <img
              src="/brand-guidelines/dont-layout-mark.svg"
              alt="Incorrect stacked bracket mark"
              className="h-14 w-auto"
              draggable={false}
            />
            <img
              src="/brand-guidelines/dont-layout-wordmark.svg"
              alt="Incorrect wordmark placement"
              className="h-9 w-auto sm:h-10"
              draggable={false}
            />
            <img
              src="/brand-guidelines/dont-prohibit-icon.svg"
              alt="Prohibited"
              className="-translate-x-1/2 -translate-y-1/2 pointer-events-none absolute top-1/2 left-1/2 size-16 sm:size-20"
              draggable={false}
            />
          </div>
        ) : customImg ? (
          <div className="relative flex w-full items-center justify-center">
            <img
              src={customImg}
              alt={item.label}
              className="max-h-40 w-auto max-w-full object-contain"
              draggable={false}
            />
            {item.exampleType === "custom" && (
              <img
                src="/brand-guidelines/dont-prohibit-icon.svg"
                alt="Prohibited"
                className="-translate-x-1/2 -translate-y-1/2 pointer-events-none absolute top-1/2 left-1/2 size-14"
                draggable={false}
              />
            )}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">Misuse example image</p>
        )}
      </div>
      <CardContent className="flex items-center gap-2.5 border-destructive/20 border-t bg-destructive/5 py-4">
        <AlertTriangle className="size-4 shrink-0 text-destructive" aria-hidden="true" />
        <p className="font-medium text-destructive text-sm sm:text-base">{item.label}</p>
      </CardContent>
    </Card>
  );
}

export function BrandGuidelinesView() {
  const { content, loading } = useBrandGuidelinesContent();
  const [glyphWeight, setGlyphWeight] = useState<number>(400);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);

  const activeStyles = useMemo(
    () => content.typography.styles.filter((s) => s.isActive !== false),
    [content.typography.styles],
  );
  const activeVariants = useMemo(
    () => content.logos.variants.filter((v) => v.isActive !== false),
    [content.logos.variants],
  );
  const activeDonts = useMemo(() => content.logos.donts.filter((d) => d.isActive !== false), [content.logos.donts]);
  const activeLockups = useMemo(
    () => content.coBranding.lockups.filter((l) => l.isActive !== false),
    [content.coBranding.lockups],
  );

  const handleCopyHex = async (hex: string, name: string) => {
    try {
      await navigator.clipboard.writeText(hex);
      setCopiedHex(hex);
      toast.success(`Copied ${hex}`, { description: `${name} color code copied to clipboard.` });
      window.setTimeout(() => setCopiedHex((prev) => (prev === hex ? null : prev)), 1800);
    } catch {
      toast.error("Failed to copy color code");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background" aria-busy="true">
        <section className="border-b bg-muted/20 py-14 sm:py-20">
          <div className="container mx-auto max-w-6xl space-y-6 px-4 text-center sm:px-6 lg:px-8">
            <Skeleton className="mx-auto h-6 w-48 rounded-full" />
            <Skeleton className="mx-auto h-16 w-80 max-w-full sm:h-20 sm:w-[460px]" />
            <Skeleton className="mx-auto h-10 w-72 max-w-full" />
            <Skeleton className="mx-auto h-5 w-2xl max-w-full" />
          </div>
        </section>
        <div className="container mx-auto max-w-6xl space-y-12 px-4 py-12 sm:px-6 lg:px-8">
          <Skeleton className="h-44 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <Skeleton key={`loading-swatch-${idx}`} className="h-44 w-full rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const heroLightLogo = safeUrl(content.header.primaryLogoLightUrl);
  const heroDarkLogo = safeUrl(content.header.primaryLogoDarkUrl);
  const typefaceUrl = safeUrl(content.typography.downloadUrl);

  return (
    <div className="min-h-screen bg-background font-['Google_Sans_Flex',sans-serif]">
      {/* Load Google Sans Flex so the live typeface specimen matches Figma accurately */}
      <style jsx global>{`
        @import url('https://fonts.googleapis.com/css2?family=Google+Sans+Flex:opsz,wght@6..144,400..700&display=swap');
      `}</style>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b bg-gradient-to-b from-muted/35 via-background to-background">
        <div className="container mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <div className="mb-8 flex flex-wrap items-center justify-between gap-3 sm:gap-4 print:hidden">
            <Button variant="ghost" size="sm" asChild className="-ml-2 text-muted-foreground">
              <Link href="/">
                <ArrowLeft className="size-4" />
                Back to Home
              </Link>
            </Button>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="size-4" />
              Print / Save PDF
            </Button>
          </div>

          <div className="mx-auto max-w-4xl space-y-6 text-center">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Badge variant="secondary" className="rounded-full px-3 py-1 font-medium text-xs">
                {content.header.badge}
              </Badge>
              {content.header.version && (
                <Badge variant="outline" className="rounded-full px-3 py-1 text-muted-foreground text-xs">
                  {content.header.version}
                </Badge>
              )}
            </div>

            <div className="flex justify-center py-2 sm:py-4">
              {heroLightLogo && (
                <img
                  src={heroLightLogo}
                  alt="GDG Jakarta"
                  className="h-12 w-auto max-w-full sm:h-16 md:h-20 dark:hidden"
                  draggable={false}
                />
              )}
              {heroDarkLogo && (
                <img
                  src={heroDarkLogo}
                  alt="GDG Jakarta"
                  className="hidden h-12 w-auto max-w-full sm:h-16 md:h-20 dark:block"
                  draggable={false}
                />
              )}
            </div>

            <h1 className="font-normal text-3xl text-foreground tracking-tight sm:text-5xl md:text-6xl">
              {content.header.title}
            </h1>
            <p className="mx-auto max-w-2xl text-base text-muted-foreground leading-relaxed sm:text-lg">
              {content.header.subtitle}
            </p>
          </div>
        </div>
      </section>

      {/* Sticky Jump Navigation */}
      <nav
        aria-label="Brand guidelines sections"
        className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur-md print:hidden"
      >
        <div className="container scrollbar-none tabs-scroll-fade mx-auto flex max-w-6xl items-center gap-1.5 overflow-x-auto px-4 py-3 sm:px-6 lg:px-8">
          {JUMP_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="shrink-0 rounded-full border border-transparent px-3 py-1.5 font-medium text-muted-foreground text-xs transition-colors hover:border-border hover:bg-muted hover:text-foreground sm:text-sm"
            >
              {link.label}
            </a>
          ))}
        </div>
      </nav>

      <div className="container mx-auto max-w-6xl space-y-20 px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
        {/* 1. Brand Messaging */}
        <section id="messaging" className="scroll-mt-20 space-y-6">
          <div className="space-y-2">
            <Badge variant="outline" className="rounded-full text-xs">
              01 · Voice &amp; Naming
            </Badge>
            <h2 className="font-normal text-3xl text-foreground tracking-tight sm:text-5xl">
              {content.messaging.title}
            </h2>
          </div>

          <Card className="overflow-hidden border-border/80">
            <CardContent className="grid gap-8 p-6 sm:p-10 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <p className="text-base text-foreground leading-relaxed sm:text-lg">{content.messaging.body}</p>
              </div>
              {content.messaging.keyRules.length > 0 && (
                <div className="space-y-3 border-t pt-6 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
                  <p className="font-medium text-muted-foreground text-xs uppercase tracking-wider">Key Rules</p>
                  <ul className="space-y-2.5 text-muted-foreground text-sm leading-relaxed">
                    {content.messaging.keyRules.map((rule, idx) => (
                      <li key={`rule-${idx}`} className="flex items-start gap-2.5">
                        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>
        </section>

        {/* 2. Brand Typeface & Styles */}
        <section id="typeface" className="scroll-mt-20 space-y-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="space-y-2">
              <Badge variant="outline" className="rounded-full text-xs">
                <Type className="mr-1 size-3" />
                02 · Typography
              </Badge>
              <h2 className="font-normal text-3xl text-foreground tracking-tight sm:text-5xl">
                {content.typography.title}
              </h2>
            </div>
            {typefaceUrl && (
              <Button asChild className="w-fit rounded-full bg-[#EA4335] text-white hover:bg-[#EA4335]/90 print:hidden">
                <a href={typefaceUrl} target="_blank" rel="noopener noreferrer">
                  {content.typography.downloadLabel}
                  <ExternalLink className="size-4" />
                </a>
              </Button>
            )}
          </div>

          <Card className="overflow-hidden border-border/80 bg-card">
            <CardContent className="space-y-8 p-6 sm:p-10">
              <div className="space-y-4">
                <p
                  className="break-words font-normal text-5xl text-foreground leading-[1.02] tracking-[-0.02em] sm:text-7xl md:text-8xl"
                  style={{ fontFamily: `'${content.typography.fontName}', sans-serif` }}
                >
                  {content.typography.fontName}
                </p>
                <p className="max-w-3xl text-base text-muted-foreground leading-relaxed sm:text-lg">
                  {content.typography.description}
                </p>
              </div>

              <div className="grid gap-8 border-t pt-8 lg:grid-cols-12">
                {/* Typography Styles */}
                <div className="space-y-5 lg:col-span-5">
                  <h3 className="font-medium text-foreground text-xl">{content.typography.stylesTitle}</h3>
                  <div className="space-y-4">
                    {activeStyles.map((style) => (
                      <div key={style.id} className="rounded-xl border bg-muted/25 p-4">
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <p
                            className="text-foreground text-xl sm:text-2xl"
                            style={{
                              fontFamily: `'${content.typography.fontName}', sans-serif`,
                              fontWeight: style.weight,
                            }}
                          >
                            {style.name}
                          </p>
                          <Badge variant="secondary" className="shrink-0 font-mono text-[11px]">
                            {style.weight}
                          </Badge>
                        </div>
                        <p className="text-muted-foreground text-sm leading-relaxed">{style.description}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Interactive Glyph Map */}
                {content.typography.showGlyphMap && (
                  <div className="space-y-4 lg:col-span-7">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="font-medium text-foreground text-xl">Glyph map</h3>
                      <div className="flex items-center gap-1 rounded-full border bg-muted/40 p-1 print:hidden">
                        {[400, 500, 600].map((weight) => (
                          <button
                            key={weight}
                            type="button"
                            onClick={() => setGlyphWeight(weight)}
                            className={cn(
                              "cursor-pointer rounded-full px-3 py-1 font-medium text-xs transition-colors",
                              glyphWeight === weight
                                ? "bg-background text-foreground shadow-sm"
                                : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {weight === 400 ? "Regular" : weight === 500 ? "Medium" : "Semibold"}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div
                      className="space-y-4 rounded-xl border bg-muted/15 p-4 sm:p-6"
                      style={{
                        fontFamily: `'${content.typography.fontName}', sans-serif`,
                        fontWeight: glyphWeight,
                      }}
                    >
                      <div className="grid grid-cols-7 gap-2 text-center text-2xl text-foreground sm:grid-cols-9 sm:text-3xl">
                        {GLYPH_UPPER.map((char) => (
                          <span key={`u-${char}`} className="rounded-md py-1.5 transition-colors hover:bg-muted">
                            {char}
                          </span>
                        ))}
                      </div>
                      <div className="border-t pt-4">
                        <div className="grid grid-cols-7 gap-1.5 text-center text-foreground/85 text-lg sm:grid-cols-9 sm:text-xl">
                          {GLYPH_LOWER.map((char) => (
                            <span key={`l-${char}`} className="rounded-md py-1 transition-colors hover:bg-muted">
                              {char}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="border-t pt-4">
                        <div className="grid grid-cols-8 gap-1.5 text-center text-foreground/85 text-lg sm:grid-cols-10 sm:text-xl">
                          {GLYPH_NUMS.map((char) => (
                            <span key={`n-${char}`} className="rounded-md py-1 transition-colors hover:bg-muted">
                              {char}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </section>

        {/* 3. Logos */}
        <section id="logos" className="scroll-mt-20 space-y-8">
          <div className="space-y-3">
            <Badge variant="outline" className="rounded-full text-xs">
              03 · Brand Marks
            </Badge>
            <h2 className="font-normal text-3xl text-foreground tracking-tight sm:text-5xl">{content.logos.title}</h2>
            <p className="max-w-3xl text-base text-muted-foreground leading-relaxed sm:text-lg">
              {content.logos.intro}
            </p>
          </div>

          {content.logos.disclaimer && (
            <div
              role="note"
              aria-label="Logo Usage Rule"
              className="rounded-2xl border border-amber-500/30 border-l-4 border-l-amber-500 bg-amber-50/60 p-5 sm:p-6 dark:border-amber-500/25 dark:border-l-amber-400 dark:bg-amber-950/20"
            >
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex items-start gap-4">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="size-5" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-foreground text-sm sm:text-base">Logo Usage Rule</p>
                      <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-medium text-[11px] text-amber-800 dark:text-amber-300">
                        Do Not Alter
                      </span>
                    </div>
                    <p className="text-muted-foreground text-sm leading-relaxed sm:text-[15px]">
                      {content.logos.disclaimer.replace(/^\*\s*/, "")}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                  {["Colors", "Shape", "Text", "Dimensions"].map((attr) => (
                    <span
                      key={attr}
                      className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-background/80 px-3 py-1 font-medium text-foreground/85 text-xs"
                    >
                      <Lock className="size-3 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                      {attr}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="space-y-10">
            {activeVariants.map((variant) => {
              const dlUrl = safeUrl(variant.downloadUrl);
              return (
                <div key={variant.id} className="space-y-4">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                    <div>
                      <h3 className="font-normal text-2xl text-foreground sm:text-3xl">{variant.name}</h3>
                      {variant.description && (
                        <p className="mt-1 text-muted-foreground text-sm sm:text-base">{variant.description}</p>
                      )}
                    </div>
                    {dlUrl && (
                      <Button
                        asChild
                        size="sm"
                        className="w-fit rounded-full bg-[#EA4335] text-white hover:bg-[#EA4335]/90 print:hidden"
                      >
                        <a href={dlUrl} target="_blank" rel="noopener noreferrer" download>
                          <Download className="size-4" />
                          {variant.downloadLabel || "Get current logo"}
                        </a>
                      </Button>
                    )}
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    <LogoPreviewCard variant={variant} tone="light" />
                    <LogoPreviewCard variant={variant} tone="dark" />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 4. What You Shouldn't Do */}
        <section id="donts" className="scroll-mt-20 space-y-6">
          <div className="space-y-2">
            <Badge variant="outline" className="rounded-full border-destructive/40 text-destructive text-xs">
              04 · Misuse Guide
            </Badge>
            <h2 className="font-normal text-3xl text-foreground tracking-tight sm:text-5xl">
              {content.logos.dontsTitle}
            </h2>
            <p className="max-w-3xl text-base text-muted-foreground sm:text-lg">{content.logos.dontsIntro}</p>
          </div>
          <div className="grid gap-6 md:grid-cols-2">
            {activeDonts.map((item) => (
              <DontExampleCard key={item.id} item={item} />
            ))}
          </div>
        </section>

        {/* 5. Colors */}
        <section id="colors" className="scroll-mt-20 space-y-8">
          <div className="space-y-3">
            <Badge variant="outline" className="rounded-full text-xs">
              <Palette className="mr-1 size-3" />
              05 · Color Palette
            </Badge>
            <h2 className="font-normal text-3xl text-foreground tracking-tight sm:text-5xl">{content.colors.title}</h2>
            <p className="max-w-3xl text-base text-muted-foreground leading-relaxed sm:text-lg">
              {content.colors.intro}
            </p>
          </div>

          <div className="space-y-10">
            {content.colors.groups.map((group) => (
              <div key={group.id} className="space-y-4">
                <div>
                  <h3 className="font-medium text-foreground text-xl">{group.name}</h3>
                  {group.description && <p className="mt-0.5 text-muted-foreground text-sm">{group.description}</p>}
                </div>
                <div
                  className={cn(
                    "grid gap-4",
                    group.swatches.length <= 2
                      ? "grid-cols-1 sm:grid-cols-2"
                      : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
                  )}
                >
                  {group.swatches.map((swatch) => {
                    const isCopied = copiedHex === swatch.hex;
                    const textClass = swatch.textTone === "light" ? "text-white" : "text-[#1E1E1E]";
                    return (
                      <button
                        key={swatch.id}
                        type="button"
                        onClick={() => handleCopyHex(swatch.hex, swatch.name)}
                        className={cn(
                          "group relative flex min-h-[170px] cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border p-5 text-left transition-transform hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          textClass,
                        )}
                        style={{ backgroundColor: swatch.hex }}
                        title={`Copy ${swatch.hex}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-medium text-sm opacity-90">{swatch.name}</span>
                          <span className="rounded-full bg-black/15 p-1.5 opacity-80 transition-opacity group-hover:opacity-100">
                            {isCopied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                          </span>
                        </div>
                        <div className="space-y-1">
                          <p className="font-mono font-semibold text-xl tracking-wide">{swatch.hex.toUpperCase()}</p>
                          {swatch.usage && <p className="text-xs opacity-80">{swatch.usage}</p>}
                          <p className="text-[11px] opacity-70 print:hidden">
                            {isCopied ? "Copied!" : "Click to copy hex"}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 6. Co-Branding & Clearspace */}
        <section id="co-branding" className="scroll-mt-20 space-y-8">
          <div className="space-y-3">
            <Badge variant="outline" className="rounded-full text-xs">
              06 · Partnerships
            </Badge>
            <h2 className="font-normal text-3xl text-foreground tracking-tight sm:text-5xl">
              {content.coBranding.title}
            </h2>
            <p className="max-w-3xl text-base text-muted-foreground leading-relaxed sm:text-lg">
              {content.coBranding.intro}
            </p>
          </div>

          <div className="space-y-4">
            <h3 className="font-medium text-foreground text-xl">{content.coBranding.clearspaceTitle}</h3>
            <div className="grid gap-6 lg:grid-cols-2">
              {activeLockups.map((lockup) => {
                const safeImg = safeUrl(lockup.imageUrl);
                return (
                  <Card key={lockup.id} className="overflow-hidden border-border/80">
                    <CardHeader className="pb-3">
                      <CardTitle className="font-medium text-lg">{lockup.title}</CardTitle>
                      {lockup.description && <CardDescription>{lockup.description}</CardDescription>}
                    </CardHeader>
                    <CardContent>
                      <div className="flex min-h-[200px] items-center justify-center rounded-xl border bg-[#FEFEFE] p-6 sm:p-8">
                        {safeImg ? (
                          <img
                            src={safeImg}
                            alt={lockup.title}
                            className="max-h-48 w-auto max-w-full object-contain"
                            draggable={false}
                          />
                        ) : (
                          <p className="text-muted-foreground text-sm">No diagram configured</p>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* 7. Legal & Regulatory */}
        <section id="legal" className="scroll-mt-20 space-y-6">
          <div className="space-y-2">
            <Badge variant="outline" className="rounded-full text-xs">
              07 · Legal
            </Badge>
            <h2 className="font-normal text-3xl text-foreground tracking-tight sm:text-5xl">{content.legal.title}</h2>
          </div>

          <Card className="border-border/80">
            <CardContent className="grid gap-6 p-6 sm:p-10 md:grid-cols-2 md:gap-10">
              {content.legal.paragraphs.map((paragraph, idx) => (
                <p key={`legal-${idx}`} className="text-muted-foreground text-sm leading-relaxed sm:text-base">
                  {paragraph}
                </p>
              ))}
            </CardContent>
          </Card>
        </section>

        {/* 8. Thank You & Contact */}
        <section id="contact" className="scroll-mt-20">
          <Card className="overflow-hidden border-border/80 bg-muted/30">
            <CardContent className="flex flex-col items-start justify-between gap-6 p-8 sm:flex-row sm:items-center sm:p-12">
              <div className="space-y-2">
                <h2 className="font-normal text-4xl text-foreground tracking-tight sm:text-6xl">
                  {content.contact.heading}
                </h2>
                {content.contact.note && (
                  <p className="max-w-lg text-muted-foreground text-sm">{content.contact.note}</p>
                )}
              </div>
              <div className="space-y-2 rounded-2xl border bg-background p-5 sm:min-w-[280px]">
                <p className="font-medium text-muted-foreground text-xs uppercase tracking-wider">
                  {content.contact.label}
                </p>
                <a
                  href={`mailto:${content.contact.email}`}
                  className="inline-flex items-center gap-2 font-medium text-foreground text-lg transition-colors hover:text-primary"
                >
                  <Mail className="size-4 text-primary" />
                  {content.contact.email}
                </a>
              </div>
            </CardContent>
          </Card>
          <p className="mt-8 text-center text-muted-foreground text-xs">{content.header.version}</p>
        </section>
      </div>
    </div>
  );
}
