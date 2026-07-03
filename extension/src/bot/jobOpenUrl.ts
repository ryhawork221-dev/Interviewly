const WORKDAY_AUTOFILL_SUFFIX = "/apply/autofillWithResume";

/** Normalize a job URL before opening the tab (side panel only). */
export function resolveBotJobOpenUrl(url: string): string {
  if (!/\.wd\d+\.myworkdayjobs\.com/i.test(url)) return url;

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
