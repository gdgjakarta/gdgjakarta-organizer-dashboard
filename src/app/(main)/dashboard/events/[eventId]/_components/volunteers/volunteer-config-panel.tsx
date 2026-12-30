"use client";

import { useEffect, useMemo, useState, useTransition } from "react";

import { move } from "@dnd-kit/helpers";
import { DragDropProvider } from "@dnd-kit/react";
import {
  Ban,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  Mail,
  MessageCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { FloatingSaveBar } from "@/app/(main)/dashboard/_components/floating-save-bar";
import { HtmlEditText } from "@/components/html-edit-text";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { CustomQuestion } from "@/lib/firestore/types";
import { DEFAULT_VOLUNTEER_CUSTOM_QUESTIONS, DEFAULT_VOLUNTEER_ROLES } from "@/lib/volunteers/defaults";
import type {
  EventVolunteerConfig,
  EventVolunteerPrivateConfig,
  VolunteerRoleOption,
  VolunteerSocialPlatform,
} from "@/lib/volunteers/types";
import { SOCIAL_PLATFORM_LABELS } from "@/lib/volunteers/validation";
import {
  regenerateVolunteerLateInviteTokenAction,
  revokeVolunteerLateInviteTokenAction,
  saveOrganizerVolunteerConfigAction,
} from "@/server/volunteer-actions";

import { SortableQuestionCard } from "../sortable-question-card";

const VOLUNTEER_QUESTION_SECTIONS = [
  { id: "Community Background", title: "Community Background" },
  { id: "Volunteering Experience", title: "Volunteering Experience" },
  { id: "Additional Details", title: "Additional Details" },
];

interface VolunteerConfigPanelProps {
  eventId: string;
  eventTitle: string;
  publicConfig: EventVolunteerConfig;
  privateConfig: EventVolunteerPrivateConfig;
  onConfigSaved: (nextPublic: EventVolunteerConfig, nextPrivate: EventVolunteerPrivateConfig) => void;
  onPrivateTokenChanged: (nextToken: string | null) => void;
}

export function VolunteerConfigPanel({
  eventId,
  eventTitle,
  publicConfig,
  privateConfig,
  onConfigSaved,
  onPrivateTokenChanged,
}: VolunteerConfigPanelProps) {
  const [publicDraft, setPublicDraft] = useState<EventVolunteerConfig>(publicConfig);
  const [savedPublic, setSavedPublic] = useState<EventVolunteerConfig>(publicConfig);

  const [privateDraft, setPrivateDraft] = useState<EventVolunteerPrivateConfig>(privateConfig);
  const [savedPrivate, setSavedPrivate] = useState<EventVolunteerPrivateConfig>(privateConfig);

  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleDesc, setNewRoleDesc] = useState("");
  const [newRoleQuota, setNewRoleQuota] = useState("");
  const [expandedQuestionId, setExpandedQuestionId] = useState<string | null>(null);

  const [isSaving, startSaving] = useTransition();
  const [isRegenerating, startRegenerating] = useTransition();
  const [isRevoking, startRevoking] = useTransition();

  useEffect(() => {
    setPublicDraft(publicConfig);
    setSavedPublic(publicConfig);
  }, [publicConfig]);

  useEffect(() => {
    setPrivateDraft(privateConfig);
    setSavedPrivate(privateConfig);
  }, [privateConfig]);

  const isDirty = useMemo(() => {
    return (
      JSON.stringify(publicDraft) !== JSON.stringify(savedPublic) ||
      JSON.stringify({
        whatsapp_group_link: privateDraft.whatsapp_group_link,
        role_whatsapp_links: privateDraft.role_whatsapp_links ?? {},
        reply_contact_email: privateDraft.reply_contact_email,
      }) !==
        JSON.stringify({
          whatsapp_group_link: savedPrivate.whatsapp_group_link,
          role_whatsapp_links: savedPrivate.role_whatsapp_links ?? {},
          reply_contact_email: savedPrivate.reply_contact_email,
        })
    );
  }, [publicDraft, savedPublic, privateDraft, savedPrivate]);

  const handleSave = () => {
    startSaving(async () => {
      const res = await saveOrganizerVolunteerConfigAction(
        eventId,
        {
          enabled: publicDraft.enabled,
          status: publicDraft.status,
          open_at: publicDraft.open_at ?? null,
          close_at: publicDraft.close_at ?? null,
          close_at_millis: publicDraft.close_at_millis ?? null,
          headline: publicDraft.headline ?? "",
          intro_markdown: publicDraft.intro_markdown ?? "",
          guidelines_markdown: publicDraft.guidelines_markdown ?? "",
          perks_markdown: publicDraft.perks_markdown ?? "",
          roles: publicDraft.roles,
          custom_questions: publicDraft.custom_questions,
          portfolio_required_role_ids: publicDraft.portfolio_required_role_ids ?? [],
          required_social_platforms: publicDraft.required_social_platforms ?? [],
          role_required_social_platforms: publicDraft.role_required_social_platforms ?? {},
        },
        {
          whatsapp_group_link: privateDraft.whatsapp_group_link,
          role_whatsapp_links: privateDraft.role_whatsapp_links ?? {},
          reply_contact_email: privateDraft.reply_contact_email,
        },
      );

      if (!res.success) {
        toast.error(res.error || "Failed to save volunteer configuration.");
        return;
      }

      setSavedPublic(publicDraft);
      setSavedPrivate(privateDraft);
      onConfigSaved(publicDraft, privateDraft);
      toast.success("Volunteer configuration saved.");
    });
  };

  const handleRegenerateInvite = () => {
    startRegenerating(async () => {
      const res = await regenerateVolunteerLateInviteTokenAction(eventId);
      if (!res.success || !res.late_invite_token) {
        toast.error(res.error || "Failed to generate invite link.");
        return;
      }
      onPrivateTokenChanged(res.late_invite_token);
      toast.success(
        privateDraft.late_invite_token
          ? "Rotated token. The previous invite link no longer works."
          : "Generated secret late-submission invite link.",
      );
    });
  };

  const handleRevokeInvite = () => {
    startRevoking(async () => {
      const res = await revokeVolunteerLateInviteTokenAction(eventId);
      if (!res.success) {
        toast.error(res.error || "Failed to revoke invite link.");
        return;
      }
      onPrivateTokenChanged(null);
      toast.success("Secret volunteer invite link revoked.");
    });
  };

  const addRole = () => {
    const name = newRoleName.trim();
    if (!name) return;
    const baseId = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48);
    const id = publicDraft.roles.some((r) => r.id === baseId) ? `${baseId}_${Date.now().toString().slice(-4)}` : baseId;
    const parsedQuota = newRoleQuota.trim() ? Math.max(1, Math.min(500, Number(newRoleQuota) || 1)) : null;

    const newRole: VolunteerRoleOption = {
      id: id || `role_${Date.now()}`,
      name,
      description: newRoleDesc.trim(),
      quota: parsedQuota,
    };
    setPublicDraft((prev) => ({ ...prev, roles: [...prev.roles, newRole] }));
    setNewRoleName("");
    setNewRoleDesc("");
    setNewRoleQuota("");
  };

  const updateRole = (roleId: string, patch: Partial<VolunteerRoleOption>) => {
    setPublicDraft((prev) => ({
      ...prev,
      roles: prev.roles.map((r) => (r.id === roleId ? { ...r, ...patch } : r)),
    }));
  };

  const removeRole = (roleId: string) => {
    if (publicDraft.roles.length <= 1) {
      toast.error("At least one volunteer role is required.");
      return;
    }
    setPublicDraft((prev) => ({
      ...prev,
      roles: prev.roles.filter((r) => r.id !== roleId),
    }));
  };

  const updateRoleWhatsApp = (roleId: string, link: string) => {
    setPrivateDraft((prev) => ({
      ...prev,
      role_whatsapp_links: {
        ...(prev.role_whatsapp_links ?? {}),
        [roleId]: link,
      },
    }));
  };

  const addCustomQuestion = () => {
    const id = `vq_${Date.now()}`;
    const q: CustomQuestion = {
      id,
      label: "New Volunteer Question",
      type: "text",
      required: false,
      section: "Additional Details",
    };
    setPublicDraft((prev) => ({ ...prev, custom_questions: [...prev.custom_questions, q] }));
    setExpandedQuestionId(id);
  };

  const togglePortfolioRequiredRole = (roleId: string) => {
    setPublicDraft((prev) => {
      const current = prev.portfolio_required_role_ids ?? [];
      const next = current.includes(roleId) ? current.filter((id) => id !== roleId) : [...current, roleId];
      return { ...prev, portfolio_required_role_ids: next };
    });
  };

  const toggleQuestionRequiredRole = (questionId: string, roleId: string) => {
    setPublicDraft((prev) => ({
      ...prev,
      custom_questions: prev.custom_questions.map((q) => {
        if (q.id !== questionId) return q;
        const current = q.required_for_role_ids ?? [];
        const next = current.includes(roleId) ? current.filter((id) => id !== roleId) : [...current, roleId];
        return { ...q, required_for_role_ids: next };
      }),
    }));
  };

  const toggleGlobalSocialPlatform = (platform: VolunteerSocialPlatform) => {
    setPublicDraft((prev) => {
      const current = prev.required_social_platforms ?? [];
      const next = current.includes(platform) ? current.filter((p) => p !== platform) : [...current, platform];
      return { ...prev, required_social_platforms: next };
    });
  };

  const toggleRoleSocialPlatform = (roleId: string, platform: VolunteerSocialPlatform) => {
    setPublicDraft((prev) => {
      const map = { ...(prev.role_required_social_platforms ?? {}) };
      const current = map[roleId] ?? [];
      const next = current.includes(platform) ? current.filter((p) => p !== platform) : [...current, platform];
      if (next.length === 0) {
        delete map[roleId];
      } else {
        map[roleId] = next;
      }
      return { ...prev, role_required_social_platforms: map };
    });
  };

  const loadDefaultQuestions = () => {
    setPublicDraft((prev) => ({
      ...prev,
      custom_questions: DEFAULT_VOLUNTEER_CUSTOM_QUESTIONS.map((q) => ({
        ...q,
        options: q.options ? [...q.options] : undefined,
      })),
    }));
    toast.success("Loaded GDG Jakarta default volunteer questions. Click Save to persist.");
  };

  const updateQuestion = (id: string, updates: Partial<CustomQuestion>) => {
    setPublicDraft((prev) => ({
      ...prev,
      custom_questions: prev.custom_questions.map((q) => (q.id === id ? { ...q, ...updates } : q)),
    }));
  };

  const removeQuestion = (id: string) => {
    setPublicDraft((prev) => ({
      ...prev,
      custom_questions: prev.custom_questions.filter((q) => q.id !== id),
    }));
  };

  const duplicateQuestion = (id: string) => {
    const src = publicDraft.custom_questions.find((q) => q.id === id);
    if (!src) return;
    const copy: CustomQuestion = { ...src, id: `vq_${Date.now()}`, label: `${src.label} (Copy)` };
    setPublicDraft((prev) => ({ ...prev, custom_questions: [...prev.custom_questions, copy] }));
  };

  const moveQuestion = (from: number, to: number) => {
    if (to < 0 || to >= publicDraft.custom_questions.length) return;
    setPublicDraft((prev) => {
      const next = [...prev.custom_questions];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return { ...prev, custom_questions: next };
    });
  };

  const lateInviteUrl = privateDraft.late_invite_token
    ? `https://gdgjakarta.com/events/${eventId}/volunteer?invite=${encodeURIComponent(privateDraft.late_invite_token)}`
    : null;
  const inviteBusy = isRegenerating || isRevoking;

  return (
    <div className="space-y-5 pb-24">
      {/* 1. Recruitment Window & Secret Invite */}
      <Card className="border-border/60">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Recruitment Window &amp; Access</CardTitle>
          <CardDescription className="text-xs">
            Control when applicants can submit or edit their volunteer applications on{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-[11px]">/events/{eventId}/volunteer</code>.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 p-3">
              <div className="min-w-0 flex-1">
                <Label htmlFor="vol-enabled" className="text-xs font-medium">
                  Enable Volunteers
                </Label>
                <p className="text-[11px] text-muted-foreground">Publish public route</p>
              </div>
              <Switch
                className="shrink-0"
                id="vol-enabled"
                checked={publicDraft.enabled}
                onCheckedChange={(v) => setPublicDraft((p) => ({ ...p, enabled: v }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Window Status</Label>
              <Select
                value={publicDraft.status}
                onValueChange={(v) => setPublicDraft((p) => ({ ...p, status: v as EventVolunteerConfig["status"] }))}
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
              <Label htmlFor="vol-open-at" className="text-xs">
                Opens At (Optional)
              </Label>
              <Input
                id="vol-open-at"
                type="datetime-local"
                className="h-9 text-xs"
                value={publicDraft.open_at ? publicDraft.open_at.slice(0, 16) : ""}
                onChange={(e) =>
                  setPublicDraft((p) => ({
                    ...p,
                    open_at: e.target.value ? new Date(e.target.value).toISOString() : null,
                  }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="vol-close-at" className="text-xs">
                Closes At (Optional)
              </Label>
              <Input
                id="vol-close-at"
                type="datetime-local"
                className="h-9 text-xs"
                value={publicDraft.close_at ? publicDraft.close_at.slice(0, 16) : ""}
                onChange={(e) =>
                  setPublicDraft((p) => ({
                    ...p,
                    close_at: e.target.value ? new Date(e.target.value).toISOString() : null,
                    close_at_millis: e.target.value ? new Date(e.target.value).getTime() : null,
                  }))
                }
              />
            </div>
          </div>

          {/* Secret Late-Submission Invite Link */}
          <div className="rounded-lg border border-border/60 bg-muted/20 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="size-4 text-amber-600" aria-hidden="true" />
                <div>
                  <p className="text-xs font-medium">Secret Late-Submission Invite Link</p>
                  <p className="text-[11px] text-muted-foreground">
                    Allows invited volunteers to apply even when recruitment is upcoming or closed.
                  </p>
                </div>
              </div>

              {lateInviteUrl ? (
                <TooltipProvider>
                  <div className="flex items-center gap-1.5">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="outline"
                          className="size-7"
                          aria-label="Copy Invite Link"
                          onClick={() => {
                            void navigator.clipboard.writeText(lateInviteUrl);
                            toast.success("Copied secret volunteer invite link.");
                          }}
                        >
                          <Copy className="size-3.5" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Copy Invite Link</TooltipContent>
                    </Tooltip>

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="outline"
                          className="size-7"
                          aria-label="Open Link in New Tab"
                          asChild
                        >
                          <a href={lateInviteUrl} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="size-3.5" />
                          </a>
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Open Link in New Tab</TooltipContent>
                    </Tooltip>

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="secondary"
                          className="size-7"
                          aria-label="Rotate Token"
                          disabled={inviteBusy}
                          onClick={handleRegenerateInvite}
                        >
                          {isRegenerating ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="size-3.5" />
                          )}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Rotate Token</TooltipContent>
                    </Tooltip>

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          className="size-7 text-destructive hover:text-destructive"
                          aria-label="Revoke Link"
                          disabled={inviteBusy}
                          onClick={handleRevokeInvite}
                        >
                          {isRevoking ? <Loader2 className="size-3.5 animate-spin" /> : <Ban className="size-3.5" />}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Revoke Link</TooltipContent>
                    </Tooltip>
                  </div>
                </TooltipProvider>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-7 gap-1 text-xs"
                  disabled={inviteBusy}
                  onClick={handleRegenerateInvite}
                >
                  {isRegenerating ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                  Generate Invite Link
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 2. Private Onboarding Links & Email Templates Shortcut */}
      <Card className="border-border/60">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <div>
            <CardTitle className="flex items-center gap-1.5 text-sm">
              <MessageCircle className="size-4 text-emerald-600" />
              WhatsApp Onboarding &amp; Email Settings
            </CardTitle>
            <CardDescription className="text-xs">
              Stored privately in{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-[11px]">event_volunteer_private</code> and injected
              only into approved volunteer emails.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs"
            onClick={() => window.dispatchEvent(new CustomEvent("gdg:switch-tab", { detail: "emails" }))}
          >
            <Mail className="size-3.5" />
            Customize Email Templates
          </Button>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="vol-wa-link" className="text-xs">
              Event-Wide WhatsApp Group Link *
            </Label>
            <Input
              id="vol-wa-link"
              type="url"
              placeholder="https://chat.whatsapp.com/..."
              className="h-9 text-xs"
              value={privateDraft.whatsapp_group_link}
              onChange={(e) => setPrivateDraft((p) => ({ ...p, whatsapp_group_link: e.target.value }))}
            />
            <p className="text-[11px] text-muted-foreground">
              Required before sending approval emails unless every approved role has a per-role WhatsApp link below.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="vol-reply-email" className="text-xs">
              Reply Contact Email
            </Label>
            <Input
              id="vol-reply-email"
              type="email"
              placeholder="info@gdgjakarta.org"
              className="h-9 text-xs"
              value={privateDraft.reply_contact_email}
              onChange={(e) => setPrivateDraft((p) => ({ ...p, reply_contact_email: e.target.value }))}
            />
            <p className="text-[11px] text-muted-foreground">
              Populates <code className="rounded bg-muted px-1 py-0.5 text-[11px]">[[ReplyContactEmail]]</code> in
              volunteer emails.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* 3. Volunteer Roles & Quotas */}
      <Card className="border-border/60">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <div>
            <CardTitle className="text-sm">Volunteer Roles &amp; Quotas</CardTitle>
            <CardDescription className="text-xs">
              Define the crew roles applicants can choose from, target headcounts, and optional per-role WhatsApp links.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs"
            onClick={() => {
              setPublicDraft((p) => ({
                ...p,
                roles: DEFAULT_VOLUNTEER_ROLES.map((r) => ({ ...r })),
              }));
              toast.success("Loaded GDG Jakarta default volunteer roles. Click Save to persist.");
            }}
          >
            <RotateCcw className="size-3.5" />
            Load Default Roles
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2.5">
            {publicDraft.roles.map((role) => (
              <div
                key={role.id}
                className="grid gap-2.5 rounded-lg border border-border/60 bg-muted/15 p-3 sm:grid-cols-12"
              >
                <div className="space-y-1 sm:col-span-4">
                  <Label className="text-[11px] text-muted-foreground">Role Name</Label>
                  <Input
                    value={role.name}
                    onChange={(e) => updateRole(role.id, { name: e.target.value })}
                    className="h-8 text-xs"
                    placeholder="Role name"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-[11px] text-muted-foreground">Target Quota</Label>
                  <Input
                    type="number"
                    min={1}
                    max={500}
                    placeholder="Unlimited"
                    value={role.quota ?? ""}
                    onChange={(e) => {
                      const val = e.target.value.trim();
                      updateRole(role.id, {
                        quota: val ? Math.max(1, Math.min(500, Number(val) || 1)) : null,
                      });
                    }}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1 sm:col-span-5">
                  <Label className="text-[11px] text-muted-foreground">Role-Specific WhatsApp Link (Optional)</Label>
                  <Input
                    type="url"
                    placeholder="Inherits event-wide link if empty"
                    value={privateDraft.role_whatsapp_links?.[role.id] ?? ""}
                    onChange={(e) => updateRoleWhatsApp(role.id, e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="flex items-end justify-end sm:col-span-1">
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    className="size-8 text-destructive hover:text-destructive"
                    onClick={() => removeRole(role.id)}
                    aria-label={`Remove ${role.name}`}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
                <div className="space-y-1 sm:col-span-12">
                  <Input
                    value={role.description ?? ""}
                    onChange={(e) => updateRole(role.id, { description: e.target.value })}
                    className="h-8 text-xs"
                    placeholder="Short role description shown to applicants..."
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-2 rounded-lg border border-dashed border-border p-3 sm:grid-cols-12">
            <Input
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value)}
              placeholder="New role name (e.g. Registration Desk)"
              className="h-8 text-xs sm:col-span-4"
            />
            <Input
              value={newRoleDesc}
              onChange={(e) => setNewRoleDesc(e.target.value)}
              placeholder="Brief responsibilities..."
              className="h-8 text-xs sm:col-span-5"
            />
            <Input
              type="number"
              min={1}
              max={500}
              value={newRoleQuota}
              onChange={(e) => setNewRoleQuota(e.target.value)}
              placeholder="Quota"
              className="h-8 text-xs sm:col-span-1"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1 text-xs sm:col-span-2"
              onClick={addRole}
            >
              <Plus className="size-3.5" />
              Add Role
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 4. Public Landing Content (Rich Text / HTML) */}
      <Card className="border-border/60">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Public Volunteer Page Content</CardTitle>
          <CardDescription className="text-xs">
            Rich text / HTML copy displayed on the public Call for Volunteers page for {eventTitle}.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="vol-headline" className="text-xs">
              Headline
            </Label>
            <Input
              id="vol-headline"
              value={publicDraft.headline ?? ""}
              onChange={(e) => setPublicDraft((p) => ({ ...p, headline: e.target.value }))}
              placeholder={`Call for Volunteers for ${eventTitle}`}
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Intro</Label>
              <HtmlEditText
                value={publicDraft.intro_markdown ?? ""}
                onChange={(val) => setPublicDraft((p) => ({ ...p, intro_markdown: val }))}
                placeholder="Introduce the volunteer opportunity for this event..."
                minHeight="min-h-[110px]"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Guidelines &amp; Expectations</Label>
              <HtmlEditText
                value={publicDraft.guidelines_markdown ?? ""}
                onChange={(val) => setPublicDraft((p) => ({ ...p, guidelines_markdown: val }))}
                placeholder="List volunteer expectations, briefing schedule, and Code of Conduct..."
                minHeight="min-h-[110px]"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Volunteer Perks</Label>
              <HtmlEditText
                value={publicDraft.perks_markdown ?? ""}
                onChange={(val) => setPublicDraft((p) => ({ ...p, perks_markdown: val }))}
                placeholder="Highlight volunteer perks (certificate, crew t-shirt, meals, networking)..."
                minHeight="min-h-[110px]"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 5. Custom Questions Builder */}
      <Card className="border-border/60">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <div>
            <CardTitle className="text-sm">Custom Volunteer Questions</CardTitle>
            <CardDescription className="text-xs">
              Drag to reorder extra questions shown in the volunteer application form.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5 text-xs"
              onClick={loadDefaultQuestions}
            >
              <Sparkles className="size-3.5" />
              Load GDG Jakarta Defaults
            </Button>
            <Button type="button" size="sm" variant="outline" className="gap-1 text-xs" onClick={addCustomQuestion}>
              <Plus className="size-3.5" />
              Add Question
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-3 rounded-lg border border-border/60 bg-muted/20 p-3">
            <div>
              <p className="font-medium text-xs">Required Social Media Platforms</p>
              <p className="text-[11px] text-muted-foreground">
                Require specific social links for all applicants or only when certain roles are chosen.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-muted-foreground">All Applicants (Global)</p>
              <div className="flex flex-wrap gap-1.5">
                {(["linkedin", "instagram", "x", "github", "website"] as VolunteerSocialPlatform[]).map((platform) => {
                  const selected = (publicDraft.required_social_platforms ?? []).includes(platform);
                  return (
                    <Button
                      key={platform}
                      type="button"
                      size="sm"
                      variant={selected ? "default" : "outline"}
                      className="h-6 px-2 text-[11px]"
                      onClick={() => toggleGlobalSocialPlatform(platform)}
                    >
                      {SOCIAL_PLATFORM_LABELS[platform]}
                    </Button>
                  );
                })}
              </div>
            </div>
            {publicDraft.roles.length > 0 && (
              <div className="space-y-2 border-t border-border/50 pt-2">
                <p className="text-[11px] font-medium text-muted-foreground">Per-Role Requirements</p>
                <div className="space-y-1.5">
                  {publicDraft.roles.map((role) => {
                    const rolePlatforms = publicDraft.role_required_social_platforms?.[role.id] ?? [];
                    return (
                      <div key={role.id} className="flex flex-wrap items-center gap-1.5">
                        <span className="w-full text-[11px] font-medium text-foreground sm:w-auto sm:min-w-[160px]">
                          {role.name}:
                        </span>
                        {(["linkedin", "instagram", "x", "github", "website"] as VolunteerSocialPlatform[]).map(
                          (platform) => {
                            const selected = rolePlatforms.includes(platform);
                            return (
                              <Button
                                key={platform}
                                type="button"
                                size="sm"
                                variant={selected ? "default" : "outline"}
                                className="h-5 px-2 text-[10px]"
                                onClick={() => toggleRoleSocialPlatform(role.id, platform)}
                              >
                                {SOCIAL_PLATFORM_LABELS[platform]}
                              </Button>
                            );
                          },
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {publicDraft.roles.length > 0 && (
            <div className="space-y-2 rounded-lg border border-border/60 bg-muted/20 p-3">
              <div>
                <p className="font-medium text-xs">Require Portfolio / Past Stories for Specific Roles</p>
                <p className="text-[11px] text-muted-foreground">
                  Applicants choosing any selected role (primary or secondary) must fill out the Portfolio field.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {publicDraft.roles.map((role) => {
                  const selected = (publicDraft.portfolio_required_role_ids ?? []).includes(role.id);
                  return (
                    <Button
                      key={role.id}
                      type="button"
                      size="sm"
                      variant={selected ? "default" : "outline"}
                      className="h-6 px-2 text-[11px]"
                      onClick={() => togglePortfolioRequiredRole(role.id)}
                    >
                      {role.name}
                    </Button>
                  );
                })}
              </div>
            </div>
          )}

          {publicDraft.custom_questions.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              No custom questions yet. Click &ldquo;Load GDG Jakarta Defaults&rdquo; or &ldquo;Add Question&rdquo;.
            </p>
          ) : (
            <DragDropProvider
              onDragEnd={(evt) => {
                setPublicDraft((prev) => ({
                  ...prev,
                  custom_questions: move(prev.custom_questions, evt),
                }));
              }}
            >
              <div className="space-y-2.5">
                {publicDraft.custom_questions.map((q, idx) => (
                  <div key={q.id} className="space-y-1.5">
                    <SortableQuestionCard
                      question={q}
                      index={idx}
                      totalQuestions={publicDraft.custom_questions.length}
                      eventName={eventTitle}
                      availableSections={VOLUNTEER_QUESTION_SECTIONS}
                      isExpanded={expandedQuestionId === q.id}
                      onToggleExpand={() => setExpandedQuestionId((cur) => (cur === q.id ? null : q.id))}
                      onUpdate={updateQuestion}
                      onRemove={removeQuestion}
                      onDuplicate={duplicateQuestion}
                      onMoveUp={(i) => moveQuestion(i, i - 1)}
                      onMoveDown={(i) => moveQuestion(i, i + 1)}
                    />
                    {!q.required &&
                      publicDraft.roles.length > 0 &&
                      (expandedQuestionId === q.id || (q.required_for_role_ids?.length ?? 0) > 0) && (
                        <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-border/50 bg-muted/15 px-3 py-2">
                          <span className="text-[11px] text-muted-foreground">Required only for roles:</span>
                          {publicDraft.roles.map((role) => {
                            const active = (q.required_for_role_ids ?? []).includes(role.id);
                            return (
                              <Button
                                key={role.id}
                                type="button"
                                size="sm"
                                variant={active ? "default" : "outline"}
                                className="h-5 px-2 text-[10px]"
                                onClick={() => toggleQuestionRequiredRole(q.id, role.id)}
                              >
                                {role.name}
                              </Button>
                            );
                          })}
                        </div>
                      )}
                  </div>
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
        onDiscard={() => {
          setPublicDraft(savedPublic);
          setPrivateDraft(savedPrivate);
          toast.info("Unsaved volunteer configuration discarded.");
        }}
        saveLabel="Save Volunteer Config"
      />
    </div>
  );
}
