/**
 * Free brand / entity & domain-heritage signals.
 * - Wikipedia + Wikidata (no key)
 * - Wayback Machine CDX (no key)
 */

import type { CheckResult } from "@/types/audit.types";
import { makeResult } from "./makeResult";

export interface BrandMentionResult {
  wikipediaHits: number;
  wikipediaTitles: string[];
  wikidataHits: number;
  wikidataLabels: string[];
}

export interface WaybackHeritage {
  ok: boolean;
  firstSeen?: string; // YYYYMMDDhhmmss
  lastSeen?: string;
  snapshotCount: number;
  error?: string;
}

function brandCandidates(hostname: string, pageTitle?: string): string[] {
  const host = hostname.replace(/^www\./, "").toLowerCase();
  const base = host.split(".")[0] || host;
  const candidates = new Set<string>();
  if (base.length >= 3) candidates.add(base);
  // Title first token / brand-like
  if (pageTitle) {
    const cleaned = pageTitle.split(/[|\-–—:]/)[0]?.trim();
    if (cleaned && cleaned.length >= 3 && cleaned.length <= 60) candidates.add(cleaned);
  }
  // Capitalize domain token as brand guess
  candidates.add(base.charAt(0).toUpperCase() + base.slice(1));
  return [...candidates].slice(0, 3);
}

export async function fetchBrandMentions(hostname: string, pageTitle?: string): Promise<BrandMentionResult> {
  const queries = brandCandidates(hostname, pageTitle);
  const wikipediaTitles: string[] = [];
  const wikidataLabels: string[] = [];

  await Promise.all(
    queries.map(async (q) => {
      try {
        const wikiUrl =
          `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(q)}` +
          `&limit=5&namespace=0&format=json&origin=*`;
        const res = await fetch(wikiUrl, {
          headers: { "User-Agent": "MetamindsSEOCheck/2.0 (brand mention check)" },
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          const data = (await res.json()) as [string, string[], string[], string[]];
          const titles = data[1] || [];
          for (const t of titles) {
            // Prefer titles that contain the query token
            if (t.toLowerCase().includes(q.toLowerCase().slice(0, Math.min(6, q.length)))) {
              wikipediaTitles.push(t);
            }
          }
        }
      } catch {
        // ignore
      }

      try {
        const wdUrl =
          `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(q)}` +
          `&language=en&limit=5&format=json&origin=*`;
        const res = await fetch(wdUrl, {
          headers: { "User-Agent": "MetamindsSEOCheck/2.0 (brand mention check)" },
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          const data = (await res.json()) as { search?: { label?: string; description?: string }[] };
          for (const hit of data.search || []) {
            if (hit.label) wikidataLabels.push(`${hit.label}${hit.description ? ` — ${hit.description}` : ""}`);
          }
        }
      } catch {
        // ignore
      }
    })
  );

  return {
    wikipediaHits: [...new Set(wikipediaTitles)].length,
    wikipediaTitles: [...new Set(wikipediaTitles)].slice(0, 5),
    wikidataHits: [...new Set(wikidataLabels)].length,
    wikidataLabels: [...new Set(wikidataLabels)].slice(0, 5),
  };
}

export async function fetchWaybackHeritage(hostname: string): Promise<WaybackHeritage> {
  const domain = hostname.replace(/^www\./, "").toLowerCase();
  const url =
    `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(domain)}` +
    `&matchType=domain&output=json&fl=timestamp,statuscode&filter=statuscode:200&limit=5` +
    `&from=1996&to=2099&showResumeKey=false`;

  try {
    // Also get earliest + latest with collapse
    const [sampleRes, firstRes, lastRes] = await Promise.all([
      fetch(url, {
        headers: { "User-Agent": "MetamindsSEOCheck/2.0 (Wayback CDX)" },
        signal: AbortSignal.timeout(12000),
      }),
      fetch(
        `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(domain)}&matchType=domain&output=json&fl=timestamp&filter=statuscode:200&limit=1`,
        { headers: { "User-Agent": "MetamindsSEOCheck/2.0" }, signal: AbortSignal.timeout(10000) }
      ),
      fetch(
        `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(domain)}&matchType=domain&output=json&fl=timestamp&filter=statuscode:200&limit=1&fastLatest=true`,
        { headers: { "User-Agent": "MetamindsSEOCheck/2.0" }, signal: AbortSignal.timeout(10000) }
      ),
    ]);

    const parseTs = async (res: Response): Promise<string | undefined> => {
      if (!res.ok) return undefined;
      const data = (await res.json()) as string[][];
      // first row may be header
      const row = data.find((r) => r[0] && /^\d{14}$/.test(r[0]));
      return row?.[0];
    };

    let snapshotCount = 0;
    if (sampleRes.ok) {
      const data = (await sampleRes.json()) as string[][];
      snapshotCount = Math.max(0, data.length - (data[0]?.[0] === "timestamp" ? 1 : 0));
    }

    const firstSeen = await parseTs(firstRes);
    const lastSeen = await parseTs(lastRes);

    // Approximate count: if we got samples, bump; Wayback doesn't give total cheaply
    if (firstSeen && snapshotCount === 0) snapshotCount = 1;

    return { ok: true, firstSeen, lastSeen, snapshotCount: snapshotCount || (firstSeen ? 1 : 0) };
  } catch (err) {
    return { ok: false, snapshotCount: 0, error: err instanceof Error ? err.message : "Wayback failed" };
  }
}

function formatWaybackDate(ts?: string): string {
  if (!ts || ts.length < 8) return "unknown";
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`;
}

export async function auditBrandAndHeritage(
  hostname: string,
  pageTitle?: string
): Promise<CheckResult[]> {
  const [brand, wayback] = await Promise.all([
    fetchBrandMentions(hostname, pageTitle),
    fetchWaybackHeritage(hostname),
  ]);

  const checks: CheckResult[] = [];

  // #82 Brand entity presence (Wikipedia / Wikidata)
  const totalHits = brand.wikipediaHits + brand.wikidataHits;
  if (totalHits >= 2) {
    checks.push(
      makeResult(
        82,
        "pass",
        5,
        5,
        `Brand/entity signals found (Wikipedia ${brand.wikipediaHits}, Wikidata ${brand.wikidataHits})`,
        {
          evidence: [
            ...brand.wikipediaTitles.map((t) => `Wikipedia: ${t}`),
            ...brand.wikidataLabels.slice(0, 3).map((t) => `Wikidata: ${t}`),
            "Brand mentions correlate strongly with AI citation visibility (Ahrefs study)",
          ],
          confidence: "medium",
        }
      )
    );
  } else if (totalHits === 1) {
    checks.push(
      makeResult(82, "warn", 3, 5, "Weak brand/entity presence on Wikipedia/Wikidata", {
        evidence: [
          ...brand.wikipediaTitles.map((t) => `Wikipedia: ${t}`),
          ...brand.wikidataLabels.slice(0, 2).map((t) => `Wikidata: ${t}`),
        ],
        recommendation:
          "Build entity presence: Wikidata item, notable coverage, consistent Organization sameAs links.",
        confidence: "low",
      })
    );
  } else {
    checks.push(
      makeResult(82, "warn", 2, 5, "No clear Wikipedia/Wikidata entity match for brand", {
        evidence: [
          `Queried brand tokens from hostname/title`,
          "Not required for ranking, but helps AI search entity resolution",
        ],
        recommendation:
          "Add Organization schema sameAs (Wikipedia/Wikidata/LinkedIn) when accurate; earn third-party mentions.",
        solutionCode: `"sameAs": [
  "https://www.wikidata.org/wiki/Q…",
  "https://www.linkedin.com/company/…"
]`,
        confidence: "low",
      })
    );
  }

  // #83 Wayback / domain heritage
  if (!wayback.ok) {
    checks.push(
      makeResult(83, "manual", 0, 5, "Wayback Machine unreachable — heritage unchecked", {
        evidence: [wayback.error || "fetch failed"],
        confidence: "low",
      })
    );
  } else if (!wayback.firstSeen) {
    checks.push(
      makeResult(83, "warn", 3, 5, "No Wayback Machine snapshots — very new or poorly archived domain", {
        evidence: ["No 200 OK domain captures returned from CDX API"],
        recommendation: "Normal for brand-new sites; ensure public crawlability so archives can form.",
        confidence: "medium",
      })
    );
  } else {
    const first = formatWaybackDate(wayback.firstSeen);
    const last = formatWaybackDate(wayback.lastSeen);
    const year = parseInt(wayback.firstSeen.slice(0, 4), 10);
    const ageYears = new Date().getFullYear() - year;
    checks.push(
      makeResult(
        83,
        "pass",
        5,
        5,
        `Domain heritage via Wayback: first seen ${first} (~${ageYears}y), last ${last}`,
        {
          evidence: [
            `First snapshot: ${first}`,
            `Last snapshot: ${last}`,
            `Sample captures returned: ${wayback.snapshotCount}`,
            "Cross-check topical consistency if domain was recently acquired (parasite risk)",
          ],
          measuredValue: ageYears,
          measuredUnit: "years",
          confidence: "medium",
        }
      )
    );
  }

  return checks;
}
