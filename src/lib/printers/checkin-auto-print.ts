import { enqueuePrintJobAction, fetchPrinterConfigAction } from "@/lib/firestore/actions";
import type { CustomQuestion, FirestoreRegistration } from "@/lib/firestore/types";
import {
  buildBadgeJobFields,
  buildDeterministicCheckInJobId,
  getRegistrantOrg,
  getRegistrantRole,
  shouldAutoPrintOnCheckIn,
} from "@/lib/printers/badge-job";
import type { PrinterConfig } from "@/lib/printers/types";

export { buildDeterministicCheckInJobId, getRegistrantOrg, getRegistrantRole };

export interface EnqueueCheckInBadgeParams {
  eventId: string;
  eventTitle?: string;
  registration: FirestoreRegistration;
  attendeeIdOverride?: string | number | null;
  questions?: CustomQuestion[];
  /**
   * When provided (e.g. from the QR Scanner's local toggle), overrides the saved `auto_print_on_checkin` flag.
   * When omitted (e.g. from the Registrants table check-in switch or background watcher), uses the event/system
   * `auto_print_on_checkin` flag.
   */
  forceAutoPrint?: boolean;
  /**
   * Manual print/reprint trigger (e.g. "Print Badge" button on Registrants list or Application Dossier).
   * Bypasses `auto_print_on_checkin` / `enabled` guards and creates a fresh job document every time.
   */
  forceNewJob?: boolean;
}

/**
 * Universal Check-In Auto-Print Enqueue (browser path):
 * Called whenever an attendee's main check-in transitions to `is_checked_in: true` (from QR Scanner, Registrants
 * table toggle, Applicant Detail dialog, or the running Print Station check-in watcher), or manually via `forceNewJob`.
 * Uses a deterministic job ID (`job_${eventId}_${registrationId}`) for check-in auto-print so concurrent callers never
 * enqueue duplicate labels, and stores the exact paper dimensions (`paper_width_mm`, `paper_height_mm`, `orientation`)
 * on the job document.
 *
 * External check-ins (Bevy/n8n) are enqueued server-side by `/api/printers/checkin-badge` instead, so badge printing
 * never depends on a dashboard tab being open.
 */
export async function enqueueCheckInBadgeIfEnabled({
  eventId,
  eventTitle,
  registration,
  attendeeIdOverride,
  questions,
  forceAutoPrint,
  forceNewJob,
}: EnqueueCheckInBadgeParams): Promise<{ enqueued: boolean; jobId?: string; error?: string }> {
  try {
    let eventPrinterCfg: Partial<PrinterConfig> | null = null;
    let resolvedEventTitle = eventTitle;
    let resolvedQuestions = questions;

    try {
      const { getFirestoreEventById } = await import("@/lib/firestore/client");
      const evDoc = await getFirestoreEventById(String(eventId));
      if (evDoc?.printer_config) {
        eventPrinterCfg = evDoc.printer_config;
      }
      if (!resolvedEventTitle && evDoc?.title) {
        resolvedEventTitle = evDoc.title;
      }
      if (!resolvedQuestions && evDoc?.custom_questions) {
        resolvedQuestions = evDoc.custom_questions;
      }
    } catch (err) {
      console.warn("[CheckInAutoPrint] Could not fetch event printer config:", err);
    }

    const cfgRes = await fetchPrinterConfigAction();
    const systemPrinterCfg = cfgRes.success && cfgRes.config ? cfgRes.config : null;

    if (!forceNewJob) {
      // Respect explicit disablement and the saved auto-print flag (unless the caller forced it via the scanner switch).
      const configuredAutoPrint = shouldAutoPrintOnCheckIn(eventPrinterCfg, systemPrinterCfg);
      const shouldAutoPrint = forceAutoPrint !== undefined ? forceAutoPrint : configuredAutoPrint;
      if (!shouldAutoPrint) {
        return { enqueued: false };
      }
    }

    const fields = buildBadgeJobFields({
      eventId,
      eventTitle: resolvedEventTitle,
      registration,
      eventConfig: eventPrinterCfg,
      systemConfig: systemPrinterCfg,
      questions: resolvedQuestions,
      attendeeIdOverride,
    });

    const deterministicId = buildDeterministicCheckInJobId(eventId, registration.id);
    const res = await enqueuePrintJobAction(fields, forceNewJob ? { forceNewJob: true } : { deterministicId });

    return { enqueued: res.success, jobId: res.jobId, error: res.error };
  } catch (err) {
    console.warn("[CheckInAutoPrint] Failed to enqueue check-in badge:", err);
    return { enqueued: false, error: err instanceof Error ? err.message : "Failed to queue badge print." };
  }
}
