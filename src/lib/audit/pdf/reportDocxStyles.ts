/** Word-safe CSS — literal colors only, no flex/grid/CSS variables. */
export function buildDocxReportStyles(): string {
  return `
body.docx-body {
  margin: 0;
  padding: 0;
  background-color: #ebe4f3;
  color: #1f2430;
  font-family: Calibri, Arial, sans-serif;
  font-size: 10pt;
  line-height: 1.45;
}

.docx-cover {
  background-color: #ebe4f3;
  page-break-after: always;
  text-align: center;
  padding: 36pt 32pt 40pt;
}

.cover-inner { text-align: center; }
.cover-logo-block { text-align: center; margin: 0 0 20pt; }
.cover-logo-block img.logo { width: 140pt; height: 140pt; display: block; margin: 0 auto; }
.cover-logo-block img.wordmark { height: 48pt; width: auto; display: block; margin: 8pt auto 0; }
.cover-main { text-align: center; margin: 0 0 20pt; }
.cover-main h1 { font-size: 24pt; color: #2e0d54; font-weight: 700; margin: 0 0 8pt; }
.cover-subtitle { font-size: 12pt; font-weight: 600; margin: 0 0 10pt; }
.cover-meta { font-size: 9.5pt; color: #5c6470; margin: 0; }
.cover-footer {
  margin-top: 24pt;
  padding-top: 16pt;
  border-top: 1pt solid #D4C9E0;
  font-size: 9.5pt;
  text-align: center;
}
.cover-footer strong { color: #2e0d54; font-weight: 700; }

h1, h2, h3, h4, .title-font, .section-num {
  color: #2e0d54;
  font-weight: 700;
  font-family: Calibri, Arial, sans-serif;
}
h1 { font-size: 24pt; line-height: 1.15; margin: 0 0 8pt; }
h2, .section-num { font-size: 14pt; margin: 0 0 8pt; padding-bottom: 4pt; border-bottom: 2pt solid #E8E0F0; }
h3, .page-group-title { font-size: 11pt; margin: 12pt 0 6pt; color: #5b2d8b; }

p { margin: 0 0 8pt; }
p.lead { font-size: 10.5pt; font-weight: 600; }
p.section-intro, .muted { color: #5c6470; }

.report-section { margin-bottom: 14pt; }
.section-start { page-break-before: always; }

table { width: 100%; border-collapse: collapse; font-size: 9pt; }
thead th {
  background-color: #2e0d54;
  color: #ffffff;
  font-weight: 700;
  text-align: left;
  padding: 6pt 8pt;
  font-size: 8.5pt;
  border: 1pt solid #2e0d54;
}
tbody td {
  padding: 5pt 8pt;
  border-bottom: 1pt solid #D4C9E0;
  vertical-align: top;
  background-color: #faf8fc;
}
tbody tr:nth-child(even) td { background-color: #f3eef8; }

.docx-panel-wrap {
  width: 100%;
  border-collapse: collapse;
  border: 1.5pt solid #D4C9E0;
  background-color: #ffffff;
  margin: 8pt 0 12pt;
}
.docx-panel-wrap td { padding: 0; background-color: #ffffff; border: none; }

.finding-card {
  background-color: #ffffff;
  border: 1.5pt solid #D4C9E0;
  padding: 8pt 10pt;
  margin: 0 0 8pt;
  page-break-inside: avoid;
}
.finding-card.fail { border-color: #E8A09A; }
.finding-card.warn { border-color: #E8CF9A; }
.finding-card.pass { border-color: #A8DCC0; }

.badge {
  display: inline-block;
  font-size: 7pt;
  font-weight: 700;
  letter-spacing: 0.04em;
  padding: 2pt 5pt;
  text-transform: uppercase;
  margin-right: 4pt;
}
.badge.fail { background-color: #fde8e6; color: #d93025; }
.badge.warn { background-color: #fff4df; color: #9a6700; }
.badge.pass { background-color: #e6f4ea; color: #0f9d58; }
.badge.critical { background-color: #d93025; color: #ffffff; }
.badge.high { background-color: #5b2d8b; color: #ffffff; }
.badge.medium { background-color: #7b6b93; color: #ffffff; }
.badge.low { background-color: #a89bb8; color: #ffffff; }

.status-pill {
  display: inline-block;
  font-size: 7.5pt;
  font-weight: 700;
  padding: 2pt 6pt;
  text-transform: uppercase;
}
.status-pill.critical { background-color: #fde8e6; color: #d93025; }
.status-pill.good { background-color: #e6f4ea; color: #0f9d58; }
.status-pill.warn { background-color: #fff4df; color: #9a6700; }

.finding-title { font-size: 9.5pt; font-weight: 700; color: #2e0d54; }
.finding-body { font-size: 9pt; }
.evidence-list { margin: 6pt 0 0 16pt; font-size: 8.5pt; color: #5c6470; }

.num { text-align: right; }
.center { text-align: center; }
.avoid-break { page-break-inside: avoid; }
`;
}
