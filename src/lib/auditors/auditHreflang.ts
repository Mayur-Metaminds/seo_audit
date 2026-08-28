/**
 * Deep hreflang auditor — cross-page reciprocal validation, Content-Language, URL strategy.
 */

import type { CheckResult, CrawledPage } from "@/types/audit.types";
import type { CrawlResult } from "@/lib/crawler/siteCrawler";
import { getHreflangTags, getSeoHeadDocument, parseHtml } from "@/lib/utils/html";
import { makeResult } from "./makeResult";
import { urlsEquivalent } from "@/lib/utils/url";

const LANG_RE = /^[a-z]{2}(-[a-z]{2})?$/i;

export function auditHreflangDeep(crawl: CrawlResult): CheckResult[] {
  const checks: CheckResult[] = [];

  // Build map: pageUrl -> hreflang entries
  const pageMap = new Map<string, { hreflang: string; href: string }[]>();
  let pagesWithHreflang = 0;
  let invalidCodes = 0;
  let missingXDefault = 0;
  let contentLangMissing = 0;
  let contentLangPresent = 0;

  for (const page of crawl.pages) {
    if (page.statusCode < 200 || page.statusCode >= 400) continue;
    const $head = getSeoHeadDocument(page);
    const tags = getHreflangTags($head);
    if (tags.length > 0) {
      pagesWithHreflang++;
      pageMap.set(page.finalUrl, tags);
      const hasXd = tags.some((t) => t.hreflang.toLowerCase() === "x-default");
      if (!hasXd) missingXDefault++;
      for (const t of tags) {
        if (t.hreflang.toLowerCase() !== "x-default" && !LANG_RE.test(t.hreflang)) invalidCodes++;
      }
    }

    const contentLang =
      page.headers["content-language"] ||
      page.headers["Content-Language"] ||
      parseHtml(page.html).root().find("html").attr("lang") ||
      "";
    if (contentLang) contentLangPresent++;
    else contentLangMissing++;
  }

  // Sitemap-level hreflang
  const sitemapHasHreflang =
    crawl.sitemap.exists &&
    // We don't store raw sitemap XML; detect from discovered patterns / robots note
    false;

  // Try fetch sitemap snippet for xhtml:link — lightweight HEAD/GET of sitemap url
  // (async not available here — handled via heuristic: check if any page references alternate)

  if (pagesWithHreflang === 0) {
    // Detect international URL strategy even without tags
    const hosts = new Set(crawl.pages.map((p) => {
      try {
        return new URL(p.finalUrl).hostname;
      } catch {
        return "";
      }
    }));
    const paths = crawl.pages.map((p) => {
      try {
        return new URL(p.finalUrl).pathname;
      } catch {
        return "";
      }
    });
    const hasLangPrefix = paths.some((p) => /^\/[a-z]{2}(-[a-z]{2})?\//i.test(p));
    const hasCcTld = [...hosts].some((h) => /\.(uk|de|fr|es|it|nl|au|ca|jp|br|in)(?:\.|$)/i.test(h));
    const hasLangSubdomain = [...hosts].some((h) => /^(www\.)?(en|de|fr|es|it|pt|ja|zh)\./i.test(h));

    if (hasLangPrefix || hasCcTld || hasLangSubdomain) {
      const strategy = hasCcTld ? "ccTLD" : hasLangSubdomain ? "subdomain" : "subdirectory";
      checks.push(
        makeResult(
          71,
          "fail",
          1,
          5,
          `International URL strategy (${strategy}) detected but no hreflang tags on crawled pages`,
          {
            evidence: [
              `Strategy hint: ${strategy}`,
              `Hosts: ${[...hosts].slice(0, 5).join(", ")}`,
              "Cross-page reciprocal validation requires hreflang annotations",
            ],
            recommendation: "Add reciprocal hreflang (and x-default) across language/region variants.",
            isGenuineSeoIssue: true,
            confidence: "medium",
          }
        )
      );
    } else {
      checks.push(
        makeResult(71, "na", 0, 5, "No hreflang or international URL pattern detected", {
          evidence: ["Single-locale site assumed"],
        })
      );
    }

    // Content-Language still useful
    if (contentLangPresent === 0 && crawl.pages.length > 0) {
      checks.push(
        makeResult(79, "warn", 3, 5, "No Content-Language header or html[lang] on sampled pages", {
          recommendation: "Set <html lang=\"…\"> and optionally Content-Language response header.",
          solutionCode: `<html lang="en">`,
        })
      );
    } else {
      checks.push(
        makeResult(79, "pass", 5, 5, `Language annotations present on ${contentLangPresent} page(s)`, {
          evidence: [`html[lang] or Content-Language on ${contentLangPresent} pages`],
        })
      );
    }
    return checks;
  }

  // Reciprocal validation
  let reciprocalGaps = 0;
  const gapExamples: string[] = [];

  for (const [pageUrl, tags] of pageMap) {
    for (const tag of tags) {
      if (!tag.href) continue;
      // Find if target page was crawled and links back
      let targetPage: CrawledPage | undefined;
      for (const p of crawl.pages) {
        if (urlsEquivalent(p.finalUrl, tag.href) || urlsEquivalent(p.url, tag.href)) {
          targetPage = p;
          break;
        }
      }
      if (!targetPage) continue; // not in crawl set
      const returnTags = pageMap.get(targetPage.finalUrl) || getHreflangTags(getSeoHeadDocument(targetPage));
      const returns = returnTags.some((t) => urlsEquivalent(t.href, pageUrl) || urlsEquivalent(t.href, pageUrl.replace(/\/$/, "")));
      if (!returns) {
        reciprocalGaps++;
        if (gapExamples.length < 5) {
          gapExamples.push(`${pageUrl} → ${tag.hreflang} ${tag.href} (no return tag)`);
        }
      }
    }
  }

  if (invalidCodes > 0) {
    checks.push(
      makeResult(71, "fail", 1, 5, `Invalid hreflang language codes detected (${invalidCodes})`, {
        evidence: gapExamples,
        recommendation: "Use valid ISO 639-1 language codes (optionally with ISO 3166-1 region).",
        isGenuineSeoIssue: true,
      })
    );
  } else if (reciprocalGaps > 0) {
    checks.push(
      makeResult(71, "fail", 2, 5, `Hreflang reciprocal gaps: ${reciprocalGaps} missing return tag(s)`, {
        evidence: gapExamples,
        recommendation: "Every hreflang alternate must link back to all variants including itself.",
        isGenuineSeoIssue: true,
        confidence: "high",
      })
    );
  } else if (missingXDefault > 0 && pagesWithHreflang > 0) {
    checks.push(
      makeResult(71, "warn", 3, 5, `Hreflang present on ${pagesWithHreflang} pages but x-default missing on ${missingXDefault}`, {
        evidence: [`Pages with hreflang: ${pagesWithHreflang}`],
        recommendation: "Add hreflang=\"x-default\" pointing to the global/fallback URL.",
      })
    );
  } else {
    checks.push(
      makeResult(71, "pass", 5, 5, `Hreflang reciprocal checks passed (${pagesWithHreflang} annotated pages)`, {
        evidence: [
          `Pages with hreflang: ${pagesWithHreflang}`,
          sitemapHasHreflang ? "Sitemap hreflang detected" : "Validate sitemap-level xhtml:link alternates separately",
        ],
        confidence: "high",
      })
    );
  }

  if (contentLangMissing > contentLangPresent && pagesWithHreflang > 0) {
    checks.push(
      makeResult(79, "warn", 3, 5, `Content-Language / html[lang] missing on ${contentLangMissing} page(s)`, {
        recommendation: "Align html[lang] with hreflang annotations.",
      })
    );
  } else {
    checks.push(
      makeResult(79, "pass", 5, 5, `Language annotations present (${contentLangPresent} pages)`, {})
    );
  }

  return checks;
}
