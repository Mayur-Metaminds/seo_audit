import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import type { AuditReport } from "@/types/audit.types";
import { generateMarkdownReport, type ReportExportVariant } from "@/lib/audit/reportExport";

function parseInlineRuns(text: string): TextRun[] {
  const runs: TextRun[] = [];
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith("**") && part.endsWith("**")) {
      runs.push(new TextRun({ text: part.slice(2, -2), bold: true }));
    } else {
      runs.push(new TextRun({ text: part }));
    }
  }
  return runs.length > 0 ? runs : [new TextRun({ text })];
}

function parseTableRow(line: string): string[] {
  return line
    .split("|")
    .map((c) => c.trim())
    .filter((_, i, arr) => i > 0 && i < arr.length - 1);
}

function isTableSeparator(line: string): boolean {
  return /^\|[\s\-:|]+\|$/.test(line.trim());
}

function markdownToDocument(markdown: string): Document {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const children: (Paragraph | Table)[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed === "---") {
      i++;
      continue;
    }

    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      const headerCells = parseTableRow(trimmed);
      i++;
      if (i < lines.length && isTableSeparator(lines[i])) i++;

      const rows: TableRow[] = [
        new TableRow({
          children: headerCells.map(
            (cell) =>
              new TableCell({
                width: { size: 100 / Math.max(headerCells.length, 1), type: WidthType.PERCENTAGE },
                children: [new Paragraph({ children: [new TextRun({ text: cell, bold: true })] })],
              })
          ),
        }),
      ];

      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const cells = parseTableRow(lines[i].trim());
        if (cells.length > 0) {
          rows.push(
            new TableRow({
              children: cells.map(
                (cell) =>
                  new TableCell({
                    width: { size: 100 / Math.max(cells.length, 1), type: WidthType.PERCENTAGE },
                    children: [new Paragraph({ children: parseInlineRuns(cell.replace(/`/g, "")) })],
                  })
              ),
            })
          );
        }
        i++;
      }

      children.push(new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } }));
      children.push(new Paragraph({ text: "" }));
      continue;
    }

    if (trimmed.startsWith("#### ")) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_4,
          children: parseInlineRuns(trimmed.slice(5)),
        })
      );
      i++;
      continue;
    }

    if (trimmed.startsWith("### ")) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          children: parseInlineRuns(trimmed.slice(4)),
        })
      );
      i++;
      continue;
    }

    if (trimmed.startsWith("## ")) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          children: parseInlineRuns(trimmed.slice(3)),
        })
      );
      i++;
      continue;
    }

    if (trimmed.startsWith("# ")) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          children: parseInlineRuns(trimmed.slice(2)),
        })
      );
      i++;
      continue;
    }

    if (trimmed.startsWith("- ")) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          children: parseInlineRuns(trimmed.slice(2)),
        })
      );
      i++;
      continue;
    }

    if (/^\d+\.\s/.test(trimmed)) {
      children.push(
        new Paragraph({
          children: parseInlineRuns(trimmed.replace(/^\d+\.\s/, "")),
        })
      );
      i++;
      continue;
    }

    if (trimmed.startsWith("_") && trimmed.endsWith("_")) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: trimmed.slice(1, -1), italics: true })],
        })
      );
      i++;
      continue;
    }

    children.push(new Paragraph({ children: parseInlineRuns(trimmed) }));
    i++;
  }

  return new Document({
    sections: [{ properties: {}, children }],
  });
}

export async function generateDocxReport(
  report: AuditReport,
  variant: ReportExportVariant = "full"
): Promise<Uint8Array> {
  const markdown = generateMarkdownReport(report, variant);
  const doc = markdownToDocument(markdown);
  const buffer = await Packer.toBuffer(doc);
  return new Uint8Array(buffer);
}
