"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  Award,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  Send,
  Square,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { CertificatePreviewConfirmDialog } from "@/components/events/certificate-preview-confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { buildCertificateVerifyUrl } from "@/lib/events/certificate-utils";
import type { EventCertificateRecord, FirestoreEvent } from "@/lib/firestore/types";
import type { VolunteerJoinedApplication, VolunteerRoleOption } from "@/lib/volunteers/types";
import { resolveVolunteerEffectiveRole } from "@/lib/volunteers/validation";
import {
  generateVolunteerCertificateAction,
  getEventCertificatesAction,
  previewOrganizerCertificateAction,
  sendVolunteerAppreciationEmailAction,
} from "@/server/certificate-actions";

interface VolunteerAppreciationPanelProps {
  event: FirestoreEvent;
  roles: VolunteerRoleOption[];
  applications: VolunteerJoinedApplication[];
}

export function VolunteerAppreciationPanel({ event, roles, applications }: VolunteerAppreciationPanelProps) {
  const [certsByAppId, setCertsByAppId] = useState<Record<string, EventCertificateRecord>>({});
  const [nameOverrides, setNameOverrides] = useState<Record<string, string>>({});
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [busyAppId, setBusyAppId] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<{
    app: VolunteerJoinedApplication;
    forceRegenerate: boolean;
  } | null>(null);

  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number; currentName: string }>({
    done: 0,
    total: 0,
    currentName: "",
  });
  const [bulkFailedIds, setBulkFailedIds] = useState<string[]>([]);
  const stopRequestedRef = useRef(false);

  const approvedVolunteers = useMemo(() => applications.filter((app) => app.status === "approved"), [applications]);

  const loadVolunteerCerts = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await getEventCertificatesAction(event.id);
      if (res.success && res.certificates) {
        const map: Record<string, EventCertificateRecord> = {};
        for (const cert of res.certificates) {
          if (cert.certificate_type === "volunteer" && cert.volunteer_application_id && cert.status === "active") {
            map[cert.volunteer_application_id] = cert;
          }
        }
        setCertsByAppId(map);
      }
    } finally {
      setIsLoading(false);
    }
  }, [event.id]);

  useEffect(() => {
    void loadVolunteerCerts();
  }, [loadVolunteerCerts]);

  const volunteerCertEnabled = Boolean(event.certificate_config?.volunteer?.enabled);

  const filteredVolunteers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return approvedVolunteers;
    return approvedVolunteers.filter((v) => {
      const name = (nameOverrides[v.id] ?? v.applicant_name ?? "").toLowerCase();
      const email = (v.applicant_email || "").toLowerCase();
      const role = resolveVolunteerEffectiveRole(v, roles).roleName.toLowerCase();
      return name.includes(q) || email.includes(q) || role.includes(q);
    });
  }, [approvedVolunteers, searchQuery, nameOverrides, roles]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    setSelectedIds(new Set(approvedVolunteers.map((v) => v.id)));
  };

  const selectUnsent = () => {
    setSelectedIds(
      new Set(approvedVolunteers.filter((v) => certsByAppId[v.id]?.email_status !== "sent").map((v) => v.id)),
    );
  };

  const handleGenerateSingle = async (
    app: VolunteerJoinedApplication,
    forceRegenerate = false,
    confirmedName?: string,
  ): Promise<boolean> => {
    setBusyAppId(app.id);
    try {
      const effectiveName = confirmedName ?? nameOverrides[app.id];
      if (confirmedName !== undefined) {
        setNameOverrides((prev) => ({ ...prev, [app.id]: confirmedName }));
      }
      const res = await generateVolunteerCertificateAction(event.id, app.id, {
        recipientNameOverride: effectiveName,
        forceRegenerate,
      });
      if (!res.success || !res.certificate) {
        toast.error(res.error || "Failed to generate volunteer certificate.");
        return false;
      }
      setCertsByAppId((prev) => ({ ...prev, [app.id]: res.certificate! }));
      toast.success(`Certificate ready for ${res.certificate.recipient_name}`);
      return true;
    } finally {
      setBusyAppId(null);
    }
  };

  const handleLoadVolunteerPreview = useCallback(
    async (name: string) => {
      if (!previewTarget) return { success: false, error: "No volunteer selected." };
      return await previewOrganizerCertificateAction({
        eventId: event.id,
        type: "volunteer",
        targetId: previewTarget.app.id,
        recipientName: name,
      });
    },
    [event.id, previewTarget],
  );

  const handleSendSingle = async (app: VolunteerJoinedApplication) => {
    setBusyAppId(app.id);
    try {
      const res = await sendVolunteerAppreciationEmailAction(event.id, app.id, {
        recipientNameOverride: nameOverrides[app.id],
      });
      if (res.certificate) {
        setCertsByAppId((prev) => ({ ...prev, [app.id]: res.certificate! }));
      }
      if (!res.success) {
        toast.error(res.error || `Failed to email ${app.applicant_name}`);
        return;
      }
      toast.success(`Thank-you email + certificate sent to ${app.applicant_email}`);
    } finally {
      setBusyAppId(null);
    }
  };

  const handleRunBulkSend = async (targetIds?: string[]) => {
    const ids = (targetIds ?? Array.from(selectedIds)).filter((id) => approvedVolunteers.some((v) => v.id === id));
    if (ids.length === 0) {
      toast.error("Select at least one approved volunteer.");
      return;
    }

    stopRequestedRef.current = false;
    setBulkRunning(true);
    setBulkFailedIds([]);
    setBulkProgress({ done: 0, total: ids.length, currentName: "" });

    let successCount = 0;
    const failed: string[] = [];

    for (let i = 0; i < ids.length; i += 1) {
      if (stopRequestedRef.current) break;
      const id = ids[i];
      const volunteer = approvedVolunteers.find((v) => v.id === id);
      if (!volunteer) continue;

      const currentName = nameOverrides[id] || volunteer.applicant_name;
      setBulkProgress({ done: i, total: ids.length, currentName });

      const res = await sendVolunteerAppreciationEmailAction(event.id, id, {
        recipientNameOverride: nameOverrides[id],
      });

      if (res.certificate) {
        setCertsByAppId((prev) => ({ ...prev, [id]: res.certificate! }));
      }

      if (res.success) {
        successCount += 1;
      } else {
        failed.push(id);
      }

      setBulkProgress({ done: i + 1, total: ids.length, currentName });
    }

    setBulkFailedIds(failed);
    setBulkRunning(false);

    if (stopRequestedRef.current) {
      toast.info(`Stopped bulk dispatch (${successCount} sent, ${failed.length} failed).`);
    } else if (failed.length === 0) {
      toast.success(`Sent ${successCount} Volunteer Appreciation email(s) with PDF certificates!`);
    } else {
      toast.warning(`Sent ${successCount} email(s), ${failed.length} failed.`);
    }
  };

  const handleCopyVerifyLink = async (token: string) => {
    try {
      await navigator.clipboard.writeText(buildCertificateVerifyUrl(token));
      toast.success("Verification link copied!");
    } catch {
      toast.error("Failed to copy link.");
    }
  };

  return (
    <Card className="border-border/60">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Award className="size-4 text-primary" />
            Volunteer Appreciation &amp; Certificates
          </CardTitle>
          <CardDescription className="text-xs">
            Generate official Certificates of Appreciation for approved volunteers and dispatch thank-you emails via
            n8n.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadVolunteerCerts()}
            disabled={isLoading || bulkRunning}
          >
            <RefreshCw className={`mr-1.5 size-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button
            size="sm"
            disabled={bulkRunning || selectedIds.size === 0 || !volunteerCertEnabled}
            onClick={() => void handleRunBulkSend()}
          >
            {bulkRunning ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <Send className="mr-1.5 size-3.5" />}
            Send Thank-You + Cert ({selectedIds.size})
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {!volunteerCertEnabled && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
            <span>
              Volunteer Appreciation Certificate is currently disabled. Enable and configure it in the{" "}
              <a href="#certificates" className="font-semibold underline">
                Certificates tab
              </a>
              .
            </span>
          </div>
        )}

        {bulkRunning && (
          <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="min-w-0 break-words font-medium">
                Sending {bulkProgress.done}/{bulkProgress.total}: {bulkProgress.currentName}
              </span>
              <Button
                size="sm"
                variant="destructive"
                className="h-7 shrink-0 px-2 text-xs"
                onClick={() => {
                  stopRequestedRef.current = true;
                }}
              >
                <Square className="mr-1 size-3" />
                Stop
              </Button>
            </div>
            <Progress value={bulkProgress.total > 0 ? (bulkProgress.done / bulkProgress.total) * 100 : 0} />
          </div>
        )}

        {bulkFailedIds.length > 0 && !bulkRunning && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
            <span className="min-w-0">{bulkFailedIds.length} volunteer email(s) failed to send.</span>
            <Button
              size="sm"
              variant="outline"
              className="h-7 shrink-0 text-xs"
              onClick={() => void handleRunBulkSend(bulkFailedIds)}
            >
              Retry Failed
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted-foreground" />
            <Input
              className="h-8 pl-8 text-xs"
              placeholder="Search approved volunteers or roles..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={selectAll}>
              Select All ({approvedVolunteers.length})
            </Button>
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={selectUnsent}>
              Select Unsent
            </Button>
            {selectedIds.size > 0 && (
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setSelectedIds(new Set())}>
                Clear
              </Button>
            )}
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-2 py-2" aria-busy="true">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : filteredVolunteers.length === 0 ? (
          <div className="rounded-lg border border-dashed p-8 text-center text-xs text-muted-foreground">
            {approvedVolunteers.length === 0
              ? "No approved volunteers yet. Approve volunteers in the Curation tab first."
              : "No approved volunteers match your search."}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10" />
                  <TableHead>Volunteer Name (on Certificate)</TableHead>
                  <TableHead>Assigned Role</TableHead>
                  <TableHead>Certificate</TableHead>
                  <TableHead>Email Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredVolunteers.map((vol) => {
                  const cert = certsByAppId[vol.id];
                  const isBusy = busyAppId === vol.id;
                  const effectiveRole = resolveVolunteerEffectiveRole(vol, roles).roleName;
                  const displayVal = nameOverrides[vol.id] ?? cert?.recipient_name ?? vol.applicant_name ?? "";
                  return (
                    <TableRow key={vol.id}>
                      <TableCell>
                        <Checkbox
                          checked={selectedIds.has(vol.id)}
                          onCheckedChange={() => toggleSelect(vol.id)}
                          disabled={bulkRunning}
                          aria-label={`Select ${vol.applicant_name}`}
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          className="h-8 min-w-[180px] text-xs"
                          value={displayVal}
                          onChange={(e) => setNameOverrides((prev) => ({ ...prev, [vol.id]: e.target.value }))}
                          disabled={bulkRunning}
                        />
                        <div className="mt-1 text-[11px] text-muted-foreground">{vol.applicant_email}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[11px]">
                          {effectiveRole}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {cert ? (
                          <div className="flex items-center gap-1">
                            <Button variant="ghost" size="icon" className="size-7" asChild title="Download PDF">
                              <a href={cert.pdf_url} target="_blank" rel="noopener noreferrer">
                                <Download className="size-3.5" />
                              </a>
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              onClick={() => void handleCopyVerifyLink(cert.token)}
                              title="Copy verification URL"
                            >
                              <Copy className="size-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              asChild
                              title="Open verification page"
                            >
                              <a href={buildCertificateVerifyUrl(cert.token)} target="_blank" rel="noopener noreferrer">
                                <ExternalLink className="size-3.5" />
                              </a>
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">Not generated</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {cert?.email_status === "sent" ? (
                          <Badge variant="default" className="gap-1 bg-emerald-600 text-xs">
                            <CheckCircle2 className="size-3" />
                            Sent
                          </Badge>
                        ) : cert?.email_status === "failed" ? (
                          <Badge variant="destructive" className="gap-1 text-xs" title={cert.email_error || undefined}>
                            <XCircle className="size-3" />
                            Failed
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="text-xs">
                            Not sent
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs"
                            disabled={isBusy || bulkRunning || !volunteerCertEnabled}
                            onClick={() => setPreviewTarget({ app: vol, forceRegenerate: Boolean(cert) })}
                          >
                            {isBusy && <Loader2 className="mr-1 size-3 animate-spin" />}
                            {cert ? "Regenerate" : "Generate"}
                          </Button>
                          <Button
                            size="sm"
                            className="h-7 text-xs"
                            disabled={isBusy || bulkRunning || !volunteerCertEnabled}
                            onClick={() => void handleSendSingle(vol)}
                          >
                            <Mail className="mr-1 size-3" />
                            {cert?.email_status === "sent" ? "Resend" : "Send"}
                          </Button>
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

      <CertificatePreviewConfirmDialog
        open={Boolean(previewTarget)}
        onOpenChange={(open) => {
          if (!open) setPreviewTarget(null);
        }}
        title={
          previewTarget?.forceRegenerate
            ? "Preview & Regenerate Volunteer Certificate"
            : "Preview & Generate Volunteer Certificate"
        }
        description="Verify how the volunteer's name fits on the certificate before generating the signed PDF. You can adjust the name below and update the preview."
        initialName={
          previewTarget
            ? (nameOverrides[previewTarget.app.id] ??
              certsByAppId[previewTarget.app.id]?.recipient_name ??
              previewTarget.app.applicant_name ??
              "Volunteer")
            : ""
        }
        confirmLabel={previewTarget?.forceRegenerate ? "Confirm & Regenerate" : "Confirm & Generate"}
        footerHint="Confirming will generate and save the final signed PDF certificate."
        onLoadPreview={handleLoadVolunteerPreview}
        onConfirm={async (finalName) => {
          if (!previewTarget) return false;
          return await handleGenerateSingle(previewTarget.app, previewTarget.forceRegenerate, finalName);
        }}
      />
    </Card>
  );
}
