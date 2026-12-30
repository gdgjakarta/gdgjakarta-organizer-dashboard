"use client";

import type React from "react";
import { useRef, useState } from "react";

import {
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  FileSearch,
  Lock,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatFirestoreDate } from "@/lib/date-utils";
import type { TicketTransferStatus } from "@/lib/firestore/types";
import type { TicketTransferVerificationData } from "@/server/ticket-transfer-actions";

interface TicketTransferVerifyViewProps {
  verification: TicketTransferVerificationData;
}

type VerificationVerdict =
  | { state: "match"; fileName: string; sha256: string }
  | { state: "mismatch"; fileName: string; sha256: string };

function maskPartyName(rawName?: string): string {
  if (!rawName) return "—";
  const parts = rawName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "—";
  return parts
    .map((part) => {
      if (part.length <= 2) return `${part[0] ?? ""}*`;
      return `${part.slice(0, 2)}${"*".repeat(Math.min(4, part.length - 2))}`;
    })
    .join(" ");
}

async function computeFileSha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function getValidityBadgeLabel(status: TicketTransferStatus): string {
  switch (status) {
    case "completed":
      return "Valid & Completed";
    case "pending_approval":
      return "Pending Organizer Approval";
    case "awaiting_receiver":
      return "Awaiting Recipient Signature";
    case "rejected":
      return "Rejected";
    case "cancelled":
      return "Cancelled";
    case "expired":
      return "Expired";
    default:
      return status;
  }
}

export function TicketTransferVerifyView({ verification: doc }: TicketTransferVerifyViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isHashing, setIsHashing] = useState(false);
  const [verdict, setVerdict] = useState<VerificationVerdict | null>(null);

  const isCompleted = doc.status === "completed";

  const copyText = (value: string, label: string) => {
    void navigator.clipboard.writeText(value);
    toast.success(`${label} copied!`);
  };

  const inspectLocalFile = async (file: File) => {
    if (!doc.pdf_sha256) {
      toast.error("No SHA-256 digest is recorded for this transfer yet.");
      return;
    }
    setIsHashing(true);
    try {
      const hex = await computeFileSha256Hex(file);
      if (hex.toLowerCase() === doc.pdf_sha256.toLowerCase()) {
        setVerdict({ state: "match", fileName: file.name, sha256: hex });
      } else {
        setVerdict({ state: "mismatch", fileName: file.name, sha256: hex });
      }
    } catch {
      toast.error("Failed to compute SHA-256 hash for this file.");
    } finally {
      setIsHashing(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Official Verification Header Banner */}
      <Card className="overflow-hidden border-border">
        <div className="bg-primary px-4 py-5 text-primary-foreground sm:px-6 sm:py-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="h-auto max-w-full whitespace-normal bg-primary-foreground/15 py-0.5 text-left text-primary-foreground leading-snug hover:bg-primary-foreground/20 border-primary-foreground/25 text-[11px] gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  Verified by Google Developer Group (GDG) Jakarta
                </Badge>
                <Badge className="h-auto max-w-full whitespace-normal bg-emerald-500/20 py-0.5 text-emerald-100 hover:bg-emerald-500/25 border-emerald-300/30 text-[11px]">
                  {getValidityBadgeLabel(doc.status)}
                </Badge>
                {doc.ecert_status && (
                  <Badge className="h-auto max-w-full whitespace-normal bg-primary-foreground/15 py-0.5 text-primary-foreground border-primary-foreground/25 text-[11px]">
                    {doc.ecert_status === "signed_p12" || doc.ecert_status === "signed"
                      ? "X.509 PKCS#7 Certified"
                      : "SHA-256 Tamper-Evident"}
                  </Badge>
                )}
              </div>
              <h1 className="break-words text-xl font-bold tracking-tight sm:text-2xl">
                Ticket Transfer Acknowledgement
              </h1>
              <p className="break-words text-xs text-primary-foreground/85">
                {doc.event_title} • Document <span className="font-mono">{doc.document_number}</span>
              </p>
            </div>

            {doc.pdf_url && (
              <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                <Button asChild size="sm" variant="secondary" className="font-semibold text-xs gap-1.5">
                  <a href={doc.pdf_url} target="_blank" rel="noopener noreferrer">
                    <Download className="h-3.5 w-3.5" />
                    Download Signed PDF
                  </a>
                </Button>
              </div>
            )}
          </div>
        </div>

        <CardContent className="p-4 space-y-6 sm:p-6">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* Document & Transfer Summary */}
            <div className="min-w-0 space-y-3">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <FileCheck2 className="h-4 w-4 shrink-0 text-primary" />
                Transfer &amp; Signatory Summary
              </h2>
              <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="shrink-0 text-muted-foreground">Document Number</span>
                  <span className="min-w-0 break-all font-mono font-medium text-foreground">{doc.document_number}</span>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="shrink-0 text-muted-foreground">Document Validity</span>
                  <span className="font-medium text-foreground">
                    {isCompleted ? "Authentic & Completed" : getValidityBadgeLabel(doc.status)}
                  </span>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="shrink-0 text-muted-foreground">Event</span>
                  <span className="min-w-0 break-words font-medium sm:text-right text-foreground">
                    {doc.event_title}
                  </span>
                </div>
                {doc.ticket_name && (
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="shrink-0 text-muted-foreground">Ticket Tier</span>
                    <span className="min-w-0 break-words font-medium sm:text-right text-foreground">
                      {doc.ticket_name}
                    </span>
                  </div>
                )}
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="shrink-0 text-muted-foreground">Original Holder (Giver)</span>
                  <span className="font-medium text-foreground">{maskPartyName(doc.giver_name)}</span>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="shrink-0 text-muted-foreground">New Holder (Recipient)</span>
                  <span className="font-medium text-foreground">{maskPartyName(doc.receiver_name)}</span>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-border/50 border-t pt-2">
                  <span className="shrink-0 text-muted-foreground">Giver Signed</span>
                  <span className="font-medium text-foreground">
                    {formatFirestoreDate(doc.giver_signed_at, "dd MMM yyyy, HH:mm", "—")}
                  </span>
                </div>
                {doc.receiver_signed_at && (
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="shrink-0 text-muted-foreground">Recipient Signed</span>
                    <span className="font-medium text-foreground">
                      {formatFirestoreDate(doc.receiver_signed_at, "dd MMM yyyy, HH:mm", "—")}
                    </span>
                  </div>
                )}
                {doc.approved_at && (
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="shrink-0 text-muted-foreground">Organizer Approved</span>
                    <span className="font-medium text-foreground">
                      {formatFirestoreDate(doc.approved_at, "dd MMM yyyy, HH:mm", "—")}
                    </span>
                  </div>
                )}
                {doc.completed_at && (
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="shrink-0 text-muted-foreground">Completed</span>
                    <span className="font-medium text-foreground">
                      {formatFirestoreDate(doc.completed_at, "dd MMM yyyy, HH:mm", "—")}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Cryptographic E-Certificate & Hash Details */}
            <div className="min-w-0 space-y-3">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <Lock className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                E-Certificate &amp; Cryptographic Digest
              </h2>
              <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="shrink-0 text-muted-foreground">E-Cert Status</span>
                  <span className="font-medium text-foreground capitalize">
                    {doc.ecert_status ? doc.ecert_status.replaceAll("_", " ") : "SHA-256 Sealed"}
                  </span>
                </div>
                {doc.ecert_subject_cn && (
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="shrink-0 text-muted-foreground">Certificate Subject CN</span>
                    <span className="min-w-0 break-words font-medium sm:text-right text-foreground">
                      {doc.ecert_subject_cn}
                    </span>
                  </div>
                )}
                {doc.ecert_serial && (
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="shrink-0 text-muted-foreground">Certificate Serial</span>
                    <span className="max-w-full min-w-0 font-mono text-[11px] sm:text-right text-foreground truncate sm:max-w-[200px]">
                      {doc.ecert_serial}
                    </span>
                  </div>
                )}

                {doc.pdf_sha256 ? (
                  <div className="pt-1 border-t border-border space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-muted-foreground">Signed PDF SHA-256</span>
                      <button
                        type="button"
                        onClick={() => copyText(doc.pdf_sha256 || "", "Signed PDF SHA-256")}
                        className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline cursor-pointer"
                      >
                        <Copy className="h-3 w-3" />
                        Copy
                      </button>
                    </div>
                    <code className="block break-all rounded bg-background p-1.5 font-mono text-[10px] border border-border">
                      {doc.pdf_sha256}
                    </code>
                  </div>
                ) : (
                  <p className="text-muted-foreground text-xs leading-relaxed">
                    Signed PDF cryptographic digest will appear here once the transfer is completed.
                  </p>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Client-Side File Integrity Checker */}
      {doc.pdf_sha256 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileSearch className="h-4 w-4 text-primary" />
              Local File Tamper Checker (Browser-Only)
            </CardTitle>
            <CardDescription className="text-xs">
              Drop your downloaded Ticket Transfer Acknowledgement PDF below to verify bit-for-bit integrity against our
              recorded SHA-256 digest. Hashing happens locally in your browser — your file is never uploaded.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void inspectLocalFile(f);
              }}
            />

            <button
              type="button"
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void inspectLocalFile(f);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                isDragging
                  ? "border-primary bg-primary/5"
                  : "border-border bg-muted/20 hover:border-primary/50 hover:bg-muted/30"
              }`}
            >
              <UploadCloud className="h-7 w-7 text-primary mb-2" />
              <p className="text-xs font-semibold text-foreground">
                {isHashing ? "Computing SHA-256 digest locally..." : "Drop signed PDF here or click to verify"}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Instant Web Crypto SHA-256 verification</p>
            </button>

            {verdict && (
              <div
                className={`rounded-lg border p-4 text-xs ${
                  verdict.state === "match"
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200"
                    : "border-destructive/40 bg-destructive/10 text-destructive"
                }`}
              >
                <div className="flex items-start gap-3">
                  {verdict.state === "match" ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
                  ) : (
                    <ShieldAlert className="h-5 w-5 shrink-0 text-destructive mt-0.5" />
                  )}
                  <div className="space-y-1 min-w-0">
                    <p className="break-words font-bold text-sm">
                      {verdict.state === "match"
                        ? "Authentic — Exact Bit-for-Bit Match"
                        : "Mismatch — File Differs from Signed Record"}
                    </p>
                    <p className="break-words opacity-90">
                      {verdict.state === "match"
                        ? `"${verdict.fileName}" matches the exact cryptographic SHA-256 hash recorded by GDG Jakarta.`
                        : `"${verdict.fileName}" has a different SHA-256 hash and may have been modified after signing.`}
                    </p>
                    <code className="block break-all rounded bg-background/70 px-2 py-1 font-mono text-[10px]">
                      Computed SHA-256: {verdict.sha256}
                    </code>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
