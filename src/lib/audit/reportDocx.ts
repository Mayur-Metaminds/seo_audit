import HTMLtoDOCX from "@turbodocx/html-to-docx";
import type { AuditReport } from "@/types/audit.types";
import type { ReportExportVariant } from "@/lib/audit/reportExport";
import { prepareReportForExport } from "@/lib/audit/exportVariants";
import {
  buildBrandedReportHtml,
  getBrandedPdfMeta,
} from "@/lib/audit/pdf/reportPdfHtml";
import { esc } from "@/lib/audit/pdf/reportPdfHelpers";
import { prepareHtmlForDocx, patchDocxPageBackground } from "@/lib/audit/pdf/reportDocxPrepare";

const MM_TO_TWIP = 1440 / 25.4;
const TOP_BOTTOM_MARGIN = Math.round(20 * MM_TO_TWIP);
const SIDE_MARGIN = Math.round(15 * MM_TO_TWIP);
const A4_WIDTH = Math.round(210 * MM_TO_TWIP);
const A4_HEIGHT = Math.round(297 * MM_TO_TWIP);

const FOOTER_STYLE =
  "font-family: Calibri, Arial, sans-serif; font-size: 8pt; color: #5c636e; margin: 0;";

function buildDocxHeaderHtml(headerText: string): string {
  return `<p style="${FOOTER_STYLE}">${esc(headerText)}</p>`;
}

function buildDocxFooterHtml(): string {
  return `<table style="width: 100%; border: none; border-collapse: collapse;">
    <tr>
      <td style="${FOOTER_STYLE} border: none; padding: 0;">Confidential | Metaminds Studio Private Limited</td>
      <td style="${FOOTER_STYLE} border: none; padding: 0; text-align: right;"></td>
    </tr>
  </table>`;
}

function toUint8Array(result: ArrayBuffer | Blob | Buffer | Uint8Array): Promise<Uint8Array> {
  if (result instanceof Uint8Array) return Promise.resolve(result);
  if (Buffer.isBuffer(result)) return Promise.resolve(new Uint8Array(result));
  if (result instanceof ArrayBuffer) return Promise.resolve(new Uint8Array(result));
  return (result as Blob).arrayBuffer().then((buf) => new Uint8Array(buf));
}

export async function generateDocxReport(
  report: AuditReport,
  variant: ReportExportVariant = "full"
): Promise<Uint8Array> {
  const allPages = report.pageResults;
  const data = prepareReportForExport(report, variant);
  const meta = getBrandedPdfMeta(data, variant);
  const html = prepareHtmlForDocx(buildBrandedReportHtml(data, variant, allPages));

  const result = await HTMLtoDOCX(
    html,
    buildDocxHeaderHtml(meta.headerText),
    {
      orientation: "portrait",
      pageSize: { width: A4_WIDTH, height: A4_HEIGHT },
      margins: {
        top: TOP_BOTTOM_MARGIN,
        bottom: TOP_BOTTOM_MARGIN,
        left: SIDE_MARGIN,
        right: SIDE_MARGIN,
        header: Math.round(8 * MM_TO_TWIP),
        footer: Math.round(8 * MM_TO_TWIP),
      },
      title: `SEO Audit Report — ${meta.client}`,
      creator: "Metaminds Studio Private Limited",
      lastModifiedBy: "Metaminds Studio Private Limited",
      header: true,
      footer: true,
      pageNumber: true,
      skipFirstHeaderFooter: true,
      font: "Calibri",
      fontSize: 22,
      lang: "en-US",
      table: {
        borderOptions: {
          size: 1,
          stroke: "single",
          color: "D4C9E0",
        },
      },
      heading: {
        heading1: { font: "Calibri", fontSize: 36, bold: true },
        heading2: { font: "Calibri", fontSize: 28, bold: true },
        heading3: { font: "Calibri", fontSize: 24, bold: true },
      },
    },
    buildDocxFooterHtml()
  );

  const raw = await toUint8Array(result);
  return patchDocxPageBackground(raw);
}
