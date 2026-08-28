import type { AuditReport, CategoryScore, CheckResult } from "@/types/audit.types";
import { getGrade } from "@/data/framework";

function isIssueCheck(check: CheckResult): boolean {
  return check.status === "warn" || check.status === "fail";
}

/** Category scored full marks for this site — omit from risk-focused export. */
function isPerfectCategory(cat: CategoryScore): boolean {
  if (cat.maxScore <= 0) return true;
  if (cat.percentage >= 100) return true;
  return Math.abs(cat.score - cat.maxScore) < 0.05;
}

function checkpointIdFromText(text: string): number | null {
  const match = text.match(/#(\d+)/);
  return match ? Number(match[1]) : null;
}

function buildTopIssues(checks: CheckResult[], existing: string[]): string[] {
  const fromSummary = existing.filter((issue) => {
    const id = checkpointIdFromText(issue);
    return id !== null && checks.some((c) => c.checkpointId === id);
  });

  if (fromSummary.length > 0) return fromSummary.slice(0, 15);

  return checks
    .filter((c) => c.status === "fail" || c.status === "warn")
    .sort((a, b) => {
      const rank = (status: CheckResult["status"]) => (status === "fail" ? 0 : status === "warn" ? 1 : 2);
      return rank(a.status) - rank(b.status) || a.checkpointId - b.checkpointId;
    })
    .slice(0, 15)
    .map((c) => `#${c.checkpointId} ${c.message}`);
}

/**
 * Builds a risk-focused report for any audit:
 * - Drops whole categories that scored 100% for this site
 * - Keeps only warnings and failures in remaining categories
 * - Recalculates score from that reduced scope
 */
export function buildRiskFocusedReport(report: AuditReport): AuditReport {
  const riskCheckpointIds = new Set<number>();

  const categoryScores: CategoryScore[] = report.categoryScores
    .filter((cat) => !isPerfectCategory(cat))
    .map((cat) => {
      const checks = cat.checks.filter(isIssueCheck);
      for (const check of checks) riskCheckpointIds.add(check.checkpointId);

      const score = checks.reduce((sum, c) => sum + c.score, 0);
      const maxScore = checks.reduce((sum, c) => sum + c.maxScore, 0);
      const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;

      return {
        ...cat,
        checks,
        score: Math.round(score * 10) / 10,
        maxScore,
        percentage,
      };
    })
    .filter((cat) => cat.checks.length > 0);

  const allRiskChecks = categoryScores.flatMap((c) => c.checks);
  const overallScore = Math.round(categoryScores.reduce((sum, c) => sum + c.score, 0) * 10) / 10;
  const maxScore = categoryScores.reduce((sum, c) => sum + c.maxScore, 0);
  const scorePercentage =
    maxScore > 0 ? Math.min(100, Math.max(0, Math.round((overallScore / maxScore) * 100))) : 0;

  const pageResults = report.pageResults
    .map((page) => ({
      ...page,
      issues: page.issues.filter((issue) => {
        const id = checkpointIdFromText(issue);
        return id !== null && riskCheckpointIds.has(id);
      }),
    }))
    .filter((page) => page.issues.length > 0);

  return {
    ...report,
    categoryScores,
    overallScore,
    maxScore,
    scorePercentage,
    grade: getGrade(scorePercentage),
    pageResults,
    summary: {
      passed: 0,
      warnings: allRiskChecks.filter((c) => c.status === "warn").length,
      failed: allRiskChecks.filter((c) => c.status === "fail").length,
      manual: 0,
      topIssues: buildTopIssues(allRiskChecks, report.summary.topIssues),
      strengths: [],
    },
  };
}
