/**
 * Schema.org / Google rich-result deprecation ruleset.
 * Types Google retired or reduced support for — using them wastes effort and may confuse parsers.
 */

export type SchemaStatus = "active" | "deprecated" | "dataset-only" | "limited";

export interface SchemaDeprecationRule {
  type: string;
  status: SchemaStatus;
  retiredDate?: string;
  reason: string;
  alternative?: string;
}

export const SCHEMA_DEPRECATIONS: SchemaDeprecationRule[] = [
  {
    type: "HowTo",
    status: "deprecated",
    retiredDate: "2023-09-13",
    reason: "Google retired HowTo rich results worldwide.",
    alternative: "Use clear step lists in HTML; keep HowTo only if other platforms need it.",
  },
  {
    type: "FAQPage",
    status: "limited",
    retiredDate: "2023-08-08",
    reason: "FAQ rich results limited to government and health authority sites.",
    alternative: "Keep visible FAQ content; FAQPage schema rarely yields rich results for most sites.",
  },
  {
    type: "SpecialAnnouncement",
    status: "deprecated",
    retiredDate: "2022-07-31",
    reason: "COVID-era SpecialAnnouncement rich results retired.",
  },
  {
    type: "CourseInfo",
    status: "limited",
    reason: "Course rich results have narrow eligibility; CourseInfo is not broadly supported.",
    alternative: "Use Course with provider, name, and description when eligible.",
  },
  {
    type: "VehicleListing",
    status: "deprecated",
    reason: "Vehicle listing rich results discontinued for most regions.",
    alternative: "Use Product or Car with standard Offer properties.",
  },
  {
    type: "ClaimReview",
    status: "limited",
    reason: "ClaimReview is restricted to approved fact-check publishers.",
  },
  {
    type: "PracticeProblem",
    status: "dataset-only",
    reason: "Practice Problem markup is dataset/education-specific, not general rich results.",
  },
  {
    type: "Book",
    status: "limited",
    reason: "Book Actions / book rich results have limited eligibility.",
    alternative: "Use Book with name, author, isbn when distributing via partner programs.",
  },
];

export const DEPRECATED_TYPE_SET = new Set(
  SCHEMA_DEPRECATIONS.filter((r) => r.status === "deprecated" || r.status === "dataset-only").map((r) =>
    r.type.toLowerCase()
  )
);

export function getDeprecationRule(type: string): SchemaDeprecationRule | undefined {
  const key = type.replace(/^schema:/i, "").trim();
  return SCHEMA_DEPRECATIONS.find((r) => r.type.toLowerCase() === key.toLowerCase());
}

/** Required properties for Google-eligible rich result types (subset). */
export interface SchemaTypeRequirements {
  type: string;
  required: string[];
  recommended: string[];
}

export const SCHEMA_REQUIRED_PROPS: SchemaTypeRequirements[] = [
  {
    type: "Organization",
    required: ["name"],
    recommended: ["url", "logo", "sameAs", "contactPoint"],
  },
  {
    type: "LocalBusiness",
    required: ["name", "address"],
    recommended: ["telephone", "openingHours", "geo", "image", "url", "priceRange"],
  },
  {
    type: "Product",
    required: ["name"],
    recommended: ["image", "description", "offers", "sku", "brand", "aggregateRating", "review"],
  },
  {
    type: "Offer",
    required: ["priceCurrency", "price"],
    recommended: ["availability", "url", "priceValidUntil", "shippingDetails", "hasMerchantReturnPolicy"],
  },
  {
    type: "Article",
    required: ["headline"],
    recommended: ["image", "datePublished", "dateModified", "author", "publisher"],
  },
  {
    type: "NewsArticle",
    required: ["headline"],
    recommended: ["image", "datePublished", "dateModified", "author", "publisher"],
  },
  {
    type: "BlogPosting",
    required: ["headline"],
    recommended: ["image", "datePublished", "dateModified", "author", "publisher"],
  },
  {
    type: "BreadcrumbList",
    required: ["itemListElement"],
    recommended: [],
  },
  {
    type: "WebSite",
    required: ["name", "url"],
    recommended: ["potentialAction"],
  },
  {
    type: "Person",
    required: ["name"],
    recommended: ["url", "image", "jobTitle", "sameAs"],
  },
  {
    type: "FAQPage",
    required: ["mainEntity"],
    recommended: [],
  },
  {
    type: "AggregateRating",
    required: ["ratingValue"],
    recommended: ["reviewCount", "ratingCount", "bestRating", "worstRating"],
  },
  {
    type: "Review",
    required: ["itemReviewed", "author", "reviewRating"],
    recommended: ["datePublished", "reviewBody"],
  },
  {
    type: "VideoObject",
    required: ["name", "thumbnailUrl", "uploadDate"],
    recommended: ["description", "contentUrl", "embedUrl", "duration"],
  },
  {
    type: "Event",
    required: ["name", "startDate", "location"],
    recommended: ["endDate", "image", "description", "offers", "organizer"],
  },
];

export function getTypeRequirements(type: string): SchemaTypeRequirements | undefined {
  const key = type.replace(/^schema:/i, "").trim();
  return SCHEMA_REQUIRED_PROPS.find((r) => r.type.toLowerCase() === key.toLowerCase());
}

/** Recursively collect @type strings from a JSON-LD node. */
export function extractTypesFromNode(node: unknown, out: string[] = []): string[] {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const item of node) extractTypesFromNode(item, out);
    return out;
  }
  const obj = node as Record<string, unknown>;
  const t = obj["@type"];
  if (typeof t === "string") out.push(t);
  else if (Array.isArray(t)) {
    for (const x of t) if (typeof x === "string") out.push(x);
  }
  for (const v of Object.values(obj)) {
    if (v && typeof v === "object") extractTypesFromNode(v, out);
  }
  return out;
}

/** Check if a property path exists on a JSON-LD object (shallow + one-level nested). */
export function hasSchemaProperty(obj: Record<string, unknown>, prop: string): boolean {
  if (prop in obj && obj[prop] != null && obj[prop] !== "") return true;
  // Check nested Offer / address style
  for (const v of Object.values(obj)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const nested = v as Record<string, unknown>;
      if (prop in nested && nested[prop] != null && nested[prop] !== "") return true;
    }
    if (Array.isArray(v)) {
      for (const item of v) {
        if (item && typeof item === "object" && prop in (item as object)) {
          const val = (item as Record<string, unknown>)[prop];
          if (val != null && val !== "") return true;
        }
      }
    }
  }
  return false;
}

/** Find first object matching @type in schemas tree. */
export function findSchemaObjects(schemas: unknown[], type: string): Record<string, unknown>[] {
  const results: Record<string, unknown>[] = [];
  const target = type.toLowerCase();

  function walk(node: unknown) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    const t = obj["@type"];
    const types = typeof t === "string" ? [t] : Array.isArray(t) ? t.filter((x): x is string => typeof x === "string") : [];
    if (types.some((x) => x.replace(/^schema:/i, "").toLowerCase() === target)) {
      results.push(obj);
    }
    // @graph
    if (obj["@graph"]) walk(obj["@graph"]);
    for (const v of Object.values(obj)) {
      if (v && typeof v === "object") walk(v);
    }
  }

  for (const s of schemas) walk(s);
  return results;
}
