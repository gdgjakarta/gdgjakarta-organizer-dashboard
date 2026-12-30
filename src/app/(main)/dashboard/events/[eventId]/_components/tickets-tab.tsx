"use client";

import { useEffect, useMemo, useState, useTransition } from "react";

import {
  AlertCircle,
  ArrowLeftRight,
  Banknote,
  Bookmark,
  BookmarkPlus,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Edit2,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  Plus,
  Receipt,
  Save,
  Share2,
  ShieldCheck,
  Sparkles,
  Tag,
  Ticket,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { FloatingSaveBar } from "@/app/(main)/dashboard/_components/floating-save-bar";
import { Shimmer } from "@/components/shimmer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { calculateTicketRevenueMetrics } from "@/lib/events/revenue-utils";
import {
  deleteCustomTicketTemplate,
  ensureEventTickets,
  getAllTicketTemplates,
  getTicketSalesStatus,
  saveTicketAsTemplate,
  type TicketTemplate,
} from "@/lib/events/ticket-templates";
import { updateEventTicketsAction } from "@/lib/firestore/actions";
import type { EventTicketTier, FirestoreEvent, FirestoreRegistration, TicketType } from "@/lib/firestore/types";
import { cn } from "@/lib/utils";
import { updateEventTransferConfigAction } from "@/server/ticket-transfer-actions";

import { TicketTierDialog } from "./ticket-tier-dialog";

const TIER_REVENUE_SKELETON_KEYS = ["tier-rev-skel-1", "tier-rev-skel-2", "tier-rev-skel-3"];
const TICKET_TIER_SKELETON_KEYS = ["ticket-tier-skel-1", "ticket-tier-skel-2", "ticket-tier-skel-3"];

interface TicketsTabProps {
  event: FirestoreEvent;
}

const TICKET_TYPE_META: Record<TicketType, { label: string; badge: string; color: string; desc: string }> = {
  free: {
    label: "Free Registration",
    badge: "Free RSVP",
    color: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
    desc: "100% free community admission.",
  },
  paid: {
    label: "Paid Registration",
    badge: "Paid Pass",
    color: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400",
    desc: "Fixed admission fee with official receipt.",
  },
  commitment_fee: {
    label: "Free with Commitment Fee",
    badge: "Refundable Fee",
    color: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
    desc: "Refunded 100% in cash upon venue check-in.",
  },
};

function formatPriceDisplay(type: TicketType, price: number): string {
  if (type === "free") return "Free (Rp 0)";
  return `Rp ${price.toLocaleString("id-ID")}`;
}

function getStatusLabel(status?: "active" | "sold_out" | "hidden"): string {
  if (status === "active") return "Active";
  if (status === "sold_out") return "Sold Out";
  return "Hidden";
}

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const DEFAULT_TRANSFER_TERMS_PLACEHOLDER =
  "By signing this acknowledgement, the original ticket holder permanently surrenders their ticket and QR pass for this Google Developer Group Jakarta (GDG Jakarta) event. The recipient agrees to abide by the GDG Jakarta Code of Conduct and event policies. Once completed, the original ticket cannot be reinstated.";

export function TicketsTab({ event }: TicketsTabProps) {
  const [tickets, setTickets] = useState<EventTicketTier[]>(() => ensureEventTickets(event.tickets));
  const [isLoadingTickets, setIsLoadingTickets] = useState<boolean>(() => !event.tickets || event.tickets.length === 0);
  const [isLoadingRegistrations, setIsLoadingRegistrations] = useState<boolean>(true);
  const [maxTicketsPerPerson, setMaxTicketsPerPerson] = useState<number>(event.max_tickets_per_person ?? 1);
  const [editingTicket, setEditingTicket] = useState<EventTicketTier | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSaving, startTransition] = useTransition();
  const [isDirty, setIsDirty] = useState(false);
  const [templatesData, setTemplatesData] = useState(() => getAllTicketTemplates());
  const [registrations, setRegistrations] = useState<FirestoreRegistration[]>([]);

  // Ticket Transfer Settings state
  const [transferEnabled, setTransferEnabled] = useState<boolean>(Boolean(event.ticket_transfer_enabled));
  const [transferRequiresApproval, setTransferRequiresApproval] = useState<boolean>(
    Boolean(event.ticket_transfer_requires_approval),
  );
  const [transferDeadline, setTransferDeadline] = useState<string>(() =>
    toDatetimeLocalValue(event.ticket_transfer_deadline),
  );
  const [transferTerms, setTransferTerms] = useState<string>(event.ticket_transfer_terms ?? "");
  const [isTransferDirty, setIsTransferDirty] = useState(false);
  const [isSavingTransfer, startTransferTransition] = useTransition();

  // Refresh templates from localStorage
  const refreshTemplates = () => {
    setTemplatesData(getAllTicketTemplates());
  };

  // Real-time live subscription to registrations for live revenue and redemptions telemetry
  useEffect(() => {
    if (!event.id) return;
    let isMounted = true;
    let unsubscribe: (() => void) | undefined;

    async function loadAndSubscribeRegistrations() {
      try {
        const { getEventRegistrations, subscribeEventRegistrations } = await import("@/lib/firestore/client");
        const list = await getEventRegistrations(String(event.id));
        if (isMounted) {
          setRegistrations(list);
          setIsLoadingRegistrations(false);
        }

        unsubscribe = subscribeEventRegistrations(String(event.id), (updatedList) => {
          if (isMounted) {
            setRegistrations(updatedList);
            setIsLoadingRegistrations(false);
          }
        });
      } catch (err) {
        console.warn("[TicketsTab] Failed to fetch or subscribe to registrations:", err);
      } finally {
        if (isMounted) {
          setIsLoadingRegistrations(false);
        }
      }
    }

    void loadAndSubscribeRegistrations();

    return () => {
      isMounted = false;
      if (unsubscribe) unsubscribe();
    };
  }, [event.id]);

  // Compute live revenue, voucher discounts, and referral redemptions metrics
  const revenueMetrics = useMemo(() => {
    return calculateTicketRevenueMetrics(registrations, tickets);
  }, [registrations, tickets]);

  // Derived ticket tier list with calculated sales, revenue, and redemptions
  const ticketTiersList = useMemo(() => {
    const list: Array<{
      id: string;
      name: string;
      price: number;
      type: TicketType;
      stats: {
        ticketsSold: number;
        netRevenue: number;
        grossRevenue: number;
        voucherDiscount: number;
        vouchersRedeemed: number;
        referralDiscount: number;
        referralsRedeemed: number;
      };
    }> = [];

    const seenIds = new Set<string>();

    for (const t of tickets) {
      seenIds.add(t.id);
      const st = revenueMetrics.byTier.get(t.id);
      list.push({
        id: t.id,
        name: t.name,
        price: t.price,
        type: t.type,
        stats: {
          ticketsSold: st?.ticketsSold ?? 0,
          netRevenue: st?.netRevenue ?? 0,
          grossRevenue: st?.grossRevenue ?? 0,
          voucherDiscount: st?.voucherDiscount ?? 0,
          vouchersRedeemed: st?.vouchersRedeemed ?? 0,
          referralDiscount: st?.referralDiscount ?? 0,
          referralsRedeemed: st?.referralsRedeemed ?? 0,
        },
      });
    }

    // Also include any orphan/legacy ticket tier registrations that have sales
    for (const [key, st] of revenueMetrics.byTier.entries()) {
      if (!seenIds.has(key) && st.ticketsSold > 0) {
        list.push({
          id: key,
          name: st.ticketName,
          price: st.ticketsSold > 0 ? Math.round(st.grossRevenue / st.ticketsSold) : 0,
          type: st.ticketType,
          stats: {
            ticketsSold: st.ticketsSold,
            netRevenue: st.netRevenue,
            grossRevenue: st.grossRevenue,
            voucherDiscount: st.voucherDiscount,
            vouchersRedeemed: st.vouchersRedeemed,
            referralDiscount: st.referralDiscount,
            referralsRedeemed: st.referralsRedeemed,
          },
        });
      }
    }

    return list;
  }, [tickets, revenueMetrics.byTier]);

  const [currentPaymentEnv, setCurrentPaymentEnv] = useState<"production" | "sandbox">(
    event.payment_environment ?? (event.is_test ? "sandbox" : "production"),
  );

  useEffect(() => {
    setCurrentPaymentEnv(event.payment_environment ?? (event.is_test ? "sandbox" : "production"));
  }, [event.payment_environment, event.is_test]);

  useEffect(() => {
    const handleEnvChange = (e: Event) => {
      const customEvent = e as CustomEvent<{ eventId: string; environment: "production" | "sandbox" }>;
      if (customEvent.detail && String(customEvent.detail.eventId) === String(event.id)) {
        setCurrentPaymentEnv(customEvent.detail.environment);
      }
    };
    window.addEventListener("gdg:payment-env-change", handleEnvChange);
    return () => {
      window.removeEventListener("gdg:payment-env-change", handleEnvChange);
    };
  }, [event.id]);

  // Load latest tickets and limits from Firestore document
  useEffect(() => {
    if (!event.id) return;

    async function loadLatestTickets() {
      try {
        const { getFirestoreEventById } = await import("@/lib/firestore/client");
        const docData = await getFirestoreEventById(String(event.id));
        if (docData?.tickets && Array.isArray(docData.tickets)) {
          setTickets(ensureEventTickets(docData.tickets));
        }
        if (typeof docData?.max_tickets_per_person === "number") {
          setMaxTicketsPerPerson(docData.max_tickets_per_person);
        }
        if (docData?.payment_environment) {
          setCurrentPaymentEnv(docData.payment_environment);
        }
        if (docData) {
          setTransferEnabled(Boolean(docData.ticket_transfer_enabled));
          setTransferRequiresApproval(Boolean(docData.ticket_transfer_requires_approval));
          setTransferDeadline(toDatetimeLocalValue(docData.ticket_transfer_deadline));
          setTransferTerms(docData.ticket_transfer_terms ?? "");
          setIsTransferDirty(false);
        }
      } catch (err) {
        console.warn("[TicketsTab] Failed to fetch latest event tickets:", err);
      } finally {
        setIsLoadingTickets(false);
      }
    }

    void loadLatestTickets();
  }, [event.id]);

  const handleCreateNew = () => {
    setEditingTicket(null);
    setIsDialogOpen(true);
  };

  const handleEdit = (ticket: EventTicketTier) => {
    setEditingTicket(ticket);
    setIsDialogOpen(true);
  };

  const handleDuplicate = (ticket: EventTicketTier) => {
    const cloned: EventTicketTier = {
      ...ticket,
      id: `ticket-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: `${ticket.name} (Copy)`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    setTickets((prev) => [...prev, cloned]);
    setIsDirty(true);
    toast.success(`Duplicated "${ticket.name}"`);
  };

  const handleToggleVisibility = (ticketId: string) => {
    const target = tickets.find((t) => t.id === ticketId);
    if (!target) return;
    const willBeHidden = target.status !== "hidden";
    const nextStatus = willBeHidden ? "hidden" : "active";
    setTickets((prev) =>
      prev.map((t) => (t.id === ticketId ? { ...t, status: nextStatus, updated_at: new Date().toISOString() } : t)),
    );
    setIsDirty(true);
    toast.success(
      willBeHidden
        ? `Hidden "${target.name}". Remember to save changes.`
        : `Ticket "${target.name}" is now visible. Remember to save changes.`,
    );
  };

  const handleDelete = (ticketId: string, ticketName: string) => {
    if (tickets.length <= 1) {
      toast.error("Every event must have at least 1 ticket tier. You cannot remove the only remaining ticket tier.");
      return;
    }
    setTickets((prev) => prev.filter((t) => t.id !== ticketId));
    setIsDirty(true);
    toast.success(`Removed "${ticketName}"`);
  };

  const handleSaveCardAsTemplate = (ticket: EventTicketTier) => {
    saveTicketAsTemplate(ticket);
    refreshTemplates();
    toast.success(`Saved "${ticket.name}" as reusable template!`);
  };

  const handleDeleteCustomTemplate = (e: React.MouseEvent, templateId: string, templateName: string) => {
    e.stopPropagation();
    deleteCustomTicketTemplate(templateId);
    refreshTemplates();
    toast.success(`Deleted template "${templateName}"`);
  };

  const handleApplyTemplate = (tmpl: TicketTemplate) => {
    const newTicket: EventTicketTier = {
      id: `ticket-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: tmpl.name,
      type: tmpl.type,
      price: tmpl.price,
      description: tmpl.description,
      max_per_person: tmpl.maxPerPerson,
      capacity: tmpl.capacity ?? null,
      status: "active",
      perks: tmpl.perks ? JSON.parse(JSON.stringify(tmpl.perks)) : undefined,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    setTickets((prev) => [...prev, newTicket]);
    setIsDirty(true);
    toast.success(`Added ticket tier "${tmpl.name}"`);
  };

  const handleSaveTicket = (saved: EventTicketTier) => {
    setTickets((prev) => {
      const idx = prev.findIndex((t) => t.id === saved.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = saved;
        return copy;
      }
      return [...prev, saved];
    });
    refreshTemplates();
    setIsDirty(true);
  };

  const handleSaveAll = () => {
    if (!event.id) {
      toast.error("Event ID is missing.");
      return;
    }

    const finalTickets = ensureEventTickets(tickets);

    startTransition(async () => {
      try {
        const res = await updateEventTicketsAction(String(event.id), finalTickets, maxTicketsPerPerson, event);
        if (res.success) {
          setTickets(finalTickets);
          setIsDirty(false);
          window.dispatchEvent(
            new CustomEvent("gdg:tickets-updated", {
              detail: { eventId: String(event.id), tickets: finalTickets },
            }),
          );
          toast.success("Event registration tickets saved successfully!");
        } else {
          toast.error(res.error || "Failed to save tickets.");
        }
      } catch {
        toast.error("An error occurred while saving tickets.");
      }
    });
  };

  const handleDiscard = () => {
    setTickets(ensureEventTickets(event.tickets));
    setMaxTicketsPerPerson(event.max_tickets_per_person ?? 1);
    setIsDirty(false);
    toast.info("Unsaved ticket changes discarded.");
  };

  const handleSaveTransferConfig = () => {
    if (!event.id) {
      toast.error("Event ID is missing.");
      return;
    }

    let deadlineIso: string | null = null;
    if (transferDeadline.trim()) {
      const parsed = new Date(transferDeadline);
      if (Number.isNaN(parsed.getTime())) {
        toast.error("Please enter a valid transfer cutoff deadline.");
        return;
      }
      deadlineIso = parsed.toISOString();
    }

    const trimmedTerms = transferTerms.trim() || null;

    startTransferTransition(async () => {
      try {
        const res = await updateEventTransferConfigAction(String(event.id), {
          ticket_transfer_enabled: transferEnabled,
          ticket_transfer_requires_approval: transferRequiresApproval,
          ticket_transfer_deadline: deadlineIso,
          ticket_transfer_terms: trimmedTerms,
        });
        if (res.success) {
          setIsTransferDirty(false);
          toast.success("Ticket transfer settings saved.");
        } else {
          toast.error(res.error || "Failed to save ticket transfer settings.");
        }
      } catch {
        toast.error("An error occurred while saving ticket transfer settings.");
      }
    });
  };

  return (
    <div className="space-y-6 pb-24">
      {/* ── KPI REVENUE & DISCOUNT TELEMETRY CARDS ─────────────────────── */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {/* Total Clean Revenue */}
        <Card className="shadow-xs border-border/70">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Coins className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              Total Clean Revenue
            </CardDescription>
            {isLoadingRegistrations ? (
              <Shimmer className="my-1 h-8 w-28" />
            ) : (
              <CardTitle className="font-bold text-2xl text-emerald-600 dark:text-emerald-400">
                Rp {revenueMetrics.totalNetRevenue.toLocaleString("id-ID")}
              </CardTitle>
            )}
          </CardHeader>
          <CardContent className="px-4 pt-0 pb-4">
            {isLoadingRegistrations ? (
              <Shimmer className="h-3.5 w-32" />
            ) : (
              <p className="text-[11px] text-muted-foreground">After vouchers & referrals cut</p>
            )}
          </CardContent>
        </Card>

        {/* Total Actual Gross Revenue */}
        <Card className="shadow-xs border-border/70">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Receipt className="size-3.5 text-blue-600 dark:text-blue-400" />
              Actual Gross Revenue
            </CardDescription>
            {isLoadingRegistrations ? (
              <Shimmer className="my-1 h-8 w-28" />
            ) : (
              <CardTitle className="font-bold text-2xl text-foreground">
                Rp {revenueMetrics.totalGrossRevenue.toLocaleString("id-ID")}
              </CardTitle>
            )}
          </CardHeader>
          <CardContent className="px-4 pt-0 pb-4">
            {isLoadingRegistrations ? (
              <Shimmer className="h-3.5 w-36" />
            ) : (
              <p className="text-[11px] text-muted-foreground">
                Face value without discounts ({revenueMetrics.totalTicketsSold} sold)
              </p>
            )}
          </CardContent>
        </Card>

        {/* Vouchers Redeemed */}
        <Card className="shadow-xs border-border/70">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Tag className="size-3.5 text-amber-500" />
              Vouchers Redeemed
            </CardDescription>
            {isLoadingRegistrations ? (
              <Shimmer className="my-1 h-8 w-16" />
            ) : (
              <CardTitle className="font-bold text-2xl text-amber-600 dark:text-amber-400">
                {revenueMetrics.totalVouchersRedeemed}
              </CardTitle>
            )}
          </CardHeader>
          <CardContent className="px-4 pt-0 pb-4">
            {isLoadingRegistrations ? (
              <Shimmer className="h-3.5 w-28" />
            ) : (
              <p className="text-[11px] text-muted-foreground">
                -Rp {revenueMetrics.totalVoucherDiscount.toLocaleString("id-ID")} price cut
              </p>
            )}
          </CardContent>
        </Card>

        {/* Referrals Redeemed */}
        <Card className="shadow-xs border-border/70">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Share2 className="size-3.5 text-purple-500" />
              Referrals Redeemed
            </CardDescription>
            {isLoadingRegistrations ? (
              <Shimmer className="my-1 h-8 w-16" />
            ) : (
              <CardTitle className="font-bold text-2xl text-purple-600 dark:text-purple-400">
                {revenueMetrics.totalReferralsRedeemed}
              </CardTitle>
            )}
          </CardHeader>
          <CardContent className="px-4 pt-0 pb-4">
            {isLoadingRegistrations ? (
              <Shimmer className="h-3.5 w-28" />
            ) : (
              <p className="text-[11px] text-muted-foreground">
                -Rp {revenueMetrics.totalReferralDiscount.toLocaleString("id-ID")} referral cut
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── REVENUE BY TICKET TIER BREAKDOWN ────────────────────────────── */}
      <Card className="border-border/60 bg-gradient-to-r from-card to-muted/20 shadow-xs">
        <CardHeader className="p-4 pb-2">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Banknote className="size-4" />
              </div>
              <div>
                <CardTitle className="font-semibold text-sm">Revenue Breakdown by Ticket Tier</CardTitle>
                <CardDescription className="text-xs">
                  Clean net revenue, gross receipts, and voucher & referral redemptions categorized by each event ticket
                  tier.
                </CardDescription>
              </div>
            </div>
            {isLoadingRegistrations ? (
              <Shimmer className="h-5 w-36 rounded-md" />
            ) : (
              <Badge variant="outline" className="font-mono text-xs w-fit">
                {revenueMetrics.totalTicketsSold} tickets sold across {ticketTiersList.length} tier
                {ticketTiersList.length === 1 ? "" : "s"}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="p-4 pt-2">
          {isLoadingRegistrations ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {TIER_REVENUE_SKELETON_KEYS.map((key) => (
                <div key={key} className="rounded-xl border border-border/70 bg-card/60 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Shimmer className="h-5 w-28 rounded-md" />
                    <Shimmer className="h-4 w-14" />
                  </div>
                  <div className="space-y-1.5 pt-1">
                    <div className="flex justify-between">
                      <Shimmer className="h-3.5 w-20" />
                      <Shimmer className="h-3.5 w-24" />
                    </div>
                    <div className="flex justify-between">
                      <Shimmer className="h-3.5 w-20" />
                      <Shimmer className="h-3.5 w-20" />
                    </div>
                    <div className="flex justify-between">
                      <Shimmer className="h-3.5 w-24" />
                      <Shimmer className="h-3.5 w-16" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : ticketTiersList.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              No ticket tiers configured for this event.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {ticketTiersList.map((tier) => {
                const meta = TICKET_TYPE_META[tier.type] ?? TICKET_TYPE_META.paid;
                const stats = tier.stats;
                return (
                  <div
                    key={tier.id}
                    className="rounded-xl border border-border/70 bg-card/60 p-3.5 space-y-2 hover:border-primary/40 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Badge
                          variant="outline"
                          title={tier.name}
                          className={cn("font-semibold text-xs shrink min-w-0 max-w-full", meta.color)}
                        >
                          <span className="truncate">{tier.name}</span>
                        </Badge>
                        <span className="text-[10px] text-muted-foreground whitespace-nowrap shrink-0">
                          {formatPriceDisplay(tier.type, tier.price)}
                        </span>
                      </div>
                      <span className="text-xs font-semibold text-foreground font-mono whitespace-nowrap shrink-0">
                        {stats.ticketsSold} sold
                      </span>
                    </div>

                    <div>
                      <div className="flex items-center gap-1">
                        <p className="text-[11px] text-muted-foreground">Clean Net Revenue</p>
                        {tier.type === "commitment_fee" && (
                          <span className="text-[9px] text-amber-600 dark:text-amber-400 font-medium">
                            (Refundable)
                          </span>
                        )}
                      </div>
                      <p className="text-lg font-bold text-foreground">Rp {stats.netRevenue.toLocaleString("id-ID")}</p>
                      <p className="text-[10px] text-muted-foreground">
                        Gross: Rp {stats.grossRevenue.toLocaleString("id-ID")}
                      </p>
                    </div>

                    <div className="border-t border-border/50 pt-2 flex flex-col gap-1 text-[11px] text-muted-foreground">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1">
                          <Tag className="size-3 text-amber-500" />
                          Vouchers:
                        </span>
                        <span className="font-medium text-foreground">
                          {stats.vouchersRedeemed} (-Rp {stats.voucherDiscount.toLocaleString("id-ID")})
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1">
                          <Share2 className="size-3 text-purple-500" />
                          Referrals:
                        </span>
                        <span className="font-medium text-foreground">
                          {stats.referralsRedeemed} (-Rp {stats.referralDiscount.toLocaleString("id-ID")})
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Global Purchase Limits Card ──────────────────────────────── */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-base sm:text-lg">Event Registration Tickets & Quotas</CardTitle>
              {currentPaymentEnv === "sandbox" ? (
                <Badge
                  variant="outline"
                  className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs"
                >
                  Sandbox
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs"
                >
                  Live Production
                </Badge>
              )}
              {isDirty && (
                <Badge variant="outline" className="border-amber-500/30 bg-amber-500/10 text-amber-600 text-xs">
                  Unsaved Changes
                </Badge>
              )}
            </div>
            <CardDescription className="mt-1">
              Configure multiple admission tiers (Free RSVP, Paid Pass, Refundable Commitment Deposit), quota
              capacities, and purchase limits for each attendee.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start">
            <DropdownMenu onOpenChange={(open) => open && refreshTemplates()}>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" className="gap-1.5">
                  <Sparkles className="size-3.5 text-amber-500" />
                  Quick Templates
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-[min(18rem,calc(100vw-1.5rem))] max-h-96 overflow-y-auto">
                <DropdownMenuLabel className="text-xs">GDG Standard Templates</DropdownMenuLabel>
                {templatesData.defaultTemplates.map((tmpl) => (
                  <DropdownMenuItem
                    key={tmpl.id}
                    onClick={() => handleApplyTemplate(tmpl)}
                    className="flex flex-col items-start gap-1 py-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 w-full justify-between">
                      <span className="font-semibold text-xs">{tmpl.name}</span>
                      <Badge variant="secondary" className="text-[10px] px-1 py-0 font-normal">
                        {tmpl.type === "free" ? "Free" : `Rp ${tmpl.price.toLocaleString("id-ID")}`}
                      </Badge>
                    </div>
                    <span className="text-[11px] text-muted-foreground line-clamp-1">{tmpl.description}</span>
                    {tmpl.perks && tmpl.perks.length > 0 && (
                      <div className="flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400">
                        <Sparkles className="size-2.5" />
                        <span>{tmpl.perks.length} perks included</span>
                      </div>
                    )}
                  </DropdownMenuItem>
                ))}

                <DropdownMenuSeparator />
                <DropdownMenuLabel className="flex items-center justify-between text-xs">
                  <span>My Saved Templates</span>
                  <Badge variant="secondary" className="text-[9px] px-1 py-0 font-normal">
                    {templatesData.customTemplates.length}
                  </Badge>
                </DropdownMenuLabel>

                {templatesData.customTemplates.length > 0 ? (
                  templatesData.customTemplates.map((tmpl) => (
                    <DropdownMenuItem
                      key={tmpl.id}
                      onClick={() => handleApplyTemplate(tmpl)}
                      className="group flex flex-col items-start gap-1 py-2 cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 w-full justify-between">
                        <div className="flex items-center gap-1.5 truncate">
                          <Bookmark className="size-3 text-amber-500 shrink-0" />
                          <span className="font-semibold text-xs truncate">{tmpl.name}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Badge variant="secondary" className="text-[10px] px-1 py-0 font-normal">
                            {tmpl.type === "free" ? "Free" : `Rp ${tmpl.price.toLocaleString("id-ID")}`}
                          </Badge>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={(e) => handleDeleteCustomTemplate(e, tmpl.id, tmpl.name)}
                            className="size-5 p-0 text-muted-foreground hover:text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
                            title="Delete custom template"
                          >
                            <Trash2 className="size-3" />
                          </Button>
                        </div>
                      </div>
                      <span className="text-[11px] text-muted-foreground line-clamp-1">{tmpl.description}</span>
                      {tmpl.perks && tmpl.perks.length > 0 && (
                        <div className="flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400">
                          <Sparkles className="size-2.5" />
                          <span>{tmpl.perks.length} perks included</span>
                        </div>
                      )}
                    </DropdownMenuItem>
                  ))
                ) : (
                  <div className="p-2.5 text-center text-[11px] text-muted-foreground">
                    No custom templates yet. Click the bookmark button on any ticket card to save it.
                  </div>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            <Button size="sm" onClick={handleCreateNew} className="gap-1.5">
              <Plus className="size-3.5" />
              Add Ticket Tier
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          {/* Purchase Limit Policy Box */}
          <div className="grid grid-cols-1 gap-4 rounded-xl border bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="max-tickets-person" className="text-xs font-semibold">
                  Global Limit: Max Tickets per Person
                </Label>
                <Badge variant="outline" className="text-[10px] font-mono">
                  {maxTicketsPerPerson} / Person
                </Badge>
              </div>
              <Input
                id="max-tickets-person"
                type="number"
                min={1}
                max={10}
                value={maxTicketsPerPerson}
                onChange={(e) => {
                  setMaxTicketsPerPerson(Math.max(1, Number(e.target.value) || 1));
                  setIsDirty(true);
                }}
                className="h-8 text-xs bg-background"
              />
              <p className="text-[11px] text-muted-foreground leading-normal">
                Restricts the maximum number of tickets an individual member can book in a single transaction.
              </p>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-semibold">Configured Ticket Options</span>
              <div className="flex h-8 items-center gap-2 rounded-md border border-border/70 bg-background px-3 text-xs font-medium text-foreground">
                <Ticket className="size-3.5 text-primary" />
                <span className="truncate">
                  {tickets.length} tier{tickets.length === 1 ? "" : "s"} &bull;{" "}
                  {tickets.filter((t) => t.status !== "hidden").length} Visible,{" "}
                  {tickets.filter((t) => t.status === "hidden").length} Hidden
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-normal">
                Attendees will select from visible options upon clicking Register.
              </p>
            </div>

            <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
              <span className="text-xs font-semibold">Payment & Refund Policy</span>
              <div className="flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-800 dark:text-amber-300">
                <ShieldCheck className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  Commitment fees are refunded 100% on check-in to discourage seat reservations without attendance.
                </span>
              </div>
            </div>
          </div>

          {tickets.length > 0 && tickets.every((t) => t.status === "hidden") && (
            <div className="flex items-center gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
              <AlertCircle className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                <strong>All ticket tiers are currently hidden.</strong> Attendees clicking &quot;Register&quot; will see
                fallback general admission passes. Unhide at least one tier to present custom passes.
              </span>
            </div>
          )}

          {/* Ticket Tier Cards Grid */}
          {isLoadingTickets && tickets.length === 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {TICKET_TIER_SKELETON_KEYS.map((key) => (
                <div
                  key={key}
                  className="flex flex-col justify-between rounded-xl border bg-card p-4 text-card-foreground shadow-xs"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <Shimmer className="size-4 rounded" />
                          <Shimmer className="h-5 w-28" />
                        </div>
                        <Shimmer className="h-5 w-20 rounded-full" />
                      </div>
                      <Shimmer className="size-8 rounded-md" />
                    </div>
                    <div className="space-y-1">
                      <Shimmer className="h-3.5 w-full" />
                      <Shimmer className="h-3.5 w-3/4" />
                    </div>
                    <div className="rounded-lg border border-border/50 bg-muted/20 p-2.5 space-y-2">
                      <div className="flex justify-between">
                        <Shimmer className="h-3 w-16" />
                        <Shimmer className="h-3 w-12" />
                      </div>
                      <Shimmer className="h-2 w-full rounded-full" />
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-border/40 pt-3">
                    <Shimmer className="h-6 w-24" />
                    <Shimmer className="h-8 w-20 rounded-md" />
                  </div>
                </div>
              ))}
            </div>
          ) : tickets.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/80 bg-muted/20 px-6 py-14 text-center">
              <div className="rounded-full bg-primary/10 p-4 text-primary">
                <Ticket className="size-8" />
              </div>
              <h3 className="mt-4 font-semibold text-foreground text-base">No Tickets Configured</h3>
              <p className="mt-1.5 max-w-md text-muted-foreground text-xs leading-relaxed">
                By default, this event will accept registrations through general registration. Create dedicated ticket
                tiers to distinguish Free, Paid, or Commitment Fee passes.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                {templatesData.defaultTemplates[0] && (
                  <Button
                    size="sm"
                    onClick={() => handleApplyTemplate(templatesData.defaultTemplates[0])}
                    className="gap-1.5"
                  >
                    <Plus className="size-3.5" />
                    Add Free General Ticket
                  </Button>
                )}
                {templatesData.defaultTemplates[1] && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleApplyTemplate(templatesData.defaultTemplates[1])}
                    className="gap-1.5"
                  >
                    <Banknote className="size-3.5 text-amber-500" />
                    Add Commitment Fee Ticket
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={handleCreateNew} className="gap-1.5">
                  <Plus className="size-3.5" />
                  Create Custom Tier
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {tickets.map((t) => {
                const meta = TICKET_TYPE_META[t.type];
                const salesStatus = getTicketSalesStatus(t);
                const tierStats = revenueMetrics.byTier.get(t.id);
                return (
                  <div
                    key={t.id}
                    className={cn(
                      "group flex flex-col justify-between rounded-xl border bg-card p-4 text-card-foreground shadow-xs transition-all hover:border-primary/50 hover:shadow-md",
                      t.status === "hidden" && "opacity-60 border-dashed",
                    )}
                  >
                    <div>
                      {/* Header with Type & Status */}
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline" className={cn("text-[10px] font-semibold", meta.color)}>
                          {meta.badge}
                        </Badge>
                        <div className="flex items-center gap-1.5">
                          {t.status === "active" && salesStatus.state === "upcoming" && (
                            <Badge
                              variant="outline"
                              className="border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400 text-[10px] font-medium"
                            >
                              Opens Soon
                            </Badge>
                          )}
                          {t.status === "active" && salesStatus.state === "ended" && (
                            <Badge
                              variant="secondary"
                              className="bg-muted text-muted-foreground text-[10px] font-medium"
                            >
                              Sales Closed
                            </Badge>
                          )}
                          <Badge
                            variant="secondary"
                            className={cn(
                              "text-[10px] font-medium",
                              t.status === "active" &&
                                salesStatus.state === "available" &&
                                "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
                              t.status === "active" &&
                                salesStatus.state !== "available" &&
                                "bg-muted text-muted-foreground",
                              t.status === "sold_out" && "bg-destructive/10 text-destructive",
                              t.status === "hidden" && "bg-muted text-muted-foreground",
                            )}
                          >
                            {getStatusLabel(t.status)}
                          </Badge>
                        </div>
                      </div>

                      {/* Ticket Title & Price */}
                      <div className="mt-3">
                        <h4 className="font-semibold text-foreground text-sm leading-snug group-hover:text-primary transition-colors">
                          {t.name}
                        </h4>
                        <div className="mt-1 flex items-baseline gap-2">
                          <span className="font-bold text-lg text-foreground">
                            {formatPriceDisplay(t.type, t.price)}
                          </span>
                          {t.type === "commitment_fee" && (
                            <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                              (Refundable)
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Description */}
                      <p className="mt-2 line-clamp-2 text-muted-foreground text-xs leading-relaxed">
                        {t.description || meta.desc}
                      </p>

                      {/* Included Perks Preview */}
                      {t.perks && t.perks.length > 0 && (
                        <div className="mt-2.5 rounded-lg border border-primary/20 bg-primary/[0.03] p-2.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="flex items-center gap-1 font-semibold text-foreground">
                              <Sparkles className="size-3 text-amber-500" />
                              <span>{t.perks.length} Perks Included</span>
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {t.perks.slice(0, 3).map((p) => (
                              <Badge key={p.id} variant="secondary" className="px-1.5 py-0 text-[10px] font-normal">
                                {p.name}
                              </Badge>
                            ))}
                            {t.perks.length > 3 && (
                              <Badge
                                variant="outline"
                                className="px-1.5 py-0 text-[10px] font-normal text-muted-foreground"
                              >
                                +{t.perks.length - 3} more
                              </Badge>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Badges for Capacity and Limits */}
                      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border/50 pt-2.5">
                        <div className="flex items-center gap-1 rounded bg-muted/60 px-2 py-0.5 text-[10px] text-muted-foreground">
                          <Users className="size-3" />
                          <span>Quota: {t.capacity ? `${t.capacity} seats` : "Unlimited"}</span>
                        </div>
                        <div className="flex items-center gap-1 rounded bg-muted/60 px-2 py-0.5 text-[10px] text-muted-foreground">
                          <Ticket className="size-3" />
                          <span>Max {t.max_per_person ?? 1} / attendee</span>
                        </div>
                        {(t.sales_start_date || t.sales_end_date) && (
                          <div
                            className={cn(
                              "flex items-center gap-1 rounded px-2 py-0.5 text-[10px]",
                              salesStatus.state === "available" &&
                                "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
                              salesStatus.state === "upcoming" && "bg-blue-500/10 text-blue-700 dark:text-blue-400",
                              salesStatus.state === "ended" && "bg-muted/80 text-muted-foreground",
                            )}
                          >
                            <Clock className="size-3 shrink-0" />
                            <span>
                              {salesStatus.state === "upcoming" && salesStatus.formattedStart
                                ? `Sales starts ${salesStatus.formattedStart}`
                                : salesStatus.state === "ended" && salesStatus.formattedEnd
                                  ? `Sales closed ${salesStatus.formattedEnd}`
                                  : salesStatus.formattedEnd
                                    ? `Sales until ${salesStatus.formattedEnd}`
                                    : "Sales Scheduled"}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Ticket Revenue & Redemptions Telemetry */}
                      <div className="mt-3 rounded-lg border border-border/70 bg-muted/30 p-2.5 text-xs space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] text-muted-foreground font-medium flex items-center gap-1">
                            <Coins className="size-3 text-emerald-600 dark:text-emerald-400" />
                            Clean Net Revenue
                          </span>
                          <span className="font-bold text-xs text-emerald-600 dark:text-emerald-400">
                            Rp {(tierStats?.netRevenue ?? 0).toLocaleString("id-ID")}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                          <span>Actual Gross (No discount):</span>
                          <span className="font-mono text-foreground font-medium">
                            Rp {(tierStats?.grossRevenue ?? 0).toLocaleString("id-ID")}
                          </span>
                        </div>
                        <div className="flex items-center justify-between border-t border-border/40 pt-1 text-[10px] text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Tag className="size-2.5 text-amber-500" />
                            Vouchers:
                          </span>
                          <span className="font-medium text-foreground">
                            {tierStats?.vouchersRedeemed ?? 0} redeemed{" "}
                            {tierStats && tierStats.voucherDiscount > 0
                              ? `(-Rp ${tierStats.voucherDiscount.toLocaleString("id-ID")})`
                              : ""}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Share2 className="size-2.5 text-purple-500" />
                            Referrals:
                          </span>
                          <span className="font-medium text-foreground">
                            {tierStats?.referralsRedeemed ?? 0} redeemed{" "}
                            {tierStats && tierStats.referralDiscount > 0
                              ? `(-Rp ${tierStats.referralDiscount.toLocaleString("id-ID")})`
                              : ""}
                          </span>
                        </div>
                        <div className="flex items-center justify-between border-t border-border/40 pt-1 text-[10px] text-muted-foreground">
                          <span>Tickets Sold:</span>
                          <span className="font-semibold text-foreground">
                            {tierStats?.ticketsSold ?? 0} sold
                            {t.capacity
                              ? ` / ${t.capacity} (${Math.min(
                                  100,
                                  Math.round(((tierStats?.ticketsSold ?? 0) / t.capacity) * 100),
                                )}%)`
                              : ""}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Actions Row */}
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                      <span className="text-[10px] text-muted-foreground">ID: {t.id.slice(-6)}</span>

                      <div className="flex items-center gap-1">
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => handleSaveCardAsTemplate(t)}
                          title="Save as reusable template"
                          className="text-muted-foreground hover:text-amber-600 dark:hover:text-amber-400"
                        >
                          <BookmarkPlus className="size-3.5" />
                        </Button>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => handleDuplicate(t)}
                          title="Duplicate ticket"
                          className="text-muted-foreground hover:text-foreground"
                        >
                          <Copy className="size-3.5" />
                        </Button>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => handleToggleVisibility(t.id)}
                          title={
                            t.status === "hidden"
                              ? "Show ticket (Make visible to attendees)"
                              : "Hide ticket (Hide from attendees)"
                          }
                          aria-label={t.status === "hidden" ? `Show ${t.name}` : `Hide ${t.name}`}
                          className={cn(
                            "text-muted-foreground hover:text-foreground",
                            t.status === "hidden" && "text-amber-600 hover:text-amber-500 dark:text-amber-400",
                          )}
                        >
                          {t.status === "hidden" ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                        </Button>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => handleEdit(t)}
                          title="Edit ticket"
                          className="text-muted-foreground hover:text-foreground"
                        >
                          <Edit2 className="size-3.5" />
                        </Button>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => handleDelete(t.id, t.name)}
                          title="Delete ticket"
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Quick Info Summary */}
          {tickets.length > 0 && (
            <div className="flex flex-col gap-3 rounded-xl border bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 text-muted-foreground text-xs">
                <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
                <span>
                  <strong>{tickets.length}</strong> ticket tiers configured. All active tiers will be presented to
                  attendees during checkout.
                </span>
              </div>

              <Button size="sm" variant="outline" onClick={handleCreateNew} className="gap-1.5 self-end sm:self-auto">
                <Plus className="size-3.5" />
                Add Another Tier
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Ticket Transfer Settings Card */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <ArrowLeftRight className="size-4 text-primary" />
              <CardTitle className="text-base sm:text-lg">Ticket Transfer Settings</CardTitle>
              <Badge
                variant="outline"
                className={cn(
                  "text-xs",
                  transferEnabled
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                    : "border-border bg-muted text-muted-foreground",
                )}
              >
                {transferEnabled ? "Enabled" : "Disabled"}
              </Badge>
              {isTransferDirty && (
                <Badge variant="outline" className="border-amber-500/30 bg-amber-500/10 text-amber-600 text-xs">
                  Unsaved
                </Badge>
              )}
            </div>
            <CardDescription className="mt-1">
              Allow confirmed attendees to transfer their ticket to another person with a dual-signed digital
              acknowledgement PDF.
            </CardDescription>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={handleSaveTransferConfig}
            disabled={isSavingTransfer || !isTransferDirty}
            className="gap-1.5 self-start"
          >
            {isSavingTransfer ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
            {isSavingTransfer ? "Saving..." : "Save Transfer Settings"}
          </Button>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="flex items-start justify-between gap-4 rounded-xl border bg-muted/20 p-4">
              <div className="space-y-1">
                <Label htmlFor="ticket-transfer-enabled" className="text-xs font-semibold">
                  Enable Ticket Transfer
                </Label>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Let eligible ticket holders initiate a transfer from their My Events page.
                </p>
              </div>
              <Switch
                id="ticket-transfer-enabled"
                checked={transferEnabled}
                onCheckedChange={(checked) => {
                  setTransferEnabled(checked);
                  setIsTransferDirty(true);
                }}
              />
            </div>

            <div className="flex items-start justify-between gap-4 rounded-xl border bg-muted/20 p-4">
              <div className="space-y-1">
                <Label htmlFor="ticket-transfer-approval" className="text-xs font-semibold">
                  Require Organizer Approval
                </Label>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Hold claimed transfers in Pending Approval until an organizer reviews them in the Ticket Transfers
                  tab.
                </p>
              </div>
              <Switch
                id="ticket-transfer-approval"
                checked={transferRequiresApproval}
                disabled={!transferEnabled}
                onCheckedChange={(checked) => {
                  setTransferRequiresApproval(checked);
                  setIsTransferDirty(true);
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="ticket-transfer-deadline" className="text-xs font-semibold">
                Transfer Cutoff Deadline
              </Label>
              <Input
                id="ticket-transfer-deadline"
                type="datetime-local"
                value={transferDeadline}
                disabled={!transferEnabled}
                onChange={(e) => {
                  setTransferDeadline(e.target.value);
                  setIsTransferDirty(true);
                }}
                className="h-9 text-xs"
              />
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Optional cutoff date &amp; time after which new transfers are blocked. Leave blank to allow until event
                start.
              </p>
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="ticket-transfer-terms" className="text-xs font-semibold">
                Custom Acknowledgement Terms
              </Label>
              <Textarea
                id="ticket-transfer-terms"
                value={transferTerms}
                disabled={!transferEnabled}
                onChange={(e) => {
                  setTransferTerms(e.target.value);
                  setIsTransferDirty(true);
                }}
                placeholder={DEFAULT_TRANSFER_TERMS_PLACEHOLDER}
                rows={4}
                className="text-xs"
              />
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Displayed to both giver and receiver before signing. Leave blank to use the default GDG Jakarta
                acknowledgement terms.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Dialog for editing/creating individual ticket tier */}
      <TicketTierDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        ticket={editingTicket}
        eventMerchandise={event.merchandise ?? []}
        onSave={handleSaveTicket}
      />

      {/* Floating Save Bar */}
      <FloatingSaveBar
        isDirty={isDirty}
        isSaving={isSaving}
        onSave={handleSaveAll}
        onDiscard={handleDiscard}
        discardLabel="Discard"
        saveLabel="Save Tickets"
        savingLabel="Saving Tickets..."
        savedLabel="All Saved"
        statusInfo={`${tickets.length} Tickets Configured (Limit: ${maxTicketsPerPerson}/person)`}
        helperText="Changes will immediately reflect on the member registration screen."
      />
    </div>
  );
}
