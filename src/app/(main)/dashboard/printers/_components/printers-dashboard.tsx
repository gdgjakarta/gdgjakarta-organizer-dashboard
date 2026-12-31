"use client";

import * as React from "react";

import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Bluetooth,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code2,
  ExternalLink,
  Laptop,
  MapPin,
  Maximize2,
  Package,
  Play,
  Printer,
  Radio,
  RefreshCw,
  Square,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { FloatingSaveBar } from "@/app/(main)/dashboard/_components/floating-save-bar";
import {
  fetchBevyEventDetailAction,
  fetchPublishedEventsAction,
  type PublishedEventOption,
} from "@/app/(main)/dashboard/email-manager/_actions/fetch-published-events";
import { PublishedEventSelector } from "@/app/(main)/dashboard/email-manager/_components/published-event-selector";
import { Shimmer } from "@/components/shimmer";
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
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useHashTab } from "@/hooks/use-hash-tab";
import { enqueuePrintJobAction, fetchEventRegistrationsAction, savePrinterConfigAction } from "@/lib/firestore/actions";
import { cancelQueuedPrintJob, clearPendingPrintQueue, retryPrintJob } from "@/lib/firestore/client";
import type { FirestoreRegistration } from "@/lib/firestore/types";
import {
  buildDefaultInventoryLabelTemplate,
  DEFAULT_INVENTORY_LABEL_CONFIG,
  isValidInventoryLogoUrl,
  normalizeInventoryLabelConfig,
  normalizeInventoryLogoPresets,
  normalizeInventoryTagPresets,
  syncInventoryTemplateDimensions,
} from "@/lib/printers/inventory-label";
import { PRINT_STATION_APP_NAME, printViaWorker } from "@/lib/printers/local-worker";
import { buildDefaultShippingLabelTemplate, syncShippingTemplateDimensions } from "@/lib/printers/shipping-label";
import {
  buildPrintDocument,
  DEFAULT_LABEL_TEMPLATE,
  ensureFullLabelHtml,
  renderLabelTemplate,
  syncTemplateDimensions,
} from "@/lib/printers/templates";
import {
  BROWSER_PRINTER_NAME,
  CLABEL_PAPER_PRESETS,
  type InventoryLabelConfig,
  type InventoryLogoPreset,
  isPrintStationOnline,
  isWorkerVersionOutdated,
  type LabelTemplateData,
  MAX_PRINT_ATTEMPTS,
  MIN_PRINT_WORKER_VERSION,
  type PrinterConfig,
  type PrintJob,
} from "@/lib/printers/types";
import { printViaWebBluetooth } from "@/lib/printers/web-bluetooth-ct221b";
import { useAuthStore } from "@/stores/auth/auth-provider";

import { InstallPrintWorkerDialog } from "./install-print-worker-dialog";
import { InventoryLabelEditorTab } from "./inventory-label-editor-tab";
import { LabelHtmlEditorPreview } from "./label-html-editor-preview";
import { PrintStationsCard } from "./print-stations-card";
import { PrintWorkerStatus } from "./print-worker-status";
import { ShippingLabelEditorTab } from "./shipping-label-editor-tab";
import { readPersistedStationRunning, usePrintStation, writePersistedStationRunning } from "./use-print-station";

const CLIENT_EVENTS_CACHE_KEY = "gdg_email_published_events_cache_v1";
const CLIENT_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

interface ClientEventsCacheData {
  events: PublishedEventOption[];
  timestamp: number;
}

function readClientEventsCache(): PublishedEventOption[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(CLIENT_EVENTS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ClientEventsCacheData;
    if (parsed && Array.isArray(parsed.events) && Date.now() - parsed.timestamp < CLIENT_CACHE_TTL_MS) {
      return parsed.events;
    }
  } catch {
    // Ignore malformed cache
  }
  return null;
}

function writeClientEventsCache(events: PublishedEventOption[]) {
  if (typeof window === "undefined") return;
  try {
    const data: ClientEventsCacheData = {
      events,
      timestamp: Date.now(),
    };
    localStorage.setItem(CLIENT_EVENTS_CACHE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota/privacy errors
  }
}

const DEFAULT_SAMPLE_ATTENDEE = {
  name: "Fachridan Tio",
  email: "deathravenclaw@gmail.com",
  title: "Game Engineer",
  company: "Harvest Moon",
  ticketType: "Paid Pass",
  ticketName: "Super Early Bird",
  sessionTrack: "Main Event",
  techStack: "Kotlin / Android",
  attendeeId: "263443955",
  ticketCode: "GOOGA263443955",
  checkinTime: "20:13",
};

function formatPrintJobTimestamp(iso: string): { time: string; dateLabel: string; full: string } {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return { time: "--:--:--", dateLabel: "", full: iso };
  }
  const time = date.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const now = new Date();
  const isSameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  let dateLabel: string;
  if (isSameDay(date, now)) {
    dateLabel = "Today";
  } else if (isSameDay(date, yesterday)) {
    dateLabel = "Yesterday";
  } else {
    dateLabel = date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  }
  const full = date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  return { time, dateLabel, full };
}

interface PrintersDashboardProps {
  initialConfig: PrinterConfig;
}

export function PrintersDashboard({ initialConfig }: PrintersDashboardProps) {
  const user = useAuthStore((s) => s.user);
  const [activeTab, setActiveTab] = useHashTab("editor", ["editor", "shipping", "inventory", "queue", "instructions"]);
  const normalizeConfig = React.useCallback(
    (raw: PrinterConfig): PrinterConfig => ({
      ...raw,
      template_html: ensureFullLabelHtml(raw.template_html, raw.paper_width_mm, raw.paper_height_mm, raw.orientation),
      shipping_template_html:
        raw.shipping_template_html?.trim() ||
        raw.shipping_default_template_html?.trim() ||
        buildDefaultShippingLabelTemplate(raw.paper_width_mm, raw.paper_height_mm, raw.orientation),
      inventory_template_html:
        raw.inventory_template_html?.trim() ||
        raw.inventory_default_template_html?.trim() ||
        buildDefaultInventoryLabelTemplate(raw.paper_width_mm, raw.paper_height_mm, raw.orientation),
      inventory_label_config: normalizeInventoryLabelConfig(raw.inventory_label_config),
      inventory_tag_presets: normalizeInventoryTagPresets(raw.inventory_tag_presets),
    }),
    [],
  );

  const [config, setConfig] = React.useState<PrinterConfig>(() => normalizeConfig(initialConfig));
  const [savedConfig, setSavedConfig] = React.useState<PrinterConfig>(() => normalizeConfig(initialConfig));
  const [isSaving, setIsSaving] = React.useState(false);
  const [isSavingShippingDefault, setIsSavingShippingDefault] = React.useState(false);
  const [isSavingInventoryDefault, setIsSavingInventoryDefault] = React.useState(false);
  const [isStationRunning, setIsStationRunningState] = React.useState<boolean>(() => readPersistedStationRunning());
  const [isSetupDialogOpen, setIsSetupDialogOpen] = React.useState(false);
  const [recentJobs, setRecentJobs] = React.useState<PrintJob[]>([]);
  const [queuePage, setQueuePage] = React.useState(1);
  const [queuePageSize, setQueuePageSize] = React.useState(10);
  const [queueLastFetchedAt, setQueueLastFetchedAt] = React.useState<Date | null>(null);
  const [isRefreshingQueue, setIsRefreshingQueue] = React.useState(false);
  const [isClearQueueDialogOpen, setIsClearQueueDialogOpen] = React.useState(false);
  const [isClearingQueue, setIsClearingQueue] = React.useState(false);

  const setIsStationRunning = React.useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    setIsStationRunningState((prev) => {
      const resolved = typeof next === "function" ? next(prev) : next;
      writePersistedStationRunning(resolved);
      return resolved;
    });
  }, []);

  React.useEffect(() => {
    setIsStationRunningState(readPersistedStationRunning());
    const syncRunning = () => setIsStationRunningState(readPersistedStationRunning());
    window.addEventListener("gdg-print-station-running-change", syncRunning);
    window.addEventListener("storage", syncRunning);
    return () => {
      window.removeEventListener("gdg-print-station-running-change", syncRunning);
      window.removeEventListener("storage", syncRunning);
    };
  }, []);
  const [selectedPreset, setSelectedPreset] = React.useState<string>(() => {
    const matched = CLABEL_PAPER_PRESETS.find(
      (p) =>
        (p.widthMm === initialConfig.paper_width_mm && p.heightMm === initialConfig.paper_height_mm) ||
        (p.heightMm === initialConfig.paper_width_mm && p.widthMm === initialConfig.paper_height_mm),
    );
    return matched?.id ?? "clabel-50x30";
  });

  // Target Bevy Event selector state (shared pattern with Email Templates)
  const [publishedEvents, setPublishedEvents] = React.useState<PublishedEventOption[]>([]);
  const [selectedEvent, setSelectedEvent] = React.useState<PublishedEventOption | undefined>();
  const [selectedEventQuestions, setSelectedEventQuestions] = React.useState<
    Array<{ id: string; label: string; placeholder?: string }>
  >([]);
  const [selectedEventRegistrations, setSelectedEventRegistrations] = React.useState<FirestoreRegistration[]>([]);
  const [isLoadingEvents, setIsLoadingEvents] = React.useState(true);
  const [isRefreshingEvents, setIsRefreshingEvents] = React.useState(false);
  const [isLoadingEventDetail, setIsLoadingEventDetail] = React.useState(false);

  // Hidden print iframe reference
  const printIframeRef = React.useRef<HTMLIFrameElement | null>(null);

  // Select a Bevy event and fetch its detailed metadata
  const handleSelectEvent = React.useCallback(
    async (ev: PublishedEventOption, forceRefresh?: boolean, isInitialMount?: boolean) => {
      setSelectedEvent(ev);
      setConfig((prev) => ({
        ...prev,
        selected_event_id: ev.id,
        sample_data: prev.sample_data ? { ...prev.sample_data, eventTitle: undefined, eventId: undefined } : undefined,
      }));
      if (isInitialMount) {
        setSavedConfig((prev) => ({
          ...prev,
          selected_event_id: prev.selected_event_id || ev.id,
        }));
      }

      setIsLoadingEventDetail(true);
      try {
        const res = await fetchBevyEventDetailAction(ev.id, { forceRefresh });
        if (res.success && res.event) {
          setSelectedEvent(res.event);
        }

        // Also fetch Firestore event custom questions to populate draggable question tokens
        try {
          const { getFirestoreEventById } = await import("@/lib/firestore/client");
          const evDoc = await getFirestoreEventById(ev.id);
          if (evDoc?.custom_questions && evDoc.custom_questions.length > 0) {
            setSelectedEventQuestions(
              evDoc.custom_questions.map((q) => ({
                id: q.id,
                label: q.label,
                placeholder: q.placeholder,
              })),
            );
          } else {
            setSelectedEventQuestions([]);
          }
        } catch {
          setSelectedEventQuestions([]);
        }

        // Fetch event registrations for quick-picking real attendee data
        try {
          const regs = await fetchEventRegistrationsAction(String(ev.id));
          setSelectedEventRegistrations(regs || []);
        } catch {
          setSelectedEventRegistrations([]);
        }
      } catch (err) {
        console.warn("[Printers] Could not fetch Bevy event detail:", err);
      } finally {
        setIsLoadingEventDetail(false);
      }
    },
    [],
  );

  // Force refresh Bevy events
  const handleRefreshEvents = React.useCallback(async () => {
    setIsRefreshingEvents(true);
    try {
      const res = await fetchPublishedEventsAction({ forceRefresh: true });
      if (res.success && res.events) {
        setPublishedEvents(res.events);
        writeClientEventsCache(res.events);
        toast.success(`Loaded ${res.events.length} chapter events from Bevy.`);

        if (selectedEvent) {
          const matched = res.events.find((e) => e.id === selectedEvent.id);
          if (matched) {
            void handleSelectEvent(matched, true);
          } else if (res.events.length > 0) {
            void handleSelectEvent(res.events[0], true);
          }
        } else if (res.events.length > 0) {
          void handleSelectEvent(res.events[0], true);
        }
      } else {
        toast.error(res.error || "Failed to refresh Bevy events.");
      }
    } catch {
      toast.error("Failed to refresh Bevy events.");
    } finally {
      setIsRefreshingEvents(false);
    }
  }, [handleSelectEvent, selectedEvent]);

  // Load Bevy events on mount
  React.useEffect(() => {
    let isMounted = true;

    async function loadEvents() {
      const cached = readClientEventsCache();
      if (cached && cached.length > 0) {
        if (isMounted) {
          setPublishedEvents(cached);
          setIsLoadingEvents(false);
          const initialMatch =
            (initialConfig.selected_event_id && cached.find((e) => e.id === initialConfig.selected_event_id)) ||
            cached[0];
          if (initialMatch) {
            void handleSelectEvent(initialMatch, false, true);
          }
        }
        return;
      }

      setIsLoadingEvents(true);
      try {
        const res = await fetchPublishedEventsAction();
        if (!isMounted) return;
        if (res.success && res.events) {
          setPublishedEvents(res.events);
          writeClientEventsCache(res.events);
          const initialMatch =
            (initialConfig.selected_event_id && res.events.find((e) => e.id === initialConfig.selected_event_id)) ||
            res.events[0];
          if (initialMatch) {
            void handleSelectEvent(initialMatch, false, true);
          }
        }
      } catch (err) {
        console.warn("[Printers] Failed to load Bevy events:", err);
      } finally {
        if (isMounted) {
          setIsLoadingEvents(false);
        }
      }
    }

    void loadEvents();
    return () => {
      isMounted = false;
    };
  }, [handleSelectEvent, initialConfig.selected_event_id]);

  // Sync printer configuration with Firestore live
  React.useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    void (async () => {
      try {
        const { subscribePrinterConfigDoc } = await import("@/lib/firestore/client");
        unsubscribe = subscribePrinterConfigDoc((updated) => {
          const normalized = normalizeConfig(updated);
          setConfig((prev) => ({
            ...normalized,
            selected_event_id: normalized.selected_event_id || prev.selected_event_id,
          }));
          setSavedConfig((prev) => ({
            ...normalized,
            selected_event_id: normalized.selected_event_id || prev.selected_event_id,
          }));
        });
      } catch (err) {
        console.warn("[Printers] Could not subscribe to printer config:", err);
      }
    })();
    return () => unsubscribe?.();
  }, [normalizeConfig]);

  // Listen to recent jobs
  React.useEffect(() => {
    if (!user) return;
    let unsubscribe: (() => void) | undefined;
    void (async () => {
      try {
        const { subscribeRecentPrintQueue } = await import("@/lib/firestore/client");
        unsubscribe = subscribeRecentPrintQueue(200, (jobs) => {
          setRecentJobs(jobs);
          setQueueLastFetchedAt(new Date());
        });
      } catch (err) {
        console.warn("[Printers] Could not subscribe to recent queue:", err);
      }
    })();
    return () => unsubscribe?.();
  }, [user]);

  // Force-refresh print queue history on demand
  const handleRefreshQueue = React.useCallback(async () => {
    setIsRefreshingQueue(true);
    try {
      const { fetchRecentPrintQueue } = await import("@/lib/firestore/client");
      const jobs = await fetchRecentPrintQueue(200);
      setRecentJobs(jobs);
      setQueueLastFetchedAt(new Date());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to refresh print queue.");
    } finally {
      setIsRefreshingQueue(false);
    }
  }, []);

  // Clear all pending jobs from the queue
  const handleClearPendingQueue = React.useCallback(async () => {
    setIsClearingQueue(true);
    try {
      const count = await clearPendingPrintQueue();
      setIsClearQueueDialogOpen(false);
      setQueuePage(1);
      if (count > 0) {
        toast.success(`Cleared ${count} queued print ${count === 1 ? "job" : "jobs"}.`);
      } else {
        toast.info("No pending jobs left in the queue.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to clear pending print queue.");
    } finally {
      setIsClearingQueue(false);
    }
  }, []);

  // Build active LabelTemplateData combining selected Bevy event + sample attendee overrides
  const activeSampleData = React.useMemo<LabelTemplateData>(() => {
    const custom = config.sample_data ?? {};
    const eventId = custom.eventId ?? selectedEvent?.id ?? config.selected_event_id ?? "132640";
    const attendeeId = custom.attendeeId ?? DEFAULT_SAMPLE_ATTENDEE.attendeeId;
    const ticketCode = custom.ticketCode ?? DEFAULT_SAMPLE_ATTENDEE.ticketCode;
    return {
      name: custom.name ?? DEFAULT_SAMPLE_ATTENDEE.name,
      email: custom.email ?? DEFAULT_SAMPLE_ATTENDEE.email,
      title: custom.title ?? DEFAULT_SAMPLE_ATTENDEE.title,
      company: custom.company ?? DEFAULT_SAMPLE_ATTENDEE.company,
      ticketType: custom.ticketType ?? DEFAULT_SAMPLE_ATTENDEE.ticketType,
      ticketName: custom.ticketName ?? DEFAULT_SAMPLE_ATTENDEE.ticketName,
      sessionTrack: custom.sessionTrack ?? DEFAULT_SAMPLE_ATTENDEE.sessionTrack,
      techStack: custom.techStack ?? DEFAULT_SAMPLE_ATTENDEE.techStack,
      eventTitle: custom.eventTitle ?? selectedEvent?.title ?? "DevFest Jakarta 2026",
      eventDate: custom.eventDate ?? selectedEvent?.formattedDate ?? "Sunday, Nov 01, 2026",
      eventTime: custom.eventTime ?? selectedEvent?.formattedTime ?? "07:45 AM - 05:00 PM",
      eventVenue: custom.eventVenue ?? selectedEvent?.venueName ?? "Gedung Sasono Utomo TMII",
      eventId,
      attendeeId,
      ticketCode,
      attendeeCode: custom.attendeeCode ?? ticketCode,
      qrPayload: `${eventId}:${attendeeId}`,
      checkinTime: custom.checkinTime ?? DEFAULT_SAMPLE_ATTENDEE.checkinTime,
    };
  }, [selectedEvent, config.selected_event_id, config.sample_data]);

  const handleSampleDataChange = React.useCallback((patch: Partial<LabelTemplateData>) => {
    setConfig((prev) => ({
      ...prev,
      sample_data: {
        ...(prev.sample_data ?? {}),
        ...patch,
      },
    }));
  }, []);

  const handleResetSampleData = React.useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      sample_data: undefined,
    }));
    toast.success("Sample data reset to default.");
  }, []);

  // Prints through the hidden iframe (browser print dialog, or silent with --kiosk-printing).
  const printInBrowser = React.useCallback(
    (renderedBodyHtml: string): Promise<void> =>
      new Promise<void>((resolve, reject) => {
        try {
          const iframe = printIframeRef.current;
          if (!iframe) {
            reject(new Error("Print iframe element not mounted."));
            return;
          }

          const fullHtml = buildPrintDocument(
            renderedBodyHtml,
            config.paper_width_mm,
            config.paper_height_mm,
            config.orientation,
          );

          // Defense-in-depth: strip scripts, active embeds, and inline event handlers before writing to print iframe.
          const parsedDoc = new DOMParser().parseFromString(fullHtml, "text/html");
          for (const el of parsedDoc.querySelectorAll("script, iframe, object, embed, base, meta[http-equiv]")) {
            el.remove();
          }
          for (const el of parsedDoc.querySelectorAll("*")) {
            for (const attr of Array.from(el.attributes)) {
              const name = attr.name.toLowerCase();
              const val = attr.value.trim().toLowerCase();
              if (
                name.startsWith("on") ||
                name === "srcdoc" ||
                ((name === "href" || name === "src" || name === "action" || name === "formaction") &&
                  (val.startsWith("javascript:") || val.startsWith("vbscript:") || val.startsWith("data:text/html")))
              ) {
                el.removeAttribute(attr.name);
              }
            }
          }
          const safeFullHtml = `<!DOCTYPE html>${parsedDoc.documentElement.outerHTML}`;

          const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
          if (!iframeDoc) {
            reject(new Error("Cannot access iframe document."));
            return;
          }

          iframeDoc.open();
          iframeDoc.write(safeFullHtml);
          iframeDoc.close();

          const images = Array.from(iframeDoc.querySelectorAll("img"));
          let printTriggered = false;
          const triggerPrint = () => {
            if (printTriggered) return;
            printTriggered = true;
            void (async () => {
              try {
                if (iframeDoc.fonts?.ready) {
                  await Promise.race([iframeDoc.fonts.ready, new Promise((r) => setTimeout(r, 400))]);
                }
                await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
                iframe.contentWindow?.focus();
                iframe.contentWindow?.print();
                setTimeout(() => resolve(), 600);
              } catch (err) {
                reject(err);
              }
            })();
          };

          const pendingImages = images.filter((img) => !img.complete);
          if (pendingImages.length > 0) {
            let timeoutId: ReturnType<typeof setTimeout> | undefined;
            const waitForImages = Promise.all(
              pendingImages.map(
                (img) =>
                  new Promise<void>((done) => {
                    img.addEventListener("load", () => done(), { once: true });
                    img.addEventListener("error", () => done(), { once: true });
                  }),
              ),
            );
            const timeout = new Promise<void>((done) => {
              timeoutId = setTimeout(done, 2500);
            });
            void Promise.race([waitForImages, timeout]).then(() => {
              if (timeoutId !== undefined) clearTimeout(timeoutId);
              triggerPrint();
            });
          } else {
            setTimeout(triggerPrint, 150);
          }
        } catch (err) {
          reject(err);
        }
      }),
    [config.paper_width_mm, config.paper_height_mm, config.orientation],
  );

  const buildDocument = React.useCallback(
    (renderedBodyHtml: string, widthMm?: number, heightMm?: number, orientation?: "portrait" | "landscape") =>
      buildPrintDocument(
        renderedBodyHtml,
        widthMm ?? config.paper_width_mm,
        heightMm ?? config.paper_height_mm,
        orientation ?? config.orientation,
      ),
    [config.paper_width_mm, config.paper_height_mm, config.orientation],
  );

  // This laptop's link to the queue: heartbeat to Firestore, claim jobs for idle printers, print through the worker.
  const {
    stationId,
    stationName,
    health: workerHealth,
    healthRef: workerHealthRef,
    isCheckingWorker,
    recheckWorker,
    stations,
    isLoadingStations,
    queueError,
    webBluetoothSupported,
    webBluetoothPrinters,
    connectWebBluetoothPrinter,
    disconnectWebBluetoothPrinter,
  } = usePrintStation({
    isStationRunning,
    userEmail: user?.email,
    selectedEventId: selectedEvent?.id || config.selected_event_id,
    buildDocument,
    widthMm: config.paper_width_mm,
    heightMm: config.paper_height_mm,
    orientation: config.orientation,
    bluetoothDensity: config.bluetooth_density,
    bluetoothGapMm: config.bluetooth_gap_mm,
    printInBrowser,
    recentJobs,
  });

  const hasConnectedWebBluetooth = webBluetoothPrinters.some((p) => p.connected && p.device.gatt?.connected);

  // Prints right now on this laptop, outside the queue (test print while the station is off). Returns the printer used.
  const executeSilentPrint = React.useCallback(
    async (renderedBodyHtml: string, attendeeName?: string): Promise<string | null> => {
      if (workerHealthRef.current) {
        const result = await printViaWorker({
          html: buildDocument(renderedBodyHtml),
          widthMm: config.paper_width_mm,
          heightMm: config.paper_height_mm,
          attendeeName: attendeeName || activeSampleData.name,
          density: config.bluetooth_density,
          gapMm: config.bluetooth_gap_mm,
        });
        return result.printer;
      }
      const activeWebBle = webBluetoothPrinters.find((p) => p.connected && p.device.gatt?.connected);
      if (activeWebBle) {
        await printViaWebBluetooth(activeWebBle, {
          html: buildDocument(renderedBodyHtml),
          widthMm: config.paper_width_mm,
          heightMm: config.paper_height_mm,
          density: config.bluetooth_density,
          gapMm: config.bluetooth_gap_mm,
        });
        return `${activeWebBle.name} (Web BLE)`;
      }
      await printInBrowser(renderedBodyHtml);
      return BROWSER_PRINTER_NAME;
    },
    [
      workerHealthRef,
      webBluetoothPrinters,
      buildDocument,
      printInBrowser,
      config.paper_width_mm,
      config.paper_height_mm,
      config.bluetooth_density,
      config.bluetooth_gap_mm,
      activeSampleData.name,
    ],
  );

  // Handle Preset Selection
  const handlePresetChange = (presetId: string) => {
    setSelectedPreset(presetId);
    const found = CLABEL_PAPER_PRESETS.find((p) => p.id === presetId);
    if (found) {
      setConfig((prev) => {
        const nextWidth = prev.orientation === "portrait" ? found.heightMm : found.widthMm;
        const nextHeight = prev.orientation === "portrait" ? found.widthMm : found.heightMm;
        return {
          ...prev,
          paper_width_mm: nextWidth,
          paper_height_mm: nextHeight,
          template_html: syncTemplateDimensions(prev.template_html, nextWidth, nextHeight, prev.orientation),
          shipping_template_html: syncShippingTemplateDimensions(
            prev.shipping_template_html || "",
            nextWidth,
            nextHeight,
            prev.orientation,
          ),
          inventory_template_html: syncInventoryTemplateDimensions(
            prev.inventory_template_html || "",
            nextWidth,
            nextHeight,
            prev.orientation,
          ),
        };
      });
    }
  };

  // Handle Orientation Change
  const handleOrientationChange = (nextOrientation: "portrait" | "landscape") => {
    setConfig((prev) => {
      const shouldSwap =
        (nextOrientation === "portrait" && prev.paper_width_mm > prev.paper_height_mm) ||
        (nextOrientation === "landscape" && prev.paper_height_mm > prev.paper_width_mm);
      const nextWidth = shouldSwap ? prev.paper_height_mm : prev.paper_width_mm;
      const nextHeight = shouldSwap ? prev.paper_width_mm : prev.paper_height_mm;
      return {
        ...prev,
        orientation: nextOrientation,
        paper_width_mm: nextWidth,
        paper_height_mm: nextHeight,
        template_html: syncTemplateDimensions(prev.template_html, nextWidth, nextHeight, nextOrientation),
        shipping_template_html: syncShippingTemplateDimensions(
          prev.shipping_template_html || "",
          nextWidth,
          nextHeight,
          nextOrientation,
        ),
        inventory_template_html: syncInventoryTemplateDimensions(
          prev.inventory_template_html || "",
          nextWidth,
          nextHeight,
          nextOrientation,
        ),
      };
    });
  };

  // Handle Custom Width/Height Change
  const handleDimensionChange = (dimension: "width" | "height", value: number) => {
    setConfig((prev) => {
      const nextWidth = dimension === "width" ? value : prev.paper_width_mm;
      const nextHeight = dimension === "height" ? value : prev.paper_height_mm;
      return {
        ...prev,
        paper_width_mm: nextWidth,
        paper_height_mm: nextHeight,
        template_html: syncTemplateDimensions(prev.template_html, nextWidth, nextHeight, prev.orientation),
        shipping_template_html: syncShippingTemplateDimensions(
          prev.shipping_template_html || "",
          nextWidth,
          nextHeight,
          prev.orientation,
        ),
        inventory_template_html: syncInventoryTemplateDimensions(
          prev.inventory_template_html || "",
          nextWidth,
          nextHeight,
          prev.orientation,
        ),
      };
    });
  };

  // Dirty check comparing active config against savedConfig
  const isDirty = React.useMemo(() => {
    return (
      config.paper_width_mm !== savedConfig.paper_width_mm ||
      config.paper_height_mm !== savedConfig.paper_height_mm ||
      config.orientation !== savedConfig.orientation ||
      config.auto_print_on_checkin !== savedConfig.auto_print_on_checkin ||
      (config.bluetooth_density ?? 8) !== (savedConfig.bluetooth_density ?? 8) ||
      (config.bluetooth_gap_mm ?? 2) !== (savedConfig.bluetooth_gap_mm ?? 2) ||
      config.template_html !== savedConfig.template_html ||
      (config.shipping_template_html || "") !== (savedConfig.shipping_template_html || "") ||
      (config.inventory_template_html || "") !== (savedConfig.inventory_template_html || "") ||
      JSON.stringify(config.inventory_label_config ?? null) !==
        JSON.stringify(savedConfig.inventory_label_config ?? null) ||
      (config.selected_event_id || "") !== (savedConfig.selected_event_id || "") ||
      JSON.stringify(config.sample_data ?? null) !== JSON.stringify(savedConfig.sample_data ?? null)
    );
  }, [config, savedConfig]);

  // Discard unsaved changes
  const handleDiscardChanges = React.useCallback(() => {
    setConfig(savedConfig);
    const matchedPreset = CLABEL_PAPER_PRESETS.find(
      (p) =>
        (p.widthMm === savedConfig.paper_width_mm && p.heightMm === savedConfig.paper_height_mm) ||
        (p.heightMm === savedConfig.paper_width_mm && p.widthMm === savedConfig.paper_height_mm),
    );
    if (matchedPreset) {
      setSelectedPreset(matchedPreset.id);
    }
    if (savedConfig.selected_event_id) {
      const matchedEvent = publishedEvents.find((e) => e.id === savedConfig.selected_event_id);
      if (matchedEvent) {
        setSelectedEvent(matchedEvent);
      }
    }
    toast.info("Discarded unsaved printer settings.");
  }, [savedConfig, publishedEvents]);

  // Save Settings
  const handleSaveConfig = async () => {
    const draftLogoUrl = config.inventory_label_config?.logoUrl;
    if (draftLogoUrl?.trim() && !isValidInventoryLogoUrl(draftLogoUrl)) {
      toast.error("Please enter a valid Inventory Logo URL before saving.");
      return;
    }
    setIsSaving(true);
    try {
      const nextToSave: PrinterConfig = {
        ...config,
        inventory_label_config: normalizeInventoryLabelConfig(config.inventory_label_config),
        selected_event_id: selectedEvent?.id || config.selected_event_id,
        updated_by: user?.email || user?.name || "Organizer",
      };
      const res = await savePrinterConfigAction(nextToSave);
      if (res.success) {
        setConfig(nextToSave);
        setSavedConfig(nextToSave);
        toast.success("Printer settings saved successfully.");
      } else {
        toast.error(res.error || "Failed to save settings.");
      }
    } catch {
      toast.error("An unexpected error occurred while saving.");
    } finally {
      setIsSaving(false);
    }
  };

  // Save current shipping label HTML as the organization default (and active shipping template)
  const handleSaveShippingAsDefault = async () => {
    setIsSavingShippingDefault(true);
    try {
      const currentShippingHtml =
        config.shipping_template_html?.trim() ||
        buildDefaultShippingLabelTemplate(config.paper_width_mm, config.paper_height_mm, config.orientation);
      const nextToSave: PrinterConfig = {
        ...config,
        shipping_template_html: currentShippingHtml,
        shipping_default_template_html: currentShippingHtml,
        inventory_label_config: isValidInventoryLogoUrl(config.inventory_label_config?.logoUrl)
          ? normalizeInventoryLabelConfig(config.inventory_label_config)
          : savedConfig.inventory_label_config,
        selected_event_id: selectedEvent?.id || config.selected_event_id,
        updated_by: user?.email || user?.name || "Organizer",
      };
      const res = await savePrinterConfigAction(nextToSave);
      if (res.success) {
        setConfig((prev) => ({
          ...nextToSave,
          inventory_label_config: isValidInventoryLogoUrl(prev.inventory_label_config?.logoUrl)
            ? nextToSave.inventory_label_config
            : prev.inventory_label_config,
        }));
        setSavedConfig(nextToSave);
        toast.success("Saved current Shipping Label template as default.");
      } else {
        toast.error(res.error || "Failed to save default shipping label template.");
      }
    } catch {
      toast.error("An unexpected error occurred while saving default shipping template.");
    } finally {
      setIsSavingShippingDefault(false);
    }
  };

  const handleTestPrintShipping = async (renderedHtml: string, sampleName: string) => {
    try {
      const jobPayload = {
        event_id: String(activeSampleData.eventId),
        attendee_id: activeSampleData.attendeeId,
        registration_id: "test-shipping-reg",
        member_name: sampleName,
        member_title: "Shipping Label Test",
        member_company: "GDG Jakarta",
        qr_payload: "",
        rendered_html: renderedHtml,
        paper_width_mm: config.paper_width_mm,
        paper_height_mm: config.paper_height_mm,
        orientation: config.orientation,
        job_type: "shipping_label" as const,
      };
      if (isStationRunning || anyStationTakingJobs) {
        const res = await enqueuePrintJobAction(jobPayload, { forceNewJob: true });
        if (!res.success) throw new Error(res.error || "Could not queue shipping label test print.");
        toast.success("Shipping label test print queued.");
        return;
      }
      if (workerHealthRef.current || hasConnectedWebBluetooth) {
        const printedOn = await executeSilentPrint(renderedHtml, sampleName);
        if (stationId) {
          await enqueuePrintJobAction(jobPayload, {
            printedBy: { stationId, stationName, printer: printedOn },
            forceNewJob: true,
          });
        }
        toast.success(`Shipping label sent to ${printedOn ?? "the default printer"}.`);
        return;
      }
      const res = await enqueuePrintJobAction(jobPayload, { forceNewJob: true });
      if (!res.success) throw new Error(res.error || "Could not queue shipping label test print.");
      toast.warning("Shipping label queued, but no print station is running.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Shipping label test print failed.");
    }
  };

  // Save current inventory label HTML and configurator settings as organization default
  const handleSaveInventoryAsDefault = async () => {
    const draftLogoUrl = config.inventory_label_config?.logoUrl;
    if (draftLogoUrl?.trim() && !isValidInventoryLogoUrl(draftLogoUrl)) {
      toast.error("Please enter a valid Inventory Logo URL before saving.");
      return;
    }
    setIsSavingInventoryDefault(true);
    try {
      const currentInventoryHtml =
        config.inventory_template_html?.trim() ||
        buildDefaultInventoryLabelTemplate(config.paper_width_mm, config.paper_height_mm, config.orientation);
      const currentInventoryConfig = normalizeInventoryLabelConfig(config.inventory_label_config);
      const nextToSave: PrinterConfig = {
        ...config,
        inventory_template_html: currentInventoryHtml,
        inventory_default_template_html: currentInventoryHtml,
        inventory_label_config: currentInventoryConfig,
        selected_event_id: selectedEvent?.id || config.selected_event_id,
        updated_by: user?.email || user?.name || "Organizer",
      };
      const res = await savePrinterConfigAction(nextToSave);
      if (res.success) {
        setConfig(nextToSave);
        setSavedConfig(nextToSave);
        toast.success("Saved current Inventory Label template as default.");
      } else {
        toast.error(res.error || "Failed to save default inventory label template.");
      }
    } catch {
      toast.error("An unexpected error occurred while saving default inventory template.");
    } finally {
      setIsSavingInventoryDefault(false);
    }
  };

  const handleSaveInventoryCustomTagPresets = async (nextTags: string[]): Promise<boolean> => {
    const normalized = normalizeInventoryTagPresets(nextTags);
    const nextToSave: PrinterConfig = {
      ...config,
      inventory_tag_presets: normalized,
      selected_event_id: selectedEvent?.id || config.selected_event_id,
      updated_by: user?.email || user?.name || "Organizer",
    };
    const res = await savePrinterConfigAction(nextToSave);
    if (res.success) {
      setConfig(nextToSave);
      setSavedConfig(nextToSave);
      toast.success("Updated Inventory Label presets.");
      return true;
    }
    toast.error(res.error || "Failed to save Inventory Label presets.");
    return false;
  };

  const handleSaveInventoryCustomPresets = async (
    nextPresets: InventoryLogoPreset[],
    nextLabelConfig?: InventoryLabelConfig,
  ): Promise<boolean> => {
    const normalized = normalizeInventoryLogoPresets(nextPresets);
    const nextToSave: PrinterConfig = {
      ...config,
      inventory_logo_presets: normalized,
      ...(nextLabelConfig ? { inventory_label_config: normalizeInventoryLabelConfig(nextLabelConfig) } : {}),
      selected_event_id: selectedEvent?.id || config.selected_event_id,
      updated_by: user?.email || user?.name || "Organizer",
    };
    const res = await savePrinterConfigAction(nextToSave);
    if (res.success) {
      setConfig(nextToSave);
      setSavedConfig(nextToSave);
      toast.success("Updated Inventory Logo presets.");
      return true;
    }
    toast.error(res.error || "Failed to save Inventory Logo presets.");
    return false;
  };

  // Print one or more copies of an inventory label through the active station, local worker, Web BLE, or queue
  const handlePrintInventoryLabel = async (
    renderedHtml: string,
    itemName: string,
    labelTag: string,
    copies: number,
  ) => {
    try {
      const safeCopies = Math.max(1, Math.min(20, Math.round(copies) || 1));
      const cleanTag = labelTag.trim();
      const jobPayload = {
        // Must be empty string so Firestore rules isValidOptionalEventRef accepts non-event inventory jobs.
        event_id: "",
        attendee_id: "inventory",
        registration_id: "inventory-label",
        member_name: itemName.trim() || "Inventory Item",
        member_title: cleanTag ? `${cleanTag} • Inventory Label` : "Inventory Label",
        member_company: "GDG Jakarta",
        qr_payload: "",
        rendered_html: renderedHtml,
        paper_width_mm: config.paper_width_mm,
        paper_height_mm: config.paper_height_mm,
        orientation: config.orientation,
        job_type: "inventory_label" as const,
      };
      const copiesLabel = `${safeCopies} inventory ${safeCopies === 1 ? "label" : "labels"}`;

      if (isStationRunning || anyStationTakingJobs) {
        for (let i = 0; i < safeCopies; i += 1) {
          const res = await enqueuePrintJobAction(jobPayload, { forceNewJob: true });
          if (!res.success) throw new Error(res.error || "Could not queue inventory label print job.");
        }
        toast.success(`Queued ${copiesLabel} for printing.`);
        return;
      }

      if (workerHealthRef.current) {
        const result = await printViaWorker({
          html: buildDocument(renderedHtml),
          widthMm: config.paper_width_mm,
          heightMm: config.paper_height_mm,
          copies: safeCopies,
          attendeeName: jobPayload.member_name,
          density: config.bluetooth_density,
          gapMm: config.bluetooth_gap_mm,
        });
        if (stationId) {
          await enqueuePrintJobAction(jobPayload, {
            printedBy: { stationId, stationName, printer: result.printer },
            forceNewJob: true,
          });
        }
        toast.success(`Sent ${copiesLabel} to ${result.printer ?? "the default printer"}.`);
        return;
      }

      if (hasConnectedWebBluetooth) {
        let printedOn: string | null = null;
        for (let i = 0; i < safeCopies; i += 1) {
          printedOn = await executeSilentPrint(renderedHtml, jobPayload.member_name);
          if (stationId) {
            await enqueuePrintJobAction(jobPayload, {
              printedBy: { stationId, stationName, printer: printedOn },
              forceNewJob: true,
            });
          }
        }
        toast.success(`Sent ${copiesLabel} to ${printedOn ?? "the Bluetooth printer"}.`);
        return;
      }

      for (let i = 0; i < safeCopies; i += 1) {
        const res = await enqueuePrintJobAction(jobPayload, { forceNewJob: true });
        if (!res.success) throw new Error(res.error || "Could not queue inventory label print job.");
      }
      toast.warning(
        safeCopies === 1
          ? "Inventory label queued, but no print station is running."
          : `${copiesLabel} queued, but no print station is running.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Inventory label print failed.");
    }
  };

  const handleToggleStationRunning = React.useCallback(() => {
    if (!isStationRunning && !workerHealth && !hasConnectedWebBluetooth) {
      toast.warning(
        `Open ${PRINT_STATION_APP_NAME} or pair a Bluetooth CT221B printer first so badges print without browser dialogs.`,
      );
      setIsSetupDialogOpen(true);
      return;
    }
    setIsStationRunning((prev) => {
      const next = !prev;
      if (next) {
        toast.success(`Print Station started on ${stationName}.`);
      } else {
        toast.info("Print Station stopped on this laptop.");
      }
      return next;
    });
  }, [isStationRunning, workerHealth, hasConnectedWebBluetooth, stationName, setIsStationRunning]);

  const anyStationTakingJobs = stations.some((station) => station.station_running && isPrintStationOnline(station));

  // Run Test Print
  const handleTestPrint = async () => {
    try {
      const renderedHtml = renderLabelTemplate(config.template_html || DEFAULT_LABEL_TEMPLATE, activeSampleData);
      const jobPayload = {
        event_id: String(activeSampleData.eventId),
        attendee_id: activeSampleData.attendeeId,
        registration_id: "test-reg-id",
        member_name: activeSampleData.name,
        member_title: activeSampleData.title,
        member_company: activeSampleData.company,
        qr_payload: activeSampleData.qrPayload,
        rendered_html: renderedHtml,
        paper_width_mm: config.paper_width_mm,
        paper_height_mm: config.paper_height_mm,
        orientation: config.orientation,
      };

      // If this laptop or any other online Print Station is running, route through Firestore so a real printer claims it.
      if (isStationRunning || anyStationTakingJobs) {
        const res = await enqueuePrintJobAction(jobPayload, { forceNewJob: true });
        if (!res.success) throw new Error(res.error || "Could not queue the test print.");
        toast.success("Test print queued for an active print station.");
        return;
      }

      // No station is running anywhere, but this laptop has a direct local Worker or Web BLE printer: print directly.
      if (workerHealthRef.current || hasConnectedWebBluetooth) {
        const printedOn = await executeSilentPrint(renderedHtml, activeSampleData.name);
        if (stationId) {
          await enqueuePrintJobAction(jobPayload, {
            printedBy: { stationId, stationName, printer: printedOn },
            forceNewJob: true,
          });
        }
        toast.success(`Test print sent to ${printedOn ?? "the default printer"}.`);
        return;
      }

      // No local printer and no online station: queue as pending instead of falsely marking "Printed" via browser dialog.
      const res = await enqueuePrintJobAction(jobPayload, { forceNewJob: true });
      if (!res.success) throw new Error(res.error || "Could not queue the test print.");
      toast.warning("Test print queued, but no print station is running. Start Print Station on a connected Mac.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Test print failed");
    }
  };

  // Reprint = a fresh job in the queue, so it gets assigned to a printer and logged like any other.
  const handleReprint = async (job: PrintJob) => {
    const res = await enqueuePrintJobAction(
      {
        event_id: job.event_id,
        attendee_id: job.attendee_id,
        registration_id: job.registration_id,
        member_name: job.member_name,
        member_title: job.member_title,
        member_company: job.member_company,
        qr_payload: job.qr_payload,
        rendered_html: job.rendered_html,
        paper_width_mm: job.paper_width_mm ?? config.paper_width_mm,
        paper_height_mm: job.paper_height_mm ?? config.paper_height_mm,
        orientation: job.orientation ?? config.orientation,
        job_type: job.job_type,
      },
      { forceNewJob: true },
    );
    if (!res.success) {
      toast.error(res.error || "Could not queue the reprint.");
      return;
    }
    if (anyStationTakingJobs) toast.success(`Reprint queued for ${job.member_name}.`);
    else toast.warning(`Reprint queued for ${job.member_name}, but no print station is running.`);
  };

  const handleRetry = async (job: PrintJob) => {
    try {
      await retryPrintJob(job.id);
      toast.success(`Retrying ${job.member_name}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not retry the job.");
    }
  };

  const handleCancelQueuedJob = async (job: PrintJob) => {
    try {
      const cancelled = await cancelQueuedPrintJob(job.id);
      if (cancelled) {
        toast.info(`Cancelled queued badge for ${job.member_name}.`);
      } else {
        toast.warning("This print job was already claimed or finished.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not cancel queued print job.");
    }
  };

  const pendingJobsCount = recentJobs.filter((j) => j.status === "pending").length;
  const failedJobsCount = recentJobs.filter((j) => j.status === "failed").length;
  const completedJobsCount = recentJobs.filter((j) => j.status === "completed").length;
  const isLoadingQueue = queueLastFetchedAt === null && !queueError;

  return (
    <div className="flex flex-col gap-5">
      {/* Invisible iframe for silent printing */}
      <iframe
        ref={printIframeRef}
        title="Silent Print Frame"
        sandbox="allow-same-origin allow-modals"
        style={{
          position: "fixed",
          right: "-9999px",
          bottom: "-9999px",
          width: "1px",
          height: "1px",
          border: "none",
        }}
      />

      {/* Dashboard Header (matches /dashboard/organizer) */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1">
          <div className="font-semibold text-2xl text-foreground tracking-tight sm:text-3xl">
            Thermal Printers & Label Station
          </div>
          <p className="text-muted-foreground text-sm">
            Configure Clabel 221B badge roll dimensions, customize label templates, and run the automated print station
            with <strong>{PRINT_STATION_APP_NAME}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:flex-nowrap">
          <PrintWorkerStatus
            health={workerHealth}
            isChecking={isCheckingWorker}
            onRecheck={() => void recheckWorker()}
            onOpenSetupGuide={() => setIsSetupDialogOpen(true)}
          />

          <InstallPrintWorkerDialog
            health={workerHealth}
            onRecheck={() => void recheckWorker()}
            open={isSetupDialogOpen}
            onOpenChange={setIsSetupDialogOpen}
            webBluetoothSupported={webBluetoothSupported}
            webBluetoothPrinters={webBluetoothPrinters}
            onConnectWebBluetooth={connectWebBluetoothPrinter}
            onDisconnectWebBluetooth={disconnectWebBluetoothPrinter}
            onTestPrint={handleTestPrint}
          />

          <Button size="sm" variant="outline" onClick={handleTestPrint} className="gap-1.5">
            <Printer className="size-3.5" />
            Test Print
          </Button>

          <div className="hidden h-5 w-px bg-border sm:block" aria-hidden="true" />

          <Button
            size="sm"
            variant={
              isStationRunning ? "destructive" : workerHealth || hasConnectedWebBluetooth ? "default" : "outline"
            }
            onClick={handleToggleStationRunning}
            className="gap-1.5"
          >
            {isStationRunning ? (
              <>
                <Square className="size-3.5 fill-current" />
                Stop Station
              </>
            ) : (
              <>
                <Play className="size-3.5 fill-current" />
                Start Station
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Diagnostic / Permission / Worker Disconnected Banners */}
      {queueError && (
        <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-rose-700 text-xs dark:text-rose-300">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <div className="min-w-0 space-y-0.5">
            <div className="font-semibold">Print Queue Access Error</div>
            <div className="break-words">{queueError}</div>
          </div>
        </div>
      )}

      {isStationRunning && !workerHealth && !hasConnectedWebBluetooth && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-amber-800 text-xs dark:text-amber-300">
          <div className="flex min-w-0 items-center gap-2">
            <AlertTriangle className="size-4 shrink-0" />
            <span>
              <strong>{PRINT_STATION_APP_NAME} is not responding on port 17777.</strong> Queue claiming is paused on
              this laptop so badges don&apos;t pop up browser print dialogs. Open {PRINT_STATION_APP_NAME} from your
              Menu Bar or Applications folder to resume.
            </span>
          </div>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setIsSetupDialogOpen(true)}>
            Setup &amp; Launch Guide
          </Button>
        </div>
      )}

      {workerHealth && isWorkerVersionOutdated(workerHealth.version) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-amber-800 text-xs dark:text-amber-300">
          <div className="flex min-w-0 items-center gap-2">
            <AlertTriangle className="size-4 shrink-0" />
            <span>
              <strong>Legacy Print Worker v{workerHealth.version} detected.</strong> Upgrade to{" "}
              <strong>
                {PRINT_STATION_APP_NAME} v{MIN_PRINT_WORKER_VERSION}
              </strong>{" "}
              for zero-Terminal Menu Bar controls, Notch Dynamic Island live print status, and dual-printer hardware
              deduplication.
            </span>
          </div>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setIsSetupDialogOpen(true)}>
            Upgrade to Menu Bar App
          </Button>
        </div>
      )}

      {/* KPI Summary Cards (matches /dashboard/organizer GDGKpiCards) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Card 1: Station Listener Status */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Print Station Status</CardTitle>
            <CardAction>
              <Radio
                className={`size-4 ${isStationRunning ? "animate-pulse text-emerald-600" : "text-muted-foreground"}`}
              />
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-3xl text-foreground leading-none tracking-tight">
                {isStationRunning ? "Listening" : "Idle"}
              </span>
              {isStationRunning ? (
                <Badge className="rounded-sm border-emerald-600/50 bg-emerald-500/10 px-1.5 font-normal text-emerald-700 text-xs dark:border-emerald-800/50 dark:bg-emerald-500/15 dark:text-emerald-300">
                  Live Queue
                </Badge>
              ) : (
                <Badge variant="outline" className="rounded-sm px-1.5 font-normal text-muted-foreground text-xs">
                  Standby
                </Badge>
              )}
            </div>
            <div className="mt-2 text-right text-muted-foreground text-xs">
              {isStationRunning
                ? workerHealth
                  ? `Taking jobs as ${stationName} (${workerHealth.printers.length} ${workerHealth.printers.length === 1 ? "printer" : "printers"})`
                  : `Waiting for ${PRINT_STATION_APP_NAME} on this Mac`
                : workerHealth
                  ? `${PRINT_STATION_APP_NAME} ready — click Start Print Station`
                  : `Launch ${PRINT_STATION_APP_NAME} & click Start Print Station`}
            </div>
          </CardContent>
        </Card>

        {/* Card 2: Active Roll Size */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Active Label Format</CardTitle>
            <CardAction>
              <Maximize2 className="size-4 text-muted-foreground" />
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-3xl text-foreground leading-none tracking-tight">
                {config.paper_width_mm} × {config.paper_height_mm} mm
              </span>
              <Badge className="rounded-sm border-blue-600/50 bg-blue-500/10 px-1.5 font-normal text-blue-700 text-xs capitalize dark:border-blue-800/50 dark:bg-blue-500/15 dark:text-blue-300">
                {config.orientation}
              </Badge>
            </div>
            <div className="mt-2 text-right text-muted-foreground text-xs">Clabel 221B Direct Thermal (203 DPI)</div>
          </CardContent>
        </Card>

        {/* Card 3: Print Queue Activity */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Print Queue Activity</CardTitle>
            <CardAction>
              <Activity className="size-4 text-muted-foreground" />
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col">
            <div className="flex flex-wrap items-center gap-2">
              {isLoadingQueue || isRefreshingQueue ? (
                <>
                  <Shimmer className="h-8 w-14" />
                  <Shimmer className="h-5 w-20 rounded-sm" />
                </>
              ) : (
                <>
                  <span className="font-bold text-3xl text-foreground leading-none tracking-tight">
                    {completedJobsCount}
                  </span>
                  <Badge
                    className={
                      pendingJobsCount > 0
                        ? "rounded-sm border-amber-600/50 bg-amber-500/10 px-1.5 font-normal text-amber-700 text-xs dark:border-amber-800/50 dark:bg-amber-500/15 dark:text-amber-300"
                        : "rounded-sm border-emerald-600/50 bg-emerald-500/10 px-1.5 font-normal text-emerald-700 text-xs dark:border-emerald-800/50 dark:bg-emerald-500/15 dark:text-emerald-300"
                    }
                  >
                    {pendingJobsCount} Pending
                  </Badge>
                </>
              )}
            </div>
            <div className="mt-2 text-right text-muted-foreground text-xs">Badges printed in recent queue</div>
          </CardContent>
        </Card>
      </div>

      <PrintStationsCard stations={stations} ownStationId={stationId} jobs={recentJobs} isLoading={isLoadingStations} />

      {/* Main Content Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="flex flex-col gap-5">
        <div className="flex min-w-0 items-center justify-between">
          <TabsList className="w-full max-w-full justify-start overflow-x-auto scrollbar-none tabs-scroll-fade sm:w-fit">
            <TabsTrigger value="editor" className="shrink-0 gap-1.5">
              <Code2 className="size-3.5" />
              Badge Template &amp; Size
            </TabsTrigger>
            <TabsTrigger value="shipping" className="shrink-0 gap-1.5">
              <Package className="size-3.5" />
              Shipping Labels
            </TabsTrigger>
            <TabsTrigger value="inventory" className="shrink-0 gap-1.5">
              <Tag className="size-3.5" />
              Inventory Labels
            </TabsTrigger>
            <TabsTrigger value="queue" className="shrink-0 gap-1.5">
              <Clock className="size-3.5" />
              Print Queue
            </TabsTrigger>
            <TabsTrigger value="instructions" className="shrink-0 gap-1.5">
              <Laptop className="size-3.5" />
              Station Setup
            </TabsTrigger>
          </TabsList>
        </div>

        {/* TAB 1: TEMPLATE & SIZE */}
        <TabsContent value="editor" className="mt-0 flex flex-col gap-5">
          {/* Top Configuration Row: Target Bevy Event + Paper & Roll Sizing */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* Target Bevy Event Card */}
            <Card className="xl:col-span-6">
              <CardHeader>
                <CardTitle>Target Bevy Event</CardTitle>
                <CardDescription>
                  Select a Bevy chapter event to populate event data (<code>[[EventName]]</code>,{" "}
                  <code>[[eventId]]</code>, <code>[[EventDate]]</code>, <code>[[EventVenue]]</code>, and QR payload) for
                  live preview and test prints.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <PublishedEventSelector
                  events={publishedEvents}
                  selectedEventId={selectedEvent?.id}
                  onSelectEvent={(ev) => void handleSelectEvent(ev)}
                  isLoading={isLoadingEvents}
                  isLoadingDetail={isLoadingEventDetail}
                  onRefresh={() => void handleRefreshEvents()}
                  isRefreshing={isRefreshingEvents}
                />

                {selectedEvent && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border bg-muted/20 px-3.5 py-2.5 text-muted-foreground text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                      <Badge variant="outline" className="font-mono text-[10px]">
                        ID #{selectedEvent.id}
                      </Badge>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="size-3.5 text-sky-600 dark:text-sky-400" />
                      {selectedEvent.formattedDate}
                      {selectedEvent.formattedTime ? ` • ${selectedEvent.formattedTime}` : ""}
                    </span>
                    {selectedEvent.venueName && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                        {selectedEvent.venueName}
                      </span>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/20 p-3.5">
                  <div className="min-w-0 space-y-0.5">
                    <Label className="cursor-pointer font-medium text-sm" htmlFor="auto-print-switch">
                      Global Auto-Print on Check-in
                    </Label>
                    <p className="text-muted-foreground text-xs">
                      Automatically enqueue a badge print job whenever an attendee is checked in on Bevy.
                    </p>
                  </div>
                  <Switch
                    id="auto-print-switch"
                    checked={config.auto_print_on_checkin}
                    onCheckedChange={(checked) => setConfig((prev) => ({ ...prev, auto_print_on_checkin: checked }))}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Clabel 221B Paper & Roll Sizing Card */}
            <Card className="xl:col-span-6">
              <CardHeader>
                <CardTitle>Clabel 221B Paper & Roll Sizing</CardTitle>
                <CardDescription>
                  Select a preset or enter custom thermal sticker roll dimensions in millimeters.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label className="text-xs font-medium">Standard Preset</Label>
                    <Select value={selectedPreset} onValueChange={handlePresetChange}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Select paper preset" />
                      </SelectTrigger>
                      <SelectContent>
                        {CLABEL_PAPER_PRESETS.map((preset) => (
                          <SelectItem key={preset.id} value={preset.id}>
                            {preset.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-medium">Orientation</Label>
                    <Select value={config.orientation} onValueChange={handleOrientationChange}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Orientation" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="landscape">Landscape (Horizontal)</SelectItem>
                        <SelectItem value="portrait">Portrait (Vertical)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-medium">Width (mm)</Label>
                    <Input
                      type="number"
                      min={15}
                      max={150}
                      value={config.paper_width_mm}
                      onChange={(e) => handleDimensionChange("width", Number(e.target.value) || 50)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-medium">Height (mm)</Label>
                    <Input
                      type="number"
                      min={15}
                      max={150}
                      value={config.paper_height_mm}
                      onChange={(e) => handleDimensionChange("height", Number(e.target.value) || 30)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 border-t pt-3">
                  <div className="space-y-1.5">
                    <Label className="flex items-center gap-1.5 text-xs font-medium">
                      <Bluetooth className="size-3 text-blue-500" />
                      BT Darkness (1–15)
                    </Label>
                    <Input
                      type="number"
                      min={1}
                      max={15}
                      value={config.bluetooth_density ?? 8}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          bluetooth_density: Math.max(1, Math.min(15, Number(e.target.value) || 8)),
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">BT Label Gap (mm)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={10}
                      value={config.bluetooth_gap_mm ?? 2}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          bluetooth_gap_mm: Math.max(0, Math.min(10, Number(e.target.value) || 2)),
                        }))
                      }
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Side-by-Side Monaco HTML Source Code Editor & Live Preview Card (matches Email Templates) */}
          <Card>
            <CardHeader>
              <CardTitle>Label HTML Template &amp; Live Preview</CardTitle>
              <CardDescription>
                Edit the HTML source code and CSS styles directly, drag &amp; drop tokens, and preview your thermal
                badge in real time.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <LabelHtmlEditorPreview
                value={config.template_html}
                onChange={(nextHtml) => setConfig((prev) => ({ ...prev, template_html: nextHtml }))}
                sampleData={activeSampleData}
                onSampleDataChange={handleSampleDataChange}
                onResetSampleData={handleResetSampleData}
                widthMm={config.paper_width_mm}
                heightMm={config.paper_height_mm}
                orientation={config.orientation}
                customQuestions={selectedEventQuestions}
                registrations={selectedEventRegistrations}
                eventTitle={selectedEvent?.title}
                eventId={selectedEvent?.id}
              />
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: SHIPPING LABEL TEMPLATE */}
        <TabsContent value="shipping" className="mt-0">
          <ShippingLabelEditorTab
            value={config.shipping_template_html || ""}
            customDefaultHtml={config.shipping_default_template_html}
            onChange={(nextHtml) => setConfig((prev) => ({ ...prev, shipping_template_html: nextHtml }))}
            onSaveAsDefault={handleSaveShippingAsDefault}
            isSavingDefault={isSavingShippingDefault}
            onTestPrint={handleTestPrintShipping}
            widthMm={config.paper_width_mm}
            heightMm={config.paper_height_mm}
            orientation={config.orientation}
          />
        </TabsContent>

        {/* TAB 3: INVENTORY LABEL TEMPLATE */}
        <TabsContent value="inventory" className="mt-0">
          <InventoryLabelEditorTab
            value={config.inventory_template_html || ""}
            customDefaultHtml={config.inventory_default_template_html}
            labelConfig={config.inventory_label_config ?? DEFAULT_INVENTORY_LABEL_CONFIG}
            customPresets={config.inventory_logo_presets}
            customTagPresets={config.inventory_tag_presets}
            onSaveCustomTagPresets={handleSaveInventoryCustomTagPresets}
            onSaveCustomPresets={handleSaveInventoryCustomPresets}
            onChangeHtml={(nextHtml) => setConfig((prev) => ({ ...prev, inventory_template_html: nextHtml }))}
            onChangeConfig={(nextConfig) => setConfig((prev) => ({ ...prev, inventory_label_config: nextConfig }))}
            onSaveAsDefault={handleSaveInventoryAsDefault}
            isSavingDefault={isSavingInventoryDefault}
            onPrintLabel={handlePrintInventoryLabel}
            widthMm={config.paper_width_mm}
            heightMm={config.paper_height_mm}
            orientation={config.orientation}
          />
        </TabsContent>

        {/* TAB 4: PRINT QUEUE */}
        <TabsContent value="queue" className="mt-0">
          <Card>
            <CardHeader>
              <CardTitle>Real-Time Print Queue</CardTitle>
              <CardDescription>
                Real-time print history from QR check-in scans, shipping labels, and inventory labels across the venue.
                Each job is held by exactly one printer.
              </CardDescription>
              <CardAction className="flex flex-wrap items-center gap-2 max-sm:col-span-full max-sm:row-span-1 max-sm:row-start-auto max-sm:mt-1 max-sm:justify-self-start">
                {queueLastFetchedAt && (
                  <span
                    className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums"
                    title={`Live Firestore listener · Last updated ${queueLastFetchedAt.toLocaleString()}`}
                  >
                    <span className="relative flex size-2 shrink-0">
                      <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-60" />
                      <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                    </span>
                    <span className="font-medium text-emerald-600 dark:text-emerald-400">Live</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Updated{" "}
                      {queueLastFetchedAt.toLocaleTimeString("en-GB", {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                        hour12: false,
                      })}
                    </span>
                  </span>
                )}
                {failedJobsCount > 0 && (
                  <Badge className="border-rose-500/20 bg-rose-500/10 text-rose-600 text-xs">
                    {failedJobsCount} Failed
                  </Badge>
                )}
                <Badge variant="outline" className="text-xs">
                  {pendingJobsCount} Pending
                </Badge>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1.5 px-2.5 text-xs"
                  onClick={() => void handleRefreshQueue()}
                  disabled={isRefreshingQueue}
                >
                  <RefreshCw className={`size-3.5 ${isRefreshingQueue ? "animate-spin" : ""}`} />
                  Refresh
                </Button>
                {pendingJobsCount > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1.5 border-rose-500/30 px-2.5 text-rose-600 text-xs hover:bg-rose-500/10 hover:text-rose-700 dark:text-rose-400"
                    onClick={() => setIsClearQueueDialogOpen(true)}
                    disabled={isClearingQueue}
                  >
                    <Trash2 className="size-3.5" />
                    Clear Queue
                  </Button>
                )}
              </CardAction>
            </CardHeader>
            <CardContent>
              {isLoadingQueue || isRefreshingQueue ? (
                <div className="rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[140px]">Time</TableHead>
                        <TableHead>Attendee</TableHead>
                        <TableHead>Event ID</TableHead>
                        <TableHead>QR Payload</TableHead>
                        <TableHead>Triggered by</TableHead>
                        <TableHead>Printed on</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {[0, 1, 2, 3, 4].map((idx) => (
                        <TableRow key={idx}>
                          <TableCell>
                            <div className="space-y-1">
                              <Shimmer className="h-3.5 w-16" />
                              <Shimmer className="h-2.5 w-10" />
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1">
                              <Shimmer className="h-3.5 w-28" />
                              <Shimmer className="h-2.5 w-20" />
                            </div>
                          </TableCell>
                          <TableCell>
                            <Shimmer className="h-3.5 w-14" />
                          </TableCell>
                          <TableCell>
                            <Shimmer className="h-3.5 w-32" />
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1">
                              <Shimmer className="h-3.5 w-24" />
                              <Shimmer className="h-2.5 w-32" />
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1">
                              <Shimmer className="h-3.5 w-28" />
                              <Shimmer className="h-2.5 w-32" />
                            </div>
                          </TableCell>
                          <TableCell>
                            <Shimmer className="h-5 w-16 rounded-full" />
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex justify-end">
                              <Shimmer className="size-7 rounded-md" />
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : recentJobs.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-12 text-center">
                  <Printer className="mb-2 size-8 text-muted-foreground/50" />
                  <p className="font-medium text-sm">No print jobs in queue</p>
                  <p className="mt-1 text-muted-foreground text-xs">
                    Scan an attendee QR code with Auto-Print enabled or click Test Print to verify your station.
                  </p>
                </div>
              ) : (
                (() => {
                  const totalPages = Math.max(1, Math.ceil(recentJobs.length / queuePageSize));
                  const safePage = Math.min(queuePage, totalPages);
                  const startIdx = (safePage - 1) * queuePageSize;
                  const paginatedJobs = recentJobs.slice(startIdx, startIdx + queuePageSize);
                  const endIdx = Math.min(startIdx + paginatedJobs.length, recentJobs.length);

                  return (
                    <div className="space-y-3">
                      <div className="rounded-md border">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="w-[140px]">Time</TableHead>
                              <TableHead>Attendee</TableHead>
                              <TableHead>Event ID</TableHead>
                              <TableHead>QR Payload</TableHead>
                              <TableHead>Triggered by</TableHead>
                              <TableHead>Printed on</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead className="text-right">Action</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {paginatedJobs.map((job) => {
                              const ts = formatPrintJobTimestamp(job.created_at);
                              return (
                                <TableRow key={job.id}>
                                  <TableCell title={ts.full}>
                                    <div className="font-medium font-mono text-foreground text-xs tabular-nums">
                                      {ts.time}
                                    </div>
                                    {ts.dateLabel && (
                                      <div className="text-[11px] text-muted-foreground">{ts.dateLabel}</div>
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-medium text-xs">{job.member_name}</span>
                                      {job.job_type === "inventory_label" && (
                                        <Badge
                                          variant="outline"
                                          className="h-4 rounded-sm px-1 font-normal text-[10px] text-sky-700 dark:text-sky-300"
                                        >
                                          Inventory
                                        </Badge>
                                      )}
                                      {job.job_type === "shipping_label" && (
                                        <Badge
                                          variant="outline"
                                          className="h-4 rounded-sm px-1 font-normal text-[10px] text-amber-700 dark:text-amber-300"
                                        >
                                          Shipping
                                        </Badge>
                                      )}
                                    </div>
                                    {job.member_title && (
                                      <div className="text-[11px] text-muted-foreground">{job.member_title}</div>
                                    )}
                                  </TableCell>
                                  <TableCell className="font-mono text-xs">
                                    {job.event_id
                                      ? `#${job.event_id}`
                                      : job.job_type === "inventory_label"
                                        ? "Inventory"
                                        : "—"}
                                  </TableCell>
                                  <TableCell className="font-mono text-muted-foreground text-xs">
                                    {job.qr_payload || "—"}
                                  </TableCell>
                                  <TableCell>
                                    {job.triggered_by_name || job.triggered_by_email ? (
                                      <>
                                        {job.triggered_by_name && (
                                          <div className="font-medium text-xs">{job.triggered_by_name}</div>
                                        )}
                                        {job.triggered_by_email && (
                                          <div className="text-[11px] text-muted-foreground">
                                            {job.triggered_by_email}
                                          </div>
                                        )}
                                      </>
                                    ) : (
                                      <span className="text-muted-foreground text-xs">—</span>
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    {job.assigned_station_name ? (
                                      <>
                                        <div className="font-medium text-xs">
                                          {job.assigned_printer ?? "Default printer"}
                                        </div>
                                        <div className="text-[11px] text-muted-foreground">
                                          {job.assigned_station_name}
                                        </div>
                                      </>
                                    ) : (
                                      <span className="text-muted-foreground text-xs">Waiting for a printer</span>
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    {job.status === "completed" && (
                                      <Badge className="border-emerald-500/20 bg-emerald-500/10 text-[10px] text-emerald-600">
                                        <CheckCircle2 className="mr-1 size-3" />
                                        Printed
                                      </Badge>
                                    )}
                                    {job.status === "pending" && (
                                      <Badge className="border-amber-500/20 bg-amber-500/10 text-[10px] text-amber-600">
                                        <Clock className="mr-1 size-3" />
                                        {job.attempts?.length ? "Retrying" : "Queued"}
                                      </Badge>
                                    )}
                                    {job.status === "printing" && (
                                      <Badge className="animate-pulse border-blue-500/20 bg-blue-500/10 text-[10px] text-blue-600">
                                        <Printer className="mr-1 size-3" />
                                        Printing
                                      </Badge>
                                    )}
                                    {job.status === "failed" && (
                                      <Badge className="border-rose-500/20 bg-rose-500/10 text-[10px] text-rose-600">
                                        <AlertCircle className="mr-1 size-3" />
                                        Failed
                                      </Badge>
                                    )}
                                    {job.error_message && job.status !== "completed" && job.status !== "printing" && (
                                      <div
                                        className="mt-1 max-w-56 break-words text-[11px] text-rose-600 dark:text-rose-400"
                                        title={job.error_message}
                                      >
                                        {job.error_message}
                                      </div>
                                    )}
                                    {job.attempts && job.attempts.length > 1 && (
                                      <div
                                        className="mt-1 text-[11px] text-muted-foreground"
                                        title={job.attempts
                                          .map(
                                            (attempt, index) =>
                                              `#${index + 1} ${attempt.printer ?? "default"} @ ${attempt.station_name}${attempt.error ? `: ${attempt.error}` : ""}`,
                                          )
                                          .join("\n")}
                                      >
                                        {job.attempts.length} attempts (max {MAX_PRINT_ATTEMPTS})
                                      </div>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-right">
                                    <div className="inline-flex items-center justify-end gap-1.5">
                                      {job.status === "failed" ? (
                                        <Button
                                          variant="outline"
                                          size="icon"
                                          className="size-7"
                                          onClick={() => void handleRetry(job)}
                                          aria-label={`Retry print job for ${job.member_name}`}
                                          title="Retry print job"
                                        >
                                          <RefreshCw className="size-3.5" />
                                        </Button>
                                      ) : (
                                        <Button
                                          variant="outline"
                                          size="icon"
                                          className="size-7"
                                          onClick={() => void handleReprint(job)}
                                          aria-label={`Reprint badge for ${job.member_name}`}
                                          title="Reprint badge"
                                        >
                                          <Printer className="size-3.5" />
                                        </Button>
                                      )}
                                      {job.status === "pending" && (
                                        <Button
                                          variant="outline"
                                          size="icon"
                                          className="size-7 border-rose-500/30 text-rose-600 hover:bg-rose-500/10 hover:text-rose-700 dark:text-rose-400"
                                          onClick={() => void handleCancelQueuedJob(job)}
                                          aria-label={`Cancel queued print job for ${job.member_name}`}
                                          title="Cancel queued print job"
                                        >
                                          <X className="size-3.5" />
                                        </Button>
                                      )}
                                    </div>
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="text-muted-foreground tabular-nums">
                          Showing <span className="font-medium text-foreground">{startIdx + 1}</span>–
                          <span className="font-medium text-foreground">{endIdx}</span> of{" "}
                          <span className="font-medium text-foreground">{recentJobs.length}</span> jobs
                        </div>

                        <div className="flex items-center gap-2">
                          <Select
                            value={String(queuePageSize)}
                            onValueChange={(val) => {
                              setQueuePageSize(Number(val));
                              setQueuePage(1);
                            }}
                          >
                            <SelectTrigger className="h-8 w-[108px] text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="10">10 / page</SelectItem>
                              <SelectItem value="25">25 / page</SelectItem>
                              <SelectItem value="50">50 / page</SelectItem>
                            </SelectContent>
                          </Select>

                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="size-8"
                              onClick={() => setQueuePage(Math.max(1, safePage - 1))}
                              disabled={safePage <= 1}
                              aria-label="Previous page"
                            >
                              <ChevronLeft className="size-4" />
                            </Button>
                            <span className="min-w-[82px] text-center font-medium text-muted-foreground tabular-nums">
                              Page {safePage} / {totalPages}
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="size-8"
                              onClick={() => setQueuePage(Math.min(totalPages, safePage + 1))}
                              disabled={safePage >= totalPages}
                              aria-label="Next page"
                            >
                              <ChevronRight className="size-4" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: STATION SETUP */}
        <TabsContent value="instructions" className="mt-0">
          <Card>
            <CardHeader>
              <CardTitle>Silent Printing Setup for Clabel 221B</CardTitle>
              <CardDescription>
                Step-by-step instructions for running the automated print station on a dedicated check-in PC.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="min-w-0 space-y-1.5 rounded-lg border p-4">
                <div className="font-semibold text-foreground text-sm">1. Install Driver & Set Default Printer</div>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Connect your Clabel 221B via USB and install the official Clabel driver from{" "}
                  <a
                    href="https://ga.ctaiot.com/pc"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 text-primary underline"
                  >
                    ga.ctaiot.com/pc <ExternalLink className="size-3" />
                  </a>
                  . Set <strong>Clabel 221B</strong> as your OS <strong>Default Printer</strong>.
                </p>
              </div>

              <div className="min-w-0 space-y-1.5 rounded-lg border p-4">
                <div className="font-semibold text-foreground text-sm">2. Configure Roll Dimensions in Driver</div>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Open Printer Preferences &rarr; Page Setup. Set the paper size to match your sticker roll (e.g. 50mm ×
                  30mm) and set all margins to <strong>0mm</strong>.
                </p>
              </div>

              <div className="min-w-0 space-y-2 rounded-lg border border-primary/40 p-4 md:col-span-2">
                <div className="font-semibold text-foreground text-sm">
                  3. Install &amp; Launch {PRINT_STATION_APP_NAME} (Recommended, Native macOS Menu Bar App)
                </div>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  <strong>{PRINT_STATION_APP_NAME}</strong> lives in your macOS Menu Bar and renders badges natively via
                  macOS WebKit PDF straight to your Clabel USB printers—no Terminal window needs to stay open, no Chrome
                  binary is required, and no browser print dialog ever appears. Click{" "}
                  <strong>Preparation &amp; Config</strong> at the top of this page to clean up any legacy Terminal
                  worker, download <strong>{PRINT_STATION_APP_NAME}</strong>, and verify your printers. Once the{" "}
                  <strong>Print Station App: Connected</strong> pill turns green, click{" "}
                  <strong>Start Print Station</strong>.
                </p>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  <strong>One Laptop, 2+ Parallel Printers (Zero Duplicate Prints):</strong> When two Clabel printers
                  are connected to one Mac, each printer receives its own independent queue slot and claims jobs in
                  parallel. Whenever a badge starts printing, a live <strong>Dynamic Island HUD</strong> expands from
                  the top-center MacBook notch (or manifests as a floating top-centered Dynamic Island pill on iMac, Mac
                  mini, Mac Studio, or external monitors) showing the attendee name and assigned printer. Works across{" "}
                  <strong>Safari</strong>, <strong>Chrome</strong>, <strong>Brave</strong>, <strong>Edge</strong>, and{" "}
                  <strong>Arc</strong>, and keeps running across all dashboard tabs.
                </p>
              </div>

              <div className="min-w-0 space-y-2 rounded-lg border p-4 md:col-span-2">
                <div className="font-semibold text-foreground text-sm">
                  4. Fallback: Launch Chrome with Kiosk Printing (Zero Dialogs)
                </div>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  To bypass the browser print dialog completely, launch Chrome with the{" "}
                  <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">--kiosk-printing</code>{" "}
                  flag on your check-in laptop:
                </p>
                <div className="max-w-full space-y-1 overflow-x-auto rounded-lg bg-zinc-950 p-3.5 font-mono text-xs text-zinc-100">
                  <div className="text-zinc-400"># Windows (Command Prompt / Shortcut Target):</div>
                  <div className="text-emerald-400">
                    &quot;C:\Program Files\Google\Chrome\Application\chrome.exe&quot; --kiosk-printing
                    &quot;https://app.gdgjakarta.org/dashboard/printers&quot;
                  </div>
                  <div className="pt-2 text-zinc-400"># macOS (Terminal):</div>
                  <div className="text-emerald-400">
                    /Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome --kiosk-printing
                    &quot;https://app.gdgjakarta.org/dashboard/printers&quot;
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Fixed Floating Bottom Save Bar (matches Custom Form & Event Settings) */}
      <FloatingSaveBar
        isDirty={isDirty}
        isSaving={isSaving}
        onSave={() => void handleSaveConfig()}
        onDiscard={handleDiscardChanges}
        discardLabel="Discard"
        saveLabel="Save All Settings"
        savingLabel="Saving Settings..."
        savedLabel="Saved (No Changes)"
        statusInfo={
          <span>
            Roll:{" "}
            <strong>
              {config.paper_width_mm}×{config.paper_height_mm}mm ({config.orientation})
            </strong>
          </span>
        }
        helperText="Roll dimensions, label template & auto-print preferences will immediately apply."
      />

      <AlertDialog open={isClearQueueDialogOpen} onOpenChange={setIsClearQueueDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear all pending print jobs?</AlertDialogTitle>
            <AlertDialogDescription>
              This will cancel and remove all <strong>{pendingJobsCount}</strong> queued{" "}
              {pendingJobsCount === 1 ? "job" : "jobs"} waiting to print. Already printed, failed, or currently printing
              jobs will not be affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isClearingQueue}>Keep Queue</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={isClearingQueue}
              onClick={(e) => {
                e.preventDefault();
                void handleClearPendingQueue();
              }}
            >
              {isClearingQueue ? "Clearing..." : `Clear ${pendingJobsCount} Queued`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
