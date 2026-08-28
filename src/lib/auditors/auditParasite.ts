/**
 * Parasite SEO / site reputation abuse signals (heuristic, no WHOIS paid API required).
 */

import type { CheckResult, CrawledPage } from "@/types/audit.types";
import type { CrawlResult } from "@/lib/crawler/siteCrawler";
import { getTitle, parseHtml, getWordCount } from "@/lib/utils/html";
import { makeResult } from "./makeResult";
import { findHomepage } from "@/lib/crawler/siteCrawler";

export function auditParasiteRisk(crawl: CrawlResult, seedUrl: string): CheckResult[] {
  const risks: string[] = [];
  const homepage = findHomepage(crawl.pages, seedUrl) || crawl.pages[0];
  if (!homepage) {
    return [makeResult(77, "na", 0, 5, "Parasite SEO check skipped — no homepage", {})];
  }

  const $ = parseHtml(homepage.html);
  const title = getTitle($);
  const host = (() => {
    try {
      return new URL(seedUrl).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  })();

  // Soft 404 / thin money pages on authoritative-looking paths
  const moneyPaths = crawl.pages.filter((p) =>
    /\/(best-|reviews?|coupon|deal|casino|loan|crypto|insurance|attorney-near)/i.test(p.finalUrl)
  );
  let thinMoney = 0;
  for (const p of moneyPaths) {
    const wc = getWordCount(parseHtml(p.html));
    if (wc < 200) thinMoney++;
  }
  if (thinMoney >= 3) {
    risks.push(`${thinMoney} thin commercial/affiliate-style URLs (<200 words)`);
  }

  // Brand mismatch: title topics diverge wildly from domain token
  const domainToken = host.split(".")[0] || "";
  if (domainToken.length >= 4 && title && !title.toLowerCase().includes(domainToken.toLowerCase().slice(0, 4))) {
    // only flag if many off-topic money pages
    if (moneyPaths.length >= 5) {
      risks.push("Commercial doorway-style URLs on a brand that doesn't match page titles");
    }
  }

  // Multiple unrelated YMYL topics on one domain
  const ymylHits = new Set<string>();
  for (const p of crawl.pages) {
    const t = getTitle(parseHtml(p.html)) + p.finalUrl;
    if (/casino|poker|betting/i.test(t)) ymylHits.add("gambling");
    if (/loan|mortgage|credit score/i.test(t)) ymylHits.add("finance");
    if (/prescription|pharmacy|viagra|cbd/i.test(t)) ymylHits.add("pharma");
    if (/crypto|bitcoin|forex/i.test(t)) ymylHits.add("crypto");
  }
  if (ymylHits.size >= 3) {
    risks.push(`Unrelated YMYL verticals on one domain: ${[...ymylHits].join(", ")}`);
  }

  // Subdomain / subdirectory freeloading patterns
  const freeHosting = /sites\.google|wordpress\.com|blogspot|github\.io|netlify\.app|vercel\.app/i.test(host);
  if (freeHosting && moneyPaths.length >= 2) {
    risks.push("Free-host / app-platform domain with commercial doorway pages");
  }

  // Expired domain heritage — soft check via very new content dates + aged TLD claims (heuristic only)
  // Without WHOIS we emit manual guidance when risk cluster exists

  if (risks.length === 0) {
    return [
      makeResult(77, "pass", 5, 5, "No strong parasite SEO / site reputation abuse signals", {
        evidence: [
          `Money-path URLs sampled: ${moneyPaths.length}`,
          "Heuristic only — confirm domain history via WHOIS if acquiring aged domains",
        ],
        confidence: "low",
      }),
    ];
  }

  if (risks.length >= 2) {
    return [
      makeResult(77, "fail", 1, 5, `Parasite SEO risk signals: ${risks[0]}`, {
        evidence: risks,
        recommendation:
          "Google's site reputation abuse policy targets third-party content that hijacks a host domain's ranking signals. Remove thin doorway/affiliate clusters and ensure first-party editorial control.",
        isGenuineSeoIssue: true,
        confidence: "low",
      }),
    ];
  }

  return [
    makeResult(77, "warn", 3, 5, `Possible parasite SEO pattern: ${risks[0]}`, {
      evidence: risks,
      recommendation: "Review commercial templates for uniqueness and first-party value; check domain history if recently acquired.",
      confidence: "low",
    }),
  ];
}

/** Optional WHOIS age probe via public RDAP (graceful degradation). */
export async function fetchDomainAgeDays(hostname: string): Promise<number | null> {
  const host = hostname.replace(/^www\./, "");
  try {
    const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(host)}`, {
      headers: { Accept: "application/rdap+json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { events?: { eventAction?: string; eventDate?: string }[] };
    const reg = data.events?.find((e) => /registration/i.test(e.eventAction || ""));
    if (!reg?.eventDate) return null;
    const d = new Date(reg.eventDate);
    if (Number.isNaN(d.getTime())) return null;
    return Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24));
  } catch {
    return null;
  }
}

export async function auditParasiteWithWhois(crawl: CrawlResult, seedUrl: string): Promise<CheckResult[]> {
  const base = auditParasiteRisk(crawl, seedUrl);
  let host = "";
  try {
    host = new URL(seedUrl).hostname;
  } catch {
    return base;
  }
  const ageDays = await fetchDomainAgeDays(host);
  if (ageDays == null) return base;

  const check = base[0];
  if (!check) return base;
  check.evidence = [...(check.evidence || []), `Domain age (RDAP): ~${Math.round(ageDays / 365)} years (${ageDays} days)`];

  // Very new domain + money pages = higher risk already covered; very old + sudden thin money = heritage risk note
  const moneyPaths = crawl.pages.filter((p) => /best-|casino|loan|coupon/i.test(p.finalUrl));
  if (ageDays > 3650 && moneyPaths.length >= 5 && check.status === "pass") {
    return [
      makeResult(77, "warn", 3, 5, "Aged domain with commercial doorway cluster — verify not expired-domain heritage abuse", {
        evidence: check.evidence,
        recommendation: "Check historical WHOIS/archives for topical consistency before/after ownership changes.",
        confidence: "low",
      }),
    ];
  }
  return base;
}
