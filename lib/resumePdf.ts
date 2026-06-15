/**
 * Shared HTML → PDF pipeline for resume templates (Puppeteer).
 * Fixes multi-page gaps caused by page-break-inside: avoid on large experience blocks,
 * double margins, and missing print media emulation.
 */

const RESUME_PDF_PRINT_CSS = `<style id="interviewly-pdf-print">
@page {
  size: A4;
  margin: 16mm;
}

html,
body {
  margin: 0 !important;
  padding: 0 !important;
  background: #fff !important;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.resume {
  max-width: none !important;
  margin: 0 auto !important;
  padding: 0 !important;
}

/* Whole roles with many bullets must split across pages (avoid = huge bottom gaps). */
.experience-item,
.education-item,
.certification-item {
  page-break-inside: auto !important;
  break-inside: auto !important;
}

.experience-header,
.education-header,
.certification-header,
.section-title {
  break-after: avoid;
  page-break-after: avoid;
}

.description-list li {
  break-inside: avoid;
  page-break-inside: avoid;
  orphans: 2;
  widows: 2;
}

.skill-block {
  break-inside: avoid;
  page-break-inside: avoid;
}
</style>`;

/** Inject print/PDF overrides into compiled resume HTML. Safe to call multiple times. */
export function prepareResumeHtmlForPdf(html: string): string {
  if (html.includes('id="interviewly-pdf-print"')) return html;
  if (html.includes("</head>")) {
    return html.replace("</head>", `${RESUME_PDF_PRINT_CSS}</head>`);
  }
  if (html.trimStart().startsWith("<!DOCTYPE") || html.trimStart().startsWith("<html")) {
    return html;
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8">${RESUME_PDF_PRINT_CSS}</head><body>${html}</body></html>`;
}

/** Render prepared resume HTML to an A4 PDF buffer. */
export async function renderResumeHtmlToPdf(html: string): Promise<Buffer> {
  const fullHtml = prepareResumeHtmlForPdf(html);
  const puppeteer = await import("puppeteer");
  const browser = await puppeteer.default.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });
  try {
    const page = await browser.newPage();
    await page.setContent(fullHtml, { waitUntil: "load", timeout: 60_000 });
    await page.evaluate(() => document.fonts.ready);
    await page.emulateMediaType("print");
    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: "0", right: "0", bottom: "0", left: "0" },
    });
    return Buffer.from(pdfBuffer);
  } finally {
    await browser.close();
  }
}
