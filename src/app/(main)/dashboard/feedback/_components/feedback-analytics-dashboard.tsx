"use client";

import { type ReactNode, useMemo, useState, useTransition } from "react";

import { useRouter } from "next/navigation";

import {
  AlertCircle,
  BarChart3,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Eye,
  Lock,
  MessageSquareHeart,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  ThumbsUp,
  Users,
  X,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from "recharts";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type {
  EventFeedbackConfig,
  FeedbackAiInsights,
  FeedbackAudience,
  FeedbackResponse,
} from "@/lib/firestore/types";
import { cn } from "@/lib/utils";
import {
  type FeedbackAnalyticsResult,
  generateFeedbackAiInsightsAction,
  getFeedbackAnalyticsAction,
} from "@/server/feedback-actions";

import { FeedbackAccessibilitySection } from "./feedback-accessibility-section";
import { FeedbackResponseDetailDialog } from "./feedback-response-detail-dialog";

interface FeedbackAnalyticsDashboardProps {
  initialEventId?: string;
  initialData?: FeedbackAnalyticsResult;
  initialError?: string;
}

interface FilterSelectOption {
  value: string;
  label: string;
  sublabel?: string;
}

function FilterSelect({
  value,
  onValueChange,
  options,
  icon,
  prefix,
  placeholder,
  searchPlaceholder = "Search events...",
  className,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: FilterSelectOption[];
  icon?: ReactNode;
  prefix?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const selectedLabel = options.find((opt) => opt.value === value)?.label ?? placeholder ?? value;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          className={cn(
            "flex h-8 w-fit max-w-full select-none items-center justify-between gap-1.5 whitespace-nowrap rounded-[min(var(--radius-md),10px)] border border-input bg-transparent py-2 pr-2 pl-2.5 text-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30 dark:hover:bg-input/50",
            className,
          )}
        >
          <span className="flex min-w-0 items-center gap-1.5 truncate">
            {icon}
            {prefix && <span className="shrink-0 text-muted-foreground">{prefix}</span>}
            <span className="truncate">{selectedLabel}</span>
          </span>
          <ChevronDown className="pointer-events-none size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(24rem,calc(100vw-2rem))] p-0">
        <Command>
          <CommandInput placeholder={searchPlaceholder} className="h-9 text-xs" />
          <CommandList className="max-h-72">
            <CommandEmpty className="py-4 text-center text-muted-foreground text-xs">No event found.</CommandEmpty>
            <CommandGroup>
              {options.map((opt) => (
                <CommandItem
                  key={opt.value}
                  value={`${opt.label} ${opt.sublabel ?? ""}`.trim()}
                  onSelect={() => {
                    onValueChange(opt.value);
                    setOpen(false);
                  }}
                  className="justify-between gap-2 text-xs"
                >
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate">{opt.label}</span>
                    {opt.sublabel ? <span className="text-[11px] text-muted-foreground">{opt.sublabel}</span> : null}
                  </div>
                  <Check className={cn("size-3.5 shrink-0", value === opt.value ? "opacity-100" : "opacity-0")} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

const RATING_CHART_CONFIG = {
  count: {
    label: "Responses",
    color: "var(--color-emerald-500)",
  },
} satisfies ChartConfig;

const SESSION_CHART_CONFIG = {
  average: {
    label: "Avg Rating",
    color: "var(--color-blue-500)",
  },
} satisfies ChartConfig;

const SCORE_CHART_COLORS: Record<string, string> = {
  "5": "var(--color-emerald-500)",
  "4": "var(--color-blue-500)",
  "3": "var(--color-amber-500)",
  "2": "var(--color-orange-500)",
  "1": "var(--color-rose-500)",
};

const SESSION_BAR_COLORS = [
  "var(--color-blue-500)",
  "var(--color-emerald-500)",
  "var(--color-amber-500)",
  "var(--color-violet-500)",
  "var(--color-cyan-500)",
  "var(--color-rose-500)",
];

function formatWibDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(d);
}

function extractOverallScore(response: FeedbackResponse): number | null {
  const answers = response.answers ?? {};
  const priorityKeys = ["overall_satisfaction", "overall_speaker_experience", "nps_recommend"];
  for (const key of priorityKeys) {
    const val = answers[key];
    if (typeof val === "number" && Number.isFinite(val)) return val;
  }
  for (const val of Object.values(answers)) {
    if (typeof val === "number" && Number.isFinite(val)) return val;
  }
  return null;
}

function getScoreBadgeClass(score: number | null): string {
  if (score === null) return "border-border bg-muted/40 text-muted-foreground";
  if (score >= 4) return "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400";
  if (score === 3) return "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400";
  return "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400";
}

export function FeedbackAnalyticsDashboard({
  initialEventId = "all",
  initialData,
  initialError,
}: FeedbackAnalyticsDashboardProps) {
  const router = useRouter();
  const [data, setData] = useState<FeedbackAnalyticsResult | undefined>(initialData);
  const [loadError, setLoadError] = useState<string | undefined>(initialError);

  const [selectedEventId, setSelectedEventId] = useState<string>(initialEventId);
  const [audienceFilter, setAudienceFilter] = useState<FeedbackAudience | "all">("all");
  const [contactableOnly, setContactableOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  const [isFetching, startFetchTransition] = useTransition();
  const [isGeneratingAi, startAiTransition] = useTransition();
  const [aiError, setAiError] = useState<string | null>(null);
  const [localAiInsights, setLocalAiInsights] = useState<Partial<Record<string, FeedbackAiInsights>>>({});

  const [selectedResponse, setSelectedResponse] = useState<FeedbackResponse | null>(null);

  const fetchAnalytics = (nextEventId: string, nextAudience: FeedbackAudience | "all") => {
    setAiError(null);
    startFetchTransition(async () => {
      const res = await getFeedbackAnalyticsAction({
        eventId: nextEventId,
        audience: nextAudience,
      });
      if (res.success && res.data) {
        setData(res.data);
        setLoadError(undefined);
      } else {
        setLoadError(res.error || "Failed to load feedback analytics.");
        toast.error(res.error || "Failed to load feedback analytics.");
      }
    });
  };

  const handleEventChange = (nextEventId: string) => {
    setSelectedEventId(nextEventId);
    setCurrentPage(1);
    const params = new URLSearchParams();
    if (nextEventId && nextEventId !== "all") {
      params.set("eventId", nextEventId);
    }
    const qs = params.toString();
    router.replace(qs ? `/dashboard/feedback?${qs}` : "/dashboard/feedback", { scroll: false });
    fetchAnalytics(nextEventId, audienceFilter);
  };

  const handleAudienceChange = (nextAudience: FeedbackAudience | "all") => {
    setAudienceFilter(nextAudience);
    setCurrentPage(1);
    fetchAnalytics(selectedEventId, nextAudience);
  };

  const handleRefresh = () => {
    fetchAnalytics(selectedEventId, audienceFilter);
  };

  const responses = data?.responses ?? [];
  const configs = data?.configs ?? [];
  const events = data?.events ?? [];
  const metrics = data?.metrics;

  const eventOptions: FilterSelectOption[] = useMemo(() => {
    const sorted = [...events].sort((a, b) => {
      const timeA = Date.parse(a.end_date || a.start_date || "") || 0;
      const timeB = Date.parse(b.end_date || b.start_date || "") || 0;
      return timeB - timeA;
    });
    const opts: FilterSelectOption[] = [{ value: "all", label: "All Events" }];
    for (const ev of sorted) {
      const rawDate = ev.end_date || ev.start_date;
      let sublabel: string | undefined;
      if (rawDate) {
        const d = new Date(rawDate);
        if (!Number.isNaN(d.getTime())) {
          sublabel = new Intl.DateTimeFormat("en-GB", {
            dateStyle: "medium",
            timeZone: "Asia/Jakarta",
          }).format(d);
        }
      }
      opts.push({ value: ev.id, label: ev.title || ev.id, sublabel });
    }
    return opts;
  }, [events]);

  const configByEventId = useMemo(() => {
    const map = new Map<string, EventFeedbackConfig>();
    for (const cfg of configs) {
      map.set(cfg.event_id || cfg.id, cfg);
    }
    return map;
  }, [configs]);

  const activeEventConfig = selectedEventId !== "all" ? configByEventId.get(selectedEventId) : undefined;
  const aiTargetAudience: FeedbackAudience = audienceFilter === "speaker" ? "speaker" : "attendee";
  const aiCacheKey = `${selectedEventId}:${aiTargetAudience}`;
  const activeAiInsights = localAiInsights[aiCacheKey] ?? activeEventConfig?.ai_insights?.[aiTargetAudience] ?? null;

  const handleGenerateAiInsights = () => {
    if (selectedEventId === "all") return;
    setAiError(null);
    startAiTransition(async () => {
      const res = await generateFeedbackAiInsightsAction(selectedEventId, aiTargetAudience);
      if (res.success && res.insights) {
        const generatedInsights = res.insights;
        setLocalAiInsights((prev) => ({
          ...prev,
          [aiCacheKey]: generatedInsights,
        }));
        toast.success("Zero-PII AI insights generated.");
      } else {
        const msg = res.error || "Failed to generate AI insights.";
        setAiError(msg);
        toast.error(msg);
      }
    });
  };

  // Positive Sentiment / Recommend % calculation
  const sentimentStats = useMemo(() => {
    let ratedCount = 0;
    let positiveCount = 0;
    for (const r of responses) {
      const score = extractOverallScore(r);
      if (score !== null) {
        ratedCount += 1;
        if (score >= 4) positiveCount += 1;
      }
    }
    const positivePct = ratedCount > 0 ? Math.round((positiveCount / ratedCount) * 100) : null;
    return { ratedCount, positiveCount, positivePct };
  }, [responses]);

  // 1-5 Rating Distribution chart data
  const ratingDistributionData = useMemo(() => {
    const primaryScale =
      metrics?.questionBreakdowns.find((q) => q.questionId === "overall_satisfaction") ??
      metrics?.questionBreakdowns.find((q) => q.questionId === "overall_speaker_experience") ??
      metrics?.questionBreakdowns.find((q) => q.type === "linear_scale");

    if (primaryScale?.distribution && primaryScale.distribution.length > 0) {
      return primaryScale.distribution.map((d) => ({
        score: `${d.label} ★`,
        rawScore: d.label,
        count: d.count,
        percentage: d.percentage,
        fill: SCORE_CHART_COLORS[d.label] ?? "var(--chart-1)",
      }));
    }

    // Fallback aggregation from responses directly if config-based breakdown is empty
    const counts = new Map<number, number>([
      [1, 0],
      [2, 0],
      [3, 0],
      [4, 0],
      [5, 0],
    ]);
    let total = 0;
    for (const r of responses) {
      const score = extractOverallScore(r);
      if (score !== null && score >= 1 && score <= 5) {
        const rounded = Math.round(score);
        counts.set(rounded, (counts.get(rounded) ?? 0) + 1);
        total += 1;
      }
    }
    if (total === 0) return [];
    return Array.from(counts.entries()).map(([score, count]) => ({
      score: `${score} ★`,
      rawScore: String(score),
      count,
      percentage: Math.round((count / total) * 100),
      fill: SCORE_CHART_COLORS[String(score)] ?? "var(--chart-1)",
    }));
  }, [metrics, responses]);

  // Satisfaction Grid / Session Rankings breakdown
  const sessionRankingsData = useMemo(() => {
    const gridBreakdowns = (metrics?.questionBreakdowns ?? []).filter(
      (q) => q.type === "rating_grid" && q.gridAverages && q.gridAverages.length > 0,
    );
    const items = gridBreakdowns.flatMap((q) => q.gridAverages ?? []).filter((g) => g.count > 0);
    if (items.length > 0) {
      return [...items]
        .sort((a, b) => b.average - a.average)
        .slice(0, 8)
        .map((item, idx) => ({
          name: item.row.length > 28 ? `${item.row.slice(0, 26)}…` : item.row,
          fullName: item.row,
          average: item.average,
          count: item.count,
          fill: SESSION_BAR_COLORS[idx % SESSION_BAR_COLORS.length],
        }));
    }
    return (metrics?.lowestRatedAreas ?? []).slice(0, 6).map((area, idx) => ({
      name: area.area.length > 28 ? `${area.area.slice(0, 26)}…` : area.area,
      fullName: area.area,
      average: area.average,
      count: 0,
      fill: SESSION_BAR_COLORS[idx % SESSION_BAR_COLORS.length],
    }));
  }, [metrics]);

  // Filtered responses for the table
  const filteredResponses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return responses.filter((r) => {
      if (contactableOnly && (r.is_anonymous || !r.contact_consent)) return false;
      if (!q) return true;
      const matchesEvent = (r.event_title || r.event_id || "").toLowerCase().includes(q);
      const matchesName = !r.is_anonymous && r.contact_consent && (r.respondent_name || "").toLowerCase().includes(q);
      const matchesEmail = !r.is_anonymous && r.contact_consent && (r.respondent_email || "").toLowerCase().includes(q);
      const matchesAnswers = JSON.stringify(r.answers ?? {})
        .toLowerCase()
        .includes(q);
      return matchesEvent || matchesName || matchesEmail || matchesAnswers;
    });
  }, [responses, contactableOnly, searchQuery]);

  const totalResponses = metrics?.totalResponses ?? responses.length;
  const contactableCount = metrics?.contactableCount ?? 0;
  const contactablePct = totalResponses > 0 ? Math.round((contactableCount / totalResponses) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="flex items-center gap-2 font-bold text-2xl tracking-tight">
            <MessageSquareHeart className="size-6 text-primary" />
            Event Feedback &amp; Insights
          </h1>
          <p className="mt-0.5 text-muted-foreground text-sm">
            Analyze post-event attendee &amp; speaker ratings, session rankings, and zero-PII AI recommendations.
          </p>
        </div>

        <Button variant="outline" size="sm" onClick={handleRefresh} disabled={isFetching} className="gap-2 self-start">
          <RefreshCw className={cn("size-3.5", isFetching && "animate-spin")} />
          {isFetching ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <FilterSelect
          value={selectedEventId}
          onValueChange={handleEventChange}
          options={eventOptions}
          icon={<Calendar className="size-3.5 text-muted-foreground" />}
          prefix="Event:"
          className="max-w-full sm:max-w-xs"
        />

        <fieldset
          className="inline-flex flex-wrap items-center rounded-[min(var(--radius-md),10px)] border border-input bg-muted/30 p-0.5"
          aria-label="Filter by audience"
        >
          {(["all", "attendee", "speaker"] as const).map((aud) => (
            <button
              key={aud}
              type="button"
              onClick={() => handleAudienceChange(aud)}
              className={cn(
                "rounded-[min(var(--radius-sm),8px)] px-2.5 py-1 font-medium text-xs capitalize transition-colors",
                audienceFilter === aud
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {aud === "all" ? "All Audiences" : aud}
            </button>
          ))}
        </fieldset>

        <label
          htmlFor="contactable-only-toggle"
          className="flex h-8 cursor-pointer select-none items-center gap-2 rounded-[min(var(--radius-md),10px)] border border-input px-2.5 text-xs"
        >
          <Switch
            id="contactable-only-toggle"
            checked={contactableOnly}
            onCheckedChange={(checked) => {
              setContactableOnly(checked);
              setCurrentPage(1);
            }}
          />
          <span className="text-muted-foreground">Contactable only</span>
        </label>
      </div>

      {loadError && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-rose-600 text-sm dark:text-rose-400">
          <AlertCircle className="size-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="rounded-xl shadow-xs">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="font-medium text-xs uppercase tracking-wider">Total Responses</CardDescription>
            <CardTitle className="font-bold text-2xl text-foreground tabular-nums">{totalResponses}</CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="flex items-center gap-1 text-muted-foreground text-xs">
              <Users className="size-3.5 text-primary" />
              {metrics?.responseRatePercent !== null && metrics?.responseRatePercent !== undefined
                ? `${metrics.responseRatePercent}% response rate`
                : `${metrics?.anonymousCount ?? 0} anonymous submissions`}
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-xl shadow-xs">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="font-medium text-xs uppercase tracking-wider">
              Avg Overall Rating
            </CardDescription>
            <CardTitle className="font-bold text-2xl text-foreground tabular-nums">
              {metrics?.avgSatisfaction !== null && metrics?.avgSatisfaction !== undefined
                ? `${metrics.avgSatisfaction.toFixed(1)} / 5.0`
                : "—"}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="flex items-center gap-1 text-muted-foreground text-xs">
              <Star className="size-3.5 text-amber-500" />
              {sentimentStats.ratedCount > 0
                ? `Across ${sentimentStats.ratedCount} rated responses`
                : "Awaiting rating submissions"}
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-xl shadow-xs">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="font-medium text-xs uppercase tracking-wider">
              Positive / Recommend %
            </CardDescription>
            <CardTitle className="font-bold text-2xl text-emerald-600 tabular-nums dark:text-emerald-400">
              {sentimentStats.positivePct !== null ? `${sentimentStats.positivePct}%` : "—"}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="flex items-center gap-1 text-muted-foreground text-xs">
              <ThumbsUp className="size-3.5 text-emerald-500" />
              {metrics?.avgNps !== null && metrics?.avgNps !== undefined
                ? `Avg recommend: ${metrics.avgNps.toFixed(1)} / 5.0`
                : `${sentimentStats.positiveCount} rated 4★ or higher`}
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-xl shadow-xs">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="font-medium text-xs uppercase tracking-wider">
              Contactable Respondents
            </CardDescription>
            <CardTitle className="flex flex-wrap items-center gap-2 font-bold text-2xl text-foreground tabular-nums">
              {contactableCount}
              <Badge
                variant="outline"
                className="border-emerald-500/30 bg-emerald-500/10 px-2 py-0 font-semibold text-emerald-600 text-xs dark:text-emerald-400"
              >
                {contactablePct}%
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <p className="flex items-center gap-1 text-muted-foreground text-xs">
              <ShieldCheck className="size-3.5 text-emerald-500" />
              Consented for organizer follow-up
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts + Next-Event Suggestions Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Left/Center: Charts (2 cols) */}
        <div className="min-w-0 space-y-4 lg:col-span-2">
          {/* 1-5 Rating Distribution */}
          <Card className="rounded-xl shadow-xs">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <BarChart3 className="size-4 text-primary" />
                1–5 Rating Distribution
              </CardTitle>
              <CardDescription>Breakdown of overall satisfaction scores across submitted responses.</CardDescription>
            </CardHeader>
            <CardContent>
              {isFetching ? (
                <Skeleton className="h-52 w-full rounded-lg" />
              ) : ratingDistributionData.length === 0 ? (
                <div className="flex h-52 items-center justify-center rounded-lg border border-dashed text-muted-foreground text-sm">
                  No 1–5 rating data available for the selected filters.
                </div>
              ) : (
                <ChartContainer config={RATING_CHART_CONFIG} className="h-52 w-full">
                  <BarChart data={ratingDistributionData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="score" tickLine={false} axisLine={false} fontSize={12} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={36} fontSize={12} />
                    <ChartTooltip
                      content={
                        <ChartTooltipContent
                          formatter={(value, _name, item) => (
                            <span className="font-medium tabular-nums">
                              {value} responses ({item.payload?.percentage ?? 0}%)
                            </span>
                          )}
                        />
                      }
                    />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                      {ratingDistributionData.map((entry) => (
                        <Cell key={entry.rawScore} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ChartContainer>
              )}
            </CardContent>
          </Card>

          {/* Satisfaction Grid / Session Rankings */}
          <Card className="rounded-xl shadow-xs">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Satisfaction Grid &amp; Session Rankings</CardTitle>
              <CardDescription>Average 1–5 scores across event sessions and organizer support areas.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {isFetching ? (
                <Skeleton className="h-48 w-full rounded-lg" />
              ) : sessionRankingsData.length === 0 ? (
                <div className="flex h-36 items-center justify-center rounded-lg border border-dashed text-muted-foreground text-sm">
                  No rating grid or session ratings recorded yet.
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <ChartContainer config={SESSION_CHART_CONFIG} className="h-48 w-full min-w-[320px] sm:min-w-0">
                      <BarChart
                        data={sessionRankingsData}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 8, bottom: 0 }}
                      >
                        <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                        <XAxis type="number" domain={[0, 5]} tickLine={false} axisLine={false} fontSize={11} />
                        <YAxis
                          type="category"
                          dataKey="name"
                          width={140}
                          tickLine={false}
                          axisLine={false}
                          fontSize={11}
                        />
                        <ChartTooltip
                          content={
                            <ChartTooltipContent
                              formatter={(value, _name, item) => (
                                <span className="font-medium tabular-nums">
                                  {Number(value).toFixed(2)} / 5.0
                                  {item.payload?.count ? ` (${item.payload.count} ratings)` : ""}
                                </span>
                              )}
                            />
                          }
                        />
                        <Bar dataKey="average" radius={[0, 6, 6, 0]}>
                          {sessionRankingsData.map((entry) => (
                            <Cell key={entry.name} fill={entry.fill} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ChartContainer>
                  </div>

                  {metrics?.topRequestedTopics && metrics.topRequestedTopics.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 border-t pt-3">
                      <span className="mr-1 font-medium text-muted-foreground text-xs">Top Requested Topics:</span>
                      {metrics.topRequestedTopics.map((topic) => (
                        <Badge key={topic.topic} variant="secondary" className="font-normal text-xs">
                          {topic.topic} ({topic.count})
                        </Badge>
                      ))}
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: Next-Event Suggestions & AI Insights (1 col) */}
        <Card className="flex min-w-0 flex-col rounded-xl shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="size-4 shrink-0 text-primary" />
                Next-Event Suggestions
              </CardTitle>
              <Badge
                variant="outline"
                className="border-emerald-500/30 bg-emerald-500/10 text-emerald-600 text-xs dark:text-emerald-400"
              >
                <ShieldCheck className="mr-1 size-3" />
                Zero-PII
              </Badge>
            </div>
            <CardDescription>Deterministic highlights and on-demand Gemini 3.5 Flash-Lite synthesis.</CardDescription>
          </CardHeader>

          <CardContent className="flex flex-1 flex-col gap-4">
            {/* Deterministic Highlights */}
            <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
              <p className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                Deterministic Highlights
              </p>
              {metrics?.deterministicSuggestions && metrics.deterministicSuggestions.length > 0 ? (
                <ul className="space-y-1.5 text-foreground text-xs leading-relaxed">
                  {metrics.deterministicSuggestions.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground text-xs">No deterministic highlights available yet.</p>
              )}
            </div>

            {/* On-Demand AI Insights */}
            <div className="flex flex-1 flex-col gap-3 border-t pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-foreground text-xs">
                  AI Insights ({aiTargetAudience === "speaker" ? "Speaker" : "Attendee"})
                </span>
                <Button
                  size="sm"
                  variant={activeAiInsights ? "outline" : "default"}
                  onClick={handleGenerateAiInsights}
                  disabled={selectedEventId === "all" || isGeneratingAi || totalResponses === 0}
                  className="h-7 gap-1.5 text-xs"
                >
                  <Sparkles className={cn("size-3", isGeneratingAi && "animate-spin")} />
                  {isGeneratingAi ? "Generating..." : activeAiInsights ? "Refresh AI Insights" : "Generate AI Insights"}
                </Button>
              </div>

              {selectedEventId === "all" && (
                <div className="rounded-lg border border-dashed bg-muted/20 p-3 text-muted-foreground text-xs">
                  Select a specific event from the filter bar above to generate or view cached Gemini AI insights.
                </div>
              )}

              {aiError && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-amber-700 text-xs dark:text-amber-300">
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                  <span>{aiError}</span>
                </div>
              )}

              {selectedEventId !== "all" && activeAiInsights && (
                <div className="space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-muted-foreground">
                    <span>Generated {formatWibDate(activeAiInsights.generated_at)} WIB</span>
                    <Badge variant="secondary" className="font-normal text-[11px]">
                      {activeAiInsights.response_count_at_generation} responses
                    </Badge>
                  </div>

                  <p className="rounded-lg border bg-card p-2.5 text-foreground leading-relaxed">
                    {activeAiInsights.summary}
                  </p>

                  {activeAiInsights.strengths.length > 0 && (
                    <div className="space-y-1">
                      <p className="font-semibold text-emerald-600 dark:text-emerald-400">Strengths</p>
                      <ul className="space-y-1 text-muted-foreground">
                        {activeAiInsights.strengths.map((s) => (
                          <li key={s} className="flex items-start gap-1.5">
                            <span className="text-emerald-500">+</span>
                            <span>{s}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {activeAiInsights.improvements.length > 0 && (
                    <div className="space-y-1">
                      <p className="font-semibold text-amber-600 dark:text-amber-400">Areas to Improve</p>
                      <ul className="space-y-1 text-muted-foreground">
                        {activeAiInsights.improvements.map((imp) => (
                          <li key={imp} className="flex items-start gap-1.5">
                            <span className="text-amber-500">•</span>
                            <span>{imp}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {activeAiInsights.next_event_actions.length > 0 && (
                    <div className="space-y-1">
                      <p className="font-semibold text-primary">Next-Event Actions</p>
                      <ul className="space-y-1 text-muted-foreground">
                        {activeAiInsights.next_event_actions.map((act) => (
                          <li key={act} className="flex items-start gap-1.5">
                            <span className="text-primary">→</span>
                            <span>{act}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {activeAiInsights.speaker_highlights && activeAiInsights.speaker_highlights.length > 0 && (
                    <div className="space-y-1">
                      <p className="font-semibold text-foreground">Speaker Recommendations</p>
                      <ul className="space-y-1 text-muted-foreground">
                        {activeAiInsights.speaker_highlights.map((sh) => (
                          <li key={sh} className="flex items-start gap-1.5">
                            <span>★</span>
                            <span>{sh}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Accessibility & Inclusion Insights */}
      {metrics?.accessibility && (
        <FeedbackAccessibilitySection
          accessibility={metrics.accessibility}
          aiTakeaway={activeAiInsights?.accessibility_takeaway}
        />
      )}

      {/* Responses Table Card */}
      <Card className="rounded-xl shadow-xs">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-lg">
              Feedback Responses ({filteredResponses.length}
              {responses.length > 0 && filteredResponses.length !== responses.length ? ` of ${responses.length}` : ""})
            </CardTitle>
            <CardDescription>
              Inspect individual submissions. PII is strictly hidden unless the respondent opted in.
            </CardDescription>
          </div>

          <InputGroup className="w-full sm:w-72">
            <InputGroupAddon>
              <Search className="size-3.5 text-muted-foreground" />
            </InputGroupAddon>
            <InputGroupInput
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search event, consented name, answers..."
              className="text-xs"
            />
            {searchQuery && (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  aria-label="Clear search"
                  size="icon-xs"
                  variant="ghost"
                  onClick={() => {
                    setSearchQuery("");
                    setCurrentPage(1);
                  }}
                >
                  <X className="size-3" />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>
        </CardHeader>

        <CardContent>
          {isFetching ? (
            <div className="space-y-2" aria-busy="true">
              {Array.from({ length: 5 }).map((_, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: Loading skeleton placeholder
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : filteredResponses.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-12 text-center">
              <MessageSquareHeart className="mb-2 size-8 text-muted-foreground/50" />
              <p className="font-medium text-foreground text-sm">No feedback responses found</p>
              <p className="mt-1 max-w-sm text-muted-foreground text-xs">
                {responses.length === 0
                  ? "Share the event feedback QR or schedule a post-event reminder email to start collecting responses."
                  : "Try adjusting your search query or clearing the contactable-only filter."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Submitted At</TableHead>
                    <TableHead>Event</TableHead>
                    <TableHead>Audience</TableHead>
                    <TableHead>Overall Score</TableHead>
                    <TableHead>Respondent</TableHead>
                    <TableHead>Contact Consent</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(() => {
                    const totalPages = Math.max(1, Math.ceil(filteredResponses.length / pageSize));
                    const safePage = Math.min(currentPage, totalPages);
                    const paginatedResponses = filteredResponses.slice((safePage - 1) * pageSize, safePage * pageSize);
                    return paginatedResponses.map((resp) => {
                      const score = extractOverallScore(resp);
                      const isConsented = !resp.is_anonymous && resp.contact_consent;
                      return (
                        <TableRow key={resp.id} className="cursor-pointer" onClick={() => setSelectedResponse(resp)}>
                          <TableCell className="whitespace-nowrap text-muted-foreground text-xs tabular-nums">
                            {formatWibDate(resp.submitted_at)}
                          </TableCell>
                          <TableCell className="max-w-52 truncate font-medium text-xs">
                            {resp.event_title || resp.event_id}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className={
                                resp.audience === "speaker"
                                  ? "border-amber-500/30 bg-amber-500/10 text-amber-600 text-xs capitalize dark:text-amber-400"
                                  : "border-primary/30 bg-primary/10 text-primary text-xs capitalize"
                              }
                            >
                              {resp.audience}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={cn("text-xs tabular-nums", getScoreBadgeClass(score))}>
                              {score !== null ? `${score} / 5` : "—"}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {isConsented ? (
                              <div className="flex flex-col">
                                <span className="font-medium text-foreground text-xs">
                                  {resp.respondent_name || "Consented"}
                                </span>
                                <span className="text-[11px] text-muted-foreground">{resp.respondent_email}</span>
                              </div>
                            ) : (
                              <Badge variant="outline" className="gap-1 font-normal text-muted-foreground text-xs">
                                <Lock className="size-3" />
                                Anonymous
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell>
                            {isConsented ? (
                              <Badge
                                variant="outline"
                                className="border-emerald-500/30 bg-emerald-500/10 text-emerald-600 text-xs dark:text-emerald-400"
                              >
                                Consented
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="font-normal text-muted-foreground text-xs">
                                No Contact
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 gap-1 px-2 text-xs"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedResponse(resp);
                              }}
                            >
                              <Eye className="size-3.5" />
                              View
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    });
                  })()}
                </TableBody>
              </Table>
            </div>
          )}

          {!isFetching &&
            filteredResponses.length > 0 &&
            (() => {
              const totalPages = Math.max(1, Math.ceil(filteredResponses.length / pageSize));
              const safePage = Math.min(currentPage, totalPages);
              const startIdx = (safePage - 1) * pageSize + 1;
              const endIdx = Math.min(safePage * pageSize, filteredResponses.length);
              return (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <p className="text-muted-foreground tabular-nums">
                    Showing <span className="font-medium text-foreground">{startIdx}</span>–
                    <span className="font-medium text-foreground">{endIdx}</span> of{" "}
                    <span className="font-medium text-foreground">{filteredResponses.length}</span> responses
                  </p>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-1.5">
                      <span className="text-muted-foreground">Rows</span>
                      <Select
                        value={String(pageSize)}
                        onValueChange={(val) => {
                          setPageSize(Number(val));
                          setCurrentPage(1);
                        }}
                      >
                        <SelectTrigger className="h-8 w-16 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="10">10</SelectItem>
                          <SelectItem value="20">20</SelectItem>
                          <SelectItem value="50">50</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        onClick={() => setCurrentPage(1)}
                        disabled={safePage <= 1}
                        aria-label="First page"
                      >
                        <ChevronsLeft className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        disabled={safePage <= 1}
                        aria-label="Previous page"
                      >
                        <ChevronLeft className="size-3.5" />
                      </Button>
                      <span className="px-2 font-medium text-foreground tabular-nums">
                        Page {safePage} of {totalPages}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        disabled={safePage >= totalPages}
                        aria-label="Next page"
                      >
                        <ChevronRight className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        onClick={() => setCurrentPage(totalPages)}
                        disabled={safePage >= totalPages}
                        aria-label="Last page"
                      >
                        <ChevronsRight className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })()}
        </CardContent>
      </Card>

      {/* Response Detail Dialog */}
      <FeedbackResponseDetailDialog
        response={selectedResponse}
        config={selectedResponse ? configByEventId.get(selectedResponse.event_id) : undefined}
        open={selectedResponse !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedResponse(null);
        }}
      />
    </div>
  );
}
