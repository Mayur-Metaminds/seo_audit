# SEO Check — Metaminds

Technical SEO, **AEO**, and **GEO** audit tool with **85 checkpoints** across crawlability, on-page signals, performance, assets, security, E-E-A-T, AI search readiness, local SEO, e-commerce, and drift monitoring.

**No paid SEO APIs required.** Free public sources are used for backlinks/heritage/brand signals (Common Crawl, Wayback, Wikipedia/Wikidata). Optional free keys: Google PSI, Open PageRank, IndexNow.

## How it works

1. Submit a URL — the API **streams live progress** (current URL, found / done / remaining, 0–100%).
2. **Custom server (default):** crawls **all** discovered pages — no chunking.
3. **Vercel:** set `AUDIT_MAX_PAGES=150` so the function finishes within the time limit.
4. If any URLs are left unaudited, the report shows a **Remaining Pages** list (copyable) plus Markdown/PDF export.
5. Report is kept in **memory + IndexedDB**; PDF/Markdown are generated in the browser.
6. Homepage **SEO drift baselines** are saved automatically; re-audit to detect regressions (also via `/api/drift`).

```env
# Custom server — full crawl
AUDIT_MAX_PAGES=0

# Vercel — safe cap
# AUDIT_MAX_PAGES=150
```

No accounts or external storage required.

## What's audited (85 checkpoints)

| Area | Coverage |
|------|----------|
| **Classic technical SEO** | robots, sitemaps, canonicals, redirects, titles, meta, headings, images, CWV (PSI + CrUX), security headers |
| **GEO / AEO** | Passage citability (134–167 words), question headings, AI crawler access, llms.txt, content recency, GEO readiness 0–100 |
| **Schema** | Deprecation linting (HowTo, FAQ limits, etc.), required property validation, Microdata/RDFa detection, JS-only schema warnings |
| **Content quality** | Flesch-Kincaid readability, boilerplate ratio, AI filler heuristics, keyword density |
| **Local SEO** | Business type (B&M / SAB / hybrid), NAP consistency, LocalBusiness subtypes, reviews, doorway-page risk |
| **E-commerce** | Product/Offer merchant props, variants, AggregateRating, IPTC AI image labels |
| **International** | Cross-page hreflang reciprocity, x-default, Content-Language / html[lang] |
| **SXO** | Page-type taxonomy vs intent/CTA mismatch |
| **Drift** | Baseline snapshots (title, meta, canonical, robots, headings, schema, OG, CWV, content hash) |
| **Free web signals** | Common Crawl CDX, Wayback heritage, Wikipedia/Wikidata brand entity, IndexNow, screenshots |
| **Extras** | Speculation Rules / bfcache, parasite SEO heuristics, cookie-banner auto-dismiss during render |

### Free external sources (no Ahrefs / Moz / DataForSEO required)

| Source | Cost | Used for |
|--------|------|----------|
| Common Crawl CDX | Free, no key | Public crawl / link-graph footprint |
| Wayback Machine CDX | Free, no key | Domain age & heritage |
| Wikipedia + Wikidata APIs | Free, no key | Brand / entity presence (AEO) |
| Playwright screenshots | Free, local | Desktop + mobile evidence |
| Google PageSpeed Insights | Free API key | Lab + CrUX field CWV |
| Open PageRank | Free signup key (optional) | 0–10 domain rank |
| IndexNow | Free key file (optional) | Bing/Yandex URL notify |

## Deploy to Vercel

1. Push to GitHub and import in Vercel
2. Deploy (no env vars required)

Vercel Pro is recommended for large sites (`maxDuration: 300` in `vercel.json`). Hobby plans have a shorter function timeout.

```bash
pnpm install
pnpm build
```

## Local Development

```bash
pnpm install
pnpm dev
```

## API

```bash
# Run audit (NDJSON stream — can take several minutes)
curl -X POST https://your-app.vercel.app/api/audit \
  -H "Content-Type: application/json" \
  -d '{"url":"https://example.com"}' \
  -o report.json

# SEO drift — save or compare a baseline
curl -X POST https://your-app.vercel.app/api/drift \
  -H "Content-Type: application/json" \
  -d '{"action":"compare","url":"https://example.com"}'

# Export PDF (POST the report JSON body)
curl -X POST "https://your-app.vercel.app/api/export?format=pdf" \
  -H "Content-Type: application/json" \
  -d @report.json \
  -o report.pdf
```

## Accuracy Notes

- Core Web Vitals prefer **Google PSI lab + CrUX field** when `GOOGLE_PSI_API_KEY` is set; otherwise heuristic proxies are used (never hard-fail CWV without measurement).
- GEO citability and AI-filler detection are **heuristic** — treat as guidance, not ground truth.
- llms.txt is reported as **informational** (Google states it does not affect Google ranking).
- Drift baselines persist under `.data/drift/` locally (or `/tmp` on serverless).
