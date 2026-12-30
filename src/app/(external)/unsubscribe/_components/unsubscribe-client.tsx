"use client";

import * as React from "react";

import Link from "next/link";

import { signInWithPopup, signOut } from "firebase/auth";
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  ExternalLink,
  MailX,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserMinus,
} from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { auth, googleProvider } from "@/config/firebase";
import {
  LEAVE_REASON_OPTIONS,
  type LeaveReasonCode,
  type SubmitUnsubscribeResult,
  type UnsubscribeVerificationResult,
} from "@/lib/unsubscribe/types";
import { cn } from "@/lib/utils";
import {
  submitChapterUnsubscribeAction,
  verifySignedInMemberForUnsubscribeAction,
} from "@/server/chapter-unsubscribe-actions";

const MAX_DETAILS_LENGTH = 500;

const LEAVE_CONSEQUENCES = [
  {
    icon: UserMinus,
    title: "Bevy Chapter Membership",
    description: "Removes your membership from the GDG Jakarta chapter on Bevy.",
  },
  {
    icon: Trash2,
    title: "Dashboard Profile & Account",
    description: "Permanently deletes your GDG Jakarta dashboard profile and sign-in account.",
  },
  {
    icon: MailX,
    title: "Chapter Member Emails",
    description: "Unsubscribes you from future GDG Jakarta chapter member broadcasts.",
  },
] as const;

function GdgAccentBar() {
  return (
    <div className="grid h-1 w-full grid-cols-4" aria-hidden="true">
      <div className="bg-blue-600" />
      <div className="bg-red-600" />
      <div className="bg-amber-500" />
      <div className="bg-emerald-600" />
    </div>
  );
}

function VerifiedAccountChip({ maskedEmail }: { maskedEmail: string }) {
  return (
    <div className="inline-flex max-w-full min-w-0 items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-sm shadow-2xs">
      <BadgeCheck className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
      <span className="shrink-0 text-muted-foreground text-xs">Verified</span>
      <span className="min-w-0 truncate font-medium text-foreground text-xs sm:text-sm">{maskedEmail}</span>
    </div>
  );
}

interface UnsubscribeClientProps {
  initialVerification: UnsubscribeVerificationResult;
  initialToken?: string;
}

export function UnsubscribeClient({ initialVerification, initialToken }: UnsubscribeClientProps) {
  const [verification, setVerification] = React.useState<UnsubscribeVerificationResult>(initialVerification);
  const [activeToken, setActiveToken] = React.useState<string | undefined>(
    initialVerification.status === "valid" ? initialToken : undefined,
  );
  const [activeIdToken, setActiveIdToken] = React.useState<string | undefined>(undefined);
  const [isSigningIn, setIsSigningIn] = React.useState(false);
  const [signInError, setSignInError] = React.useState<string | null>(null);

  const [reason, setReason] = React.useState<LeaveReasonCode | "">("");
  const [reasonDetails, setReasonDetails] = React.useState("");
  const [confirmed, setConfirmed] = React.useState(false);
  const [validationError, setValidationError] = React.useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [submitResult, setSubmitResult] = React.useState<SubmitUnsubscribeResult | null>(null);

  const handleGoogleSignIn = async () => {
    setSignInError(null);
    setIsSigningIn(true);
    try {
      const credential = await signInWithPopup(auth, googleProvider);
      const idToken = await credential.user.getIdToken(true);
      const verified = await verifySignedInMemberForUnsubscribeAction(idToken);
      setVerification(verified);
      if (verified.status === "valid") {
        setActiveToken(undefined);
        setActiveIdToken(idToken);
      } else if (verified.error) {
        setSignInError(verified.error);
      }
    } catch (err) {
      const message =
        err instanceof Error && err.message.includes("popup-closed")
          ? "Google Sign-In was cancelled. Please try again."
          : "Could not complete Google Sign-In. Please try again.";
      setSignInError(message);
    } finally {
      setIsSigningIn(false);
    }
  };

  const canSubmit =
    Boolean(reason) && (reason !== "other" || reasonDetails.trim().length > 0) && confirmed && !isSubmitting;

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setValidationError(null);

    if (!reason) {
      setValidationError("Please select a reason for leaving GDG Jakarta.");
      return;
    }
    if (reason === "other" && !reasonDetails.trim()) {
      setValidationError("Please provide a brief explanation when selecting Other.");
      return;
    }
    if (!confirmed) {
      setValidationError("Please confirm that you understand this action is permanent.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await submitChapterUnsubscribeAction({
        token: activeToken,
        idToken: activeIdToken,
        reason,
        reasonDetails: reasonDetails.trim() || undefined,
        confirmed: true,
      });

      setSubmitResult(res);

      if (res.blocked === "team_member") {
        setVerification((prev) => ({ ...prev, status: "team_member" }));
        return;
      }

      if (res.success) {
        // Best-effort client sign-out so the browser doesn't retain a stale Firebase Auth session
        await signOut(auth).catch(() => {
          // Ignore client sign-out errors if user was not signed in
        });
      }
    } catch {
      setSubmitResult({
        success: false,
        error: "An unexpected network error occurred. Please try again or contact hello@gdgjakarta.org.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // State: Success (or idempotent already left)
  if (submitResult?.success) {
    const bevyRemovalFailed = submitResult.steps?.bevy === "failed";
    let successDescription =
      "Your GDG Jakarta chapter membership on Bevy, dashboard account, and chapter email subscription have been removed.";
    if (submitResult.alreadyLeft) {
      successDescription = "Your account has already been removed from Google Developer Group Jakarta (GDG Jakarta).";
    } else if (bevyRemovalFailed) {
      successDescription =
        "Your GDG Jakarta dashboard profile, sign-in account, and chapter email subscription have been removed.";
    }
    return (
      <div className="mx-auto w-full max-w-lg">
        <Card className="pt-0 shadow-sm">
          <GdgAccentBar />
          <CardHeader className="items-center space-y-2.5 pt-2 text-center">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 ring-1 ring-emerald-500/20 dark:text-emerald-400">
              <CheckCircle2 className="size-6" />
            </div>
            <Badge variant="outline" className="w-fit">
              {bevyRemovalFailed ? "Dashboard Removed" : "Completed"}
            </Badge>
            <CardTitle>
              <h1 className="font-semibold text-2xl tracking-tight">
                {bevyRemovalFailed ? "Dashboard Account Removed" : "You've Left GDG Jakarta"}
              </h1>
            </CardTitle>
            <CardDescription className="max-w-md text-balance leading-relaxed">{successDescription}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 pb-2">
            {bevyRemovalFailed && (
              <Alert className="border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200">
                <AlertTriangle className="size-4" />
                <AlertTitle>One Final Step to Leave on Bevy</AlertTitle>
                <AlertDescription className="space-y-3 text-amber-900/90 dark:text-amber-200/90">
                  <p>
                    We couldn&apos;t automatically remove your chapter membership on Bevy. Please open{" "}
                    <a
                      href="https://gdg.community.dev/gdg-jakarta/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex max-w-full flex-wrap items-center gap-1 break-all font-medium underline underline-offset-4 hover:opacity-80"
                    >
                      gdg.community.dev/gdg-jakarta
                      <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                    </a>{" "}
                    and click the <span className="font-semibold">&ldquo;Joined&rdquo;</span> button to leave the
                    chapter.
                  </p>
                  <Button asChild size="sm" className="w-full no-underline! sm:w-auto">
                    <a href="https://gdg.community.dev/gdg-jakarta/" target="_blank" rel="noopener noreferrer">
                      Open GDG Jakarta on Bevy
                      <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  </Button>
                </AlertDescription>
              </Alert>
            )}
            <div className="rounded-xl border border-border/70 bg-muted/40 p-4 text-center text-muted-foreground text-sm leading-relaxed">
              Thank you for sharing your feedback. If you ever want to be part of GDG Jakarta again or register for
              future GDG Jakarta events, you&apos;ll need to rejoin the chapter at{" "}
              <a
                href="https://gdg.community.dev/gdg-jakarta/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-full flex-wrap items-center justify-center gap-1 break-all font-medium text-foreground underline underline-offset-4 hover:text-primary"
              >
                gdg.community.dev/gdg-jakarta
                <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
              </a>{" "}
              and{" "}
              <Link
                href="/auth/login"
                className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
              >
                sign in again to the GDG Jakarta dashboard
              </Link>
              .
            </div>
          </CardContent>
          <CardFooter className="justify-center">
            <Button variant="outline" asChild className="w-full sm:w-auto">
              <Link href="/">
                <ArrowLeft className="size-4" />
                Return to Home
              </Link>
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  // State: Organizer / Core Team Guard
  if (verification.status === "team_member") {
    return (
      <div className="mx-auto w-full max-w-lg">
        <Card className="pt-0 shadow-sm">
          <GdgAccentBar />
          <CardHeader className="space-y-2.5 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 ring-1 ring-amber-500/20 dark:text-amber-400">
                <ShieldAlert className="size-5" />
              </div>
              <Badge variant="outline">Chapter Team Guard</Badge>
            </div>
            <CardTitle>
              <h1 className="font-semibold text-2xl tracking-tight">Unsubscribe &amp; Leave GDG Jakarta</h1>
            </CardTitle>
            {verification.maskedEmail && (
              <div className="pt-1">
                <VerifiedAccountChip maskedEmail={verification.maskedEmail} />
              </div>
            )}
          </CardHeader>
          <CardContent className="pb-2">
            <Alert className="border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300">
              <ShieldAlert className="size-4" />
              <AlertTitle>Chapter Team Accounts Cannot Self-Remove Here</AlertTitle>
              <AlertDescription className="text-amber-800/90 dark:text-amber-300/90">
                Active GDG Organizers, Core Team, and Check-in Staff members cannot leave via this unsubscribe page to
                prevent accidental lockout. Please coordinate a role handoff with a GDG Organizer first.
              </AlertDescription>
            </Alert>
          </CardContent>
          <CardFooter className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-between">
            <Button variant="outline" asChild className="w-full sm:w-auto">
              <Link href="/">
                <ArrowLeft className="size-4" />
                Back to GDG Jakarta
              </Link>
            </Button>
            <Button asChild className="w-full sm:w-auto">
              <Link href="/dashboard">Go to Dashboard</Link>
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  // State: Missing, Invalid, or Expired Link -> offer Google Sign-In fallback
  if (verification.status !== "valid") {
    let title = "Verify Your Account to Unsubscribe";
    if (verification.status === "expired") {
      title = "Unsubscribe Link Expired";
    } else if (verification.status === "invalid") {
      title = "Invalid Unsubscribe Link";
    }

    return (
      <div className="mx-auto w-full max-w-lg">
        <Card className="pt-0 shadow-sm">
          <GdgAccentBar />
          <CardHeader className="space-y-2.5 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/15">
                <ShieldCheck className="size-5" />
              </div>
              <Badge variant="outline">Chapter Membership</Badge>
            </div>
            <CardTitle>
              <h1 className="font-semibold text-2xl tracking-tight">{title}</h1>
            </CardTitle>
            <CardDescription className="leading-relaxed">
              To protect your account, please verify your identity before leaving Google Developer Group Jakarta (GDG
              Jakarta).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 pb-2">
            {(verification.status === "expired" || verification.status === "invalid") && (
              <Alert variant="destructive">
                <ShieldAlert className="size-4" />
                <AlertTitle>{verification.status === "expired" ? "Link Expired" : "Link Invalid"}</AlertTitle>
                <AlertDescription>
                  {verification.error ??
                    "This unsubscribe link is invalid or has expired. Sign in with Google below to verify your email address."}
                </AlertDescription>
              </Alert>
            )}

            {signInError && (
              <Alert variant="destructive">
                <AlertTriangle className="size-4" />
                <AlertTitle>Verification Failed</AlertTitle>
                <AlertDescription>{signInError}</AlertDescription>
              </Alert>
            )}

            <Button type="button" onClick={handleGoogleSignIn} disabled={isSigningIn} size="lg" className="w-full">
              {isSigningIn ? (
                <>
                  <Spinner className="size-4" />
                  Verifying with Google...
                </>
              ) : (
                "Sign in with Google to Continue"
              )}
            </Button>

            <p className="text-center text-muted-foreground text-xs">
              Need help? Contact us at{" "}
              <a
                href="mailto:hello@gdgjakarta.org"
                className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
              >
                hello@gdgjakarta.org
              </a>
              .
            </p>
          </CardContent>
          <CardFooter>
            <Button variant="outline" asChild className="w-full sm:w-auto">
              <Link href="/">
                <ArrowLeft className="size-4" />
                Back to GDG Jakarta
              </Link>
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  const submitButtonLabel = submitResult && !submitResult.success ? "Try Again" : "Unsubscribe & Leave Chapter";

  // State: Verified Active Form — Two-column split on desktop, clean vertical stack on mobile
  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" asChild className="-ml-2.5 h-7 px-2.5 text-muted-foreground text-xs">
            <Link href="/">
              <ArrowLeft className="size-3.5" />
              GDG Jakarta
            </Link>
          </Button>
          <span className="text-border" aria-hidden="true">
            /
          </span>
          <Badge variant="outline" className="bg-card font-normal text-xs">
            Chapter Membership
          </Badge>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 space-y-1">
            <h1 className="break-words font-semibold text-2xl tracking-tight sm:text-3xl">Unsubscribe &amp; Leave GDG Jakarta</h1>
            <p className="text-muted-foreground text-sm">
              Review what will be removed and tell us why you&apos;re leaving.
            </p>
          </div>
          {verification.maskedEmail && <VerifiedAccountChip maskedEmail={verification.maskedEmail} />}
        </div>
      </div>

      {/* Main Split Content */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Impact Summary */}
        <Card className="pt-0 shadow-xs lg:sticky lg:top-24 lg:col-span-5">
          <GdgAccentBar />

          <CardHeader className="gap-2 border-b pt-1">
            <Badge
              variant="outline"
              className="w-fit gap-1.5 border-destructive/25 bg-destructive/10 font-medium text-destructive text-xs"
            >
              <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
              Permanent action
            </Badge>
            <CardTitle className="text-base">What happens when you leave</CardTitle>
            <CardDescription className="text-xs leading-relaxed">
              Leaving Google Developer Group Jakarta (GDG Jakarta) immediately updates these connected services:
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4 pb-2">
            <ul className="space-y-3.5">
              {LEAVE_CONSEQUENCES.map(({ icon: Icon, title, description }) => (
                <li key={title} className="flex items-start gap-3">
                  <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
                    <Icon className="size-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-medium text-foreground text-sm leading-snug">{title}</p>
                    <p className="text-muted-foreground text-xs leading-relaxed">{description}</p>
                  </div>
                </li>
              ))}
            </ul>

            <div className="rounded-xl border border-border/70 bg-muted/40 p-3.5 text-muted-foreground text-xs leading-relaxed">
              Changed your mind later? You can always rejoin the community anytime at{" "}
              <a
                href="https://gdg.community.dev/gdg-jakarta/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-full flex-wrap items-center gap-1 break-all font-medium text-foreground underline underline-offset-4 hover:text-primary"
              >
                gdg.community.dev/gdg-jakarta
                <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
              </a>
              .
            </div>
          </CardContent>
        </Card>

        {/* Right Column: Feedback & Confirmation Form */}
        <Card className="shadow-xs lg:col-span-7">
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-(--card-spacing)">
            <CardHeader className="border-b">
              <CardTitle className="text-base">
                Why are you leaving GDG Jakarta? <span className="text-destructive">*</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Your honest feedback helps GDG Jakarta organizers improve future events and emails.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-5 pb-2">
              {submitResult && !submitResult.success && (
                <Alert variant="destructive">
                  <AlertTriangle className="size-4" />
                  <AlertTitle>Could Not Complete Request</AlertTitle>
                  <AlertDescription className="min-w-0 space-y-1 break-words">
                    <p>{submitResult.error}</p>
                    <p className="text-xs opacity-90">
                      If the issue persists, please email{" "}
                      <a href="mailto:hello@gdgjakarta.org" className="break-all underline underline-offset-2">
                        hello@gdgjakarta.org
                      </a>
                      .
                    </p>
                  </AlertDescription>
                </Alert>
              )}

              <fieldset className="space-y-3" disabled={isSubmitting}>
                <legend className="sr-only">Why are you leaving GDG Jakarta?</legend>

                <RadioGroup
                  value={reason}
                  onValueChange={(value) => {
                    setReason(value as LeaveReasonCode);
                    setValidationError(null);
                  }}
                  className="gap-2.5"
                >
                  {LEAVE_REASON_OPTIONS.map((option) => {
                    const optionId = `leave-reason-${option.code}`;
                    return (
                      <Label
                        key={option.code}
                        htmlFor={optionId}
                        className="flex min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-border bg-background px-3.5 py-3 font-normal transition-all hover:border-foreground/25 hover:bg-accent/40 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5 has-[[data-state=checked]]:shadow-2xs"
                      >
                        <RadioGroupItem id={optionId} value={option.code} className="shrink-0" />
                        <span className="min-w-0 break-words text-sm leading-snug">{option.label}</span>
                      </Label>
                    );
                  })}
                </RadioGroup>

                {reason === "other" && (
                  <div className="space-y-1.5 pt-1">
                    <Label htmlFor="leave-reason-details" className="font-medium text-xs">
                      Please tell us more <span className="text-destructive">*</span>
                    </Label>
                    <Textarea
                      id="leave-reason-details"
                      value={reasonDetails}
                      onChange={(e) => {
                        setReasonDetails(e.target.value);
                        setValidationError(null);
                      }}
                      placeholder="Share a brief reason so we can improve GDG Jakarta..."
                      maxLength={MAX_DETAILS_LENGTH}
                      required
                      rows={3}
                      aria-invalid={Boolean(validationError && reason === "other" && !reasonDetails.trim())}
                    />
                    <div className="text-right text-muted-foreground text-xs tabular-nums">
                      {reasonDetails.length}/{MAX_DETAILS_LENGTH}
                    </div>
                  </div>
                )}

                {validationError && (
                  <p role="alert" className="font-medium text-destructive text-xs">
                    {validationError}
                  </p>
                )}
              </fieldset>

              {/* Permanent Confirmation Box */}
              <Label
                htmlFor="leave-confirm"
                className={cn(
                  "flex min-w-0 cursor-pointer items-start gap-3 rounded-xl border p-3.5 font-normal transition-colors",
                  confirmed ? "border-destructive/40 bg-destructive/5" : "border-border bg-muted/30 hover:bg-muted/50",
                )}
              >
                <Checkbox
                  id="leave-confirm"
                  checked={confirmed}
                  onCheckedChange={(checked) => {
                    setConfirmed(checked === true);
                    setValidationError(null);
                  }}
                  disabled={isSubmitting}
                  className="mt-0.5 shrink-0"
                />
                <span className="min-w-0 break-words text-sm leading-snug">
                  I understand this action is <span className="font-medium text-foreground">permanent</span> and will
                  remove my GDG Jakarta chapter membership and dashboard account.
                </span>
              </Label>
            </CardContent>

            <CardFooter className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <Button variant="outline" asChild disabled={isSubmitting} className="w-full sm:w-auto">
                <Link href="/">Keep My Membership</Link>
              </Button>
              <Button type="submit" variant="destructive" disabled={!canSubmit} className="w-full sm:w-auto">
                {isSubmitting ? (
                  <>
                    <Spinner className="size-4" />
                    Processing...
                  </>
                ) : (
                  submitButtonLabel
                )}
              </Button>
            </CardFooter>
          </form>
        </Card>
      </div>
    </div>
  );
}
