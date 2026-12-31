export interface PaperPreset {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  description: string;
}

export const CLABEL_PAPER_PRESETS: PaperPreset[] = [
  {
    id: "clabel-50x30",
    name: "50mm × 30mm (Standard)",
    widthMm: 50,
    heightMm: 30,
    description: "Standard badge label for Clabel 221B",
  },
  {
    id: "clabel-40x30",
    name: "40mm × 30mm (Compact)",
    widthMm: 40,
    heightMm: 30,
    description: "Compact single-pass roll",
  },
  {
    id: "clabel-60x40",
    name: "60mm × 40mm (Large)",
    widthMm: 60,
    heightMm: 40,
    description: "Large event badge with extra details",
  },
];

export type PrintTransport = "usb" | "bluetooth" | "web_bluetooth";

export type InventoryLogoSurface = "dark" | "light";
export type InventoryLogoLayout = "horizontal" | "vertical";

export interface InventoryLogoPreset {
  id: string;
  label: string;
  url: string;
  layout: InventoryLogoLayout;
  surface: InventoryLogoSurface;
}

export type InventoryDescriptionAlign = "left" | "center" | "right";

export interface InventoryLabelConfig {
  labelTag: string;
  itemName: string;
  includeLogo?: boolean;
  itemDescription?: string;
  itemDescriptionAlign?: InventoryDescriptionAlign;
  logoUrl: string;
  logoSurface: InventoryLogoSurface;
  logoLayout: InventoryLogoLayout;
}

export interface PrinterConfig {
  enabled: boolean;
  paper_width_mm: number;
  paper_height_mm: number;
  orientation: "portrait" | "landscape";
  template_html: string;
  /** Editable HTML template for Merchandise Delivery Shipping Labels. */
  shipping_template_html?: string;
  /** Organizer-saved default Shipping Label HTML template ("Save Current as Default"). */
  shipping_default_template_html?: string;
  /** Editable HTML template for Inventory / Asset Labels (e.g. X-Banners). */
  inventory_template_html?: string;
  /** Organizer-saved default Inventory Label HTML template ("Save Current as Default"). */
  inventory_default_template_html?: string;
  /** Active Inventory Label configurator settings (tag, item name, logo URL, surface, layout). */
  inventory_label_config?: InventoryLabelConfig;
  /** Organizer-saved custom Inventory Logo presets (appended to built-in Brand Kit SVG presets). */
  inventory_logo_presets?: InventoryLogoPreset[];
  /** Organizer-saved custom Inventory Label Tag presets (appended to built-in tag chips). */
  inventory_tag_presets?: string[];
  auto_print_on_checkin: boolean;
  /** Thermal print darkness for Bluetooth TSPL printing (1–15, default 8). */
  bluetooth_density?: number;
  /** Label gap height in mm for Bluetooth TSPL printing (default 2). */
  bluetooth_gap_mm?: number;
  selected_event_id?: string;
  sample_data?: Partial<LabelTemplateData>;
  updated_at?: string;
  updated_by?: string;
}

export type PrintJobStatus = "pending" | "printing" | "completed" | "failed";

/** One try of a job on one printer. A job can have several when a printer failed and another one took over. */
export interface PrintJobAttempt {
  station_id: string;
  station_name: string;
  /** Printer name as the worker reports it (`BROWSER_PRINTER_NAME` when printed through the browser dialog). */
  printer: string | null;
  started_at: string;
  ended_at?: string;
  error?: string;
}

/** Max tries per job (and per manual retry) before it is marked failed. */
export const MAX_PRINT_ATTEMPTS = 3;
/** Printer label used when a laptop has no print worker and prints through the browser dialog. */
export const BROWSER_PRINTER_NAME = "Browser print dialog";
/** Minimum Print Station App / worker version supporting hardware device ID, Notch HUD, and CUPS tracking. */
export const MIN_PRINT_WORKER_VERSION = "2.4.0";
/** Minimum Print Station App version supporting native CoreBluetooth CT221B wireless printing. */
export const MIN_BLUETOOTH_WORKER_VERSION = "2.5.0";

export function compareSemver(a?: string | null, b?: string | null): number {
  const parse = (v?: string | null) =>
    (v ?? "")
      .replace(/^v/i, "")
      .split(".")
      .map((n) => Number.parseInt(n, 10) || 0);
  const [majA = 0, minA = 0, patA = 0] = parse(a);
  const [majB = 0, minB = 0, patB = 0] = parse(b);
  if (majA !== majB) return majA - majB;
  if (minA !== minB) return minA - minB;
  return patA - patB;
}

export function isWorkerVersionOutdated(version?: string | null): boolean {
  if (!version) return true;
  return compareSemver(version, MIN_PRINT_WORKER_VERSION) < 0;
}

export function supportsWorkerBluetooth(version?: string | null): boolean {
  if (!version) return false;
  return compareSemver(version, MIN_BLUETOOTH_WORKER_VERSION) >= 0;
}

export interface PrintJob {
  id: string;
  event_id: string;
  attendee_id: string | number;
  registration_id: string;
  member_name: string;
  member_title?: string;
  member_company?: string;
  qr_payload: string; // e.g. "eventId:attendeeId"
  rendered_html: string;
  /** Stored per job so each badge prints at the exact paper dimensions configured when it was enqueued. */
  paper_width_mm?: number;
  paper_height_mm?: number;
  orientation?: "portrait" | "landscape";
  status: PrintJobStatus;
  error_message?: string;
  created_at: string;
  printed_at?: string;
  failed_at?: string;
  /** Laptop (print station) and printer that hold, or last held, this job. A job is only ever held by one. */
  assigned_station_id?: string;
  assigned_station_name?: string;
  assigned_printer?: string | null;
  assigned_at?: string;
  attempts?: PrintJobAttempt[];
  /** `printerKey()` of printers that already failed this job; they are skipped when it is handed out again. */
  excluded_printers?: string[];
  /** Index in `attempts` where the current retry budget starts (set by a manual retry). */
  retry_from_attempt?: number;
  /** Organizer who triggered/enqueued this print job. */
  triggered_by_name?: string;
  triggered_by_email?: string;
  /** Distinguishes attendee check-in badges, merchandise shipping labels, and inventory/asset labels. */
  job_type?: "badge" | "shipping_label" | "inventory_label";
  /** Optional target station & printer pinning for cross-laptop remote printing. */
  target_station_id?: string;
  target_station_name?: string;
  target_printer?: string | null;
}

export interface PrintStationPrinter {
  name: string | null;
  /** Connection transport: USB CUPS, macOS Worker CoreBluetooth BLE, or direct browser Web Bluetooth. */
  transport?: PrintTransport;
  /** CUPS device URI (USB) or Bluetooth peripheral identifier (BLE). */
  device_uri?: string | null;
  state: string;
  busy: boolean;
  /** False while the worker is skipping this printer after a failure. */
  available: boolean;
  last_error: string | null;
  /** Job this printer is printing right now. */
  current_job_id?: string | null;
  /** Number of incomplete CUPS jobs queued on this printer. */
  queue_depth?: number;
  /** Whether the physical USB printer is currently detected on the bus (when known). */
  usb_connected?: boolean;
  /** Whether the Bluetooth GATT link is currently connected (for BLE / Web BLE printers). */
  bluetooth_connected?: boolean;
  /** Last reported battery percentage (0–100) from CT221B BLE notifications. */
  battery_percent?: number | null;
}

/** A laptop with the dashboard open, written to `print_workers/{id}` as a heartbeat. */
export interface PrintStation {
  id: string;
  /** Canonical hardware device identifier (e.g. macOS IOPlatformUUID hash) so 1 laptop = 1 station across browsers/tabs. */
  device_id?: string;
  /** Computer name, e.g. "Fachridan's MacBook Pro". */
  name: string;
  model?: string;
  os?: string;
  worker_version?: string;
  /** False when the worker is not running and the laptop cannot claim background queue jobs. */
  worker_connected: boolean;
  /** True while Start Print Station is on, i.e. this laptop takes jobs. */
  station_running: boolean;
  printers: PrintStationPrinter[];
  user_email?: string;
  last_seen_at: string;
}

/** A station that has not sent a heartbeat for this long is shown as offline. */
export const PRINT_STATION_ONLINE_MS = 60_000;
/** A job held by a station silent for this long is failed (longer than online so throttled background tabs survive). */
export const PRINT_STATION_LOST_MS = 120_000;

export function isPrintStationOnline(station: PrintStation, now = Date.now()): boolean {
  return now - new Date(station.last_seen_at).getTime() <= PRINT_STATION_ONLINE_MS;
}

/** Unique id of one printer across laptops: two printers on one laptop and same-named printers on two laptops differ. */
export function printerKey(stationId: string, printerName: string | null): string {
  return `${stationId}::${printerName ?? "default"}`;
}

export interface LabelTemplateData {
  name: string;
  email?: string;
  title?: string;
  company?: string;
  ticketType?: string;
  ticketName?: string;
  sessionTrack?: string;
  techStack?: string;
  eventTitle?: string;
  eventDate?: string;
  eventTime?: string;
  eventVenue?: string;
  eventId: string | number;
  attendeeId: string | number;
  ticketCode?: string;
  attendeeCode?: string;
  qrPayload: string;
  checkinTime?: string;
  answers?: Record<string, unknown>;
  [key: string]: unknown;
}
