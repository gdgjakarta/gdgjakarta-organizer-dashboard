"use client";

import { useEffect, useId, useState } from "react";

import Image from "next/image";

import {
  AwardIcon,
  CalendarIcon,
  CheckCircle2Icon,
  ClockIcon,
  CopyIcon,
  CreditCardIcon,
  ExternalLinkIcon,
  HandshakeIcon,
  ImageIcon,
  ListChecksIcon,
  MailIcon,
  MapPinIcon,
  MicIcon,
  PlusIcon,
  RotateCcwIcon,
  SparklesIcon,
  Trash2Icon,
  UserIcon,
  UserXIcon,
  XCircleIcon,
} from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DEFAULT_CHECKLIST_ITEMS_BY_TYPE,
  EMAIL_TEMPLATES_CONFIG,
  type EmailTemplateKey,
  formatBevyCheckinDeadline,
  formatBevySessionTime,
  getAllCleanDefaultTemplatesData,
  getCleanDefaultTemplateDataForType,
  getDefaultTemplateDataForType,
  type TemplateSimulatedData,
} from "@/lib/events/email-templates";
import type { FirestoreEvent, FirestoreRegistration } from "@/lib/firestore/types";

import { CopyTemplateDataDialog, type CopyTemplateDataResult } from "./copy-template-data-dialog";

interface ConfigureTemplateDataDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  event: FirestoreEvent;
  registrations: FirestoreRegistration[];
  activeTemplateKey: EmailTemplateKey;
  templatesData: Record<EmailTemplateKey, TemplateSimulatedData>;
  onChangeData: (key: EmailTemplateKey, data: TemplateSimulatedData) => void;
}

export function ConfigureTemplateDataDialog({
  open,
  onOpenChange,
  event,
  registrations,
  activeTemplateKey,
  templatesData,
  onChangeData,
}: ConfigureTemplateDataDialogProps) {
  const [selectedKey, setSelectedKey] = useState<EmailTemplateKey>(activeTemplateKey);

  // If dialog opens and selectedKey differs, sync once or keep user on active key
  const currentKey = selectedKey ?? activeTemplateKey;
  const currentData = templatesData[currentKey] ?? getDefaultTemplateDataForType(currentKey, event);
  const currentMeta = EMAIL_TEMPLATES_CONFIG.find((c) => c.key === currentKey) ?? EMAIL_TEMPLATES_CONFIG[0];

  const [newChecklistItem, setNewChecklistItem] = useState("");
  const [isCopyDialogOpen, setIsCopyDialogOpen] = useState(false);
  const [copyDialogInitialTarget, setCopyDialogInitialTarget] = useState<"all" | "banner" | "checklist">("all");

  // Find first attendee with a real ticket code
  const firstWithTicket =
    registrations.find(
      (r) =>
        Boolean(r.attendee_code || r.bevy_attendee_id) &&
        (r.status === "approved" ||
          r.status === "paid_and_registered" ||
          r.status === "attended" ||
          Boolean(r.is_checked_in)),
    ) ?? registrations.find((r) => Boolean(r.attendee_code || r.bevy_attendee_id));

  // Sync selectedKey whenever dialog opens or activeTemplateKey changes
  useEffect(() => {
    if (open) {
      setSelectedKey(activeTemplateKey);
    }
  }, [open, activeTemplateKey]);

  const attendeePickerId = useId();
  const attendeeNameId = useId();
  const attendeeEmailId = useId();
  const eventNameId = useId();
  const headerUrlId = useId();
  const ctaUrlId = useId();
  const eventDateId = useId();
  const sessionTimeId = useId();
  const overrideSessionTimeId = useId();
  const checkinDeadlineId = useId();
  const overrideCheckinDeadlineId = useId();
  const venueLocationId = useId();
  const venueUrlId = useId();
  const attendeeCodeId = useId();
  const attendeeIdInputId = useId();
  const cancellationReasonId = useId();
  const checklistInputId = useId();

  // Auto-populate attendeeCode / attendeeId from attendee ticket code if default dummy or empty
  useEffect(() => {
    if (open && firstWithTicket) {
      const ticketCode =
        firstWithTicket.attendee_code ||
        (firstWithTicket.answers?.ticket_code as string) ||
        (firstWithTicket.answers?.ticketCode as string) ||
        (firstWithTicket.bevy_attendee_id ? `#${firstWithTicket.bevy_attendee_id}` : undefined);
      const attId = firstWithTicket.bevy_attendee_id ? String(firstWithTicket.bevy_attendee_id) : undefined;
      const isDummyCode = !currentData.attendeeCode || currentData.attendeeCode === "GDG-JKT-89241";
      const isDummyId = !currentData.attendeeId || currentData.attendeeId === "2793132";

      if (ticketCode && (isDummyCode || isDummyId)) {
        onChangeData(currentKey, {
          ...currentData,
          ...(isDummyCode && ticketCode ? { attendeeCode: ticketCode } : {}),
          ...(isDummyId && attId ? { attendeeId: attId } : {}),
        });
      }
    }
  }, [open, firstWithTicket, currentKey, currentData, onChangeData]);

  const bevySessionTime = formatBevySessionTime(event.start_date, event.end_date);
  const bevyCheckinDeadline = formatBevyCheckinDeadline(event.start_date, 30);

  const handleUpdate = (updater: (prev: TemplateSimulatedData) => TemplateSimulatedData) => {
    const next = updater(currentData);
    onChangeData(currentKey, next);
  };

  const handleOpenCopyDialog = (target: "all" | "banner" | "checklist") => {
    setCopyDialogInitialTarget(target);
    setIsCopyDialogOpen(true);
  };

  const handleApplyCopiedData = (result: CopyTemplateDataResult) => {
    const {
      copyBanner,
      bannerUrl,
      copyChecklist,
      checklistItems,
      checklistMode,
      applyToAllTemplates,
      sourceEventTitle,
    } = result;

    if (applyToAllTemplates) {
      for (const cfg of EMAIL_TEMPLATES_CONFIG) {
        const k = cfg.key;
        const prev = templatesData[k] ?? getDefaultTemplateDataForType(k, event);
        let nextItems = prev.event.eventChecklistItems;
        if (copyChecklist && checklistItems) {
          if (checklistMode === "replace") {
            nextItems = [...checklistItems];
          } else {
            const set = new Set(prev.event.eventChecklistItems);
            const toAdd = checklistItems.filter((i) => !set.has(i));
            nextItems = [...prev.event.eventChecklistItems, ...toAdd];
          }
        }
        const next: TemplateSimulatedData = {
          ...prev,
          event: {
            ...prev.event,
            headerEmailUrl: copyBanner && bannerUrl ? bannerUrl : prev.event.headerEmailUrl,
            eventChecklistItems: nextItems,
          },
        };
        onChangeData(k, next);
      }
      toast.success(`Copied template data from "${sourceEventTitle}" to all templates!`);
    } else {
      handleUpdate((prev) => {
        let nextItems = prev.event.eventChecklistItems;
        if (copyChecklist && checklistItems) {
          if (checklistMode === "replace") {
            nextItems = [...checklistItems];
          } else {
            const set = new Set(prev.event.eventChecklistItems);
            const toAdd = checklistItems.filter((i) => !set.has(i));
            nextItems = [...prev.event.eventChecklistItems, ...toAdd];
          }
        }
        return {
          ...prev,
          event: {
            ...prev.event,
            headerEmailUrl: copyBanner && bannerUrl ? bannerUrl : prev.event.headerEmailUrl,
            eventChecklistItems: nextItems,
          },
        };
      });
      toast.success(`Copied template data from "${sourceEventTitle}" to ${currentMeta.name}!`);
    }
  };

  const handleQuickSelectAttendee = (regId: string) => {
    if (!regId) return;
    const reg = registrations.find((r) => r.id === regId);
    if (!reg) return;

    const chosenName = reg.member_name || "Attendee";
    const chosenEmail = reg.member_email || "";
    const resolvedTicketCode =
      reg.attendee_code ||
      (reg.answers?.ticket_code as string) ||
      (reg.answers?.ticketCode as string) ||
      (reg.answers?.attendee_code as string) ||
      (reg.bevy_attendee_id ? `#${reg.bevy_attendee_id}` : undefined);
    let resolvedAttendeeId: string | undefined;
    if (reg.bevy_attendee_id) {
      resolvedAttendeeId = String(reg.bevy_attendee_id);
    } else if (reg.id) {
      resolvedAttendeeId = String(reg.id);
    }

    handleUpdate((prev) => ({
      ...prev,
      attendee: {
        name: chosenName,
        email: chosenEmail,
      },
      ...(resolvedTicketCode ? { attendeeCode: resolvedTicketCode } : {}),
      ...(resolvedAttendeeId ? { attendeeId: resolvedAttendeeId } : {}),
    }));
    toast.success(`Selected attendee: ${chosenName}${resolvedTicketCode ? ` (${resolvedTicketCode})` : ""}`);
  };

  const handleAddChecklistItem = () => {
    const trimmed = newChecklistItem.trim();
    if (!trimmed) return;

    handleUpdate((prev) => ({
      ...prev,
      event: {
        ...prev.event,
        eventChecklistItems: [...prev.event.eventChecklistItems, trimmed],
      },
    }));
    setNewChecklistItem("");
    toast.success("Checklist item added");
  };

  const handleRemoveChecklistItem = (index: number) => {
    handleUpdate((prev) => ({
      ...prev,
      event: {
        ...prev.event,
        eventChecklistItems: prev.event.eventChecklistItems.filter((_, i) => i !== index),
      },
    }));
  };

  const handleResetChecklistDefaults = () => {
    const defaultData = getCleanDefaultTemplateDataForType(currentKey, event);
    const defaultItems = defaultData.event.eventChecklistItems ?? DEFAULT_CHECKLIST_ITEMS_BY_TYPE[currentKey] ?? [];
    handleUpdate((prev) => ({
      ...prev,
      event: {
        ...prev.event,
        eventChecklistItems: [...defaultItems],
      },
    }));
    toast.info(`Reset checklist items to defaults for ${currentMeta.name}`);
  };

  const handleResetTemplateDefaults = () => {
    const defaultData = getCleanDefaultTemplateDataForType(currentKey, event);
    onChangeData(currentKey, defaultData);
    toast.info(`Reset ${currentMeta.name} to GDG event defaults`);
  };

  const handleResetAllTemplatesDefaults = () => {
    const allDefaults = getAllCleanDefaultTemplatesData(event);
    for (const [key, data] of Object.entries(allDefaults)) {
      onChangeData(key as EmailTemplateKey, data);
    }
    toast.info("Reset all template configurations to GDG event defaults");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="border-b p-4 pr-10 pb-3 sm:p-6 sm:pr-12 sm:pb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <DialogTitle className="flex flex-wrap items-center gap-2 font-semibold text-lg sm:text-xl">
                <span>Configure Template Data</span>
                <Badge variant="outline" className="font-normal text-xs bg-muted/50">
                  {currentMeta.badge}
                </Badge>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-1">
                Customize simulated variables and checklist items for each email template. Changes are reflected
                immediately in the live preview.
              </DialogDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleOpenCopyDialog("all")}
              className="shrink-0 text-xs h-8 gap-1.5 font-medium border-primary/30 text-primary hover:bg-primary/10"
            >
              <SparklesIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Copy from Existing Event</span>
              <span className="sm:hidden">Copy Event</span>
            </Button>
          </div>

          {/* Template Selector Dropdown */}
          <div className="mt-4 pt-3 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:max-w-md sm:flex-row sm:items-center sm:gap-2.5">
              <Label
                htmlFor="template-selector-dropdown"
                className="text-xs font-semibold text-foreground whitespace-nowrap"
              >
                Email Template:
              </Label>
              <Select value={currentKey} onValueChange={(val) => setSelectedKey(val as EmailTemplateKey)}>
                <SelectTrigger
                  id="template-selector-dropdown"
                  className="h-8.5 w-full text-xs font-medium bg-background shadow-2xs"
                >
                  <SelectValue placeholder="Choose a template..." />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {EMAIL_TEMPLATES_CONFIG.map((cfg) => (
                    <SelectItem key={cfg.key} value={cfg.key} className="text-xs py-2">
                      <div className="flex items-center gap-2">
                        {cfg.key === "interest" && <MailIcon className="size-3.5 text-blue-500 shrink-0" />}
                        {cfg.key === "accepted" && <CheckCircle2Icon className="size-3.5 text-emerald-500 shrink-0" />}
                        {cfg.key === "waitlisted" && <ClockIcon className="size-3.5 text-amber-500 shrink-0" />}
                        {cfg.key === "paid_waitlisted" && (
                          <CreditCardIcon className="size-3.5 text-indigo-500 shrink-0" />
                        )}
                        {cfg.key.startsWith("cancelled") && <UserXIcon className="size-3.5 text-amber-500 shrink-0" />}
                        {cfg.key.startsWith("rejected") && <XCircleIcon className="size-3.5 text-red-500 shrink-0" />}
                        {cfg.key === "speaker_invitation" && <MicIcon className="size-3.5 text-purple-500 shrink-0" />}
                        {cfg.key === "event_proposal" && <HandshakeIcon className="size-3.5 text-teal-500 shrink-0" />}
                        {cfg.key === "partner_confirmation" && (
                          <HandshakeIcon className="size-3.5 text-emerald-500 shrink-0" />
                        )}
                        {cfg.key === "speaker_thank_you" && <AwardIcon className="size-3.5 shrink-0 text-amber-500" />}
                        <span className="font-medium">{cfg.name}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-1.5 text-xs text-muted-foreground self-start sm:self-center">
              <span className="text-[11px]">Workflow Phase:</span>
              <Badge variant="secondary" className="text-[10px] h-5 px-2 font-normal">
                {currentMeta.badge}
              </Badge>
            </div>
          </div>
        </DialogHeader>

        {/* Scrollable Form Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Section 1: Attendee Data */}
          <div className="space-y-4 rounded-xl border bg-card/60 p-4">
            <div className="flex items-center justify-between border-b pb-2">
              <div className="flex items-center gap-2">
                <UserIcon className="h-4 w-4 text-primary" />
                <h4 className="text-sm font-semibold text-foreground">Attendee Data (Recipient)</h4>
              </div>
              <span className="text-[11px] text-muted-foreground">Injected into recipient name & email variables</span>
            </div>

            {/* Quick Picker from Event Registrants */}
            {registrations.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor={attendeePickerId} className="text-xs text-muted-foreground">
                  Quick Pick from Event Registrants ({registrations.length} registered):
                </Label>
                <select
                  id={attendeePickerId}
                  value=""
                  onChange={(e) => handleQuickSelectAttendee(e.target.value)}
                  className="w-full h-8 text-xs bg-background border border-input rounded-md px-2.5 focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  <option value="" disabled>
                    Choose an existing attendee to populate fields...
                  </option>
                  {registrations.slice(0, 50).map((reg) => (
                    <option key={reg.id} value={reg.id}>
                      {reg.member_name || "Attendee"} — {reg.member_email || "No email"} ({reg.status})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor={attendeeNameId} className="text-xs font-medium">
                  Attendee Full Name
                </Label>
                <Input
                  id={attendeeNameId}
                  value={currentData.attendee.name}
                  onChange={(e) =>
                    handleUpdate((prev) => ({
                      ...prev,
                      attendee: { ...prev.attendee, name: e.target.value },
                    }))
                  }
                  placeholder="e.g. Alex Pratama"
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={attendeeEmailId} className="text-xs font-medium">
                  Attendee Email
                </Label>
                <Input
                  id={attendeeEmailId}
                  type="email"
                  value={currentData.attendee.email}
                  onChange={(e) =>
                    handleUpdate((prev) => ({
                      ...prev,
                      attendee: { ...prev.attendee, email: e.target.value },
                    }))
                  }
                  placeholder="e.g. alex.pratama@example.com"
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Event Data */}
          <div className="space-y-4 rounded-xl border bg-card/60 p-4">
            <div className="flex items-center justify-between border-b pb-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-primary" />
                <h4 className="text-sm font-semibold text-foreground">Event Data & URLs</h4>
              </div>
              <span className="text-[11px] text-muted-foreground">Injected into event parameter nodes</span>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor={eventNameId} className="text-xs font-medium">
                  Event Name ({"{{ eventName }}"})
                </Label>
                <Input
                  id={eventNameId}
                  value={currentData.event.eventName}
                  onChange={(e) =>
                    handleUpdate((prev) => ({
                      ...prev,
                      event: { ...prev.event, eventName: e.target.value },
                    }))
                  }
                  placeholder="e.g. Cloud Community Day Jakarta 2026"
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor={headerUrlId} className="text-xs font-medium">
                    Header Banner Image URL ({"{{ headerEmailUrl }}"})
                  </Label>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleOpenCopyDialog("banner")}
                      className="h-6 text-[11px] gap-1 px-1.5 text-primary hover:text-primary hover:bg-primary/10"
                      title="Copy header banner image URL from an existing event"
                    >
                      <CopyIcon className="h-3 w-3" />
                      <span>Copy from Event</span>
                    </Button>
                    {currentData.event.headerEmailUrl && (
                      <a
                        href={currentData.event.headerEmailUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[10px] text-primary hover:underline inline-flex items-center gap-1"
                      >
                        <span>Open image</span>
                        <ExternalLinkIcon className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>
                </div>
                <Input
                  id={headerUrlId}
                  value={currentData.event.headerEmailUrl}
                  onChange={(e) =>
                    handleUpdate((prev) => ({
                      ...prev,
                      event: { ...prev.event, headerEmailUrl: e.target.value },
                    }))
                  }
                  placeholder="https://assets.gdgjakarta.org/gdg-jakarta/..."
                  className="h-8 text-xs"
                />
                {currentData.event.headerEmailUrl && (
                  <div className="mt-1.5 relative w-full h-16 rounded-md overflow-hidden border bg-muted/30">
                    <Image
                      src={currentData.event.headerEmailUrl}
                      alt="Email Header Preview"
                      fill
                      sizes="100vw"
                      className="object-cover"
                      unoptimized
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={ctaUrlId} className="text-xs font-medium">
                  CTA / Action Button URL ({"{{ eventCtaUrl }}"})
                </Label>
                <Input
                  id={ctaUrlId}
                  value={currentData.event.eventCtaUrl}
                  onChange={(e) =>
                    handleUpdate((prev) => ({
                      ...prev,
                      event: { ...prev.event, eventCtaUrl: e.target.value },
                    }))
                  }
                  placeholder="https://gdg.community.dev/..."
                  className="h-8 text-xs"
                />
              </div>

              {/* Specific Partner Confirmation Parameters */}
              {currentKey === "partner_confirmation" && (
                <div className="mt-4 pt-3 border-t space-y-3">
                  <span className="text-xs font-semibold text-primary block">
                    Partner Confirmation &amp; Brand Guideline Parameters:
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">Partner Company Name ({"{{ companyName }}"})</Label>
                      <Input
                        value={currentData.companyName ?? ""}
                        onChange={(e) =>
                          handleUpdate((prev) => ({
                            ...prev,
                            companyName: e.target.value,
                          }))
                        }
                        placeholder="e.g. Google Cloud"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">
                        Logo &amp; Brand Guideline URL ({"{{ brandGuideUrl }}"})
                      </Label>
                      <Input
                        value={currentData.brandGuideUrl ?? "https://gdgjakarta.org/brand-guide"}
                        onChange={(e) =>
                          handleUpdate((prev) => ({
                            ...prev,
                            brandGuideUrl: e.target.value,
                          }))
                        }
                        placeholder="https://gdgjakarta.org/brand-guide"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Specific Cancellation Reason Parameter */}
              {currentKey === "cancelled" && (
                <div className="mt-4 pt-3 border-t space-y-1.5">
                  <Label
                    htmlFor={cancellationReasonId}
                    className="text-xs font-medium flex items-center justify-between"
                  >
                    <span>Simulated Cancellation Reason</span>
                    <span className="text-[10px] text-muted-foreground font-normal font-mono">
                      {"{{ $('event-params').item.json.cancellationReason }}"}
                    </span>
                  </Label>
                  <Input
                    id={cancellationReasonId}
                    value={currentData.cancellationReason ?? ""}
                    onChange={(e) =>
                      handleUpdate((prev) => ({
                        ...prev,
                        cancellationReason: e.target.value,
                      }))
                    }
                    placeholder="e.g. Incomplete registration profile or duplicate submission."
                    className="h-8 text-xs"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Injected into the red alert box of the cancellation email sent to attendees.
                  </p>
                </div>
              )}

              {/* Specific Accepted Pass Parameters */}
              {currentKey === "accepted" && (
                <div className="mt-4 pt-3 border-t space-y-3">
                  <span className="text-xs font-semibold text-primary block">Ticket Confirmation Pass Details:</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor={eventDateId} className="text-xs font-medium flex items-center gap-1">
                        <CalendarIcon className="h-3 w-3 text-muted-foreground" />
                        <span>Event Date String</span>
                      </Label>
                      <Input
                        id={eventDateId}
                        value={currentData.eventDate ?? ""}
                        onChange={(e) =>
                          handleUpdate((prev) => ({
                            ...prev,
                            eventDate: e.target.value,
                          }))
                        }
                        placeholder="Saturday, 25 October 2026"
                        className="h-8 text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor={attendeeCodeId} className="text-xs font-medium">
                          Attendee Ref Code
                        </Label>
                        {firstWithTicket && (
                          <button
                            type="button"
                            onClick={() => {
                              const code =
                                firstWithTicket.attendee_code ||
                                (firstWithTicket.answers?.ticket_code as string) ||
                                (firstWithTicket.answers?.ticketCode as string) ||
                                (firstWithTicket.bevy_attendee_id ? `#${firstWithTicket.bevy_attendee_id}` : "");
                              let attId: string | undefined;
                              if (firstWithTicket.bevy_attendee_id) {
                                attId = String(firstWithTicket.bevy_attendee_id);
                              } else if (firstWithTicket.id) {
                                attId = String(firstWithTicket.id);
                              }
                              if (code) {
                                handleUpdate((prev) => ({
                                  ...prev,
                                  attendeeCode: code,
                                  ...(attId ? { attendeeId: attId } : {}),
                                }));
                                toast.success(`Auto-filled ticket code: ${code}`);
                              }
                            }}
                            className="text-[11px] text-primary hover:underline inline-flex items-center gap-1 font-normal cursor-pointer"
                          >
                            <SparklesIcon className="h-3 w-3" />
                            Auto-fill from ticket
                          </button>
                        )}
                      </div>
                      <Input
                        id={attendeeCodeId}
                        value={currentData.attendeeCode ?? ""}
                        onChange={(e) =>
                          handleUpdate((prev) => ({
                            ...prev,
                            attendeeCode: e.target.value,
                          }))
                        }
                        placeholder={firstWithTicket?.attendee_code || "GDG-JKT-89241"}
                        className="h-8 text-xs font-mono"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor={attendeeIdInputId} className="text-xs font-medium">
                        Attendee ID
                      </Label>
                      <Input
                        id={attendeeIdInputId}
                        value={currentData.attendeeId ? String(currentData.attendeeId) : ""}
                        onChange={(e) =>
                          handleUpdate((prev) => ({
                            ...prev,
                            attendeeId: e.target.value,
                          }))
                        }
                        placeholder="2793132"
                        className="h-8 text-xs font-mono"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor={sessionTimeId} className="text-xs font-medium flex items-center justify-between">
                        <span className="flex items-center gap-1">
                          <ClockIcon className="h-3 w-3 text-muted-foreground" />
                          <span>Session Time</span>
                        </span>
                        <span className="text-[10px] text-muted-foreground font-normal">(Bevy API)</span>
                      </Label>
                      <Input
                        id={sessionTimeId}
                        value={bevySessionTime ?? currentData.sessionTime ?? "09:00 - 17:00 WIB"}
                        disabled
                        className="h-8 text-xs bg-muted/50 cursor-not-allowed text-muted-foreground"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label
                        htmlFor={overrideSessionTimeId}
                        className="text-xs font-medium flex items-center justify-between"
                      >
                        <span className="flex items-center gap-1">
                          <SparklesIcon className="h-3 w-3 text-primary" />
                          <span>Override Session Time</span>
                        </span>
                        {Boolean(currentData.overrideSessionTime?.trim()) && (
                          <Badge variant="outline" className="text-[10px] h-4 px-1 text-primary border-primary/30">
                            Active
                          </Badge>
                        )}
                      </Label>
                      <Input
                        id={overrideSessionTimeId}
                        value={currentData.overrideSessionTime ?? ""}
                        onChange={(e) => {
                          const overrideVal = e.target.value;
                          const effectiveVal =
                            overrideVal.trim() !== "" ? overrideVal : (bevySessionTime ?? "09:00 - 17:00 WIB");
                          handleUpdate((prev) => ({
                            ...prev,
                            overrideSessionTime: overrideVal,
                            sessionTime: effectiveVal,
                          }));
                        }}
                        placeholder="e.g. 07:45 - 17:00 WIB"
                        className="h-8 text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label
                        htmlFor={checkinDeadlineId}
                        className="text-xs font-medium flex items-center justify-between"
                      >
                        <span className="flex items-center gap-1">
                          <ClockIcon className="h-3 w-3 text-muted-foreground" />
                          <span>Check-in Deadline</span>
                        </span>
                        <span className="text-[10px] text-muted-foreground font-normal">(Bevy Start + 30m)</span>
                      </Label>
                      <Input
                        id={checkinDeadlineId}
                        value={bevyCheckinDeadline ?? currentData.checkinDeadline ?? "10:30 WIB"}
                        disabled
                        className="h-8 text-xs bg-muted/50 cursor-not-allowed text-muted-foreground"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label
                        htmlFor={overrideCheckinDeadlineId}
                        className="text-xs font-medium flex items-center justify-between"
                      >
                        <span className="flex items-center gap-1">
                          <SparklesIcon className="h-3 w-3 text-primary" />
                          <span>Override Check-in Deadline</span>
                        </span>
                        {Boolean(currentData.overrideCheckinDeadline?.trim()) && (
                          <Badge variant="outline" className="text-[10px] h-4 px-1 text-primary border-primary/30">
                            Active
                          </Badge>
                        )}
                      </Label>
                      <Input
                        id={overrideCheckinDeadlineId}
                        value={currentData.overrideCheckinDeadline ?? ""}
                        onChange={(e) => {
                          const overrideVal = e.target.value;
                          const effectiveVal =
                            overrideVal.trim() !== "" ? overrideVal : (bevyCheckinDeadline ?? "10:30 WIB");
                          handleUpdate((prev) => ({
                            ...prev,
                            overrideCheckinDeadline: overrideVal,
                            checkinDeadline: effectiveVal,
                          }));
                        }}
                        placeholder="e.g. 08:15 WIB"
                        className="h-8 text-xs"
                      />
                    </div>

                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor={venueLocationId} className="text-xs font-medium flex items-center gap-1">
                        <MapPinIcon className="h-3 w-3 text-muted-foreground" />
                        <span>Venue Name & Address</span>
                      </Label>
                      <Input
                        id={venueLocationId}
                        value={currentData.venueLocation ?? ""}
                        onChange={(e) =>
                          handleUpdate((prev) => ({
                            ...prev,
                            venueLocation: e.target.value,
                          }))
                        }
                        placeholder="Google Indonesia, Pacific Century Place Level 45, SCBD"
                        className="h-8 text-xs"
                      />
                    </div>

                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor={venueUrlId} className="text-xs font-medium">
                        Venue Google Maps URL
                      </Label>
                      <Input
                        id={venueUrlId}
                        value={currentData.venueLocationUrl ?? ""}
                        onChange={(e) =>
                          handleUpdate((prev) => ({
                            ...prev,
                            venueLocationUrl: e.target.value,
                          }))
                        }
                        placeholder="https://www.google.com/maps/..."
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Section 3: Checklist Items */}
          <div className="space-y-4 rounded-xl border bg-card/60 p-4">
            <div className="flex items-center justify-between border-b pb-2">
              <div className="flex items-center gap-2">
                <ListChecksIcon className="h-4 w-4 text-primary" />
                <h4 className="text-sm font-semibold text-foreground">
                  Checklist Items ({currentData.event.eventChecklistItems.length})
                </h4>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleOpenCopyDialog("checklist")}
                  className="h-7 text-[11px] gap-1 px-2 text-primary border-primary/30 hover:bg-primary/10"
                  title="Copy checklist items from an existing event"
                >
                  <CopyIcon className="h-3 w-3" />
                  <span>Copy from Existing Event</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetChecklistDefaults}
                  className="h-7 text-[11px] gap-1 px-2 text-muted-foreground hover:text-foreground"
                >
                  <RotateCcwIcon className="h-3 w-3" />
                  <span>Reset to Defaults</span>
                </Button>
              </div>
            </div>

            <p className="text-xs text-muted-foreground">
              These items are formatted into HTML with icons and titles, then injected into{" "}
              <code className="text-primary text-[11px] bg-muted px-1 py-0.5 rounded">
                {"{{ $('event-params').item.json.eventChecklistItems }}"}
              </code>
              . Use format: <span className="font-semibold text-foreground">Title: Description</span> for prominent bold
              styling.
            </p>

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {currentData.event.eventChecklistItems.map((item, idx) => (
                <div
                  key={`${item.slice(0, 20)}-${idx}`}
                  className="flex items-start gap-2 p-2.5 rounded-lg border bg-background/80 text-xs text-foreground group transition-colors hover:border-primary/40"
                >
                  <span className="h-5 w-5 rounded-full bg-primary/10 text-primary font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <p className="flex-1 text-[11.5px] leading-relaxed break-words whitespace-pre-wrap">{item}</p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => handleRemoveChecklistItem(idx)}
                    className="h-6 w-6 text-muted-foreground hover:text-destructive shrink-0 opacity-80 group-hover:opacity-100"
                    title="Delete item"
                  >
                    <Trash2Icon className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}

              {currentData.event.eventChecklistItems.length === 0 && (
                <div className="p-4 text-center rounded-lg border border-dashed text-xs text-muted-foreground">
                  No checklist items configured for this template. Click &quot;Reset to Defaults&quot; or add one below.
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-1">
              <Input
                id={checklistInputId}
                value={newChecklistItem}
                onChange={(e) => setNewChecklistItem(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddChecklistItem();
                  }
                }}
                placeholder="Title: Item description (e.g. ID Verification: Bring your physical ID card)..."
                className="h-8 text-xs flex-1"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={handleAddChecklistItem}
                className="h-8 text-xs gap-1 font-medium"
              >
                <PlusIcon className="h-3.5 w-3.5" />
                <span>Add Item</span>
              </Button>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <DialogFooter className="m-0 border-t bg-muted/20 p-4 px-6 pb-6 pt-4 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleResetTemplateDefaults}
              className="text-xs h-8 gap-1.5 text-muted-foreground hover:text-foreground"
            >
              <RotateCcwIcon className="h-3 w-3" />
              <span>Reset {currentMeta.name}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleResetAllTemplatesDefaults}
              className="text-xs h-8 gap-1.5 text-amber-600 dark:text-amber-400 border-amber-500/30 hover:bg-amber-500/10"
            >
              <RotateCcwIcon className="h-3 w-3" />
              <span>Reset All to Defaults</span>
            </Button>
          </div>

          <Button type="button" size="sm" onClick={() => onOpenChange(false)} className="h-8 text-xs px-4">
            <CheckCircle2Icon className="h-3.5 w-3.5 mr-1" />
            <span>Done</span>
          </Button>
        </DialogFooter>
      </DialogContent>

      <CopyTemplateDataDialog
        open={isCopyDialogOpen}
        onOpenChange={setIsCopyDialogOpen}
        currentEvent={event}
        activeTemplateKey={currentKey}
        currentTemplatesData={templatesData}
        initialTarget={copyDialogInitialTarget}
        onApply={handleApplyCopiedData}
      />
    </Dialog>
  );
}
