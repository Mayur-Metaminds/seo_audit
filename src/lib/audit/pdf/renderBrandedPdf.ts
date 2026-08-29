import { chromium } from "playwright";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import type { AuditReport } from "@/types/audit.types";
import type { ReportExportVariant } from "@/lib/audit/reportExport";
import { buildRiskFocusedReport } from "@/lib/audit/riskFocusedReport";
import {
  buildBodyHtml,
  buildCoverHtml,
} from "@/lib/audit/pdf/reportPdfHtml";

async function htmlToPdf(html: string): Promise<Uint8Array> {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "networkidle" });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });

    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      // Keep Playwright margins at 0 so @page background fills the sheet.
      // Content clearance uses @page margin (20mm) in CSS instead.
      margin: { top: "0", bottom: "0", left: "0", right: "0" },
    });

    return new Uint8Array(pdf);
  } finally {
    await browser.close();
  }
}

/** Stamp "Page X of Y" in the footer band (skip cover). */
async function stampPageNumbers(pdfBytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;
  const muted = rgb(0.36, 0.39, 0.44); // ~#5c6470

  for (let i = 0; i < pages.length; i++) {
    if (i === 0) continue; // cover has its own footer
    const page = pages[i];
    const { width } = page.getSize();
    const label = `Page ${i + 1} of ${total}`;
    const size = 8;
    const textWidth = font.widthOfTextAtSize(label, size);
    // ~15mm from right, ~7mm from bottom — inside the 20mm footer band
    page.drawText(label, {
      x: width - 42.5 - textWidth,
      y: 20,
      size,
      font,
      color: muted,
    });
  }

  return doc.save();
}

export async function renderBrandedPdfReport(
  report: AuditReport,
  variant: ReportExportVariant = "full"
): Promise<Uint8Array> {
  const allPages = report.pageResults;
  const data = variant === "risk-focused" ? buildRiskFocusedReport(report) : report;

  const [coverBytes, bodyBytes] = await Promise.all([
    htmlToPdf(buildCoverHtml(data, variant)),
    htmlToPdf(buildBodyHtml(data, variant, allPages)),
  ]);

  const merged = await PDFDocument.create();
  const coverDoc = await PDFDocument.load(coverBytes);
  const bodyDoc = await PDFDocument.load(bodyBytes);
  const coverPages = await merged.copyPages(coverDoc, coverDoc.getPageIndices());
  const bodyPages = await merged.copyPages(bodyDoc, bodyDoc.getPageIndices());
  for (const p of coverPages) merged.addPage(p);
  for (const p of bodyPages) merged.addPage(p);

  return stampPageNumbers(await merged.save());
}
