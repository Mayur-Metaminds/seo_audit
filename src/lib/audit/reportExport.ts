import type { AuditReport } from "@/types/audit.types";
import { TOTAL_CHECKPOINTS } from "@/data/framework";
import { renderCheckpointCatalogBody } from "@/lib/audit/checkpointCatalog";
import { buildRiskFocusedReport } from "@/lib/audit/riskFocusedReport";
import {
  SECTION_RULE,
  buildRecommendedActions,
  formatPriorityFinding,
  gradeShortLabel,
  renderCategoryTableMarkdown,
  renderCheckDetailMarkdown,
  renderPerPageSummaryMarkdown,
  reportScorePercentage,
  useTableForCategory,
} from "@/lib/audit/reportFormat";

export type ReportExportVariant = "full" | "risk-focused";

export function generateMarkdownReport(
  report: AuditReport,
  variant: ReportExportVariant = "full"
): string {
  const data = variant === "risk-focused" ? buildRiskFocusedReport(report) : report;
  return renderMarkdownReport(data, variant);
}

export function generateRiskFocusedMarkdownReport(report: AuditReport): string {
  return generateMarkdownReport(report, "risk-focused");
}

function renderMarkdownReport(report: AuditReport, variant: ReportExportVariant): string {
  const percentage = reportScorePercentage(report);
  const gradeShort = gradeShortLabel(percentage);
  const isRisk = variant === "risk-focused";

  const title = isRisk ? "# SEO Audit Report — Risk-Focused View" : "# SEO Audit Report";
  const auditLabel = isRisk
    ? `Metaminds SEO Check — risk-focused view (${TOTAL_CHECKPOINTS}-check framework)`
    : `Metaminds SEO Check (${TOTAL_CHECKPOINTS} checkpoints)`;

  let md = `${title}\n\n`;
  md += `**URL:** ${report.url}  \n`;
  md += `**Domain:** ${report.domain}  \n`;
  md += `**Date:** ${new Date(report.completedAt || report.startedAt).toLocaleString()}  \n`;
  md += `**Audit:** ${auditLabel}\n`;

  md += SECTION_RULE;
  md += `## Audit Checklist (${TOTAL_CHECKPOINTS} checkpoints)\n\n`;
  md += renderCheckpointCatalogBody();

  md += SECTION_RULE;
  md += `## Executive Summary\n\n`;
  md += `**Overall Score:** **${report.overallScore} / ${report.maxScore} (${percentage}%)** — **${gradeShort}**\n\n`;
  md += `| Metric | Count |\n|--------|------:|\n`;
  md += `| Passed | ${report.summary.passed} |\n`;
  md += `| Warnings | ${report.summary.warnings} |\n`;
  md += `| Failed | ${report.summary.failed} |\n`;
  md += `| Manual Review | ${report.summary.manual} |\n`;
  md += `| Pages Audited | ${report.pagesAudited} |\n`;
  md += `| Total Pages Found | ${report.totalPagesFound} |\n`;
  if ((report.remainingUrls || []).length > 0) {
    md += `| Remaining (not audited) | ${report.remainingUrls.length} |\n`;
  }
  md += `\n`;

  md += `**Scoring basis:** ${report.overallScore} points earned / ${report.maxScore} applicable points = **${percentage}%**\n`;

  if (!isRisk && report.summary.strengths.length > 0) {
    md += `\n### Strengths\n\n`;
    for (const strength of report.summary.strengths.slice(0, 10)) {
      md += `- ${strength}\n`;
    }
    md += `\n`;
  }

  if ((report.remainingUrls || []).length > 0) {
    md += `\n### Remaining URLs (not audited)\n\n`;
    for (const url of report.remainingUrls.slice(0, 25)) {
      md += `- ${url}\n`;
    }
    if (report.remainingUrls.length > 25) {
      md += `\n_…and ${report.remainingUrls.length - 25} more_\n`;
    }
    md += `\n`;
  }

  if (report.summary.topIssues.length > 0) {
    md += SECTION_RULE;
    md += `## Priority Findings\n\n`;
    report.summary.topIssues.slice(0, 12).forEach((issue, i) => {
      md += `${formatPriorityFinding(issue, i + 1)}\n`;
    });
    md += `\n`;
  }

  md += SECTION_RULE;
  md += `## Category Breakdown${isRisk ? " (in scope)" : ""}\n\n`;
  md += `| Category | Score | Max | % |\n|----------|------:|----:|--:|\n`;
  for (const cat of report.categoryScores) {
    md += `| ${cat.label} | ${cat.score} | ${cat.maxScore} | ${cat.percentage}% |\n`;
  }
  if (isRisk) {
    md += `| **Total${isRisk ? " (risk scope)" : ""}** | **${report.overallScore}** | **${report.maxScore}** | **${percentage}%** |\n`;
  }
  md += `\n`;

  md += SECTION_RULE;
  md += `## Detailed Findings\n\n`;

  for (const cat of report.categoryScores) {
    md += `### ${cat.label}\n\n`;

    if (useTableForCategory(cat.category)) {
      md += renderCategoryTableMarkdown(cat.category, cat.checks, cat.score, cat.maxScore);
    } else {
      for (const check of cat.checks) {
        md += renderCheckDetailMarkdown(check);
      }
      if (cat.maxScore > 0) {
        md += `**Category total:** ${cat.score} / ${cat.maxScore} (${cat.percentage}%)\n\n`;
      }
    }

    md += SECTION_RULE;
  }

  const pagesWithIssues = report.pageResults.filter((p) => p.issues.length > 0);
  const perPageRows = pagesWithIssues.length > 0 ? pagesWithIssues : report.pageResults;

  md += `## Per-Page Summary\n\n`;
  md += renderPerPageSummaryMarkdown(perPageRows, isRisk ? 50 : 100);

  const actions = buildRecommendedActions(report);
  if (actions.length > 0) {
    md += SECTION_RULE;
    md += `## Recommended actions (priority order)\n\n`;
    actions.forEach((action, i) => {
      md += `${i + 1}. ${action}  \n`;
    });
    md += `\n`;
  }

  md += SECTION_RULE;
  md += `*Generated by Metaminds SEO Check${isRisk ? " — risk-focused view" : ""}.*\n`;

  return md;
}
