"use client";

import * as React from "react";

import Link from "next/link";

import { signInWithPopup, signOut } from "firebase/auth";
import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { auth, googleProvider } from "@/config/firebase";
import {
  LEAVE_REASON_OPTIONS,
  type LeaveReasonCode,
  type SubmitUnsubscribeResult,
  type UnsubscribeVerificationResult,
} from "@/lib/unsubscribe/types";
import {
  submitChapterUnsubscribeAction,
  verifySignedInMemberForUnsubscribeAction,
} from "@/server/chapter-unsubscribe-actions";

const MAX_DETAILS_LENGTH = 500;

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
    return (
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-6 text-emerald-600 dark:text-emerald-400" />
            <Badge variant="outline">Completed</Badge>
          </div>
          <CardTitle>
            <h1 className="font-semibold text-xl tracking-tight">You&apos;ve Left GDG Jakarta</h1>
          </CardTitle>
          <CardDescription>
            {submitResult.alreadyLeft
              ? "Your account has already been removed from Google Developer Group Jakarta (GDG Jakarta)."
              : "Your GDG Jakarta chapter membership on Bevy, dashboard account, and chapter email subscription have been removed."}
          </CardDescription>
        </CardHeader>
        <CardContent className="text-muted-foreground text-sm leading-relaxed">
          Thank you for sharing your feedback. If you ever want to rejoin our community in the future, you are always
          welcome back at{" "}
          <a
            href="https://gdg.community.dev/gdg-jakarta/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-primary underline underline-offset-4"
          >
            gdg.community.dev/gdg-jakarta
          </a>
          .
        </CardContent>
        <CardFooter>
          <Button variant="outline" asChild className="w-full sm:w-auto">
            <Link href="/">Return to Home</Link>
          </Button>
        </CardFooter>
      </Card>
    );
  }

  // State: Organizer / Core Team Guard
  if (verification.status === "team_member") {
    return (
      <Card>
        <CardHeader className="space-y-3">
          <Badge variant="outline" className="w-fit">
            Chapter Team Guard
          </Badge>
          <CardTitle>
            <h1 className="font-semibold text-xl tracking-tight">Unsubscribe &amp; Leave GDG Jakarta</h1>
          </CardTitle>
          {verification.maskedEmail && (
            <CardDescription>
              Account: <span className="font-medium text-foreground">{verification.maskedEmail}</span>
            </CardDescription>
          )}
        </CardHeader>
        <CardContent>
          <Alert className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400">
            <ShieldAlert className="size-4" />
            <AlertTitle>Chapter Team Accounts Cannot Self-Remove Here</AlertTitle>
            <AlertDescription className="text-amber-700/90 dark:text-amber-300/90">
              Active GDG Organizers, Core Team, and Check-in Staff members cannot leave via this unsubscribe page to
              prevent accidental lockout. Please coordinate a role handoff with a GDG Organizer first.
            </AlertDescription>
          </Alert>
        </CardContent>
        <CardFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button variant="outline" asChild>
            <Link href="/">Back to GDG Jakarta</Link>
          </Button>
          <Button asChild>
            <Link href="/dashboard">Go to Dashboard</Link>
          </Button>
        </CardFooter>
      </Card>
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
      <Card>
        <CardHeader className="space-y-3">
          <Badge variant="outline" className="w-fit">
            Chapter Membership
          </Badge>
          <CardTitle>
            <h1 className="font-semibold text-xl tracking-tight">{title}</h1>
          </CardTitle>
          <CardDescription>
            To protect your account, please verify your identity before leaving Google Developer Group Jakarta (GDG
            Jakarta).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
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

          <Button type="button" onClick={handleGoogleSignIn} disabled={isSigningIn} className="w-full">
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
            <a href="mailto:hello@gdgjakarta.org" className="font-medium text-foreground underline underline-offset-4">
              hello@gdgjakarta.org
            </a>
            .
          </p>
        </CardContent>
        <CardFooter>
          <Button variant="outline" asChild className="w-full sm:w-auto">
            <Link href="/">Back to GDG Jakarta</Link>
          </Button>
        </CardFooter>
      </Card>
    );
  }

  const submitButtonLabel = submitResult && !submitResult.success ? "Try Again" : "Unsubscribe & Leave Chapter";

  // State: Verified Active Form
  return (
    <Card>
      <form onSubmit={handleSubmit} noValidate>
        <CardHeader className="space-y-2.5">
          <Badge variant="outline" className="w-fit">
            Chapter Membership
          </Badge>
          <CardTitle>
            <h1 className="font-semibold text-xl tracking-tight">Unsubscribe &amp; Leave GDG Jakarta</h1>
          </CardTitle>
          <CardDescription>
            Verified account: <span className="font-medium text-foreground">{verification.maskedEmail}</span>
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5 pt-4">
          <Alert variant="destructive">
            <AlertTriangle className="size-4" />
            <AlertTitle>This action is permanent</AlertTitle>
            <AlertDescription className="space-y-1.5">
              <p>Leaving Google Developer Group Jakarta (GDG Jakarta) will:</p>
              <ul className="list-disc space-y-1 pl-4">
                <li>Remove your membership from the GDG Jakarta chapter on Bevy.</li>
                <li>Delete your GDG Jakarta dashboard profile and sign-in account.</li>
                <li>Unsubscribe you from future GDG Jakarta chapter member emails.</li>
              </ul>
              <p className="pt-1 text-xs opacity-90">
                You can always rejoin the community anytime at gdg.community.dev/gdg-jakarta.
              </p>
            </AlertDescription>
          </Alert>

          {submitResult && !submitResult.success && (
            <Alert variant="destructive">
              <AlertTriangle className="size-4" />
              <AlertTitle>Could Not Complete Request</AlertTitle>
              <AlertDescription className="space-y-1">
                <p>{submitResult.error}</p>
                <p className="text-xs opacity-90">
                  If the issue persists, please email{" "}
                  <a href="mailto:hello@gdgjakarta.org" className="underline underline-offset-2">
                    hello@gdgjakarta.org
                  </a>
                  .
                </p>
              </AlertDescription>
            </Alert>
          )}

          <fieldset className="space-y-3" disabled={isSubmitting}>
            <Label asChild className="font-medium text-sm">
              <legend>
                Why are you leaving GDG Jakarta? <span className="text-destructive">*</span>
              </legend>
            </Label>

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
                    className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 font-normal transition-colors hover:bg-accent/50 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent/40"
                  >
                    <RadioGroupItem id={optionId} value={option.code} className="mt-0.5" />
                    <span className="text-sm leading-snug">{option.label}</span>
                  </Label>
                );
              })}
            </RadioGroup>

            {reason === "other" && (
              <div className="space-y-1.5 pt-1">
                <Label htmlFor="leave-reason-details" className="text-xs">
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
              <p role="alert" className="text-destructive text-xs">
                {validationError}
              </p>
            )}
          </fieldset>

          <Separator />

          <div className="flex items-start gap-3">
            <Checkbox
              id="leave-confirm"
              checked={confirmed}
              onCheckedChange={(checked) => {
                setConfirmed(checked === true);
                setValidationError(null);
              }}
              disabled={isSubmitting}
              className="mt-0.5"
            />
            <Label htmlFor="leave-confirm" className="cursor-pointer font-normal text-sm leading-snug">
              I understand this action is permanent and will remove my GDG Jakarta chapter membership and dashboard
              account.
            </Label>
          </div>
        </CardContent>

        <CardFooter className="flex flex-col-reverse gap-2 pt-4 sm:flex-row sm:justify-between">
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
  );
}
