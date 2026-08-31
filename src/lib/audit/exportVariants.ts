import type { AuditReport } from "@/types/audit.types";
import { buildRiskFocusedReport } from "@/lib/audit/riskFocusedReport";

export type ReportExportVariant = "full" | "risk-focused" | "risk-findings-only";

export interface ExportVariantMeta {
  isRisk: boolean;
  findingsOnly: boolean;
  fileSuffix: string;
  label: string;
}

export function getExportVariantMeta(variant: ReportExportVariant): ExportVariantMeta {
  switch (variant) {
    case "risk-findings-only":
      return {
        isRisk: true,
        findingsOnly: true,
        fileSuffix: "risk-findings",
        label: "Risk Findings",
      };
    case "risk-focused":
      return {
        isRisk: true,
        findingsOnly: false,
        fileSuffix: "risk-focused",
        label: "Risk-Focused",
      };
    default:
      return {
        isRisk: false,
        findingsOnly: false,
        fileSuffix: "full",
        label: "Full Audit",
      };
  }
}

export function prepareReportForExport(
  report: AuditReport,
  variant: ReportExportVariant
): AuditReport {
  if (variant === "full") return report;
  return buildRiskFocusedReport(report);
}

export function shouldIncludeRecommendations(variant: ReportExportVariant): boolean {
  return !getExportVariantMeta(variant).findingsOnly;
}

export function pdfVariantKey(
  variant: ReportExportVariant
): "full" | "risk" | "findings" {
  if (variant === "risk-findings-only") return "findings";
  if (variant === "risk-focused") return "risk";
  return "full";
}
