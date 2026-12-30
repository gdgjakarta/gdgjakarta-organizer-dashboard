"use client";

import { useMemo, useState } from "react";

import Link from "next/link";

import {
  ArrowLeft,
  ArrowRight,
  Building2,
  ExternalLink,
  Eye,
  EyeOff,
  ImageIcon,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";

import { FloatingSaveBar } from "@/app/(main)/dashboard/_components/floating-save-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { UnsavedChangesDialog } from "@/components/unsaved-changes-dialog";
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { useAttendeeCompaniesContent } from "@/lib/content/hooks";
import type { AttendeeCompanyItem, AttendeeCompanyLogoSource } from "@/lib/content/types";
import { matchFigmaLogo, normalizeCompanyKey } from "@/lib/partnership/attendee-companies";
import { cn } from "@/lib/utils";
import {
  curateTopTierCompaniesWithAiAction,
  fetchAllTimeAttendeeCompaniesAction,
  findCompanyLogoWithAiAction,
} from "@/server/attendee-companies-actions";

import { LogoManagerDialog } from "./logo-manager-dialog";

const MAX_COMPANIES = 100;

type FilterMode = "all" | "visible" | "hidden" | "missing_logo";

const LOGO_SOURCE_LABELS: Record<AttendeeCompanyLogoSource, string> = {
  figma: "Figma",
  ai_web: "AI Web",
  upload: "R2 Upload",
  url: "URL",
};

export function AttendeeCompaniesDashboard() {
  const { content, setContent, hasChanges, discardChanges, loading, saving, saveContent } =
    useAttendeeCompaniesContent();

  const [curating, setCurating] = useState(false);
  const [curateStatus, setCurateStatus] = useState<string>("");
  const [batchFindingLogos, setBatchFindingLogos] = useState(false);
  const [findingLogoId, setFindingLogoId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<FilterMode>("all");

  const [logoModalCompanyId, setLogoModalCompanyId] = useState<string | null>(null);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [newCompanyName, setNewCompanyName] = useState("");
  const [newCompanyCategory, setNewCompanyCategory] = useState("");
  const [newCompanyWebsite, setNewCompanyWebsite] = useState("");

  const {
    showPrompt: showUnsavedPrompt,
    setShowPrompt: setShowUnsavedPrompt,
    isSaving: isSavingAndLeaving,
    confirmSaveAndLeave,
    confirmDiscardAndLeave,
    cancelNavigation,
  } = useUnsavedChanges({
    hasChanges,
    onSave: async () => saveContent(content),
    onDiscard: discardChanges,
  });

  const activeLogoCompany = useMemo(
    () => content.companies.find((c) => c.id === logoModalCompanyId) ?? null,
    [content.companies, logoModalCompanyId],
  );

  const stats = useMemo(() => {
    const total = content.companies.length;
    const visibleCount = content.companies.filter((c) => c.visible).length;
    const withLogo = content.companies.filter((c) => Boolean(c.logoUrl)).length;
    const missingLogo = total - withLogo;
    return { total, visibleCount, withLogo, missingLogo };
  }, [content.companies]);

  const filteredCompanies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return content.companies.filter((c) => {
      if (filterMode === "visible" && !c.visible) return false;
      if (filterMode === "hidden" && c.visible) return false;
      if (filterMode === "missing_logo" && c.logoUrl) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) || (c.category ?? "").toLowerCase().includes(q) || c.normalizedKey.includes(q)
      );
    });
  }, [content.companies, filterMode, searchQuery]);

  const handleFetchAndCurateWithAi = async () => {
    setCurating(true);
    setCurateStatus("Scanning all-time event registrations...");
    try {
      const fetchRes = await fetchAllTimeAttendeeCompaniesAction();
      if (!fetchRes.success || !fetchRes.companies) {
        toast.error(fetchRes.error ?? "Failed to fetch attendee companies from registrations.");
        return;
      }

      if (fetchRes.companies.length === 0) {
        toast.warning("No attendee company entries were found in event registrations.");
        return;
      }

      setCurateStatus(`Curating top-tier companies from ${fetchRes.companies.length} organizations with AI...`);
      const curateRes = await curateTopTierCompaniesWithAiAction({
        rawCompanies: fetchRes.companies.map((c) => ({ name: c.name, attendeeCount: c.attendeeCount })),
        maxCompanies: 36,
      });

      if (!curateRes.success || !curateRes.companies) {
        toast.error(curateRes.error ?? "AI curation failed.");
        return;
      }

      // Merge curated results with existing entries so custom logos and hide toggles are preserved
      setContent((prev) => {
        const existingByKey = new Map(prev.companies.map((item) => [item.normalizedKey, item]));
        const merged: AttendeeCompanyItem[] = [];
        const usedKeys = new Set<string>();

        for (const incoming of curateRes.companies ?? []) {
          const existing = existingByKey.get(incoming.normalizedKey);
          usedKeys.add(incoming.normalizedKey);
          if (existing) {
            merged.push({
              ...existing,
              attendeeCount: Math.max(existing.attendeeCount, incoming.attendeeCount),
              category: existing.category || incoming.category,
              websiteUrl: existing.websiteUrl || incoming.websiteUrl,
              logoUrl: existing.logoUrl || incoming.logoUrl,
              logoSource: existing.logoUrl ? existing.logoSource : incoming.logoSource,
              figmaNodeId: existing.figmaNodeId || incoming.figmaNodeId,
            });
          } else {
            merged.push(incoming);
          }
        }

        // Keep any manually added/previously saved companies not returned by this AI run
        for (const existing of prev.companies) {
          if (!usedKeys.has(existing.normalizedKey)) {
            merged.push(existing);
          }
        }

        const capped = merged.slice(0, MAX_COMPANIES).map((item, idx) => ({ ...item, order: idx }));
        return {
          ...prev,
          companies: capped,
          lastSyncedAt: fetchRes.syncedAt,
          lastCuratedAt: curateRes.curatedAt,
          totalUniqueAttendeesScanned: fetchRes.totalUniqueAttendeesWithCompany,
        };
      });

      const figmaMatched = (curateRes.companies ?? []).filter((c) => c.logoSource === "figma").length;
      toast.success(`Curated ${curateRes.companies.length} top-tier companies`, {
        description: `${figmaMatched} logo(s) matched automatically from the Figma library. Remember to save your changes.`,
      });
    } finally {
      setCurating(false);
      setCurateStatus("");
    }
  };

  const handleFindSingleLogoWithAi = async (company: AttendeeCompanyItem) => {
    setFindingLogoId(company.id);
    try {
      const res = await findCompanyLogoWithAiAction({
        companyName: company.name,
        websiteUrl: company.websiteUrl,
      });
      if (!res.success || !res.logoUrl) {
        toast.error(res.error ?? `Could not find logo for ${company.name}.`);
        return;
      }
      setContent((prev) => ({
        ...prev,
        companies: prev.companies.map((c) =>
          c.id === company.id
            ? {
                ...c,
                logoUrl: res.logoUrl,
                logoSource: res.logoSource ?? "ai_web",
                figmaNodeId: res.figmaNodeId ?? c.figmaNodeId,
                websiteUrl: res.websiteUrl ?? c.websiteUrl,
              }
            : c,
        ),
      }));
      toast.success(`Found logo for ${company.name} (${res.logoSource === "figma" ? "Figma" : "AI Web"})`);
    } finally {
      setFindingLogoId(null);
    }
  };

  const handleFindMissingLogosBatch = async () => {
    const missing = content.companies.filter((c) => !c.logoUrl);
    if (missing.length === 0) {
      toast.info("Every company already has a logo.");
      return;
    }

    setBatchFindingLogos(true);
    let foundCount = 0;
    try {
      for (const company of missing) {
        setFindingLogoId(company.id);
        const res = await findCompanyLogoWithAiAction({
          companyName: company.name,
          websiteUrl: company.websiteUrl,
        });
        if (res.success && res.logoUrl) {
          foundCount += 1;
          setContent((prev) => ({
            ...prev,
            companies: prev.companies.map((c) =>
              c.id === company.id
                ? {
                    ...c,
                    logoUrl: res.logoUrl,
                    logoSource: res.logoSource ?? "ai_web",
                    figmaNodeId: res.figmaNodeId ?? c.figmaNodeId,
                    websiteUrl: res.websiteUrl ?? c.websiteUrl,
                  }
                : c,
            ),
          }));
        }
      }
      toast.success(`Logo lookup complete: found ${foundCount} of ${missing.length} missing logo(s).`);
    } finally {
      setFindingLogoId(null);
      setBatchFindingLogos(false);
    }
  };

  const handleAddCompanyManual = () => {
    const cleanName = newCompanyName.trim().slice(0, 100);
    if (!cleanName) {
      toast.error("Company name is required.");
      return;
    }
    if (content.companies.length >= MAX_COMPANIES) {
      toast.error(`Maximum of ${MAX_COMPANIES} companies reached.`);
      return;
    }

    const normalizedKey = normalizeCompanyKey(cleanName);
    if (!normalizedKey) {
      toast.error("Please enter a valid company name.");
      return;
    }
    if (content.companies.some((c) => c.normalizedKey === normalizedKey)) {
      toast.error(`"${cleanName}" is already in the list.`);
      return;
    }

    const figmaMatch = matchFigmaLogo(cleanName);
    const newItem: AttendeeCompanyItem = {
      id: `company-${normalizedKey.replace(/\s+/g, "-")}-${Date.now().toString(36)}`,
      name: cleanName,
      normalizedKey,
      attendeeCount: 1,
      category: newCompanyCategory.trim().slice(0, 60) || undefined,
      websiteUrl: newCompanyWebsite.trim() || undefined,
      logoUrl: figmaMatch?.localSvgPath,
      logoSource: figmaMatch?.localSvgPath ? "figma" : undefined,
      figmaNodeId: figmaMatch?.figmaNodeId,
      visible: true,
      order: content.companies.length,
    };

    setContent((prev) => ({
      ...prev,
      companies: [newItem, ...prev.companies].map((c, idx) => ({ ...c, order: idx })),
    }));
    setNewCompanyName("");
    setNewCompanyCategory("");
    setNewCompanyWebsite("");
    setAddDialogOpen(false);
    toast.success(
      figmaMatch?.localSvgPath
        ? `Added ${cleanName} with logo from Figma library`
        : `Added ${cleanName} — click Manage Logo to attach a logo`,
    );
  };

  const handleToggleCompanyVisible = (id: string) => {
    setContent((prev) => ({
      ...prev,
      companies: prev.companies.map((c) => (c.id === id ? { ...c, visible: !c.visible } : c)),
    }));
  };

  const handleUpdateCompanyField = (id: string, patch: Partial<AttendeeCompanyItem>) => {
    setContent((prev) => ({
      ...prev,
      companies: prev.companies.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const handleMoveCompany = (id: string, direction: -1 | 1) => {
    setContent((prev) => {
      const idx = prev.companies.findIndex((c) => c.id === id);
      const nextIdx = idx + direction;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.companies.length) return prev;
      const copy = [...prev.companies];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return {
        ...prev,
        companies: copy.map((c, i) => ({ ...c, order: i })),
      };
    });
  };

  const handleRemoveCompany = (id: string) => {
    setContent((prev) => ({
      ...prev,
      companies: prev.companies.filter((c) => c.id !== id).map((c, i) => ({ ...c, order: i })),
    }));
  };

  if (loading) {
    return (
      <div aria-busy="true" className="space-y-6 pb-24">
        <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2 min-w-0">
            <Skeleton className="h-8 w-60 max-w-full" />
            <Skeleton className="h-4 w-96 max-w-full" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-8 w-44 max-w-full rounded-lg" />
            <Skeleton className="h-8 w-36 max-w-full rounded-lg" />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {["sk-1", "sk-2", "sk-3", "sk-4"].map((id) => (
            <Skeleton key={id} className="h-20 w-full rounded-xl" />
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {["c-1", "c-2", "c-3", "c-4", "c-5", "c-6", "c-7", "c-8"].map((id) => (
            <Skeleton key={id} className="h-52 w-full rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-28">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="break-words font-bold text-2xl tracking-tight">Attendee Companies</h1>
            <Badge variant={content.enabled ? "default" : "secondary"}>
              {content.enabled ? "Live on /partnership" : "Hidden"}
            </Badge>
          </div>
          <p className="max-w-xl text-muted-foreground text-sm">
            Curate top-tier attendee brands with AI, manage logos from Figma or R2, and control visibility on the
            Partnership page.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex h-8 max-w-full items-center divide-x divide-border rounded-lg border border-border bg-background">
            <Label
              htmlFor="attendee-companies-enabled"
              className="flex h-full cursor-pointer items-center gap-2 px-2.5 font-medium text-xs select-none"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-1.5 rounded-full transition-colors",
                  content.enabled ? "bg-emerald-500" : "bg-muted-foreground/40",
                )}
              />
              <span>Show live</span>
              <Switch
                id="attendee-companies-enabled"
                size="sm"
                checked={content.enabled}
                onCheckedChange={(checked) => setContent((prev) => ({ ...prev, enabled: checked }))}
              />
            </Label>

            <Link
              href="/partnership#attendee-companies"
              target="_blank"
              className="inline-flex h-full items-center gap-1.5 rounded-r-[7px] px-2.5 font-medium text-muted-foreground text-xs transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <ExternalLink className="size-3.5" />
              <span>View</span>
            </Link>
          </div>

          <Button
            type="button"
            onClick={() => void handleFetchAndCurateWithAi()}
            disabled={curating || batchFindingLogos}
            title="Fetch all-time attendee companies and curate top-tier brands with AI"
          >
            {curating ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                Curating...
              </>
            ) : (
              <>
                <Sparkles className="size-3.5" />
                Curate with AI
              </>
            )}
          </Button>
        </div>
      </div>

      {curateStatus && (
        <div className="flex min-w-0 items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm text-foreground">
          <Loader2 className="size-4 shrink-0 animate-spin text-primary" />
          <span className="min-w-0 break-words">{curateStatus}</span>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-muted-foreground text-xs">Curated Companies</p>
            <p className="mt-1 font-bold text-2xl">{stats.total}</p>
            <p className="text-[11px] text-muted-foreground">Cap: {MAX_COMPANIES} max</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-muted-foreground text-xs">Visible on /partnership</p>
            <p className="mt-1 font-bold text-2xl">{stats.visibleCount}</p>
            <p className="text-[11px] text-muted-foreground">{stats.total - stats.visibleCount} hidden</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-muted-foreground text-xs">Logos Ready</p>
            <p className="mt-1 font-bold text-2xl">{stats.withLogo}</p>
            <p className="text-[11px] text-muted-foreground">{stats.missingLogo} missing logo</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-muted-foreground text-xs">Attendees Scanned</p>
            <p className="mt-1 font-bold text-2xl">
              {content.totalUniqueAttendeesScanned ? content.totalUniqueAttendeesScanned.toLocaleString() : "—"}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {content.lastCuratedAt
                ? `Curated ${new Date(content.lastCuratedAt).toLocaleDateString()}`
                : "Not synced yet"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Section Copy Settings */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Section Header Copy</CardTitle>
          <CardDescription>Displayed above the company logo grid on the public Partnership page.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ac-badge">Eyebrow Badge</Label>
              <Input
                id="ac-badge"
                maxLength={100}
                value={content.badge}
                onChange={(e) => setContent((prev) => ({ ...prev, badge: e.target.value }))}
                placeholder="Community Reach"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ac-title">Section Title</Label>
              <Input
                id="ac-title"
                maxLength={200}
                value={content.title}
                onChange={(e) => setContent((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="Where Our Attendees Work"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ac-description">Description</Label>
            <Textarea
              id="ac-description"
              maxLength={600}
              rows={2}
              value={content.description}
              onChange={(e) => setContent((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Engineers, product builders, and tech leaders from leading companies join GDG Jakarta events."
            />
          </div>
        </CardContent>
      </Card>

      {/* Toolbar: Search, Filter, Bulk Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className="relative w-full min-w-0 flex-1 sm:min-w-[220px] sm:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter companies or categories..."
              className="pl-9"
            />
          </div>
          <div className="flex max-w-full flex-wrap items-center gap-1 rounded-lg border bg-muted/40 p-1">
            {(
              [
                { key: "all", label: `All (${stats.total})` },
                { key: "visible", label: `Visible (${stats.visibleCount})` },
                { key: "hidden", label: `Hidden (${stats.total - stats.visibleCount})` },
                { key: "missing_logo", label: `Missing Logo (${stats.missingLogo})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilterMode(tab.key)}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium text-xs transition-colors",
                  filterMode === tab.key
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {stats.missingLogo > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={batchFindingLogos || curating}
              onClick={() => void handleFindMissingLogosBatch()}
            >
              {batchFindingLogos ? (
                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
              ) : (
                <Wand2 className="mr-1.5 size-3.5" />
              )}
              Find Missing Logos ({stats.missingLogo})
            </Button>
          )}
          <Button type="button" variant="outline" size="sm" onClick={() => setAddDialogOpen(true)}>
            <Plus className="mr-1.5 size-3.5" />
            Add Company
          </Button>
        </div>
      </div>

      {/* Companies Grid */}
      {filteredCompanies.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
            <Building2 className="size-10 text-muted-foreground/40" />
            <div className="space-y-1">
              <p className="font-medium text-sm">
                {content.companies.length === 0
                  ? "No attendee companies curated yet"
                  : "No companies match the current filter"}
              </p>
              <p className="max-w-md text-muted-foreground text-xs">
                {content.companies.length === 0
                  ? "Click Curate with AI to scan all-time event registrations and pull top-tier company logos from Figma."
                  : "Clear your search or switch filter tabs to view other companies."}
              </p>
            </div>
            {content.companies.length === 0 && (
              <Button type="button" onClick={() => void handleFetchAndCurateWithAi()} disabled={curating}>
                <Sparkles className="size-3.5" />
                Curate with AI
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredCompanies.map((company) => {
            const isFinding = findingLogoId === company.id;
            const globalIdx = content.companies.findIndex((c) => c.id === company.id);
            return (
              <Card
                key={company.id}
                className={cn("flex flex-col justify-between transition-opacity", !company.visible && "opacity-65")}
              >
                <CardContent className="space-y-3 p-4">
                  {/* Top row: Logo preview + source badge + visibility toggle */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      {company.logoSource ? (
                        <Badge variant="secondary" className="text-[10px]">
                          {LOGO_SOURCE_LABELS[company.logoSource]}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px] text-amber-600 dark:text-amber-400">
                          No Logo
                        </Badge>
                      )}
                      {company.attendeeCount > 0 && (
                        <Badge variant="outline" className="text-[10px]">
                          {company.attendeeCount} attendee{company.attendeeCount === 1 ? "" : "s"}
                        </Badge>
                      )}
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant={company.visible ? "secondary" : "outline"}
                      className="h-7 shrink-0 gap-1 px-2 text-xs"
                      onClick={() => handleToggleCompanyVisible(company.id)}
                      title={company.visible ? "Hide from live Partnership page" : "Show on live Partnership page"}
                    >
                      {company.visible ? (
                        <>
                          <Eye className="size-3.5" />
                          Shown
                        </>
                      ) : (
                        <>
                          <EyeOff className="size-3.5" />
                          Hidden
                        </>
                      )}
                    </Button>
                  </div>

                  {/* Clickable logo stage */}
                  <div className="group relative flex h-24 w-full items-center justify-center rounded-lg border border-border/70 bg-muted/30 transition-colors hover:border-primary/60 hover:bg-muted/50">
                    <button
                      type="button"
                      onClick={() => setLogoModalCompanyId(company.id)}
                      className="flex h-full w-full items-center justify-center rounded-lg p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                    >
                      {company.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={company.logoUrl} alt={company.name} className="max-h-16 max-w-full object-contain" />
                      ) : (
                        <div className="flex flex-col items-center gap-1 text-muted-foreground">
                          <ImageIcon className="size-6 opacity-50" />
                          <span className="text-[11px]">Click to set logo</span>
                        </div>
                      )}
                    </button>
                    {company.logoUrl && (
                      <Button
                        type="button"
                        variant="destructive"
                        size="icon-xs"
                        className="absolute top-1.5 right-1.5 opacity-0 shadow-xs transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                        onClick={() => {
                          handleUpdateCompanyField(company.id, {
                            logoUrl: undefined,
                            logoSource: undefined,
                            storageKey: undefined,
                            figmaNodeId: undefined,
                          });
                          toast.success(`Removed logo for ${company.name}`);
                        }}
                        title="Remove logo"
                        aria-label={`Remove logo for ${company.name}`}
                      >
                        <Trash2 className="size-3" />
                      </Button>
                    )}
                    <span className="pointer-events-none absolute right-2 bottom-1.5 rounded bg-background/90 px-1.5 py-0.5 font-medium text-[10px] text-foreground opacity-0 shadow-xs transition-opacity group-hover:opacity-100">
                      Manage Logo
                    </span>
                  </div>

                  {/* Editable metadata */}
                  <div className="space-y-2">
                    <Input
                      value={company.name}
                      maxLength={100}
                      onChange={(e) => handleUpdateCompanyField(company.id, { name: e.target.value })}
                      className="h-8 font-medium text-sm"
                      aria-label="Company name"
                    />
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      <Input
                        value={company.category ?? ""}
                        maxLength={60}
                        onChange={(e) => handleUpdateCompanyField(company.id, { category: e.target.value })}
                        placeholder="Category"
                        className="h-7 text-xs"
                        aria-label="Company category"
                      />
                      <Input
                        value={company.websiteUrl ?? ""}
                        onChange={(e) => handleUpdateCompanyField(company.id, { websiteUrl: e.target.value })}
                        placeholder="https://..."
                        className="h-7 text-xs"
                        aria-label="Company website"
                      />
                    </div>
                  </div>

                  {/* Footer actions */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-t pt-2.5">
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => setLogoModalCompanyId(company.id)}
                      >
                        Logo
                      </Button>
                      {!company.logoUrl && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          disabled={isFinding || batchFindingLogos}
                          onClick={() => void handleFindSingleLogoWithAi(company)}
                        >
                          {isFinding ? (
                            <Loader2 className="mr-1 size-3 animate-spin" />
                          ) : (
                            <Sparkles className="mr-1 size-3" />
                          )}
                          AI Find
                        </Button>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        disabled={globalIdx <= 0}
                        onClick={() => handleMoveCompany(company.id, -1)}
                        aria-label="Move left"
                      >
                        <ArrowLeft className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        disabled={globalIdx >= content.companies.length - 1}
                        onClick={() => handleMoveCompany(company.id, 1)}
                        aria-label="Move right"
                      >
                        <ArrowRight className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 text-destructive hover:text-destructive"
                        onClick={() => handleRemoveCompany(company.id)}
                        aria-label={`Remove ${company.name}`}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Logo Manager Dialog */}
      <LogoManagerDialog
        company={activeLogoCompany}
        open={Boolean(activeLogoCompany)}
        onOpenChange={(open) => {
          if (!open) setLogoModalCompanyId(null);
        }}
        onApplyLogo={(update) => {
          if (!activeLogoCompany) return;
          handleUpdateCompanyField(activeLogoCompany.id, {
            logoUrl: update.logoUrl,
            logoSource: update.logoSource,
            storageKey: update.storageKey,
            figmaNodeId: update.figmaNodeId,
            websiteUrl: update.websiteUrl ?? activeLogoCompany.websiteUrl,
          });
        }}
        onRemoveLogo={() => {
          if (!activeLogoCompany) return;
          handleUpdateCompanyField(activeLogoCompany.id, {
            logoUrl: undefined,
            logoSource: undefined,
            storageKey: undefined,
            figmaNodeId: undefined,
          });
        }}
      />

      {/* Manual Add Company Dialog */}
      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Attendee Company</DialogTitle>
            <DialogDescription>
              Automatically matches logos from the Figma Logo Library when available.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="new-company-name">Company Name</Label>
              <Input
                id="new-company-name"
                value={newCompanyName}
                onChange={(e) => setNewCompanyName(e.target.value)}
                placeholder="e.g. Tokopedia, BCA, GoPay, Google"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddCompanyManual();
                  }
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-company-category">Category (optional)</Label>
              <Input
                id="new-company-category"
                value={newCompanyCategory}
                onChange={(e) => setNewCompanyCategory(e.target.value)}
                placeholder="e.g. Tech, Banking, Fintech, Telco"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-company-website">Website URL (optional)</Label>
              <Input
                id="new-company-website"
                value={newCompanyWebsite}
                onChange={(e) => setNewCompanyWebsite(e.target.value)}
                placeholder="https://example.com"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAddDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleAddCompanyManual}>
              Add Company
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <FloatingSaveBar
        isDirty={hasChanges}
        isSaving={saving}
        onSave={() => {
          void saveContent(content);
        }}
        onDiscard={discardChanges}
        helperText="You have unsaved Attendee Companies changes"
      />

      <UnsavedChangesDialog
        open={showUnsavedPrompt}
        onOpenChange={setShowUnsavedPrompt}
        saving={isSavingAndLeaving}
        onSave={confirmSaveAndLeave}
        onDiscard={confirmDiscardAndLeave}
        onCancel={cancelNavigation}
      />
    </div>
  );
}
