"use client";

import { useEffect, useMemo, useState } from "react";

import { useRouter } from "next/navigation";

import { CheckCircle2, Globe, Link2, Loader2, Plus, Send, ShieldCheck, Trash2, UserCheck } from "lucide-react";
import { toast } from "sonner";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { CustomQuestion } from "@/lib/firestore/types";
import type {
  EventVolunteerConfig,
  VolunteerApplicantGender,
  VolunteerApplication,
  VolunteerSocialLink,
  VolunteerSocialPlatform,
} from "@/lib/volunteers/types";
import {
  findMissingRequiredSocialPlatforms,
  getRequiredSocialPlatformsForRoles,
  isPortfolioRequiredForRoles,
  isVolunteerQuestionRequiredForRoles,
  normalizeSocialHref,
  parseVolunteerSocialLinks,
  SOCIAL_PLATFORM_LABELS,
  serializeVolunteerSocialLinks,
  volunteerApplicationSchema,
} from "@/lib/volunteers/validation";
import { AccessibilityNeedsField } from "@/components/accessibility-needs-field";
import type { AccessibilityFields } from "@/lib/accessibility/schema";
import { submitOrUpdateVolunteerApplicationAction, type VolunteerMemberPrefill } from "@/server/volunteer-actions";
import { useAuthStore } from "@/stores/auth/auth-provider";

interface VolunteerApplicationFormProps {
  eventId: string;
  eventTitle: string;
  config: Omit<EventVolunteerConfig, "late_invite_token_hash">;
  inviteToken?: string | null;
  existingApplication?: VolunteerApplication | null;
  memberPrefill?: VolunteerMemberPrefill | null;
  onSuccess?: () => void;
}

const GENDER_OPTIONS: VolunteerApplicantGender[] = ["Male", "Female", "Prefer not to say"];

const SOCIAL_PLATFORM_OPTIONS: Array<{
  value: VolunteerSocialPlatform;
  label: string;
  placeholder: string;
}> = [
  { value: "linkedin", label: "LinkedIn", placeholder: "https://linkedin.com/in/username or username" },
  { value: "instagram", label: "Instagram", placeholder: "https://instagram.com/username or @username" },
  { value: "x", label: "X (Twitter)", placeholder: "https://x.com/username or @username" },
  { value: "github", label: "GitHub", placeholder: "https://github.com/username" },
  { value: "website", label: "Personal Website", placeholder: "https://yourdomain.com" },
  { value: "other", label: "Other", placeholder: "https://... or @handle" },
];

function FormSocialIcon({ platform }: { platform: VolunteerSocialPlatform }) {
  switch (platform) {
    case "linkedin":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className="size-3.5 shrink-0 text-sky-600 dark:text-sky-400"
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
          className="size-3.5 shrink-0 text-pink-600 dark:text-pink-400"
          aria-hidden="true"
        >
          <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
          <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
        </svg>
      );
    case "x":
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="size-3.5 shrink-0" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
    case "github":
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="size-3.5 shrink-0" aria-hidden="true">
          <path d="M12 2A10 10 0 0 0 2 12c0 4.42 2.87 8.17 6.84 9.5.5.08.66-.23.66-.5v-1.69c-2.77.6-3.36-1.34-3.36-1.34-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.87 1.52 2.34 1.07 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.92 0-1.11.38-2 1.03-2.71-.1-.25-.45-1.29.1-2.64 0 0 .84-.27 2.75 1.02.79-.22 1.65-.33 2.5-.33.85 0 1.71.11 2.5.33 1.91-1.29 2.75-1.02 2.75-1.02.55 1.35.2 2.39.1 2.64.65.71 1.03 1.6 1.03 2.71 0 3.82-2.34 4.66-4.57 4.91.36.31.69.92.69 1.85V21c0 .27.16.59.67.5C19.14 20.16 22 16.42 22 12A10 10 0 0 0 12 2Z" />
        </svg>
      );
    case "website":
      return <Globe className="size-3.5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />;
    default:
      return <Link2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />;
  }
}

export function VolunteerApplicationForm({
  eventId,
  eventTitle,
  config,
  inviteToken,
  existingApplication,
  memberPrefill,
  onSuccess,
}: VolunteerApplicationFormProps) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);

  const isEditing = Boolean(
    existingApplication && existingApplication.status !== "withdrawn" && existingApplication.status !== "cancelled",
  );

  const [applicantName, setApplicantName] = useState(
    existingApplication?.applicant_name || memberPrefill?.name || user?.name || "",
  );
  const [applicantEmail, setApplicantEmail] = useState(
    existingApplication?.applicant_email || memberPrefill?.email || user?.email || "",
  );
  const [whatsappNumber, setWhatsappNumber] = useState(
    existingApplication?.whatsapp_number || memberPrefill?.whatsapp_number || "",
  );
  const [gender, setGender] = useState<VolunteerApplicantGender>(
    existingApplication?.gender || memberPrefill?.gender || "Prefer not to say",
  );
  const [domicile, setDomicile] = useState(existingApplication?.domicile || memberPrefill?.domicile || "");
  const [institution, setInstitution] = useState(existingApplication?.institution || memberPrefill?.institution || "");
  const [socialLinks, setSocialLinks] = useState<VolunteerSocialLink[]>(() => {
    const parsed = parseVolunteerSocialLinks(
      existingApplication?.other_social_media || memberPrefill?.other_social_media,
    );
    const initialLinkedin = (existingApplication?.linkedin_url || memberPrefill?.linkedin_url || "").trim();
    if (initialLinkedin && !parsed.some((item) => item.platform === "linkedin")) {
      return [{ platform: "linkedin", url: initialLinkedin }, ...parsed];
    }
    return parsed;
  });
  const [accessibility, setAccessibility] = useState<AccessibilityFields>(() => ({
    accessibility_status: existingApplication?.accessibility_status,
    accessibility_needs: existingApplication?.accessibility_needs ?? [],
    accessibility_notes: existingApplication?.accessibility_notes ?? "",
  }));

  useEffect(() => {
    if (!user || isEditing) return;
    setApplicantName((prev) => prev || memberPrefill?.name || user.name || "");
    setApplicantEmail((prev) => prev || memberPrefill?.email || user.email || "");
  }, [user, isEditing, memberPrefill?.name, memberPrefill?.email]);

  const [primaryRoleId, setPrimaryRoleId] = useState(existingApplication?.primary_role_id || config.roles[0]?.id || "");
  const [secondaryRoleId, setSecondaryRoleId] = useState(existingApplication?.secondary_role_id || "");

  const [interestReason, setInterestReason] = useState(existingApplication?.interest_reason || "");
  const [relevantExperience, setRelevantExperience] = useState(existingApplication?.relevant_experience || "");
  const [whyChooseYou, setWhyChooseYou] = useState(existingApplication?.why_choose_you || "");
  const [portfolioOrStories, setPortfolioOrStories] = useState(existingApplication?.portfolio_or_stories || "");
  const [questionsOrComments, setQuestionsOrComments] = useState(existingApplication?.questions_or_comments || "");

  const [customAnswers, setCustomAnswers] = useState<Record<string, string | string[]>>(
    existingApplication?.custom_answers ?? {},
  );

  const [confirmationJobdesc, setConfirmationJobdesc] = useState(Boolean(existingApplication?.confirmation_jobdesc));
  const [confirmationUpdates, setConfirmationUpdates] = useState(Boolean(existingApplication?.confirmation_updates));
  const [confirmationUnpaid, setConfirmationUnpaid] = useState(Boolean(existingApplication?.confirmation_jobdesc));

  const [isSubmitting, setIsSubmitting] = useState(false);

  const groupedQuestions = useMemo(() => {
    const groups = new Map<string, CustomQuestion[]>();
    for (const q of config.custom_questions ?? []) {
      const sectionName = q.section?.trim() || "Additional Questions";
      const list = groups.get(sectionName) ?? [];
      list.push(q);
      groups.set(sectionName, list);
    }
    return Array.from(groups.entries());
  }, [config.custom_questions]);

  const selectedRoleIds = useMemo(() => [primaryRoleId, secondaryRoleId], [primaryRoleId, secondaryRoleId]);

  const portfolioRequirement = useMemo(
    () => isPortfolioRequiredForRoles(config, selectedRoleIds),
    [config, selectedRoleIds],
  );

  const requiredSocialInfo = useMemo(
    () => getRequiredSocialPlatformsForRoles(config, selectedRoleIds),
    [config, selectedRoleIds],
  );

  useEffect(() => {
    if (requiredSocialInfo.platforms.length === 0) return;
    setSocialLinks((prev) => {
      const missing = requiredSocialInfo.platforms.filter((p) => !prev.some((item) => item.platform === p));
      if (missing.length === 0) return prev;
      return [...prev, ...missing.map((platform) => ({ platform, url: "" }))];
    });
  }, [requiredSocialInfo.platforms]);

  const secondaryRoleOptions = useMemo(
    () => config.roles.filter((r) => r.id !== primaryRoleId),
    [config.roles, primaryRoleId],
  );

  const handlePrimaryRoleChange = (nextPrimaryId: string) => {
    setPrimaryRoleId(nextPrimaryId);
    if (secondaryRoleId === nextPrimaryId) {
      setSecondaryRoleId("");
    }
  };

  const handleCustomAnswerChange = (questionId: string, val: string | string[]) => {
    setCustomAnswers((prev) => ({
      ...prev,
      [questionId]: val,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const primaryLinkedinIndex = socialLinks.findIndex(
      (item) => item.platform === "linkedin" && item.url.trim().length > 0,
    );
    const previewLinkedinUrl =
      primaryLinkedinIndex >= 0 ? normalizeSocialHref(socialLinks[primaryLinkedinIndex]) : null;
    const previewOtherSocials = serializeVolunteerSocialLinks(
      socialLinks.filter((_, idx) => idx !== primaryLinkedinIndex),
    );
    const missingSocials = findMissingRequiredSocialPlatforms(
      requiredSocialInfo.platforms,
      previewLinkedinUrl,
      previewOtherSocials,
    );
    if (missingSocials.length > 0) {
      const labels = missingSocials.map((p) => SOCIAL_PLATFORM_LABELS[p]).join(", ");
      toast.error(`Please provide your required social media link(s): ${labels}.`);
      return;
    }

    if (portfolioRequirement.required && !portfolioOrStories.trim()) {
      toast.error("Portfolio or past creation stories are required for your selected volunteer role.");
      return;
    }

    for (const q of config.custom_questions) {
      if (isVolunteerQuestionRequiredForRoles(q, selectedRoleIds).required) {
        const ans = customAnswers[q.id];
        const isEmpty = Array.isArray(ans) ? ans.length === 0 : !String(ans ?? "").trim();
        if (isEmpty) {
          toast.error(`Please answer the required question: "${q.label}"`);
          return;
        }
      }
    }

    const payload = {
      applicant_name: applicantName.trim(),
      applicant_email: applicantEmail.trim(),
      whatsapp_number: whatsappNumber.trim(),
      gender,
      domicile: domicile.trim(),
      institution: institution.trim(),
      linkedin_url: previewLinkedinUrl,
      other_social_media: previewOtherSocials,
      primary_role_id: primaryRoleId,
      secondary_role_id: secondaryRoleId || null,
      interest_reason: interestReason.trim(),
      relevant_experience: relevantExperience.trim(),
      why_choose_you: whyChooseYou.trim(),
      portfolio_or_stories: portfolioOrStories.trim() || null,
      questions_or_comments: questionsOrComments.trim() || null,
      custom_answers: customAnswers,
      confirmation_jobdesc: confirmationJobdesc,
      confirmation_updates: confirmationUpdates,
      confirmation_unpaid: confirmationUnpaid,
      accessibility_status: accessibility.accessibility_status,
      accessibility_needs: accessibility.accessibility_needs ?? [],
      accessibility_notes: accessibility.accessibility_notes ?? "",
    };

    const parsed = volunteerApplicationSchema.safeParse(payload);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message || "Please check all required fields.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await submitOrUpdateVolunteerApplicationAction({
        eventId,
        inviteToken,
        data: parsed.data,
      });
      if (!res.success) {
        toast.error(res.error || "Failed to submit volunteer application.");
        return;
      }

      toast.success(
        res.isUpdate
          ? "Volunteer application updated successfully."
          : res.emailSent
            ? "Application submitted! A confirmation email has been sent."
            : "Volunteer application submitted successfully!",
      );
      onSuccess?.();
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit volunteer application.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const avatarSrc = existingApplication?.applicant_avatar_url || user?.avatar || undefined;
  const initials = (applicantName || user?.name || "V")
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* 1. Personal & Contact Information */}
      <Card className="border-border/70 bg-card shadow-xs">
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
                <UserCheck className="size-4 shrink-0 text-primary" />
                {isEditing ? "Update Your Volunteer Application" : "Volunteer Application Form"}
              </CardTitle>
              <CardDescription className="break-words">
                Applying for <span className="font-medium text-foreground">{eventTitle}</span>
              </CardDescription>
            </div>
            {user && (
              <div className="flex max-w-full min-w-0 items-center gap-2.5 rounded-full border border-border/60 bg-muted/30 py-1 pr-3 pl-1.5">
                <Avatar className="size-6 shrink-0">
                  <AvatarImage src={avatarSrc} alt={applicantName || "Applicant"} />
                  <AvatarFallback className="text-[10px]">{initials}</AvatarFallback>
                </Avatar>
                <span className="min-w-0 max-w-[180px] truncate text-muted-foreground text-xs">{user.email}</span>
              </div>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="vol-name">
                Full Name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="vol-name"
                value={applicantName}
                onChange={(e) => setApplicantName(e.target.value)}
                placeholder="Your full name"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="vol-email">
                Email Address <span className="text-destructive">*</span>
              </Label>
              <Input
                id="vol-email"
                type="email"
                value={applicantEmail}
                onChange={(e) => setApplicantEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="vol-whatsapp">
                WhatsApp Number <span className="text-destructive">*</span>
              </Label>
              <Input
                id="vol-whatsapp"
                type="tel"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="+62 812-3456-7890"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="vol-gender">
                Gender <span className="text-destructive">*</span>
              </Label>
              <Select value={gender} onValueChange={(v) => setGender(v as VolunteerApplicantGender)}>
                <SelectTrigger id="vol-gender">
                  <SelectValue placeholder="Select gender" />
                </SelectTrigger>
                <SelectContent>
                  {GENDER_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {opt}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="vol-domicile">
                Domicile / City <span className="text-destructive">*</span>
              </Label>
              <Input
                id="vol-domicile"
                value={domicile}
                onChange={(e) => setDomicile(e.target.value)}
                placeholder="e.g., South Jakarta, Depok, Tangerang"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="vol-institution">
                Institution / Company / University <span className="text-destructive">*</span>
              </Label>
              <Input
                id="vol-institution"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="e.g., Universitas Indonesia / PT Example"
                required
              />
            </div>

            <div className="space-y-2.5 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Label>
                    Social Media &amp; Personal Links (LinkedIn, Instagram, X, GitHub, Website, Other)
                    {requiredSocialInfo.platforms.length > 0 && <span className="ml-1 text-destructive">*</span>}
                  </Label>
                  {requiredSocialInfo.platforms.map((platform) => (
                    <Badge key={platform} variant="outline" className="text-[10px]">
                      {SOCIAL_PLATFORM_LABELS[platform]} required
                    </Badge>
                  ))}
                </div>
                {socialLinks.length < 8 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 text-xs"
                    onClick={() => setSocialLinks((prev) => [...prev, { platform: "linkedin", url: "" }])}
                  >
                    <Plus className="size-3.5" />
                    Add Social Link
                  </Button>
                )}
              </div>

              {socialLinks.length > 0 && (
                <div className="space-y-2">
                  {socialLinks.map((link, idx) => {
                    const platformMeta =
                      SOCIAL_PLATFORM_OPTIONS.find((opt) => opt.value === link.platform) ?? SOCIAL_PLATFORM_OPTIONS[5];
                    const isPlatformRequired = requiredSocialInfo.platforms.includes(link.platform);
                    const samePlatformCount = socialLinks.filter((l) => l.platform === link.platform).length;
                    const isLockedRequiredRow = isPlatformRequired && samePlatformCount <= 1;
                    return (
                      <div key={`${link.platform}-${idx}`} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <Select
                          value={link.platform}
                          disabled={isLockedRequiredRow}
                          onValueChange={(val) =>
                            setSocialLinks((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, platform: val as VolunteerSocialPlatform } : item,
                              ),
                            )
                          }
                        >
                          <SelectTrigger className="w-full sm:w-44">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {SOCIAL_PLATFORM_OPTIONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                <span className="inline-flex items-center gap-2">
                                  <FormSocialIcon platform={opt.value} />
                                  {opt.label}
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        {link.platform === "other" && (
                          <Input
                            value={link.label ?? ""}
                            onChange={(e) =>
                              setSocialLinks((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item)),
                              )
                            }
                            placeholder="Platform (e.g., Threads)"
                            className="sm:w-40"
                          />
                        )}

                        <Input
                          value={link.url}
                          onChange={(e) =>
                            setSocialLinks((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, url: e.target.value } : item)),
                            )
                          }
                          placeholder={platformMeta.placeholder}
                          required={isLockedRequiredRow}
                          className="flex-1"
                        />

                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={isLockedRequiredRow}
                          className="shrink-0 self-end text-muted-foreground hover:text-destructive disabled:opacity-30 sm:self-auto"
                          aria-label="Remove social link"
                          onClick={() => setSocialLinks((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}

              {socialLinks.length < 8 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[11px] text-muted-foreground">Quick add:</span>
                  {SOCIAL_PLATFORM_OPTIONS.filter(
                    (opt) => opt.value === "other" || !socialLinks.some((l) => l.platform === opt.value),
                  ).map((opt) => (
                    <Button
                      key={opt.value}
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="h-6 gap-1 px-2 text-[11px]"
                      onClick={() => setSocialLinks((prev) => [...prev, { platform: opt.value, url: "" }])}
                    >
                      <FormSocialIcon platform={opt.value} />
                      {opt.label}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <AccessibilityNeedsField value={accessibility} onChange={setAccessibility} disabled={isSubmitting} />
        </CardContent>
      </Card>

      {/* 2. Role Preferences */}
      <Card className="border-border/70 bg-card shadow-xs">
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Role Preferences</CardTitle>
          <CardDescription>Choose your primary preferred crew division and an optional backup role.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="vol-primary-role">
              Primary Preferred Role <span className="text-destructive">*</span>
            </Label>
            <Select value={primaryRoleId} onValueChange={handlePrimaryRoleChange}>
              <SelectTrigger id="vol-primary-role">
                <SelectValue placeholder="Select primary role" />
              </SelectTrigger>
              <SelectContent>
                {config.roles.map((role) => (
                  <SelectItem key={role.id} value={role.id}>
                    {role.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="vol-secondary-role">Secondary Preferred Role (Optional)</Label>
            <Select
              value={secondaryRoleId || "__none__"}
              onValueChange={(v) => setSecondaryRoleId(v === "__none__" ? "" : v)}
            >
              <SelectTrigger id="vol-secondary-role">
                <SelectValue placeholder="Optional backup role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">No secondary preference</SelectItem>
                {secondaryRoleOptions.map((role) => (
                  <SelectItem key={role.id} value={role.id}>
                    {role.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* 3. Motivation & Experience */}
      <Card className="border-border/70 bg-card shadow-xs">
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Motivation &amp; Experience</CardTitle>
          <CardDescription>Tell the GDG Jakarta organizing team about your background and motivation.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="vol-interest">
              Why are you interested in this position? <span className="text-destructive">*</span>
            </Label>
            <Textarea
              id="vol-interest"
              rows={3}
              value={interestReason}
              onChange={(e) => setInterestReason(e.target.value)}
              placeholder="Share what excites you about this volunteer role and GDG Jakarta..."
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="vol-experience">
              What experience or skills are relevant with you? <span className="text-destructive">*</span>
            </Label>
            <Textarea
              id="vol-experience"
              rows={3}
              value={relevantExperience}
              onChange={(e) => setRelevantExperience(e.target.value)}
              placeholder="Highlight relevant event, organization, technical, or communication skills..."
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="vol-why-choose">
              Why should we choose you? <span className="text-destructive">*</span>
            </Label>
            <Textarea
              id="vol-why-choose"
              rows={3}
              value={whyChooseYou}
              onChange={(e) => setWhyChooseYou(e.target.value)}
              placeholder="Tell us what makes you a dependable and proactive team member..."
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Label htmlFor="vol-portfolio">
                  Portfolio / Relevant Stories{" "}
                  {portfolioRequirement.required ? <span className="text-destructive">*</span> : "(Optional)"}
                </Label>
                {portfolioRequirement.required && (
                  <Badge variant="outline" className="max-w-full whitespace-normal text-left text-[10px]">
                    Required for{" "}
                    {portfolioRequirement.matchedRoleIds
                      .map((id) => config.roles.find((r) => r.id === id)?.name || id)
                      .join(", ")}
                  </Badge>
                )}
              </div>
              <Textarea
                id="vol-portfolio"
                rows={2}
                value={portfolioOrStories}
                onChange={(e) => setPortfolioOrStories(e.target.value)}
                placeholder="Links to past work, photography, MC clips, or community stories..."
                required={portfolioRequirement.required}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="vol-comments">Questions or Comments for Organizers (Optional)</Label>
              <Textarea
                id="vol-comments"
                rows={2}
                value={questionsOrComments}
                onChange={(e) => setQuestionsOrComments(e.target.value)}
                placeholder="Any availability notes or questions for the GDG Jakarta team..."
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 4. Dynamic Custom Questions */}
      {groupedQuestions.map(([sectionTitle, questions]) => (
        <Card key={sectionTitle} className="border-border/70 bg-card shadow-xs">
          <CardHeader className="pb-4">
            <CardTitle className="text-base">{sectionTitle}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {questions.map((q) => {
              const reqInfo = isVolunteerQuestionRequiredForRoles(q, selectedRoleIds);
              const matchedRoleNames = reqInfo.matchedRoleIds
                .map((id) => config.roles.find((r) => r.id === id)?.name || id)
                .join(", ");
              return (
                <VolunteerCustomQuestionField
                  key={q.id}
                  question={q}
                  isRequired={reqInfo.required}
                  requiredForRoleLabel={!q.required && matchedRoleNames ? matchedRoleNames : undefined}
                  value={customAnswers[q.id]}
                  onChange={(val) => handleCustomAnswerChange(q.id, val)}
                />
              );
            })}
          </CardContent>
        </Card>
      ))}

      {/* 5. Confirmations & Submit */}
      <Card className="border-border/70 bg-card shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-4 shrink-0 text-primary" />
            Volunteer Commitment
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start space-x-2.5">
            <Checkbox
              id="vol-confirm-jobdesc"
              checked={confirmationJobdesc}
              onCheckedChange={(checked) => setConfirmationJobdesc(Boolean(checked))}
              className="mt-0.5"
            />
            <Label htmlFor="vol-confirm-jobdesc" className="block font-normal text-sm leading-relaxed">
              I understand the volunteer role responsibilities and commit to fulfilling the job description and
              event-day schedule if selected. <span className="text-destructive">*</span>
            </Label>
          </div>

          <div className="flex items-start space-x-2.5">
            <Checkbox
              id="vol-confirm-updates"
              checked={confirmationUpdates}
              onCheckedChange={(checked) => setConfirmationUpdates(Boolean(checked))}
              className="mt-0.5"
            />
            <Label htmlFor="vol-confirm-updates" className="block font-normal text-sm leading-relaxed">
              I agree to receive volunteer selection updates, briefing invites, and event communications from GDG
              Jakarta. <span className="text-destructive">*</span>
            </Label>
          </div>

          <div className="flex items-start space-x-2.5">
            <Checkbox
              id="vol-confirm-unpaid"
              checked={confirmationUnpaid}
              onCheckedChange={(checked) => setConfirmationUnpaid(Boolean(checked))}
              className="mt-0.5"
            />
            <Label htmlFor="vol-confirm-unpaid" className="block font-normal text-sm leading-relaxed">
              I understand and agree that this volunteer role is strictly voluntary (unpaid) and does not involve
              monetary compensation. <span className="text-destructive">*</span>
            </Label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-border/50 border-t pt-4">
            <Badge
              variant="outline"
              className="max-w-full whitespace-normal gap-1.5 text-left font-normal text-muted-foreground text-xs"
            >
              <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
              You can edit or withdraw while the window is open
            </Badge>

            <Button type="submit" disabled={isSubmitting} className="w-full gap-2 sm:w-auto">
              {isSubmitting ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              {isSubmitting
                ? isEditing
                  ? "Saving Changes..."
                  : "Submitting..."
                : isEditing
                  ? "Save Changes"
                  : "Submit Volunteer Application"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}

function VolunteerCustomQuestionField({
  question,
  isRequired,
  requiredForRoleLabel,
  value,
  onChange,
}: {
  question: CustomQuestion;
  isRequired: boolean;
  requiredForRoleLabel?: string;
  value: string | string[] | undefined;
  onChange: (val: string | string[]) => void;
}) {
  const stringVal = typeof value === "string" ? value : "";
  const arrayVal = Array.isArray(value) ? value : [];

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor={`vq-${question.id}`} className="block break-words text-sm">
          {question.label}
          {isRequired && <span className="ml-1 text-destructive">*</span>}
        </Label>
        {requiredForRoleLabel && (
          <Badge variant="outline" className="max-w-full whitespace-normal text-left text-[10px]">
            Required for {requiredForRoleLabel}
          </Badge>
        )}
      </div>
      {question.description && <p className="break-words text-muted-foreground text-xs">{question.description}</p>}

      {question.type === "textarea" ? (
        <Textarea
          id={`vq-${question.id}`}
          rows={3}
          placeholder={question.placeholder || "Your answer..."}
          value={stringVal}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : question.type === "select" ? (
        <Select value={stringVal} onValueChange={onChange}>
          <SelectTrigger id={`vq-${question.id}`}>
            <SelectValue placeholder={question.placeholder || "Select an option"} />
          </SelectTrigger>
          <SelectContent>
            {(question.options ?? []).map((opt) => (
              <SelectItem key={opt} value={opt}>
                {opt}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : question.type === "radio" ? (
        <RadioGroup value={stringVal} onValueChange={onChange} className="space-y-2 pt-1">
          {(question.options ?? []).map((opt) => (
            <div key={opt} className="flex min-w-0 items-start space-x-2">
              <RadioGroupItem value={opt} id={`vq-${question.id}-${opt}`} className="mt-0.5 shrink-0" />
              <Label htmlFor={`vq-${question.id}-${opt}`} className="break-words font-normal text-sm leading-snug">
                {opt}
              </Label>
            </div>
          ))}
        </RadioGroup>
      ) : question.type === "checkbox" || question.type === "multiselect" ? (
        <div className="space-y-2 pt-1">
          {(question.options ?? []).map((opt) => {
            const checked = arrayVal.includes(opt);
            return (
              <div key={opt} className="flex min-w-0 items-start space-x-2">
                <Checkbox
                  id={`vq-${question.id}-${opt}`}
                  checked={checked}
                  className="mt-0.5 shrink-0"
                  onCheckedChange={(isChecked) => {
                    if (isChecked) {
                      onChange([...arrayVal, opt]);
                    } else {
                      onChange(arrayVal.filter((item) => item !== opt));
                    }
                  }}
                />
                <Label htmlFor={`vq-${question.id}-${opt}`} className="break-words font-normal text-sm leading-snug">
                  {opt}
                </Label>
              </div>
            );
          })}
        </div>
      ) : (
        <Input
          id={`vq-${question.id}`}
          placeholder={question.placeholder || "Your answer..."}
          value={stringVal}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );
}
