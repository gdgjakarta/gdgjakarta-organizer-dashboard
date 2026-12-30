"use client";

import { useState, useTransition } from "react";

import { Ban, Copy, ExternalLink, Eye, EyeOff, KeyRound, Loader2, RefreshCw } from "lucide-react";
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { RateCardAccessState } from "@/lib/rate-card/types";
import { buildRateCardShareUrl } from "@/lib/rate-card/url";
import { generateRateCardTokenAction, revokeRateCardTokenAction } from "@/server/rate-card-actions";

interface RateCardShareLinkCardProps {
  access: RateCardAccessState;
  onAccessChange: (access: RateCardAccessState) => void;
}

export function RateCardShareLinkCard({ access, onAccessChange }: RateCardShareLinkCardProps) {
  const [isRevealed, setIsRevealed] = useState(false);
  const [isGenerating, startGenerating] = useTransition();
  const [isRevoking, startRevoking] = useTransition();
  const [confirmRotateOpen, setConfirmRotateOpen] = useState(false);
  const [confirmRevokeOpen, setConfirmRevokeOpen] = useState(false);

  const shareUrl = access.rawToken ? buildRateCardShareUrl(access.rawToken) : null;
  const maskedUrl = "https://gdgjakarta.com/rate-card?token=••••••••••••••••";

  const handleGenerate = () =>
    startGenerating(async () => {
      const res = await generateRateCardTokenAction();
      if (!res.success) {
        toast.error(res.error || "Failed to generate a share link.");
        return;
      }
      onAccessChange(res.access);
      setIsRevealed(true);
      toast.success(
        access.hasActiveToken ? "Rotated the link. The previous URL no longer works." : "Share link generated.",
      );
    });

  const handleRevoke = () =>
    startRevoking(async () => {
      const res = await revokeRateCardTokenAction();
      if (!res.success) {
        toast.error(res.error || "Failed to revoke the share link.");
        return;
      }
      onAccessChange(res.access);
      setIsRevealed(false);
      toast.success("Share link revoked.");
    });

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Share link copied.");
    } catch {
      toast.error("Could not copy the link. Reveal it and copy manually.");
    }
  };

  const isBusy = isGenerating || isRevoking;
  const linkStatusText = (() => {
    if (!access.hasActiveToken) {
      return "No active link yet. Generate one to share with partners or unlock the live preview.";
    }
    if (access.rotatedAt) {
      const rotatedDate = new Date(access.rotatedAt);
      if (!Number.isNaN(rotatedDate.getTime())) {
        const formatted = rotatedDate.toLocaleString("en-GB", {
          timeZone: "Asia/Jakarta",
          dateStyle: "medium",
          timeStyle: "short",
        });
        return `Last changed ${formatted} WIB. Rotating immediately invalidates the previous URL.`;
      }
    }
    return "Rotating immediately invalidates the previous URL.";
  })();

  return (
    <Card className="flex flex-col border-border/70">
      <CardHeader className="gap-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="size-4 text-muted-foreground" aria-hidden="true" />
            Shareable Link
          </CardTitle>
          <Badge variant={access.hasActiveToken ? "default" : "outline"}>
            {access.hasActiveToken ? "Active" : "Not generated"}
          </Badge>
        </div>
        <CardDescription>
          The public rate card is unlisted. Only people with this link can open it, and search engines are blocked.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <div className="flex min-w-0 items-center gap-2 rounded-md border border-border/70 bg-muted/40 px-3 py-2">
          <code className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
            {shareUrl && isRevealed ? shareUrl : maskedUrl}
          </code>
          {access.hasActiveToken ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7 shrink-0"
              onClick={() => setIsRevealed((prev) => !prev)}
              aria-label={isRevealed ? "Hide share link" : "Reveal share link"}
            >
              {isRevealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
            </Button>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2">
          {access.hasActiveToken ? (
            <>
              <Button type="button" size="sm" variant="outline" onClick={handleCopy} disabled={isBusy}>
                <Copy className="size-4" aria-hidden="true" />
                Copy Link
              </Button>
              <Button type="button" size="sm" variant="outline" asChild>
                <a
                  href={shareUrl ?? "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-disabled={!shareUrl}
                  className={!shareUrl ? "pointer-events-none opacity-50" : undefined}
                >
                  <ExternalLink className="size-4" aria-hidden="true" />
                  Open Preview
                </a>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setConfirmRotateOpen(true)}
                disabled={isBusy}
              >
                {isGenerating ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="size-4" aria-hidden="true" />
                )}
                Rotate
              </Button>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => setConfirmRevokeOpen(true)}
                disabled={isBusy}
              >
                {isRevoking ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Ban className="size-4" aria-hidden="true" />
                )}
                Revoke
              </Button>
            </>
          ) : (
            <Button type="button" size="sm" onClick={handleGenerate} disabled={isBusy}>
              {isGenerating ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <KeyRound className="size-4" aria-hidden="true" />
              )}
              Generate Share Link
            </Button>
          )}
        </div>

        <div className="mt-auto rounded-md border border-border/70 p-3">
          <p className="text-sm font-medium text-foreground">
            {access.hasActiveToken ? "Access & rotation" : "Link protection"}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">{linkStatusText}</p>
        </div>
      </CardContent>

      <AlertDialog open={confirmRotateOpen} onOpenChange={setConfirmRotateOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rotate the share link?</AlertDialogTitle>
            <AlertDialogDescription>
              A new link is generated immediately and the current link stops working. Anyone you already shared the old
              link with will lose access.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleGenerate}>Rotate Link</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmRevokeOpen} onOpenChange={setConfirmRevokeOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke the share link?</AlertDialogTitle>
            <AlertDialogDescription>
              The public rate card becomes unreachable until you generate a new link. Saved PDFs are unaffected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleRevoke} className="bg-destructive text-destructive-foreground">
              Revoke Link
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
