import type { CheckResult } from "@/types/audit.types";
import type { CrawlResult } from "@/lib/crawler/siteCrawler";
import { getDomain, normalizeUrl } from "@/lib/utils/url";
import { findHomepage } from "@/lib/crawler/siteCrawler";
import { getHeadlessLaunchError, isHeadlessEnabled } from "@/lib/crawler/renderPage";

function makeResult(
  checkpointId: number,
  status: CheckResult["status"],
  score: number,
  maxScore: number,
  message: string,
  options?: Partial<CheckResult>
): CheckResult {
  return {
    checkpointId,
    status,
    score,
    maxScore,
    message,
    scope: options?.scope || "site",
    ...options,
  };
}

export function auditSiteLevel(crawl: CrawlResult, baseUrl: string): CheckResult[] {
  const checks: CheckResult[] = [];
  const origin = new URL(baseUrl).origin;
  const { robots, sitemap } = crawl;

  const challengePages = crawl.pages.filter(
    (p) =>
      (p.error && /blocked by|security checkpoint|403/i.test(p.error)) ||
      (p.html && /vercel security checkpoint|failed to verify your browser/i.test(p.html.slice(0, 4000)))
  );
  const crawlBlockedByChallenge =
    challengePages.length > 0 && crawl.allDiscoveredUrls.length <= 1;

  // Headless required for CSR sites without sitemaps — surface install failures clearly
  if (
    isHeadlessEnabled() &&
    getHeadlessLaunchError() &&
    crawl.allDiscoveredUrls.length <= 1 &&
    !sitemap.exists
  ) {
    checks.push(
      makeResult(
        2,
        "fail",
        0,
        5,
        "No sitemap, and headless Chromium failed — CSR pages cannot be link-discovered",
        {
          recommendation:
            "Install Playwright browsers: pnpm exec playwright install chromium  — then restart the server and re-audit. CSR sites like Next.js SPAs need headless render to find nav links.",
          evidence: [getHeadlessLaunchError() || "Chromium launch failed"],
        }
      )
    );
  }

  if (!robots.exists) {
    checks.push(makeResult(1, "fail", 0, 5, "robots.txt not found or invalid", {
      recommendation: "Create robots.txt with sitemap pointer at site root.",
    }));
  } else {
    const blocksRoot = robots.disallows.includes("/");
    const hasSitemap = robots.sitemaps.length > 0 || sitemap.exists;
    if (blocksRoot) {
      checks.push(makeResult(1, "fail", 0, 5, "robots.txt blocks entire site (Disallow: /)", {
        evidence: robots.disallows,
        recommendation: "Remove Disallow: / immediately — this blocks all crawling.",
      }));
    } else if (!hasSitemap) {
      checks.push(makeResult(1, "warn", 3, 5, "robots.txt missing Sitemap directive", {
        recommendation: `Add 'Sitemap: ${origin}/sitemap.xml' to robots.txt.`,
      }));
    } else {
      checks.push(makeResult(1, "pass", 5, 5, "robots.txt valid with sitemap pointer", {
        evidence: robots.sitemaps.length ? robots.sitemaps : [sitemap.url],
      }));
    }
  }

  if (!sitemap.exists) {
    checks.push(
      makeResult(
        2,
        "fail",
        0,
        5,
        crawlBlockedByChallenge
          ? "No sitemap, and crawl blocked by bot/WAF — only the seed URL was reachable"
          : "XML sitemap not found — falling back to link-graph crawl of all reachable pages",
        {
          recommendation: crawlBlockedByChallenge
            ? "Publish a public /sitemap.xml and/or allowlist the auditor IP (Vercel Security Checkpoint is blocking link discovery). Re-run after the real HTML is reachable."
            : "Publish /sitemap.xml (or point robots.txt Sitemap: at your index) listing indexable URLs. Nested child sitemaps are followed when referenced inside parent XML. Until then, this audit discovers pages by following internal links from the seed URL.",
          evidence: [
            ...sitemap.errors.slice(0, 3),
            ...challengePages.slice(0, 2).map((p) => p.error || `${p.url} → HTTP ${p.statusCode}`),
            `Discovered via links: ${crawl.allDiscoveredUrls.length} URL(s)`,
            `Audited: ${crawl.pages.length} page(s)`,
          ],
        }
      )
    );
  } else if (sitemap.urlCount === 0) {
    checks.push(makeResult(2, "fail", 1, 5, "Sitemap exists but contains no URLs — using link-graph crawl instead", {
      evidence: [sitemap.url, `Discovered via links: ${crawl.allDiscoveredUrls.length} URL(s)`],
      recommendation: "Populate the sitemap with indexable URLs, or keep relying on link discovery until fixed.",
    }));
  } else if (sitemap.urlCount > 50000) {
    checks.push(makeResult(2, "warn", 3, 5, `Sitemap has ${sitemap.urlCount} URLs (should split >50k)`, {
      evidence: [`${sitemap.urlCount} URLs`, sitemap.url],
    }));
  } else {
    checks.push(
      makeResult(2, "pass", 5, 5, `Sitemap found with ${sitemap.urlCount} page URL(s) (strict dig → nested .xml only)`, {
        evidence: [
          sitemap.url,
          crawl.sitemapOnly
            ? "Crawl queue = pages from sitemap dig (robots + /sitemap.xml + nested locs) + seed"
            : "Crawl queue limited",
        ],
      })
    );
  }

  if (!baseUrl.startsWith("https://")) {
    checks.push(makeResult(19, "fail", 0, 5, "Site not served over HTTPS", {
      recommendation: "Enable SSL/TLS and redirect HTTP to HTTPS with 301.",
    }));
  } else {
    const homepage = findHomepage(crawl.pages, baseUrl);
    const hasHsts = homepage?.headers["strict-transport-security"];
    checks.push(
      makeResult(19, hasHsts ? "pass" : "warn", hasHsts ? 5 : 4, 5,
        hasHsts ? "HTTPS with HSTS header" : "HTTPS enabled but HSTS header missing",
        { evidence: hasHsts ? [hasHsts] : undefined }
      )
    );
  }

  const paramUrls = crawl.allDiscoveredUrls.filter((u) => new URL(u).search.length > 0);
  if (paramUrls.length > 10) {
    checks.push(makeResult(23, "warn", 3, 5, `${paramUrls.length} URLs with query parameters`, {
      evidence: paramUrls.slice(0, 3),
      recommendation: "Configure parameter handling in GSC; canonicalise or noindex duplicates.",
    }));
  } else {
    checks.push(makeResult(23, "pass", 5, 5, "Minimal parameter-based URL duplication"));
  }

  void getDomain(baseUrl);
  return checks;
}
