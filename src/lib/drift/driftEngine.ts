/**
 * SEO Drift engine — file-based baselines (no SQLite required on Vercel).
 * Stores snapshots under .data/drift/ (local) or /tmp/seo-drift (serverless).
 */

import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { CrawledPage } from "@/types/audit.types";
import {
  getCanonical,
  getH1s,
  getHeadings,
  getMetaContent,
  getOpenGraphTags,
  getRobotsMeta,
  getTitle,
  parseHtml,
  resolvePageJsonLd,
  collectJsonLdTypes,
} from "@/lib/utils/html";

export interface DriftSnapshot {
  url: string;
  capturedAt: string;
  statusCode: number;
  title: string;
  metaDescription: string;
  canonical: string;
  metaRobots: string;
  h1: string[];
  h2: string[];
  h3: string[];
  schemaTypes: string[];
  og: Record<string, string>;
  cwv?: { lcpMs?: number | null; cls?: number | null; inpMs?: number | null };
  contentHash: string;
  schemaHash: string;
}

export interface DriftFinding {
  rule: string;
  severity: "critical" | "high" | "medium" | "low";
  message: string;
  before?: string;
  after?: string;
}

export interface DriftCompareResult {
  url: string;
  baselineAt: string;
  comparedAt: string;
  findings: DriftFinding[];
  unchanged: boolean;
}

function driftDir(): string {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join("/tmp", "seo-drift");
  }
  return path.join(process.cwd(), ".data", "drift");
}

function keyForUrl(url: string): string {
  return createHash("sha256").update(url).digest("hex").slice(0, 32);
}

function hashText(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

export function captureSnapshot(page: CrawledPage): DriftSnapshot {
  const $ = parseHtml(page.html);
  const schemas = resolvePageJsonLd(page);
  const headings = getHeadings($);
  const mainText = $("main, article, body").first().text().replace(/\s+/g, " ").trim().slice(0, 50000);

  return {
    url: page.finalUrl,
    capturedAt: new Date().toISOString(),
    statusCode: page.statusCode,
    title: getTitle($),
    metaDescription: getMetaContent($, "description"),
    canonical: getCanonical($),
    metaRobots: getRobotsMeta($),
    h1: getH1s($),
    h2: headings.filter((h) => h.level === 2).map((h) => h.text).slice(0, 20),
    h3: headings.filter((h) => h.level === 3).map((h) => h.text).slice(0, 20),
    schemaTypes: collectJsonLdTypes(schemas),
    og: getOpenGraphTags($),
    cwv: page.labMetrics
      ? {
          lcpMs: page.labMetrics.field.lcpMs ?? page.labMetrics.lcpMs,
          cls: page.labMetrics.field.cls ?? page.labMetrics.cls,
          inpMs: page.labMetrics.field.inpMs ?? page.labMetrics.inpMs,
        }
      : undefined,
    contentHash: hashText(mainText),
    schemaHash: hashText(JSON.stringify(schemas)),
  };
}

export async function saveBaseline(snapshot: DriftSnapshot): Promise<string> {
  const dir = driftDir();
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${keyForUrl(snapshot.url)}.json`);
  let history: DriftSnapshot[] = [];
  try {
    const raw = await fs.readFile(file, "utf8");
    const parsed = JSON.parse(raw) as { current?: DriftSnapshot; history?: DriftSnapshot[] };
    if (parsed.current) history = [...(parsed.history || []), parsed.current].slice(-20);
  } catch {
    // new file
  }
  await fs.writeFile(file, JSON.stringify({ current: snapshot, history }, null, 2), "utf8");
  return file;
}

export async function loadBaseline(url: string): Promise<DriftSnapshot | null> {
  const file = path.join(driftDir(), `${keyForUrl(url)}.json`);
  try {
    const raw = await fs.readFile(file, "utf8");
    const parsed = JSON.parse(raw) as { current?: DriftSnapshot };
    return parsed.current || null;
  } catch {
    return null;
  }
}

export async function loadHistory(url: string): Promise<DriftSnapshot[]> {
  const file = path.join(driftDir(), `${keyForUrl(url)}.json`);
  try {
    const raw = await fs.readFile(file, "utf8");
    const parsed = JSON.parse(raw) as { current?: DriftSnapshot; history?: DriftSnapshot[] };
    return [...(parsed.history || []), ...(parsed.current ? [parsed.current] : [])];
  } catch {
    return [];
  }
}

/** 17-rule comparison engine. */
export function compareSnapshots(baseline: DriftSnapshot, current: DriftSnapshot): DriftCompareResult {
  const findings: DriftFinding[] = [];
  const push = (rule: string, severity: DriftFinding["severity"], message: string, before?: string, after?: string) => {
    findings.push({ rule, severity, message, before, after });
  };

  if (baseline.statusCode !== current.statusCode) {
    push("status_code", "critical", "HTTP status changed", String(baseline.statusCode), String(current.statusCode));
  }
  if (baseline.title !== current.title) {
    push("title", "high", "Title tag changed", baseline.title, current.title);
  }
  if (baseline.metaDescription !== current.metaDescription) {
    push("meta_description", "medium", "Meta description changed", baseline.metaDescription.slice(0, 120), current.metaDescription.slice(0, 120));
  }
  if (baseline.canonical !== current.canonical) {
    push("canonical", "critical", "Canonical URL changed", baseline.canonical, current.canonical);
  }
  if (baseline.metaRobots !== current.metaRobots) {
    push("meta_robots", "critical", "Meta robots changed", baseline.metaRobots, current.metaRobots);
  }
  if (baseline.h1.join("|") !== current.h1.join("|")) {
    push("h1", "high", "H1 changed", baseline.h1.join(", "), current.h1.join(", "));
  }
  if (baseline.h2.join("|") !== current.h2.join("|")) {
    push("h2", "medium", "H2 set changed");
  }
  if (baseline.h3.join("|") !== current.h3.join("|")) {
    push("h3", "low", "H3 set changed");
  }
  if (baseline.schemaTypes.sort().join() !== current.schemaTypes.sort().join()) {
    push("schema_types", "high", "JSON-LD types changed", baseline.schemaTypes.join(", "), current.schemaTypes.join(", "));
  }
  if (baseline.schemaHash !== current.schemaHash) {
    push("schema_hash", "medium", "Schema content hash changed");
  }
  if (baseline.og["og:title"] !== current.og["og:title"]) {
    push("og_title", "medium", "og:title changed", baseline.og["og:title"], current.og["og:title"]);
  }
  if (baseline.og["og:description"] !== current.og["og:description"]) {
    push("og_description", "low", "og:description changed");
  }
  if (baseline.og["og:image"] !== current.og["og:image"]) {
    push("og_image", "medium", "og:image changed");
  }
  if (baseline.contentHash !== current.contentHash) {
    push("content_hash", "medium", "Main content hash changed (body text drift)");
  }
  if (baseline.cwv && current.cwv) {
    if (
      baseline.cwv.lcpMs != null &&
      current.cwv.lcpMs != null &&
      Math.abs(baseline.cwv.lcpMs - current.cwv.lcpMs) > 500
    ) {
      push("cwv_lcp", "high", "LCP drifted >500ms", String(baseline.cwv.lcpMs), String(current.cwv.lcpMs));
    }
    if (
      baseline.cwv.cls != null &&
      current.cwv.cls != null &&
      Math.abs(baseline.cwv.cls - current.cwv.cls) > 0.05
    ) {
      push("cwv_cls", "high", "CLS drifted >0.05", String(baseline.cwv.cls), String(current.cwv.cls));
    }
    if (
      baseline.cwv.inpMs != null &&
      current.cwv.inpMs != null &&
      Math.abs(baseline.cwv.inpMs - current.cwv.inpMs) > 50
    ) {
      push("cwv_inp", "medium", "INP drifted >50ms", String(baseline.cwv.inpMs), String(current.cwv.inpMs));
    }
  }

  return {
    url: current.url,
    baselineAt: baseline.capturedAt,
    comparedAt: current.capturedAt,
    findings,
    unchanged: findings.length === 0,
  };
}
