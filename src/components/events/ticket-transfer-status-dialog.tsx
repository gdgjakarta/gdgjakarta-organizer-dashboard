"use client";

import { useState, useTransition } from "react";

import Link from "next/link";

import {
  AlertCircle,
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { formatFirestoreDate } from "@/lib/date-utils";
import type { TicketTransferRecord, TicketTransferStatus } from "@/lib/firestore/types";
import { cn } from "@/lib/utils";
import { cancelTicketTransferAction } from "@/server/ticket-transfer-actions";

interface TicketTransferStatusDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  transfer: TicketTransferRecord;
  canCancel?: boolean;
  onCancelled?: (transferId: string) => void;
}

const STATUS_META: Record<TicketTransferStatus, { label: string; badgeClass: string; bannerClass: string }> = {
  awaiting_receiver: {
    label: "Awaiting Recipient",
    badgeClass: "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300",
    bannerClass: "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200",
  },
  pending_approval: {
    label: "Pending Organizer Approval",
    badgeClass: "border-blue-500/40 bg-blue-500/15 text-blue-700 dark:text-blue-300",
    bannerClass: "border-blue-500/30 bg-blue-500/10 text-blue-900 dark:text-blue-200",
  },
  completed: {
    label: "Completed",
    badgeClass: "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    bannerClass: "border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200",
  },
  rejected: {
    label: "Rejected",
    badgeClass: "border-destructive/40 bg-destructive/15 text-destructive",
    bannerClass: "border-destructive/30 bg-destructive/10 text-destructive",
  },
  cancelled: {
    label: "Cancelled",
    badgeClass: "border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300",
    bannerClass: "border-border bg-muted/40 text-muted-foreground",
  },
  expired: {
    label: "Expired",
    badgeClass: "border-zinc-500/30 bg-zinc-500/15 text-zinc-700 dark:text-zinc-400",
    bannerClass: "border-border bg-muted/40 text-muted-foreground",
  },
};

export function TicketTransferStatusDialog({
  isOpen,
  onOpenChange,
  transfer,
  canCancel = true,
  onCancelled,
}: TicketTransferStatusDialogProps) {
  const [cancelReason, setCancelReason] = useState("");
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [isCancelling, startTransition] = useTransition();

  const meta = STATUS_META[transfer.status] ?? STATUS_META.awaiting_receiver;
  const isCancellable =
    canCancel && (transfer.status === "awaiting_receiver" || transfer.status === "pending_approval");

  const handleCancelTransfer = () => {
    startTransition(async () => {
      const res = await cancelTicketTransferAction(transfer.id, cancelReason.trim() || undefined);
      if (res.success) {
        toast.success("Ticket transfer cancelled. Your original ticket remains active.");
        setShowCancelConfirm(false);
        setCancelReason("");
        onCancelled?.(transfer.id);
        onOpenChange(false);
      } else {
        toast.error(res.error || "Failed to cancel ticket transfer.");
      }
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-2 pr-6">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <ArrowRightLeft className="size-4" />
            </span>
            <div className="min-w-0">
              <DialogTitle className="text-base sm:text-lg">Ticket Transfer Status</DialogTitle>
              <DialogDescription className="truncate text-xs">{transfer.event_title}</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4">
          {/* Status Banner */}
          <div
            className={cn("flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3", meta.bannerClass)}
          >
            <div className="flex items-center gap-2">
              {transfer.status === "completed" ? (
                <CheckCircle2 className="size-4 shrink-0" />
              ) : transfer.status === "rejected" || transfer.status === "cancelled" || transfer.status === "expired" ? (
                <XCircle className="size-4 shrink-0" />
              ) : (
                <Clock className="size-4 shrink-0" />
              )}
              <span className="font-semibold text-xs">Transfer Status</span>
            </div>
            <Badge variant="outline" className={cn("font-semibold text-[11px]", meta.badgeClass)}>
              {meta.label}
            </Badge>
          </div>

          {transfer.status === "rejected" && transfer.rejection_reason && (
            <Alert variant="destructive" className="border-destructive/30 bg-destructive/10">
              <AlertCircle className="size-4" />
              <AlertTitle className="font-semibold text-xs">Transfer Rejected by Organizer</AlertTitle>
              <AlertDescription className="mt-1 text-xs">{transfer.rejection_reason}</AlertDescription>
            </Alert>
          )}

          {transfer.status === "cancelled" && transfer.cancellation_reason && (
            <Alert className="border-border bg-muted/40">
              <AlertCircle className="size-4" />
              <AlertTitle className="font-semibold text-xs">Cancellation Reason</AlertTitle>
              <AlertDescription className="mt-1 text-xs">{transfer.cancellation_reason}</AlertDescription>
            </Alert>
          )}

          {/* Transfer Details */}
          <div className="space-y-2.5 rounded-lg border border-border bg-muted/20 p-3.5 text-xs">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-muted-foreground">Document Number</span>
              <span className="font-mono font-semibold text-foreground">{transfer.document_number}</span>
            </div>
            {transfer.ticket_name && (
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-muted-foreground">Ticket Tier</span>
                <span className="font-medium text-foreground">{transfer.ticket_name}</span>
              </div>
            )}
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-muted-foreground">From (Giver)</span>
              <span className="font-medium text-foreground text-right">
                {transfer.giver_name} ({transfer.giver_email})
              </span>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-muted-foreground">To (Recipient)</span>
              <span className="font-medium text-foreground text-right">
                {transfer.receiver_name || transfer.intended_receiver_name} (
                {transfer.receiver_email || transfer.intended_receiver_email})
              </span>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-border/50 border-t pt-2">
              <span className="text-muted-foreground">Initiated</span>
              <span className="text-foreground">
                {formatFirestoreDate(transfer.giver_signed_at || transfer.created_at, "dd MMM yyyy, HH:mm", "—")}
              </span>
            </div>
            {transfer.status === "awaiting_receiver" && transfer.expires_at && (
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-muted-foreground">Claim Deadline</span>
                <span className="text-foreground">
                  {formatFirestoreDate(transfer.expires_at, "dd MMM yyyy, HH:mm", "—")}
                </span>
              </div>
            )}
            {transfer.receiver_signed_at && (
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-muted-foreground">Recipient Signed</span>
                <span className="text-foreground">
                  {formatFirestoreDate(transfer.receiver_signed_at, "dd MMM yyyy, HH:mm", "—")}
                </span>
              </div>
            )}
            {transfer.completed_at && (
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-muted-foreground">Completed</span>
                <span className="text-foreground">
                  {formatFirestoreDate(transfer.completed_at, "dd MMM yyyy, HH:mm", "—")}
                </span>
              </div>
            )}
          </div>

          {/* Signed PDF Actions when Completed */}
          {transfer.status === "completed" && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
              {transfer.pdf_url && (
                <Button asChild size="sm" className="gap-1.5 text-xs">
                  <a href={transfer.pdf_url} target="_blank" rel="noopener noreferrer">
                    <Download className="size-3.5" />
                    Download Signed Acknowledgement PDF
                  </a>
                </Button>
              )}
              <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
                <Link href={`/ticket-transfer/${transfer.id}/verify`} target="_blank">
                  <ShieldCheck className="size-3.5" />
                  Verify Document
                  <ExternalLink className="size-3" />
                </Link>
              </Button>
            </div>
          )}

          {/* Cancel Transfer Confirmation */}
          {isCancellable && showCancelConfirm && (
            <div className="space-y-2.5 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
              <Label htmlFor="cancel-transfer-reason" className="font-medium text-xs text-destructive">
                Cancel Transfer Request? (Optional reason)
              </Label>
              <Input
                id="cancel-transfer-reason"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Changed my mind, recipient cannot attend"
                disabled={isCancelling}
                className="h-8 text-xs"
              />
              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowCancelConfirm(false)}
                  disabled={isCancelling}
                  className="h-7 text-xs"
                >
                  Keep Transfer
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={handleCancelTransfer}
                  disabled={isCancelling}
                  className="h-7 gap-1.5 text-xs"
                >
                  {isCancelling ? <Loader2 className="size-3 animate-spin" /> : null}
                  Confirm Cancel
                </Button>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          {isCancellable && !showCancelConfirm && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowCancelConfirm(true)}
              className="gap-1.5 border-destructive/40 text-destructive text-xs hover:bg-destructive/10 hover:text-destructive"
            >
              Cancel Transfer
            </Button>
          )}
          <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
