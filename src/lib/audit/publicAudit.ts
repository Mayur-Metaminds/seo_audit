import type { AuditReport, CheckOccurrence, CheckResult } from "@/types/audit.types";

export const PUBLIC_UNLOCK_LIMIT = 3;

export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,38}$/;

export type PublicAuditMeta = {
  unlockedCheckpointIds: number[];
  publishedAt: string;
  updatedAt: string;
};

export type PublicAuditPayload = {
  slug: string;
  report: AuditReport;
  unlockedCheckpointIds: number[];
  unlocksRemaining: number;
};

export type UnlockSuccess = {
  status: "unlocked" | "already_unlocked";
  check: CheckResult;
  unlockedCheckpointIds: number[];
  unlocksRemaining: number;
};

export type UnlockLocked = {
  status: "locked";
  unlockedCheckpointIds: number[];
  unlocksRemaining: 0;
};

export type UnlockResult = UnlockSuccess | UnlockLocked;

export function normalizeSlug(raw: string): string | null {
  const slug = raw.trim().toLowerCase();
  if (!SLUG_PATTERN.test(slug)) return null;
  return slug;
}

/** Brand slug from a hostname, e.g. workhall.com → workhall. */
export function slugFromDomain(domain: string): string {
  const host = domain.replace(/^www\./i, "").split(":")[0] || "";
  const first = (host.split(".")[0] || host).toLowerCase();
  const slug = first.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 39);
  if (slug.length >= 2 && SLUG_PATTERN.test(slug)) return slug;
  const padded = (slug || "site").padEnd(2, "x").slice(0, 39);
  return SLUG_PATTERN.test(padded) ? padded : "site";
}

export function findCheck(report: AuditReport, checkpointId: number): CheckResult | undefined {
  for (const cat of report.categoryScores || []) {
    const found = cat.checks.find((c) => c.checkpointId === checkpointId);
    if (found) return found;
  }
  return (report.siteChecks || []).find((c) => c.checkpointId === checkpointId);
}

export function replaceCheckInReport(report: AuditReport, next: CheckResult): AuditReport {
  return {
    ...report,
    siteChecks: (report.siteChecks || []).map((c) => (c.checkpointId === next.checkpointId ? next : c)),
    categoryScores: (report.categoryScores || []).map((cat) => ({
      ...cat,
      checks: cat.checks.map((c) => (c.checkpointId === next.checkpointId ? next : c)),
    })),
  };
}

function stripOccurrence(occ: CheckOccurrence, unlocked: boolean): CheckOccurrence {
  return {
    url: occ.url,
    status: occ.status,
    message: occ.message,
    suggestion: unlocked ? occ.suggestion : undefined,
    recommendation: unlocked ? occ.recommendation : undefined,
    solutionCode: unlocked ? occ.solutionCode : undefined,
    codeLocation: occ.codeLocation,
    whyItMatters: unlocked ? occ.whyItMatters : undefined,
    howToVerify: unlocked ? occ.howToVerify : undefined,
    seoImpact: occ.seoImpact,
    rankingEffect: unlocked ? occ.rankingEffect : undefined,
    confidence: occ.confidence,
    isGenuineSeoIssue: occ.isGenuineSeoIssue,
    measuredValue: occ.measuredValue,
    measuredUnit: occ.measuredUnit,
  };
}

export function stripCheckForPublic(check: CheckResult, unlocked: boolean): CheckResult {
  return {
    checkpointId: check.checkpointId,
    status: check.status,
    score: check.score,
    maxScore: check.maxScore,
    message: check.message,
    scope: check.scope,
    codeLocation: check.codeLocation,
    seoImpact: check.seoImpact,
    confidence: check.confidence,
    isGenuineSeoIssue: check.isGenuineSeoIssue,
    measuredValue: check.measuredValue,
    measuredUnit: check.measuredUnit,
    affectedUrls: check.affectedUrls,
    whyItMatters: unlocked ? check.whyItMatters : undefined,
    rankingEffect: unlocked ? check.rankingEffect : undefined,
    howToVerify: unlocked ? check.howToVerify : undefined,
    suggestion: unlocked ? check.suggestion : undefined,
    recommendation: unlocked ? check.recommendation : undefined,
    solutionCode: unlocked ? check.solutionCode : undefined,
    occurrences: unlocked ? check.occurrences?.map((o) => stripOccurrence(o, true)) : undefined,
  };
}

export function toPublicReport(report: AuditReport, unlockedCheckpointIds: number[]): AuditReport {
  const unlocked = new Set(unlockedCheckpointIds);
  return {
    ...report,
    remainingUrls: [],
    pageResults: [],
    grammarSuggestions: undefined,
    grammarError: undefined,
    siteChecks: (report.siteChecks || []).map((c) => stripCheckForPublic(c, unlocked.has(c.checkpointId))),
    categoryScores: (report.categoryScores || []).map((cat) => ({
      ...cat,
      checks: cat.checks.map((c) => stripCheckForPublic(c, unlocked.has(c.checkpointId))),
    })),
  };
}

export function emptyMeta(now = new Date().toISOString()): PublicAuditMeta {
  return {
    unlockedCheckpointIds: [],
    publishedAt: now,
    updatedAt: now,
  };
}
