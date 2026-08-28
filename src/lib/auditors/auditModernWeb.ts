/**
 * Modern web SEO APIs — Speculation Rules, bfcache hints, preload depth.
 */

import type { CheckResult, CrawledPage } from "@/types/audit.types";
import { getResourceHints, parseHtml } from "@/lib/utils/html";
import { makeResult } from "./makeResult";

export function auditModernWeb(page: CrawledPage): CheckResult[] {
  const checks: CheckResult[] = [];
  const url = page.finalUrl;
  const $ = parseHtml(page.html);
  const html = page.html;

  const hasSpeculation =
    /type=["']speculationrules["']/i.test(html) ||
    $("script[type='speculationrules']").length > 0;

  const bfcacheRisks: string[] = [];
  if (/unload|onunload/i.test(html)) bfcacheRisks.push("unload handlers");
  if (/Cache-Control:\s*no-store/i.test(JSON.stringify(page.headers)) || /no-store/i.test(page.headers["cache-control"] || "")) {
    bfcacheRisks.push("Cache-Control: no-store");
  }
  // Pages with beforeunload
  if (/beforeunload/i.test(html)) bfcacheRisks.push("beforeunload");

  if (hasSpeculation && bfcacheRisks.length === 0) {
    checks.push(
      makeResult(76, "pass", 5, 5, "Speculation Rules present; no obvious bfcache blockers", {
        scope: "page",
        affectedUrls: [url],
        evidence: ["<script type=\"speculationrules\"> detected"],
        confidence: "high",
      })
    );
  } else if (hasSpeculation && bfcacheRisks.length > 0) {
    checks.push(
      makeResult(76, "warn", 3, 5, `Speculation Rules found but bfcache risks: ${bfcacheRisks.join(", ")}`, {
        scope: "page",
        affectedUrls: [url],
        recommendation: "Remove unload/beforeunload and avoid no-store where possible to keep bfcache eligibility.",
      })
    );
  } else if (bfcacheRisks.length > 0) {
    checks.push(
      makeResult(76, "warn", 3, 5, `No Speculation Rules; bfcache may be blocked (${bfcacheRisks.join(", ")})`, {
        scope: "page",
        affectedUrls: [url],
        recommendation: "Add Speculation Rules for instant navigations; fix bfcache blockers.",
        solutionCode: `<script type="speculationrules">
{
  "prerender": [{ "where": { "href_matches": "/*" }, "eagerness": "moderate" }]
}
</script>`,
      })
    );
  } else {
    const hints = getResourceHints($);
    checks.push(
      makeResult(
        76,
        hints.preload > 0 || hints.preconnect > 0 ? "warn" : "manual",
        hints.preload > 0 ? 3 : 0,
        5,
        "No Speculation Rules API — consider prerender for key navigations",
        {
          scope: "page",
          affectedUrls: [url],
          evidence: [
            `preconnect=${hints.preconnect}, preload=${hints.preload}, dns-prefetch=${hints.dnsPrefetch}`,
            "Speculation Rules improve LCP on next navigations",
          ],
          recommendation: "Add a speculationrules script for high-probability internal links.",
          solutionCode: `<script type="speculationrules">
{
  "prefetch": [{ "where": { "href_matches": "/blog/*" }, "eagerness": "moderate" }]
}
</script>`,
          seoImpact: "low",
        }
      )
    );
  }

  return checks;
}
