/**
 * Free screenshot evidence via Playwright (desktop + mobile viewport).
 * Saves under .data/screenshots/ (or /tmp on serverless).
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import type { CheckResult } from "@/types/audit.types";
import { makeResult } from "./makeResult";
import { isHeadlessEnabled } from "@/lib/crawler/renderPage";

export interface ScreenshotEvidence {
  url: string;
  desktopPath?: string;
  mobilePath?: string;
  desktopOk: boolean;
  mobileOk: boolean;
  error?: string;
}

function shotDir(): string {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join("/tmp", "seo-screenshots");
  }
  return path.join(process.cwd(), ".data", "screenshots");
}

function fileKey(url: string, viewport: string): string {
  const h = createHash("sha256").update(url).digest("hex").slice(0, 20);
  return `${h}-${viewport}.jpg`;
}

export async function captureScreenshotEvidence(
  url: string,
  options?: { enabled?: boolean }
): Promise<ScreenshotEvidence> {
  if (options?.enabled === false || !isHeadlessEnabled()) {
    return { url, desktopOk: false, mobileOk: false, error: "headless disabled" };
  }

  try {
    const { chromium } = await import("playwright");
    const browser = await chromium.launch({
      headless: true,
      args: ["--disable-dev-shm-usage", "--no-sandbox"],
    });
    const dir = shotDir();
    await fs.mkdir(dir, { recursive: true });

    const result: ScreenshotEvidence = { url, desktopOk: false, mobileOk: false };

    try {
      // Desktop
      {
        const context = await browser.newContext({
          viewport: { width: 1365, height: 900 },
          userAgent:
            "Mozilla/5.0 (compatible; MetamindsSEOCheck; +https://metaminds.studio) Chrome/120.0.0.0 Safari/537.36",
        });
        const page = await context.newPage();
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 });
        await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => undefined);
        const desktopPath = path.join(dir, fileKey(url, "desktop"));
        await page.screenshot({ path: desktopPath, type: "jpeg", quality: 62, fullPage: false });
        result.desktopPath = desktopPath;
        result.desktopOk = true;
        await context.close();
      }
      // Mobile
      {
        const context = await browser.newContext({
          viewport: { width: 390, height: 844 },
          isMobile: true,
          hasTouch: true,
          userAgent:
            "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1",
        });
        const page = await context.newPage();
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 });
        await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => undefined);
        const mobilePath = path.join(dir, fileKey(url, "mobile"));
        await page.screenshot({ path: mobilePath, type: "jpeg", quality: 62, fullPage: false });
        result.mobilePath = mobilePath;
        result.mobileOk = true;
        await context.close();
      }
    } finally {
      await browser.close().catch(() => undefined);
    }

    return result;
  } catch (err) {
    return {
      url,
      desktopOk: false,
      mobileOk: false,
      error: err instanceof Error ? err.message : "screenshot failed",
    };
  }
}

export function auditScreenshots(evidence: ScreenshotEvidence): CheckResult {
  if (evidence.desktopOk && evidence.mobileOk) {
    return makeResult(85, "pass", 5, 5, "Desktop + mobile screenshot evidence captured", {
      evidence: [
        evidence.desktopPath ? `Desktop: ${evidence.desktopPath}` : "",
        evidence.mobilePath ? `Mobile: ${evidence.mobilePath}` : "",
      ].filter(Boolean),
      confidence: "measured",
      seoImpact: "informational",
    });
  }
  if (evidence.desktopOk || evidence.mobileOk) {
    return makeResult(85, "warn", 3, 5, "Partial screenshot evidence captured", {
      evidence: [
        evidence.desktopOk ? `Desktop OK` : "Desktop failed",
        evidence.mobileOk ? `Mobile OK` : "Mobile failed",
        evidence.error || "",
      ].filter(Boolean),
      confidence: "measured",
      seoImpact: "informational",
    });
  }
  return makeResult(85, "manual", 0, 5, "Screenshot evidence skipped (headless unavailable or failed)", {
    evidence: [evidence.error || "Playwright/Chromium not available in this environment"],
    recommendation: "Enable ENABLE_HEADLESS_RENDER locally for desktop+mobile screenshot proof.",
    seoImpact: "informational",
    confidence: "high",
  });
}
