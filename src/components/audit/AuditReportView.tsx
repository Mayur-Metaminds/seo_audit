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
import {
  generateMarkdownReport,
  generateRiskFocusedMarkdownReport,
  type ReportExportVariant,
} from "@/lib/audit/reportExport";
import { Download, FileText, ArrowLeft, Loader2, AlertTriangle } from "lucide-react";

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

type ExportFormat = "pdf" | "markdown";
type ExportKey = `${ReportExportVariant}-${ExportFormat}`;

async function downloadExport(
  report: AuditReport,
  variant: ReportExportVariant,
  format: ExportFormat
) {
  const dateStr = new Date().toISOString().slice(0, 10);
  const suffix = variant === "risk-focused" ? "risk-focused" : "full";
  const base = `seo-audit-${report.domain}-${suffix}-${dateStr}`;

  if (format === "markdown") {
    const md =
      variant === "risk-focused"
        ? generateRiskFocusedMarkdownReport(report)
        : generateMarkdownReport(report);
    triggerDownload(new Blob([md], { type: "text/markdown;charset=utf-8" }), `${base}.md`);
    return;
  }

  if (format === "pdf") {
    const res = await fetch(`/api/export?format=pdf&variant=${variant}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(report),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: "PDF export failed" }));
      throw new Error(typeof err.error === "string" ? err.error : "PDF export failed");
    }
    const blob = await res.blob();
    triggerDownload(blob, `${base}.pdf`);
    return;
  }
}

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

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Audit Report</h1>
          <p className="text-muted mt-1 font-mono text-sm">{report.url}</p>
        </div>
        <div className="flex flex-wrap gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => handleExport("full", "pdf")}
            disabled={!!exporting}
            className="inline-flex items-center gap-2 rounded-lg bg-accent text-white px-4 py-2 text-sm font-medium hover:bg-accent-hover transition-colors disabled:opacity-50"
          >
            {exporting === "full-pdf" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Export PDF
          </button>
          <button
            type="button"
            onClick={() => handleExport("full", "markdown")}
            disabled={!!exporting}
            className="inline-flex items-center gap-2 rounded-lg border border-card-border bg-card px-4 py-2 text-sm font-medium hover:bg-card-border/30 transition-colors disabled:opacity-50"
          >
            {exporting === "full-markdown" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileText className="h-4 w-4" />
            )}
            Markdown
          </button>
          <button
            type="button"
            onClick={() => handleExport("risk-focused", "pdf")}
            disabled={!!exporting}
            className="inline-flex items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 text-warning px-4 py-2 text-sm font-medium hover:bg-warning/20 transition-colors disabled:opacity-50"
          >
            {exporting === "risk-focused-pdf" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <AlertTriangle className="h-4 w-4" />
            )}
            Risk PDF
          </button>
          <button
            type="button"
            onClick={() => handleExport("risk-focused", "markdown")}
            disabled={!!exporting}
            className="inline-flex items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 text-warning px-4 py-2 text-sm font-medium hover:bg-warning/20 transition-colors disabled:opacity-50"
          >
            {exporting === "risk-focused-markdown" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileText className="h-4 w-4" />
            )}
            Risk MD
          </button>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg border border-card-border bg-card px-4 py-2 text-sm font-medium hover:bg-card-border/30 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            New Audit
          </Link>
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
