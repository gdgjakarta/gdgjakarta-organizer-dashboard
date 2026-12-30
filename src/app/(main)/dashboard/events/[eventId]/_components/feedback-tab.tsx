"use client";

import * as React from "react";

import Link from "next/link";

import { DragDropProvider, type DragEndEvent } from "@dnd-kit/react";
import { isSortable } from "@dnd-kit/react/sortable";
import {
  BarChart3,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Download,
  ExternalLink,
  ImageDown,
  Link2,
  Loader2,
  Mail,
  Maximize2,
  Mic,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  Sparkles,
  Users,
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
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FeedbackAccessibilitySection } from "@/app/(main)/dashboard/feedback/_components/feedback-accessibility-section";
import { computeFeedbackMetrics } from "@/lib/events/feedback-metrics";
import {
  computeScheduledFeedbackEmailAt,
  FEEDBACK_TEMPLATES,
  getFeedbackTemplateById,
  syncEventSessionsToFeedbackQuestions,
} from "@/lib/events/feedback-templates";
import type {
  CustomQuestion,
  EventFeedbackAudienceConfig,
  EventFeedbackConfig,
  FeedbackAudience,
  FeedbackEmailDispatchStatus,
  FeedbackEmailRecipientFilter,
  FeedbackEmailTimingPreset,
  FeedbackResponse,
  FeedbackTemplateId,
  FirestoreEvent,
} from "@/lib/firestore/types";
import { cn } from "@/lib/utils";
import {
  ensureEventFeedbackConfigAction,
  generateFeedbackShortLinkAction,
  getFeedbackAnalyticsAction,
  saveEventFeedbackConfigAction,
  sendFeedbackEmailNowAction,
} from "@/server/feedback-actions";

import {
  downloadQrAsPng,
  downloadQrAsSvg,
  FeedbackQrDialog,
  getCanonicalFeedbackUrl,
  safeGenerateQrSvgDataUrl,
} from "./feedback-qr-dialog";
import { SortableQuestionCard } from "./sortable-question-card";

function formatWibDateTime(isoString?: string | null): string {
  if (!isoString) return "Not scheduled";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "Invalid date";
  return `${new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d)} WIB`;
}

function toWibDateTimeLocal(isoString?: string | null): string {
  if (!isoString) return "";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "";
  const wibMs = d.getTime() + 7 * 60 * 60 * 1000;
  const wibDate = new Date(wibMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${wibDate.getUTCFullYear()}-${pad(wibDate.getUTCMonth() + 1)}-${pad(wibDate.getUTCDate())}T${pad(
    wibDate.getUTCHours(),
  )}:${pad(wibDate.getUTCMinutes())}`;
}

function fromWibDateTimeLocal(localStr: string): string | null {
  if (!localStr.trim()) return null;
  const d = new Date(`${localStr}:00+07:00`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function getEmailStatusBadgeProps(status: FeedbackEmailDispatchStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case "sent":
      return {
        label: "Sent",
        className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
      };
    case "scheduled":
      return {
        label: "Scheduled",
        className: "border-primary/30 bg-primary/10 text-primary",
      };
    case "sending":
      return {
        label: "Sending",
        className: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
      };
    case "failed":
      return {
        label: "Failed",
        className: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
      };
    default:
      return {
        label: "Unscheduled",
        className: "border-border bg-muted text-muted-foreground",
      };
  }
}

interface FeedbackTabProps {
  event: FirestoreEvent;
}

export function FeedbackTab({ event }: FeedbackTabProps) {
  const [activeAudience, setActiveAudience] = React.useState<FeedbackAudience>("attendee");
  const [savedConfig, setSavedConfig] = React.useState<EventFeedbackConfig | null>(null);
  const [draftConfig, setDraftConfig] = React.useState<EventFeedbackConfig | null>(null);
  const [responses, setResponses] = React.useState<FeedbackResponse[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const [isSaving, setIsSaving] = React.useState(false);
  const [isGeneratingShortLink, setIsGeneratingShortLink] = React.useState(false);
  const [isSendingNow, setIsSendingNow] = React.useState(false);
  const [sendNowDialogOpen, setSendNowDialogOpen] = React.useState(false);
  const [presentQrOpen, setPresentQrOpen] = React.useState(false);
  const [copiedKey, setCopiedKey] = React.useState<"canonical" | "short" | null>(null);
  const [expandedQuestionIds, setExpandedQuestionIds] = React.useState<Set<string>>(() => new Set());

  const loadData = React.useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [configRes, analyticsRes] = await Promise.all([
        ensureEventFeedbackConfigAction(event.id),
        getFeedbackAnalyticsAction({ eventId: event.id, audience: "all" }),
      ]);

      if (!configRes.success || !configRes.config) {
        setLoadError(configRes.error || "Failed to load feedback configuration");
        return;
      }

      setSavedConfig(configRes.config);
      setDraftConfig(structuredClone(configRes.config));

      if (analyticsRes.success && analyticsRes.data) {
        setResponses(analyticsRes.data.responses);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load feedback tab");
    } finally {
      setIsLoading(false);
    }
  }, [event.id]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const isDirty = React.useMemo(() => {
    if (!savedConfig || !draftConfig) return false;
    return (
      JSON.stringify(savedConfig.attendee) !== JSON.stringify(draftConfig.attendee) ||
      JSON.stringify(savedConfig.speaker) !== JSON.stringify(draftConfig.speaker)
    );
  }, [savedConfig, draftConfig]);

  const activeAudienceConfig: EventFeedbackAudienceConfig | null = draftConfig ? draftConfig[activeAudience] : null;

  const audienceMetrics = React.useMemo(() => {
    const filtered = responses.filter((r) => r.audience === activeAudience);
    return computeFeedbackMetrics(filtered, activeAudienceConfig, {
      audience: activeAudience,
      totalEligibleRecipients: activeAudience === "attendee" ? event.total_checked_in : undefined,
    });
  }, [responses, activeAudience, activeAudienceConfig, event.total_checked_in]);

  const updateActiveAudience = React.useCallback(
    (updater: (prev: EventFeedbackAudienceConfig) => EventFeedbackAudienceConfig) => {
      setDraftConfig((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          [activeAudience]: updater(prev[activeAudience]),
        };
      });
    },
    [activeAudience],
  );

  const handleCopyUrl = (url: string, key: "canonical" | "short") => {
    void navigator.clipboard.writeText(url);
    setCopiedKey(key);
    toast.success("Feedback link copied to clipboard");
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleGenerateShortLink = async () => {
    setIsGeneratingShortLink(true);
    try {
      const res = await generateFeedbackShortLinkAction(event.id, activeAudience);
      if (!res.success || !res.short_url) {
        toast.error(res.error || "Failed to generate short link");
        return;
      }

      setSavedConfig((prev) =>
        prev
          ? {
              ...prev,
              [activeAudience]: {
                ...prev[activeAudience],
                short_url: res.short_url,
                short_path: res.short_path ?? null,
              },
            }
          : prev,
      );
      setDraftConfig((prev) =>
        prev
          ? {
              ...prev,
              [activeAudience]: {
                ...prev[activeAudience],
                short_url: res.short_url,
                short_path: res.short_path ?? null,
              },
            }
          : prev,
      );

      void navigator.clipboard.writeText(res.short_url);
      toast.success(`Short link ready & copied: ${res.short_url}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate short link");
    } finally {
      setIsGeneratingShortLink(false);
    }
  };

  const handleSave = async () => {
    if (!draftConfig) return;
    setIsSaving(true);
    try {
      const res = await saveEventFeedbackConfigAction(event.id, {
        attendee: draftConfig.attendee,
        speaker: draftConfig.speaker,
        event_title: event.title,
        event_end_date: event.end_date ?? null,
      });

      if (!res.success || !res.config) {
        toast.error(res.error || "Failed to save feedback configuration");
        return;
      }

      setSavedConfig(res.config);
      setDraftConfig(structuredClone(res.config));
      toast.success("Feedback configuration saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save feedback configuration");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDiscard = () => {
    if (!savedConfig) return;
    setDraftConfig(structuredClone(savedConfig));
    toast.info("Unsaved feedback changes discarded");
  };

  const handleSendNow = async () => {
    setIsSendingNow(true);
    try {
      if (isDirty && draftConfig) {
        const saveRes = await saveEventFeedbackConfigAction(event.id, {
          attendee: draftConfig.attendee,
          speaker: draftConfig.speaker,
          event_title: event.title,
          event_end_date: event.end_date ?? null,
        });
        if (!saveRes.success || !saveRes.config) {
          toast.error(saveRes.error || "Could not save changes before sending");
          return;
        }
        setSavedConfig(saveRes.config);
        setDraftConfig(structuredClone(saveRes.config));
      }

      const res = await sendFeedbackEmailNowAction(event.id, activeAudience);
      if (!res.success) {
        toast.error(res.error || "Failed to dispatch feedback emails");
        return;
      }

      toast.success(`Feedback email dispatched to ${res.sentCount ?? 0} recipient(s)`);
      setSendNowDialogOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to dispatch feedback emails");
    } finally {
      setIsSendingNow(false);
    }
  };

  const handleApplyTemplate = (templateId: FeedbackTemplateId) => {
    const template = getFeedbackTemplateById(templateId);
    const nextQuestions =
      activeAudience === "attendee"
        ? syncEventSessionsToFeedbackQuestions(template.questions, event)
        : template.questions.map((q) => ({
            ...q,
            options: q.options ? [...q.options] : undefined,
            grid_rows: q.grid_rows ? [...q.grid_rows] : undefined,
            grid_columns: q.grid_columns ? [...q.grid_columns] : undefined,
          }));

    updateActiveAudience((prev) => ({
      ...prev,
      template_id: template.id,
      title: template.title,
      description: template.formDescription,
      thank_you_message: template.thankYouMessage,
      sections: template.sections.map((s) => ({ ...s })),
      questions: nextQuestions,
    }));
    setExpandedQuestionIds(new Set());
    toast.success(`Applied "${template.label}" template`);
  };

  const handleSyncSessions = () => {
    if (!activeAudienceConfig) return;
    if (!event.sessions || event.sessions.length === 0) {
      toast.info("No sessions found on this event yet. Add sessions in Registration Form or Agenda first.");
      return;
    }
    const synced = syncEventSessionsToFeedbackQuestions(activeAudienceConfig.questions, event);
    updateActiveAudience((prev) => ({ ...prev, questions: synced }));
    toast.success(`Synced ${event.sessions.length} session(s) into feedback questions`);
  };

  const handleAddQuestion = () => {
    if (!activeAudienceConfig) return;
    const newId = `q_${Date.now()}`;
    const defaultSection = activeAudienceConfig.sections?.[0]?.id ?? "overall";
    const newQuestion: CustomQuestion = {
      id: newId,
      label: "",
      type: "linear_scale",
      required: false,
      section: defaultSection,
      scale_min: 1,
      scale_max: 5,
      scale_min_label: "Low",
      scale_max_label: "High",
    };
    updateActiveAudience((prev) => ({
      ...prev,
      questions: [...prev.questions, newQuestion],
    }));
    setExpandedQuestionIds((prev) => new Set(prev).add(newId));
  };

  const handleUpdateQuestion = (id: string, updates: Partial<CustomQuestion>) => {
    updateActiveAudience((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => (q.id === id ? { ...q, ...updates } : q)),
    }));
  };

  const handleRemoveQuestion = (id: string) => {
    updateActiveAudience((prev) => ({
      ...prev,
      questions: prev.questions.filter((q) => q.id !== id),
    }));
  };

  const handleDuplicateQuestion = (id: string) => {
    updateActiveAudience((prev) => {
      const idx = prev.questions.findIndex((q) => q.id === id);
      if (idx === -1) return prev;
      const orig = prev.questions[idx];
      const copyId = `q_${Date.now()}`;
      const copy: CustomQuestion = {
        ...orig,
        id: copyId,
        label: orig.label ? `${orig.label} (Copy)` : "Untitled Question (Copy)",
        options: orig.options ? [...orig.options] : undefined,
        grid_rows: orig.grid_rows ? [...orig.grid_rows] : undefined,
        grid_columns: orig.grid_columns ? [...orig.grid_columns] : undefined,
      };
      const next = [...prev.questions];
      next.splice(idx + 1, 0, copy);
      setExpandedQuestionIds((exp) => new Set(exp).add(copyId));
      return { ...prev, questions: next };
    });
  };

  const handleMoveQuestion = (index: number, direction: -1 | 1) => {
    updateActiveAudience((prev) => {
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= prev.questions.length) return prev;
      const next = [...prev.questions];
      const [moved] = next.splice(index, 1);
      if (moved) {
        next.splice(targetIndex, 0, moved);
      }
      return { ...prev, questions: next };
    });
  };

  const handleDragEnd = (dragEvent: DragEndEvent) => {
    const { source } = dragEvent.operation;
    if (dragEvent.canceled || !isSortable(source) || source.initialIndex === source.index) {
      return;
    }
    updateActiveAudience((prev) => {
      const next = [...prev.questions];
      const [moved] = next.splice(source.initialIndex, 1);
      if (moved) {
        next.splice(source.index, 0, moved);
      }
      return { ...prev, questions: next };
    });
  };

  const toggleExpandQuestion = (id: string) => {
    setExpandedQuestionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Skeleton className="h-10 w-full max-w-72 rounded-lg" />
          <Skeleton className="h-9 w-36 shrink-0 rounded-md" />
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Skeleton className="h-20 rounded-xl" />
          <Skeleton className="h-20 rounded-xl" />
          <Skeleton className="h-20 rounded-xl" />
          <Skeleton className="h-20 rounded-xl" />
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Skeleton className="h-72 rounded-xl" />
          <Skeleton className="h-72 rounded-xl" />
        </div>
        <Skeleton className="h-80 rounded-xl" />
      </div>
    );
  }

  if (loadError || !draftConfig || !activeAudienceConfig) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Unable to load Feedback configuration</CardTitle>
          <CardDescription>{loadError || "An unexpected error occurred."}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" size="sm" onClick={() => void loadData()} className="gap-1.5">
            <RefreshCw className="size-3.5" />
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const canonicalUrl = getCanonicalFeedbackUrl(event.id, activeAudience);
  const shortUrl = activeAudienceConfig.short_url?.trim() ?? "";
  const preferredUrl = shortUrl || canonicalUrl;
  const qrDataUrl = safeGenerateQrSvgDataUrl(preferredUrl);

  const schedule = activeAudienceConfig.email_schedule;
  const computedPreviewIso = schedule.enabled
    ? computeScheduledFeedbackEmailAt(
        event.end_date ?? draftConfig.event_end_date,
        schedule.timing_preset,
        schedule.scheduled_at,
      )
    : null;
  const statusBadge = getEmailStatusBadgeProps(schedule.status);

  const scheduleStatusText = (() => {
    if (schedule.status === "sent" && schedule.sent_at) {
      return `Sent on ${formatWibDateTime(schedule.sent_at)} (${schedule.sent_count ?? 0} recipients)`;
    }
    if (schedule.enabled) {
      return `Scheduled for: ${formatWibDateTime(computedPreviewIso)}`;
    }
    return "Automated email disabled";
  })();

  const recipientFilterLabel = (() => {
    if (schedule.recipient_filter === "checked_in") return "checked-in attendees";
    if (schedule.recipient_filter === "confirmed_speakers") return "confirmed speakers";
    return "all approved registrants";
  })();

  const allQuestionsExpanded =
    activeAudienceConfig.questions.length > 0 &&
    activeAudienceConfig.questions.every((q) => expandedQuestionIds.has(q.id));

  return (
    <div className="space-y-6 pb-20">
      {/* Top Sub-Tabs & Analytics Link */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="w-full max-w-full overflow-x-auto scrollbar-none tabs-scroll-fade pb-1 sm:w-fit">
          <div className="inline-flex w-max rounded-lg border bg-muted p-1">
            <button
              type="button"
              onClick={() => setActiveAudience("attendee")}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 font-medium text-xs transition-colors sm:text-sm",
                activeAudience === "attendee"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Users className="size-4" />
              Attendee Feedback
            </button>
            <button
              type="button"
              onClick={() => setActiveAudience("speaker")}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 font-medium text-xs transition-colors sm:text-sm",
                activeAudience === "speaker"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Mic className="size-4" />
              Speaker Feedback
            </button>
          </div>
        </div>

        <Button variant="outline" size="sm" asChild className="w-fit gap-1.5">
          <Link href={`/dashboard/feedback?eventId=${encodeURIComponent(event.id)}`}>
            <BarChart3 className="size-3.5 text-primary" />
            View Full Analytics
            <ExternalLink className="size-3 opacity-60" />
          </Link>
        </Button>
      </div>

      {/* Quick Metrics Banner */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-3.5">
          <p className="text-muted-foreground text-xs">Total Responses</p>
          <p className="mt-1 font-bold text-2xl text-foreground">{audienceMetrics.totalResponses}</p>
          <p className="text-[11px] text-muted-foreground">
            {audienceMetrics.responseRatePercent !== null
              ? `${audienceMetrics.responseRatePercent}% of checked-in`
              : `${activeAudience === "speaker" ? "Speaker" : "Attendee"} submissions`}
          </p>
        </Card>

        <Card className="p-3.5">
          <p className="text-muted-foreground text-xs">Avg Overall Rating</p>
          <p className="mt-1 font-bold text-2xl text-foreground">
            {audienceMetrics.avgSatisfaction !== null ? `${audienceMetrics.avgSatisfaction.toFixed(1)} / 5` : "—"}
          </p>
          <p className="text-[11px] text-muted-foreground">Event satisfaction score</p>
        </Card>

        <Card className="p-3.5">
          <p className="text-muted-foreground text-xs">Avg Recommend (NPS)</p>
          <p className="mt-1 font-bold text-2xl text-foreground">
            {audienceMetrics.avgNps !== null ? `${audienceMetrics.avgNps.toFixed(1)} / 5` : "—"}
          </p>
          <p className="text-[11px] text-muted-foreground">Willingness to recommend</p>
        </Card>

        <Card className="p-3.5">
          <p className="text-muted-foreground text-xs">Contactable Respondents</p>
          <p className="mt-1 font-bold text-2xl text-foreground">{audienceMetrics.contactableCount}</p>
          <p className="text-[11px] text-muted-foreground">
            {audienceMetrics.anonymousCount} anonymous submission{audienceMetrics.anonymousCount === 1 ? "" : "s"}
          </p>
        </Card>
      </div>

      {/* Accessibility & Inclusion Insights */}
      <FeedbackAccessibilitySection
        accessibility={audienceMetrics.accessibility}
        aiTakeaway={draftConfig?.ai_insights?.[activeAudience]?.accessibility_takeaway}
      />

      {/* 2-Column Ops Row: Share & QR + Post-Event Email Schedule */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Card 1: Share & QR */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <CardTitle className="flex items-center gap-2 text-base">
                  <QrCode className="size-4 shrink-0 text-primary" />
                  Share &amp; Stage QR
                </CardTitle>
                <CardDescription className="mt-1 text-xs">
                  Share the {activeAudience} feedback form link or display the QR code on stage.
                </CardDescription>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Label htmlFor={`feedback-enabled-${activeAudience}`} className="text-muted-foreground text-xs">
                  Accepting
                </Label>
                <Switch
                  id={`feedback-enabled-${activeAudience}`}
                  checked={activeAudienceConfig.enabled}
                  onCheckedChange={(checked) => updateActiveAudience((prev) => ({ ...prev, enabled: checked }))}
                />
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
              <div className="flex shrink-0 flex-col items-center justify-center rounded-xl border bg-muted/30 p-3">
                {qrDataUrl ? (
                  <div className="rounded-lg border bg-white p-2 shadow-2xs">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={qrDataUrl} alt={`${activeAudience} feedback QR`} className="size-28 select-none" />
                  </div>
                ) : (
                  <div className="flex size-28 flex-col items-center justify-center text-center text-[11px] text-muted-foreground">
                    <QrCode className="mb-1 size-6" />
                    Generate short link for QR
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-3">
                {/* Canonical URL */}
                <div className="space-y-1">
                  <Label className="text-muted-foreground text-xs">Canonical URL</Label>
                  <div className="flex items-center gap-1.5">
                    <Input readOnly value={canonicalUrl} className="h-8 font-mono text-[11px]" />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      className="size-8 shrink-0"
                      onClick={() => handleCopyUrl(canonicalUrl, "canonical")}
                      title="Copy canonical URL"
                    >
                      {copiedKey === "canonical" ? (
                        <Check className="size-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="size-3.5" />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      className="size-8 shrink-0"
                      asChild
                      title="Open public feedback form"
                    >
                      <a href={canonicalUrl} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="size-3.5" />
                      </a>
                    </Button>
                  </div>
                </div>

                {/* Short URL */}
                <div className="space-y-1">
                  <Label className="text-muted-foreground text-xs">Short Link (gdgjakarta.org)</Label>
                  {shortUrl ? (
                    <div className="flex items-center gap-1.5">
                      <Input
                        readOnly
                        value={shortUrl}
                        className="h-8 font-mono font-semibold text-[11px] text-primary"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        className="size-8 shrink-0"
                        onClick={() => handleCopyUrl(shortUrl, "short")}
                        title="Copy short link"
                      >
                        {copiedKey === "short" ? (
                          <Check className="size-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="size-3.5" />
                        )}
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleGenerateShortLink()}
                      disabled={isGeneratingShortLink}
                      className="h-8 w-full gap-1.5 text-xs"
                    >
                      {isGeneratingShortLink ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Link2 className="size-3.5 text-primary" />
                      )}
                      Generate Short Link
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!qrDataUrl}
                onClick={() =>
                  qrDataUrl && void downloadQrAsSvg(qrDataUrl, `event-${event.id}-${activeAudience}-feedback-qr.svg`)
                }
                className="gap-1.5 text-xs"
              >
                <Download className="size-3.5" />
                Download SVG
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!qrDataUrl}
                onClick={() =>
                  qrDataUrl && void downloadQrAsPng(qrDataUrl, `event-${event.id}-${activeAudience}-feedback-qr.png`)
                }
                className="gap-1.5 text-xs"
              >
                <ImageDown className="size-3.5" />
                Download PNG
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => setPresentQrOpen(true)}
                className="ml-auto gap-1.5 text-xs"
              >
                <Maximize2 className="size-3.5" />
                Present QR
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Card 2: Post-Event Email Schedule */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Mail className="size-4 text-primary" />
                  Post-Event Email Schedule
                </CardTitle>
                <CardDescription className="mt-1 text-xs">
                  Automatically email the {activeAudience} feedback link after the event ends.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className={cn("text-[11px]", statusBadge.className)}>
                  {statusBadge.label}
                </Badge>
                <Switch
                  id={`email-schedule-enabled-${activeAudience}`}
                  checked={schedule.enabled}
                  onCheckedChange={(checked) =>
                    updateActiveAudience((prev) => ({
                      ...prev,
                      email_schedule: {
                        ...prev.email_schedule,
                        enabled: checked,
                      },
                    }))
                  }
                />
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel className="text-xs">Timing Preset (WIB)</FieldLabel>
                <Select
                  value={schedule.timing_preset}
                  onValueChange={(val: FeedbackEmailTimingPreset) =>
                    updateActiveAudience((prev) => ({
                      ...prev,
                      email_schedule: {
                        ...prev.email_schedule,
                        timing_preset: val,
                      },
                    }))
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0h">Immediately after event (+0h)</SelectItem>
                    <SelectItem value="1h">+1 hour after event</SelectItem>
                    <SelectItem value="2h">+2 hours after event</SelectItem>
                    <SelectItem value="24h">+24 hours after event</SelectItem>
                    <SelectItem value="custom">Custom date &amp; time (WIB)</SelectItem>
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel className="text-xs">Audience Filter</FieldLabel>
                <Select
                  value={schedule.recipient_filter}
                  onValueChange={(val: FeedbackEmailRecipientFilter) =>
                    updateActiveAudience((prev) => ({
                      ...prev,
                      email_schedule: {
                        ...prev.email_schedule,
                        recipient_filter: val,
                      },
                    }))
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="checked_in">Checked-in Attendees</SelectItem>
                    <SelectItem value="all_registered">All Approved Registrants</SelectItem>
                    <SelectItem value="confirmed_speakers">Confirmed Speakers</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>

            {schedule.timing_preset === "custom" && (
              <Field>
                <FieldLabel className="text-xs">Custom Send Time (WIB / Asia/Jakarta)</FieldLabel>
                <Input
                  type="datetime-local"
                  value={toWibDateTimeLocal(schedule.scheduled_at)}
                  onChange={(e) =>
                    updateActiveAudience((prev) => ({
                      ...prev,
                      email_schedule: {
                        ...prev.email_schedule,
                        scheduled_at: fromWibDateTimeLocal(e.target.value),
                      },
                    }))
                  }
                  className="h-8 text-xs"
                />
              </Field>
            )}

            <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs">
              <CalendarClock className="size-3.5 shrink-0 text-primary" />
              <span className="text-muted-foreground">{scheduleStatusText}</span>
            </div>

            {schedule.status === "failed" && schedule.last_error && (
              <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-rose-700 text-xs dark:text-rose-300">
                Last error: {schedule.last_error}
              </p>
            )}

            <Field>
              <FieldLabel className="text-xs">Email Subject</FieldLabel>
              <Input
                value={schedule.subject}
                onChange={(e) =>
                  updateActiveAudience((prev) => ({
                    ...prev,
                    email_schedule: { ...prev.email_schedule, subject: e.target.value },
                  }))
                }
                className="h-8 text-xs"
                placeholder="How was the event? Share your feedback"
              />
            </Field>

            <Field>
              <FieldLabel className="text-xs">Intro Message</FieldLabel>
              <Textarea
                rows={2}
                value={schedule.intro_message}
                onChange={(e) =>
                  updateActiveAudience((prev) => ({
                    ...prev,
                    email_schedule: { ...prev.email_schedule, intro_message: e.target.value },
                  }))
                }
                className="text-xs"
                placeholder="Thank you for joining..."
              />
            </Field>

            <div className="flex items-center justify-end border-t pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSendNowDialogOpen(true)}
                disabled={isSendingNow || schedule.status === "sending"}
                className="gap-1.5 text-xs"
              >
                {isSendingNow ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Send className="size-3.5 text-primary" />
                )}
                Send Now
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Form Builder Card */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">
                {activeAudience === "speaker" ? "Speaker" : "Attendee"} Feedback Form Builder
              </CardTitle>
              <CardDescription className="mt-1 text-xs">
                Customize questions, linear scales (1–5), and session rating grids. Privacy &amp; Contact Consent Gate
                is automatically shown at the top of the public form.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" size="sm" className="gap-1.5 text-xs">
                    <Sparkles className="size-3.5 text-primary" />
                    Template
                    <ChevronDown className="size-3 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuLabel className="text-xs">Apply Feedback Template</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {(Object.keys(FEEDBACK_TEMPLATES) as FeedbackTemplateId[]).map((tid) => {
                    const tmpl = FEEDBACK_TEMPLATES[tid];
                    return (
                      <DropdownMenuItem
                        key={tid}
                        onClick={() => handleApplyTemplate(tid)}
                        className="flex flex-col items-start gap-0.5 py-2"
                      >
                        <span className="font-medium text-xs">{tmpl.label}</span>
                        <span className="text-[11px] text-muted-foreground">{tmpl.description}</span>
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleSyncSessions}
                className="gap-1.5 text-xs"
              >
                <RefreshCw className="size-3.5" />
                Sync Sessions from Event
              </Button>

              {activeAudienceConfig.questions.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    if (allQuestionsExpanded) {
                      setExpandedQuestionIds(new Set());
                    } else {
                      setExpandedQuestionIds(new Set(activeAudienceConfig.questions.map((q) => q.id)));
                    }
                  }}
                  className="gap-1.5 text-muted-foreground text-xs"
                >
                  {allQuestionsExpanded ? (
                    <>
                      <ChevronsDownUp className="size-3.5" />
                      Collapse All
                    </>
                  ) : (
                    <>
                      <ChevronsUpDown className="size-3.5" />
                      Expand All
                    </>
                  )}
                </Button>
              )}

              <Button type="button" size="sm" onClick={handleAddQuestion} className="gap-1.5 text-xs">
                <Plus className="size-3.5" />
                Add Question
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Form Header Copy */}
          <div className="grid grid-cols-1 gap-3 rounded-xl border bg-muted/20 p-3.5 md:grid-cols-2">
            <Field>
              <FieldLabel className="text-xs">Form Title</FieldLabel>
              <Input
                value={activeAudienceConfig.title}
                onChange={(e) => updateActiveAudience((prev) => ({ ...prev, title: e.target.value }))}
                className="h-8 text-xs"
              />
            </Field>
            <Field>
              <FieldLabel className="text-xs">Thank You Message</FieldLabel>
              <Input
                value={activeAudienceConfig.thank_you_message ?? ""}
                onChange={(e) => updateActiveAudience((prev) => ({ ...prev, thank_you_message: e.target.value }))}
                className="h-8 text-xs"
              />
            </Field>
            <Field className="md:col-span-2">
              <FieldLabel className="text-xs">Form Description</FieldLabel>
              <Textarea
                rows={2}
                value={activeAudienceConfig.description ?? ""}
                onChange={(e) => updateActiveAudience((prev) => ({ ...prev, description: e.target.value }))}
                className="text-xs"
              />
            </Field>
          </div>

          {/* Sortable Questions */}
          {activeAudienceConfig.questions.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-10 text-center">
              <p className="font-medium text-foreground text-sm">No feedback questions configured</p>
              <p className="mt-1 text-muted-foreground text-xs">
                Apply a template above or add a question to get started.
              </p>
              <Button type="button" size="sm" onClick={handleAddQuestion} className="mt-3 gap-1.5">
                <Plus className="size-3.5" />
                Add Question
              </Button>
            </div>
          ) : (
            <DragDropProvider onDragEnd={handleDragEnd}>
              <div className="space-y-2.5">
                {activeAudienceConfig.questions.map((q, idx) => (
                  <SortableQuestionCard
                    key={q.id}
                    question={q}
                    index={idx}
                    totalQuestions={activeAudienceConfig.questions.length}
                    eventName={event.title}
                    availableSections={activeAudienceConfig.sections}
                    isExpanded={expandedQuestionIds.has(q.id)}
                    onToggleExpand={() => toggleExpandQuestion(q.id)}
                    onUpdate={handleUpdateQuestion}
                    onRemove={handleRemoveQuestion}
                    onDuplicate={handleDuplicateQuestion}
                    onMoveUp={(i) => handleMoveQuestion(i, -1)}
                    onMoveDown={(i) => handleMoveQuestion(i, 1)}
                  />
                ))}
              </div>
            </DragDropProvider>
          )}
        </CardContent>
      </Card>

      {/* Shared FloatingSaveBar */}
      <FloatingSaveBar
        isDirty={isDirty}
        isSaving={isSaving}
        onSave={() => void handleSave()}
        onDiscard={handleDiscard}
        statusInfo="Attendee & Speaker feedback settings"
      />

      {/* Send Now Confirmation Dialog */}
      <Dialog open={sendNowDialogOpen} onOpenChange={setSendNowDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Send Feedback Email Now?</DialogTitle>
            <DialogDescription>
              This will immediately dispatch the{" "}
              <strong className="text-foreground">{activeAudience === "speaker" ? "Speaker" : "Attendee"}</strong>{" "}
              feedback email to <strong className="text-foreground">{recipientFilterLabel}</strong>.
              {isDirty ? " Unsaved changes will be saved automatically before sending." : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => setSendNowDialogOpen(false)} disabled={isSendingNow}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void handleSendNow()} disabled={isSendingNow} className="gap-1.5">
              {isSendingNow ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
              Confirm &amp; Send Now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Stage Present QR Modal */}
      <FeedbackQrDialog
        open={presentQrOpen}
        onOpenChange={setPresentQrOpen}
        eventId={event.id}
        eventTitle={event.title}
        audience={activeAudience}
        onAudienceChange={setActiveAudience}
        attendeeShortUrl={draftConfig.attendee.short_url}
        speakerShortUrl={draftConfig.speaker.short_url}
      />
    </div>
  );
}
