/**
 * Headless Chromium rendering for on-page SEO truth (post-JS DOM).
 * Gracefully no-ops when Playwright/Chromium is unavailable (e.g. slim serverless).
 */

import type { CrawledPage } from "@/types/audit.types";
import { mapPool, readPositiveInt } from "@/lib/utils/asyncPool";

export function isHeadlessEnabled(): boolean {
  const flag = process.env.ENABLE_HEADLESS_RENDER?.trim().toLowerCase();
  if (flag === "0" || flag === "false" || flag === "off") return false;
  if (flag === "1" || flag === "true" || flag === "on") return true;
  if (process.env.VERCEL === "1" || process.env.VERCEL_ENV) return false;
  return true;
}

export function getRenderMaxPages(): number {
  return readPositiveInt(process.env.RENDER_MAX_PAGES, 40, 200);
}

export function getRenderConcurrency(): number {
  // Chromium contexts are heavy — keep default modest
  return readPositiveInt(process.env.RENDER_CONCURRENCY, 6, 12);
}

/** Extra settle after SPA mount (ms). Lower = faster; raise for stubborn CSR nav. */
export function getRenderSettleMs(): number {
  const raw = process.env.RENDER_SETTLE_MS?.trim();
  if (!raw) return 400;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 400;
  return Math.min(5000, Math.floor(n));
}

let browserPromise: Promise<import("playwright").Browser | null> | null = null;
let lastBrowserError: string | null = null;

/** Last Playwright launch error (if any) — useful for crawl diagnostics. */
export function getHeadlessLaunchError(): string | null {
  return lastBrowserError;
}

async function launchChromium(): Promise<import("playwright").Browser> {
  const { chromium } = await import("playwright");
  const args = ["--disable-dev-shm-usage", "--no-sandbox", "--disable-blink-features=AutomationControlled"];

  // 1) Bundled Chromium / headless shell
  try {
    return await chromium.launch({ headless: true, args });
  } catch (bundledErr) {
    lastBrowserError = bundledErr instanceof Error ? bundledErr.message : String(bundledErr);
    console.warn("[renderPage] Bundled Chromium launch failed, trying system Chrome…", lastBrowserError);
  }

  // 2) System Google Chrome
  try {
    return await chromium.launch({ channel: "chrome", headless: true, args });
  } catch (chromeErr) {
    lastBrowserError = chromeErr instanceof Error ? chromeErr.message : String(chromeErr);
    console.warn("[renderPage] Chrome channel failed, trying Edge…", lastBrowserError);
  }

  // 3) System Microsoft Edge
  return await chromium.launch({ channel: "msedge", headless: true, args });
}

async function getBrowser(): Promise<import("playwright").Browser | null> {
  if (!browserPromise) {
    browserPromise = (async () => {
      try {
        const browser = await launchChromium();
        lastBrowserError = null;
        return browser;
      } catch (err) {
        lastBrowserError = err instanceof Error ? err.message : String(err);
        console.warn(
          "[renderPage] Playwright unavailable — run: pnpm exec playwright install chromium\n",
          lastBrowserError
        );
        // Allow a later retry after the user installs browsers
        browserPromise = null;
        return null;
      }
    })();
  }
  return browserPromise;
}

export async function closeRenderBrowser(): Promise<void> {
  if (!browserPromise) return;
  try {
    const browser = await browserPromise;
    await browser?.close();
  } catch {
    // ignore
  } finally {
    browserPromise = null;
  }
}

export interface RenderResult {
  html: string;
  rendered: boolean;
  renderMs: number;
  error?: string;
}

/**
 * Load URL in Chromium, wait for network settle, return post-JS HTML.
 */
export async function renderPageHtml(url: string, timeoutMs = 25000): Promise<RenderResult> {
  const start = Date.now();
  const browser = await getBrowser();
  if (!browser) {
    return { html: "", rendered: false, renderMs: Date.now() - start, error: "Chromium not available" };
  }

  let context: import("playwright").BrowserContext | null = null;
  try {
    context = await browser.newContext({
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
      javaScriptEnabled: true,
      ignoreHTTPSErrors: true,
      viewport: { width: 1365, height: 900 },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(timeoutMs);

    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
    // Allow hydration / late content without waiting forever
    await page.waitForLoadState("networkidle", { timeout: Math.min(8000, timeoutMs) }).catch(() => undefined);

    await page
      .waitForFunction(
        () => {
          const anchors = Array.from(document.querySelectorAll("a[href]")) as HTMLAnchorElement[];
          const useful = anchors.filter((a) => {
            const h = a.getAttribute("href") || "";
            return (h.startsWith("/") || /^https?:/i.test(h)) && h !== "/" && !h.includes("/_next");
          });
          return useful.length >= 3;
        },
        { timeout: Math.min(12000, timeoutMs) }
      )
      .catch(() => undefined);

    // Extra settle time — some SPAs mount nav after first paint / text
    const settleMs = getRenderSettleMs();
    if (settleMs > 0) {
      await new Promise((r) => setTimeout(r, settleMs));
    }

    // Auto-dismiss common cookie consent banners so content checks aren't blocked
    await page
      .evaluate(() => {
        const patterns =
          /^(accept|agree|allow|consent|got it|ok|i agree|accept all|allow all|accept cookies|agree and continue)$/i;
        const candidates = Array.from(
          document.querySelectorAll("button, [role='button'], a, input[type='button'], input[type='submit']")
        );
        for (const el of candidates) {
          const text = (el.textContent || (el as HTMLInputElement).value || "").trim();
          if (text && patterns.test(text) && text.length < 48) {
            (el as HTMLElement).click();
            break;
          }
        }
        // Common CMP ids
        for (const sel of [
          "#onetrust-accept-btn-handler",
          ".cc-btn.cc-dismiss",
          "#accept-cookie",
          "[data-testid='cookie-accept']",
          ".js-cookie-accept",
        ]) {
          const btn = document.querySelector(sel);
          if (btn) (btn as HTMLElement).click();
        }
      })
      .catch(() => undefined);

    const html = await page.content();
    const status = response?.status() || 0;

    if (!html || status >= 400) {
      return {
        html,
        rendered: Boolean(html),
        renderMs: Date.now() - start,
        error: status >= 400 ? `Render got HTTP ${status}` : "Empty render HTML",
      };
    }

    return { html, rendered: true, renderMs: Date.now() - start };
  } catch (err) {
    return {
      html: "",
      rendered: false,
      renderMs: Date.now() - start,
      error: err instanceof Error ? err.message : "Render failed",
    };
  } finally {
    await context?.close().catch(() => undefined);
  }
}

/** Enrich crawled pages with headless DOM for accurate on-page checks. */
export async function enrichPagesWithRender(
  pages: CrawledPage[],
  options?: { maxPages?: number; onProgress?: (done: number, total: number, url: string) => void }
): Promise<CrawledPage[]> {
  if (!isHeadlessEnabled()) return pages;

  const max = options?.maxPages ?? getRenderMaxPages();
  const targets = pages.filter((p) => p.statusCode >= 200 && p.statusCode < 400 && p.html).slice(0, max);
  if (targets.length === 0) return pages;

  const browser = await getBrowser();
  if (!browser) return pages;

  const renderedMap = new Map<string, { html: string; renderMs: number }>();
  const concurrency = getRenderConcurrency();

  await mapPool(
    targets,
    concurrency,
    async (page) => {
      const result = await renderPageHtml(page.finalUrl);
      if (result.rendered && result.html.length > 100) {
        renderedMap.set(page.finalUrl, { html: result.html, renderMs: result.renderMs });
      }
      return page.finalUrl;
    },
    (done, total, page) => options?.onProgress?.(done, total, page.finalUrl)
  );

  return pages.map((page) => {
    const hit = renderedMap.get(page.finalUrl);
    if (!hit) {
      // Still keep an explicit rawHtml pointer = HTTP body (view-source parity)
      return page.rawHtml ? page : { ...page, rawHtml: page.html };
    }
    return {
      ...page,
      // Never lose HTTP HTML — head SEO (canonical/title/meta) is validated against it
      rawHtml: page.rawHtml || page.html,
      html: hit.html,
      rendered: true,
      renderMs: hit.renderMs,
      contentLength: Buffer.byteLength(hit.html, "utf8"),
    };
  });
}
