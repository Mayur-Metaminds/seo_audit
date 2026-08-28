export type CheckStatus = "pass" | "warn" | "fail" | "na" | "manual";
export type Priority = "critical" | "high" | "medium" | "low";
export type AuditCategory =
  | "crawlability"
  | "on-page"
  | "architecture"
  | "page-speed"
  | "assets"
  | "security"
  | "eeat";

export interface FrameworkCheckpoint {
  id: number;
  category: AuditCategory;
  name: string;
  description: string;
  priority: Priority;
  tools: string;
  maxScore: number;
  codeLocation?: string;
  issueCode?: string;
  suggestion?: string;
  solutionCode?: string;
}

/** Per-URL finding preserved through aggregation so the UI can show the real issue per page. */
export interface CheckOccurrence {
  url: string;
  status: CheckStatus;
  message: string;
  evidence?: string[];
  issueCode?: string;
  solutionCode?: string;
  recommendation?: string;
  suggestion?: string;
  codeLocation?: string;
  whyItMatters?: string;
  seoImpact?: "critical" | "high" | "medium" | "low" | "informational";
  howToVerify?: string;
  rankingEffect?: string;
  confidence?: "measured" | "high" | "medium" | "low";
  isGenuineSeoIssue?: boolean;
  measuredValue?: number;
  measuredUnit?: string;
}

export interface CheckResult {
  checkpointId: number;
  status: CheckStatus;
  score: number;
  maxScore: number;
  message: string;
  recommendation?: string;
  evidence?: string[];
  affectedUrls?: string[];
  scope: "site" | "page";
  codeLocation?: string;
  issueCode?: string;
  suggestion?: string;
  solutionCode?: string;
  /** Page-level details; preferred source for SolutionModal when multiple URLs are affected. */
  occurrences?: CheckOccurrence[];
  whyItMatters?: string;
  seoImpact?: "critical" | "high" | "medium" | "low" | "informational";
  howToVerify?: string;
  rankingEffect?: string;
  confidence?: "measured" | "high" | "medium" | "low";
  /** True when this finding meaningfully affects SEO (vs heuristic noise). */
  isGenuineSeoIssue?: boolean;
  measuredValue?: number;
  measuredUnit?: string;
}

export interface PageAuditResult {
  url: string;
  statusCode: number;
  responseTimeMs: number;
  pageSizeBytes: number;
  checks: CheckResult[];
  score: number;
  issues: string[];
}

export interface CategoryScore {
  category: AuditCategory;
  label: string;
  score: number;
  maxScore: number;
  percentage: number;
  checks: CheckResult[];
}

export interface AuditReport {
  id: string;
  url: string;
  domain: string;
  startedAt: string;
  completedAt?: string;
  status: "pending" | "running" | "completed" | "failed";
  progress: {
    phase: string;
    current: number;
    total: number;
    message: string;
  };
  config: AuditConfig;
  pagesAudited: number;
  totalPagesFound: number;
  /** URLs discovered but not crawled/audited yet (empty when full crawl finishes). */
  remainingUrls: string[];
  pageResults: PageAuditResult[];
  siteChecks: CheckResult[];
  categoryScores: CategoryScore[];
  overallScore: number;
  maxScore: number;
  /** 0–100, same basis used for grade + UI (score / max of applicable checks). */
  scorePercentage: number;
  grade: "elite" | "good" | "needs-work" | "critical";
  summary: {
    passed: number;
    warnings: number;
    failed: number;
    manual: number;
    topIssues: string[];
    strengths: string[];
  };
  /** Advisory writing/grammar tips — never included in score. */
  grammarSuggestions?: GrammarPageSuggestions[];
  grammarError?: string;
  /** GEO / AEO readiness 0–100 (citability, structure, multimodal, recency). */
  geoReadinessScore?: number;
  /** Optional drift comparison when a baseline exists for the seed URL. */
  driftSummary?: {
    baselineAt: string;
    findingCount: number;
    critical: number;
    high: number;
  };
  error?: string;
}

export interface GrammarSuggestion {
  message: string;
  shortMessage?: string;
  context: string;
  replacements: string[];
  ruleId?: string;
  category?: string;
  offset?: number;
  length?: number;
}

export interface GrammarPageSuggestions {
  url: string;
  suggestions: GrammarSuggestion[];
  textSampleChars?: number;
}

export interface AuditConfig {
  maxPages: number;
  includeSubdomains: boolean;
  followExternalLinks: boolean;
  mode?: "sitemap" | "webflow";
  selectedUrls?: string[];
  useLighthouse?: boolean;
  useGrammar?: boolean;
}

export interface CrawledPage {
  url: string;
  finalUrl: string;
  statusCode: number;
  html: string;
  /** Original fetch HTML before headless render (when rendered=true). */
  rawHtml?: string;
  /** True when html was replaced with post-JS Chromium DOM. */
  rendered?: boolean;
  renderMs?: number;
  headers: Record<string, string>;
  responseTimeMs: number;
  ttfbMs: number;
  contentLength: number;
  redirectChain: string[];
  redirectStatuses: number[];
  contentType: string;
  error?: string;
  /** Google PSI / Lighthouse lab + optional CrUX field metrics. */
  labMetrics?: import("@/lib/performance/pagespeed").LabMetrics;
}

export interface RobotsTxtInfo {
  exists: boolean;
  content: string;
  sitemaps: string[];
  disallows: string[];
  allows: string[];
  hasSyntaxIssues: boolean;
}

export interface SitemapInfo {
  exists: boolean;
  url: string;
  urls: string[];
  urlCount: number;
  hasLastmod: boolean;
  errors: string[];
}

export interface StartAuditRequest {
  url: string;
  maxPages?: number;
  mode?: "sitemap" | "webflow";
  selectedUrls?: string[];
  useLighthouse?: boolean;
  useGrammar?: boolean;
}
