import { loadJobUrl, saveJobUrl } from "../../pageSession";

/**
 * Save the original Paycom job URL (prefer `/jobs/[id]`; skip password-reset pages).
 * Uses shared `botApply.jobUrl` so other ATS flows can reuse the same key.
 */
export function savePaycomJobUrl(url: string = location.href): void {
  if (/\/password-reset\//i.test(url)) return;

  const existing = loadJobUrl();
  // Keep an earlier job posting URL if we later land on /applications.
  if (existing && /\/jobs\//i.test(existing) && !/\/jobs\//i.test(url)) {
    return;
  }

  saveJobUrl(url);
}

export function loadPaycomJobUrl(): string | null {
  return loadJobUrl();
}
