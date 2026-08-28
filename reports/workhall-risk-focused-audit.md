# SEO Audit Report — Risk-Focused View

**URL:** https://www.workhall.com/  
**Domain:** workhall.com  
**Date:** 27 August 2026  
**Audit:** Metaminds SEO Check — *critical gaps & performance scope only*  
**Note:** This report excludes **Security & Server Hygiene** and **Asset Optimisation** (out of scope for this review), and omits passing Technical Architecture checks. Full technical audit score was **75/100**; this view isolates discoverability, speed, rendering, and content risks.

---

## Executive Summary

**Overall Score:** **30 / 100 (30%)** — **Critical**

| Metric | Count |
|--------|------:|
| Passed | 0 |
| Warnings | 8 |
| Failed | 11 |
| Manual Review | 1 |
| Pages Audited | 1 |
| Total Pages Found | 1 |

### Scope of this report

| Included | Excluded (not in score) |
|----------|-------------------------|
| Crawlability & indexation gaps | Security & Server Hygiene (was 100%) |
| Page speed & Core Web Vitals | Asset Optimisation (was 82%) |
| CSR / SSR & AI crawlability | On-page passes (canonical, HTTP 200, indexable, etc.) |
| Content & E-E-A-T weaknesses | Passing architecture (HTTPS, HSTS, protocol hygiene) |

**Scoring basis:** 37 points earned / 125 applicable points in scope = **30%**

---

## Priority Findings

1. **#2 XML Sitemap** — Not found; crawl limited to link discovery (only 1 page discovered).
2. **#22 CSR vs SSR** — Critical content relies on client JavaScript (CSR SPA).
3. **#29 LCP** — 14,727ms (lab); target ≤2.5s.
4. **#32 TBT** — 956ms (lab); target ≤200ms.
5. **#33 Speed Index** — 9,971ms (lab); target ≤3.4s.
6. **#21 Core Web Vitals** — 1 poor metric; overall CWV need work.
7. **#88 AEO/GEO multimodal + SSR** — Main content client-rendered; AI crawlers may miss answers.
8. **#13 Content signals** — Thin content (10 words in main area).
9. **#11 H1** — Only H1 is visually hidden (sr-only).
10. **#8 / #71 Hreflang** — Present but missing `x-default` and full reciprocal set.

---

## Category Breakdown (in scope only)

| Category | Score | Max | % |
|----------|------:|----:|--:|
| Page Speed Metrics | 19 | 40 | 48% |
| Crawlability & Indexation (issues only) | 9 | 20 | 45% |
| Technical Architecture (issues only) | 0 | 20 | 0% |
| On-Page Signals (issues only) | 5 | 15 | 33% |
| E-E-A-T & Content (issues only) | 4 | 30 | 13% |
| **Total (risk scope)** | **37** | **125** | **30%** |

---

## Detailed Findings

### Crawlability & Indexation

#### ❌ #2: XML Sitemap — present, accurate, submitted

- **Status:** FAIL  
- **Score:** 0 / 5  
- **Finding:** XML sitemap not found — falling back to link-graph crawl of all reachable pages.  
- **Evidence:**
  - Invalid or missing sitemap at `https://www.workhall.com/sitemap.xml` (HTTP 404)
  - Discovered via links: 1 URL(s)
  - Audited: 1 page(s)  
- **Recommendation:** Publish `/sitemap.xml` and reference it in `robots.txt`. Until fixed, search engines and auditors cannot discover the full site reliably.

#### ⚠️ #1: robots.txt — syntax, disallow rules, sitemap pointer

- **Status:** WARN  
- **Score:** 3 / 5  
- **Finding:** robots.txt missing Sitemap directive.  
- **Recommendation:** Add `Sitemap: https://www.workhall.com/sitemap.xml` to robots.txt.

#### ⚠️ #8: Hreflang implementation

- **Status:** WARN  
- **Score:** 3 / 5  
- **Finding:** Hreflang present but missing `x-default`.  
- **Evidence:** `en: https://www.workhall.com/`

#### ⚠️ #71: Hreflang reciprocal — cross-page return tags

- **Status:** WARN  
- **Score:** 3 / 5  
- **Finding:** Hreflang present on 1 page but `x-default` missing.  
- **Recommendation:** Ensure full reciprocal hreflang matrix including self-references and `x-default`.

---

### Technical Architecture (issues only — passes omitted)

#### ❌ #21: Core Web Vitals — LCP, INP, CLS

- **Status:** FAIL  
- **Score:** 0 / 5  
- **Finding:** Core Web Vitals need work (1 poor, 0 needs improvement).  
- **Recommendation:** Prioritise LCP and main-thread work; see Page Speed section.

#### ❌ #22: CSR vs SSR — critical content in initial HTML

- **Status:** FAIL  
- **Score:** 0 / 5  
- **Finding:** CSR-heavy page — critical content relies on client JavaScript (CSR client-side rendered SPA).  
- **Recommendation:** Move H1, primary copy, and key links into the initial HTML via SSR, SSG, or prerender. Google can render JS, but CSR slows indexing and blocks many AI crawlers.

#### ❌ #89: CSR vs SSR — title/meta/canonical in server HTML

- **Status:** FAIL  
- **Score:** 0 / 5  
- **Finding:** CSR head SEO risk — key meta signals may not be reliable in server HTML.  
- **Recommendation:** Ensure title, meta description, and canonical are present in the HTTP response, not only after hydration.

#### ❌ #90: CSR vs SSR — JSON-LD in server HTML

- **Status:** FAIL  
- **Score:** 0 / 5  
- **Finding:** JSON-LD delivery depends on client rendering for full schema coverage.  
- **Recommendation:** Serve Organisation/WebSite schema in the initial HTML where possible.

---

### Page Speed Metrics

| Check | Status | Score | Finding |
|-------|--------|------:|---------|
| #27 TTFB | ⚠️ | 3/5 | Elevated server response vs target |
| #28 FCP | ⚠️ | 3/5 | Slow first contentful paint |
| #29 LCP | ❌ | 0/5 | **14,727ms** (target ≤2.5s) |
| #30 CLS | ✅ | 4/5 | Within acceptable range |
| #31 INP | ⚠️ | 3/5 | Interaction delay elevated |
| #32 TBT | ❌ | 0/5 | **956ms** (target ≤200ms) |
| #33 Speed Index | ❌ | 0/5 | **9,971ms** (target ≤3.4s) |
| #74 CrUX / field data | ⚠️ | 3/5 | Limited or weak field signals |
| #76 Performance budget | ❌ | 0/5 | Lab metrics exceed recommended budgets |

**Category total:** 19 / 40 (48%)

---

### On-Page Technical Signals (issues only)

#### ⚠️ #11: H1 tags — exactly one per page

- **Status:** WARN  
- **Score:** 3 / 5  
- **Finding:** Only H1 is visually hidden (e.g. sr-only).  
- **Recommendation:** Use a visible, descriptive H1 for users and crawlers.

#### ⚠️ #13: Keyword prominence & content signals

- **Status:** WARN  
- **Score:** 2 / 5  
- **Finding:** Thin content (10 words in main area).  
- **Recommendation:** Expand above-the-fold copy; ensure main content is in HTML, not only after JS.

#### ❌ #88: AEO/GEO multimodal + SSR — media and crawlable HTML

- **Status:** FAIL  
- **Score:** 0 / 5  
- **Finding:** Main content mostly client-rendered — AI crawlers that skip JS may miss answers.  
- **Recommendation:** SSR critical text, FAQs, and structured answers for AI search visibility.

---

### E-E-A-T & Content Signals (issues only)

#### ⚠️ #60–#62: Content quality (readability / boilerplate / AI filler)

- **Status:** WARN (partial)  
- **Score:** 2 / 15  
- **Finding:** Limited main-body text for quality scoring; boilerplate-heavy vs substantive content.

#### ⚠️ #64 / #73: Trust & author signals

- **Status:** WARN  
- **Score:** 2 / 10  
- **Finding:** Weak E-E-A-T signals on homepage; limited author/organisation depth in crawlable HTML.

#### ❌ #78: Content depth for YMYL / B2B trust

- **Status:** FAIL  
- **Score:** 0 / 5  
- **Finding:** Insufficient depth of expertise content in indexable HTML for a B2B platform site.

**Category total (issues only):** 4 / 30 (13%)

---

## Per-Page Summary

| Page | HTTP | TTFB | Size | Issues |
|------|-----:|-----:|-----:|--------|
| `/` | 200 | 275ms | 50.3 KB | 6 fails · 11 warnings |

---

## What was intentionally excluded

The following scored **well** in the full audit and are **not counted** in this 30% risk view:

- **Security & Server Hygiene** — 25/25 (100%): HTTPS, HSTS, headers, sensitive path checks  
- **Asset Optimisation** — 41/50 (82%): image/script/CSS delivery  
- **On-page passes** — canonical, robots indexable, HTTP 200, meta title/description in render, OG tags, etc.  
- **Architecture passes** — HTTPS enforcement, redirect hygiene, modern protocol signals  

---

## Recommended actions (priority order)

1. **Publish a complete XML sitemap** and fix robots.txt `Sitemap:` directive.  
2. **Fix CSR for SEO-critical content** — SSR/SSG homepage + key landing pages.  
3. **Address Core Web Vitals** — LCP, TBT, Speed Index (likely JS bundle + render path).  
4. **Expand crawlable main content** — visible H1, substantive copy in HTML.  
5. **AEO/GEO** — answer-first content and schema in server HTML for AI crawlers.  
6. **Re-run full audit** after Playwright crawl is enabled to audit all discovered pages.

---

*Generated from Metaminds SEO Check full audit (75/100). Risk-focused recalculation for stakeholder review.*
