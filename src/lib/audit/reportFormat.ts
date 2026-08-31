import type { AuditReport, CheckResult, CheckStatus, PageAuditResult } from "@/types/audit.types";
import { FRAMEWORK_CHECKPOINTS, getGrade } from "@/data/framework";
import { formatBytes, formatMs } from "@/lib/utils/url";

export const SECTION_RULE = "\n---\n\n";

export function statusIcon(status: CheckStatus | string): string {
  return { pass: "✅", warn: "⚠️", fail: "❌", na: "➖", manual: "🔍" }[status] || "•";
}

export function gradeShortLabel(percentage: number): string {
  const grade = getGrade(percentage);
  return { elite: "Elite", good: "Good", "needs-work": "Needs Work", critical: "Critical" }[grade];
}

export function gradeLongLabel(percentage: number): string {
  const grade = getGrade(percentage);
  return {
    elite: "Elite (90%+)",
    good: "Good (70-89%)",
    "needs-work": "Needs Work (50-69%)",
    critical: "Critical Issues (<50%)",
  }[grade];
}

export function reportScorePercentage(report: AuditReport): number {
  if (typeof report.scorePercentage === "number") return report.scorePercentage;
  if (report.maxScore <= 0) return 0;
  return Math.round((report.overallScore / report.maxScore) * 100);
}

export function pagePath(url: string): string {
  try {
    const path = new URL(url).pathname;
    return path || "/";
  } catch {
    return url;
  }
}

export function pageIssueSummary(page: PageAuditResult): string {
  const fails = page.issues.filter((i) => /\[FAIL/i.test(i)).length;
  const warns = page.issues.filter((i) => /\[WARN/i.test(i)).length;
  const parts: string[] = [];
  if (fails > 0) parts.push(`${fails} fail${fails === 1 ? "" : "s"}`);
  if (warns > 0) parts.push(`${warns} warning${warns === 1 ? "" : "s"}`);
  return parts.length > 0 ? parts.join(" · ") : "Clean";
}

export function formatPriorityFinding(issue: string, index: number): string {
  const hashMatch = issue.match(/^#(\d+)\s+(.+)$/);
  if (!hashMatch) return `${index}. ${issue}`;

  const body = hashMatch[2].trim();
  const dashSplit = body.split(/\s+[–—]\s+/);
  if (dashSplit.length >= 2) {
    return `${index}. **#${hashMatch[1]} ${dashSplit[0].trim()}** — ${dashSplit.slice(1).join(" — ")}`;
  }

  const colonSplit = body.match(/^([^:]+):\s*(.+)$/);
  if (colonSplit) {
    return `${index}. **#${hashMatch[1]} ${colonSplit[1].trim()}** — ${colonSplit[2].trim()}`;
  }

  return `${index}. **#${hashMatch[1]}** — ${body}`;
}

export function checkpointShortLabel(checkpointId: number): string {
  const cp = FRAMEWORK_CHECKPOINTS.find((f) => f.id === checkpointId);
  if (!cp) return `#${checkpointId}`;
  const short = cp.name.split("–")[0].split("-")[0].trim();
  return `#${checkpointId} ${short}`;
}

export function renderCheckDetailMarkdown(
  check: CheckResult,
  opts: { includeRecommendations?: boolean } = {}
): string {
  const cp = FRAMEWORK_CHECKPOINTS.find((f) => f.id === check.checkpointId);
  const icon = statusIcon(check.status);
  const includeRecommendations = opts.includeRecommendations !== false;

  let md = `#### ${icon} #${check.checkpointId}: ${cp?.name || "Check"}\n\n`;
  md += `- **Status:** ${check.status.toUpperCase()}  \n`;
  md += `- **Score:** ${check.score} / ${check.maxScore}  \n`;
  md += `- **Finding:** ${check.message}  \n`;

  if (includeRecommendations && check.recommendation) {
    md += `- **Recommendation:** ${check.recommendation}  \n`;
  }

  if (check.evidence?.length) {
    md += `- **Evidence:**\n`;
    for (const item of check.evidence.slice(0, 10)) {
      md += `  - ${item}\n`;
    }
  }

  if (check.affectedUrls?.length) {
    md += `- **Affected URLs:**\n`;
    for (const url of check.affectedUrls.slice(0, 10)) {
      md += `  - ${url}\n`;
    }
  }

  md += `\n`;
  return md;
}

export function renderCategoryTableMarkdown(
  categoryKey: string,
  checks: CheckResult[],
  categoryScore: number,
  categoryMax: number
): string {
  let md = `| Check | Status | Score | Finding |\n`;
  md += `|-------|--------|------:|---------|\n`;

  for (const check of checks) {
    const label = checkpointShortLabel(check.checkpointId);
    const finding =
      check.status === "fail" && /\d/.test(check.message)
        ? `**${check.message}**`
        : check.message;
    md += `| ${label} | ${statusIcon(check.status)} | ${check.score}/${check.maxScore} | ${finding} |\n`;
  }

  if (categoryMax > 0) {
    const pct = Math.round((categoryScore / categoryMax) * 100);
    md += `\n**Category total:** ${categoryScore} / ${categoryMax} (${pct}%)\n\n`;
  } else {
    md += `\n`;
  }

  return md;
}

/** Categories where a compact results table reads better than long form blocks. */
export function useTableForCategory(category: string): boolean {
  return category === "page-speed";
}

export function buildRecommendedActions(report: AuditReport): string[] {
  const seen = new Set<string>();
  const actions: string[] = [];

  const add = (text: string | undefined) => {
    const trimmed = text?.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    actions.push(trimmed);
  };

  for (const issue of report.summary.topIssues.slice(0, 12)) {
    const match = issue.match(/^#(\d+)\s+(.+)$/);
    if (!match) continue;
    const check = report.categoryScores
      .flatMap((c) => c.checks)
      .find((c) => c.checkpointId === Number(match[1]));
    add(check?.recommendation);
  }

  if (actions.length < 6) {
    for (const check of report.categoryScores.flatMap((c) => c.checks)) {
      if (check.status === "fail") add(check.recommendation);
      if (actions.length >= 10) break;
    }
  }

  return actions.slice(0, 10);
}

export function renderPerPageSummaryMarkdown(pages: PageAuditResult[], limit = 50): string {
  const rows = pages.slice(0, limit);
  let md = `| Page | HTTP | TTFB | Size | Issues |\n`;
  md += `|------|-----:|-----:|-----:|--------|\n`;

  for (const page of rows) {
    md += `| \`${pagePath(page.url)}\` | ${page.statusCode} | ${formatMs(page.responseTimeMs)} | ${formatBytes(page.pageSizeBytes)} | ${pageIssueSummary(page)} |\n`;
  }

  if (pages.length > limit) {
    md += `\n_…and ${pages.length - limit} more page(s)_\n`;
  }

  md += `\n`;
  return md;
}
