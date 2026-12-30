"use client";

import { useMemo, useState, useTransition } from "react";

import { AlertTriangle, CalendarPlus, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { TimePicker } from "@/components/time-picker";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import type { BevyAgenda } from "@/lib/bevy/types";
import type { CfpJoinedSubmission } from "@/lib/cfp/types";
import { findAgendaSlotConflicts } from "@/lib/cfp/validation";
import type { FirestoreEvent } from "@/lib/firestore/types";
import { assignCfpScheduleSlotAction } from "@/server/cfp-actions";

interface CfpSlotAssignmentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  event: FirestoreEvent;
  submission: CfpJoinedSubmission | null;
  onAssigned: () => void;
}

export function CfpSlotAssignmentDialog({
  open,
  onOpenChange,
  event,
  submission,
  onAssigned,
}: CfpSlotAssignmentDialogProps) {
  const days = useMemo(() => {
    const agenda = event.agenda as BevyAgenda | undefined;
    return Array.isArray(agenda?.days) ? agenda.days : [];
  }, [event.agenda]);

  const [dayIndex, setDayIndex] = useState<number>(0);
  const [trackName, setTrackName] = useState<string>(days[0]?.title || submission?.track || "Main Stage");
  const [startTime, setStartTime] = useState<string>("10:00");
  const [endTime, setEndTime] = useState<string>("10:45");
  const [room, setRoom] = useState<string>("");
  const [createBreakout, setCreateBreakout] = useState<boolean>(false);
  const [capacity, setCapacity] = useState<string>("100");
  const [isPending, startTransition] = useTransition();

  const timeRange = `${startTime} - ${endTime} WIB`;

  const conflicts = useMemo(() => {
    const targetDay = days[dayIndex];
    const items = targetDay?.items ?? targetDay?.agenda ?? [];
    return findAgendaSlotConflicts(items, timeRange, submission?.title);
  }, [days, dayIndex, timeRange, submission?.title]);

  const handleDaySelect = (val: string) => {
    if (val === "__new__") {
      setDayIndex(days.length);
      setTrackName(submission?.track || `Track ${days.length + 1}`);
      return;
    }
    const idx = Number(val);
    setDayIndex(idx);
    setTrackName(days[idx]?.title || `Track ${idx + 1}`);
  };

  const handleAssign = () => {
    if (!submission) return;
    startTransition(async () => {
      const res = await assignCfpScheduleSlotAction(submission.id, {
        day_index: dayIndex,
        track_name: trackName.trim() || `Track ${dayIndex + 1}`,
        time_range: timeRange,
        room: room.trim(),
        create_breakout_session: createBreakout,
        capacity: createBreakout ? Number(capacity) || 100 : undefined,
      });
      if (!res.success) {
        toast.error(res.error || "Failed to assign schedule slot.");
        return;
      }
      toast.success(`Assigned "${submission.title}" to ${trackName} (${timeRange}).`);
      onAssigned();
      onOpenChange(false);
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarPlus className="size-4 text-primary" />
            Assign Schedule Slot
          </DialogTitle>
          <DialogDescription>
            Push this accepted talk into the event Agenda &amp; Live Agenda ({submission?.title}).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label>Agenda Track / Stage</Label>
            <Select value={dayIndex < days.length ? String(dayIndex) : "__new__"} onValueChange={handleDaySelect}>
              <SelectTrigger>
                <SelectValue placeholder="Select stage or track" />
              </SelectTrigger>
              <SelectContent>
                {days.map((d, idx) => (
                  <SelectItem key={idx} value={String(idx)}>
                    {d.title || `Track ${idx + 1}`} ({(d.items ?? d.agenda ?? []).length} items)
                  </SelectItem>
                ))}
                <SelectItem value="__new__">+ Create New Track ({submission?.track || "New Track"})</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cfp-slot-track-name">Track Display Name</Label>
            <Input
              id="cfp-slot-track-name"
              value={trackName}
              onChange={(e) => setTrackName(e.target.value)}
              placeholder="e.g. Main Stage / AI Track"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Start Time (WIB)</Label>
              <TimePicker value={startTime} onChange={setStartTime} />
            </div>
            <div className="space-y-1.5">
              <Label>End Time (WIB)</Label>
              <TimePicker value={endTime} onChange={setEndTime} />
            </div>
          </div>

          {conflicts.length > 0 && (
            <Alert
              variant="destructive"
              className="border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200"
            >
              <AlertTriangle className="size-4" />
              <AlertTitle>Time Slot Overlap Detected</AlertTitle>
              <AlertDescription className="text-xs">
                Overlaps with: {conflicts.map((c) => `${c.activity} (${c.time})`).join(", ")}. You can still save if
                intentional.
              </AlertDescription>
            </Alert>
          )}

          <div className="flex items-start gap-2.5 rounded-lg border border-border/60 bg-muted/30 p-3">
            <Checkbox
              id="cfp-create-breakout"
              checked={createBreakout}
              onCheckedChange={(v) => setCreateBreakout(Boolean(v))}
            />
            <div className="min-w-0 space-y-1">
              <Label htmlFor="cfp-create-breakout" className="cursor-pointer text-sm font-medium">
                Also create a Breakout Session (RSVP &amp; room capacity)
              </Label>
              <p className="text-xs text-muted-foreground">
                Adds this talk to the Breakout Sessions tab for attendee seat tracking.
              </p>
            </div>
          </div>

          {createBreakout && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cfp-slot-room">Room / Location</Label>
                <Input
                  id="cfp-slot-room"
                  value={room}
                  onChange={(e) => setRoom(e.target.value)}
                  placeholder="e.g. Room A - Level 45"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cfp-slot-capacity">Seat Capacity</Label>
                <Input
                  id="cfp-slot-capacity"
                  type="number"
                  min={1}
                  max={5000}
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value)}
                />
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            Cancel
          </Button>
          <Button onClick={handleAssign} disabled={isPending || !submission}>
            {isPending && <Loader2 className="mr-1.5 size-4 animate-spin" />}
            Assign to Schedule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
