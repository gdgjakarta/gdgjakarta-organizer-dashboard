"use client";

import { useEffect, useState, useTransition } from "react";

import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  Mail,
  Send,
  Sparkles,
  UserCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { AccessibilityDetailBlock } from "@/components/accessibility-badge";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import type {
  EventVolunteerPrivateConfig,
  VolunteerApplicationStatus,
  VolunteerJoinedApplication,
  VolunteerRoleOption,
  VolunteerSocialPlatform,
} from "@/lib/volunteers/types";
import {
  normalizeSocialHref,
  parseVolunteerSocialLinks,
  resolveVolunteerWhatsAppLink,
} from "@/lib/volunteers/validation";
import { updateVolunteerCurationAction } from "@/server/volunteer-actions";
import { analyzeVolunteerApplicationAiAction } from "@/server/volunteer-ai-actions";

interface VolunteerApplicantSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: string;
  roles: VolunteerRoleOption[];
  privateConfig: EventVolunteerPrivateConfig;
  application: VolunteerJoinedApplication | null;
  onUpdated: () => void;
  onOpenConfig: () => void;
}

const SOCIAL_LABELS: Record<VolunteerSocialPlatform, string> = {
  linkedin: "LinkedIn",
  instagram: "Instagram",
  x: "X",
  github: "GitHub",
  website: "Website",
  other: "Social",
};

function SheetSocialIcon({ platform }: { platform: VolunteerSocialPlatform | "linkedin" }) {
  switch (platform) {
    case "linkedin":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className="size-3 text-sky-600 dark:text-sky-400"
          aria-hidden="true"
        >
          <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77Z" />
        </svg>
      );
    case "instagram":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-3 text-pink-600 dark:text-pink-400"
          aria-hidden="true"
        >
          <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
          <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
        </svg>
      );
    case "x":
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="size-3" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
    case "github":
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="size-3" aria-hidden="true">
          <path d="M12 2A10 10 0 0 0 2 12c0 4.42 2.87 8.17 6.84 9.5.5.08.66-.23.66-.5v-1.69c-2.77.6-3.36-1.34-3.36-1.34-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.87 1.52 2.34 1.07 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.92 0-1.11.38-2 1.03-2.71-.1-.25-.45-1.29.1-2.64 0 0 .84-.27 2.75 1.02.79-.22 1.65-.33 2.5-.33.85 0 1.71.11 2.5.33 1.91-1.29 2.75-1.02 2.75-1.02.55 1.35.2 2.39.1 2.64.65.71 1.03 1.6 1.03 2.71 0 3.82-2.34 4.66-4.57 4.91.36.31.69.92.69 1.85V21c0 .27.16.59.67.5C19.14 20.16 22 16.42 22 12A10 10 0 0 0 12 2Z" />
        </svg>
      );
    case "website":
      return <Globe className="size-3 text-blue-600 dark:text-blue-400" aria-hidden="true" />;
    default:
      return <Link2 className="size-3 text-muted-foreground" aria-hidden="true" />;
  }
}

export function VolunteerApplicantSheet({
  open,
  onOpenChange,
  eventId,
  roles,
  privateConfig,
  application,
  onUpdated,
  onOpenConfig,
}: VolunteerApplicantSheetProps) {
  const [status, setStatus] = useState<VolunteerApplicationStatus>("submitted");
  const [assignedRoleId, setAssignedRoleId] = useState<string>("__primary__");
  const [organizerNotes, setOrganizerNotes] = useState<string>("");

  const [isSaving, startSaving] = useTransition();
  const [isAnalyzing, startAnalyzing] = useTransition();

  useEffect(() => {
    if (!application) return;
    setStatus(application.status);
    setAssignedRoleId(application.assigned_role_id || "__primary__");
    setOrganizerNotes(application.curation?.organizer_notes || "");
  }, [application]);

  if (!application) {
    return null;
  }

  const effectiveRoleId = assignedRoleId === "__primary__" ? application.primary_role_id : assignedRoleId;

  const handleSave = (opts?: { overrideStatus?: VolunteerApplicationStatus; sendEmailNow?: boolean }) => {
    const targetStatus = opts?.overrideStatus ?? status;
    const sendEmailNow = Boolean(opts?.sendEmailNow);

    if (sendEmailNow && targetStatus === "approved") {
      const waLink = resolveVolunteerWhatsAppLink(privateConfig, effectiveRoleId);
      if (!waLink) {
        toast.error("Configure a WhatsApp group link in Volunteer Configuration before approving & emailing.");
        onOpenChange(false);
        onOpenConfig();
        return;
      }
    }

    startSaving(async () => {
      const res = await updateVolunteerCurationAction({
        eventId,
        applicationId: application.id,
        status: targetStatus,
        assigned_role_id: assignedRoleId === "__primary__" ? null : assignedRoleId,
        organizer_notes: organizerNotes,
        sendEmailNow,
      });

      if (!res.success) {
        toast.error(res.error || "Failed to update volunteer curation.");
        return;
      }

      if (sendEmailNow) {
        if (res.emailSent) {
          toast.success(`Saved decision (${targetStatus}) and sent notification email.`);
        } else {
          toast.warning(res.emailError || "Decision saved, but notification email failed to send.");
        }
      } else {
        toast.success("Volunteer curation saved.");
      }

      onUpdated();
    });
  };

  const handleAnalyze = () => {
    startAnalyzing(async () => {
      const res = await analyzeVolunteerApplicationAiAction(eventId, application.id);
      if (!res.success) {
        toast.error(res.error || "Failed to analyze application with AI.");
        return;
      }
      toast.success("AI evaluation updated.");
      onUpdated();
    });
  };

  const curation = application.curation;
  const customEntries = Object.entries(application.custom_answers ?? {}).filter(([, val]) =>
    Array.isArray(val) ? val.length > 0 : String(val ?? "").trim().length > 0,
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader className="space-y-1.5 border-b border-border/60 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <SheetTitle className="text-base">{application.applicant_name}</SheetTitle>
            <Badge variant="outline" className="capitalize text-[11px]">
              {application.applicant_role_badge.replace("_", " ")}
            </Badge>
            <Badge variant="secondary" className="capitalize text-[11px]">
              {application.status}
            </Badge>
            {application.late_invite_used && (
              <Badge
                variant="outline"
                className="gap-1 border-amber-500/35 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-300"
              >
                <KeyRound className="size-2.5" />
                Late Invite
              </Badge>
            )}
          </div>
          <SheetDescription className="text-xs">
            {application.applicant_email} · {application.whatsapp_number}
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-5 py-4">
          {/* AI Evaluation Card */}
          <Card className="border-border/60 bg-muted/20">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2.5">
              <CardTitle className="flex items-center gap-1.5 text-sm">
                <Sparkles className="size-4 text-primary" />
                AI Evaluation
              </CardTitle>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1.5 text-xs"
                disabled={isAnalyzing}
                onClick={handleAnalyze}
              >
                {isAnalyzing ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                {curation?.ai_fit_score != null ? "Re-analyze with AI" : "Analyze with AI"}
              </Button>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {application.is_ai_stale && (
                <div className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="size-3.5 shrink-0" />
                  <span>Applicant edited their submission after this AI evaluation was generated.</span>
                </div>
              )}

              {curation?.ai_fit_score != null ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="default" className="text-xs">
                      Fit Score: {curation.ai_fit_score}/100
                    </Badge>
                    {curation.ai_recommended_decision && (
                      <Badge variant="outline" className="capitalize text-xs">
                        Recommendation: {curation.ai_recommended_decision.replace("_", " ")}
                      </Badge>
                    )}
                    {curation.ai_recommended_role_name && (
                      <div className="flex items-center gap-1.5">
                        <Badge variant="secondary" className="text-xs">
                          Suggested Role: {curation.ai_recommended_role_name}
                        </Badge>
                        {curation.ai_recommended_role_id && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[11px] text-primary"
                            onClick={() => setAssignedRoleId(curation.ai_recommended_role_id || "__primary__")}
                          >
                            Apply Recommended Role
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  {curation.ai_summary && <p className="leading-relaxed text-foreground/90">{curation.ai_summary}</p>}

                  <div className="grid gap-3 sm:grid-cols-2">
                    {curation.ai_strengths && curation.ai_strengths.length > 0 && (
                      <div className="space-y-1 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-2.5">
                        <p className="font-semibold text-emerald-700 dark:text-emerald-300">Strengths</p>
                        <ul className="list-disc space-y-1 pl-4 text-[11px]">
                          {curation.ai_strengths.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {curation.ai_concerns && curation.ai_concerns.length > 0 && (
                      <div className="space-y-1 rounded-lg border border-amber-500/20 bg-amber-500/5 p-2.5">
                        <p className="font-semibold text-amber-700 dark:text-amber-300">Concerns / Verify</p>
                        <ul className="list-disc space-y-1 pl-4 text-[11px]">
                          {curation.ai_concerns.map((c, idx) => (
                            <li key={idx}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <p className="text-muted-foreground">
                  No AI evaluation yet. Click &ldquo;Analyze with AI&rdquo; to score role fit and extract highlights.
                </p>
              )}
            </CardContent>
          </Card>

          {/* Applicant Profile & Role Preferences */}
          <div className="grid gap-3 rounded-xl border border-border/60 p-4 text-xs sm:grid-cols-2">
            <div>
              <p className="text-[11px] text-muted-foreground">Primary Role</p>
              <p className="font-semibold">{application.primary_role_name}</p>
            </div>
            <div>
              <p className="text-[11px] text-muted-foreground">Secondary Role</p>
              <p className="font-medium">{application.secondary_role_name || "None"}</p>
            </div>
            <div>
              <p className="text-[11px] text-muted-foreground">Domicile &amp; Gender</p>
              <p>
                {application.domicile} · {application.gender}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-muted-foreground">Institution / Company</p>
              <p>{application.institution}</p>
            </div>
            <div className="sm:col-span-2">
              <AccessibilityDetailBlock record={application} />
            </div>
            {(application.linkedin_url || application.other_social_media) && (
              <div className="sm:col-span-2">
                <p className="mb-1.5 text-[11px] text-muted-foreground">Social &amp; Links</p>
                <div className="flex flex-wrap gap-1.5">
                  {application.linkedin_url && (
                    <Badge asChild variant="secondary" className="gap-1.5 px-2.5 py-1 text-[11px] font-medium">
                      <a href={application.linkedin_url} target="_blank" rel="noopener noreferrer">
                        <SheetSocialIcon platform="linkedin" />
                        LinkedIn
                        <ExternalLink className="size-2.5 opacity-60" />
                      </a>
                    </Badge>
                  )}
                  {parseVolunteerSocialLinks(application.other_social_media)
                    .filter((link) => !(link.platform === "linkedin" && application.linkedin_url))
                    .map((link, idx) => {
                      const badgeLabel = link.label?.trim() || SOCIAL_LABELS[link.platform];
                      const href = normalizeSocialHref(link);
                      return (
                        <Badge
                          key={`${link.platform}-${idx}`}
                          asChild
                          variant="secondary"
                          className="gap-1.5 px-2.5 py-1 text-[11px] font-medium"
                        >
                          <a href={href} target="_blank" rel="noopener noreferrer" title={link.url}>
                            <SheetSocialIcon platform={link.platform} />
                            <span>{badgeLabel}</span>
                            <ExternalLink className="size-2.5 opacity-60" />
                          </a>
                        </Badge>
                      );
                    })}
                </div>
              </div>
            )}
          </div>

          {/* Motivation & Experience */}
          <div className="space-y-3 rounded-xl border border-border/60 p-4 text-xs">
            <div className="space-y-1">
              <p className="font-semibold">Why are you interested in volunteering?</p>
              <p className="whitespace-pre-wrap leading-relaxed text-muted-foreground">{application.interest_reason}</p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold">Relevant Experience</p>
              <p className="whitespace-pre-wrap leading-relaxed text-muted-foreground">
                {application.relevant_experience}
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold">Why should we choose you?</p>
              <p className="whitespace-pre-wrap leading-relaxed text-muted-foreground">{application.why_choose_you}</p>
            </div>
            {application.portfolio_or_stories && (
              <div className="space-y-1">
                <p className="font-semibold">Portfolio / Stories</p>
                <p className="whitespace-pre-wrap leading-relaxed text-muted-foreground">
                  {application.portfolio_or_stories}
                </p>
              </div>
            )}
            {application.questions_or_comments && (
              <div className="space-y-1">
                <p className="font-semibold">Questions / Comments</p>
                <p className="whitespace-pre-wrap leading-relaxed text-muted-foreground">
                  {application.questions_or_comments}
                </p>
              </div>
            )}
            {customEntries.length > 0 && (
              <div className="space-y-2 border-t border-border/60 pt-3">
                <p className="font-semibold">Custom Questions</p>
                {customEntries.map(([qId, answer]) => (
                  <div key={qId} className="space-y-0.5">
                    <p className="text-[11px] text-muted-foreground">{qId}</p>
                    <p>{Array.isArray(answer) ? answer.join(", ") : answer}</p>
                  </div>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-3 border-t border-border/60 pt-2.5 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="size-3.5 text-emerald-500" />
                Job description agreed: {application.confirmation_jobdesc ? "Yes" : "No"}
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="size-3.5 text-emerald-500" />
                Updates consent: {application.confirmation_updates ? "Yes" : "No"}
              </span>
            </div>
          </div>

          {/* Curation Controls */}
          <Card className="border-border/60">
            <CardHeader className="pb-2.5">
              <CardTitle className="flex items-center gap-1.5 text-sm">
                <UserCheck className="size-4 text-primary" />
                Organizer Curation &amp; Decision
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-xs">Assigned Role Override</Label>
                  <Select value={assignedRoleId} onValueChange={setAssignedRoleId}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__primary__">Use Primary ({application.primary_role_name})</SelectItem>
                      {roles.map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {r.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Application Status</Label>
                  <Select value={status} onValueChange={(v) => setStatus(v as VolunteerApplicationStatus)}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="submitted">Submitted</SelectItem>
                      <SelectItem value="shortlisted">Shortlisted</SelectItem>
                      <SelectItem value="approved">Approved</SelectItem>
                      <SelectItem value="waitlisted">Waitlisted</SelectItem>
                      <SelectItem value="rejected">Rejected</SelectItem>
                      <SelectItem value="cancelled">Cancelled</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="vol-org-notes" className="text-xs">
                  Private Organizer Notes
                </Label>
                <Textarea
                  id="vol-org-notes"
                  rows={3}
                  placeholder="Internal curation notes (never visible to applicants)..."
                  value={organizerNotes}
                  onChange={(e) => setOrganizerNotes(e.target.value)}
                  className="text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div className="text-[11px] text-muted-foreground">
                  <Mail className="mr-1 inline size-3" />
                  Email status: <strong className="capitalize">{application.notification_status}</strong>
                  {curation?.decision_by_name && ` · Curated by ${curation.decision_by_name}`}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="text-xs"
                    disabled={isSaving}
                    onClick={() => handleSave({ sendEmailNow: false })}
                  >
                    {isSaving && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                    Save Decision
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    className="gap-1.5 text-xs"
                    disabled={isSaving}
                    onClick={() => handleSave({ overrideStatus: "rejected", sendEmailNow: true })}
                  >
                    <XCircle className="size-3.5" />
                    Reject &amp; Send Email
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    className="gap-1.5 text-xs"
                    disabled={isSaving}
                    onClick={() => handleSave({ overrideStatus: "approved", sendEmailNow: true })}
                  >
                    <Send className="size-3.5" />
                    Approve &amp; Send Email
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </SheetContent>
    </Sheet>
  );
}
