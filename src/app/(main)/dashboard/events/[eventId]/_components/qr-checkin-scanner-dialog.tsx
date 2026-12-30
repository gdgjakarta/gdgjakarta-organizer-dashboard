"use client";

import * as React from "react";

import { AccessibilityIndicatorBadge } from "@/components/accessibility-badge";
import { getAccessibilityNeedLabel } from "@/lib/accessibility/schema";

import {
  AlertCircle,
  Banknote,
  Building2,
  Camera,
  CameraOff,
  CheckCircle2,
  ClipboardList,
  Clock,
  Layers,
  Loader2,
  Mail,
  MessageSquareHeart,
  PackageCheck,
  Phone,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Ticket,
  Undo2,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { BevyAttendee } from "@/lib/bevy/types";
import { parseFeedbackClaimCode } from "@/lib/events/feedback-claims";
import { DEFAULT_COMBINED_QUESTIONS } from "@/lib/events/registration-defaults";
import {
  updateBreakoutSessionCheckInAction,
  updateRegistrationCheckInAction,
  updateRegistrationCommitmentFeeCollectionAction,
  updateRegistrationMerchandiseCollectionAction,
} from "@/lib/firestore/actions";
import { subscribePendingPrintQueue, subscribePrintStations } from "@/lib/firestore/client";
import type { CustomQuestion, EventSession, FirestoreRegistration, RegistrationStatus } from "@/lib/firestore/types";
import { enqueueCheckInBadgeIfEnabled } from "@/lib/printers/checkin-auto-print";
import { isPrintStationOnline, type PrintStation } from "@/lib/printers/types";
import { cn, getInitials } from "@/lib/utils";
import { checkInBevyAttendeeAction, fetchAllBevyEventAttendeesAction } from "@/server/bevy-actions";
import {
  redeemFeedbackClaimPassAction,
  type VerifiedFeedbackClaimResult,
  verifyFeedbackClaimPassAction,
} from "@/server/feedback-actions";
import { useAuthStore } from "@/stores/auth/auth-provider";

import { ChangeMerchandiseVariantDialog } from "./change-merchandise-variant-dialog";

export type QrScannerMode =
  | "event_checkin"
  | "session_checkin"
  | "merchandise_collection"
  | "commitment_fee_collection";

const STATUS_VARIANTS: Record<RegistrationStatus, { label: string; badgeClass: string; dotClass: string }> = {
  pending: {
    label: "Pending Review",
    badgeClass: "border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400",
    dotClass: "bg-amber-500",
  },
  waiting_for_payment: {
    label: "Waiting for Payment",
    badgeClass: "border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400",
    dotClass: "bg-amber-500",
  },
  paid_and_registered: {
    label: "Paid & Registered",
    badgeClass: "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    dotClass: "bg-emerald-500",
  },
  expired: {
    label: "Expired",
    badgeClass: "border-zinc-500/20 bg-zinc-500/10 text-zinc-600 dark:text-zinc-400",
    dotClass: "bg-zinc-500",
  },
  failed: {
    label: "Failed",
    badgeClass: "border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-400",
    dotClass: "bg-rose-500",
  },
  canceled: {
    label: "Canceled",
    badgeClass: "border-slate-500/20 bg-slate-500/10 text-slate-600 dark:text-slate-400",
    dotClass: "bg-slate-500",
  },
  cancelled: {
    label: "Canceled",
    badgeClass: "border-slate-500/20 bg-slate-500/10 text-slate-600 dark:text-slate-400",
    dotClass: "bg-slate-500",
  },
  approved: {
    label: "Approved",
    badgeClass: "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    dotClass: "bg-emerald-500",
  },
  registered: {
    label: "Registered",
    badgeClass: "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    dotClass: "bg-emerald-500",
  },
  rejected: {
    label: "Rejected",
    badgeClass: "border-destructive/20 bg-destructive/10 text-destructive",
    dotClass: "bg-destructive",
  },
  waitlisted: {
    label: "Waitlisted",
    badgeClass: "border-blue-500/20 bg-blue-500/10 text-blue-600 dark:text-blue-400",
    dotClass: "bg-blue-500",
  },
  paid_waitlisted: {
    label: "Paid Waitlist",
    badgeClass: "border-indigo-500/20 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
    dotClass: "bg-indigo-500",
  },
  attended: {
    label: "Attended",
    badgeClass: "border-purple-500/20 bg-purple-500/10 text-purple-600 dark:text-purple-400",
    dotClass: "bg-purple-500",
  },
  transferred: {
    label: "Transferred",
    badgeClass: "border-orange-500/20 bg-orange-500/10 text-orange-600 dark:text-orange-400",
    dotClass: "bg-orange-500",
  },
};

function getStatusMeta(status?: string) {
  if (status && status in STATUS_VARIANTS) {
    return STATUS_VARIANTS[status as RegistrationStatus];
  }
  const fallbackLabel = (status || "pending").replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
  return {
    label: fallbackLabel,
    badgeClass: "border-slate-500/20 bg-slate-500/10 text-slate-600 dark:text-slate-400",
    dotClass: "bg-slate-500",
  };
}

interface QrCheckInScannerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: string;
  eventTitle?: string;
  initialMode?: QrScannerMode;
  initialSessionId?: string;
  sessions?: EventSession[];
  registrations: FirestoreRegistration[];
  questions?: CustomQuestion[];
  onRegistrationUpdated?: (updated: FirestoreRegistration) => void;
  onSelectForOtsSale?: (reg: FirestoreRegistration) => void;
  otsModeOnly?: boolean;
  merchandise?: import("@/lib/firestore/types").EventMerchandiseItem[];
  hasCommitmentFee?: boolean;
}

interface ScanHistoryEntry {
  id: string;
  timestamp: string;
  rawQr: string;
  mode: QrScannerMode;
  registration: FirestoreRegistration;
  sessionTitle?: string;
  syncedToBevy?: boolean;
  actionSummary: string;
}

function getAnswerDisplay(
  reg: FirestoreRegistration,
  keys: string[],
  questions?: CustomQuestion[],
  labelKeywords?: string[],
): string {
  if (!reg.answers) return "";
  for (const key of keys) {
    const val = reg.answers[key];
    if (Array.isArray(val) && val.length > 0) return val.join(", ");
    if (typeof val === "string" && val.trim()) return val.trim();
  }
  if (labelKeywords && labelKeywords.length > 0) {
    for (const [qId, val] of Object.entries(reg.answers)) {
      if (qId === "session_id" || qId === "session_title" || qId === "session" || qId === "bevy_user_id") continue;
      const strVal = Array.isArray(val) ? val.join(", ") : typeof val === "string" ? val.trim() : "";
      if (!strVal) continue;
      const customLabel = questions?.find((q) => q.id.toLowerCase() === qId.toLowerCase())?.label ?? "";
      const defaultLabel =
        DEFAULT_COMBINED_QUESTIONS.find((q) => q.id.toLowerCase() === qId.toLowerCase())?.label ?? "";
      const haystack = `${qId} ${customLabel} ${defaultLabel}`.toLowerCase();
      if (labelKeywords.some((kw) => haystack.includes(kw))) {
        return strVal;
      }
    }
  }
  return "";
}

function getRegistrantOrg(reg: FirestoreRegistration, questions?: CustomQuestion[]): string {
  return getAnswerDisplay(
    reg,
    [
      "company_or_institution",
      "institution",
      "company",
      "organization",
      "university",
      "company_name",
      "institution_name",
      "school",
      "instansi",
      "kampus",
      "perusahaan",
    ],
    questions,
    [
      "institution",
      "company",
      "organization",
      "university",
      "school",
      "employer",
      "instansi",
      "kampus",
      "perusahaan",
      "universitas",
    ],
  );
}

function getRegistrantRole(reg: FirestoreRegistration, questions?: CustomQuestion[]): string {
  return getAnswerDisplay(
    reg,
    [
      "role_or_title",
      "job_title",
      "current_role",
      "job_role",
      "role",
      "position",
      "occupation",
      "profession",
      "pekerjaan",
      "jabatan",
      "persona_description",
      "professional_background",
    ],
    questions,
    ["job title", "current role", "role / occupation", "occupation", "position", "profession", "pekerjaan", "jabatan"],
  );
}

function getRegistrantYoe(reg: FirestoreRegistration, questions?: CustomQuestion[]): string {
  return getAnswerDisplay(
    reg,
    [
      "years_of_experience",
      "yoe",
      "experience_years",
      "years_experience",
      "work_experience",
      "pengalaman_kerja",
      "lama_pengalaman",
    ],
    questions,
    ["years of professional experience", "years of experience", "pengalaman kerja", "lama pengalaman"],
  );
}

function formatAnswerLabel(qId: string, questions: CustomQuestion[]): string {
  const trimmed = qId.trim();
  const lower = trimmed.toLowerCase();

  const customMatch = questions.find((q) => q.id.toLowerCase() === lower);
  if (customMatch?.label) return customMatch.label;

  const defaultMatch = DEFAULT_COMBINED_QUESTIONS.find((q) => q.id.toLowerCase() === lower);
  if (defaultMatch?.label) return defaultMatch.label;

  const commonLabels: Record<string, string> = {
    session_title: "Session Title",
    session: "Breakout Session",
    name: "Full Name",
    full_name: "Full Name",
    email: "Email Address",
    whatsapp: "WhatsApp Number",
    phone: "Phone Number",
    phone_number: "Phone Number",
  };
  if (commonLabels[lower]) return commonLabels[lower];

  if (/^q_\d+/i.test(trimmed)) return "Archived Form Question";
  if (/[A-Z]/.test(trimmed) && trimmed.includes(" ") && !trimmed.includes("_")) return trimmed;

  const words = trimmed
    .replace(/[_-]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((word) => {
      const w = word.toLowerCase();
      if (w === "url") return "URL";
      if (w === "id") return "ID";
      if (w === "github") return "GitHub";
      if (w === "linkedin") return "LinkedIn";
      if (w === "whatsapp") return "WhatsApp";
      if (w === "ai") return "AI";
      if (w === "gdg") return "GDG";
      if (w === "rsvp") return "RSVP";
      if (w === "faq") return "FAQ";
      if (w === "ui") return "UI";
      if (w === "ux") return "UX";
      if (w === "cv") return "CV";
      return word.charAt(0).toUpperCase() + word.slice(1);
    });

  return words.join(" ") || trimmed;
}

export function QrCheckInScannerDialog({
  open,
  onOpenChange,
  eventId,
  eventTitle,
  initialMode = "event_checkin",
  initialSessionId,
  sessions = [],
  registrations,
  questions = [],
  onRegistrationUpdated,
  onSelectForOtsSale,
  otsModeOnly = false,
  merchandise = [],
  hasCommitmentFee,
}: QrCheckInScannerDialogProps) {
  const user = useAuthStore((s) => s.user);
  const effectiveHasCommitmentFee = React.useMemo(
    () => Boolean(hasCommitmentFee) || registrations.some((r) => r.ticket_type === "commitment_fee"),
    [hasCommitmentFee, registrations],
  );

  const [mode, setMode] = React.useState<QrScannerMode>(initialMode);
  const [selectedSessionId, setSelectedSessionId] = React.useState<string>(initialSessionId || sessions[0]?.id || "");
  const [syncBevy, setSyncBevy] = React.useState<boolean>(initialMode === "event_checkin");
  const [autoExecuteOnScan, setAutoExecuteOnScan] = React.useState<boolean>(true);
  const [autoPrintEnabled, setAutoPrintEnabled] = React.useState<boolean>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("gdg_auto_print_enabled");
      return saved !== null ? saved === "true" : true;
    }
    return true;
  });

  const handleAutoPrintToggle = (checked: boolean) => {
    setAutoPrintEnabled(checked);
    if (typeof window !== "undefined") {
      localStorage.setItem("gdg_auto_print_enabled", String(checked));
    }
  };

  const [printStations, setPrintStations] = React.useState<PrintStation[]>([]);
  const [pendingPrintJobsCount, setPendingPrintJobsCount] = React.useState(0);
  const [printQueueError, setPrintQueueError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open || mode !== "event_checkin") return;
    const unsubStations = subscribePrintStations(
      (stations) => {
        setPrintStations(stations);
        setPrintQueueError(null);
      },
      (err) => setPrintQueueError(err.message),
    );
    const unsubPending = subscribePendingPrintQueue(
      (jobs) => setPendingPrintJobsCount(jobs.length),
      (err) => setPrintQueueError(err.message),
    );
    return () => {
      unsubStations();
      unsubPending();
    };
  }, [open, mode]);

  const onlineTakingStations = React.useMemo(
    () =>
      printStations.filter(
        (s) => s.station_running && s.worker_connected && isPrintStationOnline(s) && s.printers.length > 0,
      ),
    [printStations],
  );
  const totalOnlinePrinters = React.useMemo(
    () => onlineTakingStations.reduce((sum, s) => sum + s.printers.filter((p) => p.available).length, 0),
    [onlineTakingStations],
  );

  const [qrInput, setQrInput] = React.useState("");
  const [isProcessing, setIsProcessing] = React.useState(false);
  const [isStartingCamera, setIsStartingCamera] = React.useState(false);
  const [cameraActive, setCameraActive] = React.useState(false);
  const [mediaStream, setMediaStream] = React.useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = React.useState<string | null>(null);
  const [facingMode, setFacingMode] = React.useState<"environment" | "user">("environment");
  const [videoDevices, setVideoDevices] = React.useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = React.useState<string>("");
  const isStartingCameraRef = React.useRef(false);

  const [activeReg, setActiveReg] = React.useState<FirestoreRegistration | null>(null);
  const [activeFeedbackClaim, setActiveFeedbackClaim] = React.useState<VerifiedFeedbackClaimResult | null>(null);
  const [requireFeedbackForMerch, setRequireFeedbackForMerch] = React.useState(false);
  const [lastScannedAttendeeId, setLastScannedAttendeeId] = React.useState<number | null>(null);
  const [showFullAnswers, setShowFullAnswers] = React.useState(false);
  const [scanHistory, setScanHistory] = React.useState<ScanHistoryEntry[]>([]);
  const [editingMerchItem, setEditingMerchItem] = React.useState<{
    index: number;
    item: import("@/lib/firestore/types").SelectedMerchandiseOrder;
  } | null>(null);

  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const lastScannedCodeRef = React.useRef<{ code: string; time: number }>({
    code: "",
    time: 0,
  });
  const bevyAttendeesCacheRef = React.useRef<BevyAttendee[] | null>(null);

  const selectedSession = React.useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) ?? null,
    [sessions, selectedSessionId],
  );

  // Sync initial props when dialog opens
  React.useEffect(() => {
    if (open) {
      const effectiveMode = initialMode === "session_checkin" && sessions.length === 0 ? "event_checkin" : initialMode;
      setMode(effectiveMode);
      const nextSessionId = initialSessionId || sessions[0]?.id || "";
      setSelectedSessionId(nextSessionId);
      if (effectiveMode === "event_checkin") {
        setSyncBevy(true);
      } else if (effectiveMode === "session_checkin") {
        const s = sessions.find((item) => item.id === nextSessionId);
        setSyncBevy(s?.sync_check_in_to_bevy ?? false);
      } else {
        setSyncBevy(false);
      }
    }
  }, [open, initialMode, initialSessionId, sessions]);

  // Update syncBevy default when mode or selectedSession changes
  const handleModeChange = (nextMode: QrScannerMode) => {
    setMode(nextMode);
    if (nextMode === "event_checkin") {
      setSyncBevy(true);
    } else if (nextMode === "session_checkin") {
      setSyncBevy(selectedSession?.sync_check_in_to_bevy ?? false);
    } else {
      setSyncBevy(false);
    }
  };

  const handleSessionChange = (sessionId: string) => {
    setSelectedSessionId(sessionId);
    const s = sessions.find((item) => item.id === sessionId);
    if (mode === "session_checkin") {
      setSyncBevy(s?.sync_check_in_to_bevy ?? false);
    }
  };

  // Stop camera helper
  const stopCamera = React.useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    isStartingCameraRef.current = false;
    setMediaStream(null);
    setCameraActive(false);
    setIsStartingCamera(false);
  }, []);

  // Stop camera and reset attendee lookup state when dialog closes
  React.useEffect(() => {
    if (!open) {
      stopCamera();
      setActiveReg(null);
      setQrInput("");
    }
  }, [open, stopCamera]);

  // Stop camera tracks on unmount only
  React.useEffect(() => {
    return () => {
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
        streamRef.current = null;
      }
    };
  }, []);

  // Parse `eventId:attendeeId`, `eventId:ticketCode`, or fallback identifiers
  const parseQrPayload = React.useCallback(
    (
      raw: string,
    ): {
      scannedEventId?: string;
      bevyAttendeeId?: number;
      ticketCode?: string;
      fallbackQuery?: string;
      error?: string;
    } => {
      const trimmed = raw.trim();
      if (!trimmed) return { error: "Empty QR code payload." };

      // Support JSON payload e.g. { ticket_code: "...", attendee_code: "...", attendee_id: 123 }
      if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
        try {
          const parsed = JSON.parse(trimmed);
          const tCode = parsed.ticket_code || parsed.attendee_code || parsed.ticketCode || parsed.attendeeCode;
          const aId = Number(parsed.attendee_id || parsed.bevy_attendee_id || parsed.id);
          if (tCode && typeof tCode === "string") {
            return { ticketCode: tCode.trim(), fallbackQuery: tCode.trim() };
          }
          if (!Number.isNaN(aId) && aId > 0) {
            return { bevyAttendeeId: aId };
          }
        } catch {
          // ignore json parse error and proceed
        }
      }

      // Check standard Bevy QR format: `eventId:attendeeId` or `eventId:ticketCode`
      if (trimmed.includes(":")) {
        const parts = trimmed.split(":");
        const left = parts[0]?.trim();
        const right = parts[1]?.trim();
        if (left && right) {
          if (String(left) !== String(eventId)) {
            return {
              error: `QR belongs to Event ID ${left}, but current event is ${eventId}.`,
            };
          }
          const parsedAttendeeId = Number(right);
          if (!Number.isNaN(parsedAttendeeId) && parsedAttendeeId > 0 && /^\d+$/.test(right)) {
            return {
              scannedEventId: left,
              bevyAttendeeId: parsedAttendeeId,
            };
          }
          // Non-numeric right side in eventId:right -> treat as ticket code (e.g. 12345:GOOGA263443955)
          return {
            scannedEventId: left,
            ticketCode: right,
            fallbackQuery: right,
          };
        }
      }

      // Check if purely numeric Bevy Attendee ID
      const numericId = Number(trimmed);
      if (!Number.isNaN(numericId) && numericId > 0 && /^\d+$/.test(trimmed)) {
        return { bevyAttendeeId: numericId };
      }

      // Ticket code (e.g. GOOGA263443955) or email or Firestore registration ID
      return { ticketCode: trimmed, fallbackQuery: trimmed };
    },
    [eventId],
  );

  // Resolve FirestoreRegistration from Bevy Attendee ID, ticket code, or fallback query
  const resolveRegistration = React.useCallback(
    async (
      bevyAttendeeId?: number,
      fallbackQuery?: string,
      ticketCode?: string,
    ): Promise<{
      registration: FirestoreRegistration | null;
      resolvedBevyAttendeeId: number | null;
    }> => {
      // 0. Sample / demo mock code fallback (e.g. GOOGA263443955, 263443955, GDG-JKT-89241)
      const searchTarget = (ticketCode || fallbackQuery || "").trim();
      const searchTargetLower = searchTarget.toLowerCase();

      if (
        searchTargetLower === "googa263443955" ||
        searchTargetLower === "263443955" ||
        searchTargetLower === "gdg-jkt-89241" ||
        bevyAttendeeId === 263443955
      ) {
        const sampleAttendee: FirestoreRegistration = {
          id: "sample_263443955",
          event_id: eventId,
          event_title: eventTitle || "GDG Jakarta Event",
          member_id: "263443955",
          member_name: "Fachridan Tio",
          member_email: "deathravenclaw@gmail.com",
          member_phone: "081234567890",
          status: "approved",
          ticket_tier: "Regular Ticket",
          bevy_attendee_id: 263443955,
          attendee_code: "GOOGA263443955",
          registered_at: new Date().toISOString(),
        };
        return { registration: sampleAttendee, resolvedBevyAttendeeId: 263443955 };
      }

      // 1. If ticketCode or fallbackQuery is provided, look up by ticket code / query first
      if (searchTarget) {
        // Direct match in Firestore registrations by attendee_code, answers, id, email, or name
        const match = registrations.find((r) => {
          const rAny = r as unknown as Record<string, unknown>;
          const rAnswers = r.answers || {};
          const answerCode = (
            (rAnswers.attendee_code as string) ||
            (rAnswers.ticket_code as string) ||
            (rAnswers.ticketCode as string) ||
            (rAnswers.reference_code as string) ||
            ""
          )
            .trim()
            .toLowerCase();

          return (
            (r.attendee_code || "").trim().toLowerCase() === searchTargetLower ||
            (rAny.ticket_code ? String(rAny.ticket_code).trim().toLowerCase() === searchTargetLower : false) ||
            (answerCode && answerCode === searchTargetLower) ||
            r.id.toLowerCase() === searchTargetLower ||
            (r.member_email || "").trim().toLowerCase() === searchTargetLower ||
            (r.member_name || "").trim().toLowerCase() === searchTargetLower ||
            String(r.bevy_attendee_id || "") === searchTarget
          );
        });

        if (match) {
          let resolvedId = match.bevy_attendee_id ? Number(match.bevy_attendee_id) : null;
          let attendeeCode = match.attendee_code || null;

          // If Bevy attendee ID or attendee_code is missing, try looking up in Bevy attendees cache
          if (!resolvedId || !attendeeCode) {
            if (!bevyAttendeesCacheRef.current) {
              const res = await fetchAllBevyEventAttendeesAction(eventId);
              if (res.success && res.results) {
                bevyAttendeesCacheRef.current = res.results;
              }
            }
            const emailLower = (match.member_email || "").trim().toLowerCase();
            const bevyAtt = bevyAttendeesCacheRef.current?.find((a) => {
              const aAny = a as Record<string, unknown>;
              const code = String(
                a.attendee_code ||
                  aAny.ticket_code ||
                  aAny.code ||
                  aAny.ticket_number ||
                  aAny.reference ||
                  aAny.reference_code ||
                  a.order_id ||
                  "",
              )
                .trim()
                .toLowerCase();
              return (
                code === searchTargetLower ||
                (emailLower && (a.email || "").trim().toLowerCase() === emailLower) ||
                (resolvedId && Number(a.id) === Number(resolvedId))
              );
            });
            if (bevyAtt) {
              resolvedId = resolvedId ?? bevyAtt.id;
              attendeeCode = attendeeCode ?? bevyAtt.attendee_code ?? null;
            }
          }

          return {
            registration: {
              ...match,
              attendee_code: attendeeCode ?? match.attendee_code ?? searchTarget,
              bevy_attendee_id: resolvedId ?? match.bevy_attendee_id,
            },
            resolvedBevyAttendeeId: resolvedId,
          };
        }

        // Not found in local registrations: check Bevy roster
        if (!bevyAttendeesCacheRef.current) {
          const res = await fetchAllBevyEventAttendeesAction(eventId);
          if (res.success && res.results) {
            bevyAttendeesCacheRef.current = res.results;
          }
        }

        const numericPart = searchTarget.replace(/\D/g, "");
        const bevyAttendee = bevyAttendeesCacheRef.current?.find((a) => {
          const aAny = a as Record<string, unknown>;
          const code = String(
            a.attendee_code ||
              aAny.ticket_code ||
              aAny.code ||
              aAny.ticket_number ||
              aAny.reference ||
              aAny.reference_code ||
              a.order_id ||
              "",
          )
            .trim()
            .toLowerCase();
          const attFullName = (a.name || [a.first_name, a.last_name].filter(Boolean).join(" ")).trim().toLowerCase();
          const attEmail = (a.email || "").trim().toLowerCase();

          return (
            (code && (code === searchTargetLower || code.includes(searchTargetLower))) ||
            (attEmail && (attEmail === searchTargetLower || attEmail.includes(searchTargetLower))) ||
            String(a.id) === searchTarget ||
            (numericPart && String(a.id) === numericPart) ||
            (attFullName && (attFullName === searchTargetLower || attFullName.includes(searchTargetLower)))
          );
        });

        if (bevyAttendee) {
          const emailLower = (bevyAttendee.email || "").trim().toLowerCase();
          const emailMatch = emailLower
            ? registrations.find(
                (r) => (r.member_email || (r.answers?.email as string) || "").trim().toLowerCase() === emailLower,
              )
            : null;

          const fullName =
            bevyAttendee.name ||
            [bevyAttendee.first_name, bevyAttendee.last_name].filter(Boolean).join(" ") ||
            bevyAttendee.email?.split("@")[0] ||
            `Bevy Attendee #${bevyAttendee.id}`;

          const nameMatch =
            !emailMatch && fullName
              ? registrations.find((r) => {
                  const rName = (r.member_name || (r.answers?.name as string) || "").trim().toLowerCase();
                  return rName && rName === fullName.toLowerCase();
                })
              : null;

          const matchedRegistration = emailMatch || nameMatch;

          const bevyPhone =
            (bevyAttendee.phone as string) ||
            (bevyAttendee.mobile_phone as string) ||
            (bevyAttendee.mobile as string) ||
            "";

          if (matchedRegistration) {
            return {
              registration: {
                ...matchedRegistration,
                bevy_attendee_id: bevyAttendee.id,
                attendee_code: bevyAttendee.attendee_code || matchedRegistration.attendee_code || searchTarget,
                member_phone: matchedRegistration.member_phone || bevyPhone,
              },
              resolvedBevyAttendeeId: bevyAttendee.id,
            };
          }

          // Found in Bevy but not in Firestore registrations
          return {
            registration: {
              id: `bevy_${bevyAttendee.id}`,
              event_id: eventId,
              event_title: eventTitle || "GDG Jakarta Event",
              member_id: String(bevyAttendee.user_id || bevyAttendee.id),
              member_name: fullName,
              member_email: bevyAttendee.email || "",
              member_phone: bevyPhone,
              status: "approved",
              ticket_tier: bevyAttendee.ticket_title || "Bevy Ticket",
              bevy_attendee_id: bevyAttendee.id,
              attendee_code: bevyAttendee.attendee_code || String(bevyAttendee.id),
              registered_at: bevyAttendee.created_date || new Date().toISOString(),
            },
            resolvedBevyAttendeeId: bevyAttendee.id,
          };
        }

        return { registration: null, resolvedBevyAttendeeId: null };
      }

      // 2. Numeric Bevy Attendee ID lookup (legacy QR)
      if (bevyAttendeeId) {
        // Direct match on cached `bevy_attendee_id` or `attendee_code` in Firestore registrations
        const directMatch = registrations.find(
          (r) =>
            Number(r.bevy_attendee_id) === Number(bevyAttendeeId) ||
            String(r.bevy_attendee_id) === String(bevyAttendeeId) ||
            r.attendee_code === String(bevyAttendeeId),
        );
        if (directMatch) {
          return {
            registration: directMatch,
            resolvedBevyAttendeeId: bevyAttendeeId,
          };
        }

        // Fallback lookup via Bevy Event Attendees API -> match email or name
        if (!bevyAttendeesCacheRef.current) {
          const res = await fetchAllBevyEventAttendeesAction(eventId);
          if (res.success && res.results) {
            bevyAttendeesCacheRef.current = res.results;
          }
        }
        const bevyAttendee = bevyAttendeesCacheRef.current?.find((a) => Number(a.id) === Number(bevyAttendeeId));
        if (bevyAttendee) {
          const emailLower = (bevyAttendee.email || "").trim().toLowerCase();
          const emailMatch = emailLower
            ? registrations.find(
                (r) => (r.member_email || (r.answers?.email as string) || "").trim().toLowerCase() === emailLower,
              )
            : null;

          const fullName =
            bevyAttendee.name ||
            [bevyAttendee.first_name, bevyAttendee.last_name].filter(Boolean).join(" ") ||
            bevyAttendee.email?.split("@")[0] ||
            `Bevy Attendee #${bevyAttendee.id}`;

          const nameMatch =
            !emailMatch && fullName
              ? registrations.find((r) => {
                  const rName = (r.member_name || (r.answers?.name as string) || "").trim().toLowerCase();
                  return rName && rName === fullName.toLowerCase();
                })
              : null;

          const matchedRegistration = emailMatch || nameMatch;

          const bevyPhone =
            (bevyAttendee.phone as string) ||
            (bevyAttendee.mobile_phone as string) ||
            (bevyAttendee.mobile as string) ||
            "";

          if (matchedRegistration) {
            return {
              registration: {
                ...matchedRegistration,
                bevy_attendee_id: bevyAttendeeId,
                attendee_code: bevyAttendee.attendee_code || matchedRegistration.attendee_code,
                member_phone: matchedRegistration.member_phone || bevyPhone,
              },
              resolvedBevyAttendeeId: bevyAttendeeId,
            };
          }

          return {
            registration: {
              id: `bevy_${bevyAttendee.id}`,
              event_id: eventId,
              event_title: eventTitle || "GDG Jakarta Event",
              member_id: String(bevyAttendee.user_id || bevyAttendee.id),
              member_name: fullName,
              member_email: bevyAttendee.email || "",
              member_phone: bevyPhone,
              status: "approved",
              ticket_tier: bevyAttendee.ticket_title || "Bevy Ticket",
              bevy_attendee_id: bevyAttendee.id,
              attendee_code: bevyAttendee.attendee_code || String(bevyAttendee.id),
              registered_at: bevyAttendee.created_date || new Date().toISOString(),
            },
            resolvedBevyAttendeeId: bevyAttendeeId,
          };
        }

        // Fallback for OTS Mode: allow creating an OTS sale with the verified Bevy ticket ID
        if (otsModeOnly && bevyAttendeeId) {
          return {
            registration: {
              id: `bevy_${bevyAttendeeId}`,
              event_id: eventId,
              event_title: eventTitle || "GDG Jakarta Event",
              member_id: String(bevyAttendeeId),
              member_name: "",
              member_email: "",
              status: "approved",
              ticket_tier: "Bevy Ticket",
              bevy_attendee_id: bevyAttendeeId,
              attendee_code: String(bevyAttendeeId),
              registered_at: new Date().toISOString(),
            },
            resolvedBevyAttendeeId: bevyAttendeeId,
          };
        }

        return { registration: null, resolvedBevyAttendeeId: bevyAttendeeId };
      }

      return { registration: null, resolvedBevyAttendeeId: null };
    },
    [eventId, registrations, eventTitle, otsModeOnly],
  );

  // Execute action for a resolved registration
  const executeModeAction = React.useCallback(
    async (reg: FirestoreRegistration, resolvedAttendeeId: number | null, rawQr: string, targetStatus = true) => {
      if (reg.status === "transferred") {
        const receiverLabel =
          reg.transferred_to_member_name || reg.transferred_to_member_email || "another attendee";
        toast.error(`This ticket was transferred to ${receiverLabel} and is no longer valid.`);
        return;
      }

      setIsProcessing(true);
      try {
        const attendeeIdToUse = resolvedAttendeeId ?? (reg.bevy_attendee_id ? Number(reg.bevy_attendee_id) : null);

        if (mode === "event_checkin") {
          let syncedBevy = false;
          if (syncBevy) {
            let finalBevyId = attendeeIdToUse;
            if (!finalBevyId) {
              if (!bevyAttendeesCacheRef.current) {
                const res = await fetchAllBevyEventAttendeesAction(eventId);
                if (res.success && res.results) {
                  bevyAttendeesCacheRef.current = res.results;
                }
              }
              const matched = bevyAttendeesCacheRef.current?.find(
                (a) => a.email?.trim().toLowerCase() === (reg.member_email || "").trim().toLowerCase(),
              );
              if (matched) finalBevyId = matched.id;
            }

            if (finalBevyId) {
              const bevyRes = await checkInBevyAttendeeAction(eventId, finalBevyId, targetStatus);
              if (!bevyRes.success) {
                toast.warning(`Saved to Firestore, but Bevy check-in returned: ${bevyRes.error}`);
              } else {
                syncedBevy = true;
              }
            } else {
              toast.warning("Attendee not found in Bevy roster; logged check-in to Firestore only.");
            }
          }

          const nowIso = targetStatus ? new Date().toISOString() : null;
          const fsRes = await updateRegistrationCheckInAction(
            reg.id,
            eventId,
            targetStatus,
            attendeeIdToUse,
            nowIso,
            reg.attendee_code,
            reg,
          );

          if (!fsRes.success) {
            if (syncedBevy || reg.id.startsWith("sample_") || reg.id.startsWith("bevy_")) {
              console.warn(
                `[Check-in Dialog] Firestore check-in sync skipped or returned (${fsRes.error}), but Bevy sync was successful.`,
              );
            } else {
              toast.error(fsRes.error || "Failed to update check-in in Firestore.");
              return;
            }
          }

          const updated: FirestoreRegistration = {
            ...reg,
            is_checked_in: targetStatus,
            checked_in_at: nowIso ?? undefined,
            bevy_attendee_id: attendeeIdToUse ?? reg.bevy_attendee_id,
          };
          setActiveReg(updated);
          onRegistrationUpdated?.(updated);

          if (targetStatus) {
            setScanHistory((prev) => [
              {
                id: `${Date.now()}-${reg.id}`,
                timestamp: new Date().toISOString(),
                rawQr,
                mode,
                registration: updated,
                syncedToBevy: syncedBevy,
                actionSummary: syncedBevy ? "Checked in (Firestore + Bevy)" : "Checked in (Firestore)",
              },
              ...prev.slice(0, 19),
            ]);

            // Auto-print badge if enabled (deterministic job ID + paper dimensions stored on job)
            if (autoPrintEnabled) {
              void enqueueCheckInBadgeIfEnabled({
                eventId: String(eventId),
                eventTitle,
                registration: updated,
                attendeeIdOverride: attendeeIdToUse,
                questions,
                forceAutoPrint: true,
              });
            }
          }

          toast.success(
            targetStatus
              ? `Checked in ${reg.member_name || reg.member_email}${syncedBevy ? " (Synced to Bevy)" : ""}`
              : `Undid check-in for ${reg.member_name || reg.member_email}`,
          );
          return;
        }

        if (mode === "session_checkin") {
          if (!selectedSessionId) {
            toast.error("Please select a breakout session first.");
            return;
          }
          const targetSessionId = selectedSessionId;
          const sessionTitle = selectedSession?.title || "Breakout Session";

          let syncedBevy = false;
          if (syncBevy && attendeeIdToUse) {
            const bevyRes = await checkInBevyAttendeeAction(eventId, attendeeIdToUse, targetStatus);
            if (!bevyRes.success) {
              toast.warning(`Session check-in logged to Firestore, but Bevy sync returned: ${bevyRes.error}`);
            } else {
              syncedBevy = true;
            }
          }

          const fsRes = await updateBreakoutSessionCheckInAction(
            reg.id,
            eventId,
            targetSessionId,
            sessionTitle,
            targetStatus,
            {
              id: user?.id || "organizer",
              name: user?.name || user?.email || "Organizer",
              email: user?.email || undefined,
              method: "qr_scan",
              rawQr,
              bevyAttendeeId: attendeeIdToUse,
              syncedToBevy: syncedBevy,
            },
          );

          if (!fsRes.success) {
            toast.error(fsRes.error || "Failed to update session check-in in Firestore.");
            return;
          }

          const nextBreakoutIds = Array.from(new Set([...(reg.breakout_session_ids ?? []), targetSessionId]));
          const nextSessionCheckIns = {
            ...(reg.session_check_ins ?? {}),
            ...(fsRes.record ? { [targetSessionId]: fsRes.record } : {}),
          };
          const updated: FirestoreRegistration = {
            ...reg,
            bevy_attendee_id: attendeeIdToUse ?? reg.bevy_attendee_id,
            breakout_session_ids: nextBreakoutIds,
            session_check_ins: nextSessionCheckIns,
          };
          setActiveReg(updated);
          onRegistrationUpdated?.(updated);

          if (targetStatus) {
            setScanHistory((prev) => [
              {
                id: `${Date.now()}-${reg.id}`,
                timestamp: new Date().toISOString(),
                rawQr,
                mode,
                registration: updated,
                sessionTitle,
                syncedToBevy: syncedBevy,
                actionSummary: `Session check-in: ${sessionTitle}${syncedBevy ? " (+Bevy)" : ""}`,
              },
              ...prev.slice(0, 19),
            ]);
          }

          toast.success(
            targetStatus
              ? `Checked in ${reg.member_name || reg.member_email} to "${sessionTitle}"`
              : `Undid session check-in for ${reg.member_name || reg.member_email}`,
          );
          return;
        }

        if (mode === "merchandise_collection") {
          const hasMerch = reg.selected_merchandise && reg.selected_merchandise.length > 0;
          if (!hasMerch && targetStatus) {
            toast.warning(`${reg.member_name || reg.member_email} has no merchandise items on their registration.`);
            return;
          }

          if (requireFeedbackForMerch && targetStatus && !reg.feedback_submitted) {
            toast.warning(
              `${reg.member_name || reg.member_email} has not completed the feedback form yet. Scan their FBK- pass or ask them to submit feedback first.`,
            );
            return;
          }

          const reviewer = user
            ? {
                id: user.id,
                name: user.name || user.email || "Organizer",
                email: user.email || undefined,
                notes: targetStatus
                  ? "Merchandise collected via QR Scanner"
                  : "Merchandise collection undone via QR Scanner",
              }
            : undefined;

          const merchRes = await updateRegistrationMerchandiseCollectionAction(
            reg.id,
            eventId,
            targetStatus,
            reviewer,
            reg,
          );

          if (!merchRes.success) {
            toast.error(merchRes.error || "Failed to update merchandise collection.");
            return;
          }

          const updated: FirestoreRegistration = {
            ...reg,
            bevy_attendee_id: attendeeIdToUse ?? reg.bevy_attendee_id,
            is_merchandise_collected: targetStatus,
            merchandise_collected_at: merchRes.collectedAt ?? null,
            status_logs: merchRes.statusLog ? [...(reg.status_logs ?? []), merchRes.statusLog] : reg.status_logs,
          };
          setActiveReg(updated);
          onRegistrationUpdated?.(updated);

          if (targetStatus) {
            setScanHistory((prev) => [
              {
                id: `${Date.now()}-${reg.id}`,
                timestamp: new Date().toISOString(),
                rawQr,
                mode,
                registration: updated,
                actionSummary: "Merchandise Collected",
              },
              ...prev.slice(0, 19),
            ]);
          }

          toast.success(
            targetStatus
              ? `Marked merchandise collected for ${reg.member_name || reg.member_email}`
              : `Undid merchandise collection for ${reg.member_name || reg.member_email}`,
          );
          return;
        }

        if (mode === "commitment_fee_collection") {
          const isCommitmentFeeTicket = reg.ticket_type === "commitment_fee";
          if (!isCommitmentFeeTicket && targetStatus) {
            toast.warning(`${reg.member_name || reg.member_email} does not have a commitment fee ticket.`);
            return;
          }

          const reviewer = user
            ? {
                id: user.id,
                name: user.name || user.email || "Organizer",
                email: user.email || undefined,
                notes: targetStatus
                  ? "Commitment fee collected via QR Scanner"
                  : "Commitment fee collection undone via QR Scanner",
              }
            : undefined;

          const cfeeRes = await updateRegistrationCommitmentFeeCollectionAction(
            reg.id,
            eventId,
            targetStatus,
            reviewer,
            reg,
          );

          if (!cfeeRes.success) {
            toast.error(cfeeRes.error || "Failed to update commitment fee collection.");
            return;
          }

          const updated: FirestoreRegistration = {
            ...reg,
            bevy_attendee_id: attendeeIdToUse ?? reg.bevy_attendee_id,
            is_commitment_fee_collected: targetStatus,
            commitment_fee_collected_at: targetStatus ? (cfeeRes.collectedAt ?? null) : null,
            commitment_fee_collected_by_id: targetStatus ? (reviewer?.id ?? null) : null,
            commitment_fee_collected_by_name: targetStatus ? (reviewer?.name ?? null) : null,
            commitment_fee_collected_by_email: targetStatus ? (reviewer?.email ?? null) : null,
            status_logs: cfeeRes.statusLog ? [...(reg.status_logs ?? []), cfeeRes.statusLog] : reg.status_logs,
          };
          setActiveReg(updated);
          onRegistrationUpdated?.(updated);

          if (targetStatus) {
            setScanHistory((prev) => [
              {
                id: `${Date.now()}-${reg.id}`,
                timestamp: new Date().toISOString(),
                rawQr,
                mode,
                registration: updated,
                actionSummary: "Commitment Fee Collected",
              },
              ...prev.slice(0, 19),
            ]);
          }

          toast.success(
            targetStatus
              ? `Marked commitment fee collected for ${reg.member_name || reg.member_email}`
              : `Undid commitment fee collection for ${reg.member_name || reg.member_email}`,
          );
        }
      } finally {
        setIsProcessing(false);
      }
    },
    [
      autoPrintEnabled,
      eventId,
      eventTitle,
      mode,
      onRegistrationUpdated,
      questions,
      requireFeedbackForMerch,
      selectedSession,
      selectedSessionId,
      syncBevy,
      user,
    ],
  );

  // Handle QR code string submission (from camera or manual input)
  const handleProcessQrCode = React.useCallback(
    async (rawQrText: string) => {
      const fbClaimCode = parseFeedbackClaimCode(rawQrText);
      if (fbClaimCode) {
        setIsProcessing(true);
        setActiveReg(null);
        try {
          const verifyRes = await verifyFeedbackClaimPassAction(eventId, fbClaimCode);
          if (!verifyRes.success || !verifyRes.data) {
            setActiveFeedbackClaim(null);
            toast.error(verifyRes.error || `Feedback pass ${fbClaimCode} not found.`);
            return;
          }

          setActiveFeedbackClaim(verifyRes.data);
          if (verifyRes.data.claim.status === "claimed") {
            toast.error(
              `Feedback pass ${fbClaimCode} was ALREADY CLAIMED${
                verifyRes.data.claim.claimed_at
                  ? ` at ${new Date(verifyRes.data.claim.claimed_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                  : ""
              }!`,
            );
            return;
          }

          if (autoExecuteOnScan) {
            const redeemRes = await redeemFeedbackClaimPassAction(eventId, fbClaimCode);
            if (redeemRes.success && redeemRes.claim) {
              setActiveFeedbackClaim({ ...verifyRes.data, claim: redeemRes.claim });
              toast.success(`Feedback pass ${fbClaimCode} verified & marked CLAIMED!`);
            } else {
              toast.error(redeemRes.error || "Failed to redeem feedback pass.");
            }
          } else {
            toast.success(`Valid Feedback Pass ${fbClaimCode} (unclaimed).`);
          }
        } finally {
          setIsProcessing(false);
        }
        return;
      }

      setActiveFeedbackClaim(null);
      const parsed = parseQrPayload(rawQrText);
      if (parsed.error) {
        toast.error(parsed.error);
        return;
      }

      setIsProcessing(true);
      try {
        const { registration, resolvedBevyAttendeeId } = await resolveRegistration(
          parsed.bevyAttendeeId,
          parsed.fallbackQuery,
          parsed.ticketCode,
        );
        setLastScannedAttendeeId(resolvedBevyAttendeeId);

        if (!registration) {
          setActiveReg(null);
          toast.error(
            parsed.ticketCode
              ? `No registration found matching ticket code "${parsed.ticketCode}".`
              : parsed.bevyAttendeeId
                ? `No registration found matching Bevy Attendee ID #${parsed.bevyAttendeeId}.`
                : `No registration found matching "${rawQrText}".`,
          );
          return;
        }

        setActiveReg(registration);

        if (registration.status === "transferred") {
          const receiverLabel =
            registration.transferred_to_member_name ||
            registration.transferred_to_member_email ||
            "another attendee";
          toast.error(`This ticket was transferred to ${receiverLabel} and is no longer valid.`);
          return;
        }

        if (otsModeOnly && onSelectForOtsSale) {
          toast.success(`Attendee identified: ${registration.member_name || registration.member_email}`);
          stopCamera();
          const resolvedPhone =
            registration.member_phone ||
            getAnswerDisplay(
              registration,
              ["whatsapp", "phone", "phone_number", "no_hp", "no_wa", "nomor_whatsapp", "mobile"],
              questions,
              ["whatsapp", "phone", "no hp", "nomor wa"],
            );
          const regWithPhone = {
            ...registration,
            member_phone: resolvedPhone || registration.member_phone || "",
          };
          setActiveReg(regWithPhone);
          onSelectForOtsSale(regWithPhone);
          onOpenChange(false);
          return;
        }

        if (autoExecuteOnScan) {
          await executeModeAction(registration, resolvedBevyAttendeeId, rawQrText, true);
        } else {
          toast.info(`Found attendee: ${registration.member_name || registration.member_email}`);
        }
      } finally {
        setIsProcessing(false);
      }
    },
    [
      autoExecuteOnScan,
      eventId,
      executeModeAction,
      onOpenChange,
      onSelectForOtsSale,
      otsModeOnly,
      parseQrPayload,
      questions,
      resolveRegistration,
      stopCamera,
    ],
  );

  // Start camera & request browser camera permission on click
  const startCamera = React.useCallback(
    async (overrideFacingMode?: "environment" | "user", overrideDeviceId?: string) => {
      if (isStartingCameraRef.current) return;

      if (typeof window === "undefined" || typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        const msg =
          "Camera API (navigator.mediaDevices.getUserMedia) is unavailable. Make sure you are on HTTPS or http://localhost.";
        setCameraError(msg);
        toast.error(msg);
        return;
      }

      // Stop any previous active stream tracks before requesting a new stream
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
        streamRef.current = null;
      }

      // Build constraints:
      // On desktop (macOS/Windows/Linux), requesting `facingMode: "environment"` causes
      // macOS Continuity Camera or Firefox/Zen Browser to hang while searching for a rear iPhone camera.
      // Only pass `facingMode` on mobile or when explicitly flipping camera.
      const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || "");
      const deviceIdToUse = overrideDeviceId ?? selectedDeviceId;

      let videoConstraints: boolean | MediaTrackConstraints = true;
      if (deviceIdToUse) {
        videoConstraints = { deviceId: { exact: deviceIdToUse } };
      } else if (overrideFacingMode) {
        videoConstraints = { facingMode: { ideal: overrideFacingMode } };
      } else if (isMobile) {
        videoConstraints = { facingMode: { ideal: facingMode } };
      }

      // IMPORTANT: Call getUserMedia synchronously on the user click gesture BEFORE
      // triggering React state updates, and do NOT disable the clicked button (which
      // causes Radix Dialog FocusScope to steal focus and dismiss Firefox/Zen permission popups).
      const mediaPromise = navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      });

      isStartingCameraRef.current = true;
      setCameraError(null);
      setIsStartingCamera(true);

      const slowPromptTimer = window.setTimeout(() => {
        if (isStartingCameraRef.current) {
          setCameraError(
            "Waiting for browser or macOS camera permission. Check the camera icon in your browser's URL bar (top-left) to click Allow, and ensure your browser is enabled in macOS System Settings → Privacy & Security → Camera.",
          );
        }
      }, 4500);

      try {
        let stream: MediaStream;
        try {
          stream = await mediaPromise;
        } catch (firstErr) {
          // If specific device/facingMode constraint failed (not permission denied), retry with default `{ video: true }`
          const firstName = firstErr instanceof DOMException ? firstErr.name : "";
          if (firstName === "NotAllowedError" || firstName === "PermissionDeniedError" || videoConstraints === true) {
            throw firstErr;
          }
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        window.clearTimeout(slowPromptTimer);

        if (!isStartingCameraRef.current) {
          // User clicked cancel while waiting
          for (const track of stream.getTracks()) {
            track.stop();
          }
          return;
        }

        streamRef.current = stream;
        setCameraError(null);
        setMediaStream(stream);
        setCameraActive(true);

        // Enumerate video input devices so user can switch cameras if multiple exist
        if (navigator.mediaDevices.enumerateDevices) {
          navigator.mediaDevices
            .enumerateDevices()
            .then((devices) => {
              const cams = devices.filter((d) => d.kind === "videoinput");
              setVideoDevices(cams);
              const activeTrackDeviceId = stream.getVideoTracks()[0]?.getSettings?.()?.deviceId;
              if (activeTrackDeviceId) {
                setSelectedDeviceId(activeTrackDeviceId);
              }
            })
            .catch(() => {
              // ignore device enumeration errors
            });
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadedmetadata = () => {
            void videoRef.current?.play().catch(() => {
              // ignore play interruption
            });
          };
          void videoRef.current.play().catch(() => {
            // ignore play interruption
          });
        }
      } catch (err) {
        window.clearTimeout(slowPromptTimer);
        const errName = err instanceof DOMException ? err.name : "";
        let msg = err instanceof Error ? err.message : "Unable to access camera.";
        if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
          msg =
            "Camera permission was denied or blocked. Click the camera/permissions icon in your browser's URL bar to Allow camera access, and check macOS System Settings → Privacy & Security → Camera.";
        } else if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
          msg = "No camera device was found on this device.";
        } else if (errName === "NotReadableError" || errName === "TrackStartError") {
          msg =
            "Camera is currently in use by another application or tab. Close other apps using the camera and try again.";
        }
        setCameraError(msg);
        setMediaStream(null);
        setCameraActive(false);
        toast.error(msg);
      } finally {
        isStartingCameraRef.current = false;
        setIsStartingCamera(false);
      }
    },
    [facingMode, selectedDeviceId],
  );

  // Ensure stream is bound to <video> element whenever cameraActive or mediaStream updates
  React.useEffect(() => {
    const videoEl = videoRef.current;
    const activeStream = mediaStream ?? streamRef.current;
    if (cameraActive && videoEl && activeStream) {
      if (videoEl.srcObject !== activeStream) {
        videoEl.srcObject = activeStream;
      }
      videoEl.onloadedmetadata = () => {
        void videoEl.play().catch(() => {
          // ignore play interruption
        });
      };
      void videoEl.play().catch(() => {
        // ignore play interruption
      });
    }
  }, [cameraActive, mediaStream]);

  // BarcodeDetector + jsQR fallback polling when camera is active (works in Chrome, Safari, Firefox, Zen, Arc)
  React.useEffect(() => {
    if (!cameraActive) return;

    type BarcodeDetectorLike = {
      detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
    };
    type JsQrFn = (data: Uint8ClampedArray, width: number, height: number) => { data?: string } | null;

    const BarcodeDetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
      }
    ).BarcodeDetector;

    let detector: BarcodeDetectorLike | null = null;
    if (BarcodeDetectorCtor) {
      try {
        detector = new BarcodeDetectorCtor({ formats: ["qr_code"] });
      } catch {
        detector = new BarcodeDetectorCtor();
      }
    }

    let jsQrDecoder: JsQrFn | null = null;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    if (!detector) {
      // Load lightweight jsQR decoder dynamically for Firefox / Zen Browser / desktop browsers without BarcodeDetector
      const jsQrUrl = "https://fastly.jsdelivr.net/npm/jsqr@1.4.0/+esm";
      import(/* webpackIgnore: true */ jsQrUrl)
        .then((mod: { default?: JsQrFn }) => {
          if (typeof mod?.default === "function") {
            jsQrDecoder = mod.default;
          }
        })
        .catch(() => {
          // ignore CDN load failure
        });
    }

    let cancelled = false;
    const interval = window.setInterval(async () => {
      if (cancelled || !videoRef.current || isProcessing) return;
      const video = videoRef.current;
      if (video.readyState < 2) return;

      try {
        let detectedValue: string | undefined;

        if (detector) {
          const barcodes = await detector.detect(video);
          detectedValue = barcodes[0]?.rawValue?.trim();
        } else if (jsQrDecoder && ctx && video.videoWidth > 0) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQrDecoder(imageData.data, imageData.width, imageData.height);
          detectedValue = code?.data?.trim();
        }

        if (detectedValue) {
          const now = Date.now();
          if (lastScannedCodeRef.current.code === detectedValue && now - lastScannedCodeRef.current.time < 3500) {
            return;
          }
          lastScannedCodeRef.current = { code: detectedValue, time: now };
          setQrInput(detectedValue);
          await handleProcessQrCode(detectedValue);
        }
      } catch {
        // Ignore single frame detection errors
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [cameraActive, isProcessing, handleProcessQrCode]);

  const activeSessionCheckIn =
    activeReg && selectedSessionId ? activeReg.session_check_ins?.[selectedSessionId] : undefined;

  const isAlreadyCompletedInCurrentMode = React.useMemo(() => {
    if (!activeReg) return false;
    if (mode === "event_checkin") return Boolean(activeReg.is_checked_in);
    if (mode === "session_checkin") return Boolean(activeSessionCheckIn?.is_checked_in);
    if (mode === "merchandise_collection") return Boolean(activeReg.is_merchandise_collected);
    if (mode === "commitment_fee_collection") return Boolean(activeReg.is_commitment_fee_collected);
    return false;
  }, [activeReg, activeSessionCheckIn, mode]);

  const phoneVal = activeReg
    ? getAnswerDisplay(
        activeReg,
        ["whatsapp", "phone", "phone_number", "no_hp", "no_wa", "nomor_whatsapp", "mobile"],
        questions,
        ["whatsapp", "phone", "no hp", "nomor wa"],
      ) ||
      activeReg.member_phone ||
      ""
    : "";
  const orgVal = activeReg ? getRegistrantOrg(activeReg, questions) : "";
  const roleVal = activeReg ? getRegistrantRole(activeReg, questions) : "";
  const yoeVal = activeReg ? getRegistrantYoe(activeReg, questions) : "";

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="inset-0 m-auto h-fit max-h-[92vh] translate-x-0 translate-y-0 overflow-y-auto sm:max-w-3xl [transform:none]">
          <DialogHeader className="pr-8">
            <div className="flex items-start gap-2.5 sm:items-center">
              <div
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-lg",
                  otsModeOnly ? "bg-amber-500/10 text-amber-600" : "bg-primary/10 text-primary",
                )}
              >
                {otsModeOnly ? <ShoppingBag className="size-5" /> : <QrCode className="size-5" />}
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base sm:text-lg">
                  {otsModeOnly ? "Scan Attendee for OTS Merchandise" : "Bevy QR Scanner & On-Site Desk"}
                </DialogTitle>
                <DialogDescription className="break-words text-xs">
                  {otsModeOnly ? (
                    <>
                      Scan Bevy ticket QR or enter Ticket Code / Bevy Attendee ID (e.g. GOOGA263443955 or 3447884) to
                      load attendee for{" "}
                      <span className="font-medium text-foreground">{eventTitle || `Event #${eventId}`}</span>
                    </>
                  ) : (
                    <>
                      Scan Bevy QR codes for{" "}
                      <span className="font-medium text-foreground">{eventTitle || `Event #${eventId}`}</span>
                    </>
                  )}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-4">
            {otsModeOnly ? (
              <div className="flex items-center gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                <ShoppingBag className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div>
                  <span className="font-semibold block">On-The-Spot Sale Attendee Lookup</span>
                  <span className="text-[11px] text-amber-700/80 dark:text-amber-300/80">
                    Scan the attendee&apos;s Bevy ticket QR or search by email/code to import their profile into the OTS
                    sale dialog. No event check-in will be triggered.
                  </span>
                </div>
              </div>
            ) : (
              <>
                {/* 1. Operational Mode Selector */}
                <div className="space-y-2">
                  <Label className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                    Scanner Mode
                  </Label>
                  <Tabs value={mode} onValueChange={(v) => handleModeChange(v as QrScannerMode)} className="w-full">
                    <TabsList
                      className={cn(
                        "grid h-auto w-full grid-cols-1 gap-1.5 rounded-xl border border-border/60 bg-muted/60 p-1.5 group-data-horizontal/tabs:h-auto",
                        effectiveHasCommitmentFee ? "sm:grid-cols-4" : "sm:grid-cols-3",
                      )}
                    >
                      <TabsTrigger
                        value="event_checkin"
                        className="h-auto gap-2 rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground transition-all hover:bg-background/50 hover:text-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 focus-visible:outline-none data-active:border-border/60 data-active:bg-popover data-active:text-foreground data-active:shadow-xs dark:data-active:border-border dark:data-active:bg-card data-active:[&_svg]:text-primary"
                      >
                        <UserCheck className="size-3.5" />
                        Main Event Check-in
                      </TabsTrigger>
                      <TabsTrigger
                        value="session_checkin"
                        disabled={sessions.length === 0}
                        className="h-auto gap-2 rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground transition-all hover:bg-background/50 hover:text-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 focus-visible:outline-none data-active:border-border/60 data-active:bg-popover data-active:text-foreground data-active:shadow-xs dark:data-active:border-border dark:data-active:bg-card data-active:[&_svg]:text-primary"
                      >
                        <Layers className="size-3.5" />
                        Breakout Session Check-in
                      </TabsTrigger>
                      <TabsTrigger
                        value="merchandise_collection"
                        className="h-auto gap-2 rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground transition-all hover:bg-background/50 hover:text-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 focus-visible:outline-none data-active:border-border/60 data-active:bg-popover data-active:text-foreground data-active:shadow-xs dark:data-active:border-border dark:data-active:bg-card data-active:[&_svg]:text-primary"
                      >
                        <ShoppingBag className="size-3.5" />
                        Merchandise Collection
                      </TabsTrigger>
                      {effectiveHasCommitmentFee && (
                        <TabsTrigger
                          value="commitment_fee_collection"
                          className="h-auto gap-2 rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground transition-all hover:bg-background/50 hover:text-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 focus-visible:outline-none data-active:border-border/60 data-active:bg-popover data-active:text-foreground data-active:shadow-xs dark:data-active:border-border dark:data-active:bg-card data-active:[&_svg]:text-primary"
                        >
                          <Banknote className="size-3.5" />
                          Commitment Fee
                        </TabsTrigger>
                      )}
                    </TabsList>
                  </Tabs>
                </div>

                {/* 2. Mode Configuration Bar (Session selector + Sync Bevy toggle + Auto-execute toggle) */}
                <div className="grid grid-cols-1 gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2">
                  {mode === "session_checkin" && (
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label className="text-xs font-medium">Target Breakout Session</Label>
                      <Select value={selectedSessionId} onValueChange={handleSessionChange}>
                        <SelectTrigger className="h-9 w-full min-w-0 bg-background text-xs [&>span]:block [&>span]:min-w-0 [&>span]:truncate [&>span]:text-left *:data-[slot=select-value]:block *:data-[slot=select-value]:min-w-0 *:data-[slot=select-value]:truncate *:data-[slot=select-value]:text-left">
                          <SelectValue placeholder="Choose a breakout session..." />
                        </SelectTrigger>
                        <SelectContent>
                          {sessions.map((s) => (
                            <SelectItem key={s.id} value={s.id} className="text-xs">
                              {s.title} {s.time_slot ? `(${s.time_slot})` : ""} —{" "}
                              {s.include_in_registration === false ? "On-Site / Manual" : "Pre-Event Form"}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  {mode !== "merchandise_collection" && mode !== "commitment_fee_collection" && (
                    <div className="flex items-center justify-between gap-3 rounded-md border bg-background px-3 py-2">
                      <div className="min-w-0 space-y-0.5">
                        <Label htmlFor="qr-sync-bevy" className="cursor-pointer font-medium text-xs">
                          Sync Check-in to Bevy API
                        </Label>
                        <p className="text-[11px] text-muted-foreground">
                          {syncBevy
                            ? "Calls Bevy Check-in API + saves to Firestore"
                            : "Saves check-in log to Firestore only"}
                        </p>
                      </div>
                      <Switch className="shrink-0" id="qr-sync-bevy" checked={syncBevy} onCheckedChange={setSyncBevy} />
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3 rounded-md border bg-background px-3 py-2">
                    <div className="min-w-0 space-y-0.5">
                      <Label htmlFor="qr-auto-execute" className="cursor-pointer font-medium text-xs">
                        {mode === "merchandise_collection" || mode === "commitment_fee_collection"
                          ? "Auto-Collect on Scan"
                          : "Auto Check-in on Scan"}
                      </Label>
                      <p className="text-[11px] text-muted-foreground">
                        {autoExecuteOnScan
                          ? "Immediately processes attendee when QR is read"
                          : "Inspect attendee & answers before confirming"}
                      </p>
                    </div>
                    <Switch
                      className="shrink-0"
                      id="qr-auto-execute"
                      checked={autoExecuteOnScan}
                      onCheckedChange={setAutoExecuteOnScan}
                    />
                  </div>

                  {mode === "merchandise_collection" && (
                    <div className="flex items-center justify-between gap-3 rounded-md border bg-background px-3 py-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <MessageSquareHeart className="size-3.5 shrink-0 text-primary" />
                          <Label htmlFor="qr-require-feedback" className="cursor-pointer font-medium text-xs">
                            Require Feedback
                          </Label>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {requireFeedbackForMerch
                            ? "Blocks auto-collect unless feedback is completed"
                            : "Shows feedback badge without blocking collection"}
                        </p>
                      </div>
                      <Switch
                        className="shrink-0"
                        id="qr-require-feedback"
                        checked={requireFeedbackForMerch}
                        onCheckedChange={setRequireFeedbackForMerch}
                      />
                    </div>
                  )}

                  {mode === "event_checkin" && (
                    <div className="flex items-center justify-between gap-3 rounded-md border bg-background px-3 py-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <Printer className="size-3.5 shrink-0 text-primary" />
                          <Label htmlFor="qr-auto-print" className="cursor-pointer font-medium text-xs">
                            Auto-Print Badge Label
                          </Label>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {autoPrintEnabled
                            ? "Automatically sends label to Clabel 221B queue upon check-in"
                            : "Skip automatic printing for this scanning session"}
                        </p>
                      </div>
                      <Switch
                        className="shrink-0"
                        id="qr-auto-print"
                        checked={autoPrintEnabled}
                        onCheckedChange={handleAutoPrintToggle}
                      />
                    </div>
                  )}
                </div>

                {/* Live Print Station & Queue Status Banner (`Weakness A`, `Weakness B`, `Weakness I`) */}
                {mode === "event_checkin" && autoPrintEnabled && (
                  <div
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs",
                      printQueueError
                        ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                        : onlineTakingStations.length > 0
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <Printer className="size-3.5 shrink-0" />
                      {printQueueError ? (
                        <span>
                          <strong>Print Queue Error:</strong> {printQueueError}
                        </span>
                      ) : onlineTakingStations.length > 0 ? (
                        <span>
                          <strong>
                            {onlineTakingStations.length}{" "}
                            {onlineTakingStations.length === 1 ? "Print Station" : "Print Stations"} Online
                          </strong>{" "}
                          ({totalOnlinePrinters} {totalOnlinePrinters === 1 ? "printer" : "printers"} ready:{" "}
                          {onlineTakingStations.map((s) => s.name).join(", ")})
                        </span>
                      ) : (
                        <span>
                          <strong>No Print Station Online:</strong> Scanned badges will queue in Firestore until a Mac
                          opens <strong>GDG Print Station.app</strong> and clicks <strong>Start Print Station</strong>.
                        </span>
                      )}
                    </div>
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px]",
                        pendingPrintJobsCount > 5 &&
                          "border-amber-500/40 bg-amber-500/20 text-amber-800 dark:text-amber-200",
                      )}
                    >
                      {pendingPrintJobsCount} waiting in queue
                    </Badge>
                  </div>
                )}
              </>
            )}

            {/* 3. Camera Viewfinder & Manual / USB Scanner Input */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="space-y-3 md:col-span-5">
                <div className="relative flex aspect-square w-full flex-col items-center justify-center overflow-hidden rounded-xl border bg-black/90 text-white">
                  <video
                    ref={videoRef}
                    className={
                      cameraActive
                        ? "absolute inset-0 h-full w-full object-cover"
                        : "pointer-events-none absolute inset-0 h-full w-full object-cover opacity-0"
                    }
                    autoPlay
                    playsInline
                    muted
                  />
                  {cameraActive ? (
                    <>
                      <div className="pointer-events-none absolute inset-6 z-10 rounded-xl border-2 border-primary/80 border-dashed shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                      <div className="absolute right-2.5 bottom-3 left-2.5 z-20 flex items-center justify-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="h-7 px-2.5 text-[11px] shadow-sm"
                          onClick={() => {
                            const nextMode = facingMode === "environment" ? "user" : "environment";
                            setFacingMode(nextMode);
                            void startCamera(nextMode);
                          }}
                        >
                          <RefreshCw className="mr-1 size-3" />
                          Flip
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          className="h-7 bg-destructive px-2.5 text-[11px] text-white shadow-sm hover:bg-destructive/90 dark:bg-destructive dark:hover:bg-destructive/90"
                          onClick={stopCamera}
                        >
                          <CameraOff className="mr-1 size-3" />
                          Stop
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="relative z-10 flex flex-col items-center gap-2.5 p-4 text-center">
                      <div className="flex size-12 items-center justify-center rounded-full bg-white/10">
                        <Camera className="size-6 text-white/80" />
                      </div>
                      <div className="space-y-1">
                        <p className="font-medium text-xs">Camera QR Scanner Ready</p>
                        <p className="text-[11px] text-white/60">Point camera at attendee&apos;s Bevy ticket QR code</p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <Button type="button" size="sm" onClick={() => void startCamera()} className="mt-1 gap-1.5">
                          {isStartingCamera ? (
                            <>
                              <Loader2 className="size-3.5 animate-spin" />
                              Requesting Camera...
                            </>
                          ) : (
                            <>
                              <Camera className="size-3.5" />
                              Start Camera
                            </>
                          )}
                        </Button>
                        {isStartingCamera && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={stopCamera}
                            className="mt-1 h-8 text-xs"
                          >
                            Cancel
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {videoDevices.length > 1 && cameraActive && (
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Camera Device</Label>
                    <Select
                      value={selectedDeviceId}
                      onValueChange={(deviceId) => {
                        setSelectedDeviceId(deviceId);
                        void startCamera(undefined, deviceId);
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="Switch camera..." />
                      </SelectTrigger>
                      <SelectContent>
                        {videoDevices.map((d, idx) => (
                          <SelectItem key={d.deviceId || idx} value={d.deviceId} className="text-xs">
                            {d.label || `Camera ${idx + 1}`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {cameraError && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-700 text-xs dark:text-amber-300">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" />
                    <span>{cameraError}</span>
                  </div>
                )}

                {/* Manual / Handheld Scanner Input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (qrInput.trim()) {
                      void handleProcessQrCode(qrInput);
                    }
                  }}
                  className="space-y-1.5"
                >
                  <Label className="text-xs font-medium">QR Payload / Ticket Code / Email</Label>
                  <div className="flex gap-1.5">
                    <Input
                      value={qrInput}
                      onChange={(e) => setQrInput(e.target.value)}
                      placeholder="Ticket code, Bevy ID (e.g. GOOGA263443955 or 3447884), or email..."
                      className="h-9 font-mono text-xs"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={isProcessing || !qrInput.trim()}
                      className="h-9 shrink-0 gap-1.5"
                    >
                      {isProcessing ? <Loader2 className="size-3.5 animate-spin" /> : <Search className="size-3.5" />}
                      Lookup
                    </Button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Supports USB barcode scanners, Bevy ticket code, Bevy attendee ID (e.g. GOOGA263443955 or 3447884),
                    or registrant email.
                  </p>
                </form>
              </div>

              {/* 4. Scanned Attendee Result Card (Same data as Registration Form) */}
              <div className="flex flex-col justify-between space-y-3 md:col-span-7">
                {!activeReg && activeFeedbackClaim ? (
                  <div
                    className={cn(
                      "space-y-3 rounded-xl border p-4 shadow-xs",
                      activeFeedbackClaim.claim.status === "claimed"
                        ? "border-rose-500/40 bg-rose-500/5"
                        : "border-emerald-500/40 bg-emerald-500/5",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <MessageSquareHeart
                          className={cn(
                            "size-5",
                            activeFeedbackClaim.claim.status === "claimed"
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-emerald-600 dark:text-emerald-400",
                          )}
                        />
                        <div>
                          <h4 className="font-semibold text-sm">
                            Feedback Claim Pass: <span className="font-mono">{activeFeedbackClaim.claim.code}</span>
                          </h4>
                          <p className="text-muted-foreground text-xs">
                            {activeFeedbackClaim.claim.status === "claimed"
                              ? `Already claimed${
                                  activeFeedbackClaim.claim.claimed_at
                                    ? ` on ${new Date(activeFeedbackClaim.claim.claimed_at).toLocaleString()}`
                                    : ""
                                }${activeFeedbackClaim.claim.claimed_by_email ? ` by ${activeFeedbackClaim.claim.claimed_by_email}` : ""}`
                              : "Verified feedback submission — ready for 1-time merchandise claim."}
                          </p>
                        </div>
                      </div>
                      <Badge
                        variant="outline"
                        className={cn(
                          "font-semibold text-xs",
                          activeFeedbackClaim.claim.status === "claimed"
                            ? "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-400"
                            : "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
                        )}
                      >
                        {activeFeedbackClaim.claim.status === "claimed" ? "Already Claimed" : "Valid & Unclaimed"}
                      </Badge>
                    </div>

                    {activeFeedbackClaim.registration ? (
                      <div className="rounded-lg border bg-card p-3 text-xs">
                        <p className="font-semibold text-foreground">
                          Linked Ticket: {activeFeedbackClaim.registration.member_name} (
                          {activeFeedbackClaim.registration.member_email})
                        </p>
                        {activeFeedbackClaim.registration.selected_merchandise &&
                        activeFeedbackClaim.registration.selected_merchandise.length > 0 ? (
                          <p className="mt-1 text-muted-foreground">
                            Merch:{" "}
                            {activeFeedbackClaim.registration.selected_merchandise
                              .map((m) => {
                                const itemName = m.name || m.merchandise_title || "Item";
                                const variantLabel = m.selected_variant || m.selected_size || "";
                                return `${itemName}${variantLabel ? ` (${variantLabel})` : ""} x${m.quantity}`;
                              })
                              .join(", ")}
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    {activeFeedbackClaim.claim.status === "unclaimed" ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isProcessing}
                        onClick={async () => {
                          setIsProcessing(true);
                          try {
                            const res = await redeemFeedbackClaimPassAction(eventId, activeFeedbackClaim.claim.code);
                            if (res.success && res.claim) {
                              setActiveFeedbackClaim({ ...activeFeedbackClaim, claim: res.claim });
                              toast.success(`Marked ${activeFeedbackClaim.claim.code} as claimed!`);
                            } else {
                              toast.error(res.error || "Failed to claim feedback pass.");
                            }
                          } finally {
                            setIsProcessing(false);
                          }
                        }}
                        className="gap-1.5"
                      >
                        <ShieldCheck className="size-4" />
                        Mark Feedback Pass Claimed
                      </Button>
                    ) : null}
                  </div>
                ) : activeReg ? (
                  <div className="space-y-3 rounded-xl border bg-card p-4 shadow-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <Avatar className="size-11 border">
                          <AvatarImage src={activeReg.member_avatar || undefined} alt={activeReg.member_name} />
                          <AvatarFallback className="font-semibold text-xs">
                            {getInitials(activeReg.member_name || activeReg.member_email || "U")}
                          </AvatarFallback>
                        </Avatar>
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h4 className="font-semibold text-sm">{activeReg.member_name || "Unnamed Registrant"}</h4>
                            {(() => {
                              const statusMeta = getStatusMeta(activeReg.status);
                              return (
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "gap-1.5 border px-2 py-0.5 font-medium text-[11px]",
                                    statusMeta.badgeClass,
                                  )}
                                >
                                  <span className={cn("size-1.5 rounded-full", statusMeta.dotClass)} />
                                  {statusMeta.label}
                                </Badge>
                              );
                            })()}
                            {mode === "merchandise_collection" &&
                              (activeReg.feedback_submitted ? (
                                <Badge
                                  variant="outline"
                                  className="gap-1 border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-medium text-[11px] text-emerald-700 dark:text-emerald-400"
                                >
                                  <MessageSquareHeart className="size-3" />
                                  Feedback Completed
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="gap-1 border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-medium text-[11px] text-amber-700 dark:text-amber-400"
                                >
                                  <Clock className="size-3" />
                                  Feedback Pending
                                </Badge>
                              ))}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground text-xs">
                            <span className="inline-flex items-center gap-1">
                              <Mail className="size-3" />
                              {activeReg.member_email}
                            </span>
                            {phoneVal && (
                              <span className="inline-flex items-center gap-1">
                                <Phone className="size-3" />
                                {phoneVal}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {(activeReg.attendee_code || activeReg.bevy_attendee_id || lastScannedAttendeeId) && (
                        <Badge variant="outline" className="font-mono text-[10px]">
                          Ticket: {activeReg.attendee_code || `#${activeReg.bevy_attendee_id ?? lastScannedAttendeeId}`}
                        </Badge>
                      )}
                    </div>

                    {activeReg.accessibility_status === "yes" && (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 px-2.5 py-1.5 text-xs">
                        <AccessibilityIndicatorBadge record={activeReg} />
                        {(activeReg.accessibility_needs ?? []).length > 0 && (
                          <span className="text-muted-foreground">
                            {(activeReg.accessibility_needs ?? []).map(getAccessibilityNeedLabel).join(", ")}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Institution / Role / Ticket Summary */}
                    <div className="grid grid-cols-1 gap-2 rounded-lg bg-muted/40 p-2.5 text-xs sm:grid-cols-2">
                      <div className="flex items-center gap-1.5">
                        <Building2 className="size-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate">
                          {orgVal || roleVal || yoeVal
                            ? [[roleVal, yoeVal ? `(${yoeVal})` : ""].filter(Boolean).join(" "), orgVal]
                                .filter(Boolean)
                                .join(" @ ")
                            : "No organization / role specified"}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Ticket className="size-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate font-medium">
                          {activeReg.ticket_name ||
                            activeReg.bundle_name ||
                            activeReg.ticket_tier ||
                            "General Admission"}
                        </span>
                      </div>
                    </div>

                    {activeReg.status === "transferred" && (
                      <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-destructive text-xs">
                        <AlertCircle className="mt-0.5 size-4 shrink-0" />
                        <span>
                          This ticket was transferred to{" "}
                          <strong>
                            {activeReg.transferred_to_member_name ||
                              activeReg.transferred_to_member_email ||
                              "another attendee"}
                          </strong>{" "}
                          and is no longer valid for check-in.
                        </span>
                      </div>
                    )}

                    {/* Status Banner for Current Mode */}
                    <div
                      className={`flex items-center justify-between gap-2 rounded-lg border p-3 ${
                        isAlreadyCompletedInCurrentMode
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                          : "border-border bg-muted/20"
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs">
                        {isAlreadyCompletedInCurrentMode ? (
                          <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Clock className="size-4 shrink-0 text-muted-foreground" />
                        )}
                        <div>
                          <p className="font-semibold">
                            {mode === "event_checkin" &&
                              (activeReg.is_checked_in ? "Checked In to Main Event" : "Not Checked In to Main Event")}
                            {mode === "session_checkin" &&
                              (activeSessionCheckIn?.is_checked_in
                                ? `Checked In: ${selectedSession?.title || "Main Session"}`
                                : `Not Checked In: ${selectedSession?.title || "Main Session"}`)}
                            {mode === "merchandise_collection" &&
                              (activeReg.is_merchandise_collected
                                ? "Merchandise Collected"
                                : "Merchandise Pending Collection")}
                            {mode === "commitment_fee_collection" &&
                              (activeReg.is_commitment_fee_collected
                                ? "Commitment Fee Collected"
                                : "Commitment Fee Pending Collection")}
                          </p>
                          {mode === "event_checkin" && activeReg.checked_in_at && (
                            <p className="text-[11px] opacity-80">
                              At {new Date(activeReg.checked_in_at).toLocaleString()}
                            </p>
                          )}
                          {mode === "session_checkin" && activeSessionCheckIn?.checked_in_at && (
                            <p className="text-[11px] opacity-80">
                              At {new Date(activeSessionCheckIn.checked_in_at).toLocaleString()}
                            </p>
                          )}
                          {mode === "merchandise_collection" && activeReg.merchandise_collected_at && (
                            <p className="text-[11px] opacity-80">
                              Collected at {new Date(activeReg.merchandise_collected_at).toLocaleString()}
                            </p>
                          )}
                          {mode === "commitment_fee_collection" && activeReg.commitment_fee_collected_at && (
                            <p className="text-[11px] opacity-80">
                              Collected at {new Date(activeReg.commitment_fee_collected_at).toLocaleString()}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {otsModeOnly ? (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              stopCamera();
                              const target = activeReg;
                              if (target) {
                                const resolvedPhone =
                                  target.member_phone ||
                                  phoneVal ||
                                  getAnswerDisplay(
                                    target,
                                    ["whatsapp", "phone", "phone_number", "no_hp", "no_wa", "nomor_whatsapp", "mobile"],
                                    questions,
                                    ["whatsapp", "phone", "no hp", "nomor wa"],
                                  );
                                onSelectForOtsSale?.({
                                  ...target,
                                  member_phone: resolvedPhone || target.member_phone || "",
                                });
                              }
                              onOpenChange(false);
                            }}
                            className="h-8 gap-1.5 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white"
                          >
                            <ShoppingBag className="size-3.5" />
                            Proceed to OTS Sale
                          </Button>
                        ) : (
                          <>
                            {isAlreadyCompletedInCurrentMode ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isProcessing}
                                onClick={() => executeModeAction(activeReg, lastScannedAttendeeId, qrInput, false)}
                                className="h-8 gap-1 text-xs"
                              >
                                <Undo2 className="size-3.5" />
                                Undo
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                disabled={isProcessing || activeReg.status === "transferred"}
                                onClick={() => executeModeAction(activeReg, lastScannedAttendeeId, qrInput, true)}
                                className="h-8 gap-1.5 text-xs"
                              >
                                {isProcessing ? (
                                  <Loader2 className="size-3.5 animate-spin" />
                                ) : mode === "merchandise_collection" ? (
                                  <PackageCheck className="size-3.5" />
                                ) : mode === "commitment_fee_collection" ? (
                                  <Banknote className="size-3.5" />
                                ) : (
                                  <UserCheck className="size-3.5" />
                                )}
                                {mode === "event_checkin" && "Check In Now"}
                                {mode === "session_checkin" && "Check In to Session"}
                                {mode === "merchandise_collection" && "Mark Merchandise Collected"}
                                {mode === "commitment_fee_collection" && "Mark Commitment Fee Collected"}
                              </Button>
                            )}

                            {onSelectForOtsSale && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  const target = activeReg;
                                  if (target) {
                                    const resolvedPhone =
                                      target.member_phone ||
                                      phoneVal ||
                                      getAnswerDisplay(
                                        target,
                                        [
                                          "whatsapp",
                                          "phone",
                                          "phone_number",
                                          "no_hp",
                                          "no_wa",
                                          "nomor_whatsapp",
                                          "mobile",
                                        ],
                                        questions,
                                        ["whatsapp", "phone", "no hp", "nomor wa"],
                                      );
                                    onSelectForOtsSale({
                                      ...target,
                                      member_phone: resolvedPhone || target.member_phone || "",
                                    });
                                  }
                                  onOpenChange(false);
                                }}
                                className="h-8 gap-1.5 text-xs border-primary/40 bg-primary/5 text-primary hover:bg-primary/10"
                              >
                                <ShoppingBag className="size-3.5" />
                                Buy Merch (OTS)
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Merchandise Details Section (Always shown in merchandise mode or if attendee has merch) */}
                    {(mode === "merchandise_collection" ||
                      (activeReg.selected_merchandise && activeReg.selected_merchandise.length > 0)) && (
                      <div className="space-y-1.5 rounded-lg border bg-muted/20 p-2.5">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 font-semibold text-xs">
                            <ShoppingBag className="size-3.5 text-primary" />
                            Ordered Merchandise
                          </span>
                          {activeReg.payment_status && (
                            <Badge variant="outline" className="text-[10px] uppercase">
                              Payment: {activeReg.payment_status}
                            </Badge>
                          )}
                        </div>
                        {activeReg.selected_merchandise && activeReg.selected_merchandise.length > 0 ? (
                          <ul className="space-y-1 text-xs">
                            {activeReg.selected_merchandise.map((m, idx) => {
                              const variantLabel = m.selected_variations
                                ? Object.entries(m.selected_variations)
                                    .map(([k, v]) => `${k}: ${v}`)
                                    .join(", ")
                                : m.selected_variant || m.selected_size || "";
                              return (
                                <li
                                  key={`${m.merchandise_id}-${idx}`}
                                  className="flex items-center justify-between rounded bg-background px-2 py-1 gap-2"
                                >
                                  <span className="truncate">
                                    {m.name || m.merchandise_title || "Merchandise Item"}
                                    {variantLabel ? ` (${variantLabel})` : ""}
                                  </span>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <Badge variant="secondary" className="text-[10px]">
                                      x{m.quantity}
                                    </Badge>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      className="h-5 px-1.5 text-[10px] text-muted-foreground hover:text-foreground"
                                      onClick={() => setEditingMerchItem({ index: idx, item: m })}
                                    >
                                      Swap Variant
                                    </Button>
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        ) : (
                          <p className="text-muted-foreground text-xs">
                            No merchandise items ordered by this registrant.
                          </p>
                        )}
                      </div>
                    )}

                    {/* Registration Form Answers Toggle */}
                    <div className="space-y-2 border-t pt-2.5">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 font-semibold text-xs">
                          <ClipboardList className="size-3.5 text-primary" />
                          Registration Form Answers
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[11px]"
                          onClick={() => setShowFullAnswers((prev) => !prev)}
                        >
                          {showFullAnswers ? "Hide Answers" : "Show All Answers"}
                        </Button>
                      </div>

                      {showFullAnswers && (
                        <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-lg border bg-muted/20 p-2.5 text-xs">
                          {activeReg.answers &&
                          Object.keys(activeReg.answers).some((k) => k !== "session_id" && k !== "bevy_user_id") ? (
                            Object.entries(activeReg.answers)
                              .filter(([qId]) => qId !== "session_id" && qId !== "bevy_user_id")
                              .map(([qId, val]) => {
                                const qLabel = formatAnswerLabel(qId, questions);
                                const formatted = Array.isArray(val) ? val.join(", ") : String(val || "-");
                                return (
                                  <div
                                    key={qId}
                                    className="grid grid-cols-1 gap-0.5 border-b pb-1.5 last:border-b-0 last:pb-0 sm:grid-cols-3 sm:items-baseline sm:gap-2"
                                  >
                                    <span className="break-words font-medium text-muted-foreground">{qLabel}</span>
                                    <span className="break-words font-medium text-foreground sm:col-span-2">
                                      {formatted}
                                    </span>
                                  </div>
                                );
                              })
                          ) : (
                            <p className="text-muted-foreground">No custom form answers submitted.</p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex h-full min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed bg-muted/20 p-6 text-center">
                    <Sparkles className="mb-2 size-8 text-muted-foreground/60" />
                    <p className="font-medium text-sm">Scan or Lookup an Attendee</p>
                    <p className="mt-1 max-w-xs text-muted-foreground text-xs">
                      Scan an attendee&apos;s Bevy QR to view their registration form data and record check-in or
                      merchandise collection.
                    </p>
                  </div>
                )}

                {/* Recent Scans Log */}
                {scanHistory.length > 0 && (
                  <div className="space-y-1.5 rounded-xl border bg-muted/20 p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                        Recent Scans ({scanHistory.length})
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-[11px]"
                        onClick={() => setScanHistory([])}
                      >
                        Clear
                      </Button>
                    </div>
                    <div className="max-h-28 space-y-1 overflow-y-auto">
                      {scanHistory.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-2 rounded bg-background px-2.5 py-1.5 text-xs"
                        >
                          <div className="min-w-0 truncate">
                            <span className="font-medium">
                              {entry.registration.member_name || entry.registration.member_email}
                            </span>{" "}
                            <span className="text-muted-foreground">— {entry.actionSummary}</span>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                            {new Date(entry.timestamp).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                              second: "2-digit",
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {editingMerchItem && activeReg && (
        <ChangeMerchandiseVariantDialog
          open={Boolean(editingMerchItem)}
          onOpenChange={(op) => {
            if (!op) setEditingMerchItem(null);
          }}
          itemName={editingMerchItem.item.name || editingMerchItem.item.merchandise_title || "Merchandise"}
          itemId={editingMerchItem.item.merchandise_id || editingMerchItem.item.id}
          currentVariations={
            editingMerchItem.item.selected_variations || {
              ...(editingMerchItem.item.selected_size ? { Size: editingMerchItem.item.selected_size } : {}),
              ...(editingMerchItem.item.selected_variant ? { Variant: editingMerchItem.item.selected_variant } : {}),
            }
          }
          eventMerchandise={merchandise}
          onSave={async (newVariations) => {
            const currentList = activeReg.selected_merchandise ? [...activeReg.selected_merchandise] : [];
            const targetIdx = editingMerchItem.index;
            if (currentList[targetIdx]) {
              const updatedItem = {
                ...currentList[targetIdx],
                selected_variations: newVariations,
                selected_size: newVariations["Size"] || newVariations["size"] || currentList[targetIdx].selected_size,
                selected_variant:
                  newVariations["Variant"] || newVariations["variant"] || currentList[targetIdx].selected_variant,
              };
              currentList[targetIdx] = updatedItem;

              const updatedRegistration: FirestoreRegistration = {
                ...activeReg,
                selected_merchandise: currentList,
              };

              // Persist to Firestore if collection status is already active or in merchandise collection mode
              const isCollected = Boolean(activeReg.is_merchandise_collected);
              const reviewer = user
                ? { id: user.id, name: user.name, email: user.email }
                : { id: "system_organizer", name: "GDG Organizer" };

              const merchRes = await updateRegistrationMerchandiseCollectionAction(
                activeReg.id,
                eventId,
                isCollected,
                reviewer,
                activeReg,
                currentList,
              );

              if (merchRes.success) {
                setActiveReg(updatedRegistration);
                onRegistrationUpdated?.(updatedRegistration);
                toast.success("Merchandise variant updated.");
              } else {
                toast.error(merchRes.error || "Failed to update variant in database.");
              }
            }
            setEditingMerchItem(null);
          }}
        />
      )}
    </>
  );
}
