"use client";

import { AlertTriangle, Loader2, MailCheck, Send } from "lucide-react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { requiresBulkEmailApi, SINGLE_SEND_BULK_THRESHOLD, SMTP_DAILY_RECIPIENT_LIMIT } from "@/lib/email-rate-limit";

export interface BulkEmailSwitchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** How many recipients the pending action is about to email. */
  recipientCount: number;
  /** Human description of the batch, e.g. "reject 68 applicants". */
  actionLabel: string;
  /** Explain the side effects of queueing (status changes still happen immediately). */
  bulkNote?: string;
  onSendWithBulkApi?: () => void;
  onSendIndividually: () => void;
  isSubmitting?: boolean;
  /**
   * Set when this batch has no bulk-queue equivalent (for example regenerated payment links, whose
   * per-recipient URLs cannot be templated). The dialog then warns only and offers a single
   * "send individually" confirmation.
   */
  bulkUnavailableReason?: string;
}

/**
 * Guard shown before a dashboard batch action loops over the single Send Email API.
 * Keeps the organizer on the shared Google Workspace SMTP relay budget by offering the
 * throttled Send Bulk Email API queue (n8n "Bulk Email Sender Worker") instead.
 */
export function BulkEmailSwitchDialog({
  open,
  onOpenChange,
  recipientCount,
  actionLabel,
  bulkNote,
  onSendWithBulkApi,
  onSendIndividually,
  isSubmitting = false,
  bulkUnavailableReason,
}: BulkEmailSwitchDialogProps) {
  const bulkOnly = !bulkUnavailableReason && requiresBulkEmailApi(recipientCount);
  const warnOnly = Boolean(bulkUnavailableReason);

  return (
    <AlertDialog open={open} onOpenChange={(next) => !isSubmitting && onOpenChange(next)}>
      <AlertDialogContent className="data-[size=default]:max-w-[calc(100%-2rem)] sm:max-w-lg data-[size=default]:sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-amber-500/10 text-amber-600 dark:text-amber-500">
            <AlertTriangle />
          </AlertDialogMedia>
          <AlertDialogTitle>
            {warnOnly ? "This batch sends one email per recipient" : "Switch to the bulk email queue?"}
          </AlertDialogTitle>
          <AlertDialogDescription className="space-y-2.5 pt-1 text-left text-sm">
            <span className="block text-foreground">
              You are about to email <strong className="text-foreground">{recipientCount.toLocaleString()}</strong>{" "}
              recipient{recipientCount === 1 ? "" : "s"} to {actionLabel}.
            </span>
            <span className="block text-muted-foreground text-xs leading-relaxed">
              Sending this individually means one Send Email API request per recipient through the{" "}
              <span className="font-medium text-foreground">info@gdgjakarta.org</span> Google Workspace relay, which
              allows about {SMTP_DAILY_RECIPIENT_LIMIT.toLocaleString()} recipients per 24 hours shared with ticket,
              receipt, and OTP mail. Batches above {SINGLE_SEND_BULK_THRESHOLD} risk hitting the relay throttle
              mid-send, leaving part of the list undelivered.
            </span>
            {warnOnly ? (
              <span className="block rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-800 text-xs leading-relaxed dark:text-amber-300">
                {bulkUnavailableReason}
              </span>
            ) : (
              <span className="block rounded-md border bg-muted/40 p-2.5 text-xs leading-relaxed">
                <span className="flex items-center gap-1.5 font-medium text-foreground">
                  <MailCheck className="size-3.5 shrink-0" />
                  Send Bulk Email API
                </span>
                <span className="mt-1 block text-muted-foreground">
                  Queues the same template and sends it in small background batches with automatic quota back-off.
                  Duplicates are removed, and every recipient still receives a personalised email.
                  {bulkNote ? ` ${bulkNote}` : ""}
                </span>
              </span>
            )}
            {bulkOnly ? (
              <span className="block rounded-md border border-destructive/30 bg-destructive/5 p-2 text-destructive text-xs leading-relaxed">
                {recipientCount.toLocaleString()} recipients is too many to send individually in one go, so the bulk
                queue is the only option here.
              </span>
            ) : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
          <AlertDialogCancel disabled={isSubmitting}>Cancel</AlertDialogCancel>
          <Button
            type="button"
            variant={warnOnly ? "default" : "outline"}
            disabled={isSubmitting || bulkOnly}
            title={bulkOnly ? "Too many recipients for the single Send Email API" : undefined}
            onClick={onSendIndividually}
          >
            {isSubmitting && warnOnly ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
            {warnOnly ? `Send to all ${recipientCount.toLocaleString()}` : "Send individually"}
          </Button>
          {warnOnly ? null : (
            <Button type="button" disabled={isSubmitting} onClick={onSendWithBulkApi}>
              {isSubmitting ? <Loader2 className="size-3.5 animate-spin" /> : <MailCheck className="size-3.5" />}
              Use Bulk Email API
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
