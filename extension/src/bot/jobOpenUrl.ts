const WORKDAY_AUTOFILL_SUFFIX = "/apply/autofillWithResume";
const ASHBY_APPLICATION_SUFFIX = "/application";
const FRESHTEAM_APPLICANT_HASH = "#applicant-form";
const RIPPLING_APPLY_SUFFIX = "/apply";
const LEVER_APPLY_SUFFIX = "/apply";
const WORKABLE_APPLY_SUFFIX = "/apply";
const CAREERSPAGE_APPLY_SUFFIX = "/apply";
const JOBVITE_APPLY_SUFFIX = "/apply";
const DAYFORCE_APPLY_SUFFIX = "/apply";

/** Normalize a job URL before opening the tab (side panel only). */
export function resolveBotJobOpenUrl(url: string): string {
  if (/\.wd\d+\.myworkdayjobs\.com/i.test(url)) return resolveWorkdayUrl(url);
  if (/jobs\.ashbyhq\.com/i.test(url)) return resolveAshbyUrl(url);
  if (/\.freshteam\.com/i.test(url)) return resolveFreshteamUrl(url);
  if (/ats\.rippling\.com/i.test(url)) return resolveRipplingUrl(url);
  if (/jobs\.lever\.co/i.test(url)) return resolveLeverUrl(url);
  if (/jobs\.workable\.com|apply\.workable\.com/i.test(url)) return resolveWorkableUrl(url);
  if (/careers-page\.com/i.test(url)) return resolveCareersPageUrl(url);
  if (/jobs\.jobvite\.com/i.test(url)) return resolveJobviteUrl(url);
  if (/jobs\.dayforcehcm\.com/i.test(url)) return resolveDayforceUrl(url);
  if (/jobdiva\.com/i.test(url)) return resolveJobdivaUrl(url);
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

/** Rippling job URLs (ats.rippling.com/[org]/jobs/[jobId]) need /apply appended. */
function resolveRipplingUrl(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/$/, "");
    if (!path.endsWith(RIPPLING_APPLY_SUFFIX)) {
      u.pathname = `${path}${RIPPLING_APPLY_SUFFIX}`;
    }
    return u.href;
  } catch {
    return url;
  }
}

/** Lever job URLs (jobs.lever.co/[org]/[jobId]) need /apply appended. */
function resolveLeverUrl(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/$/, "");
    if (!path.endsWith(LEVER_APPLY_SUFFIX)) {
      u.pathname = `${path}${LEVER_APPLY_SUFFIX}`;
    }
    return u.href;
  } catch {
    return url;
  }
}

/** Workable job URLs (jobs.workable.com listings or apply.workable.com/[org]/j/[jobId]) need /apply. */
function resolveWorkableUrl(url: string): string {
  try {
    const u = new URL(url);

    if (/jobs\.workable\.com$/i.test(u.hostname)) {
      return url;
    }

    const path = u.pathname.replace(/\/$/, "");
    if (/\/j\/[^/]+$/i.test(path)) {
      u.pathname = `${path}${WORKABLE_APPLY_SUFFIX}`;
    } else if (!path.endsWith(WORKABLE_APPLY_SUFFIX)) {
      u.pathname = `${path}${WORKABLE_APPLY_SUFFIX}`;
    }
    return u.href;
  } catch {
    return url;
  }
}

/** Freshteam job URLs need #applicant-form so the apply form is shown. */
function resolveFreshteamUrl(url: string): string {
  try {
    const u = new URL(url);
    if (u.hash !== FRESHTEAM_APPLICANT_HASH) {
      u.hash = FRESHTEAM_APPLICANT_HASH;
    }
    return u.href;
  } catch {
    const base = url.split("#")[0];
    return `${base}${FRESHTEAM_APPLICANT_HASH}`;
  }
}

/** careers-page.com job URLs need /apply (`[org]/job/[id]` or `/jobs/[id]`). */
function resolveCareersPageUrl(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/$/, "");
    if (!/\/apply$/i.test(path)) {
      u.pathname = `${path}${CAREERSPAGE_APPLY_SUFFIX}`;
    }
    return u.href;
  } catch {
    return url;
  }
}

/** Jobvite job URLs (jobs.jobvite.com/[org]/job/[jobId]) need /apply appended. */
function resolveJobviteUrl(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/$/, "");
    // Only bare job pages — leave /apply, confirmation, duplicate, careers, etc.
    if (!/^\/[^/]+\/job\/[^/]+$/i.test(path)) return url;
    u.pathname = `${path}${JOBVITE_APPLY_SUFFIX}`;
    return u.href;
  } catch {
    return url;
  }
}

/**
 * Dayforce job URLs
 * (`jobs.dayforcehcm.com/[locale?]/[org]/[orgId]/jobs/[jobId]`) need `/apply`.
 */
function resolveDayforceUrl(url: string): string {
  try {
    const u = new URL(url);
    const parts = u.pathname.replace(/\/$/, "").split("/").filter(Boolean);
    let i = 0;
    if (parts[0] && /^[a-z]{2}-[A-Za-z]{2}$/i.test(parts[0])) i = 1;
    if (parts[i + 2]?.toLowerCase() !== "jobs" || !parts[i + 3]) return url;

    const tail = parts.slice(i + 4);
    if (tail[0]?.toLowerCase() === "apply") return url;

    const base = parts.slice(0, i + 4).join("/");
    u.pathname = `/${base}${DAYFORCE_APPLY_SUFFIX}`;
    return u.href;
  } catch {
    return url;
  }
}

/**
 * JobDiva's JobRight apply link (`openjob_outside.jsp`) 302s into the
 * hash-routed `/portal/` SPA. Open the SPA directly so scenario matching
 * and Apply Now are present when the content script starts.
 */
function resolveJobdivaUrl(url: string): string {
  try {
    const u = new URL(url);
    if (!/(?:^|\.)jobdiva\.com$/i.test(u.hostname)) return url;

    const jobid = u.searchParams.get("jobid") || u.searchParams.get("id");
    const isOutsideJsp = /\/candidates\/myjobs\/openjob_outside\.jsp$/i.test(u.pathname);

    if (isOutsideJsp && jobid) {
      const portal = new URL(`${u.origin}/portal/`);
      const token = u.searchParams.get("a");
      if (token) portal.searchParams.set("a", token);
      portal.searchParams.set("jobid", jobid);
      portal.hash = jobdivaPortalJobHash(jobid, u.searchParams);
      return portal.href;
    }

    if (/\/jobs\/[^/?#]+/i.test(u.hash)) return url;
    if (!jobid) return url;
    u.hash = jobdivaPortalJobHash(jobid, u.searchParams);
    return u.href;
  } catch {
    return url;
  }
}

function jobdivaPortalJobHash(jobid: string, search: URLSearchParams): string {
  const params = new URLSearchParams();
  const compid = search.get("compid");
  // JobDiva's own bounce maps missing / -1 company ids to 0.
  params.set("compid", !compid || compid === "-1" ? "0" : compid);
  for (const key of ["SearchString", "StatesString", "jr_id", "source"]) {
    const value = search.get(key);
    if (value) params.set(key, value);
  }
  params.set("id", jobid);
  return `/jobs/${jobid}?${params.toString()}`;
}
