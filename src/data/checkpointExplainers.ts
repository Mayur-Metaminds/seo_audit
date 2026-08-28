import type { CheckStatus, Priority } from "@/types/audit.types";

export type SeoImpactLevel = "critical" | "high" | "medium" | "low" | "informational";
export type FindingConfidence = "measured" | "high" | "medium" | "low";

export interface CheckpointExplainer {
  whyItMatters: string;
  seoImpact: SeoImpactLevel;
  rankingEffect: string;
  howToVerify: string;
  commonFalsePositives?: string;
}

/** Deep explanations used by SolutionModal — grounded in how Google actually treats each signal. */
export const CHECKPOINT_EXPLAINERS: Record<number, CheckpointExplainer> = {
  4: {
    whyItMatters:
      "Canonical tags tell search engines which URL is the preferred version when similar/duplicate pages exist. Without a self-referencing canonical, signals can split across variants (params, trailing slash, HTTP/HTTPS).",
    seoImpact: "high",
    rankingEffect: "Indirect — prevents dilution of ranking signals; does not boost rankings by itself.",
    howToVerify: "View page source → confirm a single <link rel=\"canonical\" href=\"…\"> matching the preferred absolute URL.",
  },
  9: {
    whyItMatters:
      "The <title> is a primary on-page relevance signal and the default blue link text in SERPs. Missing or duplicate titles hurt click-through and topical clarity.",
    seoImpact: "critical",
    rankingEffect: "Direct relevance + CTR impact. Unique, descriptive titles are foundational SEO.",
    howToVerify: "View source <title>, or Google: cache:URL / SERP snippet for the page.",
  },
  10: {
    whyItMatters:
      "Meta descriptions do not directly rank pages, but they strongly influence CTR when Google uses them in snippets.",
    seoImpact: "medium",
    rankingEffect: "Indirect via CTR. Missing descriptions often yield poorer auto-generated snippets.",
    howToVerify: "View source meta[name=description]; compare with live SERP snippet.",
  },
  11: {
    whyItMatters:
      "A single clear H1 establishes the page’s primary topic for users and crawlers. Multiple H1s dilute outline clarity; a missing H1 (or only a styled <div> title) weakens semantic structure. Screen-reader-only H1s are better than none, but the visible title should preferably be the real H1.",
    seoImpact: "high",
    rankingEffect:
      "Genuine on-page SEO signal for topical clarity and accessibility. Not a magic ranking boost, but multiple/missing H1s are real structural issues Google and a11y tools flag.",
    howToVerify:
      "DevTools → search for h1. Count non-empty H1s. Confirm the largest visible heading is an H1, not a <div>. Re-check after disabling CSS to see sr-only text.",
    commonFalsePositives:
      "CMS blocks that render section titles as H1; SPA pages where H1 appears only after hydration (we use headless render to avoid that false miss).",
  },
  12: {
    whyItMatters:
      "Logical heading order (H1→H2→H3) helps crawlers and assistive tech understand content hierarchy. Skipping levels is usually an accessibility/structure issue more than a hard ranking penalty.",
    seoImpact: "medium",
    rankingEffect: "Mostly structural/a11y; mild SEO clarity benefit when fixed.",
    howToVerify: "Outline headings in document order; ensure no H1→H4 jumps without H2/H3.",
  },
  15: {
    whyItMatters:
      "Alt text describes images for accessibility and image search. Missing alt is a genuine a11y + image-SEO gap.",
    seoImpact: "medium",
    rankingEffect: "Direct for Google Images; indirect for page quality/a11y.",
    howToVerify: "Inspect <img> elements; decorative images may use alt=\"\".",
  },
  16: {
    whyItMatters:
      "JSON-LD helps eligible rich results (FAQ, Article, Product, Breadcrumb). It is not a direct ranking factor but can improve SERP presentation and CTR.",
    seoImpact: "medium",
    rankingEffect: "Indirect via rich results eligibility — not a ranking boost by itself.",
    howToVerify: "Google Rich Results Test / Schema Markup Validator on the live URL.",
  },
  21: {
    whyItMatters:
      "Core Web Vitals (LCP, INP, CLS) are Google ranking signals for page experience. Field (CrUX) data is what rankings use when available; lab (Lighthouse) diagnoses how to improve.",
    seoImpact: "critical",
    rankingEffect: "Direct page-experience ranking signal when CrUX data exists for the URL/origin.",
    howToVerify: "PageSpeed Insights → Field Data (CrUX) + Lab. Search Console → Core Web Vitals report.",
  },
  22: {
    whyItMatters:
      "CSR-only pages hide H1/main copy until JavaScript runs. Google can render JS, but indexing is slower/less reliable; most AI crawlers do not execute JS at all.",
    seoImpact: "critical",
    rankingEffect: "CSR-only content can be delayed or missed; SSR/SSG is the reliable pattern for SEO-critical text and AI citability.",
    howToVerify: "Compare View Source (raw HTML) vs headless Chromium DOM for H1/main word counts. Look for empty #root/#__next shells.",
  },
  27: {
    whyItMatters:
      "TTFB is a server-responsiveness foundation. Slow TTFB delays every subsequent paint metric (FCP/LCP).",
    seoImpact: "high",
    rankingEffect: "Indirect via LCP/FCP; poor TTFB rarely ranks well on competitive queries.",
    howToVerify: "PSI lab server-response-time audit; CDN/server logs; WebPageTest first byte.",
  },
  28: {
    whyItMatters: "FCP measures when users first see content. Slow FCP correlates with poor perceived performance and weak LCP.",
    seoImpact: "high",
    rankingEffect: "Indirect (lab diagnostic). Field CWV uses LCP/INP/CLS primarily.",
    howToVerify: "Lighthouse/PSI lab FCP; reduce render-blocking CSS/JS.",
  },
  29: {
    whyItMatters:
      "LCP is a Core Web Vital — the render time of the largest above-the-fold content. Slow LCP directly affects page experience rankings.",
    seoImpact: "critical",
    rankingEffect: "Direct CWV ranking signal (field data preferred).",
    howToVerify: "PSI Field LCP + Lab LCP element; preload hero image; avoid lazy-loading LCP media.",
  },
  30: {
    whyItMatters:
      "INP measures responsiveness to user input. It replaced FID as a Core Web Vital and affects page experience.",
    seoImpact: "critical",
    rankingEffect: "Direct CWV ranking signal (primarily field/CrUX).",
    howToVerify: "PSI Field INP; Chrome Performance panel long tasks; reduce heavy main-thread JS.",
  },
  31: {
    whyItMatters:
      "CLS measures visual stability. Unexpected shifts frustrate users and are a Core Web Vital ranking input.",
    seoImpact: "critical",
    rankingEffect: "Direct CWV ranking signal.",
    howToVerify: "PSI Field/Lab CLS; set width/height or aspect-ratio on images/embeds; reserve ad slots.",
  },
  32: {
    whyItMatters:
      "TBT approximates main-thread blocking in lab conditions and correlates with INP risk. It is a Lighthouse lab metric, not a field CWV.",
    seoImpact: "high",
    rankingEffect: "Indirect diagnostic for INP; not used directly as a ranking metric.",
    howToVerify: "Lighthouse TBT; code-split; defer third-party scripts.",
  },
  33: {
    whyItMatters:
      "Speed Index estimates how quickly above-the-fold content visually populates. Lab-only diagnostic.",
    seoImpact: "medium",
    rankingEffect: "Indirect; not a direct ranking factor.",
    howToVerify: "Lighthouse Speed Index; critical CSS; prioritize above-the-fold assets.",
  },
  44: {
    whyItMatters:
      "Security headers protect users and trust. HTTPS/HSTS matter for SEO; CSP/XFO are primarily security, with indirect trust benefits.",
    seoImpact: "medium",
    rankingEffect: "HTTPS is required for modern SEO; most other headers are security best practice.",
    howToVerify: "securityheaders.com or response header inspection.",
  },
  56: {
    whyItMatters:
      "AI Overviews and answer engines cite self-contained passages (~134–167 words) with specific facts. Vague walls of text rarely get selected.",
    seoImpact: "high",
    rankingEffect: "Indirect via AI citation selection — not a classic ranking factor, but drives AI-referred traffic.",
    howToVerify: "Read key sections aloud: can each stand alone as an answer with a stat or definition?",
  },
  57: {
    whyItMatters:
      "GPTBot, ClaudeBot, PerplexityBot and peers discover content for AI search. Blocking them removes you from those surfaces.",
    seoImpact: "high",
    rankingEffect: "Does not affect classic Google ranking; directly affects AI search visibility.",
    howToVerify: "Inspect robots.txt User-agent blocks for GPTBot / ClaudeBot / PerplexityBot / OAI-SearchBot.",
  },
  58: {
    whyItMatters:
      "Deprecated schema types (e.g. HowTo rich results retired) waste effort and can confuse parsers without producing rich results.",
    seoImpact: "medium",
    rankingEffect: "Indirect — invalid/retired types rarely help and may be ignored.",
    howToVerify: "Rich Results Test + compare @type against Google's current rich-result gallery.",
  },
  59: {
    whyItMatters:
      "Rich results require required properties per type. Incomplete Product/Article/LocalBusiness markup fails eligibility.",
    seoImpact: "high",
    rankingEffect: "Indirect via rich-result eligibility and CTR — not a direct ranking boost.",
    howToVerify: "Google Rich Results Test / Schema Markup Validator.",
  },
  60: {
    whyItMatters:
      "Readable prose improves UX and makes passages easier for AI systems to extract as answers.",
    seoImpact: "medium",
    rankingEffect: "Indirect quality/UX signal; not a direct ranking formula input.",
    howToVerify: "Flesch-Kincaid ease ≥60 for general audiences; shorten sentences if lower.",
  },
  62: {
    whyItMatters:
      "Google's scaled unoriginal content systems target generic AI filler. Stock LLM phrases are a quality risk signal.",
    seoImpact: "high",
    rankingEffect: "Can contribute to helpful-content / spam classifications when patterns are sitewide.",
    howToVerify: "Editorial review for generic phrases; replace with original data and experience.",
  },
  64: {
    whyItMatters:
      "AI citation studies show content updated within ~3 months is far more likely to be cited than stale pages.",
    seoImpact: "high",
    rankingEffect: "Indirect for AI surfaces; freshness also helps classic news/query-sensitive rankings.",
    howToVerify: "Check dateModified in JSON-LD and visible <time> stamps.",
  },
  67: {
    whyItMatters:
      "Inconsistent NAP across site/schema/GBP confuses local ranking systems and citation matching.",
    seoImpact: "critical",
    rankingEffect: "Direct local-pack relevance signal when NAP matches trusted citations.",
    howToVerify: "Compare visible phone/address to LocalBusiness schema and GBP.",
  },
  71: {
    whyItMatters:
      "Non-reciprocal hreflang causes Google to ignore annotations, leaving the wrong locale in SERPs.",
    seoImpact: "critical",
    rankingEffect: "Direct international targeting — broken hreflang is ignored.",
    howToVerify: "Crawl all alternates; each page must list all variants including itself + x-default.",
  },
  74: {
    whyItMatters:
      "CrUX field CWV is what Google uses for page-experience ranking when enough traffic exists. Lab data diagnoses; field data decides.",
    seoImpact: "critical",
    rankingEffect: "Direct page-experience input when CrUX data is present.",
    howToVerify: "PSI Field Data section; Search Console Core Web Vitals report.",
  },
  77: {
    whyItMatters:
      "Google's site reputation abuse policy targets third-party/parasite content that hijacks a host domain's trust.",
    seoImpact: "critical",
    rankingEffect: "Can trigger manual or automated actions removing ranking benefit.",
    howToVerify: "Review thin commercial clusters, topical inconsistency, and domain history on acquisitions.",
  },
  80: {
    whyItMatters:
      "SEO drift detection catches unintended regressions in titles, canonicals, robots, schema, and CWV after deploys.",
    seoImpact: "high",
    rankingEffect: "Indirect — prevents self-inflicted ranking losses from shipping bugs.",
    howToVerify: "Compare baseline snapshots via /api/drift before and after releases.",
  },
  81: {
    whyItMatters:
      "Common Crawl presence indicates the domain is part of the public web graph used by many research and AI systems.",
    seoImpact: "medium",
    rankingEffect: "Indirect authority/discoverability signal — not a Google ranking factor by itself.",
    howToVerify: "Query index.commoncrawl.org CDX for domain/* hits.",
  },
  82: {
    whyItMatters:
      "Brand mentions and entity pages (Wikipedia/Wikidata) correlate strongly with AI citation visibility.",
    seoImpact: "high",
    rankingEffect: "Indirect for classic SEO; stronger correlation for AI Overview / ChatGPT citations.",
    howToVerify: "Wikipedia/Wikidata search for brand; Organization schema sameAs links.",
  },
  83: {
    whyItMatters:
      "Wayback history reveals domain age and topical consistency — useful for expired-domain / parasite risk.",
    seoImpact: "medium",
    rankingEffect: "Indirect trust/heritage context; sudden topical pivots on aged domains are a risk flag.",
    howToVerify: "web.archive.org CDX first/last snapshots for the domain.",
  },
  84: {
    whyItMatters:
      "IndexNow notifies Bing/Yandex (and peers) of URL changes quickly. Google does not use IndexNow.",
    seoImpact: "low",
    rankingEffect: "Faster discovery on participating engines only — not a Google ranking lever.",
    howToVerify: "Confirm /<key>.txt returns the key; optional POST to api.indexnow.org.",
  },
  85: {
    whyItMatters:
      "Desktop/mobile screenshots provide visual proof of above-the-fold UX issues (interstitials, layout).",
    seoImpact: "low",
    rankingEffect: "Evidence aid for page-experience debugging — not a direct ranking metric.",
    howToVerify: "Inspect .data/screenshots captures from the audit run.",
  },
  86: {
    whyItMatters:
      "AI Overviews extract answers from well-structured pages: clean headings, short paragraphs, lists, and FAQ blocks.",
    seoImpact: "high",
    rankingEffect: "Indirect via AI citation selection and extractability — not a classic ranking factor alone.",
    howToVerify: "Outline H1→H2→H3; check paragraph length, lists/tables, and FAQ section presence.",
  },
  87: {
    whyItMatters:
      "About 44% of AI citations come from the first 30% of a page. Buried answers get skipped.",
    seoImpact: "high",
    rankingEffect: "Strongly affects AI Overview / answer-engine citation likelihood.",
    howToVerify: "Read the first 40–60 words after the H1 — is there a complete, quotable answer?",
  },
  88: {
    whyItMatters:
      "Multimodal pages are selected more often by AI systems; many AI crawlers do not run JavaScript.",
    seoImpact: "high",
    rankingEffect: "Indirect for classic SEO; material for AI visibility when answers are SSR'd with supporting media.",
    howToVerify: "View source for answer text; confirm images/tables/video near key sections.",
  },
  89: {
    whyItMatters:
      "Title, meta description, and canonical in client-only head updates may never be seen by crawlers that skip or defer JS.",
    seoImpact: "critical",
    rankingEffect: "Direct impact on snippets, canonical consolidation, and discovery when head tags are CSR-only.",
    howToVerify: "View Source — confirm <title>, meta description, and rel=canonical exist before any JS runs.",
  },
  90: {
    whyItMatters:
      "JSON-LD injected only after hydration is invisible to many AI crawlers and can fail Rich Results checks that read the first HTML.",
    seoImpact: "high",
    rankingEffect: "Indirect via rich results / AI extractability — schema must be in the initial HTML.",
    howToVerify: "View Source for application/ld+json; compare to post-JS DOM.",
  },
};

export function getExplainer(checkpointId: number): CheckpointExplainer | undefined {
  return CHECKPOINT_EXPLAINERS[checkpointId];
}

export function enrichWithExplainer(
  checkpointId: number,
  status: CheckStatus,
  partial: {
    whyItMatters?: string;
    seoImpact?: SeoImpactLevel;
    howToVerify?: string;
    confidence?: FindingConfidence;
    rankingEffect?: string;
  } = {}
) {
  const explainer = getExplainer(checkpointId);
  const isFail = status === "fail" || status === "warn";
  return {
    whyItMatters: partial.whyItMatters || explainer?.whyItMatters,
    seoImpact: partial.seoImpact || explainer?.seoImpact || ("medium" as SeoImpactLevel),
    howToVerify: partial.howToVerify || explainer?.howToVerify,
    rankingEffect: partial.rankingEffect || explainer?.rankingEffect,
    confidence: partial.confidence || ("medium" as FindingConfidence),
    isGenuineSeoIssue: isFail ? true : false,
  };
}

export function priorityToImpact(priority: Priority): SeoImpactLevel {
  if (priority === "critical") return "critical";
  if (priority === "high") return "high";
  if (priority === "medium") return "medium";
  return "low";
}
