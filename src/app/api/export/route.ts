import { NextResponse } from "next/server";
import type { AuditReport } from "@/types/audit.types";
import { getExportVariantMeta } from "@/lib/audit/exportVariants";
import { generateMarkdownReport, type ReportExportVariant } from "@/lib/audit/reportExport";
import { generateDocxReport } from "@/lib/audit/reportDocx";
import { generatePdfReport } from "@/lib/audit/reportPdf";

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
    const nameSuffix = getExportVariantMeta(variant).fileSuffix;

    if (format === "json") {
      return NextResponse.json(report);
    }

    if (format === "markdown" || format === "md") {
      const markdown = generateMarkdownReport(report, variant);
      return new NextResponse(markdown, {
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          "Content-Disposition": `attachment; filename="seo-audit-${report.domain}-${nameSuffix}-${dateStr}.md"`,
        },
      });
    }

    if (format === "docx") {
      const docx = await generateDocxReport(report, variant);
      return new NextResponse(new Uint8Array(docx), {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "Content-Disposition": `attachment; filename="seo-audit-${report.domain}-${nameSuffix}-${dateStr}.docx"`,
        },
      });
    }

    const pdf = await generatePdfReport(report, variant);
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
