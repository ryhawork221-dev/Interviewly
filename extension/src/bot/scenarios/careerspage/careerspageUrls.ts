/** DOM-free careers-page.com (Manatal) URL helpers. */

function isCareersPageHost(hostname: string): boolean {
  return /(?:^|\.)careers-page\.com$/i.test(hostname);
}

/**
 * Classic path: `www.careers-page.com/[org]/job/[jobId](/apply)`
 * Tenant path: `[org].careers-page.com/jobs/[jobId](/apply)`
 */
export function matchesCareersPageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (!isCareersPageHost(parsed.hostname)) return false;
    const path = parsed.pathname;
    return (
      /^\/jobs\/[^/]+(?:\/apply)?\/?$/i.test(path) ||
      /^\/[^/]+\/job\/[^/]+(?:\/apply)?\/?$/i.test(path)
    );
  } catch {
    return (
      /(?:^|\.)careers-page\.com\/jobs\/[^/?#]+(?:\/apply)?/i.test(url) ||
      /careers-page\.com\/[^/]+\/job\/[^/?#]+(?:\/apply)?/i.test(url)
    );
  }
}
