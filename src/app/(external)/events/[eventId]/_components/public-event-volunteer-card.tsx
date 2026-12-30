"use client";

import { useEffect, useMemo, useState } from "react";

import Link from "next/link";

import { ArrowRight, CalendarClock, CheckCircle2, Clock, Edit3, HandHeart, Lock, Users } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { EventVolunteerConfig, VolunteerApplication } from "@/lib/volunteers/types";
import { canApplicantEditApplication, getVolunteerWindowState } from "@/lib/volunteers/validation";
import { getEventVolunteerPublicAction } from "@/server/volunteer-actions";
import { useAuthStore } from "@/stores/auth/auth-provider";

interface PublicEventVolunteerCardProps {
  eventId: string;
  volunteerConfig?: Omit<EventVolunteerConfig, "late_invite_token_hash"> | null;
}

function formatDeadline(iso?: string | null): string {
  if (!iso) return "";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: iso.includes("T") ? "short" : undefined,
  }).format(new Date(parsed));
}

export function PublicEventVolunteerCard({ eventId, volunteerConfig }: PublicEventVolunteerCardProps) {
  const user = useAuthStore((s) => s.user);
  const isAuthLoading = useAuthStore((s) => s.isLoading);

  const [existingApplication, setExistingApplication] = useState<VolunteerApplication | null>(null);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);

  const windowCheck = useMemo(
    () => getVolunteerWindowState(volunteerConfig as EventVolunteerConfig | null | undefined),
    [volunteerConfig],
  );

  useEffect(() => {
    let cancelled = false;
    async function checkApplication() {
      if (!volunteerConfig?.enabled || isAuthLoading || !user) {
        setExistingApplication(null);
        return;
      }
      try {
        setIsCheckingStatus(true);
        const res = await getEventVolunteerPublicAction(eventId);
        if (!cancelled && res.success) {
          setExistingApplication(res.existingApplication ?? null);
        }
      } catch {
        // Non-blocking status check
      } finally {
        if (!cancelled) setIsCheckingStatus(false);
      }
    }
    void checkApplication();
    return () => {
      cancelled = true;
    };
  }, [eventId, volunteerConfig?.enabled, user, isAuthLoading]);

  if (!volunteerConfig?.enabled || windowCheck.state === "disabled" || windowCheck.state === "draft") {
    return null;
  }

  const roles = volunteerConfig.roles ?? [];
  const visibleRoles = roles.slice(0, 6);
  const extraRolesCount = Math.max(0, roles.length - visibleRoles.length);

  const statusBadge =
    windowCheck.state === "open"
      ? {
          label: "Open",
          icon: CheckCircle2,
          className: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
        }
      : windowCheck.state === "upcoming"
        ? {
            label: "Opening Soon",
            icon: Clock,
            className: "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300",
          }
        : {
            label: "Closed",
            icon: Lock,
            className: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300",
          };

  const StatusIcon = statusBadge.icon;

  const canEditExisting = existingApplication
    ? canApplicantEditApplication(existingApplication.status, windowCheck.open, existingApplication.late_invite_used)
    : false;

  const ctaLabel = existingApplication
    ? canEditExisting
      ? "Edit My Application"
      : "View Application Status"
    : windowCheck.open
      ? "Apply as Volunteer"
      : "View Volunteer Info";

  return (
    <Card className="border-primary/25 bg-linear-to-br from-primary/5 via-card to-card shadow-xs">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-start gap-2 sm:items-center">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <HandHeart className="size-4" />
            </div>
            <div className="min-w-0">
              <CardTitle className="break-words text-base">Call for Volunteers</CardTitle>
              <CardDescription className="break-words text-xs">
                {volunteerConfig.headline?.trim() || "Join the GDG Jakarta event crew"}
              </CardDescription>
            </div>
          </div>

          <Badge variant="outline" className={cn("shrink-0 gap-1 text-xs", statusBadge.className)}>
            <StatusIcon className="size-3" />
            {statusBadge.label}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {visibleRoles.length > 0 && (
          <div className="space-y-1.5">
            <p className="flex items-center gap-1.5 font-medium text-muted-foreground text-xs">
              <Users className="size-3.5 shrink-0" />
              Open Crew Roles ({roles.length})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {visibleRoles.map((role) => (
                <Badge key={role.id} variant="secondary" className="max-w-full truncate font-normal text-xs">
                  {role.name}
                </Badge>
              ))}
              {extraRolesCount > 0 && (
                <Badge variant="outline" className="font-normal text-muted-foreground text-xs">
                  +{extraRolesCount} more
                </Badge>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-3 border-border/50 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3 text-muted-foreground text-xs">
            {windowCheck.state === "upcoming" && volunteerConfig.open_at && (
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock className="size-3.5 shrink-0 text-primary" />
                Opens {formatDeadline(volunteerConfig.open_at)}
              </span>
            )}
            {windowCheck.state !== "upcoming" && volunteerConfig.close_at && (
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock className="size-3.5 shrink-0 text-primary" />
                {windowCheck.open ? "Deadline:" : "Closed:"} {formatDeadline(volunteerConfig.close_at)}
              </span>
            )}
            {!volunteerConfig.close_at && !volunteerConfig.open_at && (
              <span>Collaborate with GDG Jakarta organizers on event day.</span>
            )}
          </div>

          {isCheckingStatus ? (
            <Skeleton className="h-9 w-40 max-w-full rounded-lg" aria-busy="true" />
          ) : (
            <Button
              asChild
              size="sm"
              variant={windowCheck.open || existingApplication ? "default" : "outline"}
              className="max-w-full gap-1.5 self-start sm:self-auto"
            >
              <Link href={`/events/${eventId}/volunteer`}>
                {canEditExisting ? <Edit3 className="size-3.5 shrink-0" /> : null}
                {ctaLabel}
                <ArrowRight className="size-3.5 shrink-0" />
              </Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
