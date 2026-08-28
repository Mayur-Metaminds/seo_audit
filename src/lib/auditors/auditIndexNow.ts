/**
 * IndexNow — free multi-engine indexing protocol (Bing, Yandex, etc.).
 * Google does not participate. Detect key file; optionally submit if INDEXNOW_KEY is set.
 */

import type { CheckResult } from "@/types/audit.types";
import { makeResult } from "./makeResult";
import { randomBytes } from "node:crypto";

export interface IndexNowDetection {
  keyFound: boolean;
  keyValue?: string;
  keyLocation?: string;
  evidence: string[];
}

/** Look for IndexNow ownership key files linked from common patterns / env. */
export async function detectIndexNowKey(origin: string): Promise<IndexNowDetection> {
  const evidence: string[] = [];
  const base = origin.replace(/\/$/, "");

  // Env-configured key location
  const envKey = process.env.INDEXNOW_KEY?.trim();
  const envLoc = process.env.INDEXNOW_KEY_LOCATION?.trim();
  if (envKey && envLoc) {
    try {
      const res = await fetch(envLoc, {
        signal: AbortSignal.timeout(8000),
        headers: { "User-Agent": "MetamindsSEOCheck/2.0" },
      });
      const body = res.ok ? (await res.text()).trim() : "";
      if (res.ok && body.includes(envKey)) {
        return {
          keyFound: true,
          keyValue: envKey,
          keyLocation: envLoc,
          evidence: [`Verified INDEXNOW_KEY_LOCATION: ${envLoc}`],
        };
      }
      evidence.push(`Env key location HTTP ${res.status} or body mismatch`);
    } catch {
      evidence.push("Env key location unreachable");
    }
  }

  // Probe common key file patterns if INDEXNOW_KEY known
  if (envKey) {
    const candidates = [`${base}/${envKey}.txt`, `${base}/indexnow.txt`, `${base}/.well-known/indexnow.txt`];
    for (const loc of candidates) {
      try {
        const res = await fetch(loc, {
          signal: AbortSignal.timeout(6000),
          headers: { "User-Agent": "MetamindsSEOCheck/2.0" },
        });
        if (!res.ok) continue;
        const body = (await res.text()).trim();
        if (body.includes(envKey) || body.length >= 8) {
          return {
            keyFound: true,
            keyValue: envKey,
            keyLocation: loc,
            evidence: [`Found key file at ${loc}`],
          };
        }
      } catch {
        // next
      }
    }
  }

  // Heuristic: check HTML for indexnow key meta / link (some CMS plugins)
  try {
    const res = await fetch(base, {
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "MetamindsSEOCheck/2.0" },
    });
    if (res.ok) {
      const html = await res.text();
      if (/indexnow/i.test(html)) {
        evidence.push("Homepage HTML mentions IndexNow");
        const meta = html.match(/indexnow[^"'>\s]{0,20}["']?\s*[:=]\s*["']([a-zA-Z0-9-]{8,128})["']/i);
        if (meta?.[1]) {
          const key = meta[1];
          const loc = `${base}/${key}.txt`;
          try {
            const keyRes = await fetch(loc, { signal: AbortSignal.timeout(5000) });
            if (keyRes.ok) {
              return {
                keyFound: true,
                keyValue: key,
                keyLocation: loc,
                evidence: [`Discovered key file ${loc} from HTML hint`],
              };
            }
          } catch {
            // ignore
          }
        }
      }
    }
  } catch {
    evidence.push("Homepage fetch failed during IndexNow probe");
  }

  evidence.push("No IndexNow key file detected (optional for Bing/Yandex/etc.; Google does not use IndexNow)");
  return { keyFound: false, evidence };
}

export async function submitIndexNow(opts: {
  host: string;
  key: string;
  keyLocation: string;
  urls: string[];
}): Promise<{ ok: boolean; status?: number; error?: string; submitted: number }> {
  const urls = opts.urls.slice(0, 100);
  if (urls.length === 0) return { ok: false, error: "no urls", submitted: 0 };

  try {
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host: opts.host.replace(/^www\./, ""),
        key: opts.key,
        keyLocation: opts.keyLocation,
        urlList: urls,
      }),
      signal: AbortSignal.timeout(20000),
    });
    // 200/202 = success per IndexNow
    if (res.status === 200 || res.status === 202) {
      return { ok: true, status: res.status, submitted: urls.length };
    }
    return { ok: false, status: res.status, error: await res.text().catch(() => ""), submitted: 0 };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "submit failed", submitted: 0 };
  }
}

export function auditIndexNow(detection: IndexNowDetection, submitResult?: { ok: boolean; submitted: number; error?: string }): CheckResult {
  if (detection.keyFound) {
    const extra = submitResult
      ? submitResult.ok
        ? `Submitted ${submitResult.submitted} URL(s) this audit`
        : `Submit skipped/failed: ${submitResult.error || "error"}`
      : "Set INDEXNOW_KEY to auto-submit audited URLs (free)";
    return makeResult(84, "pass", 5, 5, "IndexNow key configured for fast non-Google indexing", {
      evidence: [...detection.evidence, extra, "Participating engines: Bing, Yandex, Seznam, Naver, Yep — not Google"],
      confidence: "measured",
    });
  }

  return makeResult(84, "manual", 0, 5, "IndexNow not configured (optional — Bing/Yandex; not used by Google)", {
    evidence: detection.evidence,
    recommendation:
      "Generate a free IndexNow key, host it at https://yoursite.com/<key>.txt, set INDEXNOW_KEY + INDEXNOW_KEY_LOCATION.",
    solutionCode: `# .env
INDEXNOW_KEY=${randomBytes(16).toString("hex")}
INDEXNOW_KEY_LOCATION=https://yoursite.com/<key>.txt

# Host file body = the key string only`,
    seoImpact: "informational",
    confidence: "high",
  });
}
