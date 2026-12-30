"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";

import Editor, { type OnMount } from "@monaco-editor/react";
import {
  Award,
  BookmarkCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Code2,
  Copy,
  CreditCard,
  Eye,
  Handshake,
  HeartHandshake,
  Info,
  Laptop,
  Mail,
  Mic,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Wand2,
  Workflow,
  XCircle,
} from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";

import { FloatingSaveBar } from "@/app/(main)/dashboard/_components/floating-save-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  EMAIL_TEMPLATES_CONFIG,
  type EmailTemplateKey,
  type EmailTemplateMeta,
  ensureCancellationReasonInCancelledHtml,
  ensureCheckinDeadlineInAcceptedHtml,
  getAllCleanDefaultTemplatesData,
  getAllDefaultTemplatesData,
  getDefaultTemplateByKey,
  getDefaultTemplateDataForType,
  interpolateTemplatePreview,
  saveCustomDefaultTemplates,
  saveCustomDefaultTemplatesData,
  type TemplateSimulatedData,
} from "@/lib/events/email-templates";
import { updateEventEmailTemplatesAction } from "@/lib/firestore/actions";
import type { EventEmailTemplates, FirestoreEvent, FirestoreRegistration } from "@/lib/firestore/types";
import { cn } from "@/lib/utils";

import { ConfigureTemplateDataDialog } from "./configure-template-data-dialog";
import { SendTemplateEmailDialog } from "./send-template-email-dialog";

type EditorInstance = Parameters<OnMount>[0];

interface EmailTemplatesTabProps {
  event: FirestoreEvent;
}

export function EmailTemplatesTab({ event }: EmailTemplatesTabProps) {
  const { theme } = useTheme();
  const editorRef = useRef<EditorInstance | null>(null);

  // Dynamic curated status from Firestore
  const [isCurated, setIsCurated] = useState<boolean>(Boolean(event.requires_approval));

  // Default active key: interest for curated, accepted for non-curated
  const [activeKey, setActiveKey] = useState<EmailTemplateKey>(() =>
    event.requires_approval ? "interest" : "accepted",
  );

  // Template HTML state dictionary
  const [templates, setTemplates] = useState<Record<EmailTemplateKey, string>>(() => {
    const acceptedHtml = ensureCheckinDeadlineInAcceptedHtml(
      event.email_templates?.accepted ?? getDefaultTemplateByKey("accepted"),
    );
    const cancelledHtml = ensureCancellationReasonInCancelledHtml(
      event.email_templates?.cancelled ?? getDefaultTemplateByKey("cancelled"),
    );
    return {
      interest: event.email_templates?.interest ?? getDefaultTemplateByKey("interest"),
      accepted: acceptedHtml,
      waitlisted: event.email_templates?.waitlisted ?? getDefaultTemplateByKey("waitlisted"),
      paid_waitlisted: event.email_templates?.paid_waitlisted ?? getDefaultTemplateByKey("paid_waitlisted"),
      rejected_waitlisted: event.email_templates?.rejected_waitlisted ?? getDefaultTemplateByKey("rejected_waitlisted"),
      rejected_paid_waitlisted:
        event.email_templates?.rejected_paid_waitlisted ?? getDefaultTemplateByKey("rejected_paid_waitlisted"),
      rejected_hybrid: event.email_templates?.rejected_hybrid ?? getDefaultTemplateByKey("rejected_hybrid"),
      rejected_non_hybrid: event.email_templates?.rejected_non_hybrid ?? getDefaultTemplateByKey("rejected_non_hybrid"),
      rejected_virtual: event.email_templates?.rejected_virtual ?? getDefaultTemplateByKey("rejected_virtual"),
      cancelled: cancelledHtml,
      cancelled_attendee: event.email_templates?.cancelled_attendee ?? getDefaultTemplateByKey("cancelled_attendee"),
      speaker_invitation: event.email_templates?.speaker_invitation ?? getDefaultTemplateByKey("speaker_invitation"),
      event_proposal: event.email_templates?.event_proposal ?? getDefaultTemplateByKey("event_proposal"),
      partner_confirmation:
        event.email_templates?.partner_confirmation ?? getDefaultTemplateByKey("partner_confirmation"),
      speaker_thank_you: event.email_templates?.speaker_thank_you ?? getDefaultTemplateByKey("speaker_thank_you"),
      cfp_received: event.email_templates?.cfp_received ?? getDefaultTemplateByKey("cfp_received"),
      cfp_accepted: event.email_templates?.cfp_accepted ?? getDefaultTemplateByKey("cfp_accepted"),
      cfp_rejected: event.email_templates?.cfp_rejected ?? getDefaultTemplateByKey("cfp_rejected"),
      cfp_waitlisted: event.email_templates?.cfp_waitlisted ?? getDefaultTemplateByKey("cfp_waitlisted"),
      volunteer_received: event.email_templates?.volunteer_received ?? getDefaultTemplateByKey("volunteer_received"),
      volunteer_approved: event.email_templates?.volunteer_approved ?? getDefaultTemplateByKey("volunteer_approved"),
      volunteer_rejected: event.email_templates?.volunteer_rejected ?? getDefaultTemplateByKey("volunteer_rejected"),
      volunteer_appreciation:
        event.email_templates?.volunteer_appreciation ?? getDefaultTemplateByKey("volunteer_appreciation"),
    };
  });

  // Initial templates reference for dirty tracking
  const [savedTemplates, setSavedTemplates] = useState<Record<EmailTemplateKey, string>>(() => {
    const acceptedHtml = ensureCheckinDeadlineInAcceptedHtml(
      event.email_templates?.accepted ?? getDefaultTemplateByKey("accepted"),
    );
    const cancelledHtml = ensureCancellationReasonInCancelledHtml(
      event.email_templates?.cancelled ?? getDefaultTemplateByKey("cancelled"),
    );
    return {
      interest: event.email_templates?.interest ?? getDefaultTemplateByKey("interest"),
      accepted: acceptedHtml,
      waitlisted: event.email_templates?.waitlisted ?? getDefaultTemplateByKey("waitlisted"),
      paid_waitlisted: event.email_templates?.paid_waitlisted ?? getDefaultTemplateByKey("paid_waitlisted"),
      rejected_waitlisted: event.email_templates?.rejected_waitlisted ?? getDefaultTemplateByKey("rejected_waitlisted"),
      rejected_paid_waitlisted:
        event.email_templates?.rejected_paid_waitlisted ?? getDefaultTemplateByKey("rejected_paid_waitlisted"),
      rejected_hybrid: event.email_templates?.rejected_hybrid ?? getDefaultTemplateByKey("rejected_hybrid"),
      rejected_non_hybrid: event.email_templates?.rejected_non_hybrid ?? getDefaultTemplateByKey("rejected_non_hybrid"),
      rejected_virtual: event.email_templates?.rejected_virtual ?? getDefaultTemplateByKey("rejected_virtual"),
      cancelled: cancelledHtml,
      cancelled_attendee: event.email_templates?.cancelled_attendee ?? getDefaultTemplateByKey("cancelled_attendee"),
      speaker_invitation: event.email_templates?.speaker_invitation ?? getDefaultTemplateByKey("speaker_invitation"),
      event_proposal: event.email_templates?.event_proposal ?? getDefaultTemplateByKey("event_proposal"),
      partner_confirmation:
        event.email_templates?.partner_confirmation ?? getDefaultTemplateByKey("partner_confirmation"),
      speaker_thank_you: event.email_templates?.speaker_thank_you ?? getDefaultTemplateByKey("speaker_thank_you"),
      cfp_received: event.email_templates?.cfp_received ?? getDefaultTemplateByKey("cfp_received"),
      cfp_accepted: event.email_templates?.cfp_accepted ?? getDefaultTemplateByKey("cfp_accepted"),
      cfp_rejected: event.email_templates?.cfp_rejected ?? getDefaultTemplateByKey("cfp_rejected"),
      cfp_waitlisted: event.email_templates?.cfp_waitlisted ?? getDefaultTemplateByKey("cfp_waitlisted"),
      volunteer_received: event.email_templates?.volunteer_received ?? getDefaultTemplateByKey("volunteer_received"),
      volunteer_approved: event.email_templates?.volunteer_approved ?? getDefaultTemplateByKey("volunteer_approved"),
      volunteer_rejected: event.email_templates?.volunteer_rejected ?? getDefaultTemplateByKey("volunteer_rejected"),
      volunteer_appreciation:
        event.email_templates?.volunteer_appreciation ?? getDefaultTemplateByKey("volunteer_appreciation"),
    };
  });

  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");
  const [previewMode, setPreviewMode] = useState<"simulated" | "raw">("simulated");
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [isSendDialogOpen, setIsSendDialogOpen] = useState(false);
  const [isResetAllDialogOpen, setIsResetAllDialogOpen] = useState(false);
  const [isSaveAsDefaultsDialogOpen, setIsSaveAsDefaultsDialogOpen] = useState(false);
  const [registrations, setRegistrations] = useState<FirestoreRegistration[]>([]);

  // Per-template simulated data dictionary (Attendee & Event configuration per template)
  const [templatesData, setTemplatesData] = useState<Record<EmailTemplateKey, TemplateSimulatedData>>(() =>
    getAllDefaultTemplatesData(event),
  );
  const [savedTemplatesData, setSavedTemplatesData] = useState<Record<EmailTemplateKey, TemplateSimulatedData>>(() =>
    getAllDefaultTemplatesData(event),
  );

  const [isSaving, startTransition] = useTransition();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Load event registrations for quick picker in Live Preview and Send Email dialog
  useEffect(() => {
    if (!event.id) return;
    async function loadRegistrations() {
      try {
        const { getEventRegistrations } = await import("@/lib/firestore/client");
        const list = await getEventRegistrations(String(event.id));
        setRegistrations(list ?? []);

        // Auto-populate attendeeCode / attendeeId from real ticket code if template still has dummy sample values
        const firstWithTicket =
          (list ?? []).find(
            (r) =>
              Boolean(r.attendee_code || r.bevy_attendee_id) &&
              (r.status === "approved" ||
                r.status === "paid_and_registered" ||
                r.status === "attended" ||
                Boolean(r.is_checked_in)),
          ) ?? (list ?? []).find((r) => Boolean(r.attendee_code || r.bevy_attendee_id));

        if (firstWithTicket) {
          const code =
            firstWithTicket.attendee_code ||
            (firstWithTicket.answers?.ticket_code as string) ||
            (firstWithTicket.answers?.ticketCode as string) ||
            (firstWithTicket.bevy_attendee_id ? `#${firstWithTicket.bevy_attendee_id}` : undefined);
          const attId = firstWithTicket.bevy_attendee_id ? String(firstWithTicket.bevy_attendee_id) : undefined;
          if (code) {
            setTemplatesData((prev) => {
              const currentCode = prev.accepted.attendeeCode;
              if (currentCode === "GDG-JKT-89241" || !currentCode) {
                return {
                  ...prev,
                  accepted: {
                    ...prev.accepted,
                    attendeeCode: code,
                    ...(attId && (prev.accepted.attendeeId === "2793132" || !prev.accepted.attendeeId)
                      ? { attendeeId: attId }
                      : {}),
                    ...(firstWithTicket.member_name && prev.accepted.attendee.name === "Alex Pratama"
                      ? {
                          attendee: {
                            ...prev.accepted.attendee,
                            name: firstWithTicket.member_name,
                            email: firstWithTicket.member_email || prev.accepted.attendee.email,
                          },
                        }
                      : {}),
                  },
                };
              }
              return prev;
            });
          }
        }
      } catch (err) {
        console.warn("[EmailTemplatesTab] Failed to load event registrations:", err);
      }
    }
    void loadRegistrations();
  }, [event.id]);

  // Load latest templates & approval setting from Firestore on mount
  useEffect(() => {
    if (!event.id) return;
    async function loadLatestEventData() {
      try {
        const { getFirestoreEventById } = await import("@/lib/firestore/client");
        const docData = await getFirestoreEventById(String(event.id));
        if (docData) {
          if (docData.requires_approval !== undefined) {
            setIsCurated(Boolean(docData.requires_approval));
          }
          if (docData.email_templates) {
            const loaded = {
              interest: docData.email_templates.interest ?? getDefaultTemplateByKey("interest"),
              accepted: ensureCheckinDeadlineInAcceptedHtml(
                docData.email_templates.accepted ?? getDefaultTemplateByKey("accepted"),
              ),
              waitlisted: docData.email_templates.waitlisted ?? getDefaultTemplateByKey("waitlisted"),
              paid_waitlisted: docData.email_templates.paid_waitlisted ?? getDefaultTemplateByKey("paid_waitlisted"),
              rejected_waitlisted:
                docData.email_templates.rejected_waitlisted ?? getDefaultTemplateByKey("rejected_waitlisted"),
              rejected_paid_waitlisted:
                docData.email_templates.rejected_paid_waitlisted ?? getDefaultTemplateByKey("rejected_paid_waitlisted"),
              rejected_hybrid: docData.email_templates.rejected_hybrid ?? getDefaultTemplateByKey("rejected_hybrid"),
              rejected_non_hybrid:
                docData.email_templates.rejected_non_hybrid ?? getDefaultTemplateByKey("rejected_non_hybrid"),
              rejected_virtual: docData.email_templates.rejected_virtual ?? getDefaultTemplateByKey("rejected_virtual"),
              cancelled: ensureCancellationReasonInCancelledHtml(
                docData.email_templates.cancelled ?? getDefaultTemplateByKey("cancelled"),
              ),
              cancelled_attendee:
                docData.email_templates.cancelled_attendee ?? getDefaultTemplateByKey("cancelled_attendee"),
              speaker_invitation:
                docData.email_templates.speaker_invitation ?? getDefaultTemplateByKey("speaker_invitation"),
              event_proposal: docData.email_templates.event_proposal ?? getDefaultTemplateByKey("event_proposal"),
              partner_confirmation:
                docData.email_templates.partner_confirmation ?? getDefaultTemplateByKey("partner_confirmation"),
              speaker_thank_you:
                docData.email_templates.speaker_thank_you ?? getDefaultTemplateByKey("speaker_thank_you"),
              cfp_received: docData.email_templates.cfp_received ?? getDefaultTemplateByKey("cfp_received"),
              cfp_accepted: docData.email_templates.cfp_accepted ?? getDefaultTemplateByKey("cfp_accepted"),
              cfp_rejected: docData.email_templates.cfp_rejected ?? getDefaultTemplateByKey("cfp_rejected"),
              cfp_waitlisted: docData.email_templates.cfp_waitlisted ?? getDefaultTemplateByKey("cfp_waitlisted"),
              volunteer_received:
                docData.email_templates.volunteer_received ?? getDefaultTemplateByKey("volunteer_received"),
              volunteer_approved:
                docData.email_templates.volunteer_approved ?? getDefaultTemplateByKey("volunteer_approved"),
              volunteer_rejected:
                docData.email_templates.volunteer_rejected ?? getDefaultTemplateByKey("volunteer_rejected"),
              volunteer_appreciation:
                docData.email_templates.volunteer_appreciation ?? getDefaultTemplateByKey("volunteer_appreciation"),
            };
            setTemplates(loaded);
            setSavedTemplates(loaded);

            const mergedEvent: FirestoreEvent = {
              ...docData,
              title: event.title || docData.title,
              start_date: event.start_date || docData.start_date,
              end_date: event.end_date || docData.end_date,
              venue: event.venue ?? docData.venue,
            };
            const allData = getAllDefaultTemplatesData(mergedEvent);
            setTemplatesData(allData);
            setSavedTemplatesData(allData);
          }
        }
      } catch (err) {
        console.warn("[EmailTemplatesTab] Failed to load latest email templates from Firestore:", err);
      }
    }
    void loadLatestEventData();
  }, [event.id, event.title, event.start_date, event.end_date, event.venue]);

  // Dirty state calculation for both HTML templates and per-template data configuration
  const isDirty = useMemo(() => {
    const templatesChanged =
      templates.interest !== savedTemplates.interest ||
      templates.accepted !== savedTemplates.accepted ||
      templates.waitlisted !== savedTemplates.waitlisted ||
      templates.paid_waitlisted !== savedTemplates.paid_waitlisted ||
      templates.rejected_waitlisted !== savedTemplates.rejected_waitlisted ||
      templates.rejected_paid_waitlisted !== savedTemplates.rejected_paid_waitlisted ||
      templates.rejected_hybrid !== savedTemplates.rejected_hybrid ||
      templates.rejected_non_hybrid !== savedTemplates.rejected_non_hybrid ||
      templates.rejected_virtual !== savedTemplates.rejected_virtual ||
      templates.cancelled !== savedTemplates.cancelled ||
      templates.cancelled_attendee !== savedTemplates.cancelled_attendee ||
      templates.speaker_invitation !== savedTemplates.speaker_invitation ||
      templates.event_proposal !== savedTemplates.event_proposal ||
      templates.partner_confirmation !== savedTemplates.partner_confirmation ||
      templates.speaker_thank_you !== savedTemplates.speaker_thank_you ||
      templates.cfp_received !== savedTemplates.cfp_received ||
      templates.cfp_accepted !== savedTemplates.cfp_accepted ||
      templates.cfp_rejected !== savedTemplates.cfp_rejected ||
      templates.cfp_waitlisted !== savedTemplates.cfp_waitlisted ||
      templates.volunteer_received !== savedTemplates.volunteer_received ||
      templates.volunteer_approved !== savedTemplates.volunteer_approved ||
      templates.volunteer_rejected !== savedTemplates.volunteer_rejected ||
      templates.volunteer_appreciation !== savedTemplates.volunteer_appreciation;

    const dataChanged = JSON.stringify(templatesData) !== JSON.stringify(savedTemplatesData);

    return templatesChanged || dataChanged;
  }, [templates, savedTemplates, templatesData, savedTemplatesData]);

  const activeMeta = useMemo<EmailTemplateMeta>(() => {
    const found = EMAIL_TEMPLATES_CONFIG.find((cfg) => cfg.key === activeKey);
    return (
      found ??
      EMAIL_TEMPLATES_CONFIG[0] ?? {
        key: "interest",
        name: "Registration Interest",
        badge: "Curated Flow",
        subjectDefault: "Registration Received",
        description: "",
        n8nNode: "loop-send-email",
        triggerDescription: "",
        defaultHtml: "",
        isCuratedOnly: true,
        variables: [],
      }
    );
  }, [activeKey]);

  // Interpolated preview HTML using currently active template's data
  const previewHtml = useMemo(() => {
    const rawHtml = templates[activeKey] ?? "";
    if (previewMode === "raw") {
      return rawHtml;
    }
    const currentData = templatesData[activeKey] ?? getDefaultTemplateDataForType(activeKey, event);
    return interpolateTemplatePreview(rawHtml, event, {
      templateKey: activeKey,
      simulatedData: currentData,
    });
  }, [templates, activeKey, previewMode, event, templatesData]);

  const handleEditorDidMount: OnMount = (editor) => {
    editorRef.current = editor;
  };

  const handleTextChange = (val: string | undefined) => {
    const nextVal = val ?? "";
    setTemplates((prev) => ({
      ...prev,
      [activeKey]: nextVal,
    }));
  };

  const handleInsertTag = (tag: string) => {
    const editor = editorRef.current;
    const selection = editor?.getSelection();
    if (!selection || !editor) return;

    editor.executeEdits("insert-variable-tag", [
      {
        range: selection,
        text: tag,
        forceMoveMarkers: true,
      },
    ]);
    editor.focus();
    toast.success(`Inserted tag: ${tag}`);
  };

  const handleFormatCode = () => {
    editorRef.current?.getAction("editor.action.formatDocument")?.run();
    toast.info("Document formatted");
  };

  const handleResetToDefault = () => {
    const defaultHtml = getDefaultTemplateByKey(activeKey);
    setTemplates((prev) => ({
      ...prev,
      [activeKey]: defaultHtml,
    }));
    toast.info(`Reset "${activeMeta.name}" to default GDG template`);
  };

  const handleResetAllToDefault = () => {
    const allDefaults: Record<EmailTemplateKey, string> = {
      interest: getDefaultTemplateByKey("interest"),
      accepted: getDefaultTemplateByKey("accepted"),
      waitlisted: getDefaultTemplateByKey("waitlisted"),
      paid_waitlisted: getDefaultTemplateByKey("paid_waitlisted"),
      rejected_waitlisted: getDefaultTemplateByKey("rejected_waitlisted"),
      rejected_paid_waitlisted: getDefaultTemplateByKey("rejected_paid_waitlisted"),
      rejected_hybrid: getDefaultTemplateByKey("rejected_hybrid"),
      rejected_non_hybrid: getDefaultTemplateByKey("rejected_non_hybrid"),
      rejected_virtual: getDefaultTemplateByKey("rejected_virtual"),
      cancelled: getDefaultTemplateByKey("cancelled"),
      cancelled_attendee: getDefaultTemplateByKey("cancelled_attendee"),
      speaker_invitation: getDefaultTemplateByKey("speaker_invitation"),
      event_proposal: getDefaultTemplateByKey("event_proposal"),
      partner_confirmation: getDefaultTemplateByKey("partner_confirmation"),
      speaker_thank_you: getDefaultTemplateByKey("speaker_thank_you"),
      cfp_received: getDefaultTemplateByKey("cfp_received"),
      cfp_accepted: getDefaultTemplateByKey("cfp_accepted"),
      cfp_rejected: getDefaultTemplateByKey("cfp_rejected"),
      cfp_waitlisted: getDefaultTemplateByKey("cfp_waitlisted"),
      volunteer_received: getDefaultTemplateByKey("volunteer_received"),
      volunteer_approved: getDefaultTemplateByKey("volunteer_approved"),
      volunteer_rejected: getDefaultTemplateByKey("volunteer_rejected"),
      volunteer_appreciation: getDefaultTemplateByKey("volunteer_appreciation"),
    };
    setTemplates(allDefaults);

    const cleanData = getAllCleanDefaultTemplatesData(event);
    setTemplatesData(cleanData);

    toast.info("All templates and configured data reset to defaults! Click 'Save Templates to Event' to save.");
  };

  const handleResetAllAndSave = () => {
    const allDefaults: Record<EmailTemplateKey, string> = {
      interest: getDefaultTemplateByKey("interest"),
      accepted: getDefaultTemplateByKey("accepted"),
      waitlisted: getDefaultTemplateByKey("waitlisted"),
      paid_waitlisted: getDefaultTemplateByKey("paid_waitlisted"),
      rejected_waitlisted: getDefaultTemplateByKey("rejected_waitlisted"),
      rejected_paid_waitlisted: getDefaultTemplateByKey("rejected_paid_waitlisted"),
      rejected_hybrid: getDefaultTemplateByKey("rejected_hybrid"),
      rejected_non_hybrid: getDefaultTemplateByKey("rejected_non_hybrid"),
      rejected_virtual: getDefaultTemplateByKey("rejected_virtual"),
      cancelled: getDefaultTemplateByKey("cancelled"),
      cancelled_attendee: getDefaultTemplateByKey("cancelled_attendee"),
      speaker_invitation: getDefaultTemplateByKey("speaker_invitation"),
      event_proposal: getDefaultTemplateByKey("event_proposal"),
      partner_confirmation: getDefaultTemplateByKey("partner_confirmation"),
      speaker_thank_you: getDefaultTemplateByKey("speaker_thank_you"),
      cfp_received: getDefaultTemplateByKey("cfp_received"),
      cfp_accepted: getDefaultTemplateByKey("cfp_accepted"),
      cfp_rejected: getDefaultTemplateByKey("cfp_rejected"),
      cfp_waitlisted: getDefaultTemplateByKey("cfp_waitlisted"),
      volunteer_received: getDefaultTemplateByKey("volunteer_received"),
      volunteer_approved: getDefaultTemplateByKey("volunteer_approved"),
      volunteer_rejected: getDefaultTemplateByKey("volunteer_rejected"),
      volunteer_appreciation: getDefaultTemplateByKey("volunteer_appreciation"),
    };
    const cleanData = getAllCleanDefaultTemplatesData(event);
    setTemplates(allDefaults);
    setTemplatesData(cleanData);

    startTransition(async () => {
      try {
        const payload: EventEmailTemplates = {
          interest: allDefaults.interest,
          accepted: allDefaults.accepted,
          waitlisted: allDefaults.waitlisted,
          paid_waitlisted: allDefaults.paid_waitlisted,
          rejected_waitlisted: allDefaults.rejected_waitlisted,
          rejected_paid_waitlisted: allDefaults.rejected_paid_waitlisted,
          rejected_hybrid: allDefaults.rejected_hybrid,
          rejected_non_hybrid: allDefaults.rejected_non_hybrid,
          rejected_virtual: allDefaults.rejected_virtual,
          cancelled: allDefaults.cancelled,
          cancelled_attendee: allDefaults.cancelled_attendee,
          speaker_invitation: allDefaults.speaker_invitation,
          event_proposal: allDefaults.event_proposal,
          partner_confirmation: allDefaults.partner_confirmation,
          speaker_thank_you: allDefaults.speaker_thank_you,
          cfp_received: allDefaults.cfp_received,
          cfp_accepted: allDefaults.cfp_accepted,
          cfp_rejected: allDefaults.cfp_rejected,
          cfp_waitlisted: allDefaults.cfp_waitlisted,
          volunteer_received: allDefaults.volunteer_received,
          volunteer_approved: allDefaults.volunteer_approved,
          volunteer_rejected: allDefaults.volunteer_rejected,
          volunteer_appreciation: allDefaults.volunteer_appreciation,
          template_data: {
            headerEmailUrl: cleanData[activeKey].event.headerEmailUrl,
            eventName: cleanData[activeKey].event.eventName,
            eventCtaUrl: cleanData[activeKey].event.eventCtaUrl,
            eventChecklistItems: cleanData[activeKey].event.eventChecklistItems,
            attendeeName: cleanData[activeKey].attendee.name,
            attendeeEmail: cleanData[activeKey].attendee.email,
          },
          templates_data: {
            interest: {
              headerEmailUrl: cleanData.interest.event.headerEmailUrl,
              eventName: cleanData.interest.event.eventName,
              eventCtaUrl: cleanData.interest.event.eventCtaUrl,
              eventChecklistItems: cleanData.interest.event.eventChecklistItems,
              attendeeName: cleanData.interest.attendee.name,
              attendeeEmail: cleanData.interest.attendee.email,
            },
            accepted: {
              headerEmailUrl: cleanData.accepted.event.headerEmailUrl,
              eventName: cleanData.accepted.event.eventName,
              eventCtaUrl: cleanData.accepted.event.eventCtaUrl,
              eventChecklistItems: cleanData.accepted.event.eventChecklistItems,
              attendeeName: cleanData.accepted.attendee.name,
              attendeeEmail: cleanData.accepted.attendee.email,
              eventDate: cleanData.accepted.eventDate,
              sessionTime: cleanData.accepted.sessionTime,
              checkinDeadline: cleanData.accepted.checkinDeadline,
              overrideSessionTime: cleanData.accepted.overrideSessionTime,
              overrideCheckinDeadline: cleanData.accepted.overrideCheckinDeadline,
              venueLocation: cleanData.accepted.venueLocation,
              venueLocationUrl: cleanData.accepted.venueLocationUrl,
              attendeeCode: cleanData.accepted.attendeeCode,
              attendeeId: cleanData.accepted.attendeeId ? String(cleanData.accepted.attendeeId) : undefined,
            },
            waitlisted: {
              headerEmailUrl: cleanData.waitlisted.event.headerEmailUrl,
              eventName: cleanData.waitlisted.event.eventName,
              eventCtaUrl: cleanData.waitlisted.event.eventCtaUrl,
              eventChecklistItems: cleanData.waitlisted.event.eventChecklistItems,
              attendeeName: cleanData.waitlisted.attendee.name,
              attendeeEmail: cleanData.waitlisted.attendee.email,
            },
            paid_waitlisted: {
              headerEmailUrl: cleanData.paid_waitlisted.event.headerEmailUrl,
              eventName: cleanData.paid_waitlisted.event.eventName,
              eventCtaUrl: cleanData.paid_waitlisted.event.eventCtaUrl,
              eventChecklistItems: cleanData.paid_waitlisted.event.eventChecklistItems,
              attendeeName: cleanData.paid_waitlisted.attendee.name,
              attendeeEmail: cleanData.paid_waitlisted.attendee.email,
            },
            rejected_waitlisted: {
              headerEmailUrl: cleanData.rejected_waitlisted.event.headerEmailUrl,
              eventName: cleanData.rejected_waitlisted.event.eventName,
              eventCtaUrl: cleanData.rejected_waitlisted.event.eventCtaUrl,
              eventChecklistItems: cleanData.rejected_waitlisted.event.eventChecklistItems,
              attendeeName: cleanData.rejected_waitlisted.attendee.name,
              attendeeEmail: cleanData.rejected_waitlisted.attendee.email,
            },
            rejected_paid_waitlisted: {
              headerEmailUrl: cleanData.rejected_paid_waitlisted.event.headerEmailUrl,
              eventName: cleanData.rejected_paid_waitlisted.event.eventName,
              eventCtaUrl: cleanData.rejected_paid_waitlisted.event.eventCtaUrl,
              eventChecklistItems: cleanData.rejected_paid_waitlisted.event.eventChecklistItems,
              attendeeName: cleanData.rejected_paid_waitlisted.attendee.name,
              attendeeEmail: cleanData.rejected_paid_waitlisted.attendee.email,
            },
            rejected_hybrid: {
              headerEmailUrl: cleanData.rejected_hybrid.event.headerEmailUrl,
              eventName: cleanData.rejected_hybrid.event.eventName,
              eventCtaUrl: cleanData.rejected_hybrid.event.eventCtaUrl,
              eventChecklistItems: cleanData.rejected_hybrid.event.eventChecklistItems,
              attendeeName: cleanData.rejected_hybrid.attendee.name,
              attendeeEmail: cleanData.rejected_hybrid.attendee.email,
            },
            rejected_non_hybrid: {
              headerEmailUrl: cleanData.rejected_non_hybrid.event.headerEmailUrl,
              eventName: cleanData.rejected_non_hybrid.event.eventName,
              eventCtaUrl: cleanData.rejected_non_hybrid.event.eventCtaUrl,
              eventChecklistItems: cleanData.rejected_non_hybrid.event.eventChecklistItems,
              attendeeName: cleanData.rejected_non_hybrid.attendee.name,
              attendeeEmail: cleanData.rejected_non_hybrid.attendee.email,
            },
            rejected_virtual: {
              headerEmailUrl: cleanData.rejected_virtual.event.headerEmailUrl,
              eventName: cleanData.rejected_virtual.event.eventName,
              eventCtaUrl: cleanData.rejected_virtual.event.eventCtaUrl,
              eventChecklistItems: cleanData.rejected_virtual.event.eventChecklistItems,
              attendeeName: cleanData.rejected_virtual.attendee.name,
              attendeeEmail: cleanData.rejected_virtual.attendee.email,
            },
            cancelled: {
              headerEmailUrl: cleanData.cancelled.event.headerEmailUrl,
              eventName: cleanData.cancelled.event.eventName,
              eventCtaUrl: cleanData.cancelled.event.eventCtaUrl,
              eventChecklistItems: cleanData.cancelled.event.eventChecklistItems,
              attendeeName: cleanData.cancelled.attendee.name,
              attendeeEmail: cleanData.cancelled.attendee.email,
              cancellationReason: cleanData.cancelled.cancellationReason,
            },
            cancelled_attendee: {
              headerEmailUrl: cleanData.cancelled_attendee.event.headerEmailUrl,
              eventName: cleanData.cancelled_attendee.event.eventName,
              eventCtaUrl: cleanData.cancelled_attendee.event.eventCtaUrl,
              eventChecklistItems: cleanData.cancelled_attendee.event.eventChecklistItems,
              attendeeName: cleanData.cancelled_attendee.attendee.name,
              attendeeEmail: cleanData.cancelled_attendee.attendee.email,
            },
            event_proposal: {
              headerEmailUrl: cleanData.event_proposal.event.headerEmailUrl,
              eventName: cleanData.event_proposal.event.eventName,
              eventCtaUrl: cleanData.event_proposal.event.eventCtaUrl,
              eventChecklistItems: cleanData.event_proposal.event.eventChecklistItems,
              attendeeName: cleanData.event_proposal.attendee.name,
              attendeeEmail: cleanData.event_proposal.attendee.email,
              proposalUrl: cleanData.event_proposal.proposalUrl,
              deckUrl: cleanData.event_proposal.deckUrl,
              confirmationUrl: cleanData.event_proposal.confirmationUrl,
              sponsorTier: cleanData.event_proposal.sponsorTier,
              companyName: cleanData.event_proposal.companyName,
            },
            partner_confirmation: {
              headerEmailUrl: cleanData.partner_confirmation.event.headerEmailUrl,
              eventName: cleanData.partner_confirmation.event.eventName,
              eventCtaUrl: cleanData.partner_confirmation.event.eventCtaUrl,
              eventChecklistItems: cleanData.partner_confirmation.event.eventChecklistItems,
              attendeeName: cleanData.partner_confirmation.attendee.name,
              attendeeEmail: cleanData.partner_confirmation.attendee.email,
              confirmationUrl: cleanData.partner_confirmation.confirmationUrl,
              brandGuideUrl: cleanData.partner_confirmation.brandGuideUrl,
              sponsorTier: cleanData.partner_confirmation.sponsorTier,
              companyName: cleanData.partner_confirmation.companyName,
            },
          },
        };
        const res = await updateEventEmailTemplatesAction(String(event.id), payload, event);
        if (res.success) {
          setSavedTemplates(allDefaults);
          setSavedTemplatesData(cleanData);
          toast.success("All templates reset to defaults and saved to Firestore successfully!");
        } else {
          toast.error(res.error ?? "Failed to save default email templates.");
        }
      } catch (err) {
        console.error("[EmailTemplatesTab] Save defaults error:", err);
        toast.error("Failed to reset templates to default.");
      }
    });
  };

  const handleSaveCurrentAsDefaults = () => {
    saveCustomDefaultTemplates(templates);
    saveCustomDefaultTemplatesData(templatesData);

    // Also persist changes to the current event in Firestore
    handleSave();

    toast.success("Saved current templates and configurations as new defaults!");
  };

  const handleCopyHtml = async () => {
    const currentCode = templates[activeKey] ?? "";
    try {
      await navigator.clipboard.writeText(currentCode);
      setCopiedKey(activeKey);
      toast.success("HTML template copied to clipboard!");
      setTimeout(() => setCopiedKey(null), 2500);
    } catch {
      toast.error("Failed to copy HTML to clipboard.");
    }
  };

  const handleDiscardChanges = () => {
    setTemplates(savedTemplates);
    setTemplatesData(savedTemplatesData);
    toast.info("Unsaved edits discarded");
  };

  const handleSave = () => {
    startTransition(async () => {
      try {
        const payload: EventEmailTemplates = {
          interest: templates.interest,
          accepted: templates.accepted,
          waitlisted: templates.waitlisted,
          paid_waitlisted: templates.paid_waitlisted,
          rejected_waitlisted: templates.rejected_waitlisted,
          rejected_paid_waitlisted: templates.rejected_paid_waitlisted,
          rejected_hybrid: templates.rejected_hybrid,
          rejected_non_hybrid: templates.rejected_non_hybrid,
          rejected_virtual: templates.rejected_virtual,
          cancelled: templates.cancelled,
          cancelled_attendee: templates.cancelled_attendee,
          speaker_invitation: templates.speaker_invitation,
          event_proposal: templates.event_proposal,
          partner_confirmation: templates.partner_confirmation,
          speaker_thank_you: templates.speaker_thank_you,
          cfp_received: templates.cfp_received,
          cfp_accepted: templates.cfp_accepted,
          cfp_rejected: templates.cfp_rejected,
          cfp_waitlisted: templates.cfp_waitlisted,
          volunteer_received: templates.volunteer_received,
          volunteer_approved: templates.volunteer_approved,
          volunteer_rejected: templates.volunteer_rejected,
          volunteer_appreciation: templates.volunteer_appreciation,
          // Legacy template_data fallback for existing listeners
          template_data: {
            headerEmailUrl: templatesData[activeKey].event.headerEmailUrl,
            eventName: templatesData[activeKey].event.eventName,
            eventCtaUrl: templatesData[activeKey].event.eventCtaUrl,
            eventChecklistItems: templatesData[activeKey].event.eventChecklistItems,
            attendeeName: templatesData[activeKey].attendee.name,
            attendeeEmail: templatesData[activeKey].attendee.email,
          },
          // Per-template configurable data
          templates_data: {
            interest: {
              headerEmailUrl: templatesData.interest.event.headerEmailUrl,
              eventName: templatesData.interest.event.eventName,
              eventCtaUrl: templatesData.interest.event.eventCtaUrl,
              eventChecklistItems: templatesData.interest.event.eventChecklistItems,
              attendeeName: templatesData.interest.attendee.name,
              attendeeEmail: templatesData.interest.attendee.email,
            },
            accepted: {
              headerEmailUrl: templatesData.accepted.event.headerEmailUrl,
              eventName: templatesData.accepted.event.eventName,
              eventCtaUrl: templatesData.accepted.event.eventCtaUrl,
              eventChecklistItems: templatesData.accepted.event.eventChecklistItems,
              attendeeName: templatesData.accepted.attendee.name,
              attendeeEmail: templatesData.accepted.attendee.email,
              eventDate: templatesData.accepted.eventDate,
              sessionTime: templatesData.accepted.sessionTime,
              checkinDeadline: templatesData.accepted.checkinDeadline,
              overrideSessionTime: templatesData.accepted.overrideSessionTime,
              overrideCheckinDeadline: templatesData.accepted.overrideCheckinDeadline,
              venueLocation: templatesData.accepted.venueLocation,
              venueLocationUrl: templatesData.accepted.venueLocationUrl,
              attendeeCode: templatesData.accepted.attendeeCode,
              attendeeId: templatesData.accepted.attendeeId ? String(templatesData.accepted.attendeeId) : undefined,
            },
            waitlisted: {
              headerEmailUrl: templatesData.waitlisted.event.headerEmailUrl,
              eventName: templatesData.waitlisted.event.eventName,
              eventCtaUrl: templatesData.waitlisted.event.eventCtaUrl,
              eventChecklistItems: templatesData.waitlisted.event.eventChecklistItems,
              attendeeName: templatesData.waitlisted.attendee.name,
              attendeeEmail: templatesData.waitlisted.attendee.email,
            },
            paid_waitlisted: {
              headerEmailUrl: templatesData.paid_waitlisted.event.headerEmailUrl,
              eventName: templatesData.paid_waitlisted.event.eventName,
              eventCtaUrl: templatesData.paid_waitlisted.event.eventCtaUrl,
              eventChecklistItems: templatesData.paid_waitlisted.event.eventChecklistItems,
              attendeeName: templatesData.paid_waitlisted.attendee.name,
              attendeeEmail: templatesData.paid_waitlisted.attendee.email,
            },
            rejected_waitlisted: {
              headerEmailUrl: templatesData.rejected_waitlisted.event.headerEmailUrl,
              eventName: templatesData.rejected_waitlisted.event.eventName,
              eventCtaUrl: templatesData.rejected_waitlisted.event.eventCtaUrl,
              eventChecklistItems: templatesData.rejected_waitlisted.event.eventChecklistItems,
              attendeeName: templatesData.rejected_waitlisted.attendee.name,
              attendeeEmail: templatesData.rejected_waitlisted.attendee.email,
            },
            rejected_paid_waitlisted: {
              headerEmailUrl: templatesData.rejected_paid_waitlisted.event.headerEmailUrl,
              eventName: templatesData.rejected_paid_waitlisted.event.eventName,
              eventCtaUrl: templatesData.rejected_paid_waitlisted.event.eventCtaUrl,
              eventChecklistItems: templatesData.rejected_paid_waitlisted.event.eventChecklistItems,
              attendeeName: templatesData.rejected_paid_waitlisted.attendee.name,
              attendeeEmail: templatesData.rejected_paid_waitlisted.attendee.email,
            },
            rejected_hybrid: {
              headerEmailUrl: templatesData.rejected_hybrid.event.headerEmailUrl,
              eventName: templatesData.rejected_hybrid.event.eventName,
              eventCtaUrl: templatesData.rejected_hybrid.event.eventCtaUrl,
              eventChecklistItems: templatesData.rejected_hybrid.event.eventChecklistItems,
              attendeeName: templatesData.rejected_hybrid.attendee.name,
              attendeeEmail: templatesData.rejected_hybrid.attendee.email,
            },
            rejected_non_hybrid: {
              headerEmailUrl: templatesData.rejected_non_hybrid.event.headerEmailUrl,
              eventName: templatesData.rejected_non_hybrid.event.eventName,
              eventCtaUrl: templatesData.rejected_non_hybrid.event.eventCtaUrl,
              eventChecklistItems: templatesData.rejected_non_hybrid.event.eventChecklistItems,
              attendeeName: templatesData.rejected_non_hybrid.attendee.name,
              attendeeEmail: templatesData.rejected_non_hybrid.attendee.email,
            },
            rejected_virtual: {
              headerEmailUrl: templatesData.rejected_virtual.event.headerEmailUrl,
              eventName: templatesData.rejected_virtual.event.eventName,
              eventCtaUrl: templatesData.rejected_virtual.event.eventCtaUrl,
              eventChecklistItems: templatesData.rejected_virtual.event.eventChecklistItems,
              attendeeName: templatesData.rejected_virtual.attendee.name,
              attendeeEmail: templatesData.rejected_virtual.attendee.email,
            },
            cancelled: {
              headerEmailUrl: templatesData.cancelled.event.headerEmailUrl,
              eventName: templatesData.cancelled.event.eventName,
              eventCtaUrl: templatesData.cancelled.event.eventCtaUrl,
              eventChecklistItems: templatesData.cancelled.event.eventChecklistItems,
              attendeeName: templatesData.cancelled.attendee.name,
              attendeeEmail: templatesData.cancelled.attendee.email,
              cancellationReason: templatesData.cancelled.cancellationReason,
            },
            cancelled_attendee: {
              headerEmailUrl: templatesData.cancelled_attendee.event.headerEmailUrl,
              eventName: templatesData.cancelled_attendee.event.eventName,
              eventCtaUrl: templatesData.cancelled_attendee.event.eventCtaUrl,
              eventChecklistItems: templatesData.cancelled_attendee.event.eventChecklistItems,
              attendeeName: templatesData.cancelled_attendee.attendee.name,
              attendeeEmail: templatesData.cancelled_attendee.attendee.email,
            },
            event_proposal: {
              headerEmailUrl: templatesData.event_proposal.event.headerEmailUrl,
              eventName: templatesData.event_proposal.event.eventName,
              eventCtaUrl: templatesData.event_proposal.event.eventCtaUrl,
              eventChecklistItems: templatesData.event_proposal.event.eventChecklistItems,
              attendeeName: templatesData.event_proposal.attendee.name,
              attendeeEmail: templatesData.event_proposal.attendee.email,
              proposalUrl: templatesData.event_proposal.proposalUrl,
              deckUrl: templatesData.event_proposal.deckUrl,
              confirmationUrl: templatesData.event_proposal.confirmationUrl,
              sponsorTier: templatesData.event_proposal.sponsorTier,
              companyName: templatesData.event_proposal.companyName,
            },
            partner_confirmation: {
              headerEmailUrl: templatesData.partner_confirmation.event.headerEmailUrl,
              eventName: templatesData.partner_confirmation.event.eventName,
              eventCtaUrl: templatesData.partner_confirmation.event.eventCtaUrl,
              eventChecklistItems: templatesData.partner_confirmation.event.eventChecklistItems,
              attendeeName: templatesData.partner_confirmation.attendee.name,
              attendeeEmail: templatesData.partner_confirmation.attendee.email,
              confirmationUrl: templatesData.partner_confirmation.confirmationUrl,
              brandGuideUrl: templatesData.partner_confirmation.brandGuideUrl,
              sponsorTier: templatesData.partner_confirmation.sponsorTier,
              companyName: templatesData.partner_confirmation.companyName,
            },
          },
        };
        const res = await updateEventEmailTemplatesAction(String(event.id), payload, event);
        if (res.success) {
          setSavedTemplates(templates);
          setSavedTemplatesData(templatesData);
          toast.success("Email templates and configuration saved to event successfully!");
        } else {
          toast.error(res.error ?? "Failed to save email templates.");
        }
      } catch (err) {
        console.error("[EmailTemplatesTab] Save error:", err);
        toast.error("An error occurred while saving templates.");
      }
    });
  };

  return (
    <div className="flex flex-col gap-6 pb-24">
      {/* ── Workflow Flow Banner & Curation Logic ────────────────────── */}
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Workflow className="size-5 text-primary" />
                <CardTitle className="text-lg">Event Email Automation Flow</CardTitle>
                <Badge variant={isCurated ? "default" : "secondary"} className="gap-1 font-medium">
                  {isCurated ? (
                    <>
                      <Sparkles className="size-3" /> Curated Flow (Approval Required)
                    </>
                  ) : (
                    <>
                      <Send className="size-3" /> Direct Ticket Flow (Instant RSVP)
                    </>
                  )}
                </Badge>
              </div>
              <CardDescription className="text-xs sm:text-sm">
                {isCurated
                  ? "Because this event requires attendee curation (requires_approval = true), the system sends an Interest Receipt email first, followed by Accepted or Rejected emails upon review."
                  : "Because this event does not require curation (requires_approval = false), the system directly sends the Official Ticket email upon registration."}
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4 pt-1">
          {/* Visual Flowchart */}
          <div className="rounded-xl border border-border/60 bg-muted/30 p-3.5 sm:p-4">
            <div className="mb-3 flex items-center gap-1.5 font-semibold text-muted-foreground text-xs uppercase tracking-wider">
              <Workflow className="size-3.5" /> Active Workflow Pipeline
            </div>

            {isCurated ? (
              <div className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-4">
                {/* Step 1: Registration */}
                <div className="flex flex-col justify-between rounded-lg border bg-background/80 p-3">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-bold text-[11px] text-muted-foreground uppercase tracking-wider">Start</span>
                    <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                      Trigger
                    </Badge>
                  </div>
                  <div className="font-medium text-foreground text-xs sm:text-sm">Attendee Registers</div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Webhook triggered with registration form responses
                  </p>
                </div>

                {/* Step 2: Interest Email */}
                <button
                  type="button"
                  onClick={() => setActiveKey("interest")}
                  className={cn(
                    "flex w-full cursor-pointer flex-col justify-between rounded-lg border p-3 text-left transition-all",
                    activeKey === "interest"
                      ? "border-primary bg-primary/5 shadow-xs ring-1 ring-primary"
                      : "bg-background/80 hover:border-primary/50",
                  )}
                >
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-bold text-[11px] text-blue-600 uppercase tracking-wider dark:text-blue-400">
                      Step 1
                    </span>
                    <Badge
                      variant="secondary"
                      className="bg-blue-100 px-1.5 py-0 text-[10px] text-blue-800 dark:bg-blue-950 dark:text-blue-300"
                    >
                      Auto Sent
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1.5 font-semibold text-foreground text-xs sm:text-sm">
                    <Mail className="size-3.5 shrink-0 text-blue-500" />
                    Interest Receipt Email
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Explains curation process; clarifies this is not an entry pass
                  </p>
                </button>

                {/* Step 3: Organizer Review */}
                <div className="flex flex-col justify-between rounded-lg border bg-background/80 p-3">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-bold text-[11px] text-muted-foreground uppercase tracking-wider">Action</span>
                    <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                      Organizer
                    </Badge>
                  </div>
                  <div className="font-medium text-foreground text-xs sm:text-sm">Dashboard Curation</div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Organizer marks applicant as Approved, Waitlisted, or Rejected in Registrants tab
                  </p>
                </div>

                {/* Step 4: Outcome Branch */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveKey("accepted")}
                    className={cn(
                      "flex w-full cursor-pointer flex-col justify-between rounded-lg border p-2 text-left transition-all",
                      activeKey === "accepted"
                        ? "border-emerald-500 bg-emerald-500/5 ring-1 ring-emerald-500"
                        : "bg-background/80 hover:border-emerald-500/40",
                    )}
                  >
                    <div className="flex items-center gap-1 font-semibold text-[11px] text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="size-3 shrink-0" /> Approved
                    </div>
                    <div className="mt-0.5 font-medium text-[11px] text-foreground">Ticket Pass & QR</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveKey("waitlisted")}
                    className={cn(
                      "flex w-full cursor-pointer flex-col justify-between rounded-lg border p-2 text-left transition-all",
                      activeKey === "waitlisted"
                        ? "border-amber-500 bg-amber-500/5 ring-1 ring-amber-500"
                        : "bg-background/80 hover:border-amber-500/40",
                    )}
                  >
                    <div className="flex items-center gap-1 font-semibold text-[11px] text-amber-600 dark:text-amber-400">
                      <Clock className="size-3 shrink-0" /> Waitlisted
                    </div>
                    <div className="mt-0.5 font-medium text-[11px] text-foreground">Waitlist Notice</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveKey("rejected_hybrid")}
                    className={cn(
                      "flex w-full cursor-pointer flex-col justify-between rounded-lg border p-2 text-left transition-all",
                      activeKey.startsWith("rejected")
                        ? "border-red-500 bg-red-500/5 ring-1 ring-red-500"
                        : "bg-background/80 hover:border-red-500/40",
                    )}
                  >
                    <div className="flex items-center gap-1 font-semibold text-[11px] text-red-600 dark:text-red-400">
                      <XCircle className="size-3 shrink-0" /> Rejected
                    </div>
                    <div className="mt-0.5 font-medium text-[11px] text-foreground">Regret Notice</div>
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-2">
                {/* Non-Curated Step 1 */}
                <div className="flex flex-col justify-between rounded-lg border bg-background/80 p-3.5">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-bold text-[11px] text-muted-foreground uppercase tracking-wider">Start</span>
                    <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                      Trigger
                    </Badge>
                  </div>
                  <div className="font-semibold text-foreground text-xs sm:text-sm">Attendee Registers (RSVP)</div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Registration form submitted with instant confirmation policy
                  </p>
                </div>

                {/* Non-Curated Step 2 */}
                <button
                  type="button"
                  onClick={() => setActiveKey("accepted")}
                  className={cn(
                    "flex w-full cursor-pointer flex-col justify-between rounded-lg border p-3.5 text-left transition-all",
                    activeKey === "accepted"
                      ? "border-emerald-500 bg-emerald-500/5 shadow-xs ring-1 ring-emerald-500"
                      : "bg-background/80 hover:border-emerald-500/50",
                  )}
                >
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-bold text-[11px] text-emerald-600 uppercase tracking-wider dark:text-emerald-400">
                      Direct Delivery
                    </span>
                    <Badge
                      variant="secondary"
                      className="bg-emerald-100 px-1.5 py-0 text-[10px] text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                    >
                      Instant Pass
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1.5 font-semibold text-foreground text-xs sm:text-sm">
                    <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500" />
                    Official Ticket & QR Pass Email
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Directly delivers the entry pass and checklist to attendee&apos;s inbox
                  </p>
                </button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ── Template Switcher & Actions ─────────────────────────────── */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {/* Template Selector Dropdown */}
          <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
            <Label className="text-xs font-medium text-muted-foreground whitespace-nowrap">Email Template:</Label>
            <Select value={activeKey} onValueChange={(val) => setActiveKey(val as EmailTemplateKey)}>
              <SelectTrigger className="h-9 w-full min-w-0 sm:w-[320px] text-xs bg-background shadow-xs">
                <SelectValue placeholder="Select email template" />
              </SelectTrigger>
              <SelectContent>
                {EMAIL_TEMPLATES_CONFIG.map((cfg) => {
                  const isCurrentActiveInFlow = isCurated ? true : cfg.key === "accepted";
                  return (
                    <SelectItem key={cfg.key} value={cfg.key} className="text-xs">
                      <div className="flex items-center gap-2">
                        {cfg.key === "interest" && <Mail className="size-3.5 text-blue-500 shrink-0" />}
                        {cfg.key === "accepted" && <CheckCircle2 className="size-3.5 text-emerald-500 shrink-0" />}
                        {cfg.key === "waitlisted" && <Clock className="size-3.5 text-amber-500 shrink-0" />}
                        {cfg.key === "paid_waitlisted" && <CreditCard className="size-3.5 text-indigo-500 shrink-0" />}
                        {cfg.key.startsWith("rejected") && <XCircle className="size-3.5 text-red-500 shrink-0" />}
                        {cfg.key.startsWith("cancelled") && <XCircle className="size-3.5 text-amber-500 shrink-0" />}
                        {cfg.key === "speaker_invitation" && <Mic className="size-3.5 text-purple-500 shrink-0" />}
                        {cfg.key === "event_proposal" && <Handshake className="size-3.5 text-teal-500 shrink-0" />}
                        {cfg.key === "partner_confirmation" && (
                          <Handshake className="size-3.5 text-emerald-500 shrink-0" />
                        )}
                        {cfg.key === "speaker_thank_you" && <Award className="size-3.5 shrink-0 text-amber-500" />}
                        {cfg.key === "cfp_received" && <Mic className="size-3.5 shrink-0 text-blue-500" />}
                        {cfg.key === "cfp_accepted" && <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500" />}
                        {cfg.key === "cfp_rejected" && <XCircle className="size-3.5 shrink-0 text-red-500" />}
                        {cfg.key === "cfp_waitlisted" && <Clock className="size-3.5 shrink-0 text-amber-500" />}
                        {cfg.key === "volunteer_received" && (
                          <HeartHandshake className="size-3.5 shrink-0 text-blue-500" />
                        )}
                        {cfg.key === "volunteer_approved" && (
                          <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500" />
                        )}
                        {cfg.key === "volunteer_rejected" && <XCircle className="size-3.5 shrink-0 text-red-500" />}
                        {cfg.key === "volunteer_appreciation" && <Award className="size-3.5 shrink-0 text-amber-500" />}
                        <span className="truncate">{cfg.name}</span>
                        {!isCurrentActiveInFlow && (
                          <Badge variant="outline" className="ml-1 px-1 py-0 text-[9px] opacity-70">
                            Curated only
                          </Badge>
                        )}
                      </div>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>

          {/* Quick Actions Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="default"
              size="sm"
              className="gap-1.5 text-xs shadow-xs"
              onClick={() => setIsSendDialogOpen(true)}
            >
              <Send className="size-3.5" />
              Send Email via Request
            </Button>

            <Button type="button" variant="outline" size="sm" className="gap-1.5 text-xs" onClick={handleCopyHtml}>
              {copiedKey === activeKey ? (
                <>
                  <Check className="size-3.5 text-emerald-500" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="size-3.5" />
                  Copy HTML
                </>
              )}
            </Button>

            {/* Template Defaults Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs shadow-xs text-muted-foreground hover:text-foreground"
                  title="Template default options"
                >
                  <RotateCcw className="size-3.5" />
                  <span>Defaults</span>
                  <ChevronDown className="size-3 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onClick={handleResetToDefault} className="gap-2 text-xs cursor-pointer">
                  <RotateCcw className="size-3.5 text-muted-foreground" />
                  <span>Reset Current Template</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setIsResetAllDialogOpen(true)}
                  className="gap-2 text-xs text-amber-600 dark:text-amber-400 focus:text-amber-600 dark:focus:text-amber-400 cursor-pointer"
                >
                  <RotateCcw className="size-3.5" />
                  <span>Reset All to Defaults</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => setIsSaveAsDefaultsDialogOpen(true)}
                  className="gap-2 text-xs text-emerald-600 dark:text-emerald-400 focus:text-emerald-600 dark:focus:text-emerald-400 cursor-pointer"
                >
                  <BookmarkCheck className="size-3.5" />
                  <span>Save as Defaults</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Selected Template Header Card */}
        <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-card p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm">{activeMeta.name}</span>
              <Badge variant="outline" className="text-xs">
                {activeMeta.badge}
              </Badge>
            </div>
            <p className="text-muted-foreground text-xs">{activeMeta.description}</p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs">
            <Info className="size-3.5" />
            <span>{activeMeta.triggerDescription}</span>
          </div>
        </div>

        {/* ── Monaco Editor & Interactive Live Preview ──────────────── */}
        <div className="flex flex-col gap-4">
          {/* Quick Insert Variables Toolbar */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-muted/30 p-2.5">
            <span className="mr-1 flex items-center gap-1 font-semibold text-muted-foreground text-xs">
              <Code2 className="size-3" /> Insert Variable Tag:
            </span>
            {activeMeta.variables.map((v) => (
              <Badge
                key={v.tag}
                variant="secondary"
                className="cursor-pointer font-mono text-[11px] transition-colors hover:bg-primary hover:text-primary-foreground active:scale-95"
                title={`${v.label}: ${v.description}`}
                onClick={() => handleInsertTag(v.tag)}
              >
                {v.label}
              </Badge>
            ))}
          </div>

          {/* Split Editor and Preview Grid */}
          <div className="grid min-h-[640px] grid-cols-1 items-stretch gap-4 xl:grid-cols-2">
            {/* LEFT: Code Editor */}
            <div className="flex h-full flex-col overflow-hidden rounded-xl border bg-card focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Code2 className="size-3.5 shrink-0 text-muted-foreground" />
                  <Label className="break-words font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                    HTML Source ({activeMeta.name})
                  </Label>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 gap-1 px-2 text-xs"
                    onClick={handleFormatCode}
                  >
                    <Wand2 className="size-3" />
                    Format
                  </Button>
                </div>
              </div>

              <div className="relative min-h-[580px] flex-1">
                <Editor
                  height="100%"
                  defaultLanguage="html"
                  value={templates[activeKey]}
                  keepCurrentModel
                  onChange={handleTextChange}
                  onMount={handleEditorDidMount}
                  theme={theme === "dark" ? "vs-dark" : "light"}
                  options={{
                    fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace",
                    fontLigatures: true,
                    minimap: { enabled: false },
                    wordWrap: "on",
                    formatOnPaste: true,
                    formatOnType: true,
                    tabSize: 2,
                    fontSize: 12.5,
                    padding: { top: 14, bottom: 14 },
                    scrollBeyondLastLine: false,
                  }}
                />
              </div>
            </div>

            {/* RIGHT: Live Responsive Preview */}
            <div className="flex h-full flex-col overflow-hidden rounded-xl border bg-card">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Eye className="size-3.5 shrink-0 text-muted-foreground" />
                  <Label className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">
                    Live Email Preview
                  </Label>

                  {/* Mode Selector */}
                  <div className="flex items-center rounded-md border bg-background/80 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setPreviewMode("simulated")}
                      className={cn(
                        "rounded px-2 py-0.5 font-medium text-[11px] transition-colors",
                        previewMode === "simulated"
                          ? "bg-muted font-semibold text-foreground"
                          : "text-muted-foreground",
                      )}
                    >
                      Simulated Data
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode("raw")}
                      className={cn(
                        "rounded px-2 py-0.5 font-medium text-[11px] transition-colors",
                        previewMode === "raw" ? "bg-muted font-semibold text-foreground" : "text-muted-foreground",
                      )}
                    >
                      Raw Tags
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Configure Data Dialog Modal Button */}
                  {previewMode === "simulated" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 gap-1 px-2 text-xs"
                      onClick={() => setIsConfigOpen(true)}
                    >
                      <SlidersHorizontal className="size-3 text-primary" />
                      <span className="hidden sm:inline">Configure Data</span>
                    </Button>
                  )}

                  {/* Device Switcher */}
                  <div className="flex items-center gap-0.5 rounded-md border bg-background/80 p-0.5">
                    <Button
                      type="button"
                      variant={previewDevice === "desktop" ? "secondary" : "ghost"}
                      size="sm"
                      className="h-6 gap-1 px-2 text-xs"
                      onClick={() => setPreviewDevice("desktop")}
                    >
                      <Laptop className="size-3" />
                      <span className="hidden sm:inline">Desktop</span>
                    </Button>
                    <Button
                      type="button"
                      variant={previewDevice === "mobile" ? "secondary" : "ghost"}
                      size="sm"
                      className="h-6 gap-1 px-2 text-xs"
                      onClick={() => setPreviewDevice("mobile")}
                    >
                      <Smartphone className="size-3" />
                      <span className="hidden sm:inline">Mobile</span>
                    </Button>
                  </div>
                </div>
              </div>

              {/* Preview Canvas Container */}
              <div className="relative flex min-h-[580px] flex-1 items-center justify-center overflow-auto bg-muted/20 p-2 sm:p-4">
                <div
                  className={cn(
                    "relative h-full min-h-[560px] w-full overflow-hidden rounded-lg border bg-white shadow-sm transition-all duration-300",
                    previewDevice === "mobile" && "max-w-[400px] rounded-3xl border-4 border-neutral-800 shadow-xl",
                  )}
                >
                  <iframe
                    srcDoc={previewHtml}
                    className="absolute inset-0 h-full w-full border-0 bg-white"
                    title="Live Email Preview"
                    sandbox="allow-same-origin"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Floating Save Bar ────────────────────────────────────────── */}
      <FloatingSaveBar
        isDirty={isDirty}
        isSaving={isSaving}
        onSave={handleSave}
        onDiscard={handleDiscardChanges}
        saveLabel="Save Templates to Event"
        savingLabel="Saving Templates..."
        savedLabel="All Templates Saved"
        helperText={
          isDirty ? (
            <span>You have modified email templates. Save changes to update Firestore.</span>
          ) : (
            <span>Templates are synchronized with event Firestore document.</span>
          )
        }
      />

      {/* ── Configure Template Data Modal Dialog ────────────────────── */}
      <ConfigureTemplateDataDialog
        open={isConfigOpen}
        onOpenChange={setIsConfigOpen}
        event={event}
        registrations={registrations}
        activeTemplateKey={activeKey}
        templatesData={templatesData}
        onChangeData={(key, nextData) => {
          setTemplatesData((prev) => ({
            ...prev,
            [key]: nextData,
          }));
        }}
      />

      {/* ── Direct Send Email via Request Modal ──────────────────────── */}
      <SendTemplateEmailDialog
        open={isSendDialogOpen}
        onOpenChange={setIsSendDialogOpen}
        event={event}
        activeKey={activeKey}
        templates={templates}
        simulatedData={templatesData[activeKey]}
        templatesData={templatesData}
        registrations={registrations}
      />

      {/* ── Reset All Templates to Default Confirmation Dialog ─────── */}
      <Dialog open={isResetAllDialogOpen} onOpenChange={setIsResetAllDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
              <RotateCcw className="size-4 text-amber-500" />
              <span>Reset All to Defaults</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              This will reset all 4 email templates and their simulated configurations for this event to defaults
              (including custom saved defaults or GDG factory defaults).
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground space-y-1.5">
            <p className="font-semibold text-foreground">Templates to reset:</p>
            <ul className="list-disc list-inside space-y-1 text-[11.5px]">
              <li>Registration Interest: Clean notes &amp; checklist items</li>
              <li>Ticket Confirmation: Official entry pass &amp; venue details</li>
              <li>Application Regret (Hybrid &amp; In-Person): Clean community notes</li>
              <li>Simulated data and checklist items reset to defaults</li>
            </ul>
          </div>

          <DialogFooter className="gap-2 sm:gap-3">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsResetAllDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                handleResetAllToDefault();
                setIsResetAllDialogOpen(false);
              }}
            >
              Reset in Editor Only
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-amber-600 hover:bg-amber-700 text-white"
              disabled={isSaving}
              onClick={() => {
                handleResetAllAndSave();
                setIsResetAllDialogOpen(false);
              }}
            >
              {isSaving ? "Saving..." : "Reset & Save to Event"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Save Current as Defaults Confirmation Dialog ─────── */}
      <Dialog open={isSaveAsDefaultsDialogOpen} onOpenChange={setIsSaveAsDefaultsDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
              <BookmarkCheck className="size-4 text-emerald-500" />
              <span>Save as Defaults</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              This will save the current HTML templates and simulated configurations as your new custom defaults. Any
              future "Reset" actions will revert to these templates.
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground space-y-1.5">
            <p className="font-semibold text-foreground">What will be saved as new defaults:</p>
            <ul className="list-disc list-inside space-y-1 text-[11.5px]">
              <li>Current HTML markup for all 4 templates</li>
              <li>Configured headers, links, notes, and checklist items</li>
              <li>Simultaneously saved to this event in Firestore</li>
            </ul>
          </div>

          <DialogFooter className="gap-2 sm:gap-3">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsSaveAsDefaultsDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
              disabled={isSaving}
              onClick={() => {
                handleSaveCurrentAsDefaults();
                setIsSaveAsDefaultsDialogOpen(false);
              }}
            >
              <BookmarkCheck className="size-3.5" />
              {isSaving ? "Saving..." : "Save as Defaults"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
