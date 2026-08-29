import fs from "fs";
import path from "path";

export type ReportAssetKey = "cover" | "pageA" | "pageB" | "logo" | "wordmark";

const ASSET_FILES: Record<ReportAssetKey, { file: string; mime: string }> = {
  cover: { file: "bg-cover.jpg", mime: "image/jpeg" },
  pageA: { file: "bg-page-a.jpg", mime: "image/jpeg" },
  pageB: { file: "bg-page-b.jpg", mime: "image/jpeg" },
  logo: { file: "logo.png", mime: "image/png" },
  wordmark: { file: "brand-wordmark.png", mime: "image/png" },
};

let cache: Record<ReportAssetKey, string> | null = null;

export function getReportAssetDataUri(key: ReportAssetKey): string {
  if (!cache) {
    const dir = path.join(process.cwd(), "public", "report-assets");
    cache = {} as Record<ReportAssetKey, string>;
    for (const [assetKey, { file, mime }] of Object.entries(ASSET_FILES) as [
      ReportAssetKey,
      { file: string; mime: string },
    ][]) {
      const buf = fs.readFileSync(path.join(dir, file));
      cache[assetKey] = `data:${mime};base64,${buf.toString("base64")}`;
    }
  }
  return cache[key];
}
