/**
 * Content quality: Flesch-Kincaid readability, boilerplate ratio, AI filler, keyword density.
 */

import type { CheckResult, CrawledPage } from "@/types/audit.types";
import { getTitle, getWordCount, parseHtml } from "@/lib/utils/html";
import { detectAiFiller } from "./auditGeo";
import { makeResult } from "./makeResult";

function extractMainAndBoilerplate($: ReturnType<typeof parseHtml>): {
  mainText: string;
  boilerplateText: string;
  mainWords: number;
  totalWords: number;
} {
  const full = parseHtml($.html());
  full("script, style, noscript, iframe, svg").remove();

  const boilerplateSel = "nav, footer, header, aside, [role='navigation'], .cookie, .sidebar, .menu, .footer, .header, .nav";
  const boilerParts: string[] = [];
  full(boilerplateSel).each((_, el) => {
    boilerParts.push(full(el).text());
  });
  full(boilerplateSel).remove();

  const mainEl = full("main, article, [role='main'], .content, .post-content, .entry-content, .prose").first();
  const mainText = ((mainEl.length ? mainEl.text() : full("body").text()) || "").replace(/\s+/g, " ").trim();
  const boilerplateText = boilerParts.join(" ").replace(/\s+/g, " ").trim();
  const mainWords = mainText.split(/\s+/).filter(Boolean).length;
  const boilerWords = boilerplateText.split(/\s+/).filter(Boolean).length;
  const totalWords = Math.max(mainWords + boilerWords, getWordCount($));

  return { mainText, boilerplateText, mainWords, totalWords };
}

function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (w.length <= 3) return 1;
  const groups = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "").match(/[aeiouy]{1,2}/g);
  return groups ? groups.length : 1;
}

export function fleschKincaidReadingEase(text: string): { ease: number; grade: number; sentences: number; words: number } {
  const sentences = Math.max(1, (text.match(/[.!?]+/g) || []).length);
  const words = text.split(/\s+/).filter(Boolean);
  const wordCount = Math.max(1, words.length);
  const syllables = words.reduce((sum, w) => sum + countSyllables(w), 0);

  const ease = 206.835 - 1.015 * (wordCount / sentences) - 84.6 * (syllables / wordCount);
  const grade = 0.39 * (wordCount / sentences) + 11.8 * (syllables / wordCount) - 15.59;

  return {
    ease: Math.round(Math.max(0, Math.min(100, ease)) * 10) / 10,
    grade: Math.round(grade * 10) / 10,
    sentences,
    words: wordCount,
  };
}

export function keywordDensity(text: string, title: string): { term: string; density: number; count: number }[] {
  const stop = new Set(
    "a an the and or but in on at to for of with by from as is was are were be been being it this that these those i you we they he she his her their our your not no yes if then so than too very can could should would will just about into over after before".split(
      " "
    )
  );
  const titleWords = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3 && !stop.has(w));

  const body = text.toLowerCase().replace(/[^a-z0-9\s-]/g, " ");
  const bodyWords = body.split(/\s+/).filter(Boolean);
  const total = Math.max(1, bodyWords.length);

  const candidates = [...new Set(titleWords)].slice(0, 8);
  // Also bigrams from title
  for (let i = 0; i < titleWords.length - 1; i++) {
    candidates.push(`${titleWords[i]} ${titleWords[i + 1]}`);
  }

  const results: { term: string; density: number; count: number }[] = [];
  for (const term of [...new Set(candidates)].slice(0, 12)) {
    const re = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi");
    const count = (body.match(re) || []).length;
    if (count === 0) continue;
    const density = (count / total) * 100;
    results.push({ term, density: Math.round(density * 100) / 100, count });
  }
  return results.sort((a, b) => b.density - a.density).slice(0, 5);
}

export function auditContentQuality(page: CrawledPage): CheckResult[] {
  const checks: CheckResult[] = [];
  const url = page.finalUrl;
  const $ = parseHtml(page.html);
  const wordCount = getWordCount($);
  const { mainText, mainWords, totalWords } = extractMainAndBoilerplate($);

  if (wordCount < 80) {
    checks.push(
      makeResult(60, "na", 0, 5, "Too little text for readability scoring", {
        scope: "page",
        affectedUrls: [url],
      })
    );
    checks.push(
      makeResult(61, "na", 0, 5, "Too little text for boilerplate ratio", {
        scope: "page",
        affectedUrls: [url],
      })
    );
    checks.push(
      makeResult(62, "na", 0, 5, "Too little text for AI filler detection", {
        scope: "page",
        affectedUrls: [url],
      })
    );
    return checks;
  }

  // #60 Flesch-Kincaid
  const fk = fleschKincaidReadingEase(mainText || $("body").text());
  if (fk.ease >= 60) {
    checks.push(
      makeResult(60, "pass", 5, 5, `Readable content (Flesch-Kincaid ease ${fk.ease}, grade ~${fk.grade})`, {
        scope: "page",
        affectedUrls: [url],
        measuredValue: fk.ease,
        measuredUnit: "FK ease",
        evidence: [`${fk.words} words, ${fk.sentences} sentences`, "Target: ease ≥60 for general web audiences"],
        confidence: "high",
      })
    );
  } else if (fk.ease >= 40) {
    checks.push(
      makeResult(60, "warn", 3, 5, `Moderately difficult reading level (FK ease ${fk.ease})`, {
        scope: "page",
        affectedUrls: [url],
        measuredValue: fk.ease,
        measuredUnit: "FK ease",
        recommendation: "Shorten sentences and prefer simpler words. Aim for Flesch ease ≥60.",
        confidence: "high",
      })
    );
  } else {
    checks.push(
      makeResult(60, "fail", 1, 5, `Hard-to-read content (FK ease ${fk.ease}) — hurts UX and AI extractability`, {
        scope: "page",
        affectedUrls: [url],
        measuredValue: fk.ease,
        measuredUnit: "FK ease",
        recommendation: "Simplify prose: shorter sentences, clearer vocabulary, more lists.",
        isGenuineSeoIssue: true,
        confidence: "high",
      })
    );
  }

  // Keyword density (attached as evidence on readability when extreme)
  const title = getTitle($);
  const density = keywordDensity(mainText, title);
  const stuffed = density.filter((d) => d.density > 3.5);
  if (stuffed.length > 0 && checks[0]) {
    checks[0].evidence = [
      ...(checks[0].evidence || []),
      `Possible keyword stuffing: ${stuffed.map((s) => `"${s.term}" ${s.density}%`).join("; ")}`,
    ];
    if (checks[0].status === "pass") {
      checks[0].status = "warn";
      checks[0].score = 3;
      checks[0].message += " — keyword density unusually high";
    }
  }

  // #61 Boilerplate ratio
  const ratio = totalWords > 0 ? mainWords / totalWords : 0;
  const pct = Math.round(ratio * 100);
  if (pct >= 50) {
    checks.push(
      makeResult(61, "pass", 5, 5, `Main content ratio healthy (~${pct}% of page text)`, {
        scope: "page",
        affectedUrls: [url],
        measuredValue: pct,
        measuredUnit: "%",
        evidence: [`Main words: ${mainWords}`, `Approx total: ${totalWords}`],
        confidence: "medium",
      })
    );
  } else if (pct >= 30) {
    checks.push(
      makeResult(61, "warn", 3, 5, `Main content only ~${pct}% — high boilerplate/chrome ratio`, {
        scope: "page",
        affectedUrls: [url],
        measuredValue: pct,
        measuredUnit: "%",
        recommendation: "Reduce repeated nav/footer text weight; expand unique main content.",
        confidence: "medium",
      })
    );
  } else {
    checks.push(
      makeResult(61, "fail", 1, 5, `Boilerplate-heavy page (~${pct}% main content)`, {
        scope: "page",
        affectedUrls: [url],
        measuredValue: pct,
        measuredUnit: "%",
        recommendation: "Increase unique body content; slim template chrome that dilutes the main topic.",
        isGenuineSeoIssue: true,
        confidence: "medium",
      })
    );
  }

  // #62 AI filler
  const filler = detectAiFiller(page);
  if (filler.count === 0) {
    checks.push(
      makeResult(62, "pass", 5, 5, "No common AI-filler phrase patterns detected", {
        scope: "page",
        affectedUrls: [url],
        confidence: "medium",
        evidence: ["Heuristic scan for scaled LLM stock phrases"],
      })
    );
  } else if (filler.count <= 2) {
    checks.push(
      makeResult(62, "warn", 3, 5, `Possible AI-filler phrases (${filler.count}): "${filler.samples[0]}"`, {
        scope: "page",
        affectedUrls: [url],
        evidence: filler.samples,
        recommendation: "Replace generic LLM stock phrases with specific facts, examples, and first-hand detail.",
        confidence: "low",
      })
    );
  } else {
    checks.push(
      makeResult(62, "fail", 1, 5, `Multiple AI-filler patterns (${filler.count}) — scaled content risk`, {
        scope: "page",
        affectedUrls: [url],
        evidence: filler.samples,
        recommendation:
          "Rewrite with original insights, specific data, and human editorial voice. Google targets scaled unoriginal content.",
        isGenuineSeoIssue: true,
        confidence: "low",
      })
    );
  }

  return checks;
}
