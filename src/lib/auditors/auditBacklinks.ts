/**
 * Free backlink / authority signals — no paid APIs.
 * - Common Crawl CDX index (public)
 * - Optional Open PageRank (free signup key via OPEN_PAGERANK_API_KEY)
 */

import type { CheckResult } from "@/types/audit.types";
import { makeResult } from "./makeResult";

export interface CommonCrawlStats {
  ok: boolean;
  hits: number;
  latestTimestamp?: string;
  sampleUrls: string[];
  error?: string;
  indexUsed?: string;
}

export interface OpenPageRankStats {
  ok: boolean;
  rank?: number; // 0–10
  error?: string;
}

/** Recent CC collections to probe (newest first). */
const CC_INDEXES = [
  "CC-MAIN-2026-12",
  "CC-MAIN-2026-08",
  "CC-MAIN-2026-04",
  "CC-MAIN-2025-51",
  "CC-MAIN-2025-47",
];

async function probeCcIndex(index: string, domain: string): Promise<CommonCrawlStats | null> {
  const url =
    `https://index.commoncrawl.org/${index}-index` +
    `?url=${encodeURIComponent(domain)}/*&output=json&fl=url,timestamp&limit=20`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "MetamindsSEOCheck/2.0 (free Common Crawl CDX)" },
      signal: AbortSignal.timeout(12000),
    });
    if (res.status === 404) return null;
    if (!res.ok) return { ok: false, hits: 0, sampleUrls: [], error: `HTTP ${res.status}`, indexUsed: index };
    const text = await res.text();
    const lines = text.trim().split("\n").filter(Boolean);
    if (lines.length === 0) return { ok: true, hits: 0, sampleUrls: [], indexUsed: index };

    const rows: { url?: string; timestamp?: string }[] = [];
    for (const line of lines) {
      try {
        rows.push(JSON.parse(line));
      } catch {
        // ignore bad lines
      }
    }
    const timestamps = rows.map((r) => r.timestamp).filter(Boolean).sort() as string[];
    return {
      ok: true,
      hits: rows.length,
      latestTimestamp: timestamps[timestamps.length - 1],
      sampleUrls: rows.map((r) => r.url || "").filter(Boolean).slice(0, 5),
      indexUsed: index,
    };
  } catch (err) {
    return {
      ok: false,
      hits: 0,
      sampleUrls: [],
      error: err instanceof Error ? err.message : "CC fetch failed",
      indexUsed: index,
    };
  }
}

/** Query Common Crawl CDX for domain presence (lightweight, free). */
export async function fetchCommonCrawlStats(hostname: string): Promise<CommonCrawlStats> {
  const domain = hostname.replace(/^www\./, "").toLowerCase();
  for (const index of CC_INDEXES) {
    const result = await probeCcIndex(index, domain);
    if (!result) continue;
    if (result.ok && result.hits > 0) return result;
    if (result.ok && result.hits === 0) {
      // try next older index in case domain is sparse in newest crawl
      continue;
    }
    if (!result.ok && result.error?.includes("HTTP 503")) continue;
  }
  // Final attempt: any hit across indexes = none
  const last = await probeCcIndex(CC_INDEXES[0], domain);
  return last || { ok: true, hits: 0, sampleUrls: [], indexUsed: CC_INDEXES[0] };
}

/** Optional free Open PageRank API (https://www.domcop.com/openpagerank/). */
export async function fetchOpenPageRank(hostname: string): Promise<OpenPageRankStats> {
  const key = process.env.OPEN_PAGERANK_API_KEY?.trim();
  if (!key) return { ok: false, error: "no_key" };

  const domain = hostname.replace(/^www\./, "").toLowerCase();
  try {
    const res = await fetch(
      `https://openpagerank.com/api/v1.0/getPageRank?domains[]=${encodeURIComponent(domain)}`,
      {
        headers: { "API-OPR": key },
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const data = (await res.json()) as {
      response?: { domain?: string; page_rank_decimal?: number; rank?: string }[];
    };
    const row = data.response?.[0];
    const rank = row?.page_rank_decimal;
    if (typeof rank === "number") return { ok: true, rank };
    return { ok: false, error: "no_rank" };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "OPR failed" };
  }
}

export async function auditBacklinksFree(hostname: string): Promise<CheckResult[]> {
  const [cc, opr] = await Promise.all([fetchCommonCrawlStats(hostname), fetchOpenPageRank(hostname)]);
  const checks: CheckResult[] = [];

  // #81 Common Crawl / link-graph presence
  if (!cc.ok && cc.hits === 0) {
    checks.push(
      makeResult(81, "manual", 0, 5, "Common Crawl index unreachable — backlink presence unchecked", {
        evidence: [cc.error || "fetch failed", cc.indexUsed ? `Index: ${cc.indexUsed}` : ""].filter(Boolean),
        recommendation: "Retry later. Common Crawl CDX is free and needs no API key.",
        confidence: "low",
      })
    );
  } else if (cc.hits >= 10) {
    checks.push(
      makeResult(
        81,
        "pass",
        5,
        5,
        `Domain present in Common Crawl (${cc.hits}+ recent captures${opr.ok && opr.rank != null ? `, Open PageRank ${opr.rank}/10` : ""})`,
        {
          evidence: [
            `Index: ${cc.indexUsed}`,
            cc.latestTimestamp ? `Latest capture: ${cc.latestTimestamp}` : "",
            ...cc.sampleUrls.slice(0, 3),
            opr.ok && opr.rank != null ? `Open PageRank: ${opr.rank}/10 (free API)` : "Open PageRank: set OPEN_PAGERANK_API_KEY for free rank score",
          ].filter(Boolean),
          measuredValue: cc.hits,
          measuredUnit: "cc_hits",
          confidence: "medium",
        }
      )
    );
  } else if (cc.hits > 0) {
    checks.push(
      makeResult(
        81,
        "warn",
        3,
        5,
        `Sparse Common Crawl presence (${cc.hits} hits) — limited historical link/crawl footprint`,
        {
          evidence: [
            `Index: ${cc.indexUsed}`,
            ...cc.sampleUrls.slice(0, 3),
            opr.ok && opr.rank != null ? `Open PageRank: ${opr.rank}/10` : "",
          ].filter(Boolean),
          recommendation: "Earn more crawlable public links and ensure important URLs are linked from the open web.",
          measuredValue: cc.hits,
          measuredUnit: "cc_hits",
          confidence: "medium",
        }
      )
    );
  } else {
    checks.push(
      makeResult(81, "warn", 2, 5, "Domain not found in recent Common Crawl indexes", {
        evidence: [
          `Checked: ${CC_INDEXES.slice(0, 3).join(", ")}…`,
          "New or blocked sites may be absent from CC — not a Google ranking penalty by itself",
          opr.ok && opr.rank != null ? `Open PageRank: ${opr.rank}/10` : "",
        ].filter(Boolean),
        recommendation: "Confirm the site is publicly crawlable and linked from elsewhere on the web.",
        confidence: "low",
      })
    );
  }

  // Soft OPR-only note when CC is fine but rank is very low
  if (opr.ok && typeof opr.rank === "number" && opr.rank < 2 && cc.hits > 0) {
    const c = checks[0];
    if (c) {
      c.evidence = [...(c.evidence || []), `Low Open PageRank (${opr.rank}/10) — build quality referring domains`];
      if (c.status === "pass") {
        c.status = "warn";
        c.score = 3;
      }
    }
  }

  return checks;
}
