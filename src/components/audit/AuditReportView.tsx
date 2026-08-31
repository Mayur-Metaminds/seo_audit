"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { AuditReport } from "@/types/audit.types";
import { ScoreOverview } from "./ScoreOverview";
import { CategoryBreakdown } from "./CategoryBreakdown";
import { ChecklistResults } from "./ChecklistResults";
import { PageReportTable } from "./PageReportTable";
import { RemainingPagesList } from "./RemainingPagesList";
import { GrammarSuggestionsPanel } from "./GrammarSuggestionsPanel";
import { loadReport } from "@/lib/audit/reportCache";
import { getExportVariantMeta } from "@/lib/audit/exportVariants";
import { generateMarkdownReport, type ReportExportVariant } from "@/lib/audit/reportExport";
import { Download, FileText, ArrowLeft, Loader2, AlertTriangle, FileType } from "lucide-react";

interface AuditReportViewProps {
  auditId: string;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

type ExportFormat = "pdf" | "markdown" | "docx";
type ExportKey = `${ReportExportVariant}-${ExportFormat}`;

async function downloadExport(
  report: AuditReport,
  variant: ReportExportVariant,
  format: ExportFormat
) {
  const dateStr = new Date().toISOString().slice(0, 10);
  const suffix = getExportVariantMeta(variant).fileSuffix;
  const base = `seo-audit-${report.domain}-${suffix}-${dateStr}`;

  if (format === "markdown") {
    const md = generateMarkdownReport(report, variant);
    triggerDownload(new Blob([md], { type: "text/markdown;charset=utf-8" }), `${base}.md`);
    return;
  }

  const res = await fetch(`/api/export?format=${format}&variant=${variant}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(report),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Export failed" }));
    throw new Error(typeof err.error === "string" ? err.error : "Export failed");
  }
  const blob = await res.blob();
  triggerDownload(blob, `${base}.${format === "docx" ? "docx" : "pdf"}`);
}

const EXPORT_GROUPS: Array<{
  variant: ReportExportVariant;
  label: string;
  tone: "default" | "warning" | "muted";
}> = [
  { variant: "full", label: "Full audit", tone: "default" },
  { variant: "risk-focused", label: "Risk-focused", tone: "warning" },
  { variant: "risk-findings-only", label: "Findings only", tone: "muted" },
];

export function AuditReportView({ auditId }: AuditReportViewProps) {
  const [report, setReport] = useState<AuditReport | null>(null);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState<ExportKey | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const stored = await loadReport(auditId);
      if (cancelled) return;
      if (!stored) {
        setError("Report not found in this browser. Run a new audit from the home page.");
        return;
      }
      setReport(stored);
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [auditId]);

  async function handleExport(variant: ReportExportVariant, format: ExportFormat) {
    if (!report) return;
    const key: ExportKey = `${variant}-${format}`;
    setExporting(key);
    setError("");
    try {
      await downloadExport(report, variant, format);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(null);
    }
  }

  if (error && !report) {
    return (
      <div className="rounded-xl border border-danger/30 bg-danger/10 p-6 text-center space-y-4">
        <p className="text-danger">{error}</p>
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-accent hover:underline">
          <ArrowLeft className="h-4 w-4" />
          Run a new audit
        </Link>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    );
  }

  if (report.status === "failed") {
    return (
      <div className="rounded-xl border border-danger/30 bg-danger/10 p-6">
        <h2 className="text-lg font-semibold text-danger mb-2">Audit Failed</h2>
        <p className="text-muted">{report.error || "An unknown error occurred."}</p>
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-accent hover:underline mt-4">
          <ArrowLeft className="h-4 w-4" />
          Try again
        </Link>
      </div>
    );
  }

  function btnClass(tone: "default" | "warning" | "muted") {
    if (tone === "warning") {
      return "inline-flex items-center gap-1.5 rounded-lg border border-warning/40 bg-warning/10 text-warning px-3 py-1.5 text-xs font-medium hover:bg-warning/20 transition-colors disabled:opacity-50";
    }
    if (tone === "muted") {
      return "inline-flex items-center gap-1.5 rounded-lg border border-card-border bg-card/80 px-3 py-1.5 text-xs font-medium hover:bg-card-border/30 transition-colors disabled:opacity-50";
    }
    return "inline-flex items-center gap-1.5 rounded-lg bg-accent text-white px-3 py-1.5 text-xs font-medium hover:bg-accent-hover transition-colors disabled:opacity-50";
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Audit Report</h1>
            <p className="text-muted mt-1 font-mono text-sm">{report.url}</p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg border border-card-border bg-card px-4 py-2 text-sm font-medium hover:bg-card-border/30 transition-colors self-start sm:self-auto"
          >
            <ArrowLeft className="h-4 w-4" />
            New Audit
          </Link>
        </div>

        <div className="rounded-xl border border-card-border bg-card p-4 space-y-3">
          <p className="text-sm font-medium">Download report</p>
          {EXPORT_GROUPS.map((group) => (
            <div key={group.variant} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
              <span className="text-xs text-muted w-28 shrink-0">{group.label}</span>
              <div className="flex flex-wrap gap-2">
                {(["pdf", "markdown", "docx"] as ExportFormat[]).map((format) => {
                  const key: ExportKey = `${group.variant}-${format}`;
                  const label = format === "markdown" ? "MD" : format.toUpperCase();
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleExport(group.variant, format)}
                      disabled={!!exporting}
                      className={btnClass(group.tone)}
                    >
                      {exporting === key ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : format === "markdown" ? (
                        <FileText className="h-3.5 w-3.5" />
                      ) : format === "docx" ? (
                        <FileType className="h-3.5 w-3.5" />
                      ) : group.tone === "warning" ? (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {EXPORT_GROUPS.find((g) => g.variant === "risk-findings-only") && (
            <p className="text-xs text-muted pt-1">
              Findings only omits recommendations and fix guidance — issues and evidence only.
            </p>
          )}
        </div>
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      <ScoreOverview report={report} />
      <GrammarSuggestionsPanel report={report} />
      <RemainingPagesList report={report} />
      <CategoryBreakdown categories={report.categoryScores} />
      <ChecklistResults categories={report.categoryScores} />
      <PageReportTable
        pages={report.pageResults}
        catalogChecks={report.categoryScores.flatMap((c) => c.checks)}
      />
    </div>
  );
}
