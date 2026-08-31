import * as cheerio from "cheerio";
import JSZip from "jszip";
import { buildDocxReportStyles } from "@/lib/audit/pdf/reportDocxStyles";

const BRAND = {
  purple: "#2e0d54",
  violet: "#5b2d8b",
  lilac: "#f3eef8",
  pageBg: "#ebe4f3",
  text: "#1f2430",
  muted: "#5c6470",
  line: "#D4C9E0",
  white: "#ffffff",
  pass: "#0f9d58",
  warn: "#e6a017",
  fail: "#d93025",
};

const BOX_BORDER = `1.5pt solid ${BRAND.line}`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function replaceExecPanel($: cheerio.CheerioAPI, panel: any): void {
  const $panel = $(panel);
  const scoreValue = $panel.find(".exec-score-value").text().trim();
  const scoreMax = $panel.find(".exec-score-max").text().trim();
  const scorePercent = $panel.find(".exec-score-percent").text().trim();
  const gradePill = $panel.find(".exec-grade-pill");
  const gradeText = gradePill.text().trim();
  const gradeClass = (gradePill.attr("class") || "").split(/\s+/).pop() || "";
  const gradeDetail = $panel.find(".exec-grade-detail").text().trim();

  const gradeColors: Record<string, string> = {
    elite: `background-color:${BRAND.pass}; color:#ffffff;`,
    good: "background-color:#1d9bf0; color:#ffffff;",
    "needs-work": `background-color:${BRAND.warn}; color:#3d2e00;`,
    critical: `background-color:${BRAND.fail}; color:#ffffff;`,
  };

  const stats = $panel.find(".exec-stat").toArray();
  const statCells = stats
    .map((stat) => {
      const value = $(stat).find(".exec-stat-value").text().trim();
      const label = $(stat).find(".exec-stat-label").text().trim();
      const valueClass = ($(stat).find(".exec-stat-value").attr("class") || "").split(" ").pop() || "";
      const valueColor =
        valueClass === "fail" ? BRAND.fail : valueClass === "warn" ? "#9a6700" : BRAND.violet;
      return `<td style="width:25%; background-color:${BRAND.lilac}; border:${BOX_BORDER}; padding:8pt; text-align:center; vertical-align:top;">
        <p style="margin:0 0 4pt; font-size:16pt; font-weight:700; color:${valueColor};">${value}</p>
        <p style="margin:0; font-size:7.5pt; font-weight:600; letter-spacing:0.06em; text-transform:uppercase; color:${BRAND.muted};">${label}</p>
      </td>`;
    })
    .join("");

  const tableHtml = `<table style="width:100%; border-collapse:collapse; border:${BOX_BORDER}; background-color:${BRAND.white}; margin:10pt 0 14pt;">
    <tr>
      <td style="width:55%; padding:12pt; border-bottom:1pt solid ${BRAND.line}; vertical-align:top;">
        <p style="margin:0 0 6pt; font-size:7.5pt; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; color:${BRAND.muted};">Overall Score</p>
        <p style="margin:0 0 4pt; font-size:28pt; font-weight:800; color:${BRAND.purple}; line-height:1;">${scoreValue}<span style="font-size:12pt; color:${BRAND.muted};">${scoreMax}</span></p>
        <p style="margin:0; font-size:12pt; font-weight:700; color:${BRAND.violet};">${scorePercent}</p>
      </td>
      <td style="width:45%; padding:12pt; border-bottom:1pt solid ${BRAND.line}; vertical-align:top;">
        <p style="margin:0 0 6pt; font-size:7.5pt; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; color:${BRAND.muted};">Grade</p>
        <p style="margin:0 0 6pt;"><span style="display:inline-block; font-size:10pt; font-weight:700; padding:4pt 10pt; ${gradeColors[gradeClass] || gradeColors.good}">${gradeText}</span></p>
        <p style="margin:0; font-size:9pt; color:${BRAND.muted};">${gradeDetail}</p>
      </td>
    </tr>
    <tr><td colspan="2" style="padding:10pt 12pt 12pt;"><table style="width:100%; border-collapse:separate; border-spacing:6pt;"><tr>${statCells}</tr></table></td></tr>
  </table>`;

  $panel.replaceWith(tableHtml);
}

/** Adapt branded report HTML for Word — safe transforms only (no cover/body table wraps). */
export function prepareHtmlForDocx(html: string): string {
  const $ = cheerio.load(html);

  $("style").replaceWith(`<style>${buildDocxReportStyles()}</style>`);

  $(".exec-panel").each((_, el) => replaceExecPanel($, el));

  $(".table-panel, .metrics-table").each((_, el) => {
    const $wrap = $(el);
    const tableHtml = $.html($wrap.find("table").first());
    $wrap.replaceWith(
      `<table class="docx-panel-wrap"><tr><td>${tableHtml}</td></tr></table>`
    );
  });

  return $.html();
}

export async function patchDocxPageBackground(docxBytes: Uint8Array): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(docxBytes);
  const docPath = "word/document.xml";
  const docFile = zip.file(docPath);
  if (!docFile) return docxBytes;

  let xml = await docFile.async("string");
  if (!xml.includes("<w:background")) {
    xml = xml.replace("<w:body>", `<w:background w:color="EBE4F3"/><w:body>`);
  }

  zip.file(docPath, xml);
  return zip.generateAsync({ type: "uint8array" });
}
