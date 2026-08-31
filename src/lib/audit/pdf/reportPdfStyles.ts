import type { ReportAssetKey } from "@/lib/audit/pdf/assets";

export function buildReportPdfStyles(
  assets: Record<ReportAssetKey, string>,
  opts: { cover?: boolean; docx?: boolean } = {}
): string {
  const isCover = opts.cover === true;
  const isDocx = opts.docx === true;
  /* Body pages inset content via @page padding. Cover must stay exactly one page. */
  const pagePadding = isCover || isDocx ? "" : "padding-top: 20mm; padding-bottom: 20mm;";
  const pageMargin = isCover || isDocx ? "0" : "0mm 15mm";
  const pageBlock = isDocx
    ? ""
    : `@page {
  size: A4;
  margin: ${pageMargin};
  ${pagePadding}
  background: url("${assets.pageA}") top center / 210mm 297mm no-repeat;
}`;

  return `
@import url("https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700;800&family=Nunito:wght@400;500;600;700&display=swap");

:root {
  --brand-purple: #2e0d54;
  --brand-violet: #5b2d8b;
  --brand-lilac: #f3eef8;
  --text: #1f2430;
  --muted: #5c6470;
  --line: rgba(46, 13, 84, 0.12);
  --pass: #0f9d58;
  --warn: #e6a017;
  --fail: #d93025;
  --table-head: #2e0d54;
  --table-stripe: rgba(255, 255, 255, 0.55);
  --box-border: 1.5px solid rgba(46, 13, 84, 0.14);
  --cover-bg: url("${assets.cover}");
  --page-a-bg: url("${assets.pageA}");
  --page-b-bg: url("${assets.pageB}");
}

* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: none !important;
}

${pageBlock}

html {
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

body {
  font-family: "Nunito", sans-serif;
  font-size: 10pt;
  line-height: 1.45;
  color: var(--text);
  margin: 0;
}

body.cover-body {
  margin: 0;
  padding: 0;
}

/* Content inset comes from @page margin (per page). Header/footer drawn via pdf-lib. */
body.report-body {
  padding: 0;
}

h1, h2, h3, h4, .title-font {
  font-family: "Montserrat", sans-serif;
  color: var(--brand-purple);
  margin: 0 0 8px;
  font-weight: 700;
}

h1 { font-size: 28pt; line-height: 1.15; }
h2 { font-size: 16pt; margin-top: 0; }
h3 { font-size: 12pt; margin-top: 18px; }
h4 { font-size: 10.5pt; margin-top: 14px; }

p { margin: 0 0 8px; }
.muted { color: var(--muted); }
.lead { font-size: 10.5pt; font-weight: 500; }

.report-section {
  margin-bottom: 18px;
}

.section-start {
  page-break-before: always;
}

.section-start:first-child {
  page-break-before: auto;
}

.checklist-category {
  page-break-after: avoid;
  break-after: avoid-page;
  margin-top: 16px;
}

/* Short tables — rounded card */
.table-panel {
  background: rgba(255, 255, 255, 0.9);
  border-radius: 8px;
  border: var(--box-border);
  margin: 10px 0 14px;
  box-shadow: 0 1px 8px rgba(46, 13, 84, 0.06);
  page-break-inside: auto;
}

/* Long / multi-page tables — no overflow clip so thead repeats correctly */
.table-flow {
  margin: 6px 0 12px;
  page-break-inside: auto;
}

.table-flow table,
.table-panel table {
  width: 100%;
  border-collapse: collapse;
  margin: 0;
  font-size: 9pt;
}

.table-flow thead {
  display: table-header-group;
}

.table-flow tbody {
  display: table-row-group;
}

.table-flow tbody tr {
  page-break-inside: auto;
  break-inside: auto;
}

.table-flow tbody td {
  background: rgba(255, 255, 255, 0.82);
}

.table-flow tbody tr:nth-child(even) td {
  background: rgba(255, 255, 255, 0.68);
}

table {
  width: 100%;
  border-collapse: collapse;
  margin: 0;
  font-size: 9pt;
  page-break-inside: auto;
}

.table-panel table { margin: 0; }

thead {
  display: table-header-group;
}

thead th {
  background: var(--table-head);
  color: #fff;
  font-family: "Montserrat", sans-serif;
  font-weight: 600;
  text-align: left;
  padding: 8px 10px;
  font-size: 8.5pt;
  letter-spacing: 0.02em;
}

tbody td {
  padding: 7px 10px;
  border-bottom: 1px solid var(--line);
  vertical-align: top;
  background: rgba(255, 255, 255, 0.72);
}

tbody tr:nth-child(even) td { background: var(--table-stripe); }
tbody tr:last-child td { border-bottom: none; }

.table-panel tbody tr {
  page-break-inside: avoid;
  break-inside: avoid;
}

.cover-page {
  width: 210mm;
  height: 297mm;
  max-height: 297mm;
  position: relative;
  background: transparent;
  overflow: hidden;
  margin: 0;
  padding: 0;
  page-break-after: avoid;
  break-after: avoid-page;
}

.cover-inner {
  height: 100%;
  max-height: 297mm;
  padding: 14mm 18mm 16mm;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  box-sizing: border-box;
}

.cover-logo-block {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  margin: 0 0 10mm;
  flex-shrink: 0;
}

.cover-logo-block img.logo {
  width: 185px;
  height: 185px;
  object-fit: contain;
}

.cover-logo-block img.wordmark {
  height: 64px;
  width: auto;
  object-fit: contain;
  margin-top: 12px;
}

.cover-main {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  align-items: center;
  max-width: 160mm;
  width: 100%;
  margin-bottom: 8mm;
}

.cover-main h1 {
  font-size: 30pt;
  margin-bottom: 10px;
}

.cover-subtitle {
  font-family: "Nunito", sans-serif;
  font-size: 13pt;
  font-weight: 600;
  color: var(--text);
  margin-bottom: 12px;
}

.cover-meta {
  font-size: 9.5pt;
  color: var(--muted);
  max-width: 155mm;
}

.cover-footer {
  margin-top: auto;
  flex-shrink: 0;
  padding-top: 8mm;
  border-top: 1px solid var(--line);
  font-size: 9.5pt;
  width: 100%;
  max-width: 160mm;
  text-align: center;
}

.cover-footer strong {
  font-family: "Montserrat", sans-serif;
  color: var(--brand-purple);
}

.page-body {
  padding: 0;
}

.section-num {
  font-family: "Montserrat", sans-serif;
  font-size: 16pt;
  font-weight: 700;
  color: var(--brand-purple);
  margin: 0 0 10px;
  padding-bottom: 6px;
  border-bottom: 2px solid rgba(46, 13, 84, 0.12);
}

.section-intro {
  margin-bottom: 14px;
  color: var(--text);
  font-size: 10pt;
}

/* ── Executive summary panel ── */
.exec-panel {
  background: rgba(255, 255, 255, 0.92);
  border: var(--box-border);
  border-radius: 10px;
  overflow: hidden;
  margin: 12px 0 16px;
  page-break-inside: avoid;
  box-shadow: 0 2px 12px rgba(46, 13, 84, 0.08);
}

.exec-panel-body {
  padding: 16px 18px 14px;
}

.exec-primary {
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  gap: 20px;
  align-items: center;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--line);
  margin-bottom: 14px;
}

.exec-score-label {
  font-family: "Montserrat", sans-serif;
  font-size: 7.5pt;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--muted);
  margin-bottom: 6px;
}

.exec-score-main {
  display: flex;
  align-items: baseline;
  gap: 4px;
}

.exec-score-value {
  font-family: "Montserrat", sans-serif;
  font-size: 32pt;
  font-weight: 800;
  line-height: 1;
  color: var(--brand-purple);
}

.exec-score-max {
  font-family: "Montserrat", sans-serif;
  font-size: 14pt;
  font-weight: 600;
  color: var(--muted);
}

.exec-score-percent {
  font-family: "Montserrat", sans-serif;
  font-size: 13pt;
  font-weight: 700;
  color: var(--brand-violet);
  margin-top: 4px;
}

.exec-grade-pill {
  display: inline-block;
  font-family: "Montserrat", sans-serif;
  font-size: 11pt;
  font-weight: 700;
  padding: 6px 14px;
  border-radius: 20px;
  color: #fff;
  margin-bottom: 6px;
}

.exec-grade-pill.elite { background: var(--pass); }
.exec-grade-pill.good { background: #1d9bf0; }
.exec-grade-pill.needs-work { background: var(--warn); color: #3d2e00; }
.exec-grade-pill.critical { background: var(--fail); }

.exec-grade-detail {
  font-size: 9pt;
  color: var(--muted);
}

.exec-secondary {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
}

.exec-stat {
  background: var(--brand-lilac);
  border: var(--box-border);
  border-radius: 8px;
  padding: 10px 12px;
  text-align: center;
}

.exec-stat-value {
  display: block;
  font-family: "Montserrat", sans-serif;
  font-size: 18pt;
  font-weight: 800;
  line-height: 1.1;
  color: var(--brand-purple);
}

.exec-stat-value.fail { color: var(--fail); }
.exec-stat-value.warn { color: #9a6700; }
.exec-stat-value.neutral { color: var(--brand-violet); }

.exec-stat-label {
  display: block;
  font-family: "Montserrat", sans-serif;
  font-size: 7.5pt;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--muted);
  margin-top: 4px;
}

.metrics-table {
  background: rgba(255, 255, 255, 0.88);
  border-radius: 8px;
  border: var(--box-border);
}

.num { text-align: right; white-space: nowrap; }
.center { text-align: center; }

.status-pill {
  display: inline-block;
  font-family: "Montserrat", sans-serif;
  font-size: 7.5pt;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 12px;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.status-pill.critical { background: #fde8e6; color: var(--fail); }
.status-pill.good { background: #e6f4ea; color: var(--pass); }
.status-pill.warn { background: #fff4df; color: #9a6700; }

.status-critical { color: var(--fail); font-weight: 700; }
.status-good { color: var(--pass); font-weight: 700; }
.status-warn { color: var(--warn); font-weight: 700; }

.finding-card {
  background: rgba(255, 255, 255, 0.92);
  border: var(--box-border);
  border-radius: 6px;
  padding: 10px 12px;
  margin: 0 0 10px;
  page-break-inside: avoid;
  break-inside: avoid;
}

.finding-card.fail { border-color: rgba(217, 48, 37, 0.35); }
.finding-card.warn { border-color: rgba(230, 160, 23, 0.4); }
.finding-card.pass { border-color: rgba(15, 157, 88, 0.35); }

.finding-head {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  margin-bottom: 6px;
}

.badge {
  display: inline-block;
  font-family: "Montserrat", sans-serif;
  font-size: 7pt;
  font-weight: 700;
  letter-spacing: 0.04em;
  padding: 2px 6px;
  border-radius: 3px;
  text-transform: uppercase;
}

.badge.fail { background: #fde8e6; color: var(--fail); }
.badge.warn { background: #fff4df; color: #9a6700; }
.badge.pass { background: #e6f4ea; color: var(--pass); }
.badge.critical { background: var(--fail); color: #fff; }
.badge.high { background: #5b2d8b; color: #fff; }
.badge.medium { background: #7b6b93; color: #fff; }
.badge.low { background: #a89bb8; color: #fff; }

.finding-title {
  font-family: "Montserrat", sans-serif;
  font-size: 9.5pt;
  font-weight: 700;
  color: var(--brand-purple);
}

.finding-body { font-size: 9pt; }
.finding-body strong { font-family: "Montserrat", sans-serif; }

.evidence-list {
  margin: 6px 0 0 16px;
  padding: 0;
  font-size: 8.5pt;
  color: var(--muted);
}

.page-group-title {
  font-family: "Montserrat", sans-serif;
  font-size: 10pt;
  font-weight: 700;
  color: var(--brand-violet);
  margin: 14px 0 6px;
}

.compact-table td.path {
  font-size: 8pt;
  word-break: break-all;
  max-width: 68mm;
}

.avoid-break {
  page-break-inside: avoid;
  break-inside: avoid;
}

tfoot tr td {
  background: rgba(46, 13, 84, 0.06) !important;
  font-weight: 700;
}
${isDocx ? `
/* Word / DOCX — same branded layout as PDF */
body.docx-body {
  font-family: "Nunito", Calibri, sans-serif;
  color: #1f2430;
  background-color: #ebe4f3;
}
.docx-cover {
  page-break-after: always;
  background-color: #ebe4f3;
  background-image: url("${assets.pageA}");
  background-repeat: no-repeat;
  background-position: top center;
  background-size: cover;
  min-height: 26cm;
  padding: 14mm 18mm 16mm;
  text-align: center;
}
.docx-body-main {
  background-color: #ebe4f3;
  background-image: url("${assets.pageA}");
  background-repeat: no-repeat;
  background-position: top center;
  background-size: cover;
  padding: 0 3mm;
}
thead th {
  background-color: #2e0d54;
  color: #ffffff;
}
.exec-panel {
  background-color: #ffffff;
  border: 1.5px solid rgba(46, 13, 84, 0.14);
}
.exec-stat {
  background-color: #f3eef8;
  border: 1.5px solid rgba(46, 13, 84, 0.14);
}
.table-panel, .finding-card, .metrics-table {
  background-color: rgba(255, 255, 255, 0.92);
  border: 1.5px solid rgba(46, 13, 84, 0.14);
}
.finding-card.fail { border-color: rgba(217, 48, 37, 0.35); }
.finding-card.warn { border-color: rgba(230, 160, 23, 0.4); }
.finding-card.pass { border-color: rgba(15, 157, 88, 0.35); }
.badge.fail { background-color: #fde8e6; color: #d93025; }
.badge.warn { background-color: #fff4df; color: #9a6700; }
.badge.pass { background-color: #e6f4ea; color: #0f9d58; }
.badge.critical { background-color: #d93025; color: #ffffff; }
.badge.high { background-color: #5b2d8b; color: #ffffff; }
.badge.medium { background-color: #7b6b93; color: #ffffff; }
.badge.low { background-color: #a89bb8; color: #ffffff; }
.exec-grade-pill.elite { background-color: #0f9d58; color: #ffffff; }
.exec-grade-pill.good { background-color: #1d9bf0; color: #ffffff; }
.exec-grade-pill.needs-work { background-color: #e6a017; color: #3d2e00; }
.exec-grade-pill.critical { background-color: #d93025; color: #ffffff; }
.status-pill.critical { background-color: #fde8e6; color: #d93025; }
.status-pill.good { background-color: #e6f4ea; color: #0f9d58; }
.status-pill.warn { background-color: #fff4df; color: #9a6700; }
.section-start { page-break-before: always; }
` : ""}
`;
}

