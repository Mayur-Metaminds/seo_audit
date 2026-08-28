/**
 * SXO — Search Experience Optimisation: page-type taxonomy & mismatch detection.
 */

import type { CheckResult, CrawledPage } from "@/types/audit.types";
import { getH1s, getTitle, getWordCount, parseHtml, collectJsonLdTypes, resolvePageJsonLd, hasMainContent } from "@/lib/utils/html";
import { makeResult } from "./makeResult";

export type PageType =
  | "homepage"
  | "product"
  | "category"
  | "article"
  | "landing"
  | "local"
  | "docs"
  | "contact"
  | "other";

export function detectPageType(page: CrawledPage): { type: PageType; confidence: number; signals: string[] } {
  const $ = parseHtml(page.html);
  const path = (() => {
    try {
      return new URL(page.finalUrl).pathname;
    } catch {
      return "/";
    }
  })();
  const title = getTitle($);
  const types = collectJsonLdTypes(resolvePageJsonLd(page)).join(" ");
  const signals: string[] = [];
  const scores: Partial<Record<PageType, number>> = {};

  const bump = (t: PageType, n: number, signal: string) => {
    scores[t] = (scores[t] || 0) + n;
    signals.push(signal);
  };

  if (path === "/" || path === "") bump("homepage", 5, "root path");
  if (/Product|Offer/.test(types) || /\/product|\/p\//i.test(path)) bump("product", 4, "product signals");
  if (/Article|BlogPosting|NewsArticle/.test(types) || /\/blog|\/article|\/news|\/post/i.test(path)) bump("article", 4, "article signals");
  if (/\/category|\/collections|\/shop/i.test(path)) bump("category", 3, "category path");
  if (/LocalBusiness|Restaurant|Dentist/.test(types) || /\/location|\/contact/i.test(path)) bump("local", 3, "local signals");
  if (/\/docs|\/documentation|\/api|\/guide/i.test(path)) bump("docs", 4, "docs path");
  if (/\/contact|\/get-in-touch/i.test(path) || /contact us/i.test(title)) bump("contact", 3, "contact");
  if (/\/lp\/|\/landing|utm_/i.test(page.finalUrl) || /sign up|get started|book a demo/i.test(title)) bump("landing", 3, "landing CTA");

  const wordCount = getWordCount($);
  if (wordCount < 100 && (scores.landing || 0) < 3) bump("landing", 1, "thin page");

  let best: PageType = "other";
  let bestScore = 0;
  for (const [t, s] of Object.entries(scores) as [PageType, number][]) {
    if (s > bestScore) {
      best = t;
      bestScore = s;
    }
  }
  return { type: bestScore > 0 ? best : "other", confidence: Math.min(1, bestScore / 5), signals: signals.slice(0, 6) };
}

function expectedPersona(type: PageType): string {
  switch (type) {
    case "product":
      return "Shopper comparing features, price, reviews before purchase";
    case "article":
      return "Researcher seeking a clear answer or how-to";
    case "local":
      return "Nearby customer validating hours, NAP, and trust";
    case "docs":
      return "Implementer needing accurate steps and API detail";
    case "landing":
      return "High-intent prospect evaluating offer + CTA";
    case "homepage":
      return "First-time visitor understanding what you do";
    case "category":
      return "Browser narrowing options in a catalog";
    case "contact":
      return "User ready to reach out — needs frictionless contact paths";
    default:
      return "General searcher matching the query intent";
  }
}

export function auditSxoPage(page: CrawledPage): CheckResult[] {
  const url = page.finalUrl;
  const $ = parseHtml(page.html);
  const detected = detectPageType(page);
  const h1s = getH1s($);
  const title = getTitle($);
  const wordCount = getWordCount($);
  const hasMain = hasMainContent($);
  const hasCta = /button|btn|sign up|get started|buy|add to cart|contact|book|subscribe/i.test($.html());

  const mismatches: string[] = [];

  if (detected.type === "article" && wordCount < 300) {
    mismatches.push("Article-type page is thin (<300 words)");
  }
  if (detected.type === "product" && !/price|cart|buy|\$|€|£/i.test($.text())) {
    mismatches.push("Product-type page lacks clear price/purchase cues");
  }
  if (detected.type === "landing" && !hasCta) {
    mismatches.push("Landing-type page lacks a clear CTA");
  }
  if (detected.type === "homepage" && h1s.length === 0) {
    mismatches.push("Homepage missing H1 value proposition");
  }
  if (!hasMain) {
    mismatches.push("No semantic <main>/article landmark");
  }
  // Title vs H1 topical drift
  if (h1s[0] && title) {
    const tWords = new Set(title.toLowerCase().split(/\W+/).filter((w) => w.length > 3));
    const hWords = h1s[0].toLowerCase().split(/\W+/).filter((w) => w.length > 3);
    const overlap = hWords.filter((w) => tWords.has(w)).length;
    if (hWords.length >= 2 && overlap === 0) {
      mismatches.push("Title and H1 share no meaningful terms (possible intent mismatch)");
    }
  }

  if (mismatches.length === 0) {
    return [
      makeResult(
        78,
        "pass",
        5,
        5,
        `SXO page-type fit OK (${detected.type}) — persona: ${expectedPersona(detected.type).slice(0, 60)}…`,
        {
          scope: "page",
          affectedUrls: [url],
          evidence: [
            `Detected type: ${detected.type} (confidence ${Math.round(detected.confidence * 100)}%)`,
            ...detected.signals,
            `Persona: ${expectedPersona(detected.type)}`,
          ],
          confidence: "medium",
        }
      ),
    ];
  }

  return [
    makeResult(
      78,
      mismatches.length >= 2 ? "fail" : "warn",
      mismatches.length >= 2 ? 1 : 3,
      5,
      `SXO mismatch on ${detected.type} page: ${mismatches[0]}`,
      {
        scope: "page",
        affectedUrls: [url],
        evidence: mismatches,
        recommendation: `Align layout, copy, and CTAs with the "${detected.type}" intent. Target persona: ${expectedPersona(detected.type)}.`,
        isGenuineSeoIssue: mismatches.length >= 2,
        confidence: "medium",
      }
    ),
  ];
}
