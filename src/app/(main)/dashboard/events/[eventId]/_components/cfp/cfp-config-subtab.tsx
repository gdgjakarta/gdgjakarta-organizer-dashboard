"use client";

import { useMemo, useState, useTransition } from "react";

import { move } from "@dnd-kit/helpers";
import { DragDropProvider } from "@dnd-kit/react";
import { Copy, KeyRound, Loader2, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { FloatingSaveBar } from "@/app/(main)/dashboard/_components/floating-save-bar";
import { HtmlEditText } from "@/components/html-edit-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { EventCfpConfig, EventCfpPublicVotingConfig } from "@/lib/cfp/types";
import { buildDefaultEventCfpConfig, buildDefaultPublicVotingConfig } from "@/lib/cfp/validation";
import type { CustomQuestion, FirestoreEvent } from "@/lib/firestore/types";
import { regenerateCfpLateInviteTokenAction, updateEventCfpConfigAction } from "@/server/cfp-actions";

import { SortableQuestionCard } from "../sortable-question-card";
import { CfpCopyConfigDialog } from "./cfp-copy-config-dialog";

const CFP_QUESTION_SECTIONS = [
  { id: "cfp_speaker", title: "Speaker Background" },
  { id: "cfp_session", title: "Session Details" },
  { id: "cfp_logistics", title: "Logistics & Agreements" },
];

function normalizeConfig(config: EventCfpConfig): EventCfpConfig {
  return {
    ...config,
    public_voting: config.public_voting
      ? { ...buildDefaultPublicVotingConfig(), ...config.public_voting }
      : buildDefaultPublicVotingConfig(),
  };
}

function toLocalDateTimeInput(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromLocalDateTimeInput(value: string): { iso: string | null; millis: number | null } {
  if (!value) return { iso: null, millis: null };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { iso: null, millis: null };
  return { iso: date.toISOString(), millis: date.getTime() };
}

interface CfpConfigSubtabProps {
  event: FirestoreEvent;
  lateInviteToken: string | null;
  onConfigSaved: (nextConfig: EventCfpConfig) => void;
  onLateInviteTokenChanged: (nextToken: string) => void;
}

export function CfpConfigSubtab({
  event,
  lateInviteToken,
  onConfigSaved,
  onLateInviteTokenChanged,
}: CfpConfigSubtabProps) {
  const initialConfig = useMemo(
    () => normalizeConfig(event.cfp_config ?? buildDefaultEventCfpConfig(event.title)),
    [event.cfp_config, event.title],
  );

  const [draft, setDraft] = useState<EventCfpConfig>(initialConfig);
  const [saved, setSaved] = useState<EventCfpConfig>(initialConfig);
  const [newTrack, setNewTrack] = useState("");
  const [newLevel, setNewLevel] = useState("");
  const [newFormatLabel, setNewFormatLabel] = useState("");
  const [newFormatDuration, setNewFormatDuration] = useState("45");
  const [expandedQuestionId, setExpandedQuestionId] = useState<string | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const [isSaving, startSaving] = useTransition();
  const [isRegenerating, startRegenerating] = useTransition();

  const publicVoting = draft.public_voting ?? buildDefaultPublicVotingConfig();

  const updatePublicVoting = (patch: Partial<EventCfpPublicVotingConfig>) => {
    setDraft((prev) => ({
      ...prev,
      public_voting: {
        ...buildDefaultPublicVotingConfig(),
        ...(prev.public_voting ?? {}),
        ...patch,
      },
    }));
  };

  const isDirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);

  const handleSave = () => {
    startSaving(async () => {
      const res = await updateEventCfpConfigAction(event.id, draft);
      if (!res.success || !res.config) {
        toast.error(res.error || "Failed to save CFP configuration.");
        return;
      }
      const next = normalizeConfig(res.config);
      setDraft(next);
      setSaved(next);
      onConfigSaved(next);
      toast.success("Call for Speakers configuration saved.");
    });
  };

  const handleRegenerateInvite = () => {
    startRegenerating(async () => {
      const res = await regenerateCfpLateInviteTokenAction(event.id);
      if (!res.success || !res.late_invite_token) {
        toast.error(res.error || "Failed to generate invite link.");
        return;
      }
      onLateInviteTokenChanged(res.late_invite_token);
      toast.success("Generated new secret late-submission invite link.");
    });
  };

  const addTrack = () => {
    const val = newTrack.trim();
    if (!val || draft.tracks.includes(val)) return;
    setDraft((prev) => ({ ...prev, tracks: [...prev.tracks, val] }));
    setNewTrack("");
  };

  const addLevel = () => {
    const val = newLevel.trim();
    if (!val || draft.audience_levels.includes(val)) return;
    setDraft((prev) => ({ ...prev, audience_levels: [...prev.audience_levels, val] }));
    setNewLevel("");
  };

  const addFormat = () => {
    const label = newFormatLabel.trim();
    const mins = Math.max(5, Math.min(480, Number(newFormatDuration) || 45));
    if (!label) return;
    const id =
      label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .slice(0, 40) + `_${mins}`;
    setDraft((prev) => ({
      ...prev,
      formats: [...prev.formats, { id, label, duration_minutes: mins }],
    }));
    setNewFormatLabel("");
  };

  const addCustomQuestion = () => {
    const id = `cfp_q_${Date.now()}`;
    const q: CustomQuestion = {
      id,
      label: "New CFP Question",
      type: "text",
      required: false,
      section: "cfp_session",
    };
    setDraft((prev) => ({ ...prev, custom_questions: [...prev.custom_questions, q] }));
    setExpandedQuestionId(id);
  };

  const updateQuestion = (id: string, updates: Partial<CustomQuestion>) => {
    setDraft((prev) => ({
      ...prev,
      custom_questions: prev.custom_questions.map((q) => (q.id === id ? { ...q, ...updates } : q)),
    }));
  };

  const removeQuestion = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      custom_questions: prev.custom_questions.filter((q) => q.id !== id),
    }));
  };

  const duplicateQuestion = (id: string) => {
    const src = draft.custom_questions.find((q) => q.id === id);
    if (!src) return;
    const copy: CustomQuestion = { ...src, id: `cfp_q_${Date.now()}`, label: `${src.label} (Copy)` };
    setDraft((prev) => ({ ...prev, custom_questions: [...prev.custom_questions, copy] }));
  };

  const moveQuestion = (from: number, to: number) => {
    if (to < 0 || to >= draft.custom_questions.length) return;
    setDraft((prev) => {
      const next = [...prev.custom_questions];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return { ...prev, custom_questions: next };
    });
  };

  const lateInviteUrl = lateInviteToken
    ? `https://gdgjakarta.com/events/${event.id}/cfp?invite=${encodeURIComponent(lateInviteToken)}`
    : null;

  return (
    <div className="space-y-5 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold">Call for Speakers Configuration</h3>
          <p className="text-xs text-muted-foreground">
            Configure CFP window, blind review rules, public landing content, and custom questions.
          </p>
        </div>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setCopyOpen(true)}>
          <Copy className="size-3.5" />
          Clone from Another Event
        </Button>
      </div>

      {/* 1. Status, Window & Governance */}
      <Card className="border-border/60">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">CFP Window &amp; Review Governance</CardTitle>
          <CardDescription className="text-xs">
            Control submission availability, blind review PII isolation, and speaker limits.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 p-3">
              <div className="min-w-0 flex-1">
                <Label htmlFor="cfp-enabled" className="text-xs font-medium">
                  Enable CFP
                </Label>
                <p className="text-[11px] text-muted-foreground">Publish /cfp route</p>
              </div>
              <Switch
                className="shrink-0"
                id="cfp-enabled"
                checked={draft.enabled}
                onCheckedChange={(v) => setDraft((p) => ({ ...p, enabled: v }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Window Status</Label>
              <Select
                value={draft.status}
                onValueChange={(v) => setDraft((p) => ({ ...p, status: v as EventCfpConfig["status"] }))}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft (Hidden)</SelectItem>
                  <SelectItem value="open">Open</SelectItem>
                  <SelectItem value="closed">Closed</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cfp-open-at" className="text-xs">
                Opens At (Optional)
              </Label>
              <Input
                id="cfp-open-at"
                type="datetime-local"
                className="h-9 text-xs"
                value={draft.open_at ? draft.open_at.slice(0, 16) : ""}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, open_at: e.target.value ? new Date(e.target.value).toISOString() : null }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cfp-close-at" className="text-xs">
                Closes At (Optional)
              </Label>
              <Input
                id="cfp-close-at"
                type="datetime-local"
                className="h-9 text-xs"
                value={draft.close_at ? draft.close_at.slice(0, 16) : ""}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, close_at: e.target.value ? new Date(e.target.value).toISOString() : null }))
                }
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 p-3">
              <div className="min-w-0 flex-1">
                <Label htmlFor="cfp-blind-mode" className="text-xs font-medium">
                  Blind Review Mode
                </Label>
                <p className="text-[11px] text-muted-foreground">Hide speaker PII from Core Team reviewers</p>
              </div>
              <Switch
                className="shrink-0"
                id="cfp-blind-mode"
                checked={draft.blind_mode}
                onCheckedChange={(v) => setDraft((p) => ({ ...p, blind_mode: v }))}
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 p-3">
              <div className="min-w-0 flex-1">
                <Label htmlFor="cfp-co-speakers" className="text-xs font-medium">
                  Allow Co-Speakers
                </Label>
                <p className="text-[11px] text-muted-foreground">Up to 2 co-speakers per proposal</p>
              </div>
              <Switch
                className="shrink-0"
                id="cfp-co-speakers"
                checked={draft.allow_co_speakers}
                onCheckedChange={(v) => setDraft((p) => ({ ...p, allow_co_speakers: v }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cfp-max-subs" className="text-xs">
                Max Proposals per Speaker
              </Label>
              <Input
                id="cfp-max-subs"
                type="number"
                min={1}
                max={10}
                className="h-9 text-xs"
                value={draft.max_submissions_per_speaker}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    max_submissions_per_speaker: Math.max(1, Math.min(10, Number(e.target.value) || 3)),
                  }))
                }
              />
            </div>
          </div>

          {/* Secret Late-Submission Invite Link */}
          <div className="rounded-lg border border-border/60 bg-muted/20 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="size-4 text-amber-600" />
                <div>
                  <p className="text-xs font-medium">Secret Late-Submission Invite Link</p>
                  <p className="text-[11px] text-muted-foreground">
                    Allows invited speakers to submit even when CFP is closed or upcoming.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {lateInviteUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 text-xs"
                    onClick={() => {
                      void navigator.clipboard.writeText(lateInviteUrl);
                      toast.success("Copied secret invite link.");
                    }}
                  >
                    <Copy className="size-3" />
                    Copy Invite Link
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-7 gap-1 text-xs"
                  disabled={isRegenerating}
                  onClick={handleRegenerateInvite}
                >
                  {isRegenerating ? <Loader2 className="size-3 animate-spin" /> : <RefreshCw className="size-3" />}
                  {lateInviteUrl ? "Rotate Token" : "Generate Link"}
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 2. Customizable Public CFP Content */}
      <Card className="border-border/60">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Public CFP Page Content</CardTitle>
          <CardDescription className="text-xs">
            Automatically bound with event title, dates, venue, and banner — customize the CFP messaging below.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cfp-headline" className="text-xs">
                Custom Headline
              </Label>
              <Input
                id="cfp-headline"
                value={draft.headline ?? ""}
                onChange={(e) => setDraft((p) => ({ ...p, headline: e.target.value }))}
                placeholder={`Call for Speakers — ${event.title}`}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cfp-banner" className="text-xs">
                Banner Override URL (Optional)
              </Label>
              <Input
                id="cfp-banner"
                value={draft.banner_override_url ?? ""}
                onChange={(e) => setDraft((p) => ({ ...p, banner_override_url: e.target.value || null }))}
                placeholder="Defaults to event banner"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Intro Summary (Rich HTML Editor)</Label>
            <HtmlEditText
              value={draft.intro_markdown ?? ""}
              onChange={(val) => setDraft((p) => ({ ...p, intro_markdown: val }))}
              placeholder="Invite developers, engineers, and community leaders to share their work..."
              minHeight="min-h-[110px]"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Submission Guidelines (Rich HTML Editor)</Label>
            <HtmlEditText
              value={draft.guidelines_markdown ?? ""}
              onChange={(val) => setDraft((p) => ({ ...p, guidelines_markdown: val }))}
              placeholder="Describe what topics you are looking for, Code of Conduct expectations, and submission tips..."
              minHeight="min-h-[140px]"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Speaker Perks &amp; Benefits (Rich HTML Editor)</Label>
            <HtmlEditText
              value={draft.perks_markdown ?? ""}
              onChange={(val) => setDraft((p) => ({ ...p, perks_markdown: val }))}
              placeholder="List speaker passes, swag, certificates, and community benefits..."
              minHeight="min-h-[120px]"
            />
          </div>
        </CardContent>
      </Card>

      {/* 3. Public Showcase & Community Voting */}
      <Card className="border-border/60">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Public Showcase &amp; Community Voting</CardTitle>
          <CardDescription className="text-xs">
            Configure the public community voting showcase window, blind-tally visibility, and anonymous member
            feedback.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 p-3">
              <div>
                <Label htmlFor="cfp-voting-enabled" className="font-medium text-xs">
                  Enable Public Voting Showcase
                </Label>
                <p className="text-[11px] text-muted-foreground">Publish /cfp/vote route</p>
              </div>
              <Switch
                id="cfp-voting-enabled"
                checked={publicVoting.enabled}
                onCheckedChange={(v) => updatePublicVoting({ enabled: v })}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cfp-voting-status" className="text-xs">
                Voting Status
              </Label>
              <Select
                value={publicVoting.status}
                onValueChange={(v) => updatePublicVoting({ status: v as EventCfpPublicVotingConfig["status"] })}
              >
                <SelectTrigger id="cfp-voting-status" className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft (Hidden)</SelectItem>
                  <SelectItem value="open">Open</SelectItem>
                  <SelectItem value="closed">Closed</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cfp-voting-open-at" className="text-xs">
                Voting Opens At (Optional)
              </Label>
              <Input
                id="cfp-voting-open-at"
                type="datetime-local"
                className="h-9 text-xs"
                value={toLocalDateTimeInput(publicVoting.open_at)}
                onChange={(e) => {
                  const { iso, millis } = fromLocalDateTimeInput(e.target.value);
                  updatePublicVoting({ open_at: iso, open_at_millis: millis });
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cfp-voting-close-at" className="text-xs">
                Voting Closes At (Optional)
              </Label>
              <Input
                id="cfp-voting-close-at"
                type="datetime-local"
                className="h-9 text-xs"
                value={toLocalDateTimeInput(publicVoting.close_at)}
                onChange={(e) => {
                  const { iso, millis } = fromLocalDateTimeInput(e.target.value);
                  updatePublicVoting({ close_at: iso, close_at_millis: millis });
                }}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 p-3">
              <div>
                <Label htmlFor="cfp-voting-live-counts" className="font-medium text-xs">
                  Show Live Vote Counts
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  When off, vote counts remain hidden publicly until voting closes; organizers always see live counts
                </p>
              </div>
              <Switch
                id="cfp-voting-live-counts"
                checked={publicVoting.show_live_vote_counts}
                onCheckedChange={(v) => updatePublicVoting({ show_live_vote_counts: v })}
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 p-3">
              <div>
                <Label htmlFor="cfp-voting-comments" className="font-medium text-xs">
                  Allow Material Feedback Comments
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Authenticated members can post anonymous feedback as Community Member
                </p>
              </div>
              <Switch
                id="cfp-voting-comments"
                checked={publicVoting.allow_comments}
                onCheckedChange={(v) => updatePublicVoting({ allow_comments: v })}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cfp-voting-headline" className="text-xs">
              Custom Voting Headline
            </Label>
            <Input
              id="cfp-voting-headline"
              maxLength={200}
              value={publicVoting.headline ?? ""}
              onChange={(e) => updatePublicVoting({ headline: e.target.value })}
              placeholder={`Community Proposal Voting — ${event.title}`}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cfp-voting-intro" className="text-xs">
              Voting Intro Text
            </Label>
            <Textarea
              id="cfp-voting-intro"
              maxLength={1500}
              value={publicVoting.intro_text ?? ""}
              onChange={(e) => updatePublicVoting({ intro_text: e.target.value })}
              placeholder="Explain how community voting works and invite members to vote for their favorite session proposal..."
              className="min-h-24 text-sm"
            />
            <p className="text-right text-[11px] text-muted-foreground">
              {(publicVoting.intro_text ?? "").length}/1500 characters
            </p>
          </div>

          <p className="rounded-lg border border-border/60 bg-muted/20 px-3.5 py-2.5 text-muted-foreground text-xs">
            Select which proposals appear on{" "}
            <span className="font-mono text-foreground">/events/{event.id}/cfp/vote</span> from the{" "}
            <span className="font-medium text-foreground">Submissions</span> subtab.
            {!draft.enabled && publicVoting.enabled && (
              <span className="ml-1 font-medium text-amber-700 dark:text-amber-300">
                Note: Enable CFP above so the public voting page becomes accessible.
              </span>
            )}
          </p>
        </CardContent>
      </Card>

      {/* 4. Tracks, Formats & Audience Levels */}
      <Card className="border-border/60">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Tracks, Formats &amp; Audience Levels</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label className="text-xs">Topic Tracks</Label>
            <div className="flex flex-wrap gap-1.5">
              {draft.tracks.map((track) => (
                <Badge key={track} variant="secondary" className="gap-1 pr-1">
                  {track}
                  <button
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, tracks: p.tracks.filter((t) => t !== track) }))}
                    className="rounded-full p-0.5 hover:bg-muted"
                    aria-label={`Remove ${track}`}
                  >
                    <X className="size-3" />
                  </button>
                </Badge>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                value={newTrack}
                onChange={(e) => setNewTrack(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addTrack())}
                placeholder="Add track (e.g. Cloud, Android, AI / ML)..."
                className="h-8 max-w-xs text-xs"
              />
              <Button type="button" size="sm" variant="outline" className="h-8 gap-1 text-xs" onClick={addTrack}>
                <Plus className="size-3.5" /> Add
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs">Session Formats</Label>
            <div className="space-y-1.5">
              {draft.formats.map((fmt) => (
                <div
                  key={fmt.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-2 text-xs"
                >
                  <span className="min-w-0 break-words">
                    <strong>{fmt.label}</strong> ({fmt.duration_minutes} mins)
                  </span>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-6 shrink-0 text-muted-foreground hover:text-destructive"
                    onClick={() => setDraft((p) => ({ ...p, formats: p.formats.filter((f) => f.id !== fmt.id) }))}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Input
                value={newFormatLabel}
                onChange={(e) => setNewFormatLabel(e.target.value)}
                placeholder="Format label (e.g. Lightning Talk)"
                className="h-8 max-w-xs text-xs"
              />
              <Input
                type="number"
                value={newFormatDuration}
                onChange={(e) => setNewFormatDuration(e.target.value)}
                className="h-8 w-24 text-xs"
                min={5}
                max={480}
              />
              <Button type="button" size="sm" variant="outline" className="h-8 gap-1 text-xs" onClick={addFormat}>
                <Plus className="size-3.5" /> Add Format
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs">Audience Levels</Label>
            <div className="flex flex-wrap gap-1.5">
              {draft.audience_levels.map((lvl) => (
                <Badge key={lvl} variant="outline" className="gap-1 pr-1">
                  {lvl}
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({ ...p, audience_levels: p.audience_levels.filter((l) => l !== lvl) }))
                    }
                    className="rounded-full p-0.5 hover:bg-muted"
                    aria-label={`Remove ${lvl}`}
                  >
                    <X className="size-3" />
                  </button>
                </Badge>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                value={newLevel}
                onChange={(e) => setNewLevel(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addLevel())}
                placeholder="Add level..."
                className="h-8 max-w-xs text-xs"
              />
              <Button type="button" size="sm" variant="outline" className="h-8 gap-1 text-xs" onClick={addLevel}>
                <Plus className="size-3.5" /> Add
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 5. Custom CFP Questions (Drag-and-Drop Reusing SortableQuestionCard) */}
      <Card className="border-border/60">
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-sm">Custom CFP Questions</CardTitle>
            <CardDescription className="text-xs">
              Drag to reorder extra questions shown in Step 3 of the speaker submission form.
            </CardDescription>
          </div>
          <Button type="button" size="sm" variant="outline" className="gap-1 text-xs" onClick={addCustomQuestion}>
            <Plus className="size-3.5" /> Add Question
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {draft.custom_questions.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              No custom questions yet. Add optional questions like &ldquo;First-time speaker?&rdquo; or &ldquo;Travel
              support needed?&rdquo;.
            </p>
          ) : (
            <DragDropProvider
              onDragEnd={(evt) => {
                setDraft((prev) => ({
                  ...prev,
                  custom_questions: move(prev.custom_questions, evt),
                }));
              }}
            >
              <div className="space-y-2.5">
                {draft.custom_questions.map((q, idx) => (
                  <SortableQuestionCard
                    key={q.id}
                    question={q}
                    index={idx}
                    totalQuestions={draft.custom_questions.length}
                    eventName={event.title}
                    availableSections={CFP_QUESTION_SECTIONS}
                    isExpanded={expandedQuestionId === q.id}
                    onToggleExpand={() => setExpandedQuestionId((cur) => (cur === q.id ? null : q.id))}
                    onUpdate={updateQuestion}
                    onRemove={removeQuestion}
                    onDuplicate={duplicateQuestion}
                    onMoveUp={(i) => moveQuestion(i, i - 1)}
                    onMoveDown={(i) => moveQuestion(i, i + 1)}
                  />
                ))}
              </div>
            </DragDropProvider>
          )}
        </CardContent>
      </Card>

      <FloatingSaveBar
        isDirty={isDirty}
        isSaving={isSaving}
        onSave={handleSave}
        onDiscard={() => setDraft(saved)}
        saveLabel="Save CFP Config"
      />

      <CfpCopyConfigDialog
        open={copyOpen}
        onOpenChange={setCopyOpen}
        targetEventId={String(event.id)}
        onCloned={(cloned) => {
          const next = normalizeConfig(cloned);
          setDraft(next);
          setSaved(next);
          onConfigSaved(next);
        }}
      />
    </div>
  );
}
