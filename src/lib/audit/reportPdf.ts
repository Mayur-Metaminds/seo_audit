import type { AuditReport } from "@/types/audit.types";
import type { ReportExportVariant } from "@/lib/audit/reportExport";
import { renderBrandedPdfReport } from "@/lib/audit/pdf/renderBrandedPdf";

export async function generatePdfReport(
  report: AuditReport,
  variant: ReportExportVariant = "full"
): Promise<Uint8Array> {
  return renderBrandedPdfReport(report, variant);
}

export async function generateRiskFocusedPdfReport(report: AuditReport): Promise<Uint8Array> {
  return generatePdfReport(report, "risk-focused");
}

export async function generateRiskFindingsPdfReport(report: AuditReport): Promise<Uint8Array> {
  return generatePdfReport(report, "risk-findings-only");
}
