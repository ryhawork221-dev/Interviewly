import fs from "fs";
import os from "os";
import path from "path";

/**
 * Shared HTML → PDF pipeline for resume templates (Puppeteer).
 * Fixes multi-page gaps caused by unbreakable sections: page-break-inside: avoid on
 * large experience blocks, and CSS grid containers Chrome will not fragment.
 */

function ensurePuppeteerCacheDir(): void {
  if (!process.env.PUPPETEER_CACHE_DIR) {
    process.env.PUPPETEER_CACHE_DIR = path.join(os.homedir(), ".cache", "puppeteer");
  }
}

function findChromeInPuppeteerCache(): string | undefined {
  const cacheRoot = process.env.PUPPETEER_CACHE_DIR ?? path.join(os.homedir(), ".cache", "puppeteer");
  const chromeRoot = path.join(cacheRoot, "chrome");
  if (!fs.existsSync(chromeRoot)) return undefined;

  const entries = fs.readdirSync(chromeRoot, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const candidate = path.join(chromeRoot, entry.name, "chrome-win64", "chrome.exe");
    if (fs.existsSync(candidate)) return candidate;
    const linuxCandidate = path.join(chromeRoot, entry.name, "chrome-linux64", "chrome");
    if (fs.existsSync(linuxCandidate)) return linuxCandidate;
    const macCandidate = path.join(
      chromeRoot,
      entry.name,
      "chrome-mac-arm64",
      "Google Chrome for Testing.app",
      "Contents",
      "MacOS",
      "Google Chrome for Testing"
    );
    if (fs.existsSync(macCandidate)) return macCandidate;
  }
  return undefined;
}

function findSystemChrome(): string | undefined {
  const candidates: string[] = [];
  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA;
    if (localAppData) {
      candidates.push(path.join(localAppData, "Google", "Chrome", "Application", "chrome.exe"));
    }
    candidates.push(
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
    );
  } else if (process.platform === "darwin") {
    candidates.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Chromium.app/Contents/MacOS/Chromium"
    );
  } else {
    candidates.push("/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser");
  }
  return candidates.find((p) => fs.existsSync(p));
}

async function resolveChromeExecutable(puppeteer: typeof import("puppeteer")): Promise<string | undefined> {
  ensurePuppeteerCacheDir();
  try {
    const bundled = puppeteer.default.executablePath();
    if (bundled && fs.existsSync(bundled)) return bundled;
  } catch {
    // Fall through to manual discovery.
  }
  return findChromeInPuppeteerCache() ?? findSystemChrome();
}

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

/*
 * Chrome print will not split a CSS grid box. Combined with break-inside: avoid on a
 * whole job, the next section is pushed to a new page and the rest of the current
 * page stays blank. Single-column grids become normal flow so they can split.
 * Keep avoid only on short rows and individual bullets.
 */
.resume-section,
.section-content,
.entry,
.entry-main,
.skills,
.project-entry {
  display: block !important;
  overflow: visible !important;
}

.resume-section,
.section-content,
.entry,
.entry-main,
.skills,
.project-entry,
.experience-item,
.education-item,
.certification-item {
  break-inside: auto !important;
  page-break-inside: auto !important;
}

.resume-section > .section-label {
  margin-bottom: 9px !important;
}

.entry-meta {
  margin-top: 6px !important;
}

.experience-header,
.education-header,
.certification-header,
.section-title,
.section-label,
.entry-title,
.entry-company,
.project-name {
  break-after: avoid;
  page-break-after: avoid;
}

.description-list li,
.bullet-list li,
.position-item {
  break-inside: avoid;
  page-break-inside: avoid;
  orphans: 2;
  widows: 2;
}

.skill-block,
.skill-entry,
.education-entry,
.cert-entry {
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
  const executablePath = await resolveChromeExecutable(puppeteer);
  if (!executablePath) {
    throw new Error(
      "Chrome not found for PDF export. Run `npx puppeteer browsers install chrome` or install Google Chrome."
    );
  }
  const browser = await puppeteer.default.launch({
    headless: true,
    executablePath,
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
