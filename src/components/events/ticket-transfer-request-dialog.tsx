"use client";

import type React from "react";
import { useState, useTransition } from "react";

import { ArrowRightLeft, CheckCircle2, FileText, Loader2, PenTool, RotateCcw } from "lucide-react";
import { toast } from "sonner";

import { type CreatedSignatureAsset, SignatureCreatorStudio } from "@/components/signature-creator-studio";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_TICKET_TRANSFER_TERMS } from "@/lib/events/ticket-transfer";
import type { FirestoreEvent, FirestoreRegistration } from "@/lib/firestore/types";
import { initiateTicketTransferAction } from "@/server/ticket-transfer-actions";

interface TicketTransferRequestDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  registration: FirestoreRegistration;
  event?: FirestoreEvent;
  onSuccess?: (result: { transferId: string; documentNumber?: string; expiresAt?: string }) => void;
}

export function TicketTransferRequestDialog({
  isOpen,
  onOpenChange,
  registration,
  event,
  onSuccess,
}: TicketTransferRequestDialogProps) {
  const [receiverName, setReceiverName] = useState("");
  const [receiverEmail, setReceiverEmail] = useState("");
  const [reason, setReason] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [signatureAsset, setSignatureAsset] = useState<CreatedSignatureAsset | null>(null);
  const [isSubmitting, startTransition] = useTransition();

  const termsText = event?.ticket_transfer_terms?.trim() || DEFAULT_TICKET_TRANSFER_TERMS;
  const ticketLabel = registration.ticket_tier ?? registration.ticket_name ?? "Event Ticket";

  const resetForm = () => {
    setReceiverName("");
    setReceiverEmail("");
    setReason("");
    setConsentAccepted(false);
    setSignatureAsset(null);
  };

  const handleOpenChange = (open: boolean) => {
    if (!open && !isSubmitting) {
      resetForm();
    }
    onOpenChange(open);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const trimmedName = receiverName.trim();
    const trimmedEmail = receiverEmail.trim().toLowerCase();

    if (!trimmedName) {
      toast.error("Please enter the recipient's full name.");
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      toast.error("Please enter a valid recipient email address.");
      return;
    }
    if (trimmedEmail === registration.member_email?.trim().toLowerCase()) {
      toast.error("You cannot transfer a ticket to your own email address.");
      return;
    }
    if (!consentAccepted) {
      toast.error("Please read and accept the ticket transfer acknowledgement terms.");
      return;
    }
    if (!signatureAsset) {
      toast.error("Please draw or type and confirm your signature before submitting.");
      return;
    }

    startTransition(async () => {
      const res = await initiateTicketTransferAction({
        sourceRegistrationId: registration.id,
        receiverName: trimmedName,
        receiverEmail: trimmedEmail,
        reason: reason.trim() || undefined,
        signatureDataUrl: signatureAsset.dataUrl,
        signatureMode: signatureAsset.mode === "draw" ? "draw" : "type",
        consentAccepted: true,
      });

      if (res.success && res.transferId) {
        toast.success("Ticket transfer initiated! A claim link has been sent to the recipient.");
        onSuccess?.({
          transferId: res.transferId,
          documentNumber: res.documentNumber,
          expiresAt: res.expiresAt,
        });
        resetForm();
        onOpenChange(false);
      } else {
        toast.error(res.error || "Failed to initiate ticket transfer.");
      }
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-2 pr-6">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <ArrowRightLeft className="size-4" />
            </span>
            <div className="min-w-0">
              <DialogTitle className="text-base sm:text-lg">Transfer Ticket</DialogTitle>
              <DialogDescription className="truncate text-xs">
                {registration.event_title || event?.title} • {ticketLabel}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <Alert className="border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200">
          <FileText className="size-4 text-amber-600 dark:text-amber-400" />
          <AlertTitle className="font-semibold text-xs">Signed Acknowledgement Required</AlertTitle>
          <AlertDescription className="mt-1 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
            Once the recipient claims and signs this transfer
            {event?.ticket_transfer_requires_approval ? " (and an organizer approves it)" : ""}, your original ticket QR
            code will be permanently invalidated and a signed PDF acknowledgement will be generated.
          </AlertDescription>
        </Alert>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="transfer-receiver-name" className="font-medium text-xs">
                Recipient Full Name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="transfer-receiver-name"
                value={receiverName}
                onChange={(e) => setReceiverName(e.target.value)}
                placeholder="e.g. Budi Santoso"
                disabled={isSubmitting}
                className="h-9 text-xs"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="transfer-receiver-email" className="font-medium text-xs">
                Recipient Email <span className="text-destructive">*</span>
              </Label>
              <Input
                id="transfer-receiver-email"
                type="email"
                value={receiverEmail}
                onChange={(e) => setReceiverEmail(e.target.value)}
                placeholder="recipient@example.com"
                disabled={isSubmitting}
                className="h-9 text-xs"
                required
              />
              <p className="text-[10px] text-muted-foreground">
                The recipient must sign in with this Google account email to claim.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="transfer-reason" className="font-medium text-xs">
              Reason for Transfer (Optional)
            </Label>
            <Textarea
              id="transfer-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Schedule conflict, transferring to a colleague..."
              rows={2}
              disabled={isSubmitting}
              className="resize-none text-xs leading-relaxed"
            />
          </div>

          {/* Scrollable Acknowledgement Terms */}
          <div className="space-y-1.5">
            <Label className="font-medium text-xs">Ticket Transfer Acknowledgement Terms</Label>
            <div className="max-h-36 overflow-y-auto rounded-lg border border-border bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap">
              {termsText}
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/20 p-3">
            <Checkbox
              id="transfer-giver-consent"
              checked={consentAccepted}
              onCheckedChange={(checked) => setConsentAccepted(Boolean(checked))}
              disabled={isSubmitting}
              className="mt-0.5 shrink-0"
            />
            <Label
              htmlFor="transfer-giver-consent"
              className="block cursor-pointer select-none font-normal text-xs leading-relaxed text-foreground"
            >
              I have read and agree to the Ticket Transfer Acknowledgement Terms above and authorize transferring this
              ticket to the named recipient. <span className="font-bold text-destructive">*</span>
            </Label>
          </div>

          {/* Signature Capture */}
          <div className="space-y-2 rounded-lg border border-border p-3">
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
                defaultFullName={registration.member_name || ""}
                allowedModes={["draw", "type"]}
                hideStampButton
                primaryActionLabel="Confirm Signature"
                disabled={isSubmitting}
                onAddPlacement={(asset) => {
                  setSignatureAsset(asset);
                  toast.success("Signature captured! Review and submit your transfer request.");
                }}
              />
            )}
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting || !consentAccepted || !signatureAsset}
              className="gap-1.5"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Submitting...
                </>
              ) : (
                <>
                  <ArrowRightLeft className="size-3.5" />
                  Send Transfer Request
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
