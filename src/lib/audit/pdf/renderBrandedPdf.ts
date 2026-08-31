import { chromium } from "playwright";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import type { AuditReport } from "@/types/audit.types";
import type { ReportExportVariant } from "@/lib/audit/reportExport";
import { buildRiskFocusedReport } from "@/lib/audit/riskFocusedReport";
import {
  buildBodyHtml,
  buildCoverHtml,
  getBrandedPdfMeta,
} from "@/lib/audit/pdf/reportPdfHtml";

const MM = 72 / 25.4;
const TOP_BAND = 20 * MM;
const BOTTOM_BAND = 20 * MM;
const SIDE_MARGIN = 15 * MM;
const RUNNING_FONT_SIZE = 8;
const FOOTER_LEFT = "Confidential | Metaminds Studio Private Limited";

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
      margin: { top: "0", bottom: "0", left: "0", right: "0" },
    });

    return new Uint8Array(pdf);
  } finally {
    await browser.close();
  }
}

/** Draw running header/footer into the 20mm bands (skip cover). */
async function stampRunningChrome(
  pdfBytes: Uint8Array,
  headerText: string
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;
  const muted = rgb(0.36, 0.39, 0.44);

  for (let i = 0; i < pages.length; i++) {
    if (i === 0) continue;
    const page = pages[i];
    const { width, height } = page.getSize();

    page.drawText(headerText, {
      x: SIDE_MARGIN,
      y: height - TOP_BAND + 14,
      size: RUNNING_FONT_SIZE,
      font,
      color: muted,
    });

    page.drawText(FOOTER_LEFT, {
      x: SIDE_MARGIN,
      y: BOTTOM_BAND - 14,
      size: RUNNING_FONT_SIZE,
      font,
      color: muted,
    });

    const pageLabel = `Page ${i + 1} of ${total}`;
    const labelWidth = font.widthOfTextAtSize(pageLabel, RUNNING_FONT_SIZE);
    page.drawText(pageLabel, {
      x: width - SIDE_MARGIN - labelWidth,
      y: BOTTOM_BAND - 14,
      size: RUNNING_FONT_SIZE,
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
  const meta = getBrandedPdfMeta(data, variant);

  const [coverBytes, bodyBytes] = await Promise.all([
    htmlToPdf(buildCoverHtml(data, variant)),
    htmlToPdf(buildBodyHtml(data, variant, allPages)),
  ]);

  const merged = await PDFDocument.create();
  const coverDoc = await PDFDocument.load(coverBytes);
  const bodyDoc = await PDFDocument.load(bodyBytes);
  // Cover HTML must be a single page — ignore any accidental overflow page.
  const [coverPage] = await merged.copyPages(coverDoc, [0]);
  const bodyPages = await merged.copyPages(bodyDoc, bodyDoc.getPageIndices());
  merged.addPage(coverPage);
  for (const p of bodyPages) merged.addPage(p);

  return stampRunningChrome(await merged.save(), meta.headerText);
}
