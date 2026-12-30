"use client";

import { useEffect, useMemo, useState } from "react";

import Link from "next/link";

import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  MapPin,
  QrCode,
  ShieldCheck,
  Ticket,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";

import { AccessibilityNeedsField } from "@/components/accessibility-needs-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  ACCESSIBILITY_NOTES_MAX_LENGTH,
  type AccessibilityFields,
  validateAccessibilityInput,
  validateFeedbackAccessibilityInput,
} from "@/lib/accessibility/schema";
import type { FeedbackClaimPassSummary } from "@/lib/events/feedback-claims";
import { formatOtherAnswer, isOtherOption, parseOtherAnswer } from "@/lib/events/question-validator";
import type { CustomQuestion, FeedbackFormSectionConfig } from "@/lib/firestore/types";
import { cn } from "@/lib/utils";
import { type PublicFeedbackFormPayload, submitFeedbackResponseAction } from "@/server/feedback-actions";
import { useAuthStore } from "@/stores/auth/auth-provider";

import { FeedbackClaimPassCard } from "./feedback-claim-pass-card";

type AnswerValue = string | number | string[] | Record<string, string>;

interface PublicFeedbackFormProps {
  payload: PublicFeedbackFormPayload;
}

interface QuestionSectionGroup {
  id: string;
  title: string;
  description?: string;
  questions: CustomQuestion[];
}

function formatEventDate(dateStr?: string): string | null {
  if (!dateStr) return null;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(parsed);
}

function groupQuestionsBySection(
  questions: CustomQuestion[],
  sections?: FeedbackFormSectionConfig[],
): QuestionSectionGroup[] {
  const sectionMap = new Map<string, QuestionSectionGroup>();
  const orderedGroups: QuestionSectionGroup[] = [];

  for (const sec of sections ?? []) {
    const group: QuestionSectionGroup = {
      id: sec.id,
      title: sec.title,
      description: sec.description,
      questions: [],
    };
    sectionMap.set(sec.id, group);
    sectionMap.set(sec.title.toLowerCase(), group);
    orderedGroups.push(group);
  }

  const ungrouped: CustomQuestion[] = [];

  for (const q of questions) {
    const key = q.section?.trim();
    if (key) {
      const target = sectionMap.get(key) ?? sectionMap.get(key.toLowerCase());
      if (target) {
        target.questions.push(q);
        continue;
      }
      const adHocId = `sec_${key.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
      let adHoc = sectionMap.get(adHocId);
      if (!adHoc) {
        adHoc = { id: adHocId, title: key, questions: [] };
        sectionMap.set(adHocId, adHoc);
        sectionMap.set(key.toLowerCase(), adHoc);
        orderedGroups.push(adHoc);
      }
      adHoc.questions.push(q);
    } else {
      ungrouped.push(q);
    }
  }

  const nonEmptyGroups = orderedGroups.filter((g) => g.questions.length > 0);
  if (ungrouped.length > 0) {
    nonEmptyGroups.push({
      id: "general",
      title: nonEmptyGroups.length > 0 ? "Additional Feedback" : "Feedback Questions",
      questions: ungrouped,
    });
  }

  return nonEmptyGroups;
}

export function PublicFeedbackForm({ payload }: PublicFeedbackFormProps) {
  const { event, audience, form } = payload;
  const user = useAuthStore((s) => s.user);

  // Privacy & contact consent state (anonymous by default)
  const [isAnonymous, setIsAnonymous] = useState<boolean>(true);
  const [contactConsent, setContactConsent] = useState<boolean>(false);
  const [respondentName, setRespondentName] = useState<string>("");
  const [respondentEmail, setRespondentEmail] = useState<string>("");

  // Honeypot trap
  const [honeypot, setHoneypot] = useState<string>("");

  // Form answers & errors
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [otherInputs, setOtherInputs] = useState<Record<string, string>>({});
  const [accessibilityFields, setAccessibilityFields] = useState<AccessibilityFields>({});
  const [accessibilityRating, setAccessibilityRating] = useState<number | undefined>(undefined);
  const [accessibilityFeedback, setAccessibilityFeedback] = useState<string>("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isSubmitted, setIsSubmitted] = useState<boolean>(false);

  // Hybrid Merch Claim Pass (Option 1 + Option 2)
  const [claimLookup, setClaimLookup] = useState<string>("");
  const [submittedClaimPass, setSubmittedClaimPass] = useState<FeedbackClaimPassSummary | null>(null);
  const [savedClaimPass, setSavedClaimPass] = useState<FeedbackClaimPassSummary | null>(null);
  const [showSavedPass, setShowSavedPass] = useState<boolean>(false);

  useEffect(() => {
    if (audience !== "attendee") return;
    try {
      const params = new URLSearchParams(window.location.search);
      const regParam = params.get("reg")?.trim();
      if (regParam) {
        setClaimLookup((prev) => (prev ? prev : regParam));
      }
      const raw = window.localStorage.getItem(`gdg_feedback_claim_${event.id}_${audience}`);
      if (raw) {
        const parsed = JSON.parse(raw) as FeedbackClaimPassSummary;
        if (parsed?.code) setSavedClaimPass(parsed);
      }
    } catch {
      // Ignore storage/URL errors
    }
  }, [audience, event.id]);

  useEffect(() => {
    if (audience === "attendee" && user?.email) {
      setClaimLookup((prev) => (prev.trim() === "" ? user.email || "" : prev));
    }
  }, [audience, user]);

  // Prefill name & email ONLY when user explicitly selects "Share Name & Email"
  useEffect(() => {
    if (!isAnonymous && user) {
      setRespondentName((prev) => (prev.trim() === "" && user.name ? user.name : prev));
      setRespondentEmail((prev) => (prev.trim() === "" && user.email ? user.email : prev));
    }
  }, [isAnonymous, user]);

  const sectionGroups = useMemo(
    () => groupQuestionsBySection(form.questions ?? [], form.sections),
    [form.questions, form.sections],
  );

  const formattedDate = useMemo(() => formatEventDate(event.start_date), [event.start_date]);

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const setAnswer = (questionId: string, value: AnswerValue | undefined) => {
    setAnswers((prev) => {
      const next = { ...prev };
      if (value === undefined) {
        delete next[questionId];
      } else {
        next[questionId] = value;
      }
      return next;
    });
    clearFieldError(questionId);
  };

  const handleSelectPrivacyMode = (anonymous: boolean) => {
    setIsAnonymous(anonymous);
    if (anonymous) {
      setContactConsent(false);
      clearFieldError("__name__");
      clearFieldError("__email__");
      clearFieldError("__consent__");
    }
  };

  const validateForm = (): string | null => {
    const errors: Record<string, string> = {};

    if (!isAnonymous) {
      if (!respondentName.trim()) {
        errors.__name__ = "Please enter your name or switch to anonymous submission.";
      }
      if (!respondentEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(respondentEmail.trim())) {
        errors.__email__ = "Please enter a valid email address.";
      }
      if (!contactConsent) {
        errors.__consent__ = "Please confirm consent so GDG Jakarta organizers may contact you.";
      }
    }

    for (const q of form.questions ?? []) {
      const ans = answers[q.id];

      if (q.type === "rating_grid") {
        const gridMap = ans && typeof ans === "object" && !Array.isArray(ans) ? (ans as Record<string, string>) : {};
        const rows = q.grid_rows ?? [];
        if (q.required) {
          if (rows.length > 0) {
            const missingRow = rows.find((row) => !gridMap[row]?.trim());
            if (missingRow) {
              errors[q.id] = `Please rate "${missingRow}".`;
            }
          } else if (Object.keys(gridMap).length === 0) {
            errors[q.id] = "This question is required.";
          }
        }
        continue;
      }

      if (q.type === "checkbox" || q.type === "multiselect") {
        const selected = Array.isArray(ans) ? ans : [];
        if (q.required && selected.length === 0) {
          errors[q.id] = "Please select at least one option.";
          continue;
        }
        const hasOtherSelected = selected.some(
          (item) => isOtherOption(item) || item.toLowerCase().startsWith("other:"),
        );
        if (hasOtherSelected && !(otherInputs[q.id] ?? "").trim()) {
          const parsed = selected.map((item) => parseOtherAnswer(item)).find((p) => p.isOther);
          if (!parsed?.customText) {
            errors[q.id] = "Please specify your response for 'Other'.";
          }
        }
        continue;
      }

      if (q.type === "linear_scale") {
        if (q.required && (typeof ans !== "number" || !Number.isFinite(ans))) {
          errors[q.id] = "Please select a rating.";
        }
        continue;
      }

      const strVal = typeof ans === "string" ? ans.trim() : "";
      if (q.required && !strVal) {
        errors[q.id] = "This question is required.";
        continue;
      }

      if ((q.type === "radio" || q.type === "select") && strVal) {
        const parsed = parseOtherAnswer(strVal);
        if (parsed.isOther && !parsed.customText && !(otherInputs[q.id] ?? "").trim()) {
          errors[q.id] = "Please specify your response for 'Other'.";
        }
      }
    }

    const accRes = validateAccessibilityInput(accessibilityFields);
    if (!accRes.success) {
      errors.accessibility_needs = accRes.error;
    }

    const fbAccRes = validateFeedbackAccessibilityInput({
      accessibility_rating: accessibilityRating,
      accessibility_feedback: accessibilityFeedback,
    });
    if (!fbAccRes.success) {
      if (accessibilityFeedback.trim().length > ACCESSIBILITY_NOTES_MAX_LENGTH) {
        errors.accessibility_feedback = fbAccRes.error;
      } else {
        errors.accessibility_rating = fbAccRes.error;
      }
    }

    setFieldErrors(errors);
    const firstErrorKey = Object.keys(errors)[0] ?? null;
    return firstErrorKey;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isSubmitted) return;

    const firstErrorKey = validateForm();
    if (firstErrorKey) {
      toast.error("Please complete all required fields.");
      requestAnimationFrame(() => {
        const el = document.querySelector(`[data-error-key="${CSS.escape(firstErrorKey)}"]`);
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      return;
    }

    setIsSubmitting(true);

    try {
      const resolvedClaimLookup =
        audience === "attendee"
          ? claimLookup.trim() || (!isAnonymous ? respondentEmail.trim() : "") || undefined
          : undefined;

      const res = await submitFeedbackResponseAction({
        event_id: event.id,
        event_title: event.title,
        audience,
        is_anonymous: isAnonymous,
        contact_consent: isAnonymous ? false : contactConsent,
        ...(isAnonymous
          ? {}
          : {
              respondent_name: respondentName.trim(),
              respondent_email: respondentEmail.trim(),
            }),
        ...(resolvedClaimLookup ? { claim_lookup: resolvedClaimLookup } : {}),
        accessibility_status: accessibilityFields.accessibility_status,
        accessibility_needs: accessibilityFields.accessibility_needs,
        accessibility_notes: accessibilityFields.accessibility_notes,
        accessibility_rating: accessibilityRating,
        accessibility_feedback: accessibilityFeedback,
        answers,
        honeypot,
      });

      if (!res.success) {
        const errMsg = res.error || "Unable to submit your feedback. Please try again.";
        toast.error(errMsg);
        return;
      }

      if (res.claimPass) {
        setSubmittedClaimPass(res.claimPass);
        try {
          window.localStorage.setItem(`gdg_feedback_claim_${event.id}_${audience}`, JSON.stringify(res.claimPass));
        } catch {
          // Ignore storage errors
        }
      }

      setIsSubmitted(true);
      toast.success("Thank you! Your feedback has been submitted.");
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Something went wrong while submitting.";
      toast.error(errMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isSubmitted) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 px-4 py-10 sm:py-14">
        <Card className="border-emerald-500/30 bg-card shadow-sm">
          <CardContent className="flex flex-col items-center space-y-4 py-10 text-center">
            <div className="flex size-14 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="size-8" />
            </div>
            <div className="space-y-1.5">
              <Badge variant="secondary" className="mb-1">
                {audience === "speaker" ? "Speaker Feedback" : "Attendee Feedback"}
              </Badge>
              <h1 className="break-words font-bold text-2xl text-foreground tracking-tight">Feedback Submitted!</h1>
              <p className="break-words font-medium text-muted-foreground text-sm">{event.title}</p>
            </div>
            <p className="max-w-md break-words text-muted-foreground text-sm leading-relaxed">
              {form.thank_you_message ||
                "Thank you for sharing your feedback with GDG Jakarta! Your insights help us make our community events even better."}
            </p>
            <div className="pt-2">
              <Button asChild>
                <Link href={`/events/${event.id}`}>
                  <ArrowLeft className="mr-2 size-4" />
                  Return to Event Page
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        {submittedClaimPass ? <FeedbackClaimPassCard eventTitle={event.title} claimPass={submittedClaimPass} /> : null}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="mx-auto max-w-2xl space-y-6 px-4 py-8">
      {audience === "attendee" && savedClaimPass ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs">
            <div className="flex min-w-0 items-center gap-2 text-emerald-700 dark:text-emerald-400">
              <QrCode className="size-4 shrink-0" />
              <span className="break-words">
                You already have a Merch Claim Pass (<strong className="break-all font-mono">{savedClaimPass.code}</strong>) on
                this device.
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowSavedPass((v) => !v)}
              className="h-7 shrink-0 text-xs"
            >
              {showSavedPass ? "Hide Pass" : "View My Merch Claim Pass"}
            </Button>
          </div>
          {showSavedPass ? <FeedbackClaimPassCard eventTitle={event.title} claimPass={savedClaimPass} /> : null}
        </div>
      ) : null}
      {/* Hidden honeypot field */}
      <input
        type="text"
        name="website"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        autoComplete="off"
        tabIndex={-1}
        aria-hidden="true"
        className="pointer-events-none fixed top-0 -left-[9999px] h-0 w-0 opacity-0"
      />

      {/* Top Back Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground hover:text-foreground">
          <Link href={`/events/${event.id}`}>
            <ArrowLeft className="mr-1.5 size-4" />
            Back to Event
          </Link>
        </Button>
        <Badge variant="secondary">{audience === "speaker" ? "Speaker Feedback" : "Attendee Feedback"}</Badge>
      </div>

      {/* Event & Form Header Card */}
      <Card className="border-t-4 border-t-primary">
        <CardHeader className="space-y-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground text-xs">
            <span className="break-words font-medium text-primary">{event.title}</span>
            {formattedDate && (
              <span className="inline-flex items-center gap-1">
                <Calendar className="size-3.5 shrink-0" />
                {formattedDate}
              </span>
            )}
            {event.venue_name && (
              <span className="inline-flex min-w-0 items-center gap-1 break-words">
                <MapPin className="size-3.5 shrink-0" />
                {event.venue_name}
              </span>
            )}
          </div>
          <CardTitle className="break-words font-bold text-2xl tracking-tight">{form.title}</CardTitle>
          {form.description && (
            <CardDescription className="break-words text-sm leading-relaxed">{form.description}</CardDescription>
          )}
        </CardHeader>
      </Card>

      {/* Privacy & Contact Consent Gate */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-4 text-primary" />
            Privacy &amp; Contact Preference
          </CardTitle>
          <CardDescription>
            Choose whether to submit anonymously or share your contact details with GDG Jakarta organizers.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="Privacy preference">
            <button
              type="button"
              aria-pressed={isAnonymous}
              onClick={() => handleSelectPrivacyMode(true)}
              className={cn(
                "flex flex-col items-start gap-2 rounded-xl border p-4 text-left shadow-2xs transition-all",
                isAnonymous
                  ? "border-primary bg-primary/5 ring-1 ring-primary"
                  : "border-border bg-card hover:bg-muted/40",
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-2 break-words font-semibold text-foreground text-sm">
                  <span
                    className={cn(
                      "flex size-7 shrink-0 items-center justify-center rounded-lg transition-colors",
                      isAnonymous ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
                    )}
                  >
                    <Lock className="size-3.5" />
                  </span>
                  Submit Anonymously
                </span>
                <span
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded-full border-2 bg-background transition-colors",
                    isAnonymous ? "border-primary" : "border-muted-foreground/35",
                  )}
                >
                  {isAnonymous ? <span className="size-2.5 rounded-full bg-primary" /> : null}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">Your name and email are not collected or stored.</p>
            </button>

            <button
              type="button"
              aria-pressed={!isAnonymous}
              onClick={() => handleSelectPrivacyMode(false)}
              className={cn(
                "flex flex-col items-start gap-2 rounded-xl border p-4 text-left shadow-2xs transition-all",
                !isAnonymous
                  ? "border-primary bg-primary/5 ring-1 ring-primary"
                  : "border-border bg-card hover:bg-muted/40",
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-2 break-words font-semibold text-foreground text-sm">
                  <span
                    className={cn(
                      "flex size-7 shrink-0 items-center justify-center rounded-lg transition-colors",
                      !isAnonymous ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
                    )}
                  >
                    <UserCheck className="size-3.5" />
                  </span>
                  Share Name &amp; Email
                </span>
                <span
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded-full border-2 bg-background transition-colors",
                    !isAnonymous ? "border-primary" : "border-muted-foreground/35",
                  )}
                >
                  {!isAnonymous ? <span className="size-2.5 rounded-full bg-primary" /> : null}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">Allow organizers to follow up on your feedback.</p>
            </button>
          </fieldset>

          {isAnonymous ? (
            <div className="flex items-center gap-2 rounded-md border border-border/60 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              <Lock className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                Zero-PII mode active: no name, email, or personal identifiers will be saved with your response.
              </span>
            </div>
          ) : (
            <div className="space-y-4 rounded-lg border border-border bg-muted/20 p-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field data-invalid={Boolean(fieldErrors.__name__)} data-error-key="__name__">
                  <FieldLabel htmlFor="feedback-respondent-name">
                    Full Name <span className="text-destructive">*</span>
                  </FieldLabel>
                  <Input
                    id="feedback-respondent-name"
                    type="text"
                    placeholder="Your full name"
                    value={respondentName}
                    onChange={(e) => {
                      setRespondentName(e.target.value);
                      clearFieldError("__name__");
                    }}
                    aria-invalid={Boolean(fieldErrors.__name__)}
                  />
                  {fieldErrors.__name__ && <FieldError>{fieldErrors.__name__}</FieldError>}
                </Field>

                <Field data-invalid={Boolean(fieldErrors.__email__)} data-error-key="__email__">
                  <FieldLabel htmlFor="feedback-respondent-email">
                    Email Address <span className="text-destructive">*</span>
                  </FieldLabel>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="feedback-respondent-email"
                      type="email"
                      placeholder="you@example.com"
                      value={respondentEmail}
                      onChange={(e) => {
                        setRespondentEmail(e.target.value);
                        clearFieldError("__email__");
                      }}
                      className="pl-8"
                      aria-invalid={Boolean(fieldErrors.__email__)}
                    />
                  </div>
                  {fieldErrors.__email__ && <FieldError>{fieldErrors.__email__}</FieldError>}
                </Field>
              </div>

              <div className="space-y-1.5" data-error-key="__consent__">
                <label
                  htmlFor="feedback-contact-consent"
                  className={cn(
                    "flex cursor-pointer items-start gap-2.5 rounded-md border p-3 text-xs transition-colors",
                    contactConsent ? "border-primary/50 bg-primary/5" : "border-border bg-card",
                    fieldErrors.__consent__ && "border-destructive",
                  )}
                >
                  <Checkbox
                    id="feedback-contact-consent"
                    checked={contactConsent}
                    onCheckedChange={(checked) => {
                      setContactConsent(checked === true);
                      clearFieldError("__consent__");
                    }}
                    aria-invalid={Boolean(fieldErrors.__consent__)}
                    className="mt-0.5"
                  />
                  <span className="leading-relaxed text-foreground">
                    I agree that GDG Jakarta organizers may contact me regarding my feedback for further insights{" "}
                    <span className="text-destructive">*</span>
                  </span>
                </label>
                {fieldErrors.__consent__ && (
                  <p className="text-xs font-medium text-destructive">{fieldErrors.__consent__}</p>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {audience === "attendee" ? (
        <Card className="border-dashed">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <Ticket className="size-4 text-primary" />
              Merchandise Claim Verification (Optional)
            </CardTitle>
            <CardDescription className="text-xs">
              Enter your registered email or ticket code to link a <strong>Feedback Completed</strong> badge to your
              Event Ticket QR (never linked to your anonymous answers). Or leave blank to get a standalone QR pass.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Input
              id="feedback-claim-lookup"
              type="text"
              placeholder="Registered email or ticket code (e.g. GOOGA...)"
              value={claimLookup}
              onChange={(e) => setClaimLookup(e.target.value)}
            />
          </CardContent>
        </Card>
      ) : null}

      {/* Sectioned Feedback Questions */}
      {sectionGroups.map((group) => (
        <Card key={group.id}>
          <CardHeader className="pb-4">
            <CardTitle className="text-lg">{group.title}</CardTitle>
            {group.description && <CardDescription>{group.description}</CardDescription>}
          </CardHeader>
          <CardContent className="space-y-6">
            {group.questions.map((q) => (
              <QuestionField
                key={q.id}
                question={q}
                value={answers[q.id]}
                otherText={otherInputs[q.id]}
                error={fieldErrors[q.id]}
                onChange={(val) => setAnswer(q.id, val)}
                onOtherTextChange={(txt) => {
                  setOtherInputs((prev) => ({ ...prev, [q.id]: txt }));
                  clearFieldError(q.id);
                }}
              />
            ))}
          </CardContent>
        </Card>
      ))}

      {/* Built-in Accessibility & Inclusion Section */}
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-lg">Accessibility &amp; Inclusion</CardTitle>
          <CardDescription>Help us understand accessibility needs and barriers at GDG Jakarta events.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div data-error-key="accessibility_needs">
            <AccessibilityNeedsField
              value={accessibilityFields}
              onChange={(next) => {
                setAccessibilityFields(next);
                clearFieldError("accessibility_needs");
              }}
              error={fieldErrors.accessibility_needs}
              privacyNote="Anonymous & confidential — used only in aggregate to improve accessibility at future GDG Jakarta events."
              idPrefix="feedback-accessibility"
            />
          </div>

          <div className="space-y-2.5" data-error-key="accessibility_rating">
            <Label className="text-sm font-medium leading-snug">
              How accessible and inclusive was this event experience for you?{" "}
              <span className="text-destructive">*</span>
            </Label>
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3, 4, 5].map((num) => {
                const selected = accessibilityRating === num;
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => {
                      setAccessibilityRating(num);
                      clearFieldError("accessibility_rating");
                    }}
                    className={cn(
                      "flex h-10 min-w-[2.75rem] flex-1 items-center justify-center rounded-md border text-sm font-medium transition-colors",
                      selected
                        ? "border-primary bg-primary text-primary-foreground shadow-xs"
                        : "border-border bg-background text-foreground hover:bg-muted",
                    )}
                    aria-pressed={selected}
                  >
                    {num}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-muted-foreground text-xs">
              <span>1 = Not accessible</span>
              <span>5 = Very accessible</span>
            </div>
            {fieldErrors.accessibility_rating && (
              <p className="text-xs text-destructive">{fieldErrors.accessibility_rating}</p>
            )}
          </div>

          <div className="space-y-2" data-error-key="accessibility_feedback">
            <Label htmlFor="feedback-accessibility-barriers" className="text-sm font-medium">
              Accessibility Feedback / Barriers{" "}
              <span className="text-xs font-normal text-muted-foreground">(Optional)</span>
            </Label>
            <Textarea
              id="feedback-accessibility-barriers"
              value={accessibilityFeedback}
              onChange={(e) => {
                setAccessibilityFeedback(e.target.value);
                clearFieldError("accessibility_feedback");
              }}
              maxLength={ACCESSIBILITY_NOTES_MAX_LENGTH}
              rows={3}
              placeholder="Share any physical, sensory, language, or digital barriers you encountered..."
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground text-xs">
              <span>
                {fieldErrors.accessibility_feedback ? (
                  <span className="text-destructive">{fieldErrors.accessibility_feedback}</span>
                ) : (
                  "Optional — helps organizers remove barriers for future events."
                )}
              </span>
              <span className="ml-auto shrink-0 tabular-nums">
                {accessibilityFeedback.length}/{ACCESSIBILITY_NOTES_MAX_LENGTH}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Form Error Alert */}
      {/* Submit Action */}
      <div className="space-y-2 pb-4">
        <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? (
            <>
              <Loader2 className="mr-2 size-4 animate-spin" />
              Submitting Feedback...
            </>
          ) : (
            "Submit Feedback"
          )}
        </Button>
        <p className="text-center text-xs text-muted-foreground">Powered by Google Developer Group (GDG) Jakarta</p>
      </div>
    </form>
  );
}

interface QuestionFieldProps {
  question: CustomQuestion;
  value: AnswerValue | undefined;
  otherText: string | undefined;
  error?: string;
  onChange: (value: AnswerValue | undefined) => void;
  onOtherTextChange: (text: string) => void;
}

function QuestionField({ question: q, value, otherText, error, onChange, onOtherTextChange }: QuestionFieldProps) {
  const fieldId = `q-${q.id}`;

  return (
    <Field data-invalid={Boolean(error)} data-error-key={q.id} className="space-y-2">
      <FieldLabel htmlFor={fieldId} className="break-words font-medium text-foreground text-sm">
        <span>
          {q.label}
          {q.required && <span className="ml-1 text-destructive">*</span>}
        </span>
      </FieldLabel>
      {q.description && <FieldDescription className="break-words text-xs">{q.description}</FieldDescription>}

      {/* Short Text */}
      {q.type === "text" && (
        <Input
          id={fieldId}
          type="text"
          placeholder={q.placeholder || "Your answer..."}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(error)}
        />
      )}

      {/* Long Text */}
      {q.type === "textarea" && (
        <Textarea
          id={fieldId}
          rows={4}
          placeholder={q.placeholder || "Share your thoughts..."}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(error)}
        />
      )}

      {/* Linear Scale (1..5 tactile buttons) */}
      {q.type === "linear_scale" &&
        (() => {
          const min = typeof q.scale_min === "number" ? q.scale_min : 1;
          const max = typeof q.scale_max === "number" ? q.scale_max : 5;
          const steps: number[] = [];
          for (let n = min; n <= max; n++) {
            steps.push(n);
          }
          const selectedNum = typeof value === "number" ? value : null;

          return (
            <div className="space-y-2 pt-1">
              <div
                className={cn(
                  "grid gap-1.5 sm:gap-2",
                  steps.length > 5
                    ? "grid-cols-5 sm:grid-cols-[repeat(var(--scale-steps),minmax(0,1fr))]"
                    : "grid-cols-[repeat(var(--scale-steps),minmax(0,1fr))]",
                )}
                style={{ "--scale-steps": steps.length } as React.CSSProperties}
              >
                {steps.map((num) => {
                  const isSelected = selectedNum === num;
                  return (
                    <Button
                      key={num}
                      type="button"
                      variant={isSelected ? "default" : "outline"}
                      aria-pressed={isSelected}
                      onClick={() => onChange(num)}
                      className={cn(
                        "min-h-11 w-full px-0 font-semibold text-sm",
                        error && !isSelected && "border-destructive/60",
                      )}
                    >
                      {num}
                    </Button>
                  );
                })}
              </div>
              {(q.scale_min_label || q.scale_max_label) && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground text-xs">
                  <span>{q.scale_min_label || ""}</span>
                  <span>{q.scale_max_label || ""}</span>
                </div>
              )}
            </div>
          );
        })()}

      {/* Rating Grid (Desktop Table + Mobile Stacked Cards) */}
      {q.type === "rating_grid" &&
        (() => {
          const rows = q.grid_rows ?? [];
          const cols = q.grid_columns ?? ["1 - Poor", "2 - Fair", "3 - Good", "4 - Very Good", "5 - Excellent"];
          const gridValue: Record<string, string> =
            value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, string>) : {};

          const setRowValue = (rowLabel: string, colLabel: string) => {
            onChange({
              ...gridValue,
              [rowLabel]: colLabel,
            });
          };

          return (
            <div className="pt-1">
              {/* Desktop semantic Table */}
              <div className="hidden overflow-x-auto rounded-lg border border-border md:block">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40 hover:bg-muted/40">
                      <TableHead className="min-w-[180px] text-xs font-semibold text-foreground">Item</TableHead>
                      {cols.map((col) => (
                        <TableHead key={col} className="text-center text-xs font-medium text-muted-foreground">
                          {col}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => {
                      const selectedCol = gridValue[row];
                      return (
                        <TableRow key={row}>
                          <TableCell className="text-xs font-medium text-foreground">{row}</TableCell>
                          {cols.map((col) => {
                            const isChecked = selectedCol === col;
                            return (
                              <TableCell key={col} className="text-center">
                                <button
                                  type="button"
                                  aria-pressed={isChecked}
                                  aria-label={`${row}: ${col}`}
                                  onClick={() => setRowValue(row, col)}
                                  className={cn(
                                    "mx-auto flex size-5 items-center justify-center rounded-full border transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                                    isChecked
                                      ? "border-primary bg-primary text-primary-foreground"
                                      : "border-muted-foreground/40 bg-background hover:border-primary/70",
                                  )}
                                >
                                  {isChecked && <span className="size-2 rounded-full bg-primary-foreground" />}
                                </button>
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile stacked cards */}
              <div className="space-y-3 md:hidden">
                {rows.map((row) => {
                  const selectedCol = gridValue[row];
                  return (
                    <div key={row} className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
                      <p className="break-words font-semibold text-foreground text-xs">{row}</p>
                      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={row}>
                        {cols.map((col) => {
                          const isChecked = selectedCol === col;
                          return (
                            <Button
                              key={col}
                              type="button"
                              size="sm"
                              variant={isChecked ? "default" : "outline"}
                              aria-pressed={isChecked}
                              onClick={() => setRowValue(row, col)}
                              className="h-auto min-h-8 max-w-full whitespace-normal px-2.5 py-1 text-left text-xs"
                            >
                              {col}
                            </Button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

      {/* Select Dropdown */}
      {q.type === "select" &&
        (() => {
          const hasOther = Boolean(q.allow_other || q.options?.some(isOtherOption));
          const regularOptions = (q.options ?? []).filter((opt) => !isOtherOption(opt));
          const rawVal = typeof value === "string" ? value : "";
          const parsed = parseOtherAnswer(rawVal);
          const isOtherSelected = hasOther && (parsed.isOther || (rawVal !== "" && !regularOptions.includes(rawVal)));
          const currentOtherText = otherText ?? parsed.customText;

          return (
            <div className="space-y-2">
              <Select
                value={isOtherSelected ? "__other__" : rawVal}
                onValueChange={(val) => {
                  if (val === "__other__") {
                    onChange(formatOtherAnswer(currentOtherText));
                  } else {
                    onChange(val);
                  }
                }}
              >
                <SelectTrigger id={fieldId} aria-invalid={Boolean(error)}>
                  <SelectValue placeholder="Select an option" />
                </SelectTrigger>
                <SelectContent>
                  {regularOptions.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {opt}
                    </SelectItem>
                  ))}
                  {hasOther && <SelectItem value="__other__">Other (specify below)</SelectItem>}
                </SelectContent>
              </Select>

              {isOtherSelected && (
                <Input
                  type="text"
                  placeholder={q.other_placeholder || "Please specify..."}
                  value={currentOtherText}
                  onChange={(e) => {
                    const txt = e.target.value;
                    onOtherTextChange(txt);
                    onChange(formatOtherAnswer(txt));
                  }}
                />
              )}
            </div>
          );
        })()}

      {/* Single Choice Radio */}
      {q.type === "radio" &&
        (() => {
          const hasOther = Boolean(q.allow_other || q.options?.some(isOtherOption));
          const regularOptions = (q.options ?? []).filter((opt) => !isOtherOption(opt));
          const rawVal = typeof value === "string" ? value : "";
          const parsed = parseOtherAnswer(rawVal);
          const isOtherSelected = hasOther && (parsed.isOther || (rawVal !== "" && !regularOptions.includes(rawVal)));
          const currentOtherText = otherText ?? parsed.customText;

          return (
            <RadioGroup
              value={isOtherSelected ? "__other__" : rawVal}
              onValueChange={(val) => {
                if (val === "__other__") {
                  onChange(formatOtherAnswer(currentOtherText));
                } else {
                  onChange(val);
                }
              }}
              className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2"
            >
              {regularOptions.map((opt) => {
                const optId = `${fieldId}-${opt}`;
                const isSelected = !isOtherSelected && rawVal === opt;
                return (
                  <label
                    key={opt}
                    htmlFor={optId}
                    className={cn(
                      "flex min-w-0 cursor-pointer items-start gap-2.5 rounded-md border p-3 text-xs transition-colors",
                      isSelected ? "border-primary bg-primary/5" : "bg-card hover:bg-muted/40",
                    )}
                  >
                    <RadioGroupItem id={optId} value={opt} className="mt-0.5 shrink-0" />
                    <span className="min-w-0 break-words leading-snug text-foreground">{opt}</span>
                  </label>
                );
              })}

              {hasOther && (
                <div
                  className={cn(
                    "rounded-md border p-3 text-xs transition-colors sm:col-span-2",
                    isOtherSelected ? "border-primary bg-primary/5" : "bg-card hover:bg-muted/40",
                  )}
                >
                  <label htmlFor={`${fieldId}-other`} className="flex cursor-pointer items-center gap-2.5">
                    <RadioGroupItem id={`${fieldId}-other`} value="__other__" className="shrink-0" />
                    <span className="text-foreground">Other</span>
                  </label>
                  {isOtherSelected && (
                    <Input
                      type="text"
                      placeholder={q.other_placeholder || "Please specify..."}
                      value={currentOtherText}
                      onChange={(e) => {
                        const txt = e.target.value;
                        onOtherTextChange(txt);
                        onChange(formatOtherAnswer(txt));
                      }}
                      className="mt-2.5 h-8 text-xs"
                    />
                  )}
                </div>
              )}
            </RadioGroup>
          );
        })()}

      {/* Multi-Select / Checkbox */}
      {(q.type === "checkbox" || q.type === "multiselect") &&
        (() => {
          const hasOther = Boolean(q.allow_other || q.options?.some(isOtherOption));
          const regularOptions = (q.options ?? []).filter((opt) => !isOtherOption(opt));
          const selectedList = Array.isArray(value) ? value : [];
          const otherItem = selectedList.find((item) => isOtherOption(item) || item.toLowerCase().startsWith("other:"));
          const isOtherChecked = Boolean(otherItem);
          const parsedOther = parseOtherAnswer(otherItem ?? "");
          const currentOtherText = otherText ?? parsedOther.customText;

          const toggleOption = (opt: string, checked: boolean) => {
            const next = checked
              ? Array.from(new Set([...selectedList, opt]))
              : selectedList.filter((item) => item !== opt);
            onChange(next);
          };

          const toggleOther = (checked: boolean) => {
            const withoutOther = selectedList.filter(
              (item) => !isOtherOption(item) && !item.toLowerCase().startsWith("other:"),
            );
            if (checked) {
              onChange([...withoutOther, formatOtherAnswer(currentOtherText)]);
            } else {
              onChange(withoutOther);
            }
          };

          return (
            <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
              {regularOptions.map((opt) => {
                const optId = `${fieldId}-${opt}`;
                const isChecked = selectedList.includes(opt);
                return (
                  <label
                    key={opt}
                    htmlFor={optId}
                    className={cn(
                      "flex min-w-0 cursor-pointer items-start gap-2.5 rounded-md border p-3 text-xs transition-colors",
                      isChecked ? "border-primary bg-primary/5" : "bg-card hover:bg-muted/40",
                    )}
                  >
                    <Checkbox
                      id={optId}
                      checked={isChecked}
                      onCheckedChange={(c) => toggleOption(opt, c === true)}
                      className="mt-0.5 shrink-0"
                    />
                    <span className="min-w-0 break-words leading-snug text-foreground">{opt}</span>
                  </label>
                );
              })}

              {hasOther && (
                <div
                  className={cn(
                    "rounded-md border p-3 text-xs transition-colors sm:col-span-2",
                    isOtherChecked ? "border-primary bg-primary/5" : "bg-card hover:bg-muted/40",
                  )}
                >
                  <label htmlFor={`${fieldId}-other`} className="flex cursor-pointer items-center gap-2.5">
                    <Checkbox
                      id={`${fieldId}-other`}
                      checked={isOtherChecked}
                      onCheckedChange={(c) => toggleOther(c === true)}
                    />
                    <span className="text-foreground">Other</span>
                  </label>
                  {isOtherChecked && (
                    <Input
                      type="text"
                      placeholder={q.other_placeholder || "Please specify..."}
                      value={currentOtherText}
                      onChange={(e) => {
                        const txt = e.target.value;
                        onOtherTextChange(txt);
                        const withoutOther = selectedList.filter(
                          (item) => !isOtherOption(item) && !item.toLowerCase().startsWith("other:"),
                        );
                        onChange([...withoutOther, formatOtherAnswer(txt)]);
                      }}
                      className="mt-2.5 h-8 text-xs"
                    />
                  )}
                </div>
              )}
            </div>
          );
        })()}

      {error && <FieldError>{error}</FieldError>}
    </Field>
  );
}
