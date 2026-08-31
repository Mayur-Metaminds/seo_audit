import type { AuditReport } from "@/types/audit.types";
import { TOTAL_CHECKPOINTS } from "@/data/framework";
import type { ReportExportVariant } from "@/lib/audit/reportExport";
import {
  getExportVariantMeta,
  pdfVariantKey,
  shouldIncludeRecommendations,
} from "@/lib/audit/exportVariants";
import { gradeLongLabel, gradeShortLabel, reportScorePercentage, useTableForCategory } from "@/lib/audit/reportFormat";
import { getReportAssetDataUri, type ReportAssetKey } from "@/lib/audit/pdf/assets";
import { buildReportPdfStyles } from "@/lib/audit/pdf/reportPdfStyles";
import { buildDocxReportStyles } from "@/lib/audit/pdf/reportDocxStyles";
import {
  buildHighestRiskPages,
  buildSiteWideIssueSummary,
  clientLabelFromDomain,
  esc,
  executiveNarrative,
  formatReportDate,
  groupPagesBySection,
  renderCategoryBreakdownRows,
  renderCategoryOverviewRows,
  renderCheckpointTables,
  renderDetailedCategorySection,
  renderExecutiveSummaryPanel,
  renderPriorityIssueRows,
  topFindingForPage,
  variantLabel,
  variantScopeTags,
  variantSubtitle,
} from "@/lib/audit/pdf/reportPdfHelpers";
import { formatMs } from "@/lib/utils/url";
import { pagePath } from "@/lib/audit/reportFormat";

function loadAssets(): Record<ReportAssetKey, string> {
  return {
    cover: getReportAssetDataUri("cover"),
    pageA: getReportAssetDataUri("pageA"),
    pageB: getReportAssetDataUri("pageB"),
    logo: getReportAssetDataUri("logo"),
    wordmark: getReportAssetDataUri("wordmark"),
  };
}

function renderCoverSection(
  report: AuditReport,
  variant: ReportExportVariant,
  assets: Record<ReportAssetKey, string>,
  className = "cover-page"
): string {
  const vKey = pdfVariantKey(variant);
  const client = clientLabelFromDomain(report.domain);
  const date = formatReportDate(report.completedAt || report.startedAt);

  return `<section class="${className}">
    <div class="cover-inner">
      <div class="cover-logo-block">
        <img class="logo" src="${assets.logo}" alt="Metaminds Studio" />
        <img class="wordmark" src="${assets.wordmark}" alt="Metaminds Studio — Design. Code. Animate." />
      </div>
      <div class="cover-main">
        <h1>SEO Audit Report</h1>
        <p class="cover-subtitle">${esc(variantSubtitle(vKey, report.domain))}</p>
        <p class="cover-meta">
          ${esc(report.url)} · ${report.pagesAudited} pages · ${TOTAL_CHECKPOINTS} Points We Check · ${esc(variantScopeTags(vKey))}
        </p>
      </div>
      <div class="cover-footer">
        <p><strong>Prepared for</strong> ${esc(client)}</p>
        <p><strong>Prepared by</strong> Metaminds Studio Private Limited · Thane · ${esc(date)}</p>
      </div>
    </div>
  </section>`;
}

export function buildCoverHtml(report: AuditReport, variant: ReportExportVariant): string {
  const assets = loadAssets();
  const client = clientLabelFromDomain(report.domain);
  const styles = buildReportPdfStyles(assets, { cover: true });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>SEO Audit Report — ${esc(client)}</title>
  <style>${styles}</style>
</head>
<body class="cover-body">
  ${renderCoverSection(report, variant, assets)}
</body>
</html>`;
}

function renderReportMainContent(
  report: AuditReport,
  variant: ReportExportVariant,
  allPageResults: AuditReport["pageResults"],
  mainClassName = "report-main"
): string {
  const meta = getExportVariantMeta(variant);
  const vKey = pdfVariantKey(variant);
  const includeRecommendations = shouldIncludeRecommendations(variant);
  const date = formatReportDate(report.completedAt || report.startedAt);
  const percentage = reportScorePercentage(report);
  const grade = gradeLongLabel(percentage);
  const gradeShort = gradeShortLabel(percentage);

  const checklistIntro = meta.findingsOnly
    ? `Every Metaminds SEO audit runs the same ${TOTAL_CHECKPOINTS}-point framework. This report lists risk findings only — no recommendations or fix guidance.`
    : meta.isRisk
      ? `Every Metaminds SEO audit runs the same ${TOTAL_CHECKPOINTS}-point framework. The tables below are the full checklist used on ${report.domain}. This risk-focused report then isolates the failing and warning items.`
      : `Every Metaminds SEO audit runs the same ${TOTAL_CHECKPOINTS}-point framework. The tables below are the full checklist used on ${report.domain}.`;

  const categorySectionStart = 4;
  const renderOpts = { includeRecommendations };
  const detailedSections = report.categoryScores
    .map((cat, idx) =>
      renderDetailedCategorySection(
        categorySectionStart + idx,
        cat.label,
        `Findings from the ${cat.label.toLowerCase()} category across ${report.pagesAudited} audited page(s).`,
        cat.checks,
        useTableForCategory(cat.category),
        renderOpts
      )
    )
    .join("");

  const siteWideSection = categorySectionStart + report.categoryScores.length;
  const highestRiskSection = siteWideSection + 1;
  const perPageSection = siteWideSection + 2;

  const siteWide = buildSiteWideIssueSummary({ ...report, pageResults: allPageResults });
  const riskPages = buildHighestRiskPages(allPageResults.length > 0 ? allPageResults : report.pageResults);
  const pageGroups = groupPagesBySection(allPageResults.length > 0 ? allPageResults : []);

  const siteWideRows = siteWide
    .map(([issue, count]) => `<tr><td>${esc(issue)}</td><td class="num">${count}</td></tr>`)
    .join("");

  const riskUrlRows = riskPages
    .map((page) => {
      const issues = page.issues
        .slice(0, 2)
        .map((i) => i.replace(/^\[?(?:FAIL|WARN)\]?\s*/i, ""))
        .join("; ");
      return `<tr>
        <td class="path">${esc(pagePath(page.url))}</td>
        <td class="center">${page.statusCode}</td>
        <td>${esc(issues || topFindingForPage(page))}</td>
      </tr>`;
    })
    .join("");

  const perPageSections = pageGroups
    .map((group) => {
      const rows = group.pages
        .slice(0, 40)
        .map(
          (page) => `<tr>
          <td class="path">${esc(pagePath(page.url))}</td>
          <td class="center">${page.statusCode}</td>
          <td class="num">${formatMs(page.responseTimeMs)}</td>
          <td class="num">${page.issues.length > 0 ? page.issues.length : "Clean"}</td>
          <td>${esc(topFindingForPage(page))}</td>
        </tr>`
        )
        .join("");

      return `<h3 class="page-group-title">${esc(group.title)}</h3>
      <div class="table-flow"><table class="compact-table">
        <thead><tr><th>Path</th><th>HTTP</th><th>TTFB</th><th>Issues</th><th>Top finding</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>`;
    })
    .join("");

  const execIntro = meta.findingsOnly
    ? `Risk findings snapshot for ${report.url}: issues only, no recommendations.`
    : meta.isRisk
      ? `Risk-focused snapshot for ${report.url}: crawlability, speed, rendering and content gaps.`
      : `Full audit snapshot for ${report.url}.`;

  const priorityTitle = meta.findingsOnly ? "Priority Findings" : "Priority Issues for Developers";
  const priorityIntro = meta.findingsOnly
    ? "Failures and warnings that most affect crawl, indexation, speed and AI visibility."
    : "The developer-facing failures and warnings that most suppress crawl, indexation, speed and AI visibility.";

  return `
  <main class="${mainClassName}">
  <section class="report-section">
    <h2 class="title-font">${TOTAL_CHECKPOINTS} Points We Check</h2>
    <p class="lead">The full Metaminds SEO Check: ${TOTAL_CHECKPOINTS} checkpoints across crawlability, on-page, architecture, speed, assets, security, E-E-A-T and AEO/GEO.</p>
    <p>${esc(checklistIntro)}</p>
    <div class="table-panel"><table>
      <thead><tr><th>Category</th><th>Checks</th><th>Focus</th></tr></thead>
      <tbody>${renderCategoryOverviewRows()}</tbody>
    </table></div>
    ${renderCheckpointTables()}
  </section>

  <section class="report-section section-start">
    <h2 class="section-num">1. Executive Summary</h2>
    <p class="section-intro">${esc(execIntro)}</p>
    ${renderExecutiveSummaryPanel(report, percentage, grade, gradeShort)}
    <p>${esc(executiveNarrative(report, vKey))}</p>
    <div class="table-panel metrics-table"><table>
      <thead><tr><th>Metric</th><th>Value</th></tr></thead>
      <tbody>
        <tr><td>Warning checks</td><td>${report.summary.warnings}</td></tr>
        <tr><td>Failed checks</td><td>${report.summary.failed}</td></tr>
        <tr><td>Pages audited / discovered</td><td>${report.pagesAudited} / ${report.totalPagesFound}</td></tr>
        <tr><td>Report date</td><td>${esc(date)}</td></tr>
      </tbody>
    </table></div>
  </section>

  <section class="report-section section-start">
    <h2 class="section-num">2. ${priorityTitle}</h2>
    <p class="section-intro">${esc(priorityIntro)}</p>
    <div class="table-panel"><table>
      <thead><tr><th>Issue</th><th>Description</th></tr></thead>
      <tbody>${renderPriorityIssueRows(report)}</tbody>
    </table></div>
  </section>

  <section class="report-section section-start">
    <h2 class="section-num">3. Category Breakdown</h2>
    <p class="section-intro">${meta.isRisk ? "In-scope category scores from the 90-check Metaminds SEO framework." : "Category scores from the full Metaminds SEO framework."}</p>
    <div class="table-panel"><table>
      <thead><tr><th>Category</th><th>Score</th><th>Max</th><th>%</th><th>Status</th></tr></thead>
      <tbody>${renderCategoryBreakdownRows(report, meta.isRisk)}</tbody>
    </table></div>
  </section>

  ${detailedSections}

  <section class="report-section">
    <h2 class="section-num">${siteWideSection}. Site-Wide Issue Summary</h2>
    <div class="table-panel"><table>
      <thead><tr><th>Issue</th><th>Pages affected</th></tr></thead>
      <tbody>${siteWideRows || `<tr><td colspan="2">No recurring issues detected.</td></tr>`}</tbody>
    </table></div>
  </section>

  <section class="report-section">
    <h2 class="section-num">${highestRiskSection}. Highest-Risk URLs</h2>
    <p class="section-intro">Pages that combine broken routes, extreme TTFB or the highest issue counts.</p>
    <div class="table-panel"><table class="compact-table">
      <thead><tr><th>URL</th><th>HTTP</th><th>Critical issues</th></tr></thead>
      <tbody>${riskUrlRows}</tbody>
    </table></div>
  </section>

  <section class="report-section">
    <h2 class="section-num">${perPageSection}. Per-Page Results</h2>
    <p class="section-intro">HTTP status, TTFB and issue counts for audited URLs. The crawl audited ${report.pagesAudited} URL(s).</p>
    ${perPageSections || `<p class="muted">No per-page results recorded.</p>`}
  </section>
  </main>`;
}

export function buildBodyHtml(
  report: AuditReport,
  variant: ReportExportVariant,
  allPageResults = report.pageResults
): string {
  const assets = loadAssets();
  const client = clientLabelFromDomain(report.domain);
  const styles = buildReportPdfStyles(assets, { cover: false });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>SEO Audit Report — ${esc(client)}</title>
  <style>${styles}</style>
</head>
<body class="report-body">
  ${renderReportMainContent(report, variant, allPageResults)}
</body>
</html>`;
}

/** Same branded HTML as PDF (cover + body) for DOCX conversion. */
export function buildBrandedReportHtml(
  report: AuditReport,
  variant: ReportExportVariant,
  allPageResults = report.pageResults
): string {
  const assets = loadAssets();
  const client = clientLabelFromDomain(report.domain);
  const styles = buildDocxReportStyles();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>SEO Audit Report — ${esc(client)}</title>
  <style>${styles}</style>
</head>
<body class="docx-body">
  ${renderCoverSection(report, variant, assets, "cover-page docx-cover")}
  ${renderReportMainContent(report, variant, allPageResults, "report-main docx-body-main")}
</body>
</html>`;
}

export function getBrandedPdfMeta(report: AuditReport, variant: ReportExportVariant) {
  const client = clientLabelFromDomain(report.domain);
  const label = variantLabel(pdfVariantKey(variant));
  return {
    client,
    variantLabel: label,
    headerText: `Metaminds Studio Private Limited | SEO Audit Report (${label}) | ${client}`,
  };
}
