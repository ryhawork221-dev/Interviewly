/** DOM-free BambooHR URL helpers (usable from content script and side panel). */

function bamboohrHostname(url: string): string | null {
  try {
    const parsed = new URL(url);
    return /\.bamboohr\.com$/i.test(parsed.hostname) ? parsed.hostname : null;
  } catch {
    return null;
  }
}

/** Tenant job page: https://[org].bamboohr.com/careers/[jobId] */
export function isBamboohrJobUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (!bamboohrHostname(url)) return false;
    return /^\/careers\/[^/]+/i.test(parsed.pathname);
  } catch {
    return /^https:\/\/[^/]+\.bamboohr\.com\/careers\/[^/?#]+/i.test(url);
  }
}

/**
 * Org careers listing (Current Openings). Closed/removed jobs redirect here
 * from /careers/[jobId] — treat as job closed.
 * https://cyberintelservice.bamboohr.com/careers
 */
export function isBamboohrCareersListUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (!bamboohrHostname(url)) return false;
    return /^\/careers\/?$/i.test(parsed.pathname);
  } catch {
    return /bamboohr\.com\/careers\/?(?:[?#]|$)/i.test(url);
  }
}

export function matchesBamboohrUrl(url: string): boolean {
  return isBamboohrJobUrl(url) || isBamboohrCareersListUrl(url);
}
