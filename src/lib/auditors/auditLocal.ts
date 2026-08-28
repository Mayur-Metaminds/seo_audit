/**
 * Local SEO auditor — business type, NAP consistency, LocalBusiness schema, reviews, doorway risk.
 */

import type { CheckResult, CrawledPage } from "@/types/audit.types";
import type { CrawlResult } from "@/lib/crawler/siteCrawler";
import { parseHtml, resolvePageJsonLd, collectJsonLdTypes } from "@/lib/utils/html";
import { findSchemaObjects, hasSchemaProperty } from "@/data/schemaDeprecations";
import { makeResult } from "./makeResult";
import { findHomepage } from "@/lib/crawler/siteCrawler";

export type LocalBusinessKind = "brick-and-mortar" | "sab" | "hybrid" | "none";

const LOCAL_SIGNALS = [
  /localbusiness|restaurant|dentist|attorney|lawyer|plumber|hvac|chiropractor|realestateagent|store/i,
  /\b(?:open(?:ing)? hours|store hours|visit us|our location|get directions|book (?:an )?appointment)\b/i,
  /\b(?:suite|ste\.?|floor)\s*\d+/i,
];

const INDUSTRY_TYPES: { pattern: RegExp; schema: string; label: string }[] = [
  { pattern: /restaurant|cafe|bistro|diner|pizza/i, schema: "Restaurant", label: "restaurant" },
  { pattern: /dentist|dental|orthodont/i, schema: "Dentist", label: "healthcare" },
  { pattern: /lawyer|attorney|law firm|legal/i, schema: "Attorney", label: "legal" },
  { pattern: /plumb|hvac|electr|roof|contractor|handyman/i, schema: "HomeAndConstructionBusiness", label: "home-services" },
  { pattern: /hotel|motel|inn\b|lodging/i, schema: "Hotel", label: "lodging" },
  { pattern: /gym|fitness|yoga studio/i, schema: "ExerciseGym", label: "fitness" },
];

function extractPhone(text: string): string[] {
  const phones = text.match(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)\d{3,4}[\s.-]?\d{3,4}/g) || [];
  return [...new Set(phones.map((p) => p.replace(/\s+/g, " ").trim()))].filter((p) => p.replace(/\D/g, "").length >= 10);
}

function extractEmails(text: string): string[] {
  return [...new Set(text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [])];
}

function normalizePhone(p: string): string {
  return p.replace(/\D/g, "").replace(/^1/, "");
}

function normalizeName(n: string): string {
  return n.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function detectLocalBusiness(pages: CrawledPage[], seedUrl: string): {
  kind: LocalBusinessKind;
  industry: string | null;
  suggestedSchema: string | null;
  signals: string[];
} {
  const homepage = findHomepage(pages, seedUrl) || pages[0];
  if (!homepage) return { kind: "none", industry: null, suggestedSchema: null, signals: [] };

  const $ = parseHtml(homepage.html);
  const text = $.text();
  const schemas = resolvePageJsonLd(homepage);
  const types = collectJsonLdTypes(schemas).join(" ");
  const signals: string[] = [];

  let hasAddress = false;
  let hasMap = false;
  let hasPhone = extractPhone(text).length > 0;
  let hasLocalSchema = /localbusiness|restaurant|store|dentist|attorney|medicalclinic/i.test(types);

  $('[itemprop="address"], address, .address, .location').each(() => {
    hasAddress = true;
  });
  if (/streetAddress|postalCode|addressLocality/.test(JSON.stringify(schemas))) hasAddress = true;
  if ($("iframe[src*='google.com/maps'], iframe[src*='maps.google'], a[href*='google.com/maps'], a[href*='maps.app.goo.gl']").length) {
    hasMap = true;
    signals.push("Google Maps embed/link");
  }
  if (hasLocalSchema) signals.push("LocalBusiness schema");
  if (hasAddress) signals.push("Address markup/text");
  if (hasPhone) signals.push("Phone number");

  for (const re of LOCAL_SIGNALS) {
    if (re.test(text) || re.test(types)) signals.push(re.source.slice(0, 40));
  }

  let industry: string | null = null;
  let suggestedSchema: string | null = null;
  for (const ind of INDUSTRY_TYPES) {
    if (ind.pattern.test(text) || ind.pattern.test(types)) {
      industry = ind.label;
      suggestedSchema = ind.schema;
      break;
    }
  }

  const localScore = [hasAddress, hasMap, hasPhone, hasLocalSchema, signals.length >= 2].filter(Boolean).length;
  if (localScore < 2 && !hasLocalSchema) {
    return { kind: "none", industry, suggestedSchema, signals: [...new Set(signals)].slice(0, 6) };
  }

  // SAB: phone/service area but weak physical address
  if (hasPhone && !hasAddress && !hasMap) {
    return { kind: "sab", industry, suggestedSchema: suggestedSchema || "ProfessionalService", signals: [...new Set(signals)] };
  }
  if (hasAddress && hasPhone) {
    return {
      kind: hasMap ? "hybrid" : "brick-and-mortar",
      industry,
      suggestedSchema: suggestedSchema || "LocalBusiness",
      signals: [...new Set(signals)],
    };
  }
  return { kind: "brick-and-mortar", industry, suggestedSchema: suggestedSchema || "LocalBusiness", signals: [...new Set(signals)] };
}

function napFromSchema(schemas: unknown[]): { name?: string; phone?: string; address?: string } {
  const local = [
    ...findSchemaObjects(schemas, "LocalBusiness"),
    ...findSchemaObjects(schemas, "Organization"),
    ...findSchemaObjects(schemas, "Restaurant"),
    ...findSchemaObjects(schemas, "Store"),
  ];
  if (local.length === 0) return {};
  const obj = local[0];
  const name = typeof obj.name === "string" ? obj.name : undefined;
  const phone = typeof obj.telephone === "string" ? obj.telephone : undefined;
  let address: string | undefined;
  if (typeof obj.address === "string") address = obj.address;
  else if (obj.address && typeof obj.address === "object") {
    const a = obj.address as Record<string, unknown>;
    address = [a.streetAddress, a.addressLocality, a.addressRegion, a.postalCode].filter(Boolean).join(", ");
  }
  return { name, phone, address };
}

export function auditLocalSeo(crawl: CrawlResult, seedUrl: string): CheckResult[] {
  const checks: CheckResult[] = [];
  const detection = detectLocalBusiness(crawl.pages, seedUrl);
  const homepage = findHomepage(crawl.pages, seedUrl) || crawl.pages[0];

  // #66 Business type / GBP signals
  if (detection.kind === "none") {
    checks.push(
      makeResult(66, "na", 0, 5, "No strong local-business signals — Local SEO checks skipped", {
        evidence: detection.signals.length ? detection.signals : ["No NAP / Maps / LocalBusiness signals on homepage"],
        confidence: "medium",
      })
    );
    checks.push(makeResult(67, "na", 0, 5, "NAP check skipped (not a local business)", {}));
    checks.push(makeResult(68, "na", 0, 5, "Local schema subtype check skipped", {}));
    checks.push(makeResult(72, "na", 0, 5, "Review schema check skipped (not local/product focused)", {}));
    checks.push(makeResult(73, "na", 0, 5, "Multi-location doorway check skipped", {}));
    return checks;
  }

  checks.push(
    makeResult(
      66,
      "pass",
      5,
      5,
      `Local business detected (${detection.kind}${detection.industry ? `, ${detection.industry}` : ""})`,
      {
        evidence: detection.signals.slice(0, 8),
        recommendation:
          detection.kind === "sab"
            ? "Service-area business: emphasize service areas, phone, and VirtualLocation / areaServed in schema."
            : "Ensure Google Business Profile categories, photos, hours, and posts stay complete.",
        confidence: "medium",
      }
    )
  );

  // #67 NAP consistency
  if (homepage) {
    const $ = parseHtml(homepage.html);
    const text = $.text();
    const schemas = resolvePageJsonLd(homepage);
    const schemaNap = napFromSchema(schemas);
    const phones = extractPhone(text);
    const pagePhone = phones[0];
    const addressEl = $("address").first().text().trim() || $('[itemprop="streetAddress"]').text().trim();

    const mismatches: string[] = [];
    if (schemaNap.phone && pagePhone) {
      if (normalizePhone(schemaNap.phone) !== normalizePhone(pagePhone)) {
        mismatches.push(`Phone mismatch: page "${pagePhone}" vs schema "${schemaNap.phone}"`);
      }
    } else if (!schemaNap.phone && !pagePhone) {
      mismatches.push("No phone found in page or schema");
    }
    if (schemaNap.address && addressEl) {
      const a = normalizeName(schemaNap.address).slice(0, 20);
      const b = normalizeName(addressEl).slice(0, 20);
      if (a && b && a !== b && !normalizeName(schemaNap.address).includes(b.slice(0, 10))) {
        mismatches.push("Address text may disagree between visible page and schema");
      }
    } else if (!schemaNap.address && !addressEl && detection.kind !== "sab") {
      mismatches.push("No clear address in page or schema");
    }

    if (mismatches.length === 0 && (schemaNap.phone || pagePhone)) {
      checks.push(
        makeResult(67, "pass", 5, 5, "NAP signals consistent across page and schema", {
          evidence: [
            schemaNap.name ? `Name: ${schemaNap.name}` : "",
            pagePhone || schemaNap.phone ? `Phone: ${pagePhone || schemaNap.phone}` : "",
            schemaNap.address || addressEl ? `Address: ${schemaNap.address || addressEl}` : "",
          ].filter(Boolean),
          confidence: "medium",
        })
      );
    } else if (mismatches.some((m) => m.includes("mismatch"))) {
      checks.push(
        makeResult(67, "fail", 1, 5, "NAP inconsistency between page content and schema", {
          evidence: mismatches,
          recommendation: "Use identical Name, Address, Phone everywhere (site, schema, GBP, citations).",
          isGenuineSeoIssue: true,
          confidence: "medium",
        })
      );
    } else {
      checks.push(
        makeResult(67, "warn", 3, 5, "Incomplete NAP signals for local SEO", {
          evidence: mismatches,
          recommendation: "Add consistent name, address (if applicable), and phone in visible HTML + LocalBusiness schema.",
          solutionCode: `{
  "@type": "LocalBusiness",
  "name": "Your Business",
  "telephone": "+1-555-0100",
  "address": {
    "@type": "PostalAddress",
    "streetAddress": "123 Main St",
    "addressLocality": "Austin",
    "addressRegion": "TX",
    "postalCode": "78701"
  }
}`,
          confidence: "medium",
        })
      );
    }

    // #68 Local schema subtype
    const types = collectJsonLdTypes(schemas);
    const hasLocal = types.some((t) =>
      /localbusiness|restaurant|store|dentist|attorney|medical|hotel|professional/i.test(t)
    );
    const specific = detection.suggestedSchema;
    const hasSpecific = specific ? types.some((t) => t.toLowerCase() === specific.toLowerCase()) : hasLocal;

    if (hasSpecific) {
      checks.push(
        makeResult(68, "pass", 5, 5, `Local schema present (${types.filter((t) => /local|restaurant|store|dentist|attorney|hotel|medical|professional/i.test(t)).join(", ") || "LocalBusiness"})`, {
          evidence: types.slice(0, 8),
        })
      );
    } else if (hasLocal) {
      checks.push(
        makeResult(68, "warn", 3, 5, `Generic local schema — consider subtype ${specific || "per industry"}`, {
          evidence: types.slice(0, 8),
          recommendation: `Use the most specific Schema.org type (e.g. ${specific || "Restaurant / Dentist / Attorney"}).`,
        })
      );
    } else {
      checks.push(
        makeResult(68, "fail", 1, 5, `Missing LocalBusiness schema (suggested: ${specific || "LocalBusiness"})`, {
          recommendation: "Add industry-specific LocalBusiness JSON-LD with NAP, hours, and geo.",
          solutionCode: `{
  "@context": "https://schema.org",
  "@type": "${specific || "LocalBusiness"}",
  "name": "…",
  "address": { "@type": "PostalAddress", "streetAddress": "…", "addressLocality": "…", "postalCode": "…" },
  "telephone": "…",
  "openingHoursSpecification": []
}`,
          isGenuineSeoIssue: true,
        })
      );
    }

    // #72 Review / aggregateRating
    const hasAgg = types.some((t) => /aggregaterating/i.test(t)) || findSchemaObjects(schemas, "AggregateRating").length > 0;
    const hasReview = findSchemaObjects(schemas, "Review").length > 0;
    const localObjs = findSchemaObjects(schemas, "LocalBusiness");
    const embeddedRating = localObjs.some((o) => hasSchemaProperty(o, "aggregateRating"));

    if (hasAgg || embeddedRating || hasReview) {
      checks.push(
        makeResult(72, "pass", 5, 5, "Review / AggregateRating schema present", {
          evidence: [hasAgg || embeddedRating ? "aggregateRating" : "", hasReview ? "Review" : ""].filter(Boolean),
        })
      );
    } else {
      checks.push(
        makeResult(72, "warn", 3, 5, "No AggregateRating / Review schema — local pack social proof weaker", {
          recommendation: "If you have genuine reviews, add aggregateRating (never fabricate ratings).",
          solutionCode: `"aggregateRating": {
  "@type": "AggregateRating",
  "ratingValue": "4.8",
  "reviewCount": "126"
}`,
        })
      );
    }
  }

  // #73 Multi-location doorway detection
  const locationLike = crawl.pages.filter((p) =>
    /\/(location|locations|branch|branches|city|cities|near-me|store|stores)\//i.test(p.finalUrl) ||
    /\/[a-z]{2}\/[a-z-]+\/?$/i.test(new URL(p.finalUrl).pathname)
  );
  const locationCount = crawl.allDiscoveredUrls.filter((u) =>
    /location|branch|store-locator|\/stores\//i.test(u)
  ).length;

  if (locationCount >= 50) {
    checks.push(
      makeResult(73, "fail", 1, 5, `High multi-location URL count (${locationCount}) — doorway-page risk`, {
        evidence: [`Discovered location-like URLs: ${locationCount}`, `Sampled in crawl: ${locationLike.length}`],
        recommendation:
          "Ensure each location page has unique content (≥50% unique), real NAP, and local proof. Avoid thin city doorway templates.",
        isGenuineSeoIssue: true,
      })
    );
  } else if (locationCount >= 30) {
    checks.push(
      makeResult(73, "warn", 3, 5, `Many location URLs (${locationCount}) — verify unique content (swap test)`, {
        evidence: [`Location-like URLs: ${locationCount}`],
        recommendation: "Run a swap test: if city name swaps are the only difference, enrich with unique local content.",
      })
    );
  } else if (locationCount >= 2) {
    checks.push(
      makeResult(73, "pass", 5, 5, `Multi-location footprint looks manageable (${locationCount} location URLs)`, {
        evidence: [`Location-like URLs: ${locationCount}`],
      })
    );
  } else {
    checks.push(
      makeResult(73, "pass", 5, 5, "No multi-location doorway pattern detected", {
        evidence: ["Fewer than 2 location-style URLs discovered"],
      })
    );
  }

  void extractEmails;

  return checks;
}
