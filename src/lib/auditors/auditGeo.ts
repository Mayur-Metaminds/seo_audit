/**
 * GEO / AEO auditor — Generative Engine Optimisation readiness.
 * Passage citability, answer-first structure, question headings, multimodal,
 * FAQ patterns, SSR for AI crawlers, recency, entity density.
 */

import type { CheckResult, CrawledPage } from "@/types/audit.types";
import {
  getHeadings,
  getH1s,
  getImages,
  getWordCount,
  parseHtml,
  resolvePageJsonLd,
  getMetaContent,
  getTitle,
  collectJsonLdTypes,
} from "@/lib/utils/html";
import { makeResult } from "./makeResult";
import { analyzeRendering } from "./auditRendering";

const AI_FILLER_PATTERNS = [
  /\bin today's (?:fast-paced|digital|ever-evolving) world\b/i,
  /\bit'?s important to note that\b/i,
  /\bin conclusion,?\s+(?:it is|it's|we can)\b/i,
  /\bleverage\b.*\bsynerg/i,
  /\bunlock the (?:full )?potential\b/i,
  /\bgame[- ]changer\b/i,
  /\brevolutionize (?:your|the)\b/i,
  /\bnavigating the (?:complexities|landscape)\b/i,
  /\bin the realm of\b/i,
  /\ba comprehensive guide to\b/i,
  /\bwhether you'?re a beginner or\b/i,
  /\bat the end of the day\b/i,
  /\bdive deep into\b/i,
  /\btake your .{0,40} to the next level\b/i,
];

export interface GeoPageMetrics {
  citabilityScore: number;
  questionHeadingRatio: number;
  multimodalScore: number;
  structureScore: number;
  answerFirstScore: number;
  recencyDays: number | null;
  passageCount: number;
  idealPassageCount: number;
  entitySignals: number;
  hasFaqPattern: boolean;
  hierarchyOk: boolean;
  shortParagraphRatio: number;
  hasLists: boolean;
  hasTables: boolean;
  ssrContentOk: boolean;
  geoReadiness: number;
}

function extractMainText($: ReturnType<typeof parseHtml>): string {
  const clone = parseHtml($.html());
  clone("script, style, nav, footer, header, aside, noscript, iframe").remove();
  const main = clone("main, article, [role='main'], .content, .post-content, .entry-content").first();
  const text = (main.length ? main.text() : clone("body").text()) || "";
  return text.replace(/\s+/g, " ").trim();
}

function splitPassages(text: string): string[] {
  const raw = text.split(/\n{2,}|(?<=[.!?])\s+(?=[A-Z])/).map((p) => p.trim()).filter(Boolean);
  if (raw.length >= 3) return raw;
  const words = text.split(/\s+/).filter(Boolean);
  const passages: string[] = [];
  for (let i = 0; i < words.length; i += 140) {
    passages.push(words.slice(i, i + 160).join(" "));
  }
  return passages.filter((p) => p.split(/\s+/).length >= 40);
}

function scorePassage(passage: string): number {
  const words = passage.split(/\s+/).filter(Boolean);
  const wc = words.length;
  let score = 0;
  if (wc >= 134 && wc <= 167) score += 40;
  else if (wc >= 80 && wc <= 200) score += 25;
  else if (wc >= 40) score += 10;

  if (
    /^(?:[A-Z][^.!?]{10,80}\bis\b|^.{0,40}\brefers to\b)/i.test(passage) ||
    /\bis (?:a|an|the)\b/i.test(passage.slice(0, 120))
  ) {
    score += 15;
  }
  if (/\d+%|\d{4}|\$[\d,]+|\b\d+\.\d+\b/.test(passage)) score += 15;
  if (/\b(?:according to|source:|study|research|doi:|http)/i.test(passage)) score += 15;
  const sentences = passage.split(/[.!?]+/).filter((s) => s.trim().length > 20);
  const shortQuotable = sentences.filter((s) => {
    const w = s.trim().split(/\s+/).length;
    return w >= 8 && w <= 25;
  });
  if (shortQuotable.length >= 1) score += 15;

  return Math.min(100, score);
}

function detectRecencyDays($: ReturnType<typeof parseHtml>, schemas: unknown[]): number | null {
  const dates: Date[] = [];
  const json = JSON.stringify(schemas);
  for (const m of json.matchAll(/"(?:dateModified|datePublished|uploadDate)"\s*:\s*"([^"]+)"/g)) {
    const d = new Date(m[1]);
    if (!Number.isNaN(d.getTime())) dates.push(d);
  }
  $("time[datetime]").each((_, el) => {
    const dt = $(el).attr("datetime");
    if (dt) {
      const d = new Date(dt);
      if (!Number.isNaN(d.getTime())) dates.push(d);
    }
  });
  const mod =
    getMetaContent($, "article:modified_time") ||
    $('meta[property="article:modified_time"]').attr("content") ||
    $('meta[property="og:updated_time"]').attr("content");
  if (mod) {
    const d = new Date(mod);
    if (!Number.isNaN(d.getTime())) dates.push(d);
  }
  if (dates.length === 0) return null;
  const newest = dates.reduce((a, b) => (a > b ? a : b));
  return Math.floor((Date.now() - newest.getTime()) / (1000 * 60 * 60 * 24));
}

function countEntitySignals(text: string, $: ReturnType<typeof parseHtml>): number {
  let n = 0;
  const proper = text.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3}\b/g) || [];
  n += Math.min(10, Math.floor(proper.length / 5));
  if ($('[rel="author"], .author, .byline, [itemprop="author"]').length) n += 3;
  const authHosts = /wikipedia\.org|gov|edu|doi\.org|pubmed|nature\.com|sciencedirect/i;
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") || "";
    if (authHosts.test(href)) n += 1;
  });
  return n;
}

function scoreAnswerFirst(text: string, passages: string[], passageScores: number[]): number {
  // ~44% of AI citations come from the first 30% of a page — front-load answers
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 40) return 0;
  const lead = words.slice(0, Math.max(60, Math.floor(words.length * 0.3))).join(" ");
  let score = 0;

  // Direct answer in first 40–60 words
  const first60 = words.slice(0, 60).join(" ");
  if (/\bis (?:a|an|the)\b|\brefers to\b|\bmeans\b|\bdefined as\b/i.test(first60)) score += 30;
  if (/\d+%|\d{4}|\$[\d,]+/.test(first60)) score += 20;
  if (/^[A-Z][^.!?]{20,120}[.!?]/m.test(first60)) score += 15;

  // First passage quality
  if (passages[0] && passageScores[0] >= 50) score += 25;
  else if (passages[0] && passageScores[0] >= 30) score += 12;

  // Lead density of facts vs fluff
  if (!AI_FILLER_PATTERNS.some((re) => re.test(lead))) score += 10;

  return Math.min(100, score);
}

function scoreStructure($: ReturnType<typeof parseHtml>, headings: { level: number; text: string }[]): {
  score: number;
  hierarchyOk: boolean;
  shortParagraphRatio: number;
  hasLists: boolean;
  hasTables: boolean;
  hasFaqPattern: boolean;
  issues: string[];
} {
  const issues: string[] = [];
  let score = 0;

  const h1s = getH1s($);
  if (h1s.length === 1) score += 15;
  else if (h1s.length === 0) issues.push("Missing H1");
  else issues.push(`Multiple H1s (${h1s.length})`);

  // Hierarchy: no skipped levels
  let hierarchyOk = true;
  let prev = 0;
  for (const h of headings) {
    if (prev > 0 && h.level > prev + 1) {
      hierarchyOk = false;
      break;
    }
    prev = h.level;
  }
  if (hierarchyOk && headings.length >= 2) score += 20;
  else if (headings.length >= 2) {
    issues.push("Heading hierarchy skips levels (e.g. H1→H3)");
    score += 8;
  } else {
    issues.push("Insufficient heading outline for AI extraction");
  }

  // Short paragraphs (2–4 sentences ideal)
  const paras = $("main p, article p, [role='main'] p, .content p, .post-content p, .entry-content p, body p")
    .toArray()
    .map((el) => $(el).text().replace(/\s+/g, " ").trim())
    .filter((t) => t.split(/\s+/).length >= 12);
  const shortOk = paras.filter((t) => {
    const sentences = (t.match(/[.!?]+/g) || []).length || 1;
    return sentences >= 1 && sentences <= 4 && t.split(/\s+/).length <= 120;
  });
  const shortParagraphRatio = paras.length > 0 ? shortOk.length / paras.length : 0;
  if (shortParagraphRatio >= 0.6) score += 20;
  else if (shortParagraphRatio >= 0.35) score += 10;
  else if (paras.length > 0) issues.push("Paragraphs too long/dense for AI passage extraction");

  const hasLists = $("ul li, ol li").length >= 3;
  if (hasLists) score += 15;
  else issues.push("No lists for steps/multi-item answers");

  const hasTables = $("table").length > 0;
  if (hasTables) score += 10;

  // FAQ / Q&A patterns
  const types = collectJsonLdTypes(resolvePageJsonLd({ html: $.html() }));
  const faqSchema = types.some((t) => /faqpage/i.test(t));
  const faqDom =
    $("[itemtype*='FAQPage'], .faq, .faqs, #faq, [class*='faq']").length > 0 ||
    headings.filter((h) => /\?$|^(?:faq|frequently asked)/i.test(h.text.trim())).length >= 2;
  const hasFaqPattern = faqSchema || faqDom;
  if (hasFaqPattern) score += 20;
  else issues.push("No FAQ / Q&A block (helps AI Overview citation formats)");

  return {
    score: Math.min(100, score),
    hierarchyOk,
    shortParagraphRatio,
    hasLists,
    hasTables,
    hasFaqPattern,
    issues,
  };
}

function checkSsrForAiCrawlers(page: CrawledPage): boolean {
  const analysis = analyzeRendering(page);
  if (analysis.mode === "csr") return false;
  if (analysis.mode === "ssr" || analysis.mode === "ssg-like") return true;
  // Hybrid / unknown: require at least half the rendered words in raw HTML
  if (!page.rawHtml || !page.rendered) return analysis.rawWordCount >= 100;
  return analysis.contentRatio >= 0.5 || analysis.rawWordCount >= 150;
}

export function computeGeoMetrics(page: CrawledPage): GeoPageMetrics {
  const $ = parseHtml(page.html);
  const text = extractMainText($);
  const passages = splitPassages(text);
  const scored = passages.map(scorePassage);
  const idealPassageCount = scored.filter((s) => s >= 50).length;
  const citabilityScore =
    scored.length > 0 ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : 0;

  const headings = getHeadings($);
  const h2h3 = headings.filter((h) => h.level >= 2 && h.level <= 3);
  const questionHeads = h2h3.filter((h) =>
    /\?$|^(?:what|why|how|when|where|who|which|can|does|do|is|are|should|will)\b/i.test(h.text.trim())
  );
  const questionHeadingRatio = h2h3.length > 0 ? questionHeads.length / h2h3.length : 0;

  const images = getImages($);
  const hasVideo = $("video, iframe[src*='youtube'], iframe[src*='vimeo'], iframe[src*='youtu.be']").length > 0;
  const structure = scoreStructure($, headings);

  let multimodalScore = 0;
  if (images.length >= 1) multimodalScore += 25;
  if (images.length >= 3) multimodalScore += 15;
  if (hasVideo) multimodalScore += 30;
  if (structure.hasTables) multimodalScore += 15;
  if (structure.hasLists) multimodalScore += 15;
  multimodalScore = Math.min(100, multimodalScore);

  const schemas = resolvePageJsonLd(page);
  const recencyDays = detectRecencyDays($, schemas);
  const entitySignals = countEntitySignals(text, $);
  const answerFirstScore = scoreAnswerFirst(text, passages, scored);
  const ssrContentOk = checkSsrForAiCrawlers(page);

  let recencyPts = 10;
  if (recencyDays != null) {
    if (recencyDays <= 90) recencyPts = 25;
    else if (recencyDays <= 180) recencyPts = 18;
    else if (recencyDays <= 365) recencyPts = 10;
    else recencyPts = 3;
  }

  // Weighted GEO readiness aligned to AEO/GEO criteria
  const geoReadiness = Math.round(
    citabilityScore * 0.22 +
      answerFirstScore * 0.18 +
      structure.score * 0.18 +
      Math.min(100, questionHeadingRatio * 100) * 0.12 +
      multimodalScore * 0.1 +
      Math.min(100, entitySignals * 8) * 0.1 +
      (recencyPts / 25) * 100 * 0.1
  );

  return {
    citabilityScore,
    questionHeadingRatio,
    multimodalScore,
    structureScore: structure.score,
    answerFirstScore,
    recencyDays,
    passageCount: passages.length,
    idealPassageCount,
    entitySignals,
    hasFaqPattern: structure.hasFaqPattern,
    hierarchyOk: structure.hierarchyOk,
    shortParagraphRatio: structure.shortParagraphRatio,
    hasLists: structure.hasLists,
    hasTables: structure.hasTables,
    ssrContentOk,
    geoReadiness: Math.min(100, geoReadiness),
  };
}

/** Detect AI filler phrases in main content (heuristic). */
export function detectAiFiller(page: CrawledPage): { count: number; samples: string[] } {
  const $ = parseHtml(page.html);
  const text = extractMainText($);
  const samples: string[] = [];
  for (const re of AI_FILLER_PATTERNS) {
    const m = text.match(re);
    if (m) samples.push(m[0]);
  }
  return { count: samples.length, samples: samples.slice(0, 5) };
}

export function auditGeoPage(page: CrawledPage): CheckResult[] {
  const checks: CheckResult[] = [];
  const $ = parseHtml(page.html);
  const wordCount = getWordCount($);
  const url = page.finalUrl;
  const metrics = computeGeoMetrics(page);
  const headings = getHeadings($);
  const structure = scoreStructure($, headings);

  const thin = wordCount < 150;

  if (thin) {
    checks.push(
      makeResult(56, "na", 0, 5, "Too little content to score AI citability", {
        scope: "page",
        affectedUrls: [url],
        confidence: "high",
      })
    );
    checks.push(
      makeResult(65, "na", 0, 5, "Too little content for question-heading analysis", {
        scope: "page",
        affectedUrls: [url],
      })
    );
    checks.push(
      makeResult(86, "na", 0, 5, "Too little content for AEO/GEO structure scoring", {
        scope: "page",
        affectedUrls: [url],
      })
    );
    checks.push(
      makeResult(87, "na", 0, 5, "Too little content for answer-first analysis", {
        scope: "page",
        affectedUrls: [url],
      })
    );
  } else {
    // #56 Citability
    if (metrics.citabilityScore >= 60 && metrics.idealPassageCount >= 1) {
      checks.push(
        makeResult(
          56,
          "pass",
          5,
          5,
          `Strong AI-citable passages (${metrics.idealPassageCount} ideal blocks, score ${metrics.citabilityScore}/100)`,
          {
            scope: "page",
            affectedUrls: [url],
            evidence: [
              `Citability ${metrics.citabilityScore}/100`,
              `${metrics.passageCount} passages analyzed`,
              `GEO readiness ${metrics.geoReadiness}/100`,
              metrics.ssrContentOk
                ? "Main content present in server HTML (AI-crawler friendly)"
                : "WARNING: Much main content appears only after JS — AI crawlers may miss it",
            ],
            measuredValue: metrics.citabilityScore,
            measuredUnit: "citability",
            confidence: "medium",
          }
        )
      );
    } else if (metrics.citabilityScore >= 40) {
      checks.push(
        makeResult(
          56,
          "warn",
          3,
          5,
          `Partial citability (score ${metrics.citabilityScore}/100) — add self-contained 134–167 word answer blocks`,
          {
            scope: "page",
            affectedUrls: [url],
            evidence: [`Ideal passages: ${metrics.idealPassageCount}`, `GEO readiness ${metrics.geoReadiness}/100`],
            recommendation:
              "Front-load a clear answer in the first 40–60 words of key sections. Use specific stats and source citations.",
            issueCode: `<!-- Vague passage without self-contained answer -->
<p>SEO is important for businesses today...</p>`,
            solutionCode: `<h2>What is technical SEO?</h2>
<p>Technical SEO is the practice of optimizing site infrastructure so search engines can crawl, render, and index pages efficiently. Core elements include HTTPS, XML sitemaps, canonical tags, Core Web Vitals (LCP ≤2.5s, INP ≤200ms, CLS ≤0.1), and structured data. According to Google Search Central, these fundamentals also support visibility in AI Overviews.</p>`,
            measuredValue: metrics.citabilityScore,
            measuredUnit: "citability",
            confidence: "medium",
          }
        )
      );
    } else {
      checks.push(
        makeResult(
          56,
          "fail",
          1,
          5,
          `Weak AI citability (score ${metrics.citabilityScore}/100) — passages lack quotable, self-contained answers`,
          {
            scope: "page",
            affectedUrls: [url],
            evidence: [`Passages: ${metrics.passageCount}`, `GEO readiness ${metrics.geoReadiness}/100`],
            recommendation:
              "Rewrite key sections as citable answer blocks (134–167 words) with definitions, data points, and sources.",
            measuredValue: metrics.citabilityScore,
            measuredUnit: "citability",
            confidence: "medium",
            isGenuineSeoIssue: true,
          }
        )
      );
    }

    // #65 Question-based headings
    const h2h3 = headings.filter((h) => h.level >= 2 && h.level <= 3);
    if (h2h3.length === 0) {
      checks.push(
        makeResult(65, "warn", 2, 5, "No H2/H3 headings for AI query-pattern matching", {
          scope: "page",
          affectedUrls: [url],
          recommendation: "Add descriptive H2/H3s; prefer question forms that match search queries.",
        })
      );
    } else if (metrics.questionHeadingRatio >= 0.25) {
      checks.push(
        makeResult(
          65,
          "pass",
          5,
          5,
          `Question-style headings present (${Math.round(metrics.questionHeadingRatio * 100)}% of H2/H3)`,
          {
            scope: "page",
            affectedUrls: [url],
            measuredValue: Math.round(metrics.questionHeadingRatio * 100),
            measuredUnit: "%",
          }
        )
      );
    } else if (metrics.questionHeadingRatio > 0) {
      checks.push(
        makeResult(
          65,
          "warn",
          3,
          5,
          `Few question headings (${Math.round(metrics.questionHeadingRatio * 100)}% of H2/H3)`,
          {
            scope: "page",
            affectedUrls: [url],
            recommendation: "Convert some H2s to natural questions (What/How/Why) that match AI query patterns.",
            solutionCode: `<h2>How does canonicalization affect rankings?</h2>
<h2>What is a self-referencing canonical tag?</h2>`,
          }
        )
      );
    } else {
      checks.push(
        makeResult(65, "warn", 2, 5, "No question-based H2/H3 headings — missed AI query pattern match", {
          scope: "page",
          affectedUrls: [url],
          recommendation: "Add question-based headings that mirror how users ask AI search engines.",
          issueCode: `<h2>Canonical tags overview</h2>`,
          solutionCode: `<h2>What are canonical tags and why do they matter?</h2>`,
        })
      );
    }

    // #86 AEO/GEO content structure
    if (metrics.structureScore >= 70 && metrics.hierarchyOk) {
      checks.push(
        makeResult(
          86,
          "pass",
          5,
          5,
          `AEO/GEO structure strong (score ${metrics.structureScore}/100)`,
          {
            scope: "page",
            affectedUrls: [url],
            evidence: [
              `Short-paragraph ratio: ${Math.round(metrics.shortParagraphRatio * 100)}%`,
              metrics.hasLists ? "Lists present" : "No lists",
              metrics.hasTables ? "Tables present" : "No tables",
              metrics.hasFaqPattern ? "FAQ/Q&A pattern present" : "No FAQ block",
              metrics.hierarchyOk ? "Heading hierarchy OK" : "Hierarchy issues",
            ],
            measuredValue: metrics.structureScore,
            measuredUnit: "structure",
            confidence: "medium",
          }
        )
      );
    } else if (metrics.structureScore >= 45) {
      checks.push(
        makeResult(
          86,
          "warn",
          3,
          5,
          `AEO/GEO structure partial (score ${metrics.structureScore}/100)`,
          {
            scope: "page",
            affectedUrls: [url],
            evidence: structure.issues.slice(0, 5),
            recommendation:
              "Use one H1, clean H2→H3 outline, short paragraphs (2–4 sentences), lists/tables, and an FAQ section.",
            solutionCode: `<h1>Primary topic</h1>
<h2>What is …?</h2>
<p>Direct answer in 40–60 words with a specific fact.</p>
<ul><li>Point one</li><li>Point two</li></ul>
<h2>Frequently asked questions</h2>
<h3>How do I …?</h3>
<p>Clear answer…</p>`,
            measuredValue: metrics.structureScore,
            measuredUnit: "structure",
            confidence: "medium",
          }
        )
      );
    } else {
      checks.push(
        makeResult(
          86,
          "fail",
          1,
          5,
          `AEO/GEO structure weak (score ${metrics.structureScore}/100) — hard for AI to extract answers`,
          {
            scope: "page",
            affectedUrls: [url],
            evidence: structure.issues.slice(0, 6),
            recommendation:
              "Restructure for AI extraction: hierarchy, short paras, lists, FAQ, and self-contained answer blocks.",
            measuredValue: metrics.structureScore,
            measuredUnit: "structure",
            isGenuineSeoIssue: true,
            confidence: "medium",
          }
        )
      );
    }

    // #87 Answer-first / front-loaded citability
    if (metrics.answerFirstScore >= 65) {
      checks.push(
        makeResult(
          87,
          "pass",
          5,
          5,
          `Answer-first lead OK (score ${metrics.answerFirstScore}/100) — early content is citable`,
          {
            scope: "page",
            affectedUrls: [url],
            evidence: [
              "Direct answer / definition / data appears in the opening ~30% of content",
              `GEO readiness ${metrics.geoReadiness}/100`,
            ],
            measuredValue: metrics.answerFirstScore,
            measuredUnit: "answer-first",
            confidence: "medium",
          }
        )
      );
    } else if (metrics.answerFirstScore >= 35) {
      checks.push(
        makeResult(
          87,
          "warn",
          3,
          5,
          `Answer buried (score ${metrics.answerFirstScore}/100) — front-load a self-contained answer`,
          {
            scope: "page",
            affectedUrls: [url],
            evidence: [
              "~44% of AI citations come from the first 30% of a page",
              "Put definition + key stat in the first 40–60 words after the H1",
            ],
            recommendation: "Open with a quotable answer block before background fluff.",
            solutionCode: `<h1>What is GEO?</h1>
<p>Generative Engine Optimisation (GEO) is the practice of making content easy for AI search systems to cite. The highest-cited passages are typically 134–167 words, open with a direct definition, and include a specific statistic with a source.</p>`,
            measuredValue: metrics.answerFirstScore,
            measuredUnit: "answer-first",
            confidence: "medium",
          }
        )
      );
    } else {
      checks.push(
        makeResult(
          87,
          "fail",
          1,
          5,
          `No answer-first pattern (score ${metrics.answerFirstScore}/100)`,
          {
            scope: "page",
            affectedUrls: [url],
            evidence: ["Opening content lacks definition, data, or self-contained answer"],
            recommendation: "Rewrite the lead so AI systems can extract a complete answer without scrolling.",
            measuredValue: metrics.answerFirstScore,
            measuredUnit: "answer-first",
            isGenuineSeoIssue: true,
            confidence: "medium",
          }
        )
      );
    }
  }

  // #88 Multimodal + SSR for AI (applies even on thinner pages with some media)
  if (wordCount < 80 && getImages($).length === 0) {
    checks.push(
      makeResult(88, "na", 0, 5, "Multimodal / SSR AI check skipped — insufficient page content", {
        scope: "page",
        affectedUrls: [url],
      })
    );
  } else {
    const ssrIssue = !metrics.ssrContentOk;
    if (metrics.multimodalScore >= 55 && !ssrIssue) {
      checks.push(
        makeResult(
          88,
          "pass",
          5,
          5,
          `Multimodal AI signals OK (score ${metrics.multimodalScore}/100) + crawlable HTML`,
          {
            scope: "page",
            affectedUrls: [url],
            evidence: [
              `Images: ${getImages($).length}`,
              metrics.hasTables ? "Has tables" : "No tables",
              metrics.hasLists ? "Has lists" : "No lists",
              "Server HTML includes main content for non-JS AI crawlers",
            ],
            measuredValue: metrics.multimodalScore,
            measuredUnit: "multimodal",
          }
        )
      );
    } else if (ssrIssue) {
      checks.push(
        makeResult(
          88,
          "fail",
          1,
          5,
          "Main content mostly client-rendered — AI crawlers that skip JS may miss answers",
          {
            scope: "page",
            affectedUrls: [url],
            evidence: [
              "Raw HTML main-text is far thinner than post-JS DOM",
              `Multimodal score: ${metrics.multimodalScore}/100`,
            ],
            recommendation: "SSR/SSG critical answer copy and JSON-LD in the initial HTML response.",
            isGenuineSeoIssue: true,
            confidence: "high",
          }
        )
      );
    } else {
      checks.push(
        makeResult(
          88,
          "warn",
          3,
          5,
          `Weak multimodal signals for AI selection (score ${metrics.multimodalScore}/100)`,
          {
            scope: "page",
            affectedUrls: [url],
            evidence: [
              "Content with images/video/tables sees higher AI Overview selection rates",
              metrics.hasFaqPattern ? "FAQ present" : "Add FAQ + supporting media",
            ],
            recommendation: "Add relevant images, a comparison table, and/or short video alongside citable text.",
            measuredValue: metrics.multimodalScore,
            measuredUnit: "multimodal",
            confidence: "medium",
          }
        )
      );
    }
  }

  // #64 Content recency for AI citations
  if (metrics.recencyDays == null) {
    const title = getTitle($);
    const looksLikeArticle = /blog|article|news|guide|post/i.test(url) || /blog|article/i.test(title);
    if (looksLikeArticle || wordCount >= 400) {
      checks.push(
        makeResult(64, "warn", 2, 5, "No dateModified / publication date signals for AI recency scoring", {
          scope: "page",
          affectedUrls: [url],
          recommendation: "Add dateModified in JSON-LD and a visible <time datetime> last-updated marker.",
          solutionCode: `{
  "@type": "Article",
  "datePublished": "2026-01-15",
  "dateModified": "2026-08-01"
}`,
          confidence: "medium",
        })
      );
    } else {
      checks.push(
        makeResult(64, "na", 0, 5, "Recency dates less critical for this page type", {
          scope: "page",
          affectedUrls: [url],
        })
      );
    }
  } else if (metrics.recencyDays <= 180) {
    checks.push(
      makeResult(
        64,
        "pass",
        5,
        5,
        `Content fresh for AI citations (last update ~${metrics.recencyDays} days ago)`,
        {
          scope: "page",
          affectedUrls: [url],
          measuredValue: metrics.recencyDays,
          measuredUnit: "days",
          evidence: ["Content under 6 months is ~3× more likely to be cited in AI answers"],
        }
      )
    );
  } else if (metrics.recencyDays <= 365) {
    checks.push(
      makeResult(
        64,
        "warn",
        3,
        5,
        `Content aging for AI citations (~${metrics.recencyDays} days since last update)`,
        {
          scope: "page",
          affectedUrls: [url],
          measuredValue: metrics.recencyDays,
          measuredUnit: "days",
          recommendation: "Refresh stats, examples, and dateModified within a quarterly review cycle.",
        }
      )
    );
  } else {
    checks.push(
      makeResult(
        64,
        "fail",
        1,
        5,
        `Stale content for AI search (~${metrics.recencyDays} days old) — citation eligibility drops sharply after 6 months`,
        {
          scope: "page",
          affectedUrls: [url],
          measuredValue: metrics.recencyDays,
          measuredUnit: "days",
          recommendation: "Schedule a content refresh; update facts and dateModified.",
          isGenuineSeoIssue: true,
        }
      )
    );
  }

  return checks;
}

/** Aggregate GEO readiness across audited pages for report summary. */
export function aggregateGeoReadiness(pages: CrawledPage[]): number {
  const contentPages = pages.filter((p) => {
    const $ = parseHtml(p.html);
    return getWordCount($) >= 150 && p.statusCode >= 200 && p.statusCode < 400;
  });
  if (contentPages.length === 0) return 0;
  const scores = contentPages.map((p) => computeGeoMetrics(p).geoReadiness);
  return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
}
