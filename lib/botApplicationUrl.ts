/** Host suffixes for ATS sites the extension auto-fill bot supports. */
export const BOT_APPLICATION_HOST_SUFFIXES = [
  "applytojob.com",
  "bamboohr.com",
  "freshteam.com",
  "gem.com",
  "greenhouse.io",
  "jobdiva.com",
  "myworkdayjobs.com",
  "rippling.com",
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
