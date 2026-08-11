export interface UrlGroup {
  prefix: string; // e.g. "blogs", "case_study"
  urls: string[]; // array of full URLs
}

export interface GroupedUrlsResult {
  standaloneUrls: string[];
  groups: UrlGroup[];
}

/**
  Analyzes URL path prefixes (e.g. /blogs/slug, /case_study/slug)
  and groups dynamic patterns under dropdown categories for sampling.
 */
export function groupUrlsByPrefix(urls: string[]): GroupedUrlsResult {
  const groupsMap = new Map<string, string[]>();
  const standaloneUrls: string[] = [];

  const KNOWN_DYNAMIC_PREFIXES = new Set([
    "blog",
    "blogs",
    "case_study",
    "case-study",
    "case_studies",
    "case-studies",
    "product",
    "products",
    "item",
    "items",
    "doc",
    "docs",
    "article",
    "articles",
    "category",
    "categories",
    "service",
    "services",
    "news",
    "post",
    "posts",
    "portfolio",
    "page",
    "pages",
    "author",
    "authors",
    "tag",
    "tags",
    "team",
    "careers",
    "shop",
    "store",
  ]);

  for (const rawUrl of urls) {
    try {
      const parsed = new URL(rawUrl);
      const segments = parsed.pathname.split("/").filter(Boolean);

      if (segments.length === 0) {
        // Root domain URL
        standaloneUrls.push(rawUrl);
        continue;
      }

      const prefix = segments[0].toLowerCase();

      // If URL has multi-level slug (/prefix/slug) or matches dynamic prefix keyword
      if (segments.length >= 2 || KNOWN_DYNAMIC_PREFIXES.has(prefix)) {
        if (!groupsMap.has(prefix)) {
          groupsMap.set(prefix, []);
        }
        groupsMap.get(prefix)!.push(rawUrl);
      } else {
        standaloneUrls.push(rawUrl);
      }
    } catch {
      standaloneUrls.push(rawUrl);
    }
  }

  const groups: UrlGroup[] = [];
  for (const [prefix, groupUrls] of groupsMap.entries()) {
    const hasSubPages = groupUrls.some((u) => {
      try {
        return new URL(u).pathname.split("/").filter(Boolean).length >= 2;
      } catch {
        return false;
      }
    });

    // If a prefix has < 2 URLs AND no multi-level sub-pages (e.g., /careers),
    // treat it as a standalone page rather than a dynamic route category.
    if (groupUrls.length < 2 && !hasSubPages) {
      standaloneUrls.push(...groupUrls);
    } else {
      groups.push({ prefix, urls: groupUrls });
    }
  }

  return { standaloneUrls, groups };
}

/**
 * Ensures category-balanced representation across groups when sampling discovered URLs.
 * Prevents large categories (e.g. 500 products) from starving smaller categories (e.g. 50 blogs).
 */
export function smartSampleUrls(urls: string[], maxLimit = 1000): string[] {
  if (urls.length <= maxLimit) return urls;

  const { standaloneUrls, groups } = groupUrlsByPrefix(urls);
  const result = new Set<string>();

  // 1. Include all standalone/root URLs first
  for (const u of standaloneUrls) {
    result.add(u);
  }

  if (result.size >= maxLimit) return Array.from(result).slice(0, maxLimit);

  // 2. Guarantee a minimum allocation per prefix group so no category is starved
  const minPerGroup = 30;
  for (const group of groups) {
    const take = Math.min(group.urls.length, minPerGroup);
    for (let i = 0; i < take; i++) {
      if (result.size >= maxLimit) break;
      result.add(group.urls[i]);
    }
  }

  // 3. Distribute remaining space proportionally across larger groups
  if (result.size < maxLimit) {
    for (const group of groups) {
      for (const u of group.urls) {
        if (result.size >= maxLimit) break;
        result.add(u);
      }
    }
  }

  return Array.from(result);
}
