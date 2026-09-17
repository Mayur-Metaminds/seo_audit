"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AuditReport, CheckResult } from "@/types/audit.types";
import { ScoreOverview } from "./ScoreOverview";
import { CategoryBreakdown } from "./CategoryBreakdown";
import { ChecklistResults } from "./ChecklistResults";
import { PageReportTable } from "./PageReportTable";
import { RemainingPagesList } from "./RemainingPagesList";
import { GrammarSuggestionsPanel } from "./GrammarSuggestionsPanel";
import { SolutionModal } from "./SolutionModal";
import { ContactStudioModal } from "./ContactStudioModal";
import { loadReport, saveReport } from "@/lib/audit/reportCache";
import { getExportVariantMeta } from "@/lib/audit/exportVariants";
import { generateMarkdownReport, type ReportExportVariant } from "@/lib/audit/reportExport";
import type { AuditJobRecord } from "@/lib/audit/auditJobStore";
import {
  PUBLIC_UNLOCK_LIMIT,
  replaceCheckInReport,
  slugFromDomain,
  type PublicAuditPayload,
  type UnlockResult,
} from "@/lib/audit/publicAudit";
import { publicResultPath, publicResultUrl, SEARCH_PATH, studioContactUrl } from "@/lib/siteConfig";
import { useAppChrome } from "@/components/layout/AppChrome";
import { WhatsAppButton } from "@/components/audit/WhatsAppButton";
import { Download, FileText, ArrowLeft, Loader2, AlertTriangle, FileType, Link2, Copy, Check } from "lucide-react";

interface AuditReportViewProps {
  auditId: string;
  /** When true, only load a published public result (for /results/{slug}). */
  publicOnly?: boolean;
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
type ViewMode = "public" | "private";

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

const CONTACT_URL = studioContactUrl();

export function AuditReportView({ auditId, publicOnly = false }: AuditReportViewProps) {
  const router = useRouter();
  const { setIsolate } = useAppChrome();
  const [report, setReport] = useState<AuditReport | null>(null);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState<ExportKey | null>(null);
  const [mode, setMode] = useState<ViewMode>(publicOnly ? "public" : "private");
  const [slug, setSlug] = useState(auditId);
  const [unlockedIds, setUnlockedIds] = useState<number[]>([]);
  const [solutionCheck, setSolutionCheck] = useState<CheckResult | null>(null);
  const [contactOpen, setContactOpen] = useState(false);
  const [slugInput, setSlugInput] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [publishedUrl, setPublishedUrl] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [pageUrl, setPageUrl] = useState("");

  useEffect(() => {
    setIsolate(publicOnly || mode === "public");
    return () => setIsolate(false);
  }, [mode, publicOnly, setIsolate]);

  useEffect(() => {
    if (typeof window !== "undefined") setPageUrl(window.location.href);
  }, [auditId, mode, slug]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (publicOnly) {
        try {
          const res = await fetch(`/api/public-audits/${encodeURIComponent(auditId)}`);
          if (res.ok) {
            const data = (await res.json()) as PublicAuditPayload;
            if (cancelled) return;
            setMode("public");
            setSlug(data.slug);
            setUnlockedIds(data.unlockedCheckpointIds || []);
            setReport(data.report);
            return;
          }
          if (!cancelled) setError("This shared result is not available.");
        } catch {
          if (!cancelled) setError("This shared result is not available.");
        }
        return;
      }

      // Private operator report: if this id is a published brand slug, send clients to /results/{slug}
      try {
        const res = await fetch(`/api/public-audits/${encodeURIComponent(auditId)}`);
        if (res.ok) {
          const data = (await res.json()) as PublicAuditPayload;
          if (cancelled) return;
          router.replace(publicResultPath(data.slug));
          return;
        }
      } catch {
        // Fall through
      }

      try {
        const jobRes = await fetch(`/api/audit/jobs/${encodeURIComponent(auditId)}`);
        if (jobRes.ok) {
          const job = (await jobRes.json()) as AuditJobRecord;
          if (cancelled) return;
          if (job.status === "queued" || job.status === "running") {
            router.replace(`/audit/run/${auditId}`);
            return;
          }
          if (job.status === "completed" && job.report) {
            await saveReport(job.report);
            setMode("private");
            setSlugInput(slugFromDomain(job.report.domain));
            setReport(job.report);
            return;
          }
          if (job.status === "failed") {
            setError(job.error || "Audit failed");
            return;
          }
        }
      } catch {
        // Fall through to IndexedDB.
      }

      const stored = await loadReport(auditId);
      if (cancelled) return;
      if (!stored) {
        setError(
          "Report not found in this browser. Run a new audit from the search page if needed."
        );
        return;
      }
      setMode("private");
      setSlugInput(slugFromDomain(stored.domain));
      setReport(stored);
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [auditId, publicOnly, router]);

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

  async function requestSolution(check: CheckResult) {
    if (mode === "private") {
      setSolutionCheck(check);
      return;
    }

    if (unlockedIds.includes(check.checkpointId) && (check.solutionCode || check.suggestion)) {
      setSolutionCheck(check);
      return;
    }

    try {
      const res = await fetch(`/api/public-audits/${encodeURIComponent(slug)}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checkpointId: check.checkpointId }),
      });
      const data = (await res.json()) as UnlockResult & { error?: string };
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "Could not open solution");
        return;
      }
      setUnlockedIds(data.unlockedCheckpointIds);
      if (data.status === "locked") {
        setContactOpen(true);
        return;
      }
      setReport((prev) => (prev ? replaceCheckInReport(prev, data.check) : prev));
      setSolutionCheck(data.check);
    } catch {
      setError("Could not open solution");
    }
  }

  async function handlePublish() {
    if (!report) return;
    setPublishing(true);
    setError("");
    try {
      const res = await fetch("/api/public-audits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: slugInput.trim().toLowerCase(), report }),
      });
      const data = await res.json().catch(() => ({ error: "Publish failed" }));
      if (!res.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Publish failed");
      }
      setPublishedUrl(publicResultUrl(data.slug, window.location.origin));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Publish failed");
    } finally {
      setPublishing(false);
    }
  }

  async function copyPublishedUrl() {
    if (!publishedUrl) return;
    try {
      await navigator.clipboard.writeText(publishedUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setError("Could not copy link");
    }
  }

  if (error && !report) {
    return (
      <div className="rounded-xl border border-danger/30 bg-danger/10 p-6 text-center space-y-4">
        <p className="text-danger">{error}</p>
        {mode !== "public" && (
          <Link href={SEARCH_PATH} className="inline-flex items-center gap-2 text-sm text-accent hover:underline">
            <ArrowLeft className="h-4 w-4" />
            Run a new audit
          </Link>
        )}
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
        {mode !== "public" && (
          <Link href={SEARCH_PATH} className="inline-flex items-center gap-2 text-sm text-accent hover:underline mt-4">
            <ArrowLeft className="h-4 w-4" />
            Try again
          </Link>
        )}
      </div>
    );
  }

  const isPublic = mode === "public";
  const shareReportUrl =
    publishedUrl ||
    pageUrl ||
    (isPublic ? publicResultUrl(slug) : undefined);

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
            <h1 className="text-2xl font-bold tracking-tight">
              {isPublic ? "Audit preview" : "Audit Report"}
            </h1>
            <p className="text-muted mt-1 font-mono text-sm">{report.url}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <WhatsAppButton
              siteUrl={report.url}
              domain={report.domain}
              reportUrl={shareReportUrl}
              label="WhatsApp us"
            />
            {!isPublic && (
              <Link
                href={SEARCH_PATH}
                className="inline-flex items-center gap-2 rounded-lg border border-card-border bg-card px-4 py-2 text-sm font-medium hover:bg-card-border/30 transition-colors"
              >
                <ArrowLeft className="h-4 w-4" />
                New Audit
              </Link>
            )}
          </div>
        </div>

        {isPublic && (
          <div className="rounded-xl border border-accent/30 bg-accent/10 p-4 space-y-3">
            <p className="text-sm font-medium text-foreground">
              Free preview — {unlockedIds.length} of {PUBLIC_UNLOCK_LIMIT} solutions unlocked on this
              link. Contact Metaminds Studio for the full report.
            </p>
            <div className="flex flex-wrap gap-2">
              <WhatsAppButton
                siteUrl={report.url}
                domain={report.domain}
                reportUrl={shareReportUrl}
                label="WhatsApp about this audit"
              />
              <a
                href={CONTACT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center text-sm text-accent hover:underline px-2"
              >
                Or visit Metaminds Studio
              </a>
            </div>
          </div>
        )}

        {!isPublic && (
          <div className="rounded-xl border border-card-border bg-card p-4 space-y-3">
            <p className="text-sm font-medium flex items-center gap-2">
              <Link2 className="h-4 w-4 text-accent" />
              Publish public link
            </p>
            <p className="text-xs text-muted">
              Visitors at <span className="font-mono">/results/{slugInput || "brand"}</span> see the
              audit without downloads or issue code. The first three solutions opened on that link
              stay unlocked for everyone. Reports are saved on the server for your domain.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={slugInput}
                onChange={(e) => setSlugInput(e.target.value.toLowerCase())}
                spellCheck={false}
                className="flex-1 rounded-lg border border-card-border bg-background px-3 py-2 text-sm font-mono"
                placeholder="workhall"
                aria-label="Public slug"
              />
              <button
                type="button"
                onClick={handlePublish}
                disabled={publishing || !slugInput.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent text-white px-4 py-2 text-sm font-medium hover:bg-accent-hover transition-colors disabled:opacity-50"
              >
                {publishing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Publish
              </button>
            </div>
            {publishedUrl && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <a
                  href={publishedUrl}
                  className="text-sm font-mono text-accent hover:underline break-all"
                >
                  {publishedUrl}
                </a>
                <button
                  type="button"
                  onClick={copyPublishedUrl}
                  className="inline-flex items-center gap-1.5 self-start text-xs px-2 py-1 rounded-md border border-card-border hover:bg-card-border/30"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedLink ? "Copied" : "Copy"}
                </button>
              </div>
            )}
          </div>
        )}

        {!isPublic && (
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
        )}
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      <ScoreOverview report={report} onRequestSolution={isPublic ? requestSolution : undefined} />
      {!isPublic && <GrammarSuggestionsPanel report={report} />}
      {!isPublic && <RemainingPagesList report={report} />}
      <CategoryBreakdown categories={report.categoryScores} />
      <ChecklistResults
        categories={report.categoryScores}
        viewMode={mode}
        unlockedIds={unlockedIds}
        onRequestSolution={isPublic ? requestSolution : undefined}
      />
      {!isPublic && (
        <PageReportTable
          pages={report.pageResults}
          catalogChecks={report.categoryScores.flatMap((c) => c.checks)}
        />
      )}

      {isPublic && (
        <>
          <SolutionModal
            check={solutionCheck || undefined}
            isOpen={!!solutionCheck}
            onClose={() => setSolutionCheck(null)}
            pageUrl={report.url}
            hideIssues
            allowCatalogFallback={false}
          />
          <ContactStudioModal
            isOpen={contactOpen}
            onClose={() => setContactOpen(false)}
            siteUrl={report.url}
            domain={report.domain}
            reportUrl={shareReportUrl}
          />
        </>
      )}
    </div>
  );
}
