import type { AuditCategory } from "@/types/audit.types";
import { CATEGORY_LABELS, FRAMEWORK_CHECKPOINTS, TOTAL_CHECKPOINTS } from "@/data/framework";

const CATEGORY_ORDER = Object.keys(CATEGORY_LABELS) as AuditCategory[];

export function getCheckpointCatalogRows(): Array<[string, string, string, string]> {
  return FRAMEWORK_CHECKPOINTS.map((cp) => [
    String(cp.id),
    cp.name,
    CATEGORY_LABELS[cp.category],
    cp.priority.toUpperCase(),
  ]);
}

export function renderCheckpointCatalogBody(): string {
  let md = `This audit evaluates sites against the following Metaminds SEO Check framework:\n\n`;

  for (const category of CATEGORY_ORDER) {
    const items = FRAMEWORK_CHECKPOINTS.filter((cp) => cp.category === category);
    if (items.length === 0) continue;

    md += `### ${CATEGORY_LABELS[category]}\n\n`;
    for (const cp of items) {
      md += `- **#${cp.id}** ${cp.name} _(${cp.priority})_\n`;
    }
    md += `\n`;
  }

  return md;
}

export function renderCheckpointCatalogMarkdown(): string {
  return `## Audit Checklist (${TOTAL_CHECKPOINTS} checkpoints)\n\n${renderCheckpointCatalogBody()}`;
}
