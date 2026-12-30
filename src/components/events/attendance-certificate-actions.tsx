"use client";

import { useCallback, useState } from "react";

import { Award, Check, Copy, Download, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { CertificatePreviewConfirmDialog } from "@/components/events/certificate-preview-confirm-dialog";
import { Button } from "@/components/ui/button";
import { auth } from "@/config/firebase";
import {
  buildCertificateVerifyUrl,
  isEventWrappedUpForCertificates,
  isRegistrationEligibleForAttendanceCertificate,
} from "@/lib/events/certificate-utils";
import type { EventCertificateConfig, EventCertificateRecord, FirestoreRegistration } from "@/lib/firestore/types";
import { claimAttendanceCertificateAction, previewAttendanceCertificateAction } from "@/server/certificate-actions";

interface AttendanceCertificateActionsProps {
  event: {
    id: string;
    title: string;
    status?: string;
    end_date?: string;
    certificate_config?: EventCertificateConfig;
  };
  registration?: Pick<FirestoreRegistration, "id" | "is_checked_in" | "status"> & {
    member_name?: string;
  } | null;
  variant?: "compact" | "card" | "inline";
  className?: string;
}

export function AttendanceCertificateActions({
  event,
  registration,
  variant = "inline",
  className,
}: AttendanceCertificateActionsProps) {
  const [cachedCert, setCachedCert] = useState<EventCertificateRecord | null>(null);
  const [busyMode, setBusyMode] = useState<"download" | "copy" | null>(null);
  const [copied, setCopied] = useState(false);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<"download" | "copy">("download");
  const [previewInitialName, setPreviewInitialName] = useState("");
  const [previewInitialPdf, setPreviewInitialPdf] = useState<string | null>(null);

  const isEligible =
    Boolean(registration?.id) &&
    isEventWrappedUpForCertificates(event) &&
    isRegistrationEligibleForAttendanceCertificate(registration);

  const triggerDownload = useCallback(
    (cert: EventCertificateRecord) => {
      const link = document.createElement("a");
      link.href = cert.pdf_url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.download = `Certificate-of-Attendance-${event.title.replace(/[^a-zA-Z0-9]+/g, "-")}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success("Certificate ready for download!");
    },
    [event.title],
  );

  const triggerCopyLink = useCallback(async (verifyUrl: string) => {
    await navigator.clipboard.writeText(verifyUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
    toast.success("Certificate link copied!", {
      action: {
        label: "Open",
        onClick: () => window.open(verifyUrl, "_blank", "noopener,noreferrer"),
      },
    });
  }, []);

  const handleLoadPreview = useCallback(
    async (name: string) => {
      const user = auth?.currentUser;
      if (!user || !registration?.id) {
        return { success: false, error: "Please sign in to preview your attendance certificate." };
      }
      const idToken = await user.getIdToken();
      const res = await previewAttendanceCertificateAction({
        eventId: event.id,
        registrationId: registration.id,
        idToken,
        recipientName: name,
      });
      if (res.existingCertificate && res.verifyUrl) {
        setCachedCert(res.existingCertificate);
        setPreviewOpen(false);
        if (pendingAction === "download") {
          triggerDownload(res.existingCertificate);
        } else {
          await triggerCopyLink(res.verifyUrl);
        }
        return { success: false, error: "Your certificate has already been issued." };
      }
      return {
        success: res.success,
        pdfBase64: res.pdfBase64,
        resolvedName: res.resolvedName,
        error: res.error,
      };
    },
    [event.id, registration?.id, pendingAction, triggerDownload, triggerCopyLink],
  );

  if (!isEligible || !registration?.id) {
    return null;
  }

  const startAction = async (mode: "download" | "copy", e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (cachedCert) {
      if (mode === "download") {
        triggerDownload(cachedCert);
      } else {
        try {
          await triggerCopyLink(buildCertificateVerifyUrl(cachedCert.token));
        } catch {
          toast.error("Failed to copy certificate link.");
        }
      }
      return;
    }

    const user = auth?.currentUser;
    if (!user) {
      toast.error("Please sign in to access your attendance certificate.");
      return;
    }

    setBusyMode(mode);
    const toastId = toast.loading("Loading certificate preview...");
    try {
      const idToken = await user.getIdToken();
      const res = await previewAttendanceCertificateAction({
        eventId: event.id,
        registrationId: registration.id,
        idToken,
      });
      toast.dismiss(toastId);

      if (!res.success) {
        toast.error(res.error || "Could not load your attendance certificate.");
        return;
      }

      if (res.existingCertificate && res.verifyUrl) {
        setCachedCert(res.existingCertificate);
        if (mode === "download") {
          triggerDownload(res.existingCertificate);
        } else {
          await triggerCopyLink(res.verifyUrl);
        }
        return;
      }

      setPendingAction(mode);
      setPreviewInitialName(res.defaultName || registration.member_name || "Attendee");
      setPreviewInitialPdf(res.pdfBase64 ?? null);
      setPreviewOpen(true);
    } catch {
      toast.dismiss(toastId);
      toast.error("Failed to load certificate preview. Please try again.");
    } finally {
      setBusyMode(null);
    }
  };

  const handleConfirmGenerate = async (finalName: string): Promise<boolean> => {
    const user = auth?.currentUser;
    if (!user) {
      toast.error("Please sign in to generate your attendance certificate.");
      return false;
    }

    try {
      const idToken = await user.getIdToken();
      const res = await claimAttendanceCertificateAction({
        eventId: event.id,
        registrationId: registration.id,
        idToken,
        recipientName: finalName,
      });

      if (!res.success || !res.certificate || !res.verifyUrl) {
        toast.error(res.error || "Could not generate your attendance certificate.");
        return false;
      }

      setCachedCert(res.certificate);
      if (pendingAction === "download") {
        triggerDownload(res.certificate);
      } else {
        await triggerCopyLink(res.verifyUrl);
      }
      return true;
    } catch {
      toast.error("Failed to generate certificate. Please try again.");
      return false;
    }
  };

  const previewDialog = (
    <CertificatePreviewConfirmDialog
      open={previewOpen}
      onOpenChange={setPreviewOpen}
      title="Preview & Confirm Your Certificate"
      description="Review how your name looks on the certificate before it is issued. If it wraps or looks too long, shorten or adjust it below."
      initialName={previewInitialName}
      initialPdfBase64={previewInitialPdf}
      confirmLabel={pendingAction === "download" ? "Confirm & Download PDF" : "Confirm & Copy Link"}
      footerHint="Once generated, this name will be locked on your verified attendance certificate."
      onLoadPreview={handleLoadPreview}
      onConfirm={handleConfirmGenerate}
    />
  );

  if (variant === "card") {
    return (
      <>
        <div className={`rounded-xl border border-primary/20 bg-primary/5 p-4 ${className ?? ""}`}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Award className="size-5" />
              </div>
              <div className="min-w-0">
                <h4 className="text-sm font-semibold">Your Attendance Certificate is Ready</h4>
                <p className="text-xs text-muted-foreground">
                  Thank you for checking in at {event.title}. Preview your name, download your PDF, or share your
                  verified link.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={(e) => void startAction("download", e)} disabled={busyMode !== null}>
                {busyMode === "download" ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                ) : (
                  <Download className="mr-1.5 size-4" />
                )}
                {busyMode === "download" ? "Preparing..." : "Download PDF"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={(e) => void startAction("copy", e)}
                disabled={busyMode !== null}
              >
                {busyMode === "copy" ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                ) : copied ? (
                  <Check className="mr-1.5 size-4 text-emerald-600" />
                ) : (
                  <Copy className="mr-1.5 size-4" />
                )}
                {copied ? "Copied!" : "Copy Link"}
              </Button>
              {cachedCert && (
                <Button size="sm" variant="ghost" asChild>
                  <a href={buildCertificateVerifyUrl(cachedCert.token)} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="mr-1.5 size-3.5" />
                    View
                  </a>
                </Button>
              )}
            </div>
          </div>
        </div>
        {previewDialog}
      </>
    );
  }

  return (
    <>
      <div className={`flex flex-wrap items-center gap-1.5 ${className ?? ""}`}>
        <Button
          size={variant === "compact" ? "sm" : "default"}
          variant="default"
          className={variant === "compact" ? "h-8 text-xs" : ""}
          onClick={(e) => void startAction("download", e)}
          disabled={busyMode !== null}
        >
          {busyMode === "download" ? (
            <Loader2 className="mr-1.5 size-3.5 animate-spin" />
          ) : (
            <Award className="mr-1.5 size-3.5" />
          )}
          {busyMode === "download" ? "Preparing..." : "Certificate"}
        </Button>
        <Button
          size={variant === "compact" ? "sm" : "default"}
          variant="outline"
          className={variant === "compact" ? "h-8 text-xs" : ""}
          onClick={(e) => void startAction("copy", e)}
          disabled={busyMode !== null}
          title="Copy public certificate verification link"
        >
          {busyMode === "copy" ? (
            <Loader2 className="mr-1.5 size-3.5 animate-spin" />
          ) : copied ? (
            <Check className="mr-1.5 size-3.5 text-emerald-600" />
          ) : (
            <Copy className="mr-1.5 size-3.5" />
          )}
          {copied ? "Copied" : "Copy Link"}
        </Button>
      </div>
      {previewDialog}
    </>
  );
}
