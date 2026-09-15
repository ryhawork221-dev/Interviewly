/** DOM-free JobDiva URL helpers (content script and side panel). */

function isJobdivaHost(hostname: string): boolean {
  return /(?:^|\.)jobdiva\.com$/i.test(hostname);
}

/**
 * Candidate portal SPA (`/portal/…`) and the classic JobRight apply link
 * (`/candidates/myjobs/openjob_outside.jsp?id=…`), which redirects into that SPA.
 */
export function matchesJobdivaUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (!isJobdivaHost(parsed.hostname)) return false;
    const path = parsed.pathname;
    return (
      /^\/portal(\/|$)/i.test(path) || /\/candidates\/myjobs\/openjob_outside\.jsp$/i.test(path)
    );
  } catch {
    return /jobdiva\.com\/(?:portal(?:\/|$)|candidates\/myjobs\/openjob_outside\.jsp)/i.test(url);
  }
}
