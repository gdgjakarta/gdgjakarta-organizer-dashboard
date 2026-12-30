"use client";

import { useState } from "react";

import { AlertTriangle, Bookmark, BookmarkPlus, ChevronDown, Loader2, RotateCcw } from "lucide-react";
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
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UnsavedChangesDialog } from "@/components/unsaved-changes-dialog";
import { useHashTab } from "@/hooks/use-hash-tab";
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { DEFAULT_RATE_CARD_CONTENT } from "@/lib/rate-card/defaults";
import type {
  RateCardAccessState,
  RateCardContent,
  RateCardDashboardData,
  RateCardResolvedMetrics,
} from "@/lib/rate-card/types";
import {
  getRateCardDashboardDataAction,
  resetRateCardContentAction,
  saveRateCardContentAction,
  setRateCardDefaultsAction,
} from "@/server/rate-card-actions";

import { RateCardBarterTermsTab } from "./rate-card-barter-terms-tab";
import { RateCardHeroTab } from "./rate-card-hero-tab";
import { RateCardInstagramMetricsCard } from "./rate-card-instagram-metrics-card";
import { RateCardPackagesTab } from "./rate-card-packages-tab";
import { RateCardServicesTab } from "./rate-card-services-tab";
import { RateCardShareLinkCard } from "./rate-card-share-link-card";

const EMPTY_ACCESS: RateCardAccessState = { hasActiveToken: false, rawToken: null, rotatedAt: null };

interface RateCardDashboardProps {
  initialData: RateCardDashboardData | null;
}

export function RateCardDashboard({ initialData }: RateCardDashboardProps) {
  const [data, setData] = useState<RateCardDashboardData | null>(initialData);
  const [content, setContent] = useState<RateCardContent>(initialData?.content ?? DEFAULT_RATE_CARD_CONTENT);
  const [savedContent, setSavedContent] = useState<RateCardContent>(initialData?.content ?? DEFAULT_RATE_CARD_CONTENT);
  const [access, setAccess] = useState<RateCardAccessState>(initialData?.access ?? EMPTY_ACCESS);
  const [metrics, setMetrics] = useState<RateCardResolvedMetrics>(
    initialData?.metrics ?? {
      followersCount: 0,
      avgOrganicReelsViews: 0,
      source: "fallback",
      lastSyncedAt: null,
      reelsSampleSize: 0,
    },
  );
  const [activeTab, setActiveTab] = useHashTab("hero");
  const [isSaving, setIsSaving] = useState(false);
  const [isReloading, setIsReloading] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [confirmSetDefaultOpen, setConfirmSetDefaultOpen] = useState(false);

  const hasChanges = JSON.stringify(content) !== JSON.stringify(savedContent);

  const reload = async () => {
    setIsReloading(true);
    const res = await getRateCardDashboardDataAction();
    setIsReloading(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    setData(res.data);
    setContent(res.data.content);
    setSavedContent(res.data.content);
    setAccess(res.data.access);
    setMetrics(res.data.metrics);
  };

  const handleSave = async (): Promise<boolean> => {
    setIsSaving(true);
    const res = await saveRateCardContentAction(content);
    setIsSaving(false);
    if (!res.success) {
      toast.error(res.error);
      return false;
    }
    setContent(res.content);
    setSavedContent(res.content);
    setMetrics(res.metrics);
    toast.success("Rate card saved. The shared link shows the new content immediately.");
    return true;
  };

  const handleSetAsDefault = async () => {
    setIsSaving(true);
    const res = await setRateCardDefaultsAction(content);
    setIsSaving(false);
    setConfirmSetDefaultOpen(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success("Current rate card saved as the new default.");
  };

  const handleResetToDefaults = async () => {
    setIsSaving(true);
    const res = await resetRateCardContentAction();
    setIsSaving(false);
    setConfirmResetOpen(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    setContent(res.content);
    setSavedContent(res.content);
    setMetrics(res.metrics);
    toast.success("Rate card reset to the default content.");
  };

  const {
    showPrompt: showUnsavedPrompt,
    setShowPrompt: setShowUnsavedPrompt,
    isSaving: isSavingAndLeaving,
    cancelNavigation,
    confirmDiscardAndLeave,
    confirmSaveAndLeave,
  } = useUnsavedChanges({
    hasChanges,
    onSave: handleSave,
    onDiscard: () => setContent(savedContent),
  });

  if (!data) {
    return (
      <div className="flex flex-col gap-4">
        <Card className="border-destructive/30">
          <CardContent className="flex flex-col items-start gap-3 p-6">
            <div className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="size-4" aria-hidden="true" />
              <p className="text-sm font-medium">Could not load the rate card.</p>
            </div>
            <p className="text-sm text-muted-foreground">
              Refresh the page, or retry the request. If this keeps happening, confirm the Firestore rules for{" "}
              <code className="font-mono text-xs">rate_card_private</code> are deployed.
            </p>
            <Button type="button" size="sm" variant="outline" onClick={reload} disabled={isReloading}>
              {isReloading ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCcw className="size-4" aria-hidden="true" />
              )}
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-6 pb-24">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">Rate Card</h1>
            {hasChanges ? (
              <Badge
                variant="outline"
                className="gap-1.5 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
              >
                <span className="relative flex size-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
                  <span className="relative inline-flex size-2 rounded-full bg-amber-500" />
                </span>
                Unsaved Changes
              </Badge>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            Manage the unlisted media &amp; promotion rate card. Content is only reachable through the share link.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant="outline" className="gap-1.5">
                <Bookmark className="size-3.5 text-primary" aria-hidden="true" />
                <span>Defaults</span>
                <ChevronDown className="size-3 opacity-60" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem
                onClick={() => setConfirmSetDefaultOpen(true)}
                className="flex cursor-pointer items-center gap-2 py-2 text-xs font-medium text-primary focus:text-primary"
              >
                <BookmarkPlus className="size-3.5" aria-hidden="true" />
                <span>Set Current as Default...</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => setConfirmResetOpen(true)}
                className="flex cursor-pointer items-center gap-2 py-2 text-xs"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                <span>Reset to Default...</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <RateCardShareLinkCard access={access} onAccessChange={setAccess} />
        <RateCardInstagramMetricsCard
          metrics={metrics}
          override={content.metricsOverride}
          instagramConfigured={data.instagramConfigured}
          onMetricsChange={setMetrics}
          onOverrideChange={(override) => setContent({ ...content, metricsOverride: override })}
        />
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <div className="w-full max-w-full overflow-x-auto scrollbar-none tabs-scroll-fade pb-1">
          <TabsList className="inline-flex h-9 w-max items-center justify-start rounded-lg bg-muted p-1 text-muted-foreground">
            <TabsTrigger value="hero" className="shrink-0 flex-none whitespace-nowrap px-3 py-1.5 text-xs sm:text-sm">
              Hero &amp; CTA
            </TabsTrigger>
            <TabsTrigger value="packages" className="shrink-0 flex-none whitespace-nowrap px-3 py-1.5 text-xs sm:text-sm">
              Packages ({content.packages.length})
            </TabsTrigger>
            <TabsTrigger value="services" className="shrink-0 flex-none whitespace-nowrap px-3 py-1.5 text-xs sm:text-sm">
              Single Services ({content.singleServices.length})
            </TabsTrigger>
            <TabsTrigger value="barter" className="shrink-0 flex-none whitespace-nowrap px-3 py-1.5 text-xs sm:text-sm">
              Barter &amp; Terms ({content.terms.length})
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="hero">
          <RateCardHeroTab content={content} onChange={setContent} />
        </TabsContent>
        <TabsContent value="packages">
          <RateCardPackagesTab content={content} onChange={setContent} />
        </TabsContent>
        <TabsContent value="services">
          <RateCardServicesTab content={content} onChange={setContent} />
        </TabsContent>
        <TabsContent value="barter">
          <RateCardBarterTermsTab content={content} onChange={setContent} />
        </TabsContent>
      </Tabs>

      <FloatingSaveBar
        isDirty={hasChanges}
        isSaving={isSaving}
        onSave={() => void handleSave()}
        onDiscard={() => setContent(savedContent)}
        saveLabel="Save Rate Card"
        savingLabel="Saving Rate Card..."
        statusInfo={`${content.packages.length} Packages, ${content.singleServices.length} Services`}
        helperText="Saved content appears on the shared link immediately."
      />

      <UnsavedChangesDialog
        open={showUnsavedPrompt}
        onOpenChange={setShowUnsavedPrompt}
        saving={isSavingAndLeaving}
        onCancel={cancelNavigation}
        onDiscard={confirmDiscardAndLeave}
        onSave={confirmSaveAndLeave}
      />

      <AlertDialog open={confirmSetDefaultOpen} onOpenChange={setConfirmSetDefaultOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Set current values as default?</AlertDialogTitle>
            <AlertDialogDescription>
              This saves your current rate card content as the default baseline in Firestore. Future &quot;Reset
              Defaults&quot; actions will restore this snapshot.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleSetAsDefault()} disabled={isSaving}>
              Set as Default
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmResetOpen} onOpenChange={setConfirmResetOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset to the default rate card?</AlertDialogTitle>
            <AlertDialogDescription>
              Every package, single service, barter note, and term is replaced with the saved default content. This
              cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleResetToDefaults()} disabled={isSaving}>
              Reset Defaults
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
