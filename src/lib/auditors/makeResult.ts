import type { CheckResult } from "@/types/audit.types";
import { enrichWithExplainer } from "@/data/checkpointExplainers";

/** Shared CheckResult factory used by all auditor modules. */
export function makeResult(
  checkpointId: number,
  status: CheckResult["status"],
  score: number,
  maxScore: number,
  message: string,
  options?: Partial<CheckResult>
): CheckResult {
  const explained = enrichWithExplainer(checkpointId, status, {
    confidence: options?.confidence,
    whyItMatters: options?.whyItMatters,
    seoImpact: options?.seoImpact,
    howToVerify: options?.howToVerify,
  });
  return {
    checkpointId,
    status,
    score,
    maxScore,
    message,
    scope: options?.scope || "site",
    ...explained,
    ...options,
    isGenuineSeoIssue: options?.isGenuineSeoIssue ?? explained.isGenuineSeoIssue,
  };
}
