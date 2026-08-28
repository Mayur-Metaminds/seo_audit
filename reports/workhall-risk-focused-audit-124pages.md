# SEO Audit Report :- Risk-Focused View

**URL:** https://www.workhall.com/  
**Domain:** workhall.com  
**Date:** 27 August 2026  
**Audit:** Metaminds SEO Check (55 checkpoints) :- *critical gaps & performance scope only*  

---

## Executive Summary

**Overall Score:** **76 / 230 (33%)** :- **Critical**

| Metric | Count |
|--------|------:|
| Warnings | 29 |
| Failed | 21 |
| Manual Review | 0 |
| Pages Audited | 124 |
| Total Pages Found | 125 |

### Scope of this report

| Included |  |
|----------|-------------------------|
| Crawlability & indexation gaps |  |
| Page speed & Core Web Vitals |  |
| CSR / SSR & AI crawlability (123 pages) |  |
| Content, E-E-A-T & AEO/GEO weaknesses |  |

**Scoring basis:** 76 points earned / 230 applicable points in scope = **33%**

---

## Priority Findings

1. **#22 CSR vs SSR** :- Critical content relies on client JavaScript across **123 pages** (CSR SPA).
2. **#29 LCP** :- **17,173ms** (lab) on homepage; poor on **30 sampled pages** (target ≤2.5s).
3. **#32 TBT** :- **2,311ms** (lab); poor on **29 pages** (target ≤200ms).
4. **#33 Speed Index** :- **10,253ms** (lab); poor on **27 pages** (target ≤3.4s).
5. **#21 Core Web Vitals** :- Need work (1 poor, 1 needs improvement) on **30 pages**.
6. **#2 XML Sitemap** :- Not found (HTTP 404); crawl fell back to link-graph discovery of **125 URLs**.
7. **#11 H1 tags** :- **43 pages** with issues (multiple H1, empty H1, or missing H1).
8. **#88 AEO/GEO multimodal + SSR** :- Main content client-rendered on **123 pages**; AI crawlers may miss answers.
9. **#56 AI citability** :- Weak citability (score 18/100) on **69 pages**.
10. **#6 Broken links** :- **3 pages** with 404s (`/blog/contact`, `/products`) and broken internal links.
11. **#15 Image alt text** :- **38/86 images** missing alt on **41 pages**.
12. **#60 Readability** :- Hard-to-read content (FK ease as low as 0) on **72 pages**.

---

## Category Breakdown 

| Category | Score | Max | % |
|----------|------:|----:|--:|
| Crawlability & Indexation  | 11 | 30 | 37% |
| On-Page Technical Signals  | 27 | 90 | 30% |
| Technical Architecture  | 8 | 25 | 32% |
| Page Speed Metrics  | 11 | 40 | 28% |
| E-E-A-T & Content Signals  | 19 | 45 | 42% |
| **Total (risk scope)** | **76** | **230** | **33%** |

---

## Detailed Findings

### Crawlability & Indexation

#### ⚠️ #1: robots.txt :- syntax, disallow rules, sitemap pointer

- **Status:** WARN  
- **Score:** 3 / 5  
- **Finding:** robots.txt missing Sitemap directive.  
- **Recommendation:** Add `Sitemap: https://www.workhall.com/sitemap.xml` to robots.txt.

#### ❌ #2: XML Sitemap :- present, accurate, submitted

- **Status:** FAIL  
- **Score:** 0 / 5  
- **Finding:** XML sitemap not found :- falling back to link-graph crawl of all reachable pages.  
- **Recommendation:** Publish `/sitemap.xml` and reference it in `robots.txt`. Until fixed, search engines cannot rely on a canonical URL list.  
- **Evidence:** Invalid or missing sitemap at `https://www.workhall.com/sitemap.xml` (HTTP 404); Discovered via links: 125 URL(s); Audited: 124 page(s)

#### ⚠️ #4: Canonical tags :- self-referencing, no conflicts

- **Status:** WARN  
- **Score:** 2 / 5  
- **Finding:** Canonical points to a different URL (2 pages).  
- **Affected URLs:** `/blog/contact`, `/products`

#### ❌ #6: 4xx / 5xx errors :- zero broken internal links

- **Status:** FAIL  
- **Score:** 0 / 5  
- **Finding:** 3 pages with issues: 2× HTTP 404; 1× 2 broken internal links found.  
- **Affected URLs:** `https://www.workhall.com/blog/contact`, `https://www.workhall.com/products`

#### ⚠️ #8: Hreflang implementation

- **Status:** WARN  
- **Score:** 3 / 5  
- **Finding:** Hreflang present but missing `x-default` (122 pages).

#### ⚠️ #71: Hreflang reciprocal :- cross-page return tags

- **Status:** WARN  
- **Score:** 3 / 5  
- **Finding:** Hreflang present on 122 pages but `x-default` missing on all 122.  
- **Recommendation:** Add `hreflang="x-default"` pointing to the global/fallback URL.

---

### Technical Architecture

#### ❌ #21: Core Web Vitals :- LCP, INP, CLS

- **Status:** FAIL  
- **Score:** 2 / 10  
- **Finding:** Core Web Vitals need work (1 poor, 1 needs improvement) on 30 pages.  
- **Evidence:** LCP 17,173ms · CLS 0.180; Performance score 33/100 (homepage sample)

#### ❌ #22: CSR vs SSR :- critical content in initial HTML

- **Status:** FAIL  
- **Score:** 0 / 5  
- **Finding:** CSR-heavy page :- critical content relies on client JavaScript (CSR SPA) on **123 pages**.  
- **Recommendation:** Move H1, primary copy, and key links into initial HTML via SSR, SSG, or prerender.  
- **Evidence:** Words raw/rendered: 10/1,033 (ratio 1%); Framework: React/Next.js

#### ⚠️ #25: AMP / PWA signals

- **Status:** WARN  
- **Score:** 3 / 5  
- **Finding:** PWA detected :- verify content parity with canonical pages.

#### ⚠️ #80: SEO drift baseline :- change monitoring ready

- **Status:** WARN  
- **Score:** 3 / 5  
- **Finding:** SEO drift detected: 3 change(s) (content hash, LCP drift >500ms, CLS drift >0.05).

---

### Page Speed Metrics 

| Check | Status | Score | Finding |
|-------|--------|------:|---------|
| #27 TTFB | ❌ | 0/5 | **7,578ms** on `/contact`; 6,850ms on `/functions` (target ≤600ms) |
| #29 LCP | ❌ | 0/5 | **17,173ms** (lab) on 30 pages |
| #30 INP | ⚠️ | 2.8/5 | INP proxy elevated via script count (29) on 76 pages |
| #31 CLS | ⚠️ | 2.2/5 | CLS 0.180 (lab); 94 pages with images missing dimensions |
| #32 TBT | ❌ | 0/5 | **2,311ms** (lab) on 29 pages |
| #33 Speed Index | ❌ | 0/5 | **10,253ms** (lab) on 27 pages |
| #74 CrUX field data | ⚠️ | 3/5 | No CrUX field data :- lab-only CWV on 30 pages |
| #76 Speculation Rules | ⚠️ | 3/5 | No Speculation Rules; bfcache may be blocked on 124 pages |


**Category total:** 11 / 40 (28%)

---

### On-Page Technical Signals

#### ⚠️ #9: Title tags :- unique, 50–60 chars

- **Status:** WARN · **Score:** 2.5 / 5  
- **Finding:** 20 pages: 11× too short; 9× too long.

#### ⚠️ #10: Meta descriptions :- unique, 120–155 chars

- **Status:** WARN · **Score:** 2 / 5  
- **Finding:** Meta description too short on 9 pages.

#### ❌ #11: H1 tags :- exactly one per page

- **Status:** FAIL · **Score:** 0 / 5  
- **Finding:** 43 pages with issues: 22× multiple H1; 4× empty H1; 17× missing H1.

#### ⚠️ #12: Heading hierarchy (H2–H6)

- **Status:** WARN · **Score:** 2.8 / 5  
- **Finding:** 93 pages: hierarchy skips or no heading structure.

#### ⚠️ #13: Keyword prominence & content signals

- **Status:** WARN · **Score:** 2.1 / 5  
- **Finding:** 60 pages: 52× thin content (as few as 5 words in main area).

#### ⚠️ #14: Internal linking :- 3–5 contextual links

- **Status:** WARN · **Score:** 2 / 5  
- **Finding:** Only 2 internal links in body on 47 pages.

#### ❌ #15: Image alt text :- descriptive

- **Status:** FAIL · **Score:** 1 / 5  
- **Finding:** 38/86 images missing alt attribute (41 pages).

#### ❌ #16: Schema markup :- JSON-LD validated

- **Status:** FAIL · **Score:** 0 / 5  
- **Finding:** No JSON-LD on 2 pages (`/blog/contact`, `/products`).

#### ❌ #17: Duplicate content signals

- **Status:** FAIL · **Score:** 1 / 5  
- **Finding:** 5 duplicate titles, 5 duplicate meta descriptions.

#### ⚠️ #18: URL structure :- lowercase, hyphens

- **Status:** WARN · **Score:** 3 / 5  
- **Finding:** 3 pages with long slugs or uppercase characters.

#### ❌ #56: AI Search citability :- self-contained answer blocks

- **Status:** FAIL · **Score:** 1 / 5  
- **Finding:** Weak AI citability (score 18/100) on 69 pages.

#### ⚠️ #65: Question-based headings :- AI query patterns

- **Status:** WARN · **Score:** 2.4 / 5  
- **Finding:** 29 pages missing or weak question-based H2/H3 headings.

#### ❌ #68: Local schema subtype

- **Status:** FAIL · **Score:** 1 / 5  
- **Finding:** Missing LocalBusiness schema (suggested: Attorney).

#### ❌ #69: Product schema :- required merchant properties

- **Status:** FAIL · **Score:** 0 / 5  
- **Finding:** Product JSON-LD missing on 5 product pages.

#### ⚠️ #72: Review schema :- aggregateRating

- **Status:** WARN · **Score:** 3 / 5  
- **Finding:** No AggregateRating / Review schema.

#### ❌ #86: AEO/GEO content structure

- **Status:** FAIL · **Score:** 1 / 5  
- **Finding:** AEO/GEO structure weak (score 43/100) on 19 pages.

#### ❌ #87: AEO/GEO answer-first :- citable lead

- **Status:** FAIL · **Score:** 1 / 5  
- **Finding:** No answer-first pattern (score 10/100) on 38 pages.

#### ❌ #88: AEO/GEO multimodal + SSR :- crawlable HTML

- **Status:** FAIL · **Score:** 1 / 5  
- **Finding:** Main content mostly client-rendered on **123 pages** :- AI crawlers that skip JS may miss answers.


**Category total:** 27 / 90 (30%)

---

### E-E-A-T & Content Signals 

#### ⚠️ #50: Author & About pages

- **Status:** WARN · **Score:** 2 / 5  
- **Finding:** No About/team page detected.

#### ⚠️ #51: Content freshness signals

- **Status:** WARN · **Score:** 2 / 5  
- **Finding:** No content freshness signals detected.

#### ⚠️ #53: Breadcrumb navigation

- **Status:** WARN · **Score:** 2 / 5  
- **Finding:** No breadcrumb navigation on deep pages (103 pages).

#### ⚠️ #55: Core vitals UX signals

- **Status:** WARN · **Score:** 3 / 5  
- **Finding:** Basic UX/accessibility signals missing (e.g. no `<nav>`).

#### ❌ #60: Content readability :- Flesch-Kincaid ≥60

- **Status:** FAIL · **Score:** 1 / 5  
- **Finding:** 72 pages with hard-to-read content (FK ease as low as 0).

#### ⚠️ #62: AI content quality :- no scaled filler patterns

- **Status:** WARN · **Score:** 3 / 5  
- **Finding:** 39 pages with possible AI-filler phrases ("Game-Changer", "revolutionize", etc.).

#### ⚠️ #64: Content recency :- dateModified within 6 months

- **Status:** WARN · **Score:** 2 / 5  
- **Finding:** No dateModified / publication date signals on 76 pages.

#### ❌ #78: SXO page-type fit :- intent, persona, CTA alignment

- **Status:** FAIL · **Score:** 1 / 5  
- **Finding:** 19 pages with SXO mismatch (thin articles, product pages without purchase cues).

#### ⚠️ #81: Common Crawl presence

- **Status:** WARN · **Score:** 3 / 5  
- **Finding:** Sparse Common Crawl presence (6 hits) :- limited historical link footprint.


**Category total:** 19 / 45 (42%)

---

## Site-Wide Issue Summary

| Issue | Pages affected |
|-------|---------------:|
| CSR / client-rendered main content (#22, #88) | 123 |
| Hreflang missing `x-default` (#8, #71) | 122 |
| No dateModified signals (#64) | 76 |
| Hard-to-read content (#60) | 72 |
| Weak AI citability (#56) | 69 |
| Thin main content (#13) | 60 |
| Heading hierarchy problems (#12) | 93 |
| H1 tag issues (#11) | 43 |
| Missing image alt text (#15) | 41 |
| No answer-first pattern (#87) | 38 |
| Poor LCP / CWV (#21, #29) | 30 |
| High TBT (#32) | 29 |
| Poor Speed Index (#33) | 27 |

---

## Highest-Risk URLs (sample)

| URL | HTTP | Critical issues |
|-----|-----:|-----------------|
| `/` | 200 | CSR, LCP 17.2s, TBT 2.3s, weak AI citability |
| `/blog/contact` | **404** | Broken page, no schema, canonical conflict |
| `/products` | **404** | Broken page, no schema, canonical conflict |
| `/contact` | 200 | TTFB 7.6s |
| `/functions` | 200 | TTFB 6.9s |
| `/news-and-media/*` (17 articles) | 200 | Missing H1, thin CSR shell (~1 word in HTML) |
| `/products/*` (5 pages) | 200 | Missing Product schema, SXO mismatch |
| `/use-cases/*` (20+ pages) | 200 | Thin CSR content (4–10 words in HTML) |

---
