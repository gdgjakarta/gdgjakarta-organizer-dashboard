"use client";

import { useMemo, useState, useTransition } from "react";

import { CheckCircle2, Loader2, Sparkles, Wand2 } from "lucide-react";
import { toast } from "sonner";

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
import type {
  VolunteerCohortShortlist,
  VolunteerCohortShortlistRecommendation,
  VolunteerJoinedApplication,
} from "@/lib/volunteers/types";
import { updateVolunteerCurationAction } from "@/server/volunteer-actions";
import { generateVolunteerShortlistAiAction } from "@/server/volunteer-ai-actions";

interface VolunteerShortlistDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: string;
  eventTitle: string;
  shortlist: VolunteerCohortShortlist | null;
  applications: VolunteerJoinedApplication[];
  onShortlistGenerated: (shortlist: VolunteerCohortShortlist) => void;
  onApplicationsUpdated: () => void;
}

export function VolunteerShortlistDialog({
  open,
  onOpenChange,
  eventId,
  eventTitle,
  shortlist,
  applications,
  onShortlistGenerated,
  onApplicationsUpdated,
}: VolunteerShortlistDialogProps) {
  const [isGenerating, startGenerating] = useTransition();
  const [isShortlistingAll, startShortlistingAll] = useTransition();
  const [shortlistingId, setShortlistingId] = useState<string | null>(null);

  const appMap = useMemo(() => new Map(applications.map((a) => [a.id, a])), [applications]);

  const groupedByRole = useMemo(() => {
    const groups = new Map<string, VolunteerCohortShortlistRecommendation[]>();
    for (const rec of shortlist?.recommendations ?? []) {
      const list = groups.get(rec.recommended_role_name) ?? [];
      list.push(rec);
      groups.set(rec.recommended_role_name, list);
    }
    return Array.from(groups.entries());
  }, [shortlist]);

  const handleGenerate = () => {
    startGenerating(async () => {
      const res = await generateVolunteerShortlistAiAction(eventId);
      if (!res.success || !res.shortlist) {
        toast.error(res.error || "Failed to generate AI volunteer shortlist.");
        return;
      }
      onShortlistGenerated(res.shortlist);
      toast.success("Generated AI volunteer cohort shortlist.");
    });
  };

  const handleShortlistOne = async (rec: VolunteerCohortShortlistRecommendation) => {
    setShortlistingId(rec.application_id);
    try {
      const res = await updateVolunteerCurationAction({
        eventId,
        applicationId: rec.application_id,
        status: "shortlisted",
        assigned_role_id: rec.recommended_role_id,
        sendEmailNow: false,
      });
      if (!res.success) {
        toast.error(res.error || `Failed to shortlist ${rec.applicant_name}.`);
        return;
      }
      toast.success(`Shortlisted ${rec.applicant_name} for ${rec.recommended_role_name}.`);
      onApplicationsUpdated();
    } finally {
      setShortlistingId(null);
    }
  };

  const handleShortlistAll = () => {
    if (!shortlist?.recommendations.length) return;
    const targets = shortlist.recommendations.filter((rec) => {
      const app = appMap.get(rec.application_id);
      return app && app.status !== "shortlisted" && app.status !== "approved";
    });

    if (targets.length === 0) {
      toast.info("All recommended applicants are already shortlisted or approved.");
      return;
    }

    startShortlistingAll(async () => {
      let okCount = 0;
      for (const rec of targets) {
        const res = await updateVolunteerCurationAction({
          eventId,
          applicationId: rec.application_id,
          status: "shortlisted",
          assigned_role_id: rec.recommended_role_id,
          sendEmailNow: false,
        });
        if (res.success) okCount += 1;
      }
      toast.success(`Shortlisted ${okCount} recommended volunteer(s).`);
      onApplicationsUpdated();
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Wand2 className="size-4 text-primary" />
            AI Smart Shortlist — {eventTitle}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Balanced cohort recommendations based on role quotas, applicant experience, and AI fit scores.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5 text-xs"
              disabled={isGenerating}
              onClick={handleGenerate}
            >
              {isGenerating ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
              {shortlist ? "Regenerate AI Shortlist" : "Generate AI Shortlist"}
            </Button>

            {shortlist && shortlist.recommendations.length > 0 && (
              <Button
                type="button"
                size="sm"
                className="gap-1.5 text-xs"
                disabled={isShortlistingAll}
                onClick={handleShortlistAll}
              >
                {isShortlistingAll ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="size-3.5" />
                )}
                Shortlist All Recommended
              </Button>
            )}
          </div>

          {!shortlist ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
              No AI cohort shortlist generated yet. Click &ldquo;Generate AI Shortlist&rdquo; to analyze your candidate
              pool.
            </div>
          ) : (
            <>
              <div className="space-y-2 rounded-lg border border-border/60 bg-muted/20 p-3.5 text-xs">
                <p className="font-medium leading-relaxed">{shortlist.summary}</p>
                {shortlist.role_fill_notes.length > 0 && (
                  <ul className="list-disc space-y-1 pl-4 text-[11px] text-muted-foreground">
                    {shortlist.role_fill_notes.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-3">
                {groupedByRole.map(([roleName, recs]) => (
                  <div key={roleName} className="space-y-2 rounded-lg border border-border/60 p-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold">{roleName}</h4>
                      <Badge variant="secondary" className="text-[10px]">
                        {recs.length} recommended
                      </Badge>
                    </div>
                    <div className="space-y-2">
                      {recs.map((rec) => {
                        const currentApp = appMap.get(rec.application_id);
                        const alreadyShortlisted =
                          currentApp?.status === "shortlisted" || currentApp?.status === "approved";
                        return (
                          <div
                            key={rec.application_id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/50 bg-card p-2.5 text-xs"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-medium">{rec.applicant_name}</span>
                                <Badge
                                  variant="outline"
                                  className={`px-1.5 py-0 text-[10px] capitalize ${
                                    rec.priority === "high"
                                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                      : ""
                                  }`}
                                >
                                  {rec.priority} priority
                                </Badge>
                                {currentApp && (
                                  <Badge variant="secondary" className="px-1.5 py-0 text-[10px] capitalize">
                                    {currentApp.status}
                                  </Badge>
                                )}
                              </div>
                              <p className="text-[11px] text-muted-foreground">{rec.reason}</p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant={alreadyShortlisted ? "ghost" : "outline"}
                              className="h-7 text-xs"
                              disabled={alreadyShortlisted || shortlistingId === rec.application_id}
                              onClick={() => void handleShortlistOne(rec)}
                            >
                              {shortlistingId === rec.application_id ? (
                                <Loader2 className="size-3.5 animate-spin" />
                              ) : alreadyShortlisted ? (
                                "Shortlisted"
                              ) : (
                                "Shortlist"
                              )}
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
