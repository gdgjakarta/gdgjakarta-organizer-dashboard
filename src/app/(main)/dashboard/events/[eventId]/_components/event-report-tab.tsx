"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  CalendarIcon,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { FloatingSaveBar } from "@/app/(main)/dashboard/_components/floating-save-bar";
import { Shimmer } from "@/components/shimmer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  buildEventReportAiPrompt,
  computeEventReportMetrics,
  createDefaultEventReport,
  type EventReportData,
  formatEventReportPlace,
  formatEventReportStatus,
  formatReportPct,
  GOOGLE_REPORT_PRODUCT_COLUMNS,
  sanitizeEventReportPayload,
} from "@/lib/events/event-report";
import type { EventSpeakerConfirmation, FirestoreEvent, FirestoreRegistration } from "@/lib/firestore/types";
import {
  clearCachedDocsAccessToken,
  createEventReportGoogleDoc,
  GoogleDocsApiError,
  requestDocsAndDriveAccessToken,
} from "@/lib/google-drive/event-report-docs";
import { type DriveSpreadsheetItem, listDriveSpreadsheets } from "@/lib/google-drive/venue-tickets";
import {
  generateEventReportInsightsAction,
  getEventOnlineViewersAction,
  getEventReportAction,
  type OnlineViewersMetricType,
  saveEventReportAction,
} from "@/server/event-report-actions";
import { createShortLinkAction, getEventShortLinksAction } from "@/server/shortio-actions";
import { getEventSpeakerConfirmationsAction } from "@/server/speaker-confirmation-actions";
import { useAuthStore } from "@/stores/auth/auth-provider";

import { DriveFolderPicker } from "./drive-folder-picker";

const EVENT_REPORT_STATUS_OPTIONS = ["Completed", "Upcoming", "In Progress", "Postponed", "Canceled"] as const;

interface EventReportTabProps {
  event: FirestoreEvent;
  registrations: FirestoreRegistration[];
}

export function EventReportTab({ event, registrations }: EventReportTabProps) {
  const user = useAuthStore((s) => s.user);
  const eventId = String(event.id);

  const [speakers, setSpeakers] = useState<EventSpeakerConfirmation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isGeneratingDoc, setIsGeneratingDoc] = useState(false);
  const [autoOnlineInfo, setAutoOnlineInfo] = useState<{
    viewers: number;
    metricType: OnlineViewersMetricType;
    videoId?: string;
  }>({ viewers: 0, metricType: "none" });

  // Date Picker state
  const [datePickerOpen, setDatePickerOpen] = useState(false);

  // Google Sheets Picker state
  const [sheetPickerOpen, setSheetPickerOpen] = useState(false);
  const [sheetSearch, setSheetSearch] = useState("");
  const [driveSheets, setDriveSheets] = useState<DriveSpreadsheetItem[]>([]);
  const [isLoadingSheets, setIsLoadingSheets] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  // 10 Best Photos short link state
  const [photosShortLink, setPhotosShortLink] = useState<string | null>(null);
  const [isCheckingPhotosShortLink, setIsCheckingPhotosShortLink] = useState(false);
  const [isGeneratingPhotosShortLink, setIsGeneratingPhotosShortLink] = useState(false);
  const [copiedDocUrl, setCopiedDocUrl] = useState(false);
  const [aiDialogOpen, setAiDialogOpen] = useState(false);
  const [aiPromptText, setAiPromptText] = useState("");
  const [aiAdditionalNotes, setAiAdditionalNotes] = useState("");
  const [isGeneratingAiInsights, setIsGeneratingAiInsights] = useState(false);

  const liveMetrics = useMemo(
    () => computeEventReportMetrics(event, registrations, speakers),
    [event, registrations, speakers],
  );

  const [report, setReport] = useState<EventReportData>(() =>
    createDefaultEventReport(event, computeEventReportMetrics(event, registrations, [])),
  );
  const savedSnapshotRef = useRef<string>(JSON.stringify(sanitizeEventReportPayload(report)));

  useEffect(() => {
    let mounted = true;
    async function load() {
      setIsLoading(true);
      try {
        const candidateVideoUrls = [
          event.attendee_virtual_venue_link,
          event.join_virtual_event_url,
          event.highlight_video_url,
          event.video_url,
        ].filter((u): u is string => Boolean(u && u.trim()));

        const [reportRes, speakersRes, onlineRes] = await Promise.all([
          getEventReportAction(eventId),
          getEventSpeakerConfirmationsAction(eventId).catch(() => ({ success: false, confirmations: [] })),
          getEventOnlineViewersAction(eventId, candidateVideoUrls).catch(() => ({
            success: false,
            viewers: 0,
            metricType: "none" as const,
          })),
        ]);
        if (!mounted) return;

        const loadedSpeakers =
          speakersRes.success && Array.isArray(speakersRes.confirmations) ? speakersRes.confirmations : [];
        setSpeakers(loadedSpeakers);

        const onlineViewers = onlineRes.success ? onlineRes.viewers : 0;
        setAutoOnlineInfo({
          viewers: onlineViewers,
          metricType: onlineRes.metricType,
          videoId: "videoId" in onlineRes ? onlineRes.videoId : undefined,
        });

        const computed = {
          ...computeEventReportMetrics(event, registrations, loadedSpeakers),
          online_attendees: onlineViewers,
        };
        const defaultPlace = formatEventReportPlace(event);
        const defaultStatus = formatEventReportStatus(event);
        const initial =
          reportRes.success && reportRes.data
            ? sanitizeEventReportPayload({
                ...reportRes.data,
                event_place: reportRes.data.event_place?.trim() || defaultPlace,
                event_status:
                  !reportRes.data.event_status?.trim() ||
                  (reportRes.data.event_status.trim().toLowerCase() === "published" && defaultStatus === "Completed")
                    ? defaultStatus
                    : reportRes.data.event_status,
              })
            : createDefaultEventReport(event, computed);

        setReport(initial);
        savedSnapshotRef.current = JSON.stringify(sanitizeEventReportPayload(initial));
      } catch (err) {
        console.warn("[EventReportTab] Failed loading report:", err);
      } finally {
        if (mounted) setIsLoading(false);
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, [event, eventId, registrations]);

  const selectedEventDate = useMemo(() => {
    const raw = (report.event_date_label || "").trim();
    if (!raw) return undefined;
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  }, [report.event_date_label]);

  const currentSerialized = useMemo(() => JSON.stringify(sanitizeEventReportPayload(report)), [report]);
  const isDirty = !isLoading && currentSerialized !== savedSnapshotRef.current;

  const loadDriveSheets = useCallback(
    async (query: string, forceConsent = false) => {
      setIsLoadingSheets(true);
      setSheetError(null);
      try {
        if (forceConsent) clearCachedDocsAccessToken();
        let token = await requestDocsAndDriveAccessToken(user?.email, forceConsent);
        try {
          const sheets = await listDriveSpreadsheets(token, query);
          setDriveSheets(sheets);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const isAuthErr =
            (err instanceof GoogleDocsApiError && err.status === 401) ||
            /unauthenticated|invalid credentials|401/i.test(msg);
          if (!forceConsent && isAuthErr) {
            clearCachedDocsAccessToken();
            token = await requestDocsAndDriveAccessToken(user?.email, true);
            const sheets = await listDriveSpreadsheets(token, query);
            setDriveSheets(sheets);
          } else {
            throw err;
          }
        }
      } catch (err) {
        setSheetError(err instanceof Error ? err.message : "Failed to load Google Sheets.");
      } finally {
        setIsLoadingSheets(false);
      }
    },
    [user?.email],
  );

  useEffect(() => {
    if (!sheetPickerOpen) return;
    const timer = setTimeout(() => {
      void loadDriveSheets(sheetSearch);
    }, 250);
    return () => clearTimeout(timer);
  }, [sheetPickerOpen, sheetSearch, loadDriveSheets]);

  useEffect(() => {
    const folderUrl = report.best_photos_folder_url?.trim();
    if (!folderUrl) {
      setPhotosShortLink(null);
      setIsCheckingPhotosShortLink(false);
      return;
    }
    if (folderUrl.includes("gdgjakarta.org")) {
      setPhotosShortLink(folderUrl);
      setIsCheckingPhotosShortLink(false);
      return;
    }

    let mounted = true;
    setIsCheckingPhotosShortLink(true);
    void getEventShortLinksAction({ liveUrl: folderUrl })
      .then((res) => {
        if (!mounted) return;
        setPhotosShortLink(res.success && res.data?.liveShortLink?.shortURL ? res.data.liveShortLink.shortURL : null);
      })
      .catch(() => {
        if (mounted) setPhotosShortLink(null);
      })
      .finally(() => {
        if (mounted) setIsCheckingPhotosShortLink(false);
      });

    return () => {
      mounted = false;
    };
  }, [report.best_photos_folder_url]);

  const handleGeneratePhotosShortLink = async () => {
    const folderUrl = report.best_photos_folder_url?.trim();
    if (!folderUrl) return;
    setIsGeneratingPhotosShortLink(true);
    try {
      const res = await createShortLinkAction({
        originalURL: folderUrl,
        title: `${report.event_name || "GDG Jakarta Event"} - 10 Best Photos`,
      });
      if (res.success && res.data?.shortURL) {
        setPhotosShortLink(res.data.shortURL);
        toast.success("Short link generated for 10 Best Photos folder.");
      } else {
        toast.error(res.error || "Failed to generate short link.");
      }
    } catch {
      toast.error("Failed to generate short link.");
    } finally {
      setIsGeneratingPhotosShortLink(false);
    }
  };

  const updateNumberField = useCallback((key: keyof EventReportData, value: string) => {
    const parsed = value === "" ? 0 : Math.max(0, Math.round(Number(value) || 0));
    setReport((prev) => ({ ...prev, [key]: parsed }));
  }, []);

  const toggleProduct = useCallback((product: string) => {
    setReport((prev) => {
      const exists = prev.products_covered.includes(product);
      const nextProducts = exists
        ? prev.products_covered.filter((p) => p !== product)
        : [...prev.products_covered, product];
      return { ...prev, products_covered: nextProducts };
    });
  }, []);

  const handleRecalculate = () => {
    setReport((prev) => ({
      ...prev,
      inperson_attendees: liveMetrics.inperson_attendees,
      online_attendees: autoOnlineInfo.viewers > 0 ? autoOnlineInfo.viewers : prev.online_attendees,
      prodev_attendees: liveMetrics.prodev_attendees,
      female_attendees: liveMetrics.female_attendees,
      speakers_count: liveMetrics.speakers_count,
      googler_speakers_count: liveMetrics.googler_speakers_count,
      gde_speakers_count: liveMetrics.gde_speakers_count,
      content_covered: prev.content_covered || liveMetrics.content_covered,
      products_covered: Array.from(new Set([...prev.products_covered, ...liveMetrics.suggested_products])),
    }));
    toast.success("Recalculated live counts from attendees, speakers, and stream links.");
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await saveEventReportAction(eventId, report);
      if (!res.success || !res.data) {
        toast.error(res.error || "Failed to save Event Report.");
        return;
      }
      setReport(res.data);
      savedSnapshotRef.current = JSON.stringify(sanitizeEventReportPayload(res.data));
      toast.success("Event Report saved.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDiscard = () => {
    try {
      const restored = JSON.parse(savedSnapshotRef.current) as EventReportData;
      setReport(restored);
      toast.info("Discarded unsaved changes.");
    } catch {
      // ignore parse errors
    }
  };

  const handleCopyPrompt = async (mode: "insights" | "full_markdown") => {
    try {
      const prompt = buildEventReportAiPrompt({
        mode,
        report: {
          ...sanitizeEventReportPayload(report),
          confirmed_attendees: liveMetrics.confirmed_attendees,
        },
        speakers,
      });
      await navigator.clipboard.writeText(prompt);
      toast.success(
        mode === "insights"
          ? "AI prompt for Insights & Highlights copied to clipboard."
          : "Full Event Report Markdown prompt copied to clipboard.",
      );
    } catch {
      toast.error("Failed to copy prompt to clipboard.");
    }
  };

  const handleOpenAiInsightsDialog = () => {
    setAiPromptText(buildEventReportAiPrompt({ mode: "insights", report, speakers }));
    setAiDialogOpen(true);
  };

  const handleGenerateAiInsights = async () => {
    setIsGeneratingAiInsights(true);
    try {
      const res = await generateEventReportInsightsAction({
        prompt: aiPromptText,
        additionalNotes: aiAdditionalNotes,
      });
      if (!res.success || !res.text) {
        toast.error(res.error || "Failed to generate AI insights.");
        return;
      }
      setReport((prev) => ({ ...prev, insights_highlight: res.text! }));
      setAiDialogOpen(false);
      toast.success("AI insights generated and applied.");
    } catch {
      toast.error("Failed to generate AI insights.");
    } finally {
      setIsGeneratingAiInsights(false);
    }
  };

  const handleGenerateGoogleDoc = async () => {
    setIsGeneratingDoc(true);
    try {
      const sanitized = sanitizeEventReportPayload(report);
      let accessToken = await requestDocsAndDriveAccessToken(user?.email, false);

      let result: { docId: string; docUrl: string; updated: boolean };
      try {
        result = await createEventReportGoogleDoc(
          { ...sanitized, confirmed_attendees: liveMetrics.confirmed_attendees },
          accessToken,
          { existingDocId: sanitized.generated_doc_id },
        );
      } catch (err) {
        if (err instanceof GoogleDocsApiError && err.status === 401) {
          accessToken = await requestDocsAndDriveAccessToken(user?.email, true);
          result = await createEventReportGoogleDoc(
            { ...sanitized, confirmed_attendees: liveMetrics.confirmed_attendees },
            accessToken,
            { existingDocId: sanitized.generated_doc_id },
          );
        } else {
          throw err;
        }
      }

      const nextReport: EventReportData = {
        ...sanitized,
        generated_doc_id: result.docId,
        generated_doc_url: result.docUrl,
        generated_at: new Date().toISOString(),
        generated_by_email: user?.email ?? undefined,
      };
      const saveRes = await saveEventReportAction(eventId, nextReport);
      if (saveRes.success && saveRes.data) {
        setReport(saveRes.data);
        savedSnapshotRef.current = JSON.stringify(sanitizeEventReportPayload(saveRes.data));
      } else {
        setReport(nextReport);
      }

      toast.success(result.updated ? "Google Doc updated!" : "Google Doc created!", {
        action: {
          label: "Open Doc",
          onClick: () => window.open(result.docUrl, "_blank", "noopener,noreferrer"),
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to generate Google Doc.";
      toast.error(msg);
    } finally {
      setIsGeneratingDoc(false);
    }
  };

  const suggestedSet = useMemo(() => new Set(liveMetrics.suggested_products), [liveMetrics.suggested_products]);

  const dropRateNum =
    liveMetrics.confirmed_attendees > 0
      ? (Math.max(0, liveMetrics.confirmed_attendees - report.inperson_attendees) / liveMetrics.confirmed_attendees) *
        100
      : null;
  const dropRateLabel =
    dropRateNum !== null ? `${dropRateNum % 1 === 0 ? dropRateNum.toFixed(0) : dropRateNum.toFixed(1)}%` : null;
  let dropRateColorClass = "text-emerald-600 dark:text-emerald-400";
  if (dropRateNum !== null && dropRateNum > 60) {
    dropRateColorClass = "text-rose-600 dark:text-rose-400";
  } else if (dropRateNum !== null && dropRateNum > 35) {
    dropRateColorClass = "text-amber-600 dark:text-amber-400";
  }

  const hasGeneratedDoc = Boolean(report.generated_doc_id || report.generated_doc_url);
  const proDevPct = formatReportPct(report.prodev_attendees, report.inperson_attendees);
  const femalePct = formatReportPct(report.female_attendees, report.inperson_attendees);

  if (isLoading) {
    return (
      <div className="space-y-6 pb-20" role="status" aria-busy="true" aria-label="Loading Event Report">
        <Card>
          <CardHeader className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2">
              <Shimmer className="h-5 w-64" />
              <Shimmer className="h-4 w-96 max-w-full" />
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
              <Shimmer className="h-8 w-28" />
              <Shimmer className="h-8 w-32" />
              <Shimmer className="h-8 w-40" />
            </div>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Shimmer className="h-14" />
            <Shimmer className="h-14" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="space-y-2">
            <Shimmer className="h-5 w-40" />
            <Shimmer className="h-4 w-80 max-w-full" />
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
              <Shimmer className="h-14 lg:col-span-3" />
              <Shimmer className="h-14 lg:col-span-5" />
              <Shimmer className="h-14 lg:col-span-2" />
              <Shimmer className="h-14 lg:col-span-2" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Shimmer className="h-16" />
              <Shimmer className="h-16" />
              <Shimmer className="h-16" />
              <Shimmer className="h-16" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Shimmer className="h-16" />
              <Shimmer className="h-16" />
              <Shimmer className="h-16" />
              <Shimmer className="h-16" />
            </div>
            <Shimmer className="h-24" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="space-y-2">
            <Shimmer className="h-5 w-36" />
            <Shimmer className="h-4 w-72 max-w-full" />
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-4">
            <Shimmer className="h-40" />
            <Shimmer className="h-40" />
            <Shimmer className="h-40" />
            <Shimmer className="h-40" />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20">
      {/* Top Action & Google Doc Card */}
      <Card>
        <CardHeader className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <FileText className="size-4 text-primary" />
                Event Report &amp; Google Docs Generator
              </CardTitle>
              <Badge variant="outline" className="text-[11px]">
                Executive Organizer Only
              </Badge>
            </div>
            <CardDescription>
              Auto-populates checked-in turnout, female &amp; ProDev attendees, speaker ecosystem counts, and Google
              products covered, then creates a formatted Google Doc in your Drive.
            </CardDescription>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRecalculate}
              title="Recalculate live metrics from checked-in attendees and speakers"
              className="h-8 gap-1.5 whitespace-nowrap text-xs"
            >
              <RefreshCw className="size-3.5" />
              Recalculate
            </Button>

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 whitespace-nowrap text-xs">
                  <Sparkles className="size-3.5 text-indigo-600 dark:text-indigo-400" />
                  Copy AI Prompt
                  <ChevronDown className="size-3 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="text-[11px] text-muted-foreground">
                  Copy Verified Event Data + Prompt
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void handleCopyPrompt("insights")} className="gap-2 text-xs">
                  <Sparkles className="size-3.5 text-indigo-600 dark:text-indigo-400" />
                  <div className="flex flex-col">
                    <span className="font-medium">Draft Insights &amp; Highlights</span>
                    <span className="text-[10px] text-muted-foreground">Generate bullet summary for the report</span>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void handleCopyPrompt("full_markdown")} className="gap-2 text-xs">
                  <Copy className="size-3.5 text-muted-foreground" />
                  <div className="flex flex-col">
                    <span className="font-medium">Copy Full Report (Markdown)</span>
                    <span className="text-[10px] text-muted-foreground">All template sections in Markdown</span>
                  </div>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              type="button"
              size="sm"
              onClick={() => void handleGenerateGoogleDoc()}
              disabled={isGeneratingDoc}
              className="h-8 gap-1.5 whitespace-nowrap text-xs"
            >
              {isGeneratingDoc ? <Loader2 className="size-3.5 animate-spin" /> : <FileText className="size-3.5" />}
              {isGeneratingDoc
                ? hasGeneratedDoc
                  ? "Updating Doc..."
                  : "Creating Doc..."
                : hasGeneratedDoc
                  ? "Update Google Doc"
                  : "Generate Google Doc"}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel className="flex items-center gap-1.5">
                <FolderOpen className="size-3.5 text-muted-foreground" />
                Destination Google Drive Folder (Optional)
              </FieldLabel>
              <DriveFolderPicker
                valueUrl={report.drive_folder_url}
                valueName={report.drive_folder_name}
                placeholder="My Drive (Default)"
                allowRootDefault
                userEmail={user?.email}
                onSelect={(folder) =>
                  setReport((prev) => ({
                    ...prev,
                    drive_folder_url: folder?.url ?? "",
                    drive_folder_name: folder?.name ?? "",
                  }))
                }
              />
            </Field>

            <div className="flex flex-col justify-end">
              {report.generated_doc_url ? (
                <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/40 px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium">Latest Generated Google Doc</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {report.generated_at
                        ? `Last updated ${new Date(report.generated_at).toLocaleString()}`
                        : "Ready to view"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      onClick={async () => {
                        if (!report.generated_doc_url) return;
                        try {
                          await navigator.clipboard.writeText(report.generated_doc_url);
                          setCopiedDocUrl(true);
                          toast.success("Google Doc link copied to clipboard.");
                          setTimeout(() => setCopiedDocUrl(false), 2000);
                        } catch {
                          toast.error("Failed to copy Google Doc link.");
                        }
                      }}
                      aria-label="Copy Google Doc link"
                    >
                      {copiedDocUrl ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                      {copiedDocUrl ? "Copied" : "Copy Link"}
                    </Button>
                    <Button asChild size="sm" variant="secondary" className="gap-1.5">
                      <a href={report.generated_doc_url} target="_blank" rel="noopener noreferrer">
                        Open Doc
                        <ExternalLink className="size-3.5" />
                      </a>
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
                  No Google Doc generated yet for this event. Click <strong>Generate Google Doc</strong> to create one.
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Key Event Details Card */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Key Event Details</CardTitle>
          <CardDescription>
            Auto-computed metrics use checked-in attendees and confirmed/Bevy speakers. All fields can be manually
            adjusted before saving or exporting.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Event Overview */}
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Event Overview</p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
              <Field className="lg:col-span-3">
                <FieldLabel htmlFor="report-chapter">Chapter</FieldLabel>
                <Input
                  id="report-chapter"
                  value={report.chapter_name}
                  onChange={(e) => setReport((prev) => ({ ...prev, chapter_name: e.target.value }))}
                />
              </Field>
              <Field className="lg:col-span-5">
                <FieldLabel htmlFor="report-event-name">Event Name</FieldLabel>
                <Input
                  id="report-event-name"
                  value={report.event_name}
                  onChange={(e) => setReport((prev) => ({ ...prev, event_name: e.target.value }))}
                />
              </Field>
              <Field className="lg:col-span-2">
                <FieldLabel>Event Date</FieldLabel>
                <Popover open={datePickerOpen} onOpenChange={setDatePickerOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-9 w-full justify-start gap-2 px-3 font-normal text-sm"
                    >
                      <CalendarIcon className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate">
                        {report.event_date_label || <span className="text-muted-foreground">Pick a date</span>}
                      </span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-auto p-0">
                    <Calendar
                      mode="single"
                      selected={selectedEventDate}
                      defaultMonth={selectedEventDate}
                      onSelect={(date) => {
                        if (!date) return;
                        const formatted = date.toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        });
                        setReport((prev) => ({ ...prev, event_date_label: formatted }));
                        setDatePickerOpen(false);
                      }}
                      autoFocus
                    />
                  </PopoverContent>
                </Popover>
              </Field>
              <Field className="lg:col-span-2">
                <FieldLabel htmlFor="report-status">Status</FieldLabel>
                <Select
                  value={report.event_status || "Completed"}
                  onValueChange={(value) => setReport((prev) => ({ ...prev, event_status: value }))}
                >
                  <SelectTrigger id="report-status" className="h-9 w-full">
                    <SelectValue placeholder="Select status" />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from(
                      new Set([...EVENT_REPORT_STATUS_OPTIONS, ...(report.event_status ? [report.event_status] : [])]),
                    ).map((statusOption) => (
                      <SelectItem key={statusOption} value={statusOption}>
                        {statusOption}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field className="sm:col-span-2 lg:col-span-12">
                <FieldLabel htmlFor="report-event-place">Event Place</FieldLabel>
                <Input
                  id="report-event-place"
                  placeholder="e.g. Google Indonesia, Jakarta or Online"
                  value={report.event_place}
                  onChange={(e) => setReport((prev) => ({ ...prev, event_place: e.target.value }))}
                />
              </Field>
            </div>
          </div>

          {/* Attendance */}
          <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Attendance</p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field>
                <FieldLabel htmlFor="report-inperson" className="flex items-center justify-between gap-2">
                  <span>#In-Person Attendees</span>
                  <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                    Auto: {liveMetrics.inperson_attendees}
                  </span>
                </FieldLabel>
                <Input
                  id="report-inperson"
                  type="number"
                  min={0}
                  className="bg-background tabular-nums"
                  value={report.inperson_attendees}
                  onChange={(e) => updateNumberField("inperson_attendees", e.target.value)}
                />
                {dropRateLabel && (
                  <p className={`text-[11px] tabular-nums ${dropRateColorClass}`}>
                    {dropRateLabel} drop rate ({liveMetrics.confirmed_attendees} confirmed)
                  </p>
                )}
              </Field>

              <Field>
                <FieldLabel htmlFor="report-online" className="flex items-center justify-between gap-2">
                  <span>#Online Attendees</span>
                  {autoOnlineInfo.metricType !== "none" && (
                    <span
                      className="text-[11px] font-normal text-muted-foreground tabular-nums"
                      title={
                        autoOnlineInfo.metricType === "youtube_live"
                          ? "Live concurrent YouTube viewers"
                          : autoOnlineInfo.metricType === "youtube_views"
                            ? "YouTube stream total views (public viewCount)"
                            : "Unique Restricted Stream viewer sessions"
                      }
                    >
                      Auto: {autoOnlineInfo.viewers}
                    </span>
                  )}
                </FieldLabel>
                <Input
                  id="report-online"
                  type="number"
                  min={0}
                  className="bg-background tabular-nums"
                  value={report.online_attendees}
                  onChange={(e) => updateNumberField("online_attendees", e.target.value)}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="report-prodev" className="flex items-center justify-between gap-2">
                  <span>#ProDev Attendees</span>
                  <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                    Auto: {liveMetrics.prodev_attendees}
                  </span>
                </FieldLabel>
                <Input
                  id="report-prodev"
                  type="number"
                  min={0}
                  className="bg-background tabular-nums"
                  value={report.prodev_attendees}
                  onChange={(e) => updateNumberField("prodev_attendees", e.target.value)}
                />
                {proDevPct && (
                  <p className="text-[11px] text-muted-foreground tabular-nums">{proDevPct} of checked-in</p>
                )}
              </Field>

              <Field>
                <FieldLabel htmlFor="report-female-att" className="flex items-center justify-between gap-2">
                  <span>#Female Attendees</span>
                  <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                    Auto: {liveMetrics.female_attendees}
                  </span>
                </FieldLabel>
                <Input
                  id="report-female-att"
                  type="number"
                  min={0}
                  className="bg-background tabular-nums"
                  value={report.female_attendees}
                  onChange={(e) => updateNumberField("female_attendees", e.target.value)}
                />
                {femalePct && (
                  <p className="text-[11px] text-muted-foreground tabular-nums">{femalePct} of checked-in</p>
                )}
              </Field>
            </div>
          </div>

          {/* Speakers */}
          <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Speakers</p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field>
                <FieldLabel htmlFor="report-speakers" className="flex items-center justify-between gap-2">
                  <span>#Speakers</span>
                  <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                    Auto: {liveMetrics.speakers_count}
                  </span>
                </FieldLabel>
                <Input
                  id="report-speakers"
                  type="number"
                  min={0}
                  className="bg-background tabular-nums"
                  value={report.speakers_count}
                  onChange={(e) => updateNumberField("speakers_count", e.target.value)}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="report-female-speakers">#Female Speakers</FieldLabel>
                <Input
                  id="report-female-speakers"
                  type="number"
                  min={0}
                  className="bg-background tabular-nums"
                  value={report.female_speakers_count}
                  onChange={(e) => updateNumberField("female_speakers_count", e.target.value)}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="report-googler-speakers" className="flex items-center justify-between gap-2">
                  <span>#Googler Speakers</span>
                  <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                    Auto: {liveMetrics.googler_speakers_count}
                  </span>
                </FieldLabel>
                <Input
                  id="report-googler-speakers"
                  type="number"
                  min={0}
                  className="bg-background tabular-nums"
                  value={report.googler_speakers_count}
                  onChange={(e) => updateNumberField("googler_speakers_count", e.target.value)}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="report-gde-speakers" className="flex items-center justify-between gap-2">
                  <span>#GDE Speakers</span>
                  <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                    Auto: {liveMetrics.gde_speakers_count}
                  </span>
                </FieldLabel>
                <Input
                  id="report-gde-speakers"
                  type="number"
                  min={0}
                  className="bg-background tabular-nums"
                  value={report.gde_speakers_count}
                  onChange={(e) => updateNumberField("gde_speakers_count", e.target.value)}
                />
              </Field>
            </div>
          </div>

          {/* Content & Survey */}
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Content &amp; Survey
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="report-content-covered">#Content Covered</FieldLabel>
                <Input
                  id="report-content-covered"
                  placeholder="e.g. 8 sessions (AI, Cloud Run, Android)"
                  value={report.content_covered}
                  onChange={(e) => setReport((prev) => ({ ...prev, content_covered: e.target.value }))}
                />
              </Field>

              <Field>
                <FieldLabel className="flex items-center gap-1.5">
                  <FileSpreadsheet className="size-3.5 text-muted-foreground" />
                  Event Survey Sheet link
                </FieldLabel>
                <div className="flex items-center gap-1.5">
                  <Popover open={sheetPickerOpen} onOpenChange={setSheetPickerOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        role="combobox"
                        aria-expanded={sheetPickerOpen}
                        className="h-9 flex-1 justify-between px-3 font-normal text-xs"
                      >
                        <span className="flex min-w-0 items-center gap-2 truncate">
                          <FileSpreadsheet className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          <span className="truncate">
                            {report.survey_sheet_name ||
                              (report.survey_sheet_url ? (
                                "Selected Google Sheet"
                              ) : (
                                <span className="text-muted-foreground">Select Event Survey Sheet...</span>
                              ))}
                          </span>
                        </span>
                        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-[360px] p-2">
                      <div className="space-y-2">
                        <div className="relative">
                          <Search className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted-foreground" />
                          <Input
                            placeholder="Search Google Sheets..."
                            value={sheetSearch}
                            onChange={(e) => setSheetSearch(e.target.value)}
                            className="h-8 pl-8 text-xs"
                          />
                        </div>

                        <div className="max-h-60 space-y-1 overflow-y-auto pr-0.5">
                          {isLoadingSheets ? (
                            <div
                              className="space-y-1.5 py-1"
                              role="status"
                              aria-busy="true"
                              aria-label="Loading Google Sheets"
                            >
                              <Shimmer className="h-9 w-full" />
                              <Shimmer className="h-9 w-full" />
                              <Shimmer className="h-9 w-full" />
                              <Shimmer className="h-9 w-full" />
                            </div>
                          ) : sheetError ? (
                            <div className="space-y-2 rounded-md border border-destructive/30 bg-destructive/5 p-2.5 text-xs">
                              <p className="text-destructive">{sheetError}</p>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 w-full text-xs"
                                onClick={() => void loadDriveSheets(sheetSearch, true)}
                              >
                                Reconnect Google Drive
                              </Button>
                            </div>
                          ) : driveSheets.length === 0 ? (
                            <p className="py-4 text-center text-xs text-muted-foreground">No Google Sheets found.</p>
                          ) : (
                            driveSheets.map((sheet) => {
                              const isSelected = report.survey_sheet_url?.includes(sheet.id) ?? false;
                              return (
                                <button
                                  key={sheet.id}
                                  type="button"
                                  onClick={() => {
                                    setReport((prev) => ({
                                      ...prev,
                                      survey_sheet_url: sheet.webViewLink,
                                      survey_sheet_name: sheet.name,
                                    }));
                                    setSheetPickerOpen(false);
                                  }}
                                  className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-accent"
                                >
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate font-medium">{sheet.name}</p>
                                    {sheet.modifiedTime && (
                                      <p className="truncate text-[10px] text-muted-foreground">
                                        Modified {new Date(sheet.modifiedTime).toLocaleDateString()}
                                      </p>
                                    )}
                                  </div>
                                  {isSelected && <Check className="size-3.5 shrink-0 text-primary" />}
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    </PopoverContent>
                  </Popover>

                  {report.survey_sheet_url ? (
                    <>
                      <Button asChild type="button" variant="ghost" size="icon-sm" title="Open Google Sheet">
                        <a href={report.survey_sheet_url} target="_blank" rel="noopener noreferrer">
                          <ExternalLink className="size-3.5 text-muted-foreground" />
                        </a>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => setReport((prev) => ({ ...prev, survey_sheet_url: "", survey_sheet_name: "" }))}
                        title="Clear selected Google Sheet"
                        aria-label="Clear selected Google Sheet"
                      >
                        <X className="size-3.5 text-muted-foreground" />
                      </Button>
                    </>
                  ) : null}
                </div>
              </Field>
            </div>
          </div>

          {/* Media Mentions URL List */}
          <div className="space-y-2.5 rounded-lg border bg-muted/20 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  #Media Mentions
                </p>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  ({(report.media_mentions ?? []).filter((u) => u.trim()).length} links)
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setReport((prev) => ({ ...prev, media_mentions: [...(prev.media_mentions ?? []), ""] }))}
                className="h-7 gap-1 text-xs"
              >
                <Plus className="size-3.5" />
                Add Link
              </Button>
            </div>
            {(report.media_mentions ?? []).length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No media mention links added yet. Click <strong>Add Link</strong> to include press, blog, or social
                coverage URLs.
              </p>
            ) : (
              <div className="space-y-2">
                {(report.media_mentions ?? []).map((mentionUrl, idx) => {
                  const trimmedUrl = mentionUrl.trim();
                  const isValidHttpUrl = /^https?:\/\//i.test(trimmedUrl);
                  return (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="w-5 text-right text-xs text-muted-foreground tabular-nums">{idx + 1}.</span>
                      <Input
                        type="url"
                        className="bg-background"
                        placeholder="https://... (press, blog, social post, or video mention)"
                        value={mentionUrl}
                        onChange={(e) =>
                          setReport((prev) => {
                            const next = [...(prev.media_mentions ?? [])];
                            next[idx] = e.target.value;
                            return { ...prev, media_mentions: next };
                          })
                        }
                      />
                      {isValidHttpUrl ? (
                        <Button
                          asChild
                          variant="ghost"
                          size="icon-sm"
                          title="Open media mention link"
                          aria-label={`Open media mention ${idx + 1}`}
                        >
                          <a href={trimmedUrl} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="size-3.5 text-muted-foreground" />
                          </a>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled
                          title="Enter a valid http(s) URL to open"
                          aria-label={`Open media mention ${idx + 1}`}
                        >
                          <ExternalLink className="size-3.5 text-muted-foreground" />
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() =>
                          setReport((prev) => ({
                            ...prev,
                            media_mentions: (prev.media_mentions ?? []).filter((_, i) => i !== idx),
                          }))
                        }
                        title="Remove media mention"
                        aria-label={`Remove media mention ${idx + 1}`}
                      >
                        <Trash2 className="size-3.5 text-muted-foreground" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <Field>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <FieldLabel htmlFor="report-insights">Insights &amp; Highlights from the event</FieldLabel>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 px-2.5 text-xs"
                onClick={handleOpenAiInsightsDialog}
              >
                <Sparkles className="size-3.5" />
                Generate with AI
              </Button>
            </div>
            <Textarea
              id="report-insights"
              rows={4}
              placeholder="Summarize key takeaways, audience engagement, or use Generate with AI..."
              value={report.insights_highlight}
              onChange={(e) => setReport((prev) => ({ ...prev, insights_highlight: e.target.value }))}
            />
          </Field>

          <div className="flex items-center gap-2 rounded-md border border-dashed bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            <span className="size-2 shrink-0 rounded-full bg-red-500" aria-hidden="true" />
            <span>
              <strong>CM Placeholders:</strong> <code>#Credit Claimed (Filled by CM)</code> and{" "}
              <code>#Credit Usage (Filled by CM)</code> are auto-inserted in red in the generated Google Doc.
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Products Covered Card */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Products Covered</CardTitle>
          <CardDescription>
            Check the Google products covered in the event. Auto-suggested items are detected from speaker talks and
            event tags.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-6 md:grid-cols-4">
            {GOOGLE_REPORT_PRODUCT_COLUMNS.map((colProducts, colIdx) => (
              <div key={colIdx} className="space-y-2.5">
                {colProducts.map((product) => {
                  const checked = report.products_covered.includes(product);
                  const isSuggested = suggestedSet.has(product);
                  const checkboxId = `product-${product.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
                  return (
                    <label
                      key={product}
                      htmlFor={checkboxId}
                      className="flex cursor-pointer items-center gap-2 text-sm leading-none"
                    >
                      <Checkbox id={checkboxId} checked={checked} onCheckedChange={() => toggleProduct(product)} />
                      <span className="flex-1">{product}</span>
                      {isSuggested && (
                        <Badge variant="secondary" className="h-4 px-1 text-[9px]">
                          Auto
                        </Badge>
                      )}
                    </label>
                  );
                })}
              </div>
            ))}

            <Field>
              <FieldLabel htmlFor="report-other-products">Others (not listed)</FieldLabel>
              <Textarea
                id="report-other-products"
                rows={6}
                placeholder="List other products covered that are not listed..."
                value={report.other_products_covered}
                onChange={(e) => setReport((prev) => ({ ...prev, other_products_covered: e.target.value }))}
              />
            </Field>
          </div>
        </CardContent>
      </Card>

      {/* 10 Best Photos Card */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">10 Best Photos</CardTitle>
          <CardDescription>
            Select the Google Drive folder containing the 10 curated best photos for this event.
            {event.photo_album_url ? (
              <>
                {" "}
                Event album:{" "}
                <a
                  href={event.photo_album_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-foreground"
                >
                  Open Photo Album
                </a>
              </>
            ) : null}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Field>
            <FieldLabel className="flex items-center gap-1.5">
              <FolderOpen className="size-3.5 text-muted-foreground" />
              10 Best Photos Google Drive Folder
            </FieldLabel>
            <DriveFolderPicker
              valueUrl={report.best_photos_folder_url}
              valueName={report.best_photos_folder_name}
              placeholder="Select Google Drive Folder..."
              userEmail={user?.email}
              onSelect={(folder) =>
                setReport((prev) => ({
                  ...prev,
                  best_photos_folder_url: folder?.url ?? "",
                  best_photos_folder_name: folder?.name ?? "",
                  best_photos: folder?.url ? [folder.url] : [],
                }))
              }
            />
            {report.best_photos_folder_url?.trim() ? (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <Link2 className="size-3.5 shrink-0" />
                {isCheckingPhotosShortLink ? (
                  <Shimmer className="h-4 w-52" role="status" aria-busy="true" aria-label="Checking short link" />
                ) : photosShortLink ? (
                  <>
                    <span>Short link:</span>
                    <a
                      href={photosShortLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
                    >
                      {photosShortLink}
                    </a>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="size-6"
                      onClick={() => {
                        void navigator.clipboard.writeText(photosShortLink);
                        toast.success("Short link copied to clipboard.");
                      }}
                      title="Copy short link"
                      aria-label="Copy short link"
                    >
                      <Copy className="size-3" />
                    </Button>
                  </>
                ) : (
                  <>
                    <span>No short link found for this folder.</span>
                    <button
                      type="button"
                      disabled={isGeneratingPhotosShortLink}
                      onClick={() => void handleGeneratePhotosShortLink()}
                      className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2 hover:text-primary/80 disabled:opacity-50"
                    >
                      {isGeneratingPhotosShortLink && <Loader2 className="size-3 animate-spin" />}
                      {isGeneratingPhotosShortLink ? "Generating short link..." : "Generate short link"}
                    </button>
                  </>
                )}
              </div>
            ) : null}
          </Field>
        </CardContent>
      </Card>

      <FloatingSaveBar
        isDirty={isDirty}
        isSaving={isSaving}
        onSave={() => void handleSave()}
        onDiscard={handleDiscard}
        helperText="You have unsaved Event Report changes."
        saveLabel="Save Report Draft"
      />

      <Dialog open={aiDialogOpen} onOpenChange={setAiDialogOpen}>
        <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="size-4 text-primary" />
              Generate Insights &amp; Highlights with AI
            </DialogTitle>
            <DialogDescription>
              Uses the verified event metrics prompt below. Add any real-world event notes—such as incidents, issues,
              special highlights, or sponsor feedback—to include them as key points.
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto py-2 pr-1">
            <Field>
              <FieldLabel htmlFor="ai-additional-notes">
                Additional Event Notes (Incidents, Issues, Highlights, etc.)
              </FieldLabel>
              <Textarea
                id="ai-additional-notes"
                rows={3}
                className="max-h-36 min-h-20 resize-y overflow-y-auto [field-sizing:fixed]"
                placeholder="e.g. Projector cable failed for 10 mins before keynote; strong Q&A on Cloud Run pricing; community networking ran 30 mins overtime..."
                value={aiAdditionalNotes}
                onChange={(e) => setAiAdditionalNotes(e.target.value)}
              />
            </Field>

            <Field>
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="ai-base-prompt">Base AI Prompt (Verified Event Metrics)</FieldLabel>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-[11px] text-muted-foreground"
                  onClick={() => setAiPromptText(buildEventReportAiPrompt({ mode: "insights", report, speakers }))}
                >
                  Reset Prompt
                </Button>
              </div>
              <Textarea
                id="ai-base-prompt"
                rows={10}
                className="h-56 max-h-72 min-h-36 resize-y overflow-y-auto font-mono text-xs [field-sizing:fixed]"
                value={aiPromptText}
                onChange={(e) => setAiPromptText(e.target.value)}
              />
            </Field>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setAiDialogOpen(false)}
              disabled={isGeneratingAiInsights}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="gap-1.5"
              onClick={() => void handleGenerateAiInsights()}
              disabled={isGeneratingAiInsights || !aiPromptText.trim()}
            >
              {isGeneratingAiInsights ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Sparkles className="size-3.5" />
              )}
              {isGeneratingAiInsights ? "Generating..." : "Generate Insights"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
