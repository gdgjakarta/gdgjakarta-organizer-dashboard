"use client";

import { useEffect, useState, useTransition } from "react";

import { Ban, Copy, KeyRound, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getRegistrationLateInviteTokenAction,
  regenerateRegistrationLateInviteTokenAction,
  revokeRegistrationLateInviteTokenAction,
} from "@/server/registration-invite-actions";

export function RegistrationLateInviteCard({ eventId }: { eventId: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRegenerating, startRegenerating] = useTransition();
  const [isRevoking, startRevoking] = useTransition();

  useEffect(() => {
    let active = true;
    void getRegistrationLateInviteTokenAction(eventId).then((res) => {
      if (!active) return;
      if (res.success) setToken(res.late_invite_token ?? null);
      setIsLoading(false);
    });
    return () => {
      active = false;
    };
  }, [eventId]);

  const inviteUrl = token ? `https://gdgjakarta.com/events/${eventId}?invite=${encodeURIComponent(token)}` : null;

  const handleRegenerate = () =>
    startRegenerating(async () => {
      const res = await regenerateRegistrationLateInviteTokenAction(eventId);
      if (!res.success || !res.late_invite_token) {
        toast.error(res.error || "Failed to generate invite link.");
        return;
      }
      setToken(res.late_invite_token);
      toast.success(token ? "Rotated token. The previous link no longer works." : "Generated secret invite link.");
    });

  const handleRevoke = () =>
    startRevoking(async () => {
      const res = await revokeRegistrationLateInviteTokenAction(eventId);
      if (!res.success) {
        toast.error(res.error || "Failed to revoke invite link.");
        return;
      }
      setToken(null);
      toast.success("Secret invite link revoked.");
    });

  const isBusy = isRegenerating || isRevoking;

  return (
    <div className="rounded-lg border border-border/60 bg-muted/20 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <KeyRound className="size-4 text-amber-600" aria-hidden="true" />
          <div>
            <p className="font-medium text-xs">Secret Late-Submission Invite Link</p>
            <p className="text-[11px] text-muted-foreground">
              Allows invited attendees to register even when registration is draft, upcoming, or closed.
            </p>
          </div>
        </div>
        {isLoading ? (
          <Skeleton className="h-7 w-28" aria-busy="true" />
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {inviteUrl && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 text-xs"
                  onClick={() => {
                    void navigator.clipboard.writeText(inviteUrl);
                    toast.success("Copied secret invite link.");
                  }}
                >
                  <Copy className="size-3" />
                  Copy Invite Link
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 gap-1 text-destructive text-xs hover:text-destructive"
                  disabled={isBusy}
                  onClick={handleRevoke}
                >
                  {isRevoking ? <Loader2 className="size-3 animate-spin" /> : <Ban className="size-3" />}
                  Revoke
                </Button>
              </>
            )}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="h-7 gap-1 text-xs"
              disabled={isBusy}
              onClick={handleRegenerate}
            >
              {isRegenerating ? <Loader2 className="size-3 animate-spin" /> : <RefreshCw className="size-3" />}
              {inviteUrl ? "Rotate Token" : "Generate Link"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
