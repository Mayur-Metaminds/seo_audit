import { z } from "zod";
import { normalizeUrl, isSameDomain, isIndexableUrl } from "@/lib/utils/url";
import { fetchRobotsTxt, fetchSitemap } from "@/lib/crawler/sitemap";
import { fetchWithRedirects } from "@/lib/crawler/fetchPage";
import { smartSampleUrls } from "@/lib/utils/urlGrouping";
import * as cheerio from "cheerio";

export const maxDuration = 60;
export const runtime = "nodejs";

const discoverSchema = z.object({
  url: z.string().min(1, "URL is required"),
  mode: z.enum(["sitemap", "general"]).default("sitemap"),
});

const MAX_DISCOVERY_LIMIT = 1000;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = discoverSchema.safeParse(body);

    if (!parsed.success) {
      return Response.json({ error: "Invalid Request" }, { status: 400 });
    }

    const baseUrl = normalizeUrl(parsed.data.url);
    const urls = new Set<string>();
    urls.add(baseUrl);

    const extractLinksFromPage = async (targetUrl: string): Promise<string[]> => {
      try {
        const page = await fetchWithRedirects(targetUrl);
        if (page.statusCode < 200 || page.statusCode >= 400 || !page.html) {
          return [];
        }
        const $ = cheerio.load(page.html);
        const extracted: string[] = [];

        $("a[href]").each((_, el) => {
          try {
            const href = $(el).attr("href");
            if (
              !href ||
              href.startsWith("javascript:") ||
              href.startsWith("mailto:") ||
              href.startsWith("tel:") ||
              href.startsWith("#")
            ) {
              return;
            }
            const absoluteUrl = new URL(href, targetUrl);
            absoluteUrl.hash = "";
            const norm = normalizeUrl(absoluteUrl.toString());

            // Strictly check that URL belongs to target website domain and is indexable
            if (isSameDomain(norm, baseUrl) && isIndexableUrl(norm)) {
              extracted.push(norm);
            }
          } catch {
            /* ignore invalid */
          }
        });
        return extracted;
      } catch {
        return [];
      }
    };

    if (parsed.data.mode === "sitemap") {
      // Strict sitemap mode: Only include URLs declared in the website's sitemap.xml
      try {
        const robots = await fetchRobotsTxt(baseUrl);
        const sitemap = await fetchSitemap(baseUrl, robots.sitemaps);
        if (sitemap.exists && sitemap.urls.length > 0) {
          for (const rawUrl of sitemap.urls) {
            try {
              const norm = normalizeUrl(rawUrl);
              if (isSameDomain(norm, baseUrl) && isIndexableUrl(norm)) {
                urls.add(norm);
              }
            } catch {
              /* ignore bad url */
            }
          }
        }
      } catch (e) {
        console.warn("Strict sitemap discovery failed", e);
      }
    } else {
      // General Domain Crawl mode: Crawl internal pages strictly within the target domain
      try {
        const level1Links = await extractLinksFromPage(baseUrl);
        for (const u of level1Links) {
          if (urls.size >= MAX_DISCOVERY_LIMIT) break;
          urls.add(u);
        }

        // Depth 2: Crawl discovered internal listing/category pages strictly on target website
        const candidates = Array.from(urls).filter((u) => u !== baseUrl);
        const hubCandidates = candidates.filter((u) => {
          const path = new URL(u).pathname.toLowerCase();
          return /\/(blog|blogs|course|courses|product|products|post|posts|news|article|articles|category|categories|case_study|case-study|case_studies|services|docs)\b/i.test(path);
        });

        const pagesToCrawl = [
          ...hubCandidates,
          ...candidates.filter((u) => !hubCandidates.includes(u)),
        ].slice(0, 25);

        await Promise.all(
          pagesToCrawl.map(async (hubUrl) => {
            if (urls.size >= MAX_DISCOVERY_LIMIT) return;
            const level2Links = await extractLinksFromPage(hubUrl);
            for (const u of level2Links) {
              if (urls.size >= MAX_DISCOVERY_LIMIT) break;
              urls.add(u);
            }
          })
        );
      } catch (e) {
        console.warn("General domain crawl failed", e);
      }
    }

    const sampled = smartSampleUrls(Array.from(urls), MAX_DISCOVERY_LIMIT);
    return Response.json({ urls: sampled });
  } catch (error) {
    return Response.json(
      { error: "Failed to discover pages" },
      { status: 500 }
    );
  }
}
