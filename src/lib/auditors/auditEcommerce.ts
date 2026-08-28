/**
 * E-commerce SEO — Product schema, merchant properties, variants, IPTC AI labels.
 */

import type { CheckResult, CrawledPage } from "@/types/audit.types";
import type { CrawlResult } from "@/lib/crawler/siteCrawler";
import { getImages, getTitle, parseHtml, resolvePageJsonLd, collectJsonLdTypes } from "@/lib/utils/html";
import { findSchemaObjects, hasSchemaProperty } from "@/data/schemaDeprecations";
import { makeResult } from "./makeResult";

function isProductUrl(url: string, title: string, types: string[]): boolean {
  if (types.some((t) => /product|offer|aggregateoffer/i.test(t))) return true;
  if (/\/(product|products|p|dp|sku|item)\//i.test(url)) return true;
  if (/add to cart|buy now|in stock|out of stock|sku:/i.test(title)) return true;
  return false;
}

function pageLooksEcommerce(pages: CrawledPage[]): boolean {
  let hits = 0;
  for (const p of pages.slice(0, 20)) {
    const $ = parseHtml(p.html);
    const types = collectJsonLdTypes(resolvePageJsonLd(p));
    if (isProductUrl(p.finalUrl, getTitle($), types)) hits++;
    if (/add to (?:bag|cart)|checkout|shopify|woocommerce/i.test(p.html)) hits++;
  }
  return hits >= 2;
}

export function auditEcommercePage(page: CrawledPage, siteIsEcommerce: boolean): CheckResult[] {
  const checks: CheckResult[] = [];
  const url = page.finalUrl;
  const $ = parseHtml(page.html);
  const schemas = resolvePageJsonLd(page);
  const types = collectJsonLdTypes(schemas);
  const title = getTitle($);
  const isProduct = isProductUrl(url, title, types);

  if (!isProduct) {
    return [
      makeResult(69, "na", 0, 5, "Not a product page — Product schema checks skipped", {
        scope: "page",
        affectedUrls: [url],
      }),
      makeResult(70, "na", 0, 5, "Product variant check skipped", { scope: "page", affectedUrls: [url] }),
      makeResult(75, "na", 0, 5, "IPTC AI label check skipped (non-product)", { scope: "page", affectedUrls: [url] }),
    ];
  }

  const products = findSchemaObjects(schemas, "Product");
  const offers = [
    ...findSchemaObjects(schemas, "Offer"),
    ...findSchemaObjects(schemas, "AggregateOffer"),
  ];

  // #69 Product merchant properties
  if (products.length === 0) {
    checks.push(
      makeResult(69, "fail", 0, 5, "Product page missing Product JSON-LD schema", {
        scope: "page",
        affectedUrls: [url],
        recommendation: "Add Product + Offer schema with price, currency, availability, and merchant return/shipping where applicable.",
        solutionCode: `{
  "@context": "https://schema.org",
  "@type": "Product",
  "name": "…",
  "image": ["…"],
  "description": "…",
  "sku": "…",
  "brand": { "@type": "Brand", "name": "…" },
  "offers": {
    "@type": "Offer",
    "url": "${url}",
    "priceCurrency": "USD",
    "price": "29.99",
    "availability": "https://schema.org/InStock",
    "hasMerchantReturnPolicy": { "@type": "MerchantReturnPolicy", "returnPolicyCategory": "https://schema.org/MerchantReturnFiniteReturnWindow", "merchantReturnDays": 30 },
    "shippingDetails": { "@type": "OfferShippingDetails", "shippingRate": { "@type": "MonetaryAmount", "value": "0", "currency": "USD" } }
  }
}`,
        isGenuineSeoIssue: true,
        confidence: "high",
      })
    );
  } else {
    const product = products[0];
    const offer =
      offers[0] ||
      (product.offers && typeof product.offers === "object" && !Array.isArray(product.offers)
        ? (product.offers as Record<string, unknown>)
        : Array.isArray(product.offers)
          ? (product.offers[0] as Record<string, unknown>)
          : null);

    const missing: string[] = [];
    if (!hasSchemaProperty(product, "name")) missing.push("name");
    if (!hasSchemaProperty(product, "image")) missing.push("image");
    if (!offer) missing.push("offers");
    else {
      if (!hasSchemaProperty(offer, "price") && !hasSchemaProperty(offer, "lowPrice")) missing.push("offers.price");
      if (!hasSchemaProperty(offer, "priceCurrency")) missing.push("offers.priceCurrency");
      if (!hasSchemaProperty(offer, "availability")) missing.push("offers.availability");
    }

    const merchantExtras: string[] = [];
    if (offer) {
      if (!hasSchemaProperty(offer, "hasMerchantReturnPolicy") && !hasSchemaProperty(product, "hasMerchantReturnPolicy")) {
        merchantExtras.push("hasMerchantReturnPolicy");
      }
      if (!hasSchemaProperty(offer, "shippingDetails")) merchantExtras.push("shippingDetails");
    }

    // EU energyEfficiencyClass — only warn if EU signals
    const euSignal = /\b(?:EUR|€|EU energy|energyEfficiencyClass)\b/i.test(page.html);
    if (euSignal && !hasSchemaProperty(product, "hasEnergyConsumptionDetails") && !/"energyEfficiencyClass"/.test(JSON.stringify(product))) {
      merchantExtras.push("energyEfficiencyClass (EU)");
    }

    if (missing.length > 0) {
      checks.push(
        makeResult(69, "fail", 1, 5, `Product schema incomplete: missing ${missing.join(", ")}`, {
          scope: "page",
          affectedUrls: [url],
          evidence: missing,
          recommendation: "Add required Product/Offer properties for Merchant listings eligibility.",
          isGenuineSeoIssue: true,
        })
      );
    } else if (merchantExtras.length > 0) {
      checks.push(
        makeResult(69, "warn", 3, 5, `Product schema OK but missing merchant extras: ${merchantExtras.join(", ")}`, {
          scope: "page",
          affectedUrls: [url],
          evidence: merchantExtras,
          recommendation: "Add hasMerchantReturnPolicy and shippingDetails for Google Merchant rich results.",
          solutionCode: `"hasMerchantReturnPolicy": {
  "@type": "MerchantReturnPolicy",
  "applicableCountry": "US",
  "returnPolicyCategory": "https://schema.org/MerchantReturnFiniteReturnWindow",
  "merchantReturnDays": 30
},
"shippingDetails": {
  "@type": "OfferShippingDetails",
  "shippingRate": { "@type": "MonetaryAmount", "value": "4.99", "currency": "USD" },
  "deliveryTime": { "@type": "ShippingDeliveryTime", "handlingTime": { "@type": "QuantitativeValue", "minValue": 0, "maxValue": 1, "unitCode": "DAY" } }
}`,
        })
      );
    } else {
      checks.push(
        makeResult(69, "pass", 5, 5, "Product schema includes core and merchant properties", {
          scope: "page",
          affectedUrls: [url],
          evidence: [`Product + Offer validated`, types.slice(0, 6).join(", ")],
        })
      );
    }
  }

  // #70 Variants
  const hasVariant =
    /ProductGroup|isVariantOf|hasVariant|variesBy/i.test(JSON.stringify(schemas)) ||
    $("select[name*='option'], [data-variant], .product-variant, [class*='variant']").length > 0;
  const variantUi = $("select[name*='option'], [data-variant], .swatch, [class*='variant']").length > 0;

  if (variantUi && !/ProductGroup|isVariantOf|hasVariant/i.test(JSON.stringify(schemas))) {
    checks.push(
      makeResult(70, "warn", 3, 5, "Product variants in UI but missing ProductGroup / hasVariant schema", {
        scope: "page",
        affectedUrls: [url],
        recommendation: "Mark up variants with ProductGroup + hasVariant / isVariantOf.",
        solutionCode: `{
  "@type": "ProductGroup",
  "name": "…",
  "productGroupID": "…",
  "variesBy": ["https://schema.org/size", "https://schema.org/color"],
  "hasVariant": [{ "@type": "Product", "sku": "…", "color": "Blue", "offers": { "@type": "Offer", "price": "29.99", "priceCurrency": "USD" } }]
}`,
      })
    );
  } else if (hasVariant) {
    checks.push(
      makeResult(70, "pass", 5, 5, "Product variant markup or UI signals present", {
        scope: "page",
        affectedUrls: [url],
      })
    );
  } else {
    checks.push(
      makeResult(70, "pass", 5, 5, "Single-SKU product (no variant markup required)", {
        scope: "page",
        affectedUrls: [url],
      })
    );
  }

  // #75 IPTC AI labels on product images (heuristic via HTML metadata)
  const images = getImages($);
  const html = page.html;
  const hasIptcAi =
    /DigitalSourceType|trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia|iptc/i.test(html) ||
    /ai-generated|ai_generated|synthetic/i.test(html);

  if (images.length === 0) {
    checks.push(
      makeResult(75, "warn", 3, 5, "Product page has no indexable images for IPTC check", {
        scope: "page",
        affectedUrls: [url],
      })
    );
  } else if (hasIptcAi) {
    checks.push(
      makeResult(75, "pass", 5, 5, "AI-media labeling signals detected near product imagery", {
        scope: "page",
        affectedUrls: [url],
        evidence: ["IPTC DigitalSourceType / algorithmic media markers found"],
      })
    );
  } else {
    checks.push(
      makeResult(
        75,
        siteIsEcommerce ? "manual" : "na",
        0,
        5,
        "Verify IPTC AI labels if product images are AI-generated",
        {
          scope: "page",
          affectedUrls: [url],
          evidence: [
            `${images.length} image(s) on page`,
            "If using generative AI product imagery, tag with IPTC DigitalSourceType TrainedAlgorithmicMedia",
          ],
          recommendation:
            "For AI-generated product photos, embed IPTC metadata (TrainedAlgorithmicMedia) and disclose appropriately.",
          seoImpact: "informational",
        }
      )
    );
  }

  // Review schema on product — checkpoint 72 may also fire from local; add product-specific via evidence on 69 if needed
  const hasReview =
    findSchemaObjects(schemas, "AggregateRating").length > 0 ||
    findSchemaObjects(schemas, "Review").length > 0 ||
    products.some((p) => hasSchemaProperty(p, "aggregateRating") || hasSchemaProperty(p, "review"));

  if (!hasReview && products.length > 0) {
    // Soft note on 69 evidence
    const c69 = checks.find((c) => c.checkpointId === 69);
    if (c69) {
      c69.evidence = [...(c69.evidence || []), "Consider AggregateRating/Review when genuine reviews exist"];
    }
  }

  return checks;
}

export function auditEcommerceSite(crawl: CrawlResult): { siteIsEcommerce: boolean; reviewCheck: CheckResult } {
  const siteIsEcommerce = pageLooksEcommerce(crawl.pages);
  // Site-level review schema presence for product-ish sites
  let hasReview = false;
  for (const p of crawl.pages) {
    const schemas = resolvePageJsonLd(p);
    if (findSchemaObjects(schemas, "AggregateRating").length || findSchemaObjects(schemas, "Review").length) {
      hasReview = true;
      break;
    }
  }

  if (!siteIsEcommerce) {
    return {
      siteIsEcommerce: false,
      reviewCheck: makeResult(72, "na", 0, 5, "Review schema check deferred (site not detected as e-commerce/local)", {}),
    };
  }

  return {
    siteIsEcommerce: true,
    reviewCheck: hasReview
      ? makeResult(72, "pass", 5, 5, "Review / AggregateRating schema found on site", {})
      : makeResult(72, "warn", 3, 5, "E-commerce site missing Review/AggregateRating schema on sampled pages", {
          recommendation: "Add genuine aggregateRating on product pages that have reviews.",
        }),
  };
}
