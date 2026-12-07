"use client";

import { useMemo, useState, useTransition } from "react";

import { Loader2, Mail, Send } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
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
import type { CfpJoinedSubmission } from "@/lib/cfp/types";
import type { EmailTemplateKey, FirestoreEvent } from "@/lib/firestore/types";
import { dispatchCfpBulkEmailsAction } from "@/server/cfp-actions";

type CfpDecisionTemplateKey = Extract<EmailTemplateKey, "cfp_accepted" | "cfp_rejected" | "cfp_waitlisted">;

const TEMPLATE_META: Record<
  CfpDecisionTemplateKey,
  { label: string; statusMatch: "accepted" | "rejected" | "waitlisted"; defaultSubject: (title: string) => string }
> = {
  cfp_accepted: {
    label: "Accepted Speakers",
    statusMatch: "accepted",
    defaultSubject: (title) => `Congratulations! Your Talk Was Accepted for ${title}`,
  },
  cfp_waitlisted: {
    label: "Waitlisted Speakers",
    statusMatch: "waitlisted",
    defaultSubject: (title) => `Waitlist Update: Your Proposal for ${title}`,
  },
  cfp_rejected: {
    label: "Not Selected Speakers",
    statusMatch: "rejected",
    defaultSubject: (title) => `Update on Your Proposal for ${title}`,
  },
};

interface CfpBulkEmailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  event: FirestoreEvent;
  submissions: CfpJoinedSubmission[];
  preselectedIds?: string[];
  onDispatched: () => void;
}

export function CfpBulkEmailDialog({
  open,
  onOpenChange,
  event,
  submissions,
  preselectedIds,
  onDispatched,
}: CfpBulkEmailDialogProps) {
  const [templateKey, setTemplateKey] = useState<CfpDecisionTemplateKey>("cfp_accepted");
  const [skipAlreadySent, setSkipAlreadySent] = useState<boolean>(true);
  const [subject, setSubject] = useState<string>(TEMPLATE_META.cfp_accepted.defaultSubject(event.title));
  const [isPending, startTransition] = useTransition();

  const meta = TEMPLATE_META[templateKey];

  const eligible = useMemo(() => {
    const preSet = preselectedIds?.length ? new Set(preselectedIds) : null;
    return submissions.filter((s) => {
      if (preSet && !preSet.has(s.id)) return false;
      if (s.status !== meta.statusMatch) return false;
      if (skipAlreadySent && s.notification_status === "sent") return false;
      return Boolean(s.identity?.speaker_email);
    });
  }, [submissions, preselectedIds, meta.statusMatch, skipAlreadySent]);

  const handleTemplateChange = (val: string) => {
    const key = val as CfpDecisionTemplateKey;
    setTemplateKey(key);
    setSubject(TEMPLATE_META[key].defaultSubject(event.title));
  };

  const handleDispatch = () => {
    if (!eligible.length) {
      toast.error("No eligible speakers to notify.");
      return;
    }
    startTransition(async () => {
      const res = await dispatchCfpBulkEmailsAction(event.id, {
        submissionIds: eligible.map((s) => s.id),
        templateKey,
        subject: subject.trim() || meta.defaultSubject(event.title),
      });
      if (!res.success) {
        toast.error(res.error || "Failed to dispatch bulk emails.");
        return;
      }
      toast.success(`Queued ${res.sentCount ?? eligible.length} decision email(s) via n8n.`);
      onDispatched();
      onOpenChange(false);
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Mail className="size-4 text-primary" />
            Bulk Dispatch CFP Decision Emails
          </DialogTitle>
          <DialogDescription>
            Send templated decision emails via the GDG Jakarta n8n email pipeline. Templates can be customized in the
            Email Templates tab.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label>Decision Audience &amp; Template</Label>
            <Select value={templateKey} onValueChange={handleTemplateChange}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cfp_accepted">Accepted Speakers (cfp_accepted)</SelectItem>
                <SelectItem value="cfp_waitlisted">Waitlisted Speakers (cfp_waitlisted)</SelectItem>
                <SelectItem value="cfp_rejected">Not Selected Speakers (cfp_rejected)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cfp-bulk-subject">Email Subject</Label>
            <Input
              id="cfp-bulk-subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Email subject line"
            />
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id="cfp-skip-sent"
              checked={skipAlreadySent}
              onCheckedChange={(v) => setSkipAlreadySent(Boolean(v))}
            />
            <Label htmlFor="cfp-skip-sent" className="cursor-pointer text-sm">
              Skip speakers who already received a decision email
            </Label>
          </div>

          <div className="rounded-lg border border-border/60 bg-muted/30 p-3">
            <div className="flex items-center justify-between text-xs font-medium">
              <span>Recipients Ready</span>
              <Badge variant="secondary">{eligible.length} speaker(s)</Badge>
            </div>
            {eligible.length > 0 ? (
              <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto text-xs text-muted-foreground">
                {eligible.slice(0, 12).map((s) => (
                  <li key={s.id} className="truncate">
                    <span className="font-medium text-foreground">{s.identity?.speaker_name}</span> (
                    {s.identity?.speaker_email}) — {s.title}
                  </li>
                ))}
                {eligible.length > 12 && <li className="italic">...and {eligible.length - 12} more speaker(s)</li>}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-muted-foreground">
                No {meta.statusMatch} proposals match the current filter.
              </p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            Cancel
          </Button>
          <Button onClick={handleDispatch} disabled={isPending || eligible.length === 0}>
            {isPending ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <Send className="mr-1.5 size-4" />}
            Send {eligible.length} Email{eligible.length === 1 ? "" : "s"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
