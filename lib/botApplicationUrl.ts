/** Host suffixes for ATS sites the extension auto-fill bot supports. */
export const BOT_APPLICATION_HOST_SUFFIXES = [
  "applytojob.com",
  "app.dover.com",
  "workable.com",
  "ats.rippling.com",
  "bamboohr.com",
  "breezy.hr",
  "careers-page.com",
  "freshteam.com",
  "greenhouse.io",
  "jobdiva.com",
  "jobs.ashbyhq.com",
  "jobs.gem.com",
  "jobs.jobvite.com",
  "jobs.lever.co",
  "myworkdayjobs.com",
  "smartrecruiters.com",
  "workforcenow.adp.com"
] as const;

/** True when the original job post URL is on a domain the apply bot can handle. */
export function isBotSupportedJobUrl(url: string): boolean {
  const trimmed = url?.trim();
  if (!trimmed) return false;
  try {
    const host = new URL(trimmed).hostname.toLowerCase();
    return BOT_APPLICATION_HOST_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
  } catch {
    return false;
  }
}
