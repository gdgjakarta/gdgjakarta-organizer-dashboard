"use client";

import type React from "react";
import { useEffect, useState, useTransition } from "react";

import Link from "next/link";

import { onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  PenTool,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Ticket,
} from "lucide-react";
import { toast } from "sonner";

import { AccessibilityNeedsField } from "@/components/accessibility-needs-field";
import { type CreatedSignatureAsset, SignatureCreatorStudio } from "@/components/signature-creator-studio";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { auth, googleProvider } from "@/config/firebase";
import { type AccessibilityFields, validateAccessibilityInput } from "@/lib/accessibility/schema";
import { formatFirestoreDate } from "@/lib/date-utils";
import { DEFAULT_TICKET_TRANSFER_TERMS } from "@/lib/events/ticket-transfer";
import type { CustomQuestion, FirestoreEvent, TicketTransferRecord, TicketTransferStatus } from "@/lib/firestore/types";
import { acceptTicketTransferAction, getTicketTransferForClaimAction } from "@/server/ticket-transfer-actions";

interface ClaimEventInfo {
  id: string;
  title: string;
  start_date?: string;
  end_date?: string;
  venue?: FirestoreEvent["venue"] | string;
  custom_questions?: CustomQuestion[];
  ticket_transfer_terms?: string | null;
  ticket_transfer_requires_approval?: boolean | null;
}

interface TicketTransferClaimViewProps {
  transferId: string;
  token: string;
}

function ClaimLoadingSkeleton() {
  return (
    <div className="mx-auto max-w-2xl space-y-6" role="status" aria-busy="true" aria-label="Loading ticket transfer">
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-32 rounded-full" />
            <Skeleton className="h-5 w-24 rounded-full" />
          </div>
          <Skeleton className="h-7 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-24 w-full rounded-lg" />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
          <Skeleton className="h-32 w-full rounded-lg" />
          <Skeleton className="h-44 w-full rounded-lg" />
          <Skeleton className="h-10 w-full" />
        </CardContent>
      </Card>
    </div>
  );
}

export function TicketTransferClaimView({ transferId, token }: TicketTransferClaimViewProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [transfer, setTransfer] = useState<TicketTransferRecord | null>(null);
  const [eventInfo, setEventInfo] = useState<ClaimEventInfo | null>(null);

  // Firebase Auth state
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  // Form state
  const [receiverName, setReceiverName] = useState("");
  const [receiverPhone, setReceiverPhone] = useState("");
  const [accessibility, setAccessibility] = useState<AccessibilityFields>({});
  const [accessibilityError, setAccessibilityError] = useState<string | undefined>();
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [signatureAsset, setSignatureAsset] = useState<CreatedSignatureAsset | null>(null);

  // Submission / Completion state
  const [completedStatus, setCompletedStatus] = useState<TicketTransferStatus | null>(null);
  const [completedPdfUrl, setCompletedPdfUrl] = useState<string | undefined>();
  const [isSubmitting, startTransition] = useTransition();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthReady(true);
      if (user?.displayName) {
        setReceiverName((prev) => prev || user.displayName || "");
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!transferId || !token) {
        setLoadError("Missing transfer ID or claim token. Please open the full link from your email.");
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setLoadError(null);
      try {
        const res = await getTicketTransferForClaimAction(transferId, token);
        if (cancelled) return;
        if (!res.success || !res.transfer) {
          setLoadError(res.error || "This ticket transfer link is invalid or has expired.");
          return;
        }
        setTransfer(res.transfer);
        setEventInfo(res.event ?? null);
        setReceiverName((prev) => prev || res.transfer?.intended_receiver_name || "");
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load ticket transfer.");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [transferId, token]);

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user.displayName) {
        setReceiverName((prev) => prev || cred.user.displayName || "");
      }
      toast.success(`Signed in as ${cred.user.email}`);
    } catch (err) {
      const msg =
        err instanceof Error && err.message.includes("popup-closed")
          ? "Google Sign-In was cancelled. Please try again."
          : "Could not complete Google Sign-In. Please try again.";
      toast.error(msg);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    toast.info("Signed out. Please sign in with the recipient Google account.");
  };

  if (isLoading || !authReady) {
    return <ClaimLoadingSkeleton />;
  }

  if (loadError || !transfer) {
    return (
      <div className="mx-auto max-w-lg py-10">
        <Card className="border-destructive/30 bg-destructive/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive text-lg">
              <ShieldAlert className="size-5 shrink-0" />
              Unable to Open Ticket Transfer
            </CardTitle>
            <CardDescription className="text-xs">
              {loadError || "This ticket transfer record could not be found."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs text-muted-foreground">
            <p>
              If you believe this is an error, ask the original ticket holder to check their transfer status or contact
              the Google Developer Group (GDG) Jakarta organizing team.
            </p>
            <Button asChild variant="outline" size="sm">
              <Link href="/events">Browse GDG Jakarta Events</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const effectiveStatus = completedStatus ?? transfer.status;
  const effectivePdfUrl = completedPdfUrl ?? transfer.pdf_url;

  // Completed State
  if (effectiveStatus === "completed") {
    return (
      <div className="mx-auto max-w-xl py-6">
        <Card className="border-emerald-500/30">
          <CardHeader className="space-y-2">
            <div className="flex items-center gap-2">
              <Badge className="border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                Transfer Completed
              </Badge>
              <span className="font-mono text-xs text-muted-foreground">{transfer.document_number}</span>
            </div>
            <CardTitle className="flex items-center gap-2 text-xl">
              <CheckCircle2 className="size-6 shrink-0 text-emerald-600 dark:text-emerald-400" />
              Ticket Successfully Claimed!
            </CardTitle>
            <CardDescription className="text-xs">
              Your registration for <strong>{eventInfo?.title || transfer.event_title}</strong> is now active under your
              account.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border border-border bg-muted/30 p-4 text-xs space-y-2">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Event</span>
                <span className="font-medium text-foreground text-right">
                  {eventInfo?.title || transfer.event_title}
                </span>
              </div>
              {transfer.ticket_name && (
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Ticket Tier</span>
                  <span className="font-medium text-foreground">{transfer.ticket_name}</span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Transferred From</span>
                <span className="font-medium text-foreground">{transfer.giver_name}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {effectivePdfUrl && (
                <Button asChild size="sm" className="gap-1.5 text-xs">
                  <a href={effectivePdfUrl} target="_blank" rel="noopener noreferrer">
                    <Download className="size-3.5" />
                    Download Signed Acknowledgement PDF
                  </a>
                </Button>
              )}
              <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
                <Link href={`/ticket-transfer/${transfer.id}/verify`}>
                  <ShieldCheck className="size-3.5" />
                  Verify Document
                </Link>
              </Button>
              <Button asChild variant="secondary" size="sm" className="gap-1.5 text-xs">
                <Link href="/dashboard/member/my-events">
                  Go to My Events
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Pending Organizer Approval State
  if (effectiveStatus === "pending_approval") {
    return (
      <div className="mx-auto max-w-xl py-6">
        <Card className="border-blue-500/30">
          <CardHeader className="space-y-2">
            <Badge className="w-fit border-blue-500/40 bg-blue-500/15 text-blue-700 dark:text-blue-300">
              Pending Organizer Approval
            </Badge>
            <CardTitle className="flex items-center gap-2 text-xl">
              <Clock className="size-5 shrink-0 text-blue-600 dark:text-blue-400" />
              Acknowledgement Signed — Awaiting Review
            </CardTitle>
            <CardDescription className="text-xs">
              Thank you! You have signed the ticket transfer acknowledgement for{" "}
              <strong>{eventInfo?.title || transfer.event_title}</strong>.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs text-muted-foreground">
            <p>
              GDG Jakarta organizers will review this transfer shortly. Once approved, your ticket will appear in{" "}
              <strong>My Events</strong> and the signed PDF acknowledgement will be emailed to both parties.
            </p>
            <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
              <Link href="/dashboard/member/my-events">
                Go to My Events
                <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Non-claimable terminal states
  if (effectiveStatus !== "awaiting_receiver") {
    return (
      <div className="mx-auto max-w-lg py-8">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Transfer No Longer Available</CardTitle>
            <CardDescription className="text-xs">
              This ticket transfer is currently marked as <strong className="capitalize">{effectiveStatus}</strong> and
              cannot be claimed.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" size="sm">
              <Link href="/events">Browse GDG Jakarta Events</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const expectedEmail = transfer.intended_receiver_email.trim().toLowerCase();
  const signedInEmail = currentUser?.email?.trim().toLowerCase() ?? "";
  const isEmailMatched = Boolean(currentUser && signedInEmail === expectedEmail);

  const customQuestions = Array.isArray(eventInfo?.custom_questions) ? eventInfo.custom_questions : [];
  const termsText =
    eventInfo?.ticket_transfer_terms?.trim() || transfer.terms_snapshot || DEFAULT_TICKET_TRANSFER_TERMS;

  const handleAnswerChange = (qId: string, val: unknown) => {
    setAnswers((prev) => ({ ...prev, [qId]: val }));
  };

  const handleCheckboxToggle = (qId: string, option: string, checked: boolean) => {
    setAnswers((prev) => {
      const current = Array.isArray(prev[qId]) ? (prev[qId] as string[]) : [];
      const next = checked ? Array.from(new Set([...current, option])) : current.filter((item) => item !== option);
      return { ...prev, [qId]: next };
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!isEmailMatched) {
      toast.error("Please sign in with the recipient Google account first.");
      return;
    }

    if (!receiverName.trim()) {
      toast.error("Please enter your full name.");
      return;
    }

    if (!receiverPhone.trim()) {
      toast.error("Please enter your phone / WhatsApp number.");
      return;
    }

    const accValidation = validateAccessibilityInput(accessibility);
    if (!accValidation.success) {
      setAccessibilityError(accValidation.error);
      toast.error(accValidation.error);
      return;
    }
    setAccessibilityError(undefined);

    for (const q of customQuestions) {
      if (!q.required) continue;
      const val = answers[q.id];
      const isEmpty =
        val === undefined ||
        val === null ||
        (typeof val === "string" && val.trim() === "") ||
        (Array.isArray(val) && val.length === 0);
      if (isEmpty) {
        toast.error(`Please answer the required question: ${q.label}`);
        return;
      }
    }

    if (!consentAccepted) {
      toast.error("Please accept the Ticket Transfer Acknowledgement Terms.");
      return;
    }

    if (!signatureAsset) {
      toast.error("Please draw or type and confirm your signature.");
      return;
    }

    const accessibilityNeedsText = [
      ...(accValidation.data.accessibility_needs ?? []),
      accValidation.data.accessibility_notes?.trim(),
    ]
      .filter(Boolean)
      .join("; ");

    startTransition(async () => {
      const res = await acceptTicketTransferAction({
        transferId: transfer.id,
        token,
        receiverName: receiverName.trim(),
        receiverPhone: receiverPhone.trim(),
        accessibilityStatus: accValidation.data.accessibility_status,
        accessibilityNeeds: accessibilityNeedsText || undefined,
        answers: Object.keys(answers).length > 0 ? answers : undefined,
        signatureDataUrl: signatureAsset.dataUrl,
        signatureMode: signatureAsset.mode === "draw" ? "draw" : "type",
        consentAccepted: true,
      });

      if (res.success && res.status) {
        setCompletedStatus(res.status);
        setCompletedPdfUrl(res.pdfUrl);
        toast.success(
          res.status === "completed"
            ? "Ticket transfer completed! Your ticket is now active."
            : "Acknowledgement signed! Pending organizer approval.",
        );
      } else {
        toast.error(res.error || "Failed to complete ticket transfer.");
      }
    });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card>
        <CardHeader className="space-y-3 border-b border-border/60 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="outline" className="gap-1.5 border-primary/30 bg-primary/5 text-primary text-xs">
              <ArrowRightLeft className="size-3.5" />
              Ticket Transfer Claim
            </Badge>
            <span className="font-mono text-xs text-muted-foreground">{transfer.document_number}</span>
          </div>

          <CardTitle className="text-xl sm:text-2xl">{eventInfo?.title || transfer.event_title}</CardTitle>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
            {eventInfo?.start_date && (
              <span className="flex items-center gap-1.5">
                <Calendar className="size-3.5 shrink-0" />
                {formatFirestoreDate(eventInfo.start_date, "dd MMM yyyy • HH:mm", "—")}
              </span>
            )}
            {(() => {
              const venueLabel =
                typeof eventInfo?.venue === "string"
                  ? eventInfo.venue
                  : [eventInfo?.venue?.name, eventInfo?.venue?.city].filter(Boolean).join(", ");
              const displayLocation = venueLabel || transfer.event_location;
              return displayLocation ? (
                <span className="flex items-center gap-1.5">
                  <MapPin className="size-3.5 shrink-0" />
                  {displayLocation}
                </span>
              ) : null;
            })()}
            {transfer.ticket_name && (
              <span className="flex items-center gap-1.5">
                <Ticket className="size-3.5 shrink-0" />
                {transfer.ticket_name}
              </span>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-6 pt-5">
          {/* Transfer Summary */}
          <div className="rounded-lg border border-border bg-muted/30 p-3.5 text-xs space-y-1.5">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-muted-foreground">Transferred By</span>
              <span className="font-medium text-foreground">{transfer.giver_name}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-muted-foreground">Intended Recipient</span>
              <span className="font-medium text-foreground">{transfer.intended_receiver_email}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-muted-foreground">Claim Expires</span>
              <span className="font-medium text-foreground">
                {formatFirestoreDate(transfer.expires_at, "dd MMM yyyy, HH:mm", "—")}
              </span>
            </div>
          </div>

          {/* Auth Verification Gate */}
          {!currentUser ? (
            <Alert className="border-primary/30 bg-primary/5">
              <LogIn className="size-4 text-primary" />
              <AlertTitle className="font-semibold text-sm">Sign in with Google to Claim</AlertTitle>
              <AlertDescription className="mt-2 space-y-3 text-xs">
                <p>
                  Please sign in using the Google account <strong>{transfer.intended_receiver_email}</strong> to verify
                  your identity and complete the transfer.
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={isSigningIn}
                  className="gap-1.5 text-xs"
                >
                  {isSigningIn ? <Loader2 className="size-3.5 animate-spin" /> : <LogIn className="size-3.5" />}
                  Sign in with Google
                </Button>
              </AlertDescription>
            </Alert>
          ) : !isEmailMatched ? (
            <Alert variant="destructive" className="border-destructive/40 bg-destructive/10">
              <AlertTriangle className="size-4" />
              <AlertTitle className="font-semibold text-sm">Google Account Email Mismatch</AlertTitle>
              <AlertDescription className="mt-2 space-y-3 text-xs">
                <p>
                  You are currently signed in as <strong>{currentUser.email}</strong>, but this ticket transfer was sent
                  to <strong>{transfer.intended_receiver_email}</strong>.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleSignOut()}
                  className="gap-1.5 text-xs"
                >
                  <LogOut className="size-3.5" />
                  Sign Out &amp; Switch Account
                </Button>
              </AlertDescription>
            </Alert>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                <span className="flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  Signed in as {currentUser.email}
                </span>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="text-[11px] font-medium underline hover:opacity-80 cursor-pointer"
                >
                  Switch account
                </button>
              </div>

              {/* Attendee Info */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="claim-receiver-name" className="font-medium text-xs">
                    Full Name <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="claim-receiver-name"
                    value={receiverName}
                    onChange={(e) => setReceiverName(e.target.value)}
                    placeholder="Your full name"
                    disabled={isSubmitting}
                    className="h-9 text-xs"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="claim-receiver-phone" className="font-medium text-xs">
                    Phone / WhatsApp <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="claim-receiver-phone"
                    type="tel"
                    value={receiverPhone}
                    onChange={(e) => setReceiverPhone(e.target.value)}
                    placeholder="e.g. +6281234567890"
                    disabled={isSubmitting}
                    className="h-9 text-xs"
                    required
                  />
                </div>
              </div>

              {/* Required Accessibility Question */}
              <div className="rounded-lg border border-border p-3.5">
                <AccessibilityNeedsField
                  value={accessibility}
                  onChange={(next) => {
                    setAccessibility(next);
                    if (accessibilityError) setAccessibilityError(undefined);
                  }}
                  error={accessibilityError}
                  disabled={isSubmitting}
                  idPrefix="claim-accessibility"
                />
              </div>

              {/* Event Custom Questions */}
              {customQuestions.length > 0 && (
                <div className="space-y-4 rounded-lg border border-border p-3.5">
                  <h3 className="font-semibold text-xs uppercase tracking-wide text-muted-foreground">
                    Event Registration Questions
                  </h3>
                  {customQuestions.map((q) => {
                    const val = answers[q.id];
                    return (
                      <div key={q.id} className="space-y-1.5">
                        <Label className="font-medium text-xs">
                          {q.label} {q.required ? <span className="text-destructive">*</span> : null}
                        </Label>
                        {q.description && <p className="text-[11px] text-muted-foreground">{q.description}</p>}

                        {q.type === "textarea" ? (
                          <Textarea
                            value={typeof val === "string" ? val : ""}
                            onChange={(e) => handleAnswerChange(q.id, e.target.value)}
                            placeholder={q.placeholder}
                            rows={3}
                            disabled={isSubmitting}
                            className="text-xs"
                          />
                        ) : q.type === "select" ? (
                          <Select
                            value={typeof val === "string" ? val : ""}
                            onValueChange={(v) => handleAnswerChange(q.id, v)}
                            disabled={isSubmitting}
                          >
                            <SelectTrigger className="h-9 text-xs">
                              <SelectValue placeholder={q.placeholder || "Select an option"} />
                            </SelectTrigger>
                            <SelectContent>
                              {(q.options ?? []).map((opt) => (
                                <SelectItem key={opt} value={opt} className="text-xs">
                                  {opt}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : q.type === "radio" ? (
                          <RadioGroup
                            value={typeof val === "string" ? val : ""}
                            onValueChange={(v) => handleAnswerChange(q.id, v)}
                            disabled={isSubmitting}
                            className="gap-2 pt-1"
                          >
                            {(q.options ?? []).map((opt) => (
                              <div key={opt} className="flex items-center gap-2">
                                <RadioGroupItem value={opt} id={`${q.id}-${opt}`} />
                                <Label htmlFor={`${q.id}-${opt}`} className="font-normal text-xs cursor-pointer">
                                  {opt}
                                </Label>
                              </div>
                            ))}
                          </RadioGroup>
                        ) : q.type === "checkbox" || q.type === "multiselect" ? (
                          <div className="space-y-2 pt-1">
                            {(q.options ?? []).map((opt) => {
                              const arr = Array.isArray(val) ? (val as string[]) : [];
                              const checked = arr.includes(opt);
                              return (
                                <div key={opt} className="flex items-center gap-2">
                                  <Checkbox
                                    id={`${q.id}-${opt}`}
                                    checked={checked}
                                    onCheckedChange={(c) => handleCheckboxToggle(q.id, opt, c === true)}
                                    disabled={isSubmitting}
                                  />
                                  <Label htmlFor={`${q.id}-${opt}`} className="font-normal text-xs cursor-pointer">
                                    {opt}
                                  </Label>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <Input
                            value={typeof val === "string" ? val : ""}
                            onChange={(e) => handleAnswerChange(q.id, e.target.value)}
                            placeholder={q.placeholder}
                            disabled={isSubmitting}
                            className="h-9 text-xs"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Acknowledgement Terms & Consent */}
              <div className="space-y-2">
                <Label className="font-medium text-xs">Ticket Transfer Acknowledgement Terms</Label>
                <div className="max-h-40 overflow-y-auto rounded-lg border border-border bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap">
                  {termsText}
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/20 p-3">
                <Checkbox
                  id="claim-receiver-consent"
                  checked={consentAccepted}
                  onCheckedChange={(checked) => setConsentAccepted(Boolean(checked))}
                  disabled={isSubmitting}
                  className="mt-0.5 shrink-0"
                />
                <Label
                  htmlFor="claim-receiver-consent"
                  className="block cursor-pointer select-none font-normal text-xs leading-relaxed text-foreground"
                >
                  I have read and agree to the Ticket Transfer Acknowledgement Terms above and confirm my attendance
                  details. <span className="font-bold text-destructive">*</span>
                </Label>
              </div>

              {/* Signature Capture */}
              <div className="space-y-2 rounded-lg border border-border p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <Label className="flex items-center gap-1.5 font-medium text-xs">
                    <PenTool className="size-3.5 text-primary" />
                    Your Digital Signature <span className="text-destructive">*</span>
                  </Label>
                  {signatureAsset && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isSubmitting}
                      onClick={() => setSignatureAsset(null)}
                      className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                    >
                      <RotateCcw className="size-3" />
                      Redraw / Change
                    </Button>
                  )}
                </div>

                {signatureAsset ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-center rounded-md border border-emerald-500/30 bg-white p-3">
                      <img
                        src={signatureAsset.dataUrl}
                        alt="Your confirmed signature"
                        className="max-h-24 max-w-full object-contain"
                      />
                    </div>
                    <p className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="size-3.5 shrink-0" />
                      Signature captured ({signatureAsset.label})
                    </p>
                  </div>
                ) : (
                  <SignatureCreatorStudio
                    defaultFullName={receiverName || currentUser.displayName || ""}
                    allowedModes={["draw", "type"]}
                    hideStampButton
                    primaryActionLabel="Confirm Signature"
                    disabled={isSubmitting}
                    onAddPlacement={(asset) => {
                      setSignatureAsset(asset);
                      toast.success("Signature captured!");
                    }}
                  />
                )}
              </div>

              <Button
                type="submit"
                className="w-full gap-2 font-semibold text-xs"
                disabled={isSubmitting || !consentAccepted || !signatureAsset}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Completing Transfer &amp; Signing PDF...
                  </>
                ) : (
                  <>
                    <ExternalLink className="size-4" />
                    Sign &amp; Claim Ticket
                  </>
                )}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
