"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";

import {
  ArrowRight,
  Ban,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  Hourglass,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Ticket,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatFirestoreDate } from "@/lib/date-utils";
import type { FirestoreEvent, TicketTransferRecord, TicketTransferStatus } from "@/lib/firestore/types";
import { cn } from "@/lib/utils";
import {
  cancelTicketTransferAction,
  getEventTicketTransfersAction,
  reviewTicketTransferAction,
} from "@/server/ticket-transfer-actions";

interface TransfersTabProps {
  eventId: string;
  event: FirestoreEvent;
}

const TRANSFER_STATUS_META: Record<
  TicketTransferStatus,
  { label: string; badgeClass: string; icon: React.ComponentType<{ className?: string }> }
> = {
  awaiting_receiver: {
    label: "Awaiting Receiver",
    badgeClass: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    icon: Hourglass,
  },
  pending_approval: {
    label: "Pending Approval",
    badgeClass: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
    icon: Clock,
  },
  completed: {
    label: "Completed",
    badgeClass: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    icon: CheckCircle2,
  },
  rejected: {
    label: "Rejected",
    badgeClass: "border-destructive/30 bg-destructive/10 text-destructive",
    icon: XCircle,
  },
  cancelled: {
    label: "Cancelled",
    badgeClass: "border-slate-500/30 bg-slate-500/10 text-slate-600 dark:text-slate-400",
    icon: Ban,
  },
  expired: {
    label: "Expired",
    badgeClass: "border-zinc-500/30 bg-zinc-500/10 text-zinc-600 dark:text-zinc-400",
    icon: Clock,
  },
};

const SKELETON_KEYS = ["tr-skel-1", "tr-skel-2", "tr-skel-3", "tr-skel-4"];

type PendingActionState =
  | { type: "approve"; transfer: TicketTransferRecord }
  | { type: "reject"; transfer: TicketTransferRecord }
  | { type: "cancel"; transfer: TicketTransferRecord }
  | null;

export function TransfersTab({ eventId, event }: TransfersTabProps) {
  const [transfers, setTransfers] = useState<TicketTransferRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, startRefresh] = useTransition();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [pendingAction, setPendingAction] = useState<PendingActionState>(null);
  const [actionNotes, setActionNotes] = useState("");
  const [isSubmittingAction, startActionTransition] = useTransition();

  const loadTransfers = useCallback(async () => {
    try {
      const res = await getEventTicketTransfersAction(String(eventId));
      if (res.success) {
        setTransfers(res.transfers ?? []);
      } else {
        toast.error(res.error || "Failed to load ticket transfers.");
      }
    } catch {
      toast.error("An error occurred while loading ticket transfers.");
    } finally {
      setIsLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    setIsLoading(true);
    void loadTransfers();
  }, [loadTransfers]);

  const handleRefresh = () => {
    startRefresh(async () => {
      await loadTransfers();
      toast.success("Ticket transfers refreshed.");
    });
  };

  const counts = useMemo(() => {
    let awaitingReceiver = 0;
    let pendingApproval = 0;
    let completed = 0;
    for (const t of transfers) {
      if (t.status === "awaiting_receiver") awaitingReceiver++;
      else if (t.status === "pending_approval") pendingApproval++;
      else if (t.status === "completed") completed++;
    }
    return {
      total: transfers.length,
      awaitingReceiver,
      pendingApproval,
      completed,
    };
  }, [transfers]);

  const filteredTransfers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transfers.filter((t) => {
      if (statusFilter !== "all" && t.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        t.document_number,
        t.giver_name,
        t.giver_email,
        t.intended_receiver_name,
        t.intended_receiver_email,
        t.receiver_name,
        t.receiver_email,
        t.ticket_name,
        t.ticket_tier,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [transfers, searchQuery, statusFilter]);

  const openActionDialog = (type: "approve" | "reject" | "cancel", transfer: TicketTransferRecord) => {
    setActionNotes("");
    setPendingAction({ type, transfer });
  };

  const handleConfirmAction = () => {
    if (!pendingAction) return;
    const { type, transfer } = pendingAction;
    const trimmedNotes = actionNotes.trim() || undefined;

    startActionTransition(async () => {
      try {
        if (type === "approve" || type === "reject") {
          const res = await reviewTicketTransferAction(transfer.id, type, trimmedNotes);
          if (res.success) {
            toast.success(
              type === "approve"
                ? `Approved ticket transfer ${transfer.document_number}.`
                : `Rejected ticket transfer ${transfer.document_number}.`,
            );
            setPendingAction(null);
            await loadTransfers();
          } else {
            toast.error(res.error || `Failed to ${type} ticket transfer.`);
          }
        } else {
          const res = await cancelTicketTransferAction(transfer.id, trimmedNotes);
          if (res.success) {
            toast.success(`Cancelled ticket transfer ${transfer.document_number}.`);
            setPendingAction(null);
            await loadTransfers();
          } else {
            toast.error(res.error || "Failed to cancel ticket transfer.");
          }
        }
      } catch {
        toast.error("An unexpected error occurred while processing this transfer.");
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="shadow-xs border-border/70">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <FileCheck2 className="size-3.5 text-primary" />
              Total Transfers
            </CardDescription>
            {isLoading ? (
              <Skeleton className="my-1 h-8 w-16" />
            ) : (
              <CardTitle className="font-bold text-2xl text-foreground">{counts.total}</CardTitle>
            )}
          </CardHeader>
          <CardContent className="px-4 pt-0 pb-4">
            <p className="text-[11px] text-muted-foreground">All transfer requests for this event</p>
          </CardContent>
        </Card>

        <Card className="shadow-xs border-border/70">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Hourglass className="size-3.5 text-amber-600 dark:text-amber-400" />
              Awaiting Receiver
            </CardDescription>
            {isLoading ? (
              <Skeleton className="my-1 h-8 w-16" />
            ) : (
              <CardTitle className="font-bold text-2xl text-amber-600 dark:text-amber-400">
                {counts.awaitingReceiver}
              </CardTitle>
            )}
          </CardHeader>
          <CardContent className="px-4 pt-0 pb-4">
            <p className="text-[11px] text-muted-foreground">Waiting for recipient signature</p>
          </CardContent>
        </Card>

        <Card className="shadow-xs border-border/70">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Clock className="size-3.5 text-blue-600 dark:text-blue-400" />
              Pending Approval
            </CardDescription>
            {isLoading ? (
              <Skeleton className="my-1 h-8 w-16" />
            ) : (
              <CardTitle className="font-bold text-2xl text-blue-600 dark:text-blue-400">
                {counts.pendingApproval}
              </CardTitle>
            )}
          </CardHeader>
          <CardContent className="px-4 pt-0 pb-4">
            <p className="text-[11px] text-muted-foreground">Ready for organizer review</p>
          </CardContent>
        </Card>

        <Card className="shadow-xs border-border/70">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              Completed
            </CardDescription>
            {isLoading ? (
              <Skeleton className="my-1 h-8 w-16" />
            ) : (
              <CardTitle className="font-bold text-2xl text-emerald-600 dark:text-emerald-400">
                {counts.completed}
              </CardTitle>
            )}
          </CardHeader>
          <CardContent className="px-4 pt-0 pb-4">
            <p className="text-[11px] text-muted-foreground">Signed PDF & ticket issued</p>
          </CardContent>
        </Card>
      </div>

      {/* Main Transfers Management Card */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-base sm:text-lg">Ticket Transfers</CardTitle>
              <Badge
                variant="outline"
                className={cn(
                  "text-xs",
                  event.ticket_transfer_enabled
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                    : "border-border bg-muted text-muted-foreground",
                )}
              >
                {event.ticket_transfer_enabled ? "Transfers Enabled" : "Transfers Disabled"}
              </Badge>
            </div>
            <CardDescription className="mt-1">
              Review attendee-to-attendee ticket transfers, approve or reject pending requests, and download signed
              acknowledgement PDFs.
            </CardDescription>
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleRefresh}
            disabled={isRefreshing || isLoading}
            className="gap-1.5 self-start"
          >
            <RefreshCw className={cn("size-3.5", isRefreshing && "animate-spin")} />
            Refresh
          </Button>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Search & Status Filter */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search giver, receiver, doc #, or tier..."
                className="h-9 pl-8 text-xs"
              />
            </div>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-9 w-full text-xs sm:w-52">
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses ({transfers.length})</SelectItem>
                <SelectItem value="awaiting_receiver">Awaiting Receiver ({counts.awaitingReceiver})</SelectItem>
                <SelectItem value="pending_approval">Pending Approval ({counts.pendingApproval})</SelectItem>
                <SelectItem value="completed">Completed ({counts.completed})</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
                <SelectItem value="expired">Expired</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Transfers Table */}
          {isLoading ? (
            <div aria-busy="true" className="space-y-2 rounded-lg border p-4">
              {SKELETON_KEYS.map((key) => (
                <div key={key} className="flex items-center justify-between gap-4 py-2">
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-48" />
                    <Skeleton className="h-3 w-32" />
                  </div>
                  <Skeleton className="h-5 w-24 rounded-full" />
                  <Skeleton className="h-8 w-28" />
                </div>
              ))}
            </div>
          ) : filteredTransfers.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-12 text-center">
              <Ticket className="mb-3 size-9 text-muted-foreground/50" />
              <h3 className="font-semibold text-foreground text-sm">
                {transfers.length === 0 ? "No ticket transfers yet" : "No matching transfers"}
              </h3>
              <p className="mt-1 max-w-sm text-muted-foreground text-xs">
                {transfers.length === 0
                  ? "When attendees initiate a ticket transfer from My Events, requests and signed acknowledgements will appear here."
                  : "Try adjusting your search query or status filter."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Document</TableHead>
                    <TableHead className="text-xs">Giver &rarr; Receiver</TableHead>
                    <TableHead className="text-xs">Ticket Tier</TableHead>
                    <TableHead className="text-xs">Status</TableHead>
                    <TableHead className="text-xs">Timestamps</TableHead>
                    <TableHead className="text-right text-xs">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredTransfers.map((t) => {
                    const meta = TRANSFER_STATUS_META[t.status] ?? TRANSFER_STATUS_META.awaiting_receiver;
                    const StatusIcon = meta.icon;
                    const receiverName = t.receiver_name || t.intended_receiver_name;
                    const receiverEmail = t.receiver_email || t.intended_receiver_email;

                    return (
                      <TableRow key={t.id}>
                        <TableCell className="align-top">
                          <div className="flex flex-col gap-0.5">
                            <span className="font-mono font-semibold text-xs text-foreground">
                              {t.document_number}
                            </span>
                            {t.ecert_status === "signed" && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400">
                                <ShieldCheck className="size-3" />
                                P12 Signed
                              </span>
                            )}
                          </div>
                        </TableCell>

                        <TableCell className="align-top">
                          <div className="flex flex-col gap-1 text-xs sm:flex-row sm:items-center sm:gap-2">
                            <div className="min-w-0">
                              <p className="truncate font-medium text-foreground">{t.giver_name}</p>
                              <p className="truncate text-[11px] text-muted-foreground">{t.giver_email}</p>
                            </div>
                            <ArrowRight className="hidden size-3.5 shrink-0 text-muted-foreground sm:block" />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-foreground">{receiverName}</p>
                              <p className="truncate text-[11px] text-muted-foreground">{receiverEmail}</p>
                            </div>
                          </div>
                          {t.reason && (
                            <p className="mt-1 line-clamp-1 text-[11px] text-muted-foreground">
                              Reason: {t.reason}
                            </p>
                          )}
                        </TableCell>

                        <TableCell className="align-top">
                          <div className="flex flex-col gap-0.5 text-xs">
                            <span className="font-medium text-foreground">
                              {t.ticket_name || t.ticket_tier || "General Admission"}
                            </span>
                            {typeof t.ticket_price === "number" && t.ticket_price > 0 && (
                              <span className="text-[11px] text-muted-foreground">
                                Rp {t.ticket_price.toLocaleString("id-ID")}
                              </span>
                            )}
                          </div>
                        </TableCell>

                        <TableCell className="align-top">
                          <Badge variant="outline" className={cn("gap-1 text-[11px]", meta.badgeClass)}>
                            <StatusIcon className="size-3" />
                            {meta.label}
                          </Badge>
                          {t.rejection_reason && (
                            <p className="mt-1 max-w-44 truncate text-[10px] text-destructive" title={t.rejection_reason}>
                              {t.rejection_reason}
                            </p>
                          )}
                          {t.cancellation_reason && (
                            <p
                              className="mt-1 max-w-44 truncate text-[10px] text-muted-foreground"
                              title={t.cancellation_reason}
                            >
                              {t.cancellation_reason}
                            </p>
                          )}
                        </TableCell>

                        <TableCell className="align-top text-[11px] text-muted-foreground">
                          <div className="flex flex-col gap-0.5">
                            <span>Created: {formatFirestoreDate(t.created_at, "dd MMM, HH:mm")}</span>
                            {t.receiver_signed_at && (
                              <span>Claimed: {formatFirestoreDate(t.receiver_signed_at, "dd MMM, HH:mm")}</span>
                            )}
                            {t.completed_at ? (
                              <span className="text-emerald-600 dark:text-emerald-400">
                                Completed: {formatFirestoreDate(t.completed_at, "dd MMM, HH:mm")}
                              </span>
                            ) : (
                              t.status === "awaiting_receiver" && (
                                <span>Expires: {formatFirestoreDate(t.expires_at, "dd MMM, HH:mm")}</span>
                              )
                            )}
                          </div>
                        </TableCell>

                        <TableCell className="text-right align-top">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {t.pdf_url && (
                              <Button asChild size="xs" variant="outline" className="gap-1">
                                <a href={t.pdf_url} target="_blank" rel="noopener noreferrer">
                                  <Download className="size-3" />
                                  PDF
                                </a>
                              </Button>
                            )}

                            {t.status === "completed" && (
                              <Button asChild size="xs" variant="ghost" className="gap-1">
                                <a
                                  href={`/ticket-transfer/${t.id}/verify`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <ExternalLink className="size-3" />
                                  Verify
                                </a>
                              </Button>
                            )}

                            {t.status === "pending_approval" && (
                              <>
                                <Button
                                  type="button"
                                  size="xs"
                                  onClick={() => openActionDialog("approve", t)}
                                  className="gap-1 bg-emerald-600 text-white hover:bg-emerald-700"
                                >
                                  <CheckCircle2 className="size-3" />
                                  Approve
                                </Button>
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="destructive"
                                  onClick={() => openActionDialog("reject", t)}
                                  className="gap-1"
                                >
                                  <XCircle className="size-3" />
                                  Reject
                                </Button>
                              </>
                            )}

                            {(t.status === "awaiting_receiver" || t.status === "pending_approval") && (
                              <Button
                                type="button"
                                size="xs"
                                variant="ghost"
                                onClick={() => openActionDialog("cancel", t)}
                                className="gap-1 text-muted-foreground hover:text-destructive"
                              >
                                <Ban className="size-3" />
                                Cancel
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Approve / Reject / Cancel Confirmation Dialog */}
      <Dialog open={Boolean(pendingAction)} onOpenChange={(open) => !open && setPendingAction(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {pendingAction?.type === "approve"
                ? "Approve Ticket Transfer"
                : pendingAction?.type === "reject"
                  ? "Reject Ticket Transfer"
                  : "Cancel Ticket Transfer"}
            </DialogTitle>
            <DialogDescription>
              {pendingAction?.type === "approve"
                ? `Approve transfer ${pendingAction.transfer.document_number} from ${pendingAction.transfer.giver_name} to ${pendingAction.transfer.receiver_name || pendingAction.transfer.intended_receiver_name}. This will issue the new ticket and generate the final signed acknowledgement PDF.`
                : pendingAction?.type === "reject"
                  ? `Reject transfer ${pendingAction.transfer.document_number}. The original ticket will remain active for ${pendingAction.transfer.giver_name}.`
                  : `Cancel transfer ${pendingAction?.transfer.document_number}. The claim link will be invalidated and the original ticket will remain active.`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            <Label htmlFor="transfer-action-notes" className="text-xs font-medium">
              {pendingAction?.type === "approve"
                ? "Approval Notes (Optional)"
                : pendingAction?.type === "reject"
                  ? "Rejection Reason (Optional)"
                  : "Cancellation Reason (Optional)"}
            </Label>
            <Textarea
              id="transfer-action-notes"
              value={actionNotes}
              onChange={(e) => setActionNotes(e.target.value)}
              placeholder={
                pendingAction?.type === "approve"
                  ? "Optional organizer note..."
                  : "Provide a brief reason for the attendees..."
              }
              rows={3}
              className="text-xs"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPendingAction(null)}
              disabled={isSubmittingAction}
            >
              Close
            </Button>
            <Button
              type="button"
              variant={pendingAction?.type === "approve" ? "default" : "destructive"}
              onClick={handleConfirmAction}
              disabled={isSubmittingAction}
              className="gap-1.5"
            >
              {isSubmittingAction && <Loader2 className="size-3.5 animate-spin" />}
              {pendingAction?.type === "approve"
                ? "Confirm Approval"
                : pendingAction?.type === "reject"
                  ? "Confirm Rejection"
                  : "Confirm Cancellation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
