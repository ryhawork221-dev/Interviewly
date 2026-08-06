/** Host suffixes for ATS sites the extension auto-fill bot supports. */
export const BOT_APPLICATION_HOST_SUFFIXES = [
  "applytojob.com",
  "app.dover.com",
  "app.trinethire.com",
  "workable.com",
  "ats.rippling.com",
  "bamboohr.com",
  "breezy.hr",
  "careers-page.com",
  "freshteam.com",
  "greenhouse.io",
  "jobdiva.com",
  "jobs.ashbyhq.com",
  "jobs.dayforcehcm.com",
  "jobs.gem.com",
  "jobs.gusto.com",
  "jobs.jobvite.com",
  "jobs.lever.co",
  "myworkdayjobs.com",
  "recruitee.com",
  "recruiterflow.com",
  "smartrecruiters.com",
  "ultipro.com",
  "workforcenow.adp.com",
] as const;

/**
 * Recruitee offer URLs: `*.recruitee.com/o/[slug]` or custom career domains
 * that use the same `/o/[slug]` (and `/o/[slug]/c/new`) path shape.
 */
export function isRecruiteeJobUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return /^\/o\/[^/]+(?:\/c\/new)?\/?$/i.test(parsed.pathname);
  } catch {
    return /\/o\/[^/?#]+(?:\/c\/new)?/i.test(url);
  }
}

/** True when the original job post URL is on a domain the apply bot can handle. */
export function isBotSupportedJobUrl(url: string): boolean {
  const trimmed = url?.trim();
  if (!trimmed) return false;
  try {
    const host = new URL(trimmed).hostname.toLowerCase();
    if (
      BOT_APPLICATION_HOST_SUFFIXES.some(
        (suffix) => host === suffix || host.endsWith(`.${suffix}`)
      )
    ) {
      return true;
    }
    // Custom-domain Recruitee career sites (e.g. careers.superformula.com/o/…)
    return isRecruiteeJobUrl(trimmed);
  } catch {
    return false;
  }
}
