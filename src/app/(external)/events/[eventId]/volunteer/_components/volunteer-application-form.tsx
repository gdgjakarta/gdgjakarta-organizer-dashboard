"use client";

import { useMemo, useState } from "react";

import { useRouter } from "next/navigation";

import { CheckCircle2, Loader2, Send, ShieldCheck, UserCheck } from "lucide-react";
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
import type { EventVolunteerConfig, VolunteerApplicantGender, VolunteerApplication } from "@/lib/volunteers/types";
import { volunteerApplicationSchema } from "@/lib/volunteers/validation";
import { submitOrUpdateVolunteerApplicationAction } from "@/server/volunteer-actions";
import { useAuthStore } from "@/stores/auth/auth-provider";

interface VolunteerApplicationFormProps {
  eventId: string;
  eventTitle: string;
  config: Omit<EventVolunteerConfig, "late_invite_token_hash">;
  inviteToken?: string | null;
  existingApplication?: VolunteerApplication | null;
  onSuccess?: () => void;
}

const GENDER_OPTIONS: VolunteerApplicantGender[] = ["Male", "Female", "Prefer not to say"];

export function VolunteerApplicationForm({
  eventId,
  eventTitle,
  config,
  inviteToken,
  existingApplication,
  onSuccess,
}: VolunteerApplicationFormProps) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);

  const isEditing = Boolean(
    existingApplication && existingApplication.status !== "withdrawn" && existingApplication.status !== "cancelled",
  );

  const [applicantName, setApplicantName] = useState(existingApplication?.applicant_name || user?.name || "");
  const [applicantEmail, setApplicantEmail] = useState(existingApplication?.applicant_email || user?.email || "");
  const [whatsappNumber, setWhatsappNumber] = useState(existingApplication?.whatsapp_number || "");
  const [gender, setGender] = useState<VolunteerApplicantGender>(existingApplication?.gender || "Prefer not to say");
  const [domicile, setDomicile] = useState(existingApplication?.domicile || "");
  const [institution, setInstitution] = useState(existingApplication?.institution || "");
  const [linkedinUrl, setLinkedinUrl] = useState(existingApplication?.linkedin_url || "");
  const [otherSocialMedia, setOtherSocialMedia] = useState(existingApplication?.other_social_media || "");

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

    for (const q of config.custom_questions ?? []) {
      if (q.required) {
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
      linkedin_url: linkedinUrl.trim() || null,
      other_social_media: otherSocialMedia.trim() || null,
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
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <UserCheck className="size-4 text-primary" />
                {isEditing ? "Update Your Volunteer Application" : "Volunteer Application Form"}
              </CardTitle>
              <CardDescription>
                Applying for <span className="font-medium text-foreground">{eventTitle}</span>
              </CardDescription>
            </div>
            {user && (
              <div className="flex items-center gap-2.5 rounded-full border border-border/60 bg-muted/30 py-1 pr-3 pl-1.5">
                <Avatar className="size-6">
                  <AvatarImage src={avatarSrc} alt={applicantName || "Applicant"} />
                  <AvatarFallback className="text-[10px]">{initials}</AvatarFallback>
                </Avatar>
                <span className="max-w-[180px] truncate text-muted-foreground text-xs">{user.email}</span>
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

            <div className="space-y-1.5">
              <Label htmlFor="vol-linkedin">LinkedIn Profile URL</Label>
              <Input
                id="vol-linkedin"
                type="url"
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
                placeholder="https://linkedin.com/in/username"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="vol-social">Other Social Media (Instagram / X / GitHub)</Label>
              <Input
                id="vol-social"
                value={otherSocialMedia}
                onChange={(e) => setOtherSocialMedia(e.target.value)}
                placeholder="e.g., @username on Instagram"
              />
            </div>
          </div>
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
              <Label htmlFor="vol-portfolio">Portfolio / Relevant Stories (Optional)</Label>
              <Textarea
                id="vol-portfolio"
                rows={2}
                value={portfolioOrStories}
                onChange={(e) => setPortfolioOrStories(e.target.value)}
                placeholder="Links to past work, photography, MC clips, or community stories..."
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
            {questions.map((q) => (
              <VolunteerCustomQuestionField
                key={q.id}
                question={q}
                value={customAnswers[q.id]}
                onChange={(val) => handleCustomAnswerChange(q.id, val)}
              />
            ))}
          </CardContent>
        </Card>
      ))}

      {/* 5. Confirmations & Submit */}
      <Card className="border-border/70 bg-card shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-4 text-primary" />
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
            <Label htmlFor="vol-confirm-jobdesc" className="font-normal text-sm leading-relaxed">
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
            <Label htmlFor="vol-confirm-updates" className="font-normal text-sm leading-relaxed">
              I agree to receive volunteer selection updates, briefing invites, and event communications from GDG
              Jakarta. <span className="text-destructive">*</span>
            </Label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-border/50 border-t pt-4">
            <Badge variant="outline" className="gap-1.5 font-normal text-muted-foreground text-xs">
              <CheckCircle2 className="size-3.5 text-emerald-600" />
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
  value,
  onChange,
}: {
  question: CustomQuestion;
  value: string | string[] | undefined;
  onChange: (val: string | string[]) => void;
}) {
  const stringVal = typeof value === "string" ? value : "";
  const arrayVal = Array.isArray(value) ? value : [];

  return (
    <div className="space-y-1.5">
      <Label htmlFor={`vq-${question.id}`} className="text-sm">
        {question.label}
        {question.required && <span className="ml-1 text-destructive">*</span>}
      </Label>
      {question.description && <p className="text-muted-foreground text-xs">{question.description}</p>}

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
            <div key={opt} className="flex items-center space-x-2">
              <RadioGroupItem value={opt} id={`vq-${question.id}-${opt}`} />
              <Label htmlFor={`vq-${question.id}-${opt}`} className="font-normal text-sm">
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
              <div key={opt} className="flex items-center space-x-2">
                <Checkbox
                  id={`vq-${question.id}-${opt}`}
                  checked={checked}
                  onCheckedChange={(isChecked) => {
                    if (isChecked) {
                      onChange([...arrayVal, opt]);
                    } else {
                      onChange(arrayVal.filter((item) => item !== opt));
                    }
                  }}
                />
                <Label htmlFor={`vq-${question.id}-${opt}`} className="font-normal text-sm">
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
