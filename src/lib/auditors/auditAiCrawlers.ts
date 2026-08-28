/**
 * AI crawler access, llms.txt, and RSL 1.0 licensing checks.
 */

import type { CheckResult, RobotsTxtInfo } from "@/types/audit.types";
import { makeResult } from "./makeResult";

/** Search-oriented AI crawlers that should typically be allowed for AI visibility. */
export const AI_SEARCH_CRAWLERS = [
  { name: "GPTBot", owner: "OpenAI", purpose: "ChatGPT web search" },
  { name: "OAI-SearchBot", owner: "OpenAI", purpose: "OpenAI search features" },
  { name: "ClaudeBot", owner: "Anthropic", purpose: "Claude web features" },
  { name: "PerplexityBot", owner: "Perplexity", purpose: "Perplexity AI search" },
] as const;

/** Training / extended crawlers — optional to block. */
export const AI_TRAINING_CRAWLERS = [
  { name: "CCBot", owner: "Common Crawl", purpose: "Training data" },
  { name: "anthropic-ai", owner: "Anthropic", purpose: "Claude training" },
  { name: "Google-Extended", owner: "Google", purpose: "Gemini training / grounding opt-out" },
  { name: "Bytespider", owner: "ByteDance", purpose: "ByteDance AI" },
  { name: "cohere-ai", owner: "Cohere", purpose: "Cohere models" },
] as const;

export const ALL_TRACKED_AI_CRAWLERS = [
  ...AI_SEARCH_CRAWLERS,
  ...AI_TRAINING_CRAWLERS,
  { name: "ChatGPT-User", owner: "OpenAI", purpose: "User-triggered (ignores robots.txt)" },
  { name: "Google-CloudVertexBot", owner: "Google", purpose: "Vertex AI agent crawls" },
  { name: "Google-Agent", owner: "Google", purpose: "Agentic browsing (user-triggered)" },
  { name: "Google-NotebookLM", owner: "Google", purpose: "NotebookLM fetches (user-triggered)" },
] as const;

function parseRobotsBlocks(content: string): { ua: string; disallows: string[]; allows: string[] }[] {
  const blocks: { ua: string; disallows: string[]; allows: string[] }[] = [];
  let current: { ua: string; disallows: string[]; allows: string[] } | null = null;

  for (const raw of content.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const uaMatch = line.match(/^user-agent:\s*(.+)$/i);
    if (uaMatch) {
      current = { ua: uaMatch[1].trim(), disallows: [], allows: [] };
      blocks.push(current);
      continue;
    }
    if (!current) continue;
    const dis = line.match(/^disallow:\s*(.*)$/i);
    if (dis) {
      current.disallows.push(dis[1].trim());
      continue;
    }
    const all = line.match(/^allow:\s*(.*)$/i);
    if (all) current.allows.push(all[1].trim());
  }
  return blocks;
}

function isCrawlerBlocked(blocks: ReturnType<typeof parseRobotsBlocks>, crawlerName: string): boolean {
  const specific = blocks.filter((b) => b.ua.toLowerCase() === crawlerName.toLowerCase());
  const wildcard = blocks.filter((b) => b.ua === "*");

  const check = (b: (typeof blocks)[0]) => {
    // Disallow: / with no Allow that re-opens
    const blocksAll = b.disallows.some((d) => d === "/" || d === "/*");
    const allowsRoot = b.allows.some((a) => a === "/" || a === "");
    return blocksAll && !allowsRoot;
  };

  if (specific.length > 0) return specific.some(check);
  // Also blocked if only covered by wildcard Disallow: /
  if (wildcard.some(check) && specific.length === 0) {
    // Specific absence + wildcard block = effectively blocked for that bot too
    return true;
  }
  return false;
}

function isCrawlerExplicitlyAllowed(blocks: ReturnType<typeof parseRobotsBlocks>, crawlerName: string): boolean {
  const specific = blocks.filter((b) => b.ua.toLowerCase() === crawlerName.toLowerCase());
  if (specific.length === 0) return false;
  return specific.some((b) => {
    const blocksAll = b.disallows.some((d) => d === "/" || d === "/*");
    return !blocksAll || b.allows.some((a) => a === "/" || a.startsWith("/"));
  });
}

export interface LlmsTxtInfo {
  exists: boolean;
  statusCode: number;
  hasTitle: boolean;
  hasLinks: boolean;
  contentPreview: string;
}

export async function fetchLlmsTxt(origin: string): Promise<LlmsTxtInfo> {
  const url = `${origin.replace(/\/$/, "")}/llms.txt`;
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { "User-Agent": "MetamindsSEOCheck/2.0 (+https://metaminds.studio)" },
      signal: AbortSignal.timeout(10000),
      redirect: "follow",
    });
    const text = res.ok ? await res.text() : "";
    return {
      exists: res.ok && text.trim().length > 0,
      statusCode: res.status,
      hasTitle: /^#\s+\S+/m.test(text),
      hasLinks: /\[.+\]\(.+\)/.test(text),
      contentPreview: text.slice(0, 400),
    };
  } catch {
    return { exists: false, statusCode: 0, hasTitle: false, hasLinks: false, contentPreview: "" };
  }
}

export interface RslInfo {
  found: boolean;
  evidence: string[];
}

export async function detectRsl(origin: string, homepageHtml?: string): Promise<RslInfo> {
  const evidence: string[] = [];
  // Link header / HTML link rel
  if (homepageHtml) {
    if (/rel=["'](?:license|rsl|describedby)["']/i.test(homepageHtml)) {
      evidence.push("HTML link rel=license/rsl found");
    }
    if (/really.?simple.?licensing|rsl-1\.0|rsl\.txt/i.test(homepageHtml)) {
      evidence.push("RSL mention in HTML");
    }
  }
  try {
    const res = await fetch(`${origin.replace(/\/$/, "")}/rsl.xml`, {
      method: "HEAD",
      signal: AbortSignal.timeout(6000),
      redirect: "follow",
    });
    if (res.ok) evidence.push("/rsl.xml present");
  } catch {
    // ignore
  }
  try {
    const res = await fetch(`${origin.replace(/\/$/, "")}/.well-known/rsl.txt`, {
      method: "HEAD",
      signal: AbortSignal.timeout(6000),
      redirect: "follow",
    });
    if (res.ok) evidence.push("/.well-known/rsl.txt present");
  } catch {
    // ignore
  }
  return { found: evidence.length > 0, evidence };
}

export function auditAiCrawlers(robots: RobotsTxtInfo, llms: LlmsTxtInfo, rsl: RslInfo): CheckResult[] {
  const checks: CheckResult[] = [];

  if (!robots.exists) {
    checks.push(
      makeResult(57, "warn", 2, 5, "No robots.txt — AI crawler policy unspecified", {
        recommendation:
          "Publish robots.txt. Allow GPTBot, OAI-SearchBot, ClaudeBot, and PerplexityBot for AI search visibility.",
        solutionCode: `User-agent: GPTBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: *
Allow: /`,
        confidence: "high",
      })
    );
  } else {
    const blocks = parseRobotsBlocks(robots.content || "");
    const blockedSearch: string[] = [];
    const allowedSearch: string[] = [];
    const mentioned: string[] = [];

    for (const bot of AI_SEARCH_CRAWLERS) {
      const inFile = (robots.content || "").toLowerCase().includes(bot.name.toLowerCase());
      if (inFile) mentioned.push(bot.name);
      if (isCrawlerBlocked(blocks, bot.name)) blockedSearch.push(bot.name);
      else if (isCrawlerExplicitlyAllowed(blocks, bot.name) || !isCrawlerBlocked(blocks, bot.name)) {
        allowedSearch.push(bot.name);
      }
    }

    if (blockedSearch.length >= 3) {
      checks.push(
        makeResult(
          57,
          "fail",
          0,
          5,
          `AI search crawlers blocked in robots.txt: ${blockedSearch.join(", ")}`,
          {
            evidence: blockedSearch.map((b) => `${b} Disallow: /`),
            recommendation:
              "Allow major AI search bots (GPTBot, ClaudeBot, PerplexityBot, OAI-SearchBot) if you want AI Overview / ChatGPT / Perplexity citations. Keep training bots blocked if desired.",
            issueCode: `User-agent: GPTBot
Disallow: /`,
            solutionCode: `User-agent: GPTBot
Allow: /

User-agent: OAI-SearchBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: PerplexityBot
Allow: /

# Optional: block training-only crawlers
User-agent: CCBot
Disallow: /

User-agent: Google-Extended
Disallow: /`,
            isGenuineSeoIssue: true,
            confidence: "measured",
          }
        )
      );
    } else if (blockedSearch.length > 0) {
      checks.push(
        makeResult(
          57,
          "warn",
          3,
          5,
          `Some AI search crawlers blocked: ${blockedSearch.join(", ")}`,
          {
            evidence: [
              `Blocked: ${blockedSearch.join(", ")}`,
              `Allowed/default: ${allowedSearch.filter((a) => !blockedSearch.includes(a)).join(", ") || "wildcard"}`,
            ],
            recommendation: "Review whether blocking these bots is intentional — it reduces AI search visibility.",
            confidence: "measured",
          }
        )
      );
    } else if (mentioned.length === 0) {
      checks.push(
        makeResult(
          57,
          "pass",
          4,
          5,
          "AI search crawlers not explicitly blocked (inherit User-agent: * rules)",
          {
            evidence: [
              "No specific GPTBot/ClaudeBot/PerplexityBot blocks detected",
              "Consider explicit Allow rules for clarity",
            ],
            recommendation:
              "Optionally add explicit Allow rules for GPTBot, ClaudeBot, PerplexityBot, and OAI-SearchBot.",
            confidence: "high",
          }
        )
      );
    } else {
      checks.push(
        makeResult(
          57,
          "pass",
          5,
          5,
          `AI search crawlers allowed (${allowedSearch.slice(0, 4).join(", ") || "default allow"})`,
          {
            evidence: [
              mentioned.length ? `Mentioned: ${mentioned.join(", ")}` : "Using wildcard policy",
              `Tracked crawlers: ${ALL_TRACKED_AI_CRAWLERS.length}`,
            ],
            confidence: "measured",
          }
        )
      );
    }
  }

  // #63 llms.txt — informational (Google states it does not affect Google ranking)
  if (llms.exists) {
    const quality = [llms.hasTitle && "titled", llms.hasLinks && "linked"].filter(Boolean).join(", ");
    checks.push(
      makeResult(
        63,
        "pass",
        5,
        5,
        `llms.txt present${quality ? ` (${quality})` : ""} — optional for non-Google AI systems`,
        {
          evidence: [
            `HTTP ${llms.statusCode}`,
            "Google: llms.txt does not help or hurt Google Search / AI Overviews ranking",
            llms.contentPreview.slice(0, 120),
          ],
          confidence: "measured",
          seoImpact: "informational",
        }
      )
    );
  } else {
    checks.push(
      makeResult(
        63,
        "manual",
        0,
        5,
        "llms.txt not found — optional; does not affect Google ranking",
        {
          evidence: [
            `Checked /llms.txt → HTTP ${llms.statusCode || "unreachable"}`,
            "Google AI optimization guide: llms.txt is not needed for Google Search",
            rsl.found ? `RSL signals: ${rsl.evidence.join("; ")}` : "No RSL 1.0 licensing file detected",
          ],
          recommendation:
            "Optional: add /llms.txt for non-Google AI systems that choose to read it. Do not treat as a Google ranking lever. Consider RSL 1.0 for machine-readable licensing.",
          solutionCode: `# Your Brand
> One-sentence description of what the site offers.

## Key pages
- [Home](https://example.com/): Overview
- [Docs](https://example.com/docs): Product documentation
- [Blog](https://example.com/blog): Articles and guides
`,
          confidence: "measured",
          seoImpact: "informational",
        }
      )
    );
  }

  return checks;
}
