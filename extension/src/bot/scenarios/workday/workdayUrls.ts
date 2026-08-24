/** DOM-free Workday URL helpers (usable from content script and side panel). */

/** Tenant careers hosts (acme.wd5.myworkdayjobs.com). */
export function isWorkdayJobUrl(url: string): boolean {
  return /\.wd\d+\.myworkdayjobs\.com/i.test(url);
}

/**
 * Planned-maintenance outage page. Tenant careers redirect here when Workday
 * is down — treat as job closed (same as a removed posting).
 * https://community.workday.com/maintenance-page?d=0&s=&e=
 */
export function isWorkdayMaintenanceUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (!/^(?:www\.)?community\.workday\.com$/i.test(parsed.hostname)) return false;
    return /^\/maintenance-page\/?$/i.test(parsed.pathname);
  } catch {
    return /community\.workday\.com\/maintenance-page/i.test(url);
  }
}

export function matchesWorkdayUrl(url: string): boolean {
  return isWorkdayJobUrl(url) || isWorkdayMaintenanceUrl(url);
}
