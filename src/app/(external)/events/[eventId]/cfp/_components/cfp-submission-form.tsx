"use client";

import { useEffect, useMemo, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Mic,
  Send,
  Sparkles,
  User,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { AccessibilityNeedsField } from "@/components/accessibility-needs-field";
import { GoogleEcosystemDetailsField } from "@/components/google-ecosystem-details-field";
import { SpeakerBioAiDialog } from "@/components/speaker-bio-ai-dialog";
import { AdjustImageDialog } from "@/components/ui/adjust-image-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { type AccessibilityFields, validateAccessibilityInput } from "@/lib/accessibility/schema";
import type { CfpCoSpeaker, CfpJoinedSubmission, EventCfpConfig } from "@/lib/cfp/types";
import type { CustomQuestion } from "@/lib/firestore/types";
import {
  CFP_GOOGLE_ECOSYSTEM_OPTIONS,
  getEcosystemDetailKind,
  normalizeCfpEcosystemOption,
  parseGdeExpertiseDetails,
  resolveEcosystemDetailsForSubmit,
} from "@/lib/speakers/google-ecosystem";
import { cn } from "@/lib/utils";
import {
  generateCfpSpeakerBioWithAiAction,
  generateCfpTalkWithAiAction,
  submitCfpProposalAction,
  updateOwnCfpProposalAction,
} from "@/server/cfp-actions";

import { CfpCoSpeakersField } from "./cfp-co-speakers-field";

export interface CfpMemberPrefill {
  name?: string;
  email?: string;
  phone?: string;
  job_title?: string;
  company?: string;
  bio?: string;
  avatar_url?: string;
  linkedin_url?: string;
  twitter_url?: string;
  github_url?: string;
  portfolio_url?: string;
}

interface CfpSubmissionFormProps {
  eventId: string;
  eventTitle: string;
  config: Omit<EventCfpConfig, "late_invite_token_hash">;
  inviteToken?: string | null;
  memberPrefill?: CfpMemberPrefill | null;
  initialSubmission?: CfpJoinedSubmission | null;
  canSubmitAnother?: boolean;
  onSuccess?: () => void;
}

const STEPS = [
  { id: 1, title: "Speaker Profile", icon: User },
  { id: 2, title: "Talk Proposal", icon: Mic },
  { id: 3, title: "Co-Speakers & Q&A", icon: Users },
] as const;

const LANGUAGE_OPTIONS = ["Indonesian", "English", "Indonesian / English"];

export function CfpSubmissionForm({
  eventId,
  eventTitle,
  config,
  inviteToken,
  memberPrefill,
  initialSubmission,
  canSubmitAnother = true,
  onSuccess,
}: CfpSubmissionFormProps) {
  const router = useRouter();
  const isEditing = Boolean(initialSubmission?.id);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<{
    submissionId: string;
    isEdit: boolean;
    emailSent?: boolean;
  } | null>(null);

  // Speaker photo crop/upload state
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  // Step 1: Speaker identity state
  const [speakerName, setSpeakerName] = useState(
    initialSubmission?.identity?.speaker_name ?? memberPrefill?.name ?? "",
  );
  const [speakerEmail, setSpeakerEmail] = useState(
    initialSubmission?.identity?.speaker_email ?? memberPrefill?.email ?? "",
  );
  const [speakerPhone, setSpeakerPhone] = useState(
    initialSubmission?.identity?.speaker_phone ?? memberPrefill?.phone ?? "",
  );
  const [speakerJobTitle, setSpeakerJobTitle] = useState(
    initialSubmission?.identity?.speaker_job_title ?? memberPrefill?.job_title ?? "",
  );
  const [speakerCompany, setSpeakerCompany] = useState(
    initialSubmission?.identity?.speaker_company ?? memberPrefill?.company ?? "",
  );
  const [speakerBio, setSpeakerBio] = useState(initialSubmission?.identity?.speaker_bio ?? memberPrefill?.bio ?? "");
  const [speakerAvatarUrl, setSpeakerAvatarUrl] = useState(
    initialSubmission?.identity?.speaker_avatar_url ?? memberPrefill?.avatar_url ?? "",
  );
  const initialEcosystem = normalizeCfpEcosystemOption(initialSubmission?.identity?.speaker_google_ecosystem);
  const initialEcoKind = getEcosystemDetailKind(initialEcosystem);
  const initialEcoDetails = initialSubmission?.identity?.speaker_google_ecosystem_details ?? "";
  const initialParsedGde =
    initialEcoKind === "gde"
      ? parseGdeExpertiseDetails(initialEcoDetails)
      : { selected: [], otherEnabled: false, otherText: "" };

  const [speakerGoogleEcosystem, setSpeakerGoogleEcosystem] = useState(initialEcosystem);
  const [chapterDetails, setChapterDetails] = useState(initialEcoKind === "chapter" ? initialEcoDetails : "");
  const [gdeSelected, setGdeSelected] = useState<string[]>(initialParsedGde.selected);
  const [gdeOtherEnabled, setGdeOtherEnabled] = useState(initialParsedGde.otherEnabled);
  const [gdeOtherText, setGdeOtherText] = useState(initialParsedGde.otherText);
  const [ecosystemDetailsError, setEcosystemDetailsError] = useState("");
  const [accessibility, setAccessibility] = useState<AccessibilityFields>({
    accessibility_status: initialSubmission?.identity?.accessibility_status,
    accessibility_needs: initialSubmission?.identity?.accessibility_needs ?? [],
    accessibility_notes: initialSubmission?.identity?.accessibility_notes ?? "",
  });
  const [speakerLinkedinUrl, setSpeakerLinkedinUrl] = useState(
    initialSubmission?.identity?.speaker_linkedin_url ?? memberPrefill?.linkedin_url ?? "",
  );
  const [speakerTwitterUrl, setSpeakerTwitterUrl] = useState(
    initialSubmission?.identity?.speaker_twitter_url ?? memberPrefill?.twitter_url ?? "",
  );
  const [speakerGithubUrl, setSpeakerGithubUrl] = useState(
    initialSubmission?.identity?.speaker_github_url ?? memberPrefill?.github_url ?? "",
  );
  const [speakerPortfolioUrl, setSpeakerPortfolioUrl] = useState(
    initialSubmission?.identity?.speaker_portfolio_url ?? memberPrefill?.portfolio_url ?? "",
  );

  // Step 2: Talk proposal state
  const defaultTrack = config.tracks[0] ?? "General";
  const defaultFormat = config.formats[0]?.label ?? "Technical Talk (45 mins)";
  const defaultLevel = config.audience_levels[0] ?? "Intermediate";

  const [title, setTitle] = useState(initialSubmission?.title ?? "");
  const [track, setTrack] = useState(initialSubmission?.track ?? defaultTrack);
  const [format, setFormat] = useState(initialSubmission?.format ?? defaultFormat);
  const [level, setLevel] = useState(initialSubmission?.level ?? defaultLevel);
  const [language, setLanguage] = useState(initialSubmission?.language ?? "Indonesian");
  const [abstract, setAbstract] = useState(initialSubmission?.abstract ?? "");
  const [outline, setOutline] = useState(initialSubmission?.outline ?? "");
  const [tagsInput, setTagsInput] = useState((initialSubmission?.tags ?? []).join(", "));
  const [slidesUrl, setSlidesUrl] = useState(initialSubmission?.slides_url ?? "");

  // Step 3: Co-speakers & custom questions state
  const [coSpeakers, setCoSpeakers] = useState<CfpCoSpeaker[]>(initialSubmission?.identity?.co_speakers ?? []);
  const [customAnswers, setCustomAnswers] = useState<Record<string, string | string[]>>(
    initialSubmission?.custom_answers ?? {},
  );

  // AI generation state
  const [isBioAiDialogOpen, setIsBioAiDialogOpen] = useState(false);
  const [isTalkAiDialogOpen, setIsTalkAiDialogOpen] = useState(false);
  const [talkAiTarget, setTalkAiTarget] = useState<"both" | "title" | "abstract">("both");
  const [talkAiPrompt, setTalkAiPrompt] = useState("");
  const [talkAiError, setTalkAiError] = useState("");
  const [isGeneratingTalkAi, setIsGeneratingTalkAi] = useState(false);
  const [isRegeneratingTitle, setIsRegeneratingTitle] = useState(false);
  const [isRegeneratingAbstract, setIsRegeneratingAbstract] = useState(false);

  // Sync memberPrefill if it arrives asynchronously after mount (only when creating new)
  useEffect(() => {
    if (isEditing || !memberPrefill) return;
    setSpeakerName((prev) => prev || memberPrefill.name || "");
    setSpeakerEmail((prev) => prev || memberPrefill.email || "");
    setSpeakerPhone((prev) => prev || memberPrefill.phone || "");
    setSpeakerJobTitle((prev) => prev || memberPrefill.job_title || "");
    setSpeakerCompany((prev) => prev || memberPrefill.company || "");
    setSpeakerBio((prev) => prev || memberPrefill.bio || "");
    setSpeakerAvatarUrl((prev) => prev || memberPrefill.avatar_url || "");
    setSpeakerLinkedinUrl((prev) => prev || memberPrefill.linkedin_url || "");
    setSpeakerTwitterUrl((prev) => prev || memberPrefill.twitter_url || "");
    setSpeakerGithubUrl((prev) => prev || memberPrefill.github_url || "");
    setSpeakerPortfolioUrl((prev) => prev || memberPrefill.portfolio_url || "");
  }, [isEditing, memberPrefill]);

  const selectedFormatDuration = useMemo(() => {
    const matched = config.formats.find((f) => f.label === format || f.id === format);
    return matched?.duration_minutes ?? initialSubmission?.duration_minutes ?? 45;
  }, [config.formats, format, initialSubmission?.duration_minutes]);

  const handlePhotoFileSelect = (file: File | undefined) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Only JPEG, PNG, or WebP images are allowed.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Photo size must be under 5 MB.");
      return;
    }
    setCropFile(file);
  };

  const handleConfirmSpeakerPhoto = async (blob: Blob) => {
    setIsUploadingPhoto(true);
    try {
      const formData = new FormData();
      const file = new File([blob], `speaker-${Date.now()}.jpg`, { type: "image/jpeg" });
      formData.append("file", file);
      formData.append("eventId", eventId);

      const res = await fetch("/api/events/upload-cfp-photo", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as { success?: boolean; url?: string; error?: string };
      if (!res.ok || !json.url) {
        throw new Error(json.error || "Failed to upload speaker photo.");
      }

      setSpeakerAvatarUrl(json.url);
      toast.success("Speaker photo uploaded.");
      setCropFile(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload speaker photo.");
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const openTalkAiDialog = (target: "both" | "title" | "abstract" = "both") => {
    setTalkAiTarget(target);
    setTalkAiPrompt(title.trim());
    setTalkAiError("");
    setIsTalkAiDialogOpen(true);
  };

  const handleGenerateTalkFromDialog = async () => {
    const trimmedPrompt = talkAiPrompt.trim();
    if (!trimmedPrompt && !title.trim() && !abstract.trim()) {
      setTalkAiError("Please describe your talk idea, key technologies, or concept.");
      return;
    }

    setTalkAiError("");
    setIsGeneratingTalkAi(true);
    try {
      const res = await generateCfpTalkWithAiAction({
        eventId,
        inviteToken,
        targetField: talkAiTarget,
        topicPrompt: trimmedPrompt,
        currentTitle: title.trim(),
        currentAbstract: abstract.trim(),
        track,
        format,
        durationMinutes: selectedFormatDuration,
        level,
        language,
        speakerName: speakerName.trim(),
        speakerJobTitle: speakerJobTitle.trim(),
        speakerCompany: speakerCompany.trim(),
        speakerBio: speakerBio.trim(),
      });

      if (!res.success) {
        setTalkAiError(res.error || "Failed to generate talk details with AI.");
        return;
      }

      if (res.title) setTitle(res.title);
      if (res.abstract) setAbstract(res.abstract);
      setIsTalkAiDialogOpen(false);
      toast.success(
        talkAiTarget === "title"
          ? "Talk title generated with AI."
          : talkAiTarget === "abstract"
            ? "Talk abstract generated with AI."
            : "Talk title and abstract generated with AI.",
      );
    } catch (err) {
      setTalkAiError(err instanceof Error ? err.message : "Failed to generate talk details with AI.");
    } finally {
      setIsGeneratingTalkAi(false);
    }
  };

  const handleQuickRegenerateTitle = async () => {
    if (!title.trim() && !abstract.trim()) {
      openTalkAiDialog("title");
      return;
    }

    setIsRegeneratingTitle(true);
    try {
      const res = await generateCfpTalkWithAiAction({
        eventId,
        inviteToken,
        targetField: "title",
        topicPrompt: title.trim() || abstract.trim().slice(0, 300),
        currentTitle: title.trim(),
        currentAbstract: abstract.trim(),
        track,
        format,
        durationMinutes: selectedFormatDuration,
        level,
        language,
        speakerName: speakerName.trim(),
        speakerJobTitle: speakerJobTitle.trim(),
        speakerCompany: speakerCompany.trim(),
        speakerBio: speakerBio.trim(),
      });

      if (!res.success || !res.title) {
        toast.error(res.error || "Failed to regenerate talk title.");
        return;
      }
      setTitle(res.title);
      toast.success("Talk title regenerated with AI.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to regenerate talk title.");
    } finally {
      setIsRegeneratingTitle(false);
    }
  };

  const handleQuickRegenerateAbstract = async () => {
    if (!title.trim() && !abstract.trim()) {
      openTalkAiDialog("both");
      return;
    }

    setIsRegeneratingAbstract(true);
    try {
      const res = await generateCfpTalkWithAiAction({
        eventId,
        inviteToken,
        targetField: "abstract",
        topicPrompt: title.trim() || abstract.trim().slice(0, 300),
        currentTitle: title.trim(),
        currentAbstract: abstract.trim(),
        track,
        format,
        durationMinutes: selectedFormatDuration,
        level,
        language,
        speakerName: speakerName.trim(),
        speakerJobTitle: speakerJobTitle.trim(),
        speakerCompany: speakerCompany.trim(),
        speakerBio: speakerBio.trim(),
      });

      if (!res.success || !res.abstract) {
        toast.error(res.error || "Failed to generate talk abstract.");
        return;
      }
      setAbstract(res.abstract);
      toast.success(abstract.trim() ? "Talk abstract regenerated with AI." : "Talk abstract generated with AI.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate talk abstract.");
    } finally {
      setIsRegeneratingAbstract(false);
    }
  };

  const validateStep1 = (): boolean => {
    if (!speakerName.trim()) {
      toast.error("Full name is required.");
      return false;
    }
    if (!speakerEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(speakerEmail.trim())) {
      toast.error("Please enter a valid email address.");
      return false;
    }
    if (speakerBio.trim().length < 10) {
      toast.error("Speaker bio must be at least 10 characters.");
      return false;
    }
    if (speakerPortfolioUrl.trim() && !/^https?:\/\//i.test(speakerPortfolioUrl.trim())) {
      toast.error("Portfolio URL must start with http:// or https://");
      return false;
    }
    const a11yRes = validateAccessibilityInput(accessibility);
    if (!a11yRes.success) {
      toast.error(a11yRes.error);
      return false;
    }
    const ecoRes = resolveEcosystemDetailsForSubmit({
      ecosystem: speakerGoogleEcosystem,
      chapter: chapterDetails,
      gdeSelected,
      gdeOtherEnabled,
      gdeOtherText,
      includeGooglerDetails: false,
    });
    if (!ecoRes.valid) {
      setEcosystemDetailsError(ecoRes.error);
      toast.error(ecoRes.error);
      return false;
    }
    setEcosystemDetailsError("");
    return true;
  };

  const validateStep2 = (): boolean => {
    if (title.trim().length < 5) {
      toast.error("Talk title must be at least 5 characters.");
      return false;
    }
    if (!track.trim()) {
      toast.error("Please select a track.");
      return false;
    }
    if (!format.trim()) {
      toast.error("Please select a session format.");
      return false;
    }
    if (!level.trim()) {
      toast.error("Please select an audience level.");
      return false;
    }
    if (abstract.trim().length < 20) {
      toast.error("Talk abstract must be at least 20 characters.");
      return false;
    }
    if (slidesUrl.trim() && !/^https?:\/\//i.test(slidesUrl.trim())) {
      toast.error("Slides URL must start with http:// or https://");
      return false;
    }
    return true;
  };

  const validateStep3 = (): boolean => {
    if (config.allow_co_speakers) {
      for (let i = 0; i < coSpeakers.length; i++) {
        const cs = coSpeakers[i];
        if (!cs.name.trim()) {
          toast.error(`Co-Speaker #${i + 1}: Name is required.`);
          return false;
        }
        if (!cs.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cs.email.trim())) {
          toast.error(`Co-Speaker #${i + 1}: Valid email is required.`);
          return false;
        }
      }
    }

    for (const q of config.custom_questions ?? []) {
      if (!q.required) continue;
      const ans = customAnswers[q.id];
      const isEmpty =
        ans === undefined ||
        ans === null ||
        (typeof ans === "string" && ans.trim().length === 0) ||
        (Array.isArray(ans) && ans.length === 0);
      if (isEmpty) {
        toast.error(`Please answer the required question: "${q.label}"`);
        return false;
      }
    }
    return true;
  };

  const handleNext = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (step === 1 && validateStep1()) {
      setStep(2);
    } else if (step === 2 && validateStep2()) {
      setStep(3);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step !== 3 || isSubmitting) return;
    if (!validateStep1() || !validateStep2() || !validateStep3()) return;

    const tags = tagsInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 20);

    const ecoRes = resolveEcosystemDetailsForSubmit({
      ecosystem: speakerGoogleEcosystem,
      chapter: chapterDetails,
      gdeSelected,
      gdeOtherEnabled,
      gdeOtherText,
      includeGooglerDetails: false,
    });
    if (!ecoRes.valid) {
      setEcosystemDetailsError(ecoRes.error);
      toast.error(ecoRes.error);
      return;
    }

    const payload = {
      title: title.trim(),
      abstract: abstract.trim(),
      outline: outline.trim() || null,
      track: track.trim(),
      format: format.trim(),
      level: level.trim(),
      language: language.trim() || "Indonesian",
      duration_minutes: selectedFormatDuration,
      tags,
      slides_url: slidesUrl.trim() || null,
      custom_answers: customAnswers,
      speaker_name: speakerName.trim(),
      speaker_email: speakerEmail.trim(),
      speaker_phone: speakerPhone.trim() || null,
      speaker_job_title: speakerJobTitle.trim() || null,
      speaker_company: speakerCompany.trim() || null,
      speaker_bio: speakerBio.trim(),
      speaker_avatar_url: speakerAvatarUrl.trim() || null,
      speaker_linkedin_url: speakerLinkedinUrl.trim() || null,
      speaker_twitter_url: speakerTwitterUrl.trim() || null,
      speaker_github_url: speakerGithubUrl.trim() || null,
      speaker_portfolio_url: speakerPortfolioUrl.trim() || null,
      speaker_google_ecosystem: speakerGoogleEcosystem === "None / Independent" ? null : speakerGoogleEcosystem,
      speaker_google_ecosystem_details: speakerGoogleEcosystem === "None / Independent" ? null : ecoRes.details,
      co_speakers: config.allow_co_speakers ? coSpeakers : [],
      accessibility_status: accessibility.accessibility_status!,
      accessibility_needs: accessibility.accessibility_needs ?? [],
      accessibility_notes: accessibility.accessibility_notes,
    };

    setIsSubmitting(true);
    try {
      if (isEditing && initialSubmission) {
        const res = await updateOwnCfpProposalAction(initialSubmission.id, payload);
        if (!res.success) {
          toast.error(res.error || "Failed to update proposal.");
          return;
        }
        toast.success("Your proposal has been updated!");
        setSubmittedResult({ submissionId: initialSubmission.id, isEdit: true });
      } else {
        const res = await submitCfpProposalAction(eventId, payload, inviteToken);
        if (!res.success || !res.submissionId) {
          toast.error(res.error || "Failed to submit proposal.");
          return;
        }
        toast.success("Proposal submitted! We've received your talk.");
        setSubmittedResult({
          submissionId: res.submissionId,
          isEdit: false,
          emailSent: res.emailSent,
        });
      }
      router.refresh();
      onSuccess?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "An unexpected error occurred.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetForAnother = () => {
    setSubmittedResult(null);
    setStep(2);
    setTitle("");
    setAbstract("");
    setOutline("");
    setTagsInput("");
    setSlidesUrl("");
    setCoSpeakers([]);
    setCustomAnswers({});
  };

  if (submittedResult) {
    return (
      <Card className="border-emerald-500/30 bg-emerald-500/5 shadow-xs">
        <CardHeader className="space-y-2 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="size-6" />
          </div>
          <CardTitle className="text-xl">
            {submittedResult.isEdit ? "Proposal Updated" : "Proposal Submitted!"}
          </CardTitle>
          <CardDescription className="mx-auto max-w-md text-sm">
            {submittedResult.isEdit
              ? `Your changes for "${title}" have been saved.`
              : `Thank you for submitting "${title}" to ${eventTitle}. Our GDG Jakarta review team will evaluate your proposal and notify you via email.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-3 text-center">
          <Badge variant="outline" className="max-w-full break-all whitespace-normal font-mono text-xs">
            ID: {submittedResult.submissionId}
          </Badge>
          {submittedResult.emailSent && (
            <p className="break-words text-muted-foreground text-xs">
              A confirmation email has been sent to <span className="font-medium text-foreground">{speakerEmail}</span>.
            </p>
          )}
        </CardContent>
        <CardFooter className="flex flex-wrap justify-center gap-3 pt-2">
          <Button asChild>
            <Link href="/dashboard/member/my-events#proposals" className="gap-2">
              <Sparkles className="size-4" />
              View My Proposals
            </Link>
          </Button>
          {!submittedResult.isEdit && canSubmitAnother && (
            <Button type="button" variant="outline" onClick={handleResetForAnother}>
              Submit Another Proposal
            </Button>
          )}
          <Button asChild variant="ghost">
            <Link href={`/events/${eventId}`} className="gap-1.5">
              Back to Event
              <ExternalLink className="size-3.5" />
            </Link>
          </Button>
        </CardFooter>
      </Card>
    );
  }

  return (
    <Card className="border-border/70 bg-card shadow-xs">
      <CardHeader className="space-y-4 border-border/50 border-b pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <CardTitle className="text-lg sm:text-xl">
              {isEditing ? "Edit Talk Proposal" : "Submit a Talk Proposal"}
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm">
              {isEditing
                ? "Update your proposal details while the CFP window is still open."
                : "Complete the 3 steps below. Your GDG Jakarta member profile is pre-filled."}
            </CardDescription>
          </div>
          {isEditing && (
            <Badge variant="secondary" className="shrink-0 font-mono text-xs">
              Editing
            </Badge>
          )}
        </div>

        {/* Mobile-first 3-step stepper */}
        <nav aria-label="Proposal submission steps" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const isActive = step === s.id;
            const isCompleted = step > s.id;
            return (
              <button
                key={s.id}
                type="button"
                aria-current={isActive ? "step" : undefined}
                onClick={() => {
                  if (s.id < step) {
                    setStep(s.id);
                  } else if (s.id === 2 && step === 1 && validateStep1()) {
                    setStep(2);
                  } else if (s.id === 3 && step === 2 && validateStep2()) {
                    setStep(3);
                  }
                }}
                className={cn(
                  "flex min-w-0 items-center justify-start gap-2 rounded-xl border px-3 py-2.5 text-left transition-all sm:gap-1.5",
                  isActive
                    ? "border-primary bg-primary/10 text-primary shadow-2xs"
                    : isCompleted
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-border/60 bg-muted/30 text-muted-foreground hover:bg-muted/50",
                )}
              >
                <span
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded-full font-semibold text-[11px]",
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : isCompleted
                        ? "bg-emerald-600 text-white"
                        : "bg-muted text-muted-foreground",
                  )}
                >
                  {isCompleted ? "✓" : s.id}
                </span>
                <Icon className="size-3.5 shrink-0" />
                <span className="truncate font-medium text-xs">{s.title}</span>
              </button>
            );
          })}
        </nav>
      </CardHeader>

      <form onSubmit={handleSubmit}>
        <CardContent className="space-y-6 pt-6">
          {/* STEP 1: SPEAKER PROFILE & PHOTO */}
          {step === 1 && (
            <div className="space-y-5">
              {/* Headshot Upload */}
              <div className="flex flex-col gap-4 rounded-xl border border-border/60 bg-muted/20 p-4 sm:flex-row sm:items-center">
                <Avatar className="size-20 shrink-0 border border-border/70">
                  <AvatarImage src={speakerAvatarUrl || undefined} alt={speakerName || "Speaker headshot"} />
                  <AvatarFallback className="bg-primary/10 font-semibold text-lg text-primary">
                    {speakerName ? speakerName.slice(0, 2).toUpperCase() : "SP"}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1 space-y-2">
                  <div>
                    <h4 className="font-medium text-sm">Speaker Headshot</h4>
                    <p className="text-muted-foreground text-xs">
                      Square JPEG, PNG, or WebP (max 5 MB). Used for the event website if your talk is accepted.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 font-medium text-xs transition-colors hover:bg-muted">
                      {isUploadingPhoto ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Camera className="size-3.5 text-muted-foreground" />
                      )}
                      {speakerAvatarUrl ? "Change Photo" : "Upload Photo"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        disabled={isUploadingPhoto || isSubmitting}
                        onChange={(e) => {
                          handlePhotoFileSelect(e.target.files?.[0]);
                          e.currentTarget.value = "";
                        }}
                      />
                    </label>
                    {speakerAvatarUrl && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setSpeakerAvatarUrl("")}
                        className="h-8 text-xs text-muted-foreground"
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="speaker_name">
                    Full Name <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="speaker_name"
                    required
                    placeholder="e.g. Budi Santoso"
                    value={speakerName}
                    onChange={(e) => setSpeakerName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="speaker_email">
                    Email Address <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="speaker_email"
                    type="email"
                    required
                    placeholder="budi@example.com"
                    value={speakerEmail}
                    onChange={(e) => setSpeakerEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="speaker_job_title">Job Title / Role</Label>
                  <Input
                    id="speaker_job_title"
                    placeholder="e.g. Senior Cloud Architect"
                    value={speakerJobTitle}
                    onChange={(e) => setSpeakerJobTitle(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="speaker_company">Company / Organization</Label>
                  <Input
                    id="speaker_company"
                    placeholder="e.g. PT Tech Indonesia"
                    value={speakerCompany}
                    onChange={(e) => setSpeakerCompany(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="speaker_phone">Phone / WhatsApp</Label>
                  <Input
                    id="speaker_phone"
                    placeholder="+62 812-xxxx-xxxx"
                    value={speakerPhone}
                    onChange={(e) => setSpeakerPhone(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="speaker_google_ecosystem">Google Developer Ecosystem</Label>
                  <Select
                    value={speakerGoogleEcosystem}
                    onValueChange={(val) => {
                      setSpeakerGoogleEcosystem(val);
                      setEcosystemDetailsError("");
                    }}
                  >
                    <SelectTrigger id="speaker_google_ecosystem">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CFP_GOOGLE_ECOSYSTEM_OPTIONS.map((opt) => (
                        <SelectItem key={opt} value={opt}>
                          {opt}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {getEcosystemDetailKind(speakerGoogleEcosystem) !== "none" &&
                  getEcosystemDetailKind(speakerGoogleEcosystem) !== "googler" && (
                    <div className="sm:col-span-2">
                      <GoogleEcosystemDetailsField
                        ecosystem={speakerGoogleEcosystem}
                        chapterValue={chapterDetails}
                        onChapterChange={setChapterDetails}
                        gdeSelected={gdeSelected}
                        onGdeSelectedChange={(next) => {
                          setGdeSelected(next);
                          if (ecosystemDetailsError) setEcosystemDetailsError("");
                        }}
                        gdeOtherEnabled={gdeOtherEnabled}
                        onGdeOtherEnabledChange={(enabled) => {
                          setGdeOtherEnabled(enabled);
                          if (ecosystemDetailsError) setEcosystemDetailsError("");
                        }}
                        gdeOtherText={gdeOtherText}
                        onGdeOtherTextChange={(val) => {
                          setGdeOtherText(val);
                          if (ecosystemDetailsError) setEcosystemDetailsError("");
                        }}
                        showGooglerField={false}
                        error={ecosystemDetailsError}
                        disabled={isSubmitting}
                        idPrefix="cfp-eco"
                      />
                    </div>
                  )}
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="speaker_bio">
                    Speaker Bio <span className="text-destructive">*</span>
                  </Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsBioAiDialogOpen(true)}
                    disabled={isSubmitting}
                    className="h-6 gap-1 px-2 text-primary text-xs hover:text-primary"
                  >
                    <Sparkles className="size-3" />
                    {speakerBio.trim() ? "Regenerate with AI" : "Generate with AI"}
                  </Button>
                </div>
                <Textarea
                  id="speaker_bio"
                  required
                  rows={4}
                  placeholder="Share your background, areas of expertise, and previous speaking experience (min. 10 characters)..."
                  value={speakerBio}
                  onChange={(e) => setSpeakerBio(e.target.value)}
                />
              </div>

              <AccessibilityNeedsField value={accessibility} onChange={setAccessibility} />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="speaker_linkedin_url">LinkedIn URL</Label>
                  <Input
                    id="speaker_linkedin_url"
                    placeholder="https://linkedin.com/in/..."
                    value={speakerLinkedinUrl}
                    onChange={(e) => setSpeakerLinkedinUrl(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="speaker_github_url">GitHub URL</Label>
                  <Input
                    id="speaker_github_url"
                    placeholder="https://github.com/..."
                    value={speakerGithubUrl}
                    onChange={(e) => setSpeakerGithubUrl(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="speaker_twitter_url">X / Twitter URL</Label>
                  <Input
                    id="speaker_twitter_url"
                    placeholder="https://x.com/..."
                    value={speakerTwitterUrl}
                    onChange={(e) => setSpeakerTwitterUrl(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="speaker_portfolio_url">Website / Portfolio</Label>
                  <Input
                    id="speaker_portfolio_url"
                    placeholder="https://..."
                    value={speakerPortfolioUrl}
                    onChange={(e) => setSpeakerPortfolioUrl(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: TALK PROPOSAL */}
          {step === 2 && (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="talk_title">
                    Talk Title <span className="text-destructive">*</span>
                  </Label>
                  <div className="flex items-center gap-1">
                    {(title.trim() || abstract.trim()) && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleQuickRegenerateTitle}
                        disabled={isRegeneratingTitle || isRegeneratingAbstract || isGeneratingTalkAi || isSubmitting}
                        className="h-6 gap-1 px-2 text-primary text-xs hover:text-primary"
                        title="Regenerate title only without changing abstract"
                      >
                        {isRegeneratingTitle ? (
                          <Loader2 className="size-3 animate-spin" />
                        ) : (
                          <Sparkles className="size-3 text-primary" />
                        )}
                        Regenerate Title
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => openTalkAiDialog("both")}
                      disabled={isGeneratingTalkAi || isRegeneratingTitle || isRegeneratingAbstract || isSubmitting}
                      className="h-6 gap-1 px-2 text-muted-foreground text-xs hover:text-foreground"
                      title="Generate both title and abstract from a talk idea"
                    >
                      {isGeneratingTalkAi ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <Sparkles className="size-3" />
                      )}
                      Generate with AI
                    </Button>
                  </div>
                </div>
                <Input
                  id="talk_title"
                  required
                  placeholder="e.g. Building Resilient AI Agents with Gemini & Cloud Run"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="talk_track">
                    Track <span className="text-destructive">*</span>
                  </Label>
                  <Select value={track} onValueChange={setTrack}>
                    <SelectTrigger id="talk_track">
                      <SelectValue placeholder="Select track" />
                    </SelectTrigger>
                    <SelectContent>
                      {config.tracks.map((t) => (
                        <SelectItem key={t} value={t}>
                          {t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="talk_format">
                    Session Format <span className="text-destructive">*</span>
                  </Label>
                  <Select value={format} onValueChange={setFormat}>
                    <SelectTrigger id="talk_format">
                      <SelectValue placeholder="Select format" />
                    </SelectTrigger>
                    <SelectContent>
                      {config.formats.map((f) => (
                        <SelectItem key={f.id} value={f.label}>
                          {f.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="talk_level">
                    Audience Level <span className="text-destructive">*</span>
                  </Label>
                  <Select value={level} onValueChange={setLevel}>
                    <SelectTrigger id="talk_level">
                      <SelectValue placeholder="Select level" />
                    </SelectTrigger>
                    <SelectContent>
                      {config.audience_levels.map((lvl) => (
                        <SelectItem key={lvl} value={lvl}>
                          {lvl}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="talk_language">Presentation Language</Label>
                  <Select value={language} onValueChange={setLanguage}>
                    <SelectTrigger id="talk_language">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LANGUAGE_OPTIONS.map((lang) => (
                        <SelectItem key={lang} value={lang}>
                          {lang}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="talk_abstract">
                    Talk Abstract <span className="text-destructive">*</span>
                  </Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleQuickRegenerateAbstract}
                    disabled={isRegeneratingAbstract || isRegeneratingTitle || isGeneratingTalkAi || isSubmitting}
                    className="h-6 gap-1 px-2 text-primary text-xs hover:text-primary"
                    title="Generate or regenerate talk abstract using AI"
                  >
                    {isRegeneratingAbstract ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <Sparkles className="size-3 text-primary" />
                    )}
                    {abstract.trim() ? "Regenerate with AI" : "Generate with AI"}
                  </Button>
                </div>
                <Textarea
                  id="talk_abstract"
                  required
                  rows={5}
                  placeholder="Describe what your talk covers and what attendees will learn (min. 20 characters). This will be published on the event agenda if accepted."
                  value={abstract}
                  onChange={(e) => setAbstract(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="talk_outline">Session Outline & Key Takeaways (Reviewer Only)</Label>
                <Textarea
                  id="talk_outline"
                  rows={4}
                  placeholder="Optional detailed breakdown, live demo plan, or timing structure for the review committee..."
                  value={outline}
                  onChange={(e) => setOutline(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="talk_tags">Topic Tags (Comma-separated)</Label>
                  <Input
                    id="talk_tags"
                    placeholder="e.g. Gemini, Cloud Run, TypeScript"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="talk_slides_url">Draft Slides / Repo URL (Optional)</Label>
                  <Input
                    id="talk_slides_url"
                    placeholder="https://..."
                    value={slidesUrl}
                    onChange={(e) => setSlidesUrl(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: CO-SPEAKERS & CUSTOM QUESTIONS */}
          {step === 3 && (
            <div className="space-y-6">
              {config.allow_co_speakers ? (
                <CfpCoSpeakersField
                  eventId={eventId}
                  value={coSpeakers}
                  onChange={setCoSpeakers}
                  maxCoSpeakers={config.max_co_speakers ?? 2}
                  disabled={isSubmitting}
                />
              ) : (
                <div className="rounded-xl border border-border/60 bg-muted/20 p-4 text-muted-foreground text-xs">
                  Solo speaker submissions only for this event.
                </div>
              )}

              {(config.custom_questions?.length ?? 0) > 0 && (
                <div className="space-y-4 border-border/60 border-t pt-5">
                  <div>
                    <h4 className="font-semibold text-sm">Additional Questions</h4>
                    <p className="text-muted-foreground text-xs">
                      Please answer the organizer&apos;s event-specific questions below.
                    </p>
                  </div>

                  <div className="space-y-4">
                    {config.custom_questions.map((q) => (
                      <CustomQuestionField
                        key={q.id}
                        question={q}
                        value={customAnswers[q.id]}
                        onChange={(val) => setCustomAnswers((prev) => ({ ...prev, [q.id]: val }))}
                      />
                    ))}
                  </div>
                </div>
              )}

              {!config.allow_co_speakers && (config.custom_questions?.length ?? 0) === 0 && (
                <div className="rounded-xl border border-border/60 bg-muted/20 p-5 text-center">
                  <p className="font-medium text-sm">Ready to Submit!</p>
                  <p className="mt-1 text-muted-foreground text-xs">
                    Review your speaker profile and talk details, then click{" "}
                    {isEditing ? "Save Changes" : "Submit Proposal"}.
                  </p>
                </div>
              )}
            </div>
          )}
        </CardContent>

        <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-border/50 border-t pt-5">
          <div>
            {step > 1 && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                disabled={isSubmitting}
                className="gap-1.5"
              >
                <ArrowLeft className="size-4" />
                Back
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Distinct keys prevent React from reusing the DOM button and mutating type="button" to "submit" mid-click */}
            {step < 3 ? (
              <Button key="next-step" type="button" onClick={handleNext} className="gap-1.5">
                Next Step
                <ArrowRight className="size-4" />
              </Button>
            ) : (
              <Button key="submit-proposal" type="submit" disabled={isSubmitting} className="gap-1.5">
                {isSubmitting ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                {isSubmitting
                  ? isEditing
                    ? "Saving..."
                    : "Submitting..."
                  : isEditing
                    ? "Save Changes"
                    : "Submit Proposal"}
              </Button>
            )}
          </div>
        </CardFooter>
      </form>

      <AdjustImageDialog
        open={cropFile !== null}
        onOpenChange={(open) => {
          if (!open) setCropFile(null);
        }}
        imageFile={cropFile}
        aspectRatio={1}
        onConfirm={handleConfirmSpeakerPhoto}
      />

      <SpeakerBioAiDialog
        open={isBioAiDialogOpen}
        onOpenChange={setIsBioAiDialogOpen}
        initialFullName={speakerName}
        initialWebsiteUrl={speakerPortfolioUrl}
        initialLinkedinUrl={speakerLinkedinUrl}
        jobTitle={speakerJobTitle}
        company={speakerCompany}
        hasExistingBio={Boolean(speakerBio.trim())}
        onGenerate={async ({ fullName: inputName, websiteUrl: inputWebsite, linkedinUrl: inputLinkedin }) =>
          generateCfpSpeakerBioWithAiAction({
            eventId,
            inviteToken,
            fullName: inputName,
            websiteUrl: inputWebsite || undefined,
            linkedinUrl: inputLinkedin || undefined,
            jobTitle: speakerJobTitle.trim() || undefined,
            company: speakerCompany.trim() || undefined,
            googleEcosystem: speakerGoogleEcosystem === "None / Independent" ? undefined : speakerGoogleEcosystem,
            githubUrl: speakerGithubUrl.trim() || undefined,
            twitterUrl: speakerTwitterUrl.trim() || undefined,
            currentBio: speakerBio.trim() || undefined,
          })
        }
        onApply={(result) => {
          setSpeakerBio(result.bio);
          if (!speakerName.trim() && result.fullName) setSpeakerName(result.fullName);
          if (result.websiteUrl) setSpeakerPortfolioUrl(result.websiteUrl);
          if (result.linkedinUrl) setSpeakerLinkedinUrl(result.linkedinUrl);
          const sourceLabel = result.sourcesUsed.length > 0 ? ` (${result.sourcesUsed.join(" + ")})` : "";
          toast.success(
            `Speaker bio generated with AI${sourceLabel}.`,
            result.warning ? { description: result.warning } : undefined,
          );
        }}
      />

      <Dialog
        open={isTalkAiDialogOpen}
        onOpenChange={(next) => (!isGeneratingTalkAi ? setIsTalkAiDialogOpen(next) : undefined)}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="size-4 text-primary" />
              Generate Talk with AI
            </DialogTitle>
            <DialogDescription>
              Describe your talk idea or rough notes. AI tailors the output to your selected track, session format,
              audience level, and presentation language.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>What to generate</Label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "both", label: "Title & Abstract" },
                    { id: "title", label: "Title Only" },
                    { id: "abstract", label: "Abstract Only" },
                  ] as const
                ).map((option) => (
                  <Button
                    key={option.id}
                    type="button"
                    size="sm"
                    variant={talkAiTarget === option.id ? "default" : "outline"}
                    onClick={() => setTalkAiTarget(option.id)}
                    disabled={isGeneratingTalkAi}
                    className="text-xs"
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cfp_ai_topic_prompt">Talk idea, concept, or notes</Label>
              <Textarea
                id="cfp_ai_topic_prompt"
                rows={4}
                placeholder="e.g. How we built a multi-agent customer support pipeline with Gemini and Cloud Run, focusing on latency, guardrails, and live demo..."
                value={talkAiPrompt}
                disabled={isGeneratingTalkAi}
                onChange={(e) => {
                  setTalkAiPrompt(e.target.value);
                  if (talkAiError) setTalkAiError("");
                }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/60 bg-muted/30 p-3">
              <span className="mr-1 font-medium text-muted-foreground text-xs">Context:</span>
              {track && (
                <Badge variant="secondary" className="text-xs">
                  {track}
                </Badge>
              )}
              {format && (
                <Badge variant="secondary" className="text-xs">
                  {format}
                </Badge>
              )}
              {level && (
                <Badge variant="outline" className="text-xs">
                  {level}
                </Badge>
              )}
              {language && (
                <Badge variant="outline" className="text-xs">
                  {language}
                </Badge>
              )}
            </div>

            {talkAiError && (
              <p role="alert" className="font-medium text-destructive text-xs">
                {talkAiError}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsTalkAiDialogOpen(false)}
              disabled={isGeneratingTalkAi}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleGenerateTalkFromDialog}
              disabled={isGeneratingTalkAi}
              className="gap-1.5"
            >
              {isGeneratingTalkAi ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              {isGeneratingTalkAi ? "Generating..." : "Generate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function CustomQuestionField({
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
      <Label htmlFor={`q-${question.id}`} className="text-sm">
        {question.label}
        {question.required && <span className="ml-1 text-destructive">*</span>}
      </Label>
      {question.description && <p className="text-muted-foreground text-xs">{question.description}</p>}

      {question.type === "textarea" ? (
        <Textarea
          id={`q-${question.id}`}
          rows={3}
          placeholder={question.placeholder || "Your answer..."}
          value={stringVal}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : question.type === "select" ? (
        <Select value={stringVal} onValueChange={onChange}>
          <SelectTrigger id={`q-${question.id}`}>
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
              <RadioGroupItem value={opt} id={`q-${question.id}-${opt}`} className="mt-0.5 shrink-0" />
              <Label htmlFor={`q-${question.id}-${opt}`} className="break-words font-normal text-sm leading-snug">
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
                  id={`q-${question.id}-${opt}`}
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
                <Label htmlFor={`q-${question.id}-${opt}`} className="break-words font-normal text-sm leading-snug">
                  {opt}
                </Label>
              </div>
            );
          })}
        </div>
      ) : (
        <Input
          id={`q-${question.id}`}
          placeholder={question.placeholder || "Your answer..."}
          value={stringVal}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );
}
