const WORKDAY_AUTOFILL_SUFFIX = "/apply/autofillWithResume";
const ASHBY_APPLICATION_SUFFIX = "/application";

/** Normalize a job URL before opening the tab (side panel only). */
export function resolveBotJobOpenUrl(url: string): string {
  if (/\.wd\d+\.myworkdayjobs\.com/i.test(url)) return resolveWorkdayUrl(url);
  if (/jobs\.ashbyhq\.com/i.test(url)) return resolveAshbyUrl(url);
  return url;
}

function resolveWorkdayUrl(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/$/, "");
    if (!path.endsWith(WORKDAY_AUTOFILL_SUFFIX)) {
      u.pathname = `${path}${WORKDAY_AUTOFILL_SUFFIX}`;
    }
    return u.href;
  } catch {
    return url;
  }
}

/** Ashby job URLs (jobs.ashbyhq.com/[org]/[jobId]) need /application appended. */
function resolveAshbyUrl(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/$/, "");
    if (!path.endsWith(ASHBY_APPLICATION_SUFFIX)) {
      u.pathname = `${path}${ASHBY_APPLICATION_SUFFIX}`;
    }
    return u.href;
  } catch {
    return url;
  }
}
