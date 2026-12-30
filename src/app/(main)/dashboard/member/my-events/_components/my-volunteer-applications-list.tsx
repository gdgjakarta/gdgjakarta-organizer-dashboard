"use client";

import { useEffect, useState } from "react";

import Link from "next/link";

import { Award, Calendar, CheckCircle2, Edit3, ExternalLink, HandHeart, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import type { EventCertificateRecord } from "@/lib/firestore/types";
import { cn } from "@/lib/utils";
import type { VolunteerApplicationStatus, VolunteerJoinedApplication } from "@/lib/volunteers/types";
import { resolveVolunteerEffectiveRole } from "@/lib/volunteers/validation";
import { listMyVolunteerCertificatesAction } from "@/server/certificate-actions";
import { listMyVolunteerApplicationsAction, withdrawOwnVolunteerApplicationAction } from "@/server/volunteer-actions";
import { useAuthStore } from "@/stores/auth/auth-provider";

type MyVolunteerItem = VolunteerJoinedApplication & { can_edit?: boolean };

const STATUS_BADGE_MAP: Record<VolunteerApplicationStatus, { label: string; className: string }> = {
  submitted: {
    label: "Submitted",
    className: "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  },
  shortlisted: {
    label: "Shortlisted",
    className: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  approved: {
    label: "Approved",
    className: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  waitlisted: {
    label: "Waitlisted",
    className: "border-purple-500/40 bg-purple-500/10 text-purple-700 dark:text-purple-300",
  },
  rejected: {
    label: "Not Selected",
    className: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  },
  cancelled: {
    label: "Cancelled",
    className: "border-border bg-muted text-muted-foreground",
  },
  withdrawn: {
    label: "Withdrawn",
    className: "border-border bg-muted text-muted-foreground",
  },
};

function formatEventDate(iso?: string): string {
  if (!iso) return "Date TBA";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(new Date(parsed));
}

export function MyVolunteerApplicationsList() {
  const user = useAuthStore((s) => s.user);
  const isAuthLoading = useAuthStore((s) => s.isLoading);

  const [applications, setApplications] = useState<MyVolunteerItem[]>([]);
  const [certsByAppId, setCertsByAppId] = useState<Record<string, EventCertificateRecord>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [withdrawTarget, setWithdrawTarget] = useState<MyVolunteerItem | null>(null);
  const [isWithdrawing, setIsWithdrawing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (isAuthLoading) return;
      if (!user) {
        setIsLoading(false);
        return;
      }
      try {
        setIsLoading(true);
        setError(null);
        const [res, certRes] = await Promise.all([
          listMyVolunteerApplicationsAction(),
          listMyVolunteerCertificatesAction(),
        ]);
        if (cancelled) return;
        if (!res.success) {
          setError(res.error || "Failed to load your volunteer applications.");
        } else {
          setApplications(res.applications ?? []);
        }
        if (certRes.success) {
          const map: Record<string, EventCertificateRecord> = {};
          for (const cert of certRes.certificates) {
            if (cert.volunteer_application_id) {
              map[cert.volunteer_application_id] = cert;
            }
          }
          setCertsByAppId(map);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load your volunteer applications.");
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [user, isAuthLoading]);

  const handleConfirmWithdraw = async () => {
    if (!withdrawTarget) return;
    setIsWithdrawing(true);
    try {
      const res = await withdrawOwnVolunteerApplicationAction(withdrawTarget.event_id);
      if (!res.success) {
        toast.error(res.error || "Failed to withdraw volunteer application.");
        return;
      }
      setApplications((prev) =>
        prev.map((item) => (item.id === withdrawTarget.id ? { ...item, status: "withdrawn", can_edit: false } : item)),
      );
      toast.success("Volunteer application withdrawn.");
      setWithdrawTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to withdraw volunteer application.");
    } finally {
      setIsWithdrawing(false);
    }
  };

  if (isLoading || isAuthLoading) {
    return (
      <div
        role="status"
        className="grid grid-cols-1 gap-4 md:grid-cols-2"
        aria-busy="true"
        aria-label="Loading volunteer applications"
      >
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className="border-border/60 bg-card">
            <CardHeader className="space-y-2.5">
              <div className="flex items-center justify-between">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
              <Skeleton className="h-6 w-3/4" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <div className="flex gap-2">
                <Skeleton className="h-5 w-24 rounded-full" />
                <Skeleton className="h-5 w-24 rounded-full" />
              </div>
            </CardContent>
            <CardFooter className="flex justify-end gap-2 border-border/40 border-t pt-4">
              <Skeleton className="h-8 w-20 rounded-lg" />
              <Skeleton className="h-8 w-24 rounded-lg" />
            </CardFooter>
          </Card>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <Card className="border-destructive/30 bg-destructive/5">
        <CardContent className="py-8 text-center">
          <p className="font-medium text-destructive text-sm">{error}</p>
        </CardContent>
      </Card>
    );
  }

  if (applications.length === 0) {
    return (
      <Card className="border-border/60 bg-card shadow-2xs">
        <CardContent className="py-14">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <HandHeart className="size-5" />
              </EmptyMedia>
              <EmptyTitle>No volunteer applications yet</EmptyTitle>
              <EmptyDescription>
                You haven&apos;t applied to volunteer at any GDG Jakarta events yet. Explore upcoming events to join the
                crew!
              </EmptyDescription>
            </EmptyHeader>
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard/member/events">Browse Events</Link>
            </Button>
          </Empty>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {applications.map((app) => {
          const statusMeta = STATUS_BADGE_MAP[app.status] ?? STATUS_BADGE_MAP.submitted;
          const effectiveRole = resolveVolunteerEffectiveRole(app);
          const canWithdraw = app.status !== "withdrawn" && app.status !== "cancelled" && app.status !== "rejected";

          return (
            <Card key={app.id} className="flex flex-col justify-between border-border/70 bg-card shadow-2xs">
              <CardHeader className="space-y-2 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    href={`/events/${app.event_id}`}
                    className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-muted-foreground text-xs hover:text-foreground"
                  >
                    <Calendar className="size-3.5 shrink-0" />
                    <span className="min-w-0 truncate font-medium">{app.event_title || `Event #${app.event_id}`}</span>
                    {app.event_start_date && <span className="shrink-0">· {formatEventDate(app.event_start_date)}</span>}
                  </Link>
                  <Badge variant="outline" className={cn("text-[11px]", statusMeta.className)}>
                    {statusMeta.label}
                  </Badge>
                </div>

                <CardTitle className="line-clamp-1 text-base sm:text-lg">
                  {app.assigned_role_name ? `Assigned: ${app.assigned_role_name}` : effectiveRole.roleName}
                </CardTitle>
                <CardDescription className="line-clamp-2 text-xs leading-relaxed">
                  {app.interest_reason}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-3 pb-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="secondary" className="font-normal text-[11px]">
                    Primary: {app.primary_role_name}
                  </Badge>
                  {app.secondary_role_name && (
                    <Badge variant="outline" className="font-normal text-[11px]">
                      Backup: {app.secondary_role_name}
                    </Badge>
                  )}
                </div>

                {app.status === "approved" && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-emerald-700 text-xs dark:text-emerald-300">
                    <p className="flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="size-3.5 shrink-0" />
                      Congratulations! You&apos;re part of the GDG Jakarta volunteer crew.
                    </p>
                  </div>
                )}
              </CardContent>

              <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-border/50 border-t pt-3.5">
                <Button asChild variant="ghost" size="sm" className="h-8 gap-1 text-muted-foreground text-xs">
                  <Link href={`/events/${app.event_id}/volunteer`}>
                    Volunteer Page
                    <ExternalLink className="size-3" />
                  </Link>
                </Button>

                <div className="flex flex-wrap items-center gap-2">
                  {app.status === "approved" && certsByAppId[app.id] && (
                    <Button asChild size="sm" className="h-8 gap-1.5 text-xs">
                      <Link href={`/certificates/${certsByAppId[app.id].token}`}>
                        <Award className="size-3.5" />
                        Certificate
                      </Link>
                    </Button>
                  )}
                  {canWithdraw && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setWithdrawTarget(app)}
                      className="h-8 gap-1 text-destructive text-xs hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                      Withdraw
                    </Button>
                  )}
                  {app.can_edit && (
                    <Button asChild variant="outline" size="sm" className="h-8 gap-1 text-xs">
                      <Link href={`/events/${app.event_id}/volunteer`}>
                        <Edit3 className="size-3.5" />
                        Edit
                      </Link>
                    </Button>
                  )}
                </div>
              </CardFooter>
            </Card>
          );
        })}
      </div>

      <AlertDialog
        open={withdrawTarget !== null}
        onOpenChange={(open) => {
          if (!open && !isWithdrawing) setWithdrawTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Withdraw Volunteer Application?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to withdraw your volunteer application for{" "}
              <span className="font-medium text-foreground">
                {withdrawTarget?.event_title || `Event #${withdrawTarget?.event_id}`}
              </span>
              ? You can re-apply later if the application window is still open.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isWithdrawing}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmWithdraw();
              }}
              disabled={isWithdrawing}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isWithdrawing && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
              Withdraw Application
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
