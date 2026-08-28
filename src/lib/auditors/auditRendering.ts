/**
 * CSR vs SSR / SSG rendering analysis.
 * Compares HTTP (raw) HTML to headless-rendered DOM to classify pages and
 * flag SEO-critical content that only appears after client JS.
 */

import type { CheckResult, CrawledPage } from "@/types/audit.types";
import {
  collectJsonLdTypes,
  getH1Elements,
  getInternalLinks,
  getMetaContent,
  getTitle,
  getWordCount,
  hasMainContent,
  parseHtml,
  resolvePageCanonical,
  resolvePageJsonLd,
} from "@/lib/utils/html";
import { makeResult } from "./makeResult";

export type RenderMode = "ssr" | "ssg-like" | "hybrid" | "csr" | "unknown";

export interface RenderingAnalysis {
  mode: RenderMode;
  rawWordCount: number;
  renderedWordCount: number;
  contentRatio: number; // raw / rendered (0–1+)
  rawHasMain: boolean;
  renderedHasMain: boolean;
  rawH1Count: number;
  renderedH1Count: number;
  rawTitle: string;
  renderedTitle: string;
  rawMetaDesc: string;
  renderedMetaDesc: string;
  rawCanonical: string;
  renderedCanonical: string;
  rawSchemaTypes: string[];
  renderedSchemaTypes: string[];
  rawLinkCount: number;
  renderedLinkCount: number;
  spaShellDetected: boolean;
  spaShellSignals: string[];
  frameworkHints: string[];
  measuredWithHeadless: boolean;
  issues: string[];
}

function extractMainWordCount(html: string): number {
  if (!html) return 0;
  return getWordCount(parseHtml(html));
}

function detectSpaShell(html: string): { detected: boolean; signals: string[]; frameworks: string[] } {
  const signals: string[] = [];
  const frameworks: string[] = [];
  const $ = parseHtml(html);
  const bodyHtml = $("body").html() || "";
  const full = html.slice(0, 200_000);

  // Empty app roots
  const rootPatterns: { re: RegExp; label: string }[] = [
    { re: /<div[^>]*id=["']root["'][^>]*>\s*<\/div>/i, label: "Empty #root mount" },
    { re: /<div[^>]*id=["']app["'][^>]*>\s*<\/div>/i, label: "Empty #app mount" },
    { re: /<div[^>]*id=["']__next["'][^>]*>\s*(?:<!--[\s\S]*?-->)?\s*<\/div>/i, label: "Empty #__next shell" },
    { re: /<div[^>]*id=["']__nuxt["'][^>]*>\s*<\/div>/i, label: "Empty #__nuxt shell" },
  ];
  for (const p of rootPatterns) {
    if (p.re.test(full)) signals.push(p.label);
  }

  // Framework markers
  if (/data-reactroot|__NEXT_DATA__|\/_next\/static/i.test(full)) frameworks.push("React/Next.js");
  if (/ng-version=|ng-app/i.test(full)) frameworks.push("Angular");
  if (/data-v-[a-f0-9]{8}|__VUE__|nuxt/i.test(full)) frameworks.push("Vue/Nuxt");
  if (/svelte-|__svelte/i.test(full)) frameworks.push("Svelte");
  if (/webpackJsonp|parcelRequire/i.test(full)) frameworks.push("bundler SPA");

  const wordCount = getWordCount($);
  const scriptCount = $("script[src]").length + $("script:not([src])").length;
  const hasNoscriptContent = ($("noscript").text() || "").trim().length > 80;

  if (wordCount < 40 && scriptCount >= 2) {
    signals.push(`Very thin body text (${wordCount} words) with ${scriptCount} scripts`);
  }
  if (wordCount < 25 && /id=["'](root|app|__next|__nuxt)["']/i.test(full)) {
    signals.push("App shell with almost no server-rendered copy");
  }
  if (hasNoscriptContent && wordCount < 60) {
    signals.push("Meaningful content only in <noscript> (CSR fallback pattern)");
  }

  // Body mostly a single empty container
  const bodyChildren = $("body").children().not("script, style, link, noscript").length;
  if (bodyChildren <= 2 && wordCount < 50 && scriptCount >= 1) {
    signals.push("Body dominated by script/app mount with little HTML content");
  }

  void bodyHtml;
  return {
    detected: signals.length >= 1 && wordCount < 120,
    signals: signals.slice(0, 6),
    frameworks: [...new Set(frameworks)].slice(0, 4),
  };
}

function classifyMode(a: Omit<RenderingAnalysis, "mode" | "issues"> & { issues: string[] }): RenderMode {
  if (!a.measuredWithHeadless) {
    if (a.spaShellDetected && a.rawWordCount < 80) return "csr";
    if (a.rawWordCount >= 150 && a.rawHasMain) return "ssr";
    if (a.rawWordCount < 50) return "csr";
    return "unknown";
  }

  // Headless comparison available
  if (a.spaShellDetected && a.contentRatio < 0.35 && a.renderedWordCount >= 80) return "csr";
  if (a.contentRatio >= 0.85 && a.rawHasMain && a.rawH1Count > 0) return "ssr";
  if (a.contentRatio >= 0.7 && a.rawWordCount >= 120) return "ssg-like";
  if (a.contentRatio >= 0.35 && a.contentRatio < 0.85) return "hybrid";
  if (a.contentRatio < 0.35 && a.renderedWordCount > a.rawWordCount * 2) return "csr";
  if (a.rawWordCount < 40 && a.renderedWordCount >= 100) return "csr";
  if (a.rawHasMain && a.rawWordCount >= 100) return "ssr";
  return "hybrid";
}

export function analyzeRendering(page: CrawledPage): RenderingAnalysis {
  const rawHtml = page.rawHtml || (!page.rendered ? page.html : "") || "";
  const renderedHtml = page.html || "";
  const measuredWithHeadless = Boolean(page.rendered && page.rawHtml);

  const $raw = parseHtml(rawHtml || "<html></html>");
  const $ren = parseHtml(renderedHtml || "<html></html>");

  const spa = detectSpaShell(rawHtml || renderedHtml);
  const rawWordCount = extractMainWordCount(rawHtml);
  const renderedWordCount = measuredWithHeadless
    ? extractMainWordCount(renderedHtml)
    : rawWordCount;

  const contentRatio =
    renderedWordCount > 0 ? Math.min(2, rawWordCount / renderedWordCount) : rawWordCount > 0 ? 1 : 0;

  const rawSchema = collectJsonLdTypes(resolvePageJsonLd({ html: rawHtml }));
  const renderedSchema = collectJsonLdTypes(resolvePageJsonLd(page));

  const issues: string[] = [];
  if (spa.detected) issues.push(...spa.signals);
  if (measuredWithHeadless && contentRatio < 0.5 && renderedWordCount >= 80) {
    issues.push(
      `Only ${Math.round(contentRatio * 100)}% of rendered main text exists in the HTTP HTML response`
    );
  }
  if (measuredWithHeadless) {
    const rawH1 = getH1Elements($raw).length;
    const renH1 = getH1Elements($ren).length;
    if (rawH1 === 0 && renH1 > 0) issues.push("H1 only appears after client JS");
    if (!hasMainContent($raw) && hasMainContent($ren)) issues.push("Main/article content injected client-side");
    if (!getTitle($raw) && getTitle($ren)) issues.push("<title> missing in raw HTML (CSR head)");
    if (!getMetaContent($raw, "description") && getMetaContent($ren, "description")) {
      issues.push("Meta description only present after render");
    }
    if (rawSchema.length === 0 && renderedSchema.length > 0) {
      issues.push("JSON-LD schema only injected by client JS");
    }
  }

  const partial = {
    rawWordCount,
    renderedWordCount,
    contentRatio,
    rawHasMain: hasMainContent($raw),
    renderedHasMain: hasMainContent($ren),
    rawH1Count: getH1Elements($raw).length,
    renderedH1Count: getH1Elements($ren).length,
    rawTitle: getTitle($raw),
    renderedTitle: getTitle($ren),
    rawMetaDesc: getMetaContent($raw, "description"),
    renderedMetaDesc: getMetaContent($ren, "description"),
    rawCanonical: resolvePageCanonical({ html: rawHtml || "<html></html>", headers: page.headers }),
    renderedCanonical: resolvePageCanonical(page),
    rawSchemaTypes: rawSchema,
    renderedSchemaTypes: renderedSchema,
    rawLinkCount: getInternalLinks($raw).length,
    renderedLinkCount: getInternalLinks($ren).length,
    spaShellDetected: spa.detected,
    spaShellSignals: spa.signals,
    frameworkHints: spa.frameworks,
    measuredWithHeadless,
    issues,
  };

  const mode = classifyMode(partial);
  return { ...partial, mode };
}

function modeLabel(mode: RenderMode): string {
  switch (mode) {
    case "ssr":
      return "SSR (server-rendered)";
    case "ssg-like":
      return "SSG/prerender-like";
    case "hybrid":
      return "Hybrid (partial SSR + client hydration)";
    case "csr":
      return "CSR (client-side rendered SPA)";
    default:
      return "Unknown (enable headless render for a definitive CSR/SSR call)";
  }
}

/** Page-level CSR/SSR checks: #22 content, #89 SEO head signals, #90 schema delivery. */
export function auditRendering(page: CrawledPage): CheckResult[] {
  const analysis = analyzeRendering(page);
  const url = page.finalUrl;
  const checks: CheckResult[] = [];

  const evidenceBase = [
    `Mode: ${modeLabel(analysis.mode)}`,
    analysis.measuredWithHeadless
      ? `Words raw/rendered: ${analysis.rawWordCount}/${analysis.renderedWordCount} (ratio ${Math.round(analysis.contentRatio * 100)}%)`
      : `Words in HTTP HTML: ${analysis.rawWordCount} (headless compare unavailable)`,
    `H1 raw/rendered: ${analysis.rawH1Count}/${analysis.renderedH1Count}`,
    analysis.frameworkHints.length ? `Framework hints: ${analysis.frameworkHints.join(", ")}` : "",
    ...analysis.spaShellSignals.slice(0, 3),
  ].filter(Boolean);

  // #22 Primary CSR vs SSR content check
  if (analysis.mode === "csr") {
    checks.push(
      makeResult(
        22,
        "fail",
        0,
        5,
        `CSR-heavy page — critical content relies on client JavaScript (${modeLabel(analysis.mode)})`,
        {
          scope: "page",
          affectedUrls: [url],
          evidence: evidenceBase,
          recommendation:
            "Move H1, primary copy, and key links into the initial HTML via SSR, SSG, or prerender. Googlebot can render JS, but CSR slows indexing and blocks many AI crawlers.",
          issueCode: `<!-- Typical CSR shell -->
<div id="root"></div>
<script src="/app.js"></script>`,
          solutionCode: `// Prefer SSR/SSG so the first response already contains content
export default async function Page() {
  const data = await getData();
  return (
    <main>
      <h1>{data.title}</h1>
      <article>{data.body}</article>
    </main>
  );
}`,
          confidence: analysis.measuredWithHeadless ? "measured" : "medium",
          isGenuineSeoIssue: true,
          measuredValue: Math.round(analysis.contentRatio * 100),
          measuredUnit: "%raw",
        }
      )
    );
  } else if (analysis.mode === "hybrid" || (analysis.issues.some((i) => /H1 only|Main\/article/i.test(i)))) {
    checks.push(
      makeResult(
        22,
        "warn",
        3,
        5,
        `Hybrid rendering — some SEO content only appears after JS (${modeLabel(analysis.mode)})`,
        {
          scope: "page",
          affectedUrls: [url],
          evidence: [...evidenceBase, ...analysis.issues.slice(0, 4)],
          recommendation:
            "SSR the H1 and above-the-fold article text. Keep enhancement JS for interactivity, not for primary content discovery.",
          confidence: analysis.measuredWithHeadless ? "measured" : "medium",
          isGenuineSeoIssue: true,
          measuredValue: Math.round(analysis.contentRatio * 100),
          measuredUnit: "%raw",
        }
      )
    );
  } else if (!analysis.rawHasMain && !analysis.renderedHasMain) {
    checks.push(
      makeResult(22, "fail", 0, 5, "Critical content missing in both raw HTML and rendered DOM", {
        scope: "page",
        affectedUrls: [url],
        evidence: evidenceBase,
        recommendation: "Ensure H1 and main content exist in the HTML response (SSR/SSG).",
        isGenuineSeoIssue: true,
        confidence: analysis.measuredWithHeadless ? "measured" : "medium",
      })
    );
  } else if (analysis.mode === "ssr" || analysis.mode === "ssg-like") {
    checks.push(
      makeResult(
        22,
        "pass",
        5,
        5,
        `${modeLabel(analysis.mode)} — main content present in initial HTML`,
        {
          scope: "page",
          affectedUrls: [url],
          evidence: evidenceBase,
          confidence: analysis.measuredWithHeadless ? "measured" : "medium",
          measuredValue: Math.round(analysis.contentRatio * 100),
          measuredUnit: "%raw",
        }
      )
    );
  } else {
    checks.push(
      makeResult(
        22,
        analysis.rawWordCount >= 100 ? "pass" : "warn",
        analysis.rawWordCount >= 100 ? 5 : 3,
        5,
        analysis.rawWordCount >= 100
          ? "Main content present in HTML (enable headless render to confirm CSR vs SSR)"
          : "Thin initial HTML — enable headless render to measure CSR risk",
        {
          scope: "page",
          affectedUrls: [url],
          evidence: evidenceBase,
          recommendation: analysis.measuredWithHeadless
            ? undefined
            : "Set ENABLE_HEADLESS_RENDER=true to compare raw HTTP HTML vs Chromium DOM.",
          confidence: "low",
        }
      )
    );
  }

  // #89 SEO head signals: title / meta / canonical must be in raw HTML
  const headIssues: string[] = [];
  if (analysis.measuredWithHeadless) {
    if (!analysis.rawTitle && analysis.renderedTitle) headIssues.push("<title> only after JS");
    if (!analysis.rawMetaDesc && analysis.renderedMetaDesc) headIssues.push("meta description only after JS");
    if (!analysis.rawCanonical && analysis.renderedCanonical) headIssues.push("canonical only after JS");
  } else {
    // Heuristic without headless: title missing in fetch HTML is already covered elsewhere;
    // flag SPA shell with missing title/meta in raw
    if (analysis.spaShellDetected && !analysis.rawTitle) headIssues.push("SPA shell with missing <title> in HTTP HTML");
    if (analysis.spaShellDetected && !analysis.rawMetaDesc) headIssues.push("SPA shell with missing meta description in HTTP HTML");
  }

  if (headIssues.length === 0) {
    checks.push(
      makeResult(
        89,
        "pass",
        5,
        5,
        analysis.measuredWithHeadless
          ? "Title/meta/canonical present in server HTML (not CSR-only)"
          : "Title/meta look present in HTTP HTML",
        {
          scope: "page",
          affectedUrls: [url],
          evidence: [
            `Title raw: ${analysis.rawTitle ? "yes" : "no"}`,
            `Meta description raw: ${analysis.rawMetaDesc ? "yes" : "no"}`,
            `Canonical raw: ${analysis.rawCanonical ? "yes" : "no"}`,
          ],
          confidence: analysis.measuredWithHeadless ? "measured" : "medium",
        }
      )
    );
  } else {
    checks.push(
      makeResult(
        89,
        "fail",
        1,
        5,
        `CSR head SEO risk: ${headIssues.join("; ")}`,
        {
          scope: "page",
          affectedUrls: [url],
          evidence: headIssues,
          recommendation:
            "Emit <title>, meta description, and canonical in the first HTML response (SSR/SSG metadata), not only via client routers.",
          issueCode: `<!-- Client-only head tags -->
<!-- title/meta injected by JS router -->`,
          solutionCode: `// Next.js App Router
export const metadata = {
  title: 'Page title',
  description: 'Meta description',
  alternates: { canonical: 'https://example.com/page' },
};`,
          isGenuineSeoIssue: true,
          confidence: analysis.measuredWithHeadless ? "measured" : "medium",
        }
      )
    );
  }

  // #90 Schema delivery: JSON-LD in raw vs CSR-only
  const schemaCsrOnly =
    analysis.rawSchemaTypes.length === 0 && analysis.renderedSchemaTypes.length > 0;
  if (schemaCsrOnly) {
    checks.push(
      makeResult(90, "fail", 1, 5, "JSON-LD schema only appears after client JS (CSR)", {
        scope: "page",
        affectedUrls: [url],
        evidence: [
          `Raw schema types: none`,
          `Rendered schema types: ${analysis.renderedSchemaTypes.join(", ")}`,
          "AI crawlers and some bots may never see client-injected JSON-LD",
        ],
        recommendation: "Print JSON-LD in the initial HTML (SSR/SSG), not via useEffect/client-only components.",
        solutionCode: `<script type="application/ld+json">
${JSON.stringify({ "@context": "https://schema.org", "@type": "WebPage", name: "…" }, null, 2)}
</script>`,
        isGenuineSeoIssue: true,
        confidence: analysis.measuredWithHeadless ? "measured" : "high",
      })
    );
  } else if (analysis.rawSchemaTypes.length > 0) {
    checks.push(
      makeResult(90, "pass", 5, 5, `JSON-LD present in server HTML (${analysis.rawSchemaTypes.slice(0, 5).join(", ")})`, {
        scope: "page",
        affectedUrls: [url],
        evidence: [`Raw types: ${analysis.rawSchemaTypes.join(", ")}`],
        confidence: "measured",
      })
    );
  } else if (analysis.renderedSchemaTypes.length === 0) {
    checks.push(
      makeResult(90, "na", 0, 5, "No JSON-LD to evaluate for CSR vs SSR delivery", {
        scope: "page",
        affectedUrls: [url],
      })
    );
  } else {
    checks.push(
      makeResult(90, "pass", 5, 5, "Schema delivery check OK", {
        scope: "page",
        affectedUrls: [url],
      })
    );
  }

  return checks;
}
