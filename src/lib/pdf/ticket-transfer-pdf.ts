import { PDFDocument, type PDFFont, rgb, StandardFonts } from "pdf-lib";

import { signRawPdfBytesWithEnvP12 } from "@/lib/pdf/sign-pdf";
import { buildQrMatrix } from "@/lib/printers/qr-svg";

export interface GenerateTicketTransferPdfParams {
  transferId: string;
  documentNumber: string;
  eventTitle: string;
  eventDate?: string;
  eventLocation?: string;
  ticketName?: string;
  ticketType?: string;
  ticketPrice?: number;
  giverName: string;
  giverEmail: string;
  giverSignedAt: string;
  giverSignaturePng: Uint8Array;
  receiverName: string;
  receiverEmail: string;
  receiverPhone?: string;
  receiverSignedAt: string;
  receiverSignaturePng: Uint8Array;
  termsSnapshot: string;
  reason?: string;
  approvedByName?: string;
  approvedAt?: string;
  completedAt: string;
}

export interface GenerateTicketTransferPdfResult {
  pdfBytes: Uint8Array;
  sha256: string;
  ecertStatus: "signed" | "hash_only";
  ecertSubjectCn?: string;
  ecertSerial?: string;
}

function toWinAnsiSafe(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014|\u2013/g, "-")
    .replace(/\u2022/g, "*")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const safe = toWinAnsiSafe(text);
  const paragraphs = safe.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push("");
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }

  return lines;
}

function formatIsoDisplay(iso?: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return toWinAnsiSafe(iso);
  return `${d.toISOString().replace("T", " ").slice(0, 19)} UTC`;
}

function formatIdr(amount?: number): string {
  if (typeof amount !== "number" || amount <= 0) return "Free";
  return `IDR ${amount.toLocaleString("en-US")}`;
}

/**
 * Generates a digitally signed A4 PDF acknowledgement for a completed ticket transfer,
 * embedding both parties' PNG signatures, terms snapshot, and a vector verification QR code.
 */
export async function generateSignedTicketTransferPdf(
  params: GenerateTicketTransferPdfParams,
): Promise<GenerateTicketTransferPdfResult> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4 portrait
  const { width, height } = page.getSize();

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const margin = 40;
  const contentWidth = width - margin * 2;
  const verifyUrl = `https://gdgjakarta.com/ticket-transfer/${params.transferId}/verify`;

  // Header Banner
  page.drawRectangle({
    x: 0,
    y: height - 92,
    width,
    height: 92,
    color: rgb(0.08, 0.24, 0.56),
  });

  page.drawText(toWinAnsiSafe("Google Developer Group (GDG) Jakarta"), {
    x: margin,
    y: height - 34,
    size: 11,
    font: fontBold,
    color: rgb(0.76, 0.87, 1),
  });

  page.drawText(toWinAnsiSafe("TICKET TRANSFER & SIGNED ACKNOWLEDGEMENT"), {
    x: margin,
    y: height - 56,
    size: 16,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  page.drawText(
    toWinAnsiSafe(`Document No: ${params.documentNumber}   |   Completed: ${formatIsoDisplay(params.completedAt)}`),
    {
      x: margin,
      y: height - 76,
      size: 8.5,
      font: fontRegular,
      color: rgb(0.86, 0.92, 1),
    },
  );

  let cursorY = height - 114;

  // Event & Ticket Summary Box
  const summaryBoxHeight = params.reason ? 96 : 80;
  page.drawRectangle({
    x: margin,
    y: cursorY - summaryBoxHeight,
    width: contentWidth,
    height: summaryBoxHeight,
    color: rgb(0.97, 0.98, 0.995),
    borderColor: rgb(0.82, 0.86, 0.92),
    borderWidth: 0.8,
  });

  page.drawText(toWinAnsiSafe("EVENT & TICKET DETAILS"), {
    x: margin + 12,
    y: cursorY - 16,
    size: 8.5,
    font: fontBold,
    color: rgb(0.25, 0.35, 0.52),
  });

  page.drawText(toWinAnsiSafe(`Event: ${params.eventTitle}`), {
    x: margin + 12,
    y: cursorY - 32,
    size: 10,
    font: fontBold,
    color: rgb(0.08, 0.1, 0.16),
  });

  const dateLoc = [
    params.eventDate ? `Date: ${formatIsoDisplay(params.eventDate)}` : null,
    params.eventLocation ? `Location: ${params.eventLocation}` : null,
  ]
    .filter(Boolean)
    .join("   |   ");
  if (dateLoc) {
    page.drawText(toWinAnsiSafe(dateLoc).slice(0, 95), {
      x: margin + 12,
      y: cursorY - 47,
      size: 8.5,
      font: fontRegular,
      color: rgb(0.28, 0.33, 0.42),
    });
  }

  const ticketLine = `Ticket: ${params.ticketName || "General Admission"}${params.ticketType ? ` (${params.ticketType})` : ""}   |   Value: ${formatIdr(params.ticketPrice)}`;
  page.drawText(toWinAnsiSafe(ticketLine), {
    x: margin + 12,
    y: cursorY - 62,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.2, 0.25, 0.34),
  });

  if (params.reason) {
    page.drawText(toWinAnsiSafe(`Transfer Reason: ${params.reason}`).slice(0, 95), {
      x: margin + 12,
      y: cursorY - 78,
      size: 8.5,
      font: fontRegular,
      color: rgb(0.32, 0.38, 0.46),
    });
  }

  cursorY -= summaryBoxHeight + 16;

  // Parties & Signatures (2 columns)
  const colGap = 14;
  const colW = (contentWidth - colGap) / 2;
  const partyBoxH = 164;

  const giverImg = await pdfDoc.embedPng(params.giverSignaturePng);
  const receiverImg = await pdfDoc.embedPng(params.receiverSignaturePng);

  const parties = [
    {
      x: margin,
      roleTitle: "TRANSFEROR (CURRENT HOLDER)",
      name: params.giverName,
      email: params.giverEmail,
      extra: undefined as string | undefined,
      signedAt: params.giverSignedAt,
      img: giverImg,
    },
    {
      x: margin + colW + colGap,
      roleTitle: "TRANSFEREE (NEW HOLDER)",
      name: params.receiverName,
      email: params.receiverEmail,
      extra: params.receiverPhone ? `Phone: ${params.receiverPhone}` : undefined,
      signedAt: params.receiverSignedAt,
      img: receiverImg,
    },
  ];

  for (const party of parties) {
    page.drawRectangle({
      x: party.x,
      y: cursorY - partyBoxH,
      width: colW,
      height: partyBoxH,
      color: rgb(1, 1, 1),
      borderColor: rgb(0.82, 0.86, 0.92),
      borderWidth: 0.8,
    });

    page.drawText(toWinAnsiSafe(party.roleTitle), {
      x: party.x + 10,
      y: cursorY - 16,
      size: 8,
      font: fontBold,
      color: rgb(0.08, 0.32, 0.68),
    });

    page.drawText(toWinAnsiSafe(party.name).slice(0, 36), {
      x: party.x + 10,
      y: cursorY - 32,
      size: 10,
      font: fontBold,
      color: rgb(0.08, 0.1, 0.16),
    });

    page.drawText(toWinAnsiSafe(party.email).slice(0, 42), {
      x: party.x + 10,
      y: cursorY - 45,
      size: 8.5,
      font: fontRegular,
      color: rgb(0.32, 0.38, 0.46),
    });

    if (party.extra) {
      page.drawText(toWinAnsiSafe(party.extra).slice(0, 42), {
        x: party.x + 10,
        y: cursorY - 57,
        size: 8,
        font: fontRegular,
        color: rgb(0.32, 0.38, 0.46),
      });
    }

    // Signature box inside party card
    const sigBoxX = party.x + 10;
    const sigBoxY = cursorY - 134;
    const sigBoxW = colW - 20;
    const sigBoxH = 66;

    page.drawRectangle({
      x: sigBoxX,
      y: sigBoxY,
      width: sigBoxW,
      height: sigBoxH,
      color: rgb(0.985, 0.99, 0.995),
      borderColor: rgb(0.88, 0.9, 0.94),
      borderWidth: 0.6,
    });

    const scale = Math.min((sigBoxW - 12) / party.img.width, (sigBoxH - 10) / party.img.height);
    const drawW = party.img.width * scale;
    const drawH = party.img.height * scale;
    page.drawImage(party.img, {
      x: sigBoxX + (sigBoxW - drawW) / 2,
      y: sigBoxY + (sigBoxH - drawH) / 2,
      width: drawW,
      height: drawH,
    });

    page.drawText(toWinAnsiSafe(`Signed: ${formatIsoDisplay(party.signedAt)}`), {
      x: party.x + 10,
      y: cursorY - 150,
      size: 7.5,
      font: fontRegular,
      color: rgb(0.4, 0.45, 0.54),
    });
  }

  cursorY -= partyBoxH + 14;

  if (params.approvedByName) {
    page.drawText(
      toWinAnsiSafe(
        `Organizer Approval: ${params.approvedByName} (${formatIsoDisplay(params.approvedAt || params.completedAt)})`,
      ),
      {
        x: margin,
        y: cursorY - 4,
        size: 8.5,
        font: fontBold,
        color: rgb(0.06, 0.45, 0.25),
      },
    );
    cursorY -= 18;
  }

  // Terms & Acknowledgement
  page.drawText(toWinAnsiSafe("TERMS & ACKNOWLEDGEMENT"), {
    x: margin,
    y: cursorY - 6,
    size: 8.5,
    font: fontBold,
    color: rgb(0.25, 0.35, 0.52),
  });
  cursorY -= 20;

  const termsLines = wrapText(params.termsSnapshot, fontRegular, 7.8, contentWidth);
  const minFooterY = 128;
  for (const line of termsLines) {
    if (cursorY < minFooterY) break;
    if (line) {
      page.drawText(line, {
        x: margin,
        y: cursorY,
        size: 7.8,
        font: fontRegular,
        color: rgb(0.24, 0.28, 0.36),
      });
      cursorY -= 10.5;
    } else {
      cursorY -= 5;
    }
  }

  // Verification Footer + Vector QR Code
  const footerY = 34;
  const qrBoxSize = 72;
  page.drawLine({
    start: { x: margin, y: footerY + qrBoxSize + 12 },
    end: { x: width - margin, y: footerY + qrBoxSize + 12 },
    thickness: 0.7,
    color: rgb(0.84, 0.87, 0.92),
  });

  const qrMatrix = buildQrMatrix(verifyUrl);
  if (qrMatrix) {
    const modules = qrMatrix.length;
    const cellSize = qrBoxSize / modules;
    const qrX = width - margin - qrBoxSize;
    const qrY = footerY;

    page.drawRectangle({
      x: qrX - 3,
      y: qrY - 3,
      width: qrBoxSize + 6,
      height: qrBoxSize + 6,
      color: rgb(1, 1, 1),
      borderColor: rgb(0.84, 0.87, 0.92),
      borderWidth: 0.6,
    });

    for (let r = 0; r < modules; r++) {
      for (let c = 0; c < modules; c++) {
        if (qrMatrix[r][c] === 1) {
          page.drawRectangle({
            x: qrX + c * cellSize,
            y: qrY + (modules - 1 - r) * cellSize,
            width: cellSize,
            height: cellSize,
            color: rgb(0.05, 0.08, 0.14),
          });
        }
      }
    }
  }

  page.drawText(toWinAnsiSafe("DIGITAL VERIFICATION"), {
    x: margin,
    y: footerY + 56,
    size: 8.5,
    font: fontBold,
    color: rgb(0.08, 0.24, 0.56),
  });
  page.drawText(toWinAnsiSafe(`Transfer ID: ${params.transferId}`), {
    x: margin,
    y: footerY + 42,
    size: 8,
    font: fontRegular,
    color: rgb(0.24, 0.28, 0.36),
  });
  page.drawText(toWinAnsiSafe(`Verify at: ${verifyUrl}`), {
    x: margin,
    y: footerY + 28,
    size: 8,
    font: fontRegular,
    color: rgb(0.08, 0.32, 0.68),
  });
  page.drawText(toWinAnsiSafe("Issued by Google Developer Group (GDG) Jakarta - gdgjakarta.com"), {
    x: margin,
    y: footerY + 12,
    size: 7.5,
    font: fontRegular,
    color: rgb(0.45, 0.5, 0.58),
  });

  pdfDoc.setTitle(toWinAnsiSafe(`Ticket Transfer Acknowledgement - ${params.documentNumber}`));
  pdfDoc.setProducer("GDG Jakarta Organizer Dashboard");
  pdfDoc.setCreator("GDG Jakarta Ticket Transfer");
  pdfDoc.setModificationDate(new Date(params.completedAt));

  const unsignedBytes = await pdfDoc.save();
  const signed = await signRawPdfBytesWithEnvP12(unsignedBytes, {
    reason: `Ticket Transfer Signed Acknowledgement (${params.documentNumber}) - GDG Jakarta`,
    signerName: "Google Developer Group (GDG) Jakarta",
    contactInfo: "info@gdgjakarta.org",
    location: "Jakarta, Indonesia",
  });

  return {
    pdfBytes: signed.pdfBytes,
    sha256: signed.sha256,
    ecertStatus: signed.ecertStatus === "signed_p12" ? "signed" : "hash_only",
    ecertSubjectCn: signed.ecertMetadata?.subject_cn,
    ecertSerial: signed.ecertMetadata?.serial_number,
  };
}
