import type { AuditConfig, AuditReport, CrawledPage } from "@/types/audit.types";
import type { AuditProgressEvent, ProgressCallback } from "@/types/progress.types";
import { crawlSite, crawlWebflowSite, checkSensitiveFiles, check404Page, findHomepage, expandCrawlFromRenderedPages } from "@/lib/crawler/siteCrawler";
import { enrichPagesWithRender, closeRenderBrowser, isHeadlessEnabled, getHeadlessLaunchError } from "@/lib/crawler/renderPage";
import { auditPage, auditPerformance, auditAssets, auditSecurity, auditEeat } from "@/lib/auditors";
import {
  auditBrokenLinks,
  auditDuplicateContent,
  auditArchitectureExtras,
  auditHttpProtocol,
  audit404Ux,
  auditManualIntegrations,
  auditOrphanPages,
} from "@/lib/auditors/siteChecks";
import { auditSiteLevel } from "@/lib/auditors/siteLevel";
import { auditGeoPage, aggregateGeoReadiness } from "@/lib/auditors/auditGeo";
import { auditAiCrawlers, fetchLlmsTxt, detectRsl } from "@/lib/auditors/auditAiCrawlers";
import { auditSchemaDeep } from "@/lib/auditors/auditSchemaDeep";
import { auditContentQuality } from "@/lib/auditors/auditContentQuality";
import { auditLocalSeo } from "@/lib/auditors/auditLocal";
import { auditEcommercePage, auditEcommerceSite } from "@/lib/auditors/auditEcommerce";
import { auditHreflangDeep } from "@/lib/auditors/auditHreflang";
import { auditModernWeb } from "@/lib/auditors/auditModernWeb";
import { auditSxoPage } from "@/lib/auditors/auditSxo";
import { auditParasiteWithWhois } from "@/lib/auditors/auditParasite";
import { auditBacklinksFree } from "@/lib/auditors/auditBacklinks";
import { auditBrandAndHeritage } from "@/lib/auditors/auditBrandHeritage";
import { auditIndexNow, detectIndexNowKey, submitIndexNow } from "@/lib/auditors/auditIndexNow";
import { auditScreenshots, captureScreenshotEvidence } from "@/lib/auditors/auditScreenshots";
import { captureSnapshot, compareSnapshots, loadBaseline, saveBaseline } from "@/lib/drift/driftEngine";
import { makeResult } from "@/lib/auditors/makeResult";
import { getTitle, parseHtml } from "@/lib/utils/html";
import { buildPageResults, finalizeReport } from "@/lib/audit/scoring";
import { getDomain, generateId } from "@/lib/utils/url";
import { slimReport } from "@/lib/audit/slimReport";
import { isUnlimitedPages } from "@/lib/audit/limits";
import {
  fetchPageSpeedMetrics,
  formatPsiFailureHint,
  getPsiApiKey,
  getPsiConcurrency,
  getPsiMaxUrls,
  isPsiEnabled,
  isPsiPublicUrl,
  PSI_RATE_LIMIT_FALLBACK_CONCURRENCY,
  PSI_RATE_LIMIT_FALLBACK_MAX_URLS,
  type LabMetrics,
  type PsiErrorKind,
} from "@/lib/performance/pagespeed";
import { auditGrammarSuggestions, hasLanguageToolKey, isGrammarEnabled } from "@/lib/grammar/languageTool";
import { mapPool } from "@/lib/utils/asyncPool";
import { AuditWorkerPool } from "@/lib/workers/workerPool";

export type { AuditProgressEvent, ProgressCallback };

function pickPsiUrls(pages: CrawledPage[], seedUrl: string, limit: number): string[] {
  if (limit <= 0) return [];
  const homepage = findHomepage(pages, seedUrl);
  const ordered: string[] = [];
  if (homepage?.finalUrl && isPsiPublicUrl(homepage.finalUrl)) {
    ordered.push(homepage.finalUrl);
  }

  const contentLike = pages
    .filter(
      (p) =>
        p.statusCode >= 200 &&
        p.statusCode < 400 &&
        p.finalUrl !== homepage?.finalUrl &&
        isPsiPublicUrl(p.finalUrl)
    )
    .sort((a, b) => {
      const score = (u: string) => {
        if (/\/(blog|blogs|article|post|product|products)\//i.test(u)) return 0;
        if (u.split("/").filter(Boolean).length >= 2) return 1;
        return 2;
      };
      const diff = score(a.finalUrl) - score(b.finalUrl);
      if (diff !== 0) return diff;
      return (a.finalUrl || a.url).localeCompare(b.finalUrl || b.url);
    });

  for (const page of contentLike) {
    if (ordered.length >= limit) break;
    if (!ordered.includes(page.finalUrl)) ordered.push(page.finalUrl);
  }
  return ordered.slice(0, limit);
}

export async function runAudit(
  url: string,
  config: AuditConfig,
  onProgress?: ProgressCallback,
  auditId?: string
): Promise<AuditReport> {
  const id = auditId ?? generateId();
  const origin = new URL(url).origin;
  let lastPercent = 0;
  const unlimited = isUnlimitedPages(config.maxPages);

  const emit = (
    event: Omit<AuditProgressEvent, "percent" | "remaining" | "discovered"> & {
      percent: number;
      remaining?: number;
      discovered?: number;
    }
  ) => {
    const percent = Math.min(100, Math.max(lastPercent, Math.round(event.percent)));
    lastPercent = percent;
    onProgress?.({
      ...event,
      percent,
      remaining: event.remaining ?? Math.max(0, (event.total || 0) - (event.current || 0)),
      discovered: event.discovered ?? event.total ?? 0,
    });
  };

  let report: AuditReport = {
    id,
    url,
    domain: getDomain(url),
    startedAt: new Date().toISOString(),
    status: "running",
    progress: { phase: "initializing", current: 0, total: 0, message: "Starting audit..." },
    config,
    pagesAudited: 0,
    totalPagesFound: 0,
    remainingUrls: [],
    pageResults: [],
    siteChecks: [],
    categoryScores: [],
    overallScore: 0,
    maxScore: 0,
    scorePercentage: 0,
    grade: "critical",
    summary: { passed: 0, warnings: 0, failed: 0, manual: 0, topIssues: [], strengths: [] },
  };

  try {
    // 1. Kick off security checks in background worker pool concurrently
    const securityPromise = Promise.all([
      checkSensitiveFiles(origin),
      check404Page(origin),
    ]).catch(() => [[], { hasCustom404: false, returns404: false, url: "" }] as [
      { path: string; exposed: boolean; statusCode: number }[],
      { hasCustom404: boolean; returns404: boolean; url: string }
    ]);

    const isWebflowMode = config.mode === "webflow";

    emit({
      phase: "initializing",
      current: 0,
      total: 0,
      remaining: 0,
      discovered: 0,
      percent: 2,
      url,
      message: isWebflowMode
        ? unlimited
          ? "Starting Webflow & General Web Crawl (following page links + sitemap)..."
          : `Starting Webflow & General Web Crawl (cap ${config.maxPages}; link discovery)...`
        : unlimited
          ? "Fetching robots.txt + sitemap (if missing, will follow internal links to audit all reachable pages)..."
          : `Fetching robots.txt + sitemap (cap ${config.maxPages}; link + CSR headless fallback if no sitemap)...`,
    });

    const crawlFn = isWebflowMode ? crawlWebflowSite : crawlSite;
    let crawl = await crawlFn(url, config, (current, discovered, remaining, pageUrl) => {
      const denom = unlimited ? Math.max(discovered, current, 1) : Math.max(config.maxPages, 1);
      const crawlShare = Math.min(1, current / denom);
      emit({
        phase: "crawling",
        current,
        total: discovered,
        discovered,
        remaining,
        percent: 5 + crawlShare * 50,
        url: pageUrl,
        message: unlimited
          ? `Crawling ${current} done · ${remaining} remaining · ${discovered} discovered`
          : `Crawling ${current}/${config.maxPages} · ${discovered} discovered · ${remaining} left`,
      });
    });

    let pages = crawl.pages;
    pages.sort((a, b) => (a.finalUrl || a.url).localeCompare(b.finalUrl || b.url));
    let crawlResult = crawl;

    const renderPromise = (async () => {
      if (isHeadlessEnabled()) {
        emit({
          phase: "rendering",
          current: 0,
          total: pages.length,
          discovered: crawlResult.allDiscoveredUrls.length,
          remaining: pages.length,
          percent: 64,
          message: "Rendering pages in headless Chromium for accurate on-page SEO...",
        });
        try {
          pages = await enrichPagesWithRender(pages, {
            onProgress: (done, total, pageUrl) => {
              emit({
                phase: "rendering",
                current: done,
                total,
                discovered: crawlResult.allDiscoveredUrls.length,
                remaining: total - done,
                percent: 64 + (done / Math.max(total, 1)) * 5,
                url: pageUrl,
                message: `Headless render ${done}/${total}`,
              });
            },
          });

          // CSR/SPA: first HTTP crawl often finds only the seed — expand from rendered DOM
          const thinDiscovery =
            !crawlResult.sitemapOnly &&
            crawlResult.allDiscoveredUrls.length <= Math.max(pages.length, 1);
          if (thinDiscovery) {
            const launchErr = getHeadlessLaunchError();
            if (launchErr) {
              emit({
                phase: "rendering",
                current: 0,
                total: pages.length,
                discovered: crawlResult.allDiscoveredUrls.length,
                remaining: 0,
                percent: 64,
                message: `Headless browser missing — CSR link discovery skipped. Run: pnpm exec playwright install chromium`,
              });
            }

            if (pages.some((p) => p.rendered && p.html) || isHeadlessEnabled()) {
              emit({
                phase: "crawling",
                current: pages.length,
                total: crawlResult.allDiscoveredUrls.length,
                discovered: crawlResult.allDiscoveredUrls.length,
                remaining: 0,
                percent: 55,
                message: "Expanding crawl from rendered page links (CSR/SPA discovery)...",
              });

              crawlResult = {
                ...crawlResult,
                pages,
              };
              crawlResult = await expandCrawlFromRenderedPages(
                crawlResult,
                url,
                config,
                (current, discovered, remaining, pageUrl) => {
                  emit({
                    phase: "crawling",
                    current,
                    total: discovered,
                    discovered,
                    remaining,
                    percent: 55 + Math.min(8, (current / Math.max(discovered, 1)) * 8),
                    url: pageUrl,
                    message: `CSR link crawl ${current} done · ${discovered} discovered · ${remaining} left`,
                  });
                }
              );

              pages = crawlResult.pages;
              pages.sort((a, b) => (a.finalUrl || a.url).localeCompare(b.finalUrl || b.url));

              const needsRender = pages.filter(
                (p) => !p.rendered && p.statusCode >= 200 && p.statusCode < 400
              );
              if (needsRender.length > 0) {
                emit({
                  phase: "rendering",
                  current: 0,
                  total: needsRender.length,
                  discovered: crawlResult.allDiscoveredUrls.length,
                  remaining: needsRender.length,
                  percent: 66,
                  message: `Rendering ${needsRender.length} newly discovered page(s)...`,
                });
                pages = await enrichPagesWithRender(pages, {
                  onProgress: (done, total, pageUrl) => {
                    emit({
                      phase: "rendering",
                      current: done,
                      total,
                      discovered: crawlResult.allDiscoveredUrls.length,
                      remaining: total - done,
                      percent: 66 + (done / Math.max(total, 1)) * 6,
                      url: pageUrl,
                      message: `Headless render ${done}/${total}`,
                    });
                  },
                });
                crawlResult = { ...crawlResult, pages };
              }
            }
          }
        } finally {
          await closeRenderBrowser();
        }
      }
    })();

    let psiFailureHint: string | undefined;
    let psiFailureKind: PsiErrorKind | undefined;
    let skippedPsiNoKey = false;
    let skippedPsiPrivate = false;

    const isLighthouseEnabled = config.useLighthouse !== false && isPsiEnabled();

    if (!getPsiApiKey() && process.env.ENABLE_PSI?.trim().toLowerCase() !== "false" && process.env.ENABLE_PSI?.trim().toLowerCase() !== "0") {
      skippedPsiNoKey = true;
    }

    const psiLimit = isLighthouseEnabled ? getPsiMaxUrls() : 0;
    let psiUrls = pickPsiUrls(pages, url, psiLimit);

    if (psiLimit > 0 && psiUrls.length === 0 && pages.some((p) => p.finalUrl)) {
      const anyPublic = pages.some((p) => isPsiPublicUrl(p.finalUrl));
      if (!anyPublic) {
        skippedPsiPrivate = true;
        psiFailureKind = "private_url";
        psiFailureHint = formatPsiFailureHint("private_url");
      }
    }

    const psiResults = new Map<string, LabMetrics>();
    const psiPromise = (async () => {
      if (psiUrls.length > 0) {
        emit({
          phase: "pagespeed",
          current: 0,
          total: psiUrls.length,
          discovered: crawl.allDiscoveredUrls.length,
          remaining: psiUrls.length,
          percent: 74,
          message: `Running Google PageSpeed Insights (Lighthouse) on ${psiUrls.length} URL(s)...`,
        });

        try {
          let concurrency = getPsiConcurrency();
          let rateLimited = false;

          const runBatch = async (batch: string[], parallel: number, label: string) => {
            emit({
              phase: "pagespeed",
              current: psiResults.size,
              total: Math.max(batch.length, psiUrls.length),
              discovered: crawl.allDiscoveredUrls.length,
              remaining: batch.length,
              percent: 74,
              message: label,
            });

            await AuditWorkerPool.getInstance().dispatchDedicatedWorker("lighthouse_worker", async () => {
              await mapPool(
                batch,
                parallel,
                async (psiUrl) => {
                  try {
                    const metrics = await fetchPageSpeedMetrics(psiUrl, "mobile");
                    psiResults.set(psiUrl, metrics);
                    if (metrics.fetchError) {
                      psiFailureHint = metrics.fetchError;
                      psiFailureKind = metrics.errorKind || "http";
                      if (metrics.errorKind === "rate_limit") rateLimited = true;
                    }
                  } catch (err) {
                    psiFailureHint = err instanceof Error ? err.message : "PSI request failed";
                    psiFailureKind = "network";
                  }
                  return psiUrl;
                },
                (done, total, psiUrl) => {
                  emit({
                    phase: "pagespeed",
                    current: Math.min(psiResults.size + done, total),
                    total,
                    discovered: crawl.allDiscoveredUrls.length,
                    remaining: total - done,
                    percent: 74 + (done / Math.max(total, 1)) * 8,
                    url: psiUrl,
                    message: `PSI ${done}/${total} done (parallel ×${parallel})`,
                  });
                }
              );
            });
          };

          await runBatch(
            psiUrls,
            concurrency,
            `PSI batch: ${psiUrls.length} URL(s), concurrency ${concurrency}...`
          );

          if (rateLimited && psiResults.size === 0) {
            const fallbackUrls = psiUrls.slice(0, PSI_RATE_LIMIT_FALLBACK_MAX_URLS);
            concurrency = PSI_RATE_LIMIT_FALLBACK_CONCURRENCY;
            psiUrls = fallbackUrls;
            rateLimited = false;
            emit({
              phase: "pagespeed",
              current: 0,
              total: fallbackUrls.length,
              discovered: crawl.allDiscoveredUrls.length,
              remaining: fallbackUrls.length,
              percent: 76,
              message: `Google rate limit — retrying ${fallbackUrls.length} URL(s) at concurrency ${concurrency}...`,
            });
            await runBatch(
              fallbackUrls,
              concurrency,
              `PSI fallback: ${fallbackUrls.length} URL(s), concurrency ${concurrency}...`
            );
          } else if (rateLimited && psiResults.size > 0) {
            psiFailureHint = undefined;
            psiFailureKind = undefined;
          }

          const psiSuccessCount = [...psiResults.values()].filter((m) => !m.fetchError).length;
          if (psiSuccessCount === 0 && psiFailureHint) {
            // keep hint
          } else if (psiSuccessCount > 0) {
            psiFailureHint = undefined;
            psiFailureKind = undefined;
          }
        } catch (err) {
          psiFailureHint = err instanceof Error ? err.message : "PSI phase failed";
          psiFailureKind = "network";
        }
      } else if (skippedPsiNoKey) {
        emit({
          phase: "pagespeed",
          current: 0,
          total: 0,
          discovered: crawl.allDiscoveredUrls.length,
          remaining: 0,
          percent: 74,
          message: "No GOOGLE_PSI_API_KEY — using heuristic page-speed checks",
        });
      } else if (skippedPsiPrivate) {
        emit({
          phase: "pagespeed",
          current: 0,
          total: 0,
          discovered: crawl.allDiscoveredUrls.length,
          remaining: 0,
          percent: 74,
          message: "Skipping PSI for localhost/private URLs (Google cannot reach them) — heuristics in use",
        });
      }
    })();

    // Wait for DOM Rendering & PSI to complete concurrently before full auditing
    await Promise.all([renderPromise, psiPromise]);

    // Prefer expanded crawl (CSR second-pass may have added pages during render)
    crawl = crawlResult;

    pages = pages.map((page) => {
      const metrics = psiResults.get(page.finalUrl);
      return metrics ? { ...page, labMetrics: metrics } : page;
    });

    const homepage = findHomepage(pages, url);
    const pagesToAudit = pages.filter((p) => p.statusCode !== 0);
    const crawlWithPages = { ...crawl, pages };

    const allChecks: any[] = [];
    const pageData: any[] = [];

    // Parallel Batch Auditing across Web Worker pool
    const ecommerceMeta = auditEcommerceSite(crawlWithPages);
    const auditingPromise = AuditWorkerPool.getInstance().processBatches(
      pagesToAudit,
      async (batch, _workerId) => {
        return batch.map((page) => {
          const pageChecks = [
            ...auditPage(page, url),
            ...auditPerformance(page),
            ...auditAssets(page),
            ...auditGeoPage(page),
            ...auditSchemaDeep(page),
            ...auditContentQuality(page),
            ...auditEcommercePage(page, ecommerceMeta.siteIsEcommerce),
            ...auditModernWeb(page),
            ...auditSxoPage(page),
          ];
          return {
            pageData: {
              url: page.url,
              finalUrl: page.finalUrl,
              statusCode: page.statusCode,
              responseTimeMs: page.ttfbMs || page.responseTimeMs,
              contentLength: page.contentLength,
              checks: pageChecks,
            },
            pageChecks,
          };
        });
      },
      {
        batchSize: 5,
        maxConcurrency: 4,
        onBatchComplete: (doneCount, totalCount) => {
          const auditShare = totalCount > 0 ? doneCount / totalCount : 1;
          const remainingAudit = totalCount - doneCount;
          emit({
            phase: "auditing",
            current: doneCount,
            total: totalCount,
            discovered: crawl.allDiscoveredUrls.length,
            remaining: remainingAudit + crawl.remainingUrls.length,
            percent: 84 + auditShare * 10,
            message: `Auditing ${doneCount}/${totalCount} pages · ${remainingAudit} remaining`,
          });
        },
      }
    ).then((batchOutputs) => {
      for (const item of batchOutputs) {
        if (item?.pageData) pageData.push(item.pageData);
        if (item?.pageChecks) allChecks.push(...item.pageChecks);
      }
    });

    let grammarSuggestions: AuditReport["grammarSuggestions"] = [];
    let grammarError: string | undefined;

    const doGrammar = config.useGrammar !== false && isGrammarEnabled();
    const grammarPromise = (async () => {
      if (doGrammar) {
        emit({
          phase: "grammar",
          current: 0,
          total: pagesToAudit.length,
          discovered: crawl.allDiscoveredUrls.length,
          remaining: pagesToAudit.length,
          percent: 94,
          message: hasLanguageToolKey()
            ? "Checking grammar & writing suggestions (not scored)..."
            : "Grammar tips via free LanguageTool (no API key) — not scored...",
        });
        try {
          const grammar = await AuditWorkerPool.getInstance().dispatchDedicatedWorker("grammar_worker", async () => {
            return await auditGrammarSuggestions(pagesToAudit, {
              onProgress: (done, total, pageUrl) => {
                emit({
                  phase: "grammar",
                  current: done,
                  total,
                  discovered: crawl.allDiscoveredUrls.length,
                  remaining: total - done,
                  percent: 94 + (done / Math.max(total, 1)) * 1.5,
                  url: pageUrl,
                  message: `Grammar tips ${done}/${total} (advisory only)`,
                });
              },
            });
          });
          grammarSuggestions = grammar.pages;
          if (grammar.error && grammar.pages.length === 0) {
            grammarError = grammar.error;
          }
        } catch (err) {
          grammarSuggestions = [];
          grammarError =
            err instanceof Error
              ? `Grammar skipped: ${err.message}`
              : "Grammar skipped (service unavailable)";
        }
      }
    })();

    // Wait for Page Auditing and Grammar to complete concurrently
    await Promise.all([auditingPromise, grammarPromise]);

    emit({
      phase: "finalizing",
      current: pagesToAudit.length,
      total: pagesToAudit.length,
      remaining: crawl.remainingUrls.length,
      discovered: crawl.allDiscoveredUrls.length,
      percent: 96,
      message: "Aggregating site-level checks + free web signals (CC, Wayback, brand)…",
    });

    // Await background security checks
    const [sensitiveFiles, notFoundCheck] = await securityPromise;

    const homepageHtml = homepage?.html || pages[0]?.html || "";
    const host = (() => {
      try {
        return new URL(url).hostname;
      } catch {
        return report.domain;
      }
    })();
    const homepageTitle = homepage ? getTitle(parseHtml(homepage.html)) : undefined;

    const [
      llmsInfo,
      rslInfo,
      parasiteChecks,
      backlinkChecks,
      brandHeritageChecks,
      indexNowDetection,
      screenshotEvidence,
    ] = await Promise.all([
      fetchLlmsTxt(origin),
      detectRsl(origin, homepageHtml),
      auditParasiteWithWhois(crawlWithPages, url),
      auditBacklinksFree(host),
      auditBrandAndHeritage(host, homepageTitle),
      detectIndexNowKey(origin),
      captureScreenshotEvidence(homepage?.finalUrl || url),
    ]);

    // Optional free IndexNow submit when key is configured
    let indexNowSubmit: { ok: boolean; submitted: number; error?: string } | undefined;
    if (indexNowDetection.keyFound && indexNowDetection.keyValue && indexNowDetection.keyLocation) {
      const submitUrls = (homepage ? [homepage.finalUrl] : [])
        .concat(pagesToAudit.slice(0, 9).map((p) => p.finalUrl))
        .filter((u, i, arr) => arr.indexOf(u) === i)
        .slice(0, 10);
      indexNowSubmit = await submitIndexNow({
        host,
        key: indexNowDetection.keyValue,
        keyLocation: indexNowDetection.keyLocation,
        urls: submitUrls,
      });
    }

    const aiCrawlerChecks = auditAiCrawlers(crawl.robots, llmsInfo, rslInfo);
    const localChecks = auditLocalSeo(crawlWithPages, url);
    const hreflangChecks = auditHreflangDeep(crawlWithPages);
    const indexNowCheck = auditIndexNow(indexNowDetection, indexNowSubmit);
    const screenshotCheck = auditScreenshots(screenshotEvidence);

    // Drift: auto-compare if baseline exists; always refresh baseline snapshot for homepage
    let driftSummary: AuditReport["driftSummary"];
    let driftCheck = makeResult(80, "manual", 0, 5, "SEO drift baseline not compared this run", {
      recommendation: "Baselines are saved automatically for the homepage. Re-audit later to detect regressions, or use POST /api/drift.",
      evidence: ["Tracked: title, meta, canonical, robots, headings, schema, OG, CWV, content hash"],
    });

    if (homepage) {
      const snap = captureSnapshot(homepage);
      const existing = await loadBaseline(homepage.finalUrl);
      if (existing) {
        const cmp = compareSnapshots(existing, snap);
        driftSummary = {
          baselineAt: existing.capturedAt,
          findingCount: cmp.findings.length,
          critical: cmp.findings.filter((f) => f.severity === "critical").length,
          high: cmp.findings.filter((f) => f.severity === "high").length,
        };
        if (cmp.unchanged) {
          driftCheck = makeResult(80, "pass", 5, 5, "No SEO drift vs stored baseline", {
            evidence: [`Baseline: ${existing.capturedAt}`, `Compared: ${snap.capturedAt}`],
            confidence: "measured",
          });
        } else {
          const sev = driftSummary.critical > 0 ? "fail" : driftSummary.high > 0 ? "warn" : "warn";
          driftCheck = makeResult(
            80,
            sev,
            sev === "fail" ? 1 : 3,
            5,
            `SEO drift detected: ${cmp.findings.length} change(s) (${driftSummary.critical} critical)`,
            {
              evidence: cmp.findings.slice(0, 8).map((f) => `[${f.severity}] ${f.rule}: ${f.message}`),
              recommendation: "Review unintended regressions before/after deploy. Update baseline when changes are intentional.",
              isGenuineSeoIssue: driftSummary.critical > 0 || driftSummary.high > 0,
              confidence: "measured",
            }
          );
        }
      } else {
        driftCheck = makeResult(80, "pass", 5, 5, "SEO drift baseline captured for future comparisons", {
          evidence: [`Saved baseline for ${homepage.finalUrl}`, `Captured ${snap.capturedAt}`],
          confidence: "measured",
        });
      }
      await saveBaseline(snap).catch(() => undefined);
    }

    const siteChecks = [
      ...auditSiteLevel(crawlWithPages, url),
      auditOrphanPages(crawlWithPages, url),
      auditDuplicateContent(crawlWithPages),
      auditBrokenLinks(crawlWithPages, url),
      ...auditArchitectureExtras(crawlWithPages, url),
      auditHttpProtocol(homepage),
      audit404Ux(notFoundCheck),
      ...auditManualIntegrations(),
      ...aiCrawlerChecks,
      ...localChecks,
      ...hreflangChecks,
      ...parasiteChecks,
      ...backlinkChecks,
      ...brandHeritageChecks,
      indexNowCheck,
      screenshotCheck,
      driftCheck,
      // E-commerce site-level review only when local didn't already score #72 as non-na
      ...(localChecks.some((c) => c.checkpointId === 72 && c.status !== "na")
        ? []
        : [ecommerceMeta.reviewCheck]),
    ];

    const securityChecks = auditSecurity(
      homepage || pages[0] || ({ headers: {}, html: "" } as never),
      sensitiveFiles,
      notFoundCheck
    );
    const eeatChecks = auditEeat(crawlWithPages);

    allChecks.push(...siteChecks, ...securityChecks, ...eeatChecks);

    report = {
      ...report,
      pagesAudited: pages.length,
      totalPagesFound: crawl.allDiscoveredUrls.length,
      remainingUrls: crawl.remainingUrls,
    };

    const geoReadinessScore = aggregateGeoReadiness(pagesToAudit);

    const finalReport = slimReport(finalizeReport(report, allChecks, buildPageResults(pageData)));
    finalReport.geoReadinessScore = geoReadinessScore;
    if (driftSummary) finalReport.driftSummary = driftSummary;
    finalReport.grammarSuggestions = (grammarSuggestions || []).slice(0, 20).map((p) => ({
      url: p.url,
      textSampleChars: p.textSampleChars,
      suggestions: p.suggestions.slice(0, 30).map((s) => ({
        message: s.message.slice(0, 400),
        shortMessage: s.shortMessage?.slice(0, 120),
        context: s.context.slice(0, 220),
        replacements: s.replacements.slice(0, 5),
        ruleId: s.ruleId,
        category: s.category,
      })),
    }));
    if (grammarError) finalReport.grammarError = grammarError.slice(0, 300);

    if (geoReadinessScore > 0) {
      finalReport.summary.strengths = [
        `GEO/AEO readiness ${geoReadinessScore}/100 (citability, structure, multimodal, recency)`,
        ...finalReport.summary.strengths,
      ].slice(0, 10);
    }

    if (finalReport.remainingUrls.length > 0) {
      finalReport.summary.topIssues = [
        `${finalReport.remainingUrls.length} URL(s) discovered but not audited yet — see Remaining Pages list.`,
        ...finalReport.summary.topIssues,
      ].slice(0, 15);
    }

    const psiOk = pages.some((p) => p.labMetrics && !p.labMetrics.fetchError);
    const renderedCount = pages.filter((p) => p.rendered).length;
    if (psiFailureKind === "private_url" || skippedPsiPrivate) {
      finalReport.summary.topIssues = [
        formatPsiFailureHint("private_url"),
        ...finalReport.summary.topIssues,
      ].slice(0, 15);
    } else if (psiFailureHint) {
      const clean =
        psiFailureKind && psiFailureKind !== "http" && psiFailureKind !== "network"
          ? formatPsiFailureHint(psiFailureKind, psiFailureHint)
          : `PageSpeed Insights unavailable — using heuristic speed checks. (${psiFailureHint.slice(0, 120)})`;
      finalReport.summary.topIssues = [clean, ...finalReport.summary.topIssues].slice(0, 15);
    } else if (skippedPsiNoKey) {
      finalReport.summary.strengths = [
        "Page speed: heuristic mode (add GOOGLE_PSI_API_KEY for Lighthouse/CrUX)",
        ...finalReport.summary.strengths,
      ].slice(0, 10);
    } else if (psiOk) {
      const measured = pages.filter((p) => p.labMetrics && !p.labMetrics.fetchError).length;
      finalReport.summary.strengths = [
        `Page speed: Google PageSpeed / Lighthouse on ${measured} sampled URL(s)`,
        ...finalReport.summary.strengths,
      ].slice(0, 10);
    }
    if (renderedCount > 0 || psiOk) {
      finalReport.summary.strengths = [
        [
          renderedCount > 0 ? `Headless render verified ${renderedCount} page(s)` : null,
          psiOk ? "Page speed measured via Google PageSpeed Insights / Lighthouse" : null,
        ]
          .filter(Boolean)
          .join(" · "),
        ...finalReport.summary.strengths,
      ].slice(0, 10);
    }

    emit({
      phase: "complete",
      current: finalReport.pagesAudited,
      total: finalReport.totalPagesFound,
      discovered: finalReport.totalPagesFound,
      remaining: finalReport.remainingUrls.length,
      percent: 100,
      message:
        finalReport.remainingUrls.length > 0
          ? `Complete — ${finalReport.pagesAudited} audited, ${finalReport.remainingUrls.length} remaining`
          : `Complete — all ${finalReport.pagesAudited} discovered pages audited`,
    });

    return finalReport;
  } catch (error) {
    await closeRenderBrowser().catch(() => undefined);
    const message = error instanceof Error ? error.message : "Audit failed";
    emit({
      phase: "failed",
      current: 0,
      total: 0,
      remaining: 0,
      discovered: 0,
      percent: lastPercent,
      message,
    });

    return {
      ...report,
      status: "failed",
      error: message,
      progress: { phase: "failed", current: 0, total: 0, message: "Audit failed" },
    };
  }
}
