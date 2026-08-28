/**
 * Deep schema validation: deprecation linting, required props, Microdata/RDFa.
 */

import type { CheckResult, CrawledPage } from "@/types/audit.types";
import { parseHtml, resolvePageJsonLd, collectJsonLdTypes } from "@/lib/utils/html";
import {
  extractTypesFromNode,
  findSchemaObjects,
  getDeprecationRule,
  getTypeRequirements,
  hasSchemaProperty,
  SCHEMA_DEPRECATIONS,
} from "@/data/schemaDeprecations";
import { makeResult } from "./makeResult";

function detectMicrodata($: ReturnType<typeof parseHtml>): { count: number; types: string[] } {
  const types: string[] = [];
  $("[itemscope]").each((_, el) => {
    const t = $(el).attr("itemtype") || "";
    if (t) types.push(t.replace(/^https?:\/\/schema\.org\//i, ""));
  });
  return { count: $("[itemscope]").length, types: [...new Set(types)].slice(0, 10) };
}

function detectRdfa($: ReturnType<typeof parseHtml>): { count: number; types: string[] } {
  const types: string[] = [];
  $("[typeof], [vocab]").each((_, el) => {
    const t = $(el).attr("typeof") || "";
    if (t) types.push(t);
  });
  return { count: $("[typeof]").length + $("[vocab]").length, types: [...new Set(types)].slice(0, 10) };
}

function isJsOnlySchema(page: CrawledPage): boolean {
  if (!page.rawHtml || !page.rendered) return false;
  const rawTypes = collectJsonLdTypes(resolvePageJsonLd({ html: page.rawHtml }));
  const renderedTypes = collectJsonLdTypes(resolvePageJsonLd(page));
  return rawTypes.length === 0 && renderedTypes.length > 0;
}

export function auditSchemaDeep(page: CrawledPage): CheckResult[] {
  const checks: CheckResult[] = [];
  const url = page.finalUrl;
  const $ = parseHtml(page.html);
  const schemas = resolvePageJsonLd(page);
  const types = collectJsonLdTypes(schemas);
  const allTypes: string[] = [];
  for (const s of schemas) extractTypesFromNode(s, allTypes);
  const uniqueTypes = [...new Set(allTypes.map((t) => t.replace(/^schema:/i, "")))];

  const micro = detectMicrodata($);
  const rdfa = detectRdfa($);

  // #58 Deprecation
  const deprecatedHits: { type: string; reason: string; date?: string }[] = [];
  const limitedHits: string[] = [];
  for (const t of uniqueTypes) {
    const rule = getDeprecationRule(t);
    if (!rule) continue;
    if (rule.status === "deprecated" || rule.status === "dataset-only") {
      deprecatedHits.push({ type: rule.type, reason: rule.reason, date: rule.retiredDate });
    } else if (rule.status === "limited") {
      limitedHits.push(rule.type);
    }
  }

  if (uniqueTypes.length === 0 && micro.count === 0 && rdfa.count === 0) {
    checks.push(
      makeResult(58, "na", 0, 5, "No schema types to lint for deprecation", {
        scope: "page",
        affectedUrls: [url],
      })
    );
  } else if (deprecatedHits.length > 0) {
    checks.push(
      makeResult(
        58,
        "fail",
        1,
        5,
        `Deprecated schema types detected: ${deprecatedHits.map((d) => d.type).join(", ")}`,
        {
          scope: "page",
          affectedUrls: [url],
          evidence: deprecatedHits.map(
            (d) => `${d.type}${d.date ? ` (retired ${d.date})` : ""}: ${d.reason}`
          ),
          recommendation: deprecatedHits
            .map((d) => {
              const alt = getDeprecationRule(d.type)?.alternative;
              return alt ? `${d.type} → ${alt}` : `Remove or replace ${d.type}`;
            })
            .join(" "),
          issueCode: `<script type="application/ld+json">
{"@type": "${deprecatedHits[0].type}", ...}
</script>`,
          solutionCode: `<!-- Replace deprecated ${deprecatedHits[0].type} with eligible types -->
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Article",
  "headline": "…",
  "dateModified": "2026-08-01",
  "author": { "@type": "Person", "name": "…" }
}
</script>`,
          isGenuineSeoIssue: true,
          confidence: "high",
        }
      )
    );
  } else if (limitedHits.length > 0) {
    checks.push(
      makeResult(
        58,
        "warn",
        3,
        5,
        `Limited-eligibility schema types: ${limitedHits.join(", ")}`,
        {
          scope: "page",
          affectedUrls: [url],
          evidence: limitedHits.map((t) => {
            const r = getDeprecationRule(t);
            return `${t}: ${r?.reason || "limited eligibility"}`;
          }),
          recommendation:
            "These types rarely produce rich results for most sites. Prefer visible content + eligible types (Article, Product, Organization, BreadcrumbList).",
          confidence: "high",
        }
      )
    );
  } else {
    checks.push(
      makeResult(58, "pass", 5, 5, `No deprecated schema types (${uniqueTypes.slice(0, 6).join(", ") || "microdata/rdfa only"})`, {
        scope: "page",
        affectedUrls: [url],
        evidence: [
          `Types: ${uniqueTypes.join(", ") || "none (JSON-LD)"}`,
          micro.count ? `Microdata nodes: ${micro.count}` : "No Microdata",
          rdfa.count ? `RDFa nodes: ${rdfa.count}` : "No RDFa",
        ],
      })
    );
  }

  // #59 Required property validation
  const missingByType: { type: string; missing: string[]; recommended: string[] }[] = [];
  const checkedTypes = new Set<string>();

  for (const t of uniqueTypes) {
    const req = getTypeRequirements(t);
    if (!req || checkedTypes.has(req.type)) continue;
    checkedTypes.add(req.type);
    const objs = findSchemaObjects(schemas, req.type);
    if (objs.length === 0) continue;
    const obj = objs[0];
    const missing = req.required.filter((p) => !hasSchemaProperty(obj, p));
    const recommendedMissing = req.recommended.filter((p) => !hasSchemaProperty(obj, p));
    if (missing.length > 0 || recommendedMissing.length >= 3) {
      missingByType.push({ type: req.type, missing, recommended: recommendedMissing.slice(0, 5) });
    }
  }

  if (uniqueTypes.length === 0) {
    checks.push(
      makeResult(59, "na", 0, 5, "No JSON-LD objects to validate properties", {
        scope: "page",
        affectedUrls: [url],
        evidence: [
          micro.count ? `Microdata present (${micro.types.join(", ") || micro.count}) — prefer JSON-LD` : "No Microdata",
          rdfa.count ? `RDFa present (${rdfa.types.join(", ") || rdfa.count})` : "No RDFa",
        ],
      })
    );
  } else if (missingByType.some((m) => m.missing.length > 0)) {
    const critical = missingByType.filter((m) => m.missing.length > 0);
    checks.push(
      makeResult(
        59,
        "fail",
        1,
        5,
        `Schema missing required properties: ${critical.map((m) => `${m.type} (${m.missing.join(", ")})`).join("; ")}`,
        {
          scope: "page",
          affectedUrls: [url],
          evidence: critical.flatMap((m) => [
            `${m.type} missing required: ${m.missing.join(", ")}`,
            m.recommended.length ? `${m.type} missing recommended: ${m.recommended.join(", ")}` : "",
          ]).filter(Boolean),
          recommendation: "Add required properties for each @type to qualify for rich results.",
          solutionCode: `{
  "@context": "https://schema.org",
  "@type": "${critical[0].type}",
  ${critical[0].missing.map((p) => `"${p}": "…"`).join(",\n  ")}
}`,
          isGenuineSeoIssue: true,
          confidence: "high",
        }
      )
    );
  } else if (missingByType.some((m) => m.recommended.length >= 3)) {
    const weak = missingByType.filter((m) => m.recommended.length >= 3);
    checks.push(
      makeResult(
        59,
        "warn",
        3,
        5,
        `Schema missing recommended properties: ${weak.map((m) => m.type).join(", ")}`,
        {
          scope: "page",
          affectedUrls: [url],
          evidence: weak.map((m) => `${m.type}: add ${m.recommended.join(", ")}`),
          recommendation: "Add recommended properties to improve rich-result eligibility.",
          confidence: "high",
        }
      )
    );
  } else {
    checks.push(
      makeResult(59, "pass", 5, 5, `Schema required properties present for ${[...checkedTypes].join(", ") || "detected types"}`, {
        scope: "page",
        affectedUrls: [url],
        evidence: [
          `Validated types: ${[...checkedTypes].join(", ") || uniqueTypes.slice(0, 5).join(", ")}`,
          isJsOnlySchema(page)
            ? "WARNING: Schema only appears after JS render — AI crawlers may miss it"
            : "Schema present in crawlable HTML",
        ],
      })
    );
  }

  // Extra evidence: JS-only schema warning attached via #59 message already; also surface Microdata preference
  if (isJsOnlySchema(page)) {
    // Downgrade confidence note — inject as warn on 59 if it was pass
    const last = checks[checks.length - 1];
    if (last?.checkpointId === 59 && last.status === "pass") {
      last.status = "warn";
      last.score = 3;
      last.message =
        "Schema required props OK, but JSON-LD only appears after JavaScript — AI crawlers and some bots may miss it";
      last.recommendation =
        "Emit JSON-LD in the initial HTML response (SSR/SSG), not only via client-side injection.";
      last.isGenuineSeoIssue = true;
    }
  }

  // Silence unused deprecation list reference for tree-shaking clarity
  void SCHEMA_DEPRECATIONS.length;

  return checks;
}
