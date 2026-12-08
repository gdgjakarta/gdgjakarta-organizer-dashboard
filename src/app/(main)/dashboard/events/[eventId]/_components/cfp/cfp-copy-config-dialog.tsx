"use client";

import { useEffect, useState, useTransition } from "react";

import { Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { EventCfpConfig } from "@/lib/cfp/types";
import type { FirestoreEvent } from "@/lib/firestore/types";
import { cloneCfpConfigFromEventAction } from "@/server/cfp-actions";

interface CfpCopyConfigDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetEventId: string;
  onCloned: (config: EventCfpConfig) => void;
}

export function CfpCopyConfigDialog({ open, onOpenChange, targetEventId, onCloned }: CfpCopyConfigDialogProps) {
  const [events, setEvents] = useState<FirestoreEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [sourceId, setSourceId] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    async function loadEvents() {
      try {
        const { getFirestoreEvents } = await import("@/lib/firestore/client");
        const all = await getFirestoreEvents(200, true);
        if (!active) return;
        const candidates = all.filter((ev) => String(ev.id) !== String(targetEventId) && Boolean(ev.cfp_config));
        setEvents(candidates);
        if (candidates.length > 0 && !sourceId) {
          setSourceId(String(candidates[0].id));
        }
      } catch (err) {
        console.warn("[CfpCopyConfigDialog] Failed to load events:", err);
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadEvents();
    return () => {
      active = false;
    };
  }, [open, targetEventId, sourceId]);

  const handleClone = () => {
    if (!sourceId) return;
    startTransition(async () => {
      const res = await cloneCfpConfigFromEventAction(targetEventId, sourceId);
      if (!res.success || !res.config) {
        toast.error(res.error || "Failed to clone CFP configuration.");
        return;
      }
      toast.success("Cloned CFP tracks, formats, guidelines, and custom questions as Draft.");
      onCloned(res.config);
      onOpenChange(false);
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Copy className="size-4 text-primary" />
            Clone CFP Config from Another Event
          </DialogTitle>
          <DialogDescription>
            Copies tracks, session formats, audience levels, guidelines, perks, and custom questions. Status resets to
            Draft and dates/invite tokens are cleared.
          </DialogDescription>
        </DialogHeader>

        <div className="min-w-0 space-y-3 py-2">
          {loading ? (
            <div className="space-y-2" aria-busy="true">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : events.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              No other events have a saved CFP configuration yet.
            </p>
          ) : (
            <div className="min-w-0 space-y-1.5">
              <Label>Source Event</Label>
              <Select value={sourceId} onValueChange={setSourceId}>
                <SelectTrigger className="w-full min-w-0 overflow-hidden [&_[data-slot=select-value]]:truncate">
                  <SelectValue placeholder="Choose an event" />
                </SelectTrigger>
                <SelectContent
                  position="popper"
                  className="w-[var(--radix-select-trigger-width)] max-w-[var(--radix-select-trigger-width)]"
                >
                  {events.map((ev) => (
                    <SelectItem key={ev.id} value={String(ev.id)} className="whitespace-normal break-words">
                      {ev.title} ({ev.cfp_config?.tracks?.length ?? 0} tracks,{" "}
                      {ev.cfp_config?.custom_questions?.length ?? 0} questions)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            Cancel
          </Button>
          <Button onClick={handleClone} disabled={isPending || !sourceId || events.length === 0}>
            {isPending && <Loader2 className="mr-1.5 size-4 animate-spin" />}
            Clone Configuration
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
