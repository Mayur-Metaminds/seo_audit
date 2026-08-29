import { NextResponse } from "next/server";
import type { AuditReport } from "@/types/audit.types";
import {
  generateMarkdownReport,
  generateRiskFocusedMarkdownReport,
  type ReportExportVariant,
} from "@/lib/audit/reportExport";
import { generatePdfReport, generateRiskFocusedPdfReport } from "@/lib/audit/reportPdf";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format") || "pdf";
    const variant = (searchParams.get("variant") || "full") as ReportExportVariant;
    const report = (await request.json()) as AuditReport;

    if (!report?.id || !report?.domain || report.status !== "completed") {
      return NextResponse.json({ error: "Invalid or incomplete report" }, { status: 400 });
    }

    const dateStr = new Date().toISOString().slice(0, 10);
    const nameSuffix = variant === "risk-focused" ? "risk-focused" : "full";

    if (format === "json") {
      return NextResponse.json(report);
    }

    if (format === "markdown" || format === "md") {
      const markdown =
        variant === "risk-focused"
          ? generateRiskFocusedMarkdownReport(report)
          : generateMarkdownReport(report);
      return new NextResponse(markdown, {
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          "Content-Disposition": `attachment; filename="seo-audit-${report.domain}-${nameSuffix}-${dateStr}.md"`,
        },
      });
    }

    const pdf =
      variant === "risk-focused"
        ? await generateRiskFocusedPdfReport(report)
        : await generatePdfReport(report);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="seo-audit-${report.domain}-${nameSuffix}-${dateStr}.pdf"`,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Export failed" },
      { status: 500 }
    );
  }
}
