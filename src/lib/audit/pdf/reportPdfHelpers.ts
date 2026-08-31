import type { AuditCategory, AuditReport, CheckResult, FrameworkCheckpoint, PageAuditResult } from "@/types/audit.types";
import {
  CATEGORY_LABELS,
  FRAMEWORK_CHECKPOINTS,
  TOTAL_CHECKPOINTS,
} from "@/data/framework";
import { pagePath } from "@/lib/audit/reportFormat";

const CATEGORY_ORDER = Object.keys(CATEGORY_LABELS) as AuditCategory[];

const CATEGORY_FOCUS: Record<AuditCategory, string> = {
  crawlability: "robots, sitemap, canonicals, hreflang, AI crawlers",
  "on-page": "titles, H1, schema, AEO/GEO, product markup",
  architecture: "HTTPS, CSR vs SSR, CWV, international, drift",
  "page-speed": "TTFB, LCP, INP, CLS, TBT, Speed Index, CrUX",
  assets: "images, CSS/JS, fonts, cache, HTTP/2, CDN",
  security: "headers, leaks, soft 404s, GSC/Bing, reputation",
  eeat: "authors, freshness, NAP, readability, SXO",
};

export function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function clientLabelFromDomain(domain: string): string {
  const base = domain.replace(/^www\./i, "").split(".")[0] || domain;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

export function formatReportDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function categoryStatusLabel(percentage: number): string {
  if (percentage >= 80) return "Good";
  if (percentage >= 60) return "Needs Work";
  return "Critical";
}

export function categoryStatusClass(percentage: number): string {
  if (percentage >= 80) return "status-good";
  if (percentage >= 60) return "status-warn";
  return "status-critical";
}

export function priorityBadgeClass(priority: string): string {
  return priority === "critical" || priority === "high" || priority === "medium" || priority === "low"
    ? priority
    : "medium";
}

export function checkpointById(id: number): FrameworkCheckpoint | undefined {
  return FRAMEWORK_CHECKPOINTS.find((cp) => cp.id === id);
}

export function renderCategoryOverviewRows(): string {
  let total = 0;
  const rows = CATEGORY_ORDER.map((cat) => {
    const count = FRAMEWORK_CHECKPOINTS.filter((cp) => cp.category === cat).length;
    total += count;
    return `<tr>
      <td>${esc(CATEGORY_LABELS[cat])}</td>
      <td class="num">${count}</td>
      <td>${esc(CATEGORY_FOCUS[cat])}</td>
    </tr>`;
  }).join("");

  return `${rows}<tr><td><strong>Total</strong></td><td class="num"><strong>${total}</strong></td><td><strong>Full Metaminds SEO Check</strong></td></tr>`;
}

export function renderCheckpointTables(): string {
  let html = "";
  for (const category of CATEGORY_ORDER) {
    const items = FRAMEWORK_CHECKPOINTS.filter((cp) => cp.category === category);
    if (items.length === 0) continue;

    html += `<h3 class="checklist-category">${esc(CATEGORY_LABELS[category])}</h3>
<div class="table-flow"><table>
<thead><tr><th>#</th><th>Check</th><th>Priority</th></tr></thead>
<tbody>`;

    for (const cp of items) {
      html += `<tr>
        <td class="num">${cp.id}</td>
        <td>${esc(cp.name)}</td>
        <td>${esc(cp.priority.toUpperCase())}</td>
      </tr>`;
    }

    html += `</tbody></table></div>`;
  }
  return html;
}

export function renderPriorityIssueRows(report: AuditReport): string {
  const issues = report.summary.topIssues.slice(0, 15);
  if (issues.length === 0) {
    return `<tr><td colspan="2">No priority issues recorded.</td></tr>`;
  }

  return issues
    .map((issue) => {
      const match = issue.match(/^#(\d+)\s+(.+)$/);
      if (!match) {
        return `<tr><td>—</td><td>${esc(issue)}</td></tr>`;
      }
      return `<tr><td><strong>#${match[1]}</strong></td><td>${esc(match[2])}</td></tr>`;
    })
    .join("");
}

export function gradeBadgeClass(percentage: number): string {
  if (percentage >= 90) return "elite";
  if (percentage >= 70) return "good";
  if (percentage >= 50) return "needs-work";
  return "critical";
}

export function renderExecutiveSummaryPanel(
  report: AuditReport,
  percentage: number,
  gradeLong: string,
  gradeShort: string
): string {
  const gradeClass = gradeBadgeClass(percentage);

  return `<div class="exec-panel avoid-break">
    <div class="exec-panel-body">
      <div class="exec-primary">
        <div class="exec-score-block">
          <div class="exec-score-label">Overall Score</div>
          <div class="exec-score-main">
            <span class="exec-score-value">${report.overallScore}</span>
            <span class="exec-score-max">/ ${report.maxScore}</span>
          </div>
          <div class="exec-score-percent">${percentage}%</div>
        </div>
        <div class="exec-grade-block">
          <div class="exec-score-label">Grade</div>
          <span class="exec-grade-pill ${gradeClass}">${esc(gradeShort)}</span>
          <div class="exec-grade-detail">${esc(gradeLong)}</div>
        </div>
      </div>
      <div class="exec-secondary">
        <div class="exec-stat">
          <span class="exec-stat-value fail">${report.summary.failed}</span>
          <span class="exec-stat-label">Failed</span>
        </div>
        <div class="exec-stat">
          <span class="exec-stat-value warn">${report.summary.warnings}</span>
          <span class="exec-stat-label">Warnings</span>
        </div>
        <div class="exec-stat">
          <span class="exec-stat-value neutral">${report.summary.passed}</span>
          <span class="exec-stat-label">Passed</span>
        </div>
        <div class="exec-stat">
          <span class="exec-stat-value neutral">${report.pagesAudited}</span>
          <span class="exec-stat-label">Pages Audited</span>
        </div>
      </div>
    </div>
  </div>`;
}

export function renderCategoryBreakdownRows(report: AuditReport, isRisk: boolean): string {
  const rows = report.categoryScores
    .map((cat) => {
      const status = categoryStatusLabel(cat.percentage);
      const statusClass = categoryStatusClass(cat.percentage).replace("status-", "");
      return `<tr>
      <td>${esc(cat.label)}</td>
      <td class="num">${cat.score}</td>
      <td class="num">${cat.maxScore}</td>
      <td class="num">${cat.percentage}%</td>
      <td class="center"><span class="status-pill ${statusClass}">${status}</span></td>
    </tr>`;
    })
    .join("");

  if (!isRisk) return rows;

  const pct =
    typeof report.scorePercentage === "number"
      ? report.scorePercentage
      : report.maxScore > 0
        ? Math.round((report.overallScore / report.maxScore) * 100)
        : 0;

  const totalStatus = categoryStatusLabel(pct);
  const totalClass = categoryStatusClass(pct).replace("status-", "");

  return `${rows}<tr>
    <td><strong>Total${isRisk ? " (risk scope)" : ""}</strong></td>
    <td class="num"><strong>${report.overallScore}</strong></td>
    <td class="num"><strong>${report.maxScore}</strong></td>
    <td class="num"><strong>${pct}%</strong></td>
    <td class="center"><span class="status-pill ${totalClass}"><strong>${totalStatus}</strong></span></td>
  </tr>`;
}

export function renderFindingCard(
  check: CheckResult,
  opts: { includeRecommendations?: boolean } = {}
): string {
  const cp = checkpointById(check.checkpointId);
  const status = check.status.toUpperCase();
  const priority = cp?.priority || "medium";
  const includeRecommendations = opts.includeRecommendations !== false;

  let body = `<p class="finding-body"><strong>Finding:</strong> ${esc(check.message)}</p>`;
  if (includeRecommendations && check.recommendation) {
    body += `<p class="finding-body"><strong>Recommendation:</strong> ${esc(check.recommendation)}</p>`;
  }
  if (check.evidence?.length) {
    body += `<ul class="evidence-list">${check.evidence
      .slice(0, 6)
      .map((e) => `<li>${esc(e)}</li>`)
      .join("")}</ul>`;
  }

  return `<div class="finding-card ${check.status} avoid-break">
    <div class="finding-head">
      <span class="badge ${check.status}">${status}</span>
      <span class="badge ${priorityBadgeClass(priority)}">${priority.toUpperCase()}</span>
      <span class="badge">${check.score}/${check.maxScore}</span>
      <span class="finding-title">#${check.checkpointId}: ${esc(cp?.name || "Check")}</span>
    </div>
    ${body}
  </div>`;
}

export function renderDetailedCategorySection(
  sectionNum: number,
  catLabel: string,
  intro: string,
  checks: CheckResult[],
  useTable: boolean,
  opts: { includeRecommendations?: boolean } = {}
): string {
  let inner = "";
  if (useTable) {
    inner = `<div class="table-flow"><table class="compact-table">
      <thead><tr><th>Check</th><th>Status</th><th>Score</th><th>Finding</th></tr></thead>
      <tbody>${checks
        .map((check) => {
          const cp = checkpointById(check.checkpointId);
          return `<tr>
            <td>#${check.checkpointId} ${esc(cp?.name.split("–")[0].split("-")[0].trim() || cp?.name || "")}</td>
            <td class="center">${check.status.toUpperCase()}</td>
            <td class="num">${check.score}/${check.maxScore}</td>
            <td>${esc(check.message)}</td>
          </tr>`;
        })
        .join("")}</tbody></table></div>`;
  } else {
    inner = checks.map((check) => renderFindingCard(check, opts)).join("");
  }

  return `<section class="report-section section-start">
    <h2 class="section-num">${sectionNum}. ${esc(catLabel)}</h2>
    <p class="section-intro">${esc(intro)}</p>
    ${inner}
  </section>`;
}

export function buildSiteWideIssueSummary(report: AuditReport): Array<[string, number]> {
  const counts = new Map<string, number>();

  for (const page of report.pageResults) {
    for (const issue of page.issues) {
      const match = issue.match(/#(\d+)/);
      if (!match) continue;
      const cp = checkpointById(Number(match[1]));
      const label = cp ? `#${cp.id} ${cp.name.split("–")[0].split("-")[0].trim()}` : `#${match[1]}`;
      counts.set(label, (counts.get(label) || 0) + 1);
    }
  }

  for (const check of report.categoryScores.flatMap((c) => c.checks)) {
    if ((check.status === "fail" || check.status === "warn") && check.affectedUrls?.length) {
      const cp = checkpointById(check.checkpointId);
      const label = cp ? `#${cp.id} ${cp.name.split("–")[0].split("-")[0].trim()}` : `#${check.checkpointId}`;
      counts.set(label, Math.max(counts.get(label) || 0, check.affectedUrls.length));
    }
  }

  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
}

export function buildHighestRiskPages(pages: PageAuditResult[], limit = 12): PageAuditResult[] {
  return [...pages]
    .sort((a, b) => {
      const score = (p: PageAuditResult) => {
        const fails = p.issues.filter((i) => /\[FAIL|FAIL/i.test(i)).length;
        const httpPenalty = p.statusCode >= 400 ? 1000 : 0;
        const ttfbPenalty = p.responseTimeMs > 3000 ? 500 : p.responseTimeMs > 1000 ? 200 : 0;
        return httpPenalty + fails * 10 + p.issues.length + ttfbPenalty;
      };
      return score(b) - score(a);
    })
    .slice(0, limit);
}

export function topFindingForPage(page: PageAuditResult): string {
  if (page.issues.length === 0) return "Clean";
  const first = page.issues[0];
  return first.replace(/^\[?(?:FAIL|WARN)\]?\s*/i, "").slice(0, 120);
}

export function groupPagesBySection(pages: PageAuditResult[]): Array<{ title: string; pages: PageAuditResult[] }> {
  const groups = new Map<string, PageAuditResult[]>();

  for (const page of pages) {
    const path = pagePath(page.url);
    let key = "Core and marketing pages";
    if (path.startsWith("/blog")) key = "Blog";
    else if (path.startsWith("/products") || path.startsWith("/feature")) key = "Features and products";
    else if (path.startsWith("/industries")) key = "Industries";
    else if (path.startsWith("/case-study")) key = "Case studies";
    else if (path.startsWith("/news-and-media")) key = "News & media";
    else if (path.startsWith("/use-cases")) key = "Use cases";
    else if (path.startsWith("/functions")) key = "Functions";

    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(page);
  }

  const order = [
    "Core and marketing pages",
    "Features and products",
    "Functions",
    "Industries",
    "Case studies",
    "Blog",
    "News & media",
    "Use cases",
  ];

  return order
    .filter((title) => groups.has(title))
    .map((title) => ({ title, pages: groups.get(title)! }));
}

export function executiveNarrative(
  report: AuditReport,
  variant: "full" | "risk" | "findings"
): string {
  const top = report.summary.topIssues.slice(0, 3).map((i) => i.replace(/^#\d+\s+/, "")).join("; ");
  const scope =
    variant === "findings"
      ? "risk findings report"
      : variant === "risk"
        ? "risk-focused view"
        : "full technical audit";
  return `This ${scope} of the Metaminds SEO Check (${TOTAL_CHECKPOINTS}-check framework) for ${report.url}, dated ${formatReportDate(report.completedAt || report.startedAt)}, summarises crawlability, speed, rendering and content signals across ${report.pagesAudited} audited page(s). Priority gaps include: ${top || "see detailed findings below"}.`;
}

export function variantSubtitle(
  variant: "full" | "risk" | "findings",
  domain: string
): string {
  if (variant === "findings") {
    return `Risk Findings Report for ${domain}`;
  }
  return variant === "risk"
    ? `Risk-Focused Technical & Content Analysis for ${domain}`
    : `Full Technical & Content Analysis for ${domain}`;
}

export function variantScopeTags(variant: "full" | "risk" | "findings"): string {
  return variant === "full"
    ? "Crawlability · On-Page · Architecture · Speed · Security · E-E-A-T · AEO / GEO"
    : "Crawlability · CSR / SSR · Core Web Vitals · AEO / GEO";
}

export function variantLabel(variant: "full" | "risk" | "findings"): string {
  if (variant === "findings") return "Risk Findings";
  return variant === "risk" ? "Risk-Focused" : "Full Audit";
}
