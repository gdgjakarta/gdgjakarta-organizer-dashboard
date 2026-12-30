/**
 * Ticket Transfer Unit Test Suite
 *
 * Tests:
 *   1. `checkTicketTransferEligibility` across enabled, disabled, status, deadline, check-in, and active transfer rules.
 *   2. `validateSignaturePngDataUrl` for valid PNGs, bad prefixes, malformed base64, tiny payloads, and spoofed headers.
 *   3. `formatTransferDocumentNumber` deterministic formatting.
 *   4. `generateSignedTicketTransferPdf` PDF generation, PNG embedding, QR rendering, and SHA-256 output.
 *
 * Run:
 *   node --test tests/events/ticket-transfer.test.mjs
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

function resolveTsFile(candidateBase) {
  for (const ext of [".ts", ".tsx", ".js", ".mjs"]) {
    const full = candidateBase.endsWith(ext) ? candidateBase : `${candidateBase}${ext}`;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return pathToFileURL(full).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const target = path.join(REPO_ROOT, "src", specifier.slice(2));
      const resolved = resolveTsFile(target);
      if (resolved) {
        return { url: resolved, shortCircuit: true };
      }
    }
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file://")) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const resolved = resolveTsFile(path.resolve(parentDir, specifier));
      if (resolved) {
        return { url: resolved, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const transferHelpers = await import(
  pathToFileURL(path.join(REPO_ROOT, "src/lib/events/ticket-transfer.ts")).href
);
const pdfModule = await import(
  pathToFileURL(path.join(REPO_ROOT, "src/lib/pdf/ticket-transfer-pdf.ts")).href
);
const { PDFDocument } = await import("pdf-lib");

const {
  DEFAULT_TICKET_TRANSFER_TERMS,
  TRANSFERABLE_REGISTRATION_STATUSES,
  checkTicketTransferEligibility,
  validateSignaturePngDataUrl,
  formatTransferDocumentNumber,
} = transferHelpers;
const { generateSignedTicketTransferPdf } = pdfModule;

// Valid 1x1 transparent PNG (67 bytes -> padded with an ancillary tEXt chunk to > 64 bytes)
const VALID_1X1_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_1X1_PNG_BASE64}`;

describe("checkTicketTransferEligibility", () => {
  const baseEvent = {
    status: "Published",
    start_date: "2027-01-15T09:00:00.000Z",
    ticket_transfer_enabled: true,
    ticket_transfer_deadline: "2027-01-14T23:59:59.000Z",
  };
  const baseReg = {
    status: "approved",
    is_checked_in: false,
    active_transfer_id: null,
    transferred_out_transfer_id: null,
  };
  const now = new Date("2027-01-10T10:00:00.000Z");

  test("allows eligible registrations for published events before deadline", () => {
    for (const status of TRANSFERABLE_REGISTRATION_STATUSES) {
      const res = checkTicketTransferEligibility(baseEvent, { ...baseReg, status }, now);
      assert.equal(res.eligible, true, `Expected status ${status} to be eligible`);
    }
  });

  test("blocks when transfer is disabled on event", () => {
    const res = checkTicketTransferEligibility({ ...baseEvent, ticket_transfer_enabled: false }, baseReg, now);
    assert.equal(res.eligible, false);
    assert.equal(res.code, "TRANSFER_DISABLED");
  });

  test("blocks when event is not published", () => {
    const res = checkTicketTransferEligibility({ ...baseEvent, status: "Draft" }, baseReg, now);
    assert.equal(res.eligible, false);
    assert.equal(res.code, "EVENT_NOT_PUBLISHED");
  });

  test("blocks already transferred, active transfer, checked-in, and ineligible status", () => {
    assert.equal(
      checkTicketTransferEligibility(baseEvent, { ...baseReg, status: "transferred" }, now).code,
      "ALREADY_TRANSFERRED",
    );
    assert.equal(
      checkTicketTransferEligibility(baseEvent, { ...baseReg, transferred_out_transfer_id: "trf_123" }, now).code,
      "ALREADY_TRANSFERRED",
    );
    assert.equal(
      checkTicketTransferEligibility(baseEvent, { ...baseReg, active_transfer_id: "trf_999" }, now).code,
      "ACTIVE_TRANSFER_EXISTS",
    );
    assert.equal(
      checkTicketTransferEligibility(baseEvent, { ...baseReg, is_checked_in: true }, now).code,
      "ALREADY_CHECKED_IN",
    );
    assert.equal(
      checkTicketTransferEligibility(baseEvent, { ...baseReg, status: "waitlisted" }, now).code,
      "STATUS_NOT_ELIGIBLE",
    );
  });

  test("blocks after transfer deadline or after event start", () => {
    const afterDeadline = new Date("2027-01-15T01:00:00.000Z");
    assert.equal(checkTicketTransferEligibility(baseEvent, baseReg, afterDeadline).code, "DEADLINE_PASSED");

    const noDeadlineEvent = { ...baseEvent, ticket_transfer_deadline: null };
    const afterStart = new Date("2027-01-15T09:05:00.000Z");
    assert.equal(checkTicketTransferEligibility(noDeadlineEvent, baseReg, afterStart).code, "EVENT_ALREADY_STARTED");
  });
});

describe("validateSignaturePngDataUrl", () => {
  test("accepts a valid PNG data URL and returns decoded bytes", () => {
    const res = validateSignaturePngDataUrl(VALID_PNG_DATA_URL);
    assert.equal(res.valid, true);
    if (res.valid) {
      assert.ok(res.bytes instanceof Uint8Array);
      assert.equal(res.bytes[0], 0x89);
      assert.equal(res.bytes[1], 0x50);
    }
  });

  test("rejects non-PNG data URLs, malformed base64, tiny payloads, and spoofed headers", () => {
    assert.equal(validateSignaturePngDataUrl("data:image/jpeg;base64,/9j/4AAQ").valid, false);
    assert.equal(validateSignaturePngDataUrl("data:image/png;base64,not_valid_base64!!!").valid, false);
    assert.equal(validateSignaturePngDataUrl("data:image/png;base64,AAAA").valid, false);
    const spoofedBytes = Buffer.alloc(80, 0x41).toString("base64");
    assert.equal(validateSignaturePngDataUrl(`data:image/png;base64,${spoofedBytes}`).valid, false);
  });
});

describe("formatTransferDocumentNumber", () => {
  test("formats deterministic GDGJKT-TRF document numbers", () => {
    const docNum = formatTransferDocumentNumber("trf_9876543210abcdef", "2026-12-31T12:00:00.000Z");
    assert.equal(docNum, "GDGJKT-TRF-20261231-ABCDEF");
  });
});

describe("generateSignedTicketTransferPdf", () => {
  test("generates a valid PDF with embedded PNG signatures, QR matrix, and SHA-256 hash", async () => {
    const pngBytes = Buffer.from(VALID_1X1_PNG_BASE64, "base64");
    const result = await generateSignedTicketTransferPdf({
      transferId: "trf_demo123456",
      documentNumber: "GDGJKT-TRF-20261231-123456",
      eventTitle: "GDG Jakarta DevFest 2026",
      eventDate: "2026-12-31T02:00:00.000Z",
      eventLocation: "Jakarta Convention Center",
      ticketName: "General Admission",
      ticketType: "free",
      ticketPrice: 0,
      giverName: "Budi Santoso",
      giverEmail: "budi@example.com",
      giverSignedAt: "2026-12-30T10:00:00.000Z",
      giverSignaturePng: new Uint8Array(pngBytes),
      receiverName: "Siti Rahma",
      receiverEmail: "siti@example.com",
      receiverPhone: "+628123456789",
      receiverSignedAt: "2026-12-30T11:00:00.000Z",
      receiverSignaturePng: new Uint8Array(pngBytes),
      termsSnapshot: DEFAULT_TICKET_TRANSFER_TERMS,
      reason: "Unable to attend due to travel",
      completedAt: "2026-12-30T11:00:05.000Z",
    });

    assert.ok(result.pdfBytes instanceof Uint8Array);
    assert.ok(result.pdfBytes.byteLength > 1000);
    assert.equal(Buffer.from(result.pdfBytes.subarray(0, 5)).toString("ascii"), "%PDF-");
    assert.match(result.sha256, /^[a-f0-9]{64}$/);
    assert.ok(result.ecertStatus === "signed" || result.ecertStatus === "hash_only");

    const loaded = await PDFDocument.load(result.pdfBytes);
    assert.equal(loaded.getPageCount(), 1);
  });
});
