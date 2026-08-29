import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { AuditReport, CheckResult } from "@/types/audit.types";
import { FRAMEWORK_CHECKPOINTS, getGrade, TOTAL_CHECKPOINTS } from "@/data/framework";
import { getCheckpointCatalogRows } from "@/lib/audit/checkpointCatalog";
import { buildRiskFocusedReport } from "@/lib/audit/riskFocusedReport";
import type { ReportExportVariant } from "@/lib/audit/reportExport";
import {
  buildRecommendedActions,
  checkpointShortLabel,
  formatPriorityFinding,
  gradeLongLabel,
  gradeShortLabel,
  pageIssueSummary,
  pagePath,
  reportScorePercentage,
  useTableForCategory,
} from "@/lib/audit/reportFormat";
import { formatBytes, formatMs } from "@/lib/utils/url";

const COLORS = {
  brand: [29, 155, 240] as [number, number, number],
  dark: [15, 20, 25] as [number, number, number],
  text: [51, 51, 51] as [number, number, number],
  muted: [120, 130, 140] as [number, number, number],
  pass: [0, 186, 124] as [number, number, number],
  warn: [255, 173, 31] as [number, number, number],
  fail: [244, 33, 46] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
  lightGray: [248, 249, 250] as [number, number, number],
};

function statusColor(status: string): [number, number, number] {
  if (status === "pass") return COLORS.pass;
  if (status === "warn") return COLORS.warn;
  if (status === "fail") return COLORS.fail;
  return COLORS.muted;
}

function statusLabel(status: string): string {
  return { pass: "PASS", warn: "WARN", fail: "FAIL", na: "N/A", manual: "MANUAL" }[status] || status.toUpperCase();
}

function stripMarkdown(text: string): string {
  return text.replace(/\*\*/g, "");
}

function lastTableY(doc: jsPDF): number {
  return (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
}

export function generatePdfReport(
  report: AuditReport,
  variant: ReportExportVariant = "full"
): Uint8Array {
  const data = variant === "risk-focused" ? buildRiskFocusedReport(report) : report;
  return renderPdfReport(data, variant);
}

export function generateRiskFocusedPdfReport(report: AuditReport): Uint8Array {
  return generatePdfReport(report, "risk-focused");
}

function renderPdfReport(report: AuditReport, variant: ReportExportVariant): Uint8Array {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;
  const isRisk = variant === "risk-focused";

  function addPage() {
    doc.addPage();
    y = margin;
  }

  function checkSpace(needed: number) {
    if (y + needed > pageHeight - margin) {
      addPage();
    }
  }

  function sectionRule() {
    checkSpace(6);
    doc.setDrawColor(...COLORS.muted);
    doc.setLineWidth(0.2);
    doc.line(margin, y, pageWidth - margin, y);
    y += 5;
  }

  function heading(text: string, size: number, color = COLORS.dark) {
    checkSpace(size * 0.5 + 6);
    doc.setFontSize(size);
    doc.setTextColor(...color);
    doc.setFont("helvetica", "bold");
    doc.text(text, margin, y + size * 0.35);
    y += size * 0.45 + 3;
  }

  function subheading(text: string, size = 10, color = COLORS.brand) {
    checkSpace(size * 0.5 + 5);
    doc.setFontSize(size);
    doc.setTextColor(...color);
    doc.setFont("helvetica", "bold");
    doc.text(text, margin, y + size * 0.35);
    y += size * 0.45 + 2;
  }

  function bodyText(text: string, size = 9, color = COLORS.text) {
    doc.setFontSize(size);
    doc.setTextColor(...color);
    doc.setFont("helvetica", "normal");
    const lines = doc.splitTextToSize(text, contentWidth);
    checkSpace(lines.length * (size * 0.35) + 2);
    doc.text(lines, margin, y + size * 0.3);
    y += lines.length * (size * 0.35) + 2;
  }

  function bulletText(text: string, size = 8, indent = 4) {
    doc.setFontSize(size);
    doc.setTextColor(...COLORS.text);
    doc.setFont("helvetica", "normal");
    const lines = doc.splitTextToSize(text, contentWidth - indent);
    checkSpace(lines.length * (size * 0.35) + 1.5);
    doc.text(`• ${lines[0]}`, margin + indent, y + size * 0.3);
    for (let i = 1; i < lines.length; i++) {
      y += size * 0.35;
      checkSpace(size * 0.35);
      doc.text(lines[i], margin + indent + 3, y + size * 0.3);
    }
    y += size * 0.35 + 1.5;
  }

  function addFooter(pageNum: number, totalPages: number) {
    const footerY = pageHeight - 8;
    doc.setFontSize(7);
    doc.setTextColor(...COLORS.muted);
    doc.setFont("helvetica", "normal");
    doc.text(`Metaminds SEO Audit Report — ${report.domain}`, margin, footerY);
    doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - margin, footerY, { align: "right" });
  }

  function renderCheckDetail(check: CheckResult) {
    const cp = FRAMEWORK_CHECKPOINTS.find((f) => f.id === check.checkpointId);
    const titleColor = statusColor(check.status);
    subheading(`${statusLabel(check.status)} #${check.checkpointId}: ${cp?.name || "Check"}`, 9, titleColor);
    bulletText(`Score: ${check.score} / ${check.maxScore}`, 8);
    bulletText(`Finding: ${check.message}`, 8);
    if (check.recommendation) {
      bulletText(`Recommendation: ${check.recommendation}`, 8);
    }
    if (check.evidence?.length) {
      bulletText("Evidence:", 8);
      for (const item of check.evidence.slice(0, 8)) {
        bulletText(item, 7.5, 8);
      }
    }
    if (check.affectedUrls?.length) {
      bulletText("Affected URLs:", 8);
      for (const url of check.affectedUrls.slice(0, 8)) {
        bulletText(url, 7.5, 8);
      }
    }
    y += 2;
  }

  const percentage = reportScorePercentage(report);
  const gradeKey = getGrade(percentage);
  const gradeLabel = gradeLongLabel(percentage);
  const gradeShort = gradeShortLabel(percentage);
  const gradeColor = {
    elite: COLORS.pass,
    good: COLORS.brand,
    "needs-work": COLORS.warn,
    critical: COLORS.fail,
  }[gradeKey];

  // ── Cover Banner ──
  doc.setFillColor(...COLORS.dark);
  doc.rect(0, 0, pageWidth, 50, "F");

  doc.setFontSize(22);
  doc.setTextColor(...COLORS.white);
  doc.setFont("helvetica", "bold");
  const reportTitle = isRisk ? "SEO Audit — Risk-Focused" : "SEO Audit Report";
  const reportSubtitle = isRisk
    ? `Metaminds SEO Check — risk-focused (${TOTAL_CHECKPOINTS}-check framework)`
    : `Metaminds SEO Check — ${TOTAL_CHECKPOINTS} checkpoints`;

  doc.text(reportTitle, margin, 20);

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(180, 190, 200);
  doc.text(report.url, margin, 29);
  doc.text(
    `${new Date(report.completedAt || report.startedAt).toLocaleDateString()} — ${reportSubtitle}`,
    margin,
    37
  );

  doc.setFillColor(...gradeColor);
  doc.roundedRect(pageWidth - margin - 40, 10, 40, 28, 3, 3, "F");
  doc.setFontSize(26);
  doc.setTextColor(...COLORS.white);
  doc.setFont("helvetica", "bold");
  doc.text(`${percentage}%`, pageWidth - margin - 20, 25, { align: "center" });
  doc.setFontSize(8);
  doc.text(gradeLabel, pageWidth - margin - 20, 33, { align: "center" });

  y = 58;

  // ── Audit checklist ──
  heading(`Audit Checklist (${TOTAL_CHECKPOINTS} checkpoints)`, 13);

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [["#", "Check", "Category", "Priority"]],
    body: getCheckpointCatalogRows(),
    theme: "striped",
    headStyles: { fillColor: COLORS.dark, textColor: COLORS.white, fontSize: 7, fontStyle: "bold", cellPadding: 1.2 },
    bodyStyles: { fontSize: 6.5, textColor: COLORS.text, cellPadding: 1.1 },
    alternateRowStyles: { fillColor: COLORS.lightGray },
    columnStyles: {
      0: { cellWidth: 8 },
      1: { cellWidth: 72 },
      2: { cellWidth: 38 },
      3: { cellWidth: 16 },
    },
  });

  y = lastTableY(doc) + 6;
  sectionRule();

  // ── Executive Summary ──
  heading("Executive Summary", 14);
  bodyText(
    `Overall Score: ${report.overallScore} / ${report.maxScore} (${percentage}%) — ${gradeShort}`,
    10,
    COLORS.dark
  );

  const summaryRows: string[][] = [
    ["Passed", String(report.summary.passed)],
    ["Warnings", String(report.summary.warnings)],
    ["Failed", String(report.summary.failed)],
    ["Manual Review", String(report.summary.manual)],
    ["Pages Audited", String(report.pagesAudited)],
    ["Total Pages Found", String(report.totalPagesFound)],
  ];
  if ((report.remainingUrls || []).length > 0) {
    summaryRows.push(["Remaining (not audited)", String(report.remainingUrls.length)]);
  }

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [["Metric", "Count"]],
    body: summaryRows,
    theme: "striped",
    headStyles: { fillColor: COLORS.dark, textColor: COLORS.white, fontSize: 8, fontStyle: "bold", cellPadding: 1.5 },
    bodyStyles: { fontSize: 8, textColor: COLORS.text, cellPadding: 1.2 },
    alternateRowStyles: { fillColor: COLORS.lightGray },
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 55 } },
  });

  y = lastTableY(doc) + 4;
  bodyText(
    `Scoring basis: ${report.overallScore} points earned / ${report.maxScore} applicable points = ${percentage}%`,
    8,
    COLORS.muted
  );

  if (!isRisk && report.summary.strengths.length > 0) {
    y += 2;
    subheading("Strengths", 10, COLORS.pass);
    for (const strength of report.summary.strengths.slice(0, 10)) {
      bulletText(strength, 8);
    }
  }

  const remaining = report.remainingUrls || [];
  if (remaining.length > 0) {
    y += 2;
    subheading("Remaining URLs (not audited)", 10, COLORS.warn);
    for (const url of remaining.slice(0, 25)) {
      bulletText(url, 7.5);
    }
    if (remaining.length > 25) {
      bodyText(`…and ${remaining.length - 25} more`, 7.5, COLORS.muted);
    }
  }

  // ── Priority Findings ──
  if (report.summary.topIssues.length > 0) {
    sectionRule();
    heading("Priority Findings", 13);
    report.summary.topIssues.slice(0, 12).forEach((issue, i) => {
      bodyText(stripMarkdown(formatPriorityFinding(issue, i + 1)), 8.5);
    });
  }

  // ── Category Breakdown ──
  sectionRule();
  heading(`Category Breakdown${isRisk ? " (in scope)" : ""}`, 13);

  const categoryRows = report.categoryScores.map((cat) => [
    cat.label,
    String(cat.score),
    String(cat.maxScore),
    `${cat.percentage}%`,
  ]);
  if (isRisk) {
    categoryRows.push([
      "Total (risk scope)",
      String(report.overallScore),
      String(report.maxScore),
      `${percentage}%`,
    ]);
  }

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [["Category", "Score", "Max", "%"]],
    body: categoryRows,
    theme: "striped",
    headStyles: { fillColor: COLORS.dark, textColor: COLORS.white, fontSize: 8, fontStyle: "bold", cellPadding: 1.5 },
    bodyStyles: { fontSize: 8, textColor: COLORS.text, cellPadding: 1.5 },
    alternateRowStyles: { fillColor: COLORS.lightGray },
    didParseCell: (data) => {
      if (isRisk && data.section === "body" && data.row.index === categoryRows.length - 1) {
        data.cell.styles.fontStyle = "bold";
      }
    },
  });

  y = lastTableY(doc) + 6;
  sectionRule();

  // ── Detailed Findings ──
  heading("Detailed Findings", 13);

  for (const cat of report.categoryScores) {
    checkSpace(20);
    subheading(cat.label, 11);

    if (useTableForCategory(cat.category)) {
      const rows = cat.checks.map((check) => {
        const finding =
          check.status === "fail" && /\d/.test(check.message)
            ? check.message
            : check.message;
        return [
          checkpointShortLabel(check.checkpointId),
          statusLabel(check.status),
          `${check.score}/${check.maxScore}`,
          finding,
        ];
      });

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [["Check", "Status", "Score", "Finding"]],
        body: rows,
        theme: "striped",
        headStyles: { fillColor: COLORS.dark, textColor: COLORS.white, fontSize: 7, fontStyle: "bold", cellPadding: 1.2 },
        bodyStyles: { fontSize: 7, textColor: COLORS.text, cellPadding: 1.2 },
        alternateRowStyles: { fillColor: COLORS.lightGray },
        columnStyles: {
          0: { cellWidth: 38 },
          1: { cellWidth: 14 },
          2: { cellWidth: 14 },
          3: { cellWidth: contentWidth - 66 },
        },
        didParseCell: (data) => {
          if (data.column.index === 1 && data.section === "body") {
            data.cell.styles.textColor = statusColor(data.cell.text[0].toLowerCase());
            data.cell.styles.fontStyle = "bold";
          }
        },
      });

      y = lastTableY(doc) + 3;
      bodyText(
        `Category total: ${cat.score} / ${cat.maxScore} (${cat.percentage}%)`,
        8,
        COLORS.muted
      );
    } else {
      for (const check of cat.checks) {
        renderCheckDetail(check);
      }
      if (cat.maxScore > 0) {
        bodyText(
          `Category total: ${cat.score} / ${cat.maxScore} (${cat.percentage}%)`,
          8,
          COLORS.muted
        );
      }
    }

    y += 2;
    sectionRule();
  }

  // ── Per-Page Summary ──
  heading("Per-Page Summary", 13);

  const pagesWithIssues = report.pageResults.filter((p) => p.issues.length > 0);
  const perPageRows = (pagesWithIssues.length > 0 ? pagesWithIssues : report.pageResults).slice(
    0,
    isRisk ? 50 : 100
  );

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [["Page", "HTTP", "TTFB", "Size", "Issues"]],
    body: perPageRows.map((page) => [
      pagePath(page.url),
      String(page.statusCode),
      formatMs(page.responseTimeMs),
      formatBytes(page.pageSizeBytes),
      pageIssueSummary(page),
    ]),
    theme: "striped",
    headStyles: { fillColor: COLORS.dark, textColor: COLORS.white, fontSize: 7.5, fontStyle: "bold", cellPadding: 1.2 },
    bodyStyles: { fontSize: 7, textColor: COLORS.text, cellPadding: 1.2 },
    alternateRowStyles: { fillColor: COLORS.lightGray },
    columnStyles: {
      0: { cellWidth: 55 },
      1: { cellWidth: 12 },
      2: { cellWidth: 16 },
      3: { cellWidth: 16 },
      4: { cellWidth: contentWidth - 99 },
    },
    didParseCell: (data) => {
      if (data.column.index === 4 && data.section === "body") {
        const val = data.cell.text[0];
        if (val === "Clean") data.cell.styles.textColor = COLORS.pass;
        else data.cell.styles.textColor = COLORS.fail;
      }
    },
  });

  y = lastTableY(doc) + 4;
  const totalPagesShown = perPageRows.length;
  const totalPagesAvailable =
    pagesWithIssues.length > 0 ? pagesWithIssues.length : report.pageResults.length;
  if (totalPagesAvailable > totalPagesShown) {
    bodyText(`…and ${totalPagesAvailable - totalPagesShown} more page(s)`, 7.5, COLORS.muted);
  }

  // ── Recommended actions ──
  const actions = buildRecommendedActions(report);
  if (actions.length > 0) {
    sectionRule();
    heading("Recommended actions (priority order)", 13);
    actions.forEach((action, i) => {
      bodyText(`${i + 1}. ${action}`, 8.5);
    });
  }

  // ── Add page numbers ──
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    addFooter(i, totalPages);
  }

  return new Uint8Array(doc.output("arraybuffer"));
}
