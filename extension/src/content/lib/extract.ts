// Job extraction for auto-fill. Scrapes known ATS / job-board layouts.

function isJobrightPage(): boolean {
  return /(^|\.)jobright\.ai$/i.test(location.hostname);
}

function isIndeedPage(): boolean {
  return /(^|\.)indeed\.com$/i.test(location.hostname);
}

function isDiceJobDetailPage(): boolean {
  if (!/(^|\.)dice\.com$/i.test(location.hostname)) return false;
  return location.pathname.startsWith("/job-detail/");
}

function isSimplyHiredJobPage(): boolean {
  if (!/(^|\.)simplyhired\.com$/i.test(location.hostname)) return false;
  return location.pathname.startsWith("/job/");
}

function isDiversityJobsCareerPage(): boolean {
  if (!/(^|\.)diversityjobs\.com$/i.test(location.hostname)) return false;
  return location.pathname.startsWith("/career/");
}

function isWorkableJobPage(): boolean {
  return /(^|\.)jobs\.workable\.com$/i.test(location.hostname);
}

function innerTextTrim(el: Element | null | undefined): string {
  if (!el) return "";
  return (el as HTMLElement).innerText?.trim() ?? "";
}

/** DOM scrape for jobright.ai job detail pages (selectors match their current layout). */
function extractJobrightJobFromDom(): {
  company: string;
  title: string;
  description: string;
  link: string;
  originalLink: string;
} {
  const company = innerTextTrim(document.querySelector("h2 span"));
  const title = innerTextTrim(document.querySelector("h1"));
  const companySummary = innerTextTrim(document.querySelector('div[class^="index_company-summary"]'));
  const sections = document.querySelectorAll("section");
  const responsibilities = innerTextTrim(sections[3]);
  const qualification = innerTextTrim(document.querySelector("section #skills-section"));
  const linkEl = document.querySelector('a[class^="index_origin"]') as HTMLAnchorElement | null;
  const link = linkEl?.href?.trim() ?? "";

  const originalPostResult = document.evaluate(
    "//a[normalize-space(.)='Original Job Post']",
    document,
    null,
    XPathResult.FIRST_ORDERED_NODE_TYPE,
    null
  );
  const originalPostEl = originalPostResult.singleNodeValue as HTMLAnchorElement | null;
  const originalLink = originalPostEl?.href?.trim() ?? link;

  const parts = [companySummary, responsibilities, qualification].filter((p) => p.length > 0);
  const description = parts.join("\n\n");

  return { company, title, description, link, originalLink };
}

/** DOM scrape for indeed.com job view pages. */
function extractIndeedJobFromDom(): { company: string; title: string; description: string; link: string } {
  const companyEl = document.querySelector(
    'div[data-testid="inlineHeader-companyName"] a'
  ) as HTMLAnchorElement | null;
  const company = innerTextTrim(companyEl);

  const title =
    document.querySelector('[data-testid="jobsearch-JobInfoHeader-title"] span')?.firstChild?.textContent ?? "";

  const description = innerTextTrim(document.querySelector("#jobDescriptionText"));

  let link = "";
  if (companyEl?.href) {
    try {
      const fromjk = new URL(companyEl.href, location.origin).searchParams.get("fromjk");
      if (fromjk) {
        link = `https://www.indeed.com/viewjob?jk=${encodeURIComponent(fromjk)}`;
      }
    } catch {
      /* ignore */
    }
  }
  if (!link) {
    try {
      const jk = new URL(location.href).searchParams.get("jk");
      if (jk) {
        link = `https://www.indeed.com/viewjob?jk=${encodeURIComponent(jk)}`;
      }
    } catch {
      /* ignore */
    }
  }

  return { company, title, description, link };
}

/** DOM scrape for dice.com job detail pages. */
function extractDiceJobFromDom(): { company: string; title: string; description: string; link: string } {
  const company = innerTextTrim(
    document.querySelector('a[data-wa-click="djv-job-company-profile-click"]')
  );
  const title = innerTextTrim(document.querySelector("h1"));
  const description = innerTextTrim(
    document.querySelector('div[class^="job-detail-description-module"]')
  );
  const link = location.href?.trim() ?? "";
  return { company, title, description, link };
}

/** DOM scrape for simplyhired.com job view pages (/job/…). */
function extractSimplyHiredJobFromDom(): { company: string; title: string; description: string; link: string } {
  const company = innerTextTrim(
    document.querySelector(
      'ul[data-testid="viewJobCompanyDetailsContainer"] span[data-testid="detailText"]'
    )
  );
  const title = innerTextTrim(document.querySelector("h1"));
  const description = innerTextTrim(
    document.querySelector('div[data-testid="viewJobBodyContainer"]')
  );
  const link = location.href?.trim() ?? "";
  return { company, title, description, link };
}

/** DOM scrape for diversityjobs.com career job pages (/career/…). */
function extractDiversityJobsJobFromDom(): { company: string; title: string; description: string; link: string } {
  const company = innerTextTrim(document.querySelector("td.employer a"));
  const title = innerTextTrim(document.querySelector("h1.job-title"));
  const description = innerTextTrim(document.querySelector("tbody"));
  const link = location.href?.trim() ?? "";
  return { company, title, description, link };
}

/** DOM scrape for jobs.workable.com job detail (dialog panel). */
function extractWorkableJobFromDom(): { company: string; title: string; description: string; link: string } {
  const dialog = document.querySelector('div[role="dialog"]');
  const root = dialog ?? document;
  const company = innerTextTrim(root.querySelector("h3 a"));
  const title = innerTextTrim(root.querySelector("h2"));
  const description = innerTextTrim(root.querySelector("div[class*='jobBreakdown']"));
  const link = location.href?.trim() ?? "";
  return { company, title, description, link };
}

type ExtractedJob = { company: string; title: string; description: string; link: string; originalLink: string };

function withOriginalLink(data: { company: string; title: string; description: string; link: string }): ExtractedJob {
  const link = data.link.trim();
  return { ...data, link, originalLink: link };
}

export function extractJobForAutoFill():
  | { ok: true; data: ExtractedJob; linkForForm: string; originalLinkForForm: string }
  | { ok: false; error: string } {
  if (isJobrightPage()) {
    const data = extractJobrightJobFromDom();
    return { ok: true, data, linkForForm: "", originalLinkForForm: data.originalLink };
  }
  if (isIndeedPage()) {
    const raw = extractIndeedJobFromDom();
    const data = withOriginalLink(raw);
    return { ok: true, data, linkForForm: data.link, originalLinkForForm: data.originalLink };
  }
  if (isDiceJobDetailPage()) {
    const raw = extractDiceJobFromDom();
    const data = withOriginalLink(raw);
    return { ok: true, data, linkForForm: data.link, originalLinkForForm: data.originalLink };
  }
  if (isSimplyHiredJobPage()) {
    const raw = extractSimplyHiredJobFromDom();
    const data = withOriginalLink(raw);
    return { ok: true, data, linkForForm: data.link, originalLinkForForm: data.originalLink };
  }
  if (isDiversityJobsCareerPage()) {
    const raw = extractDiversityJobsJobFromDom();
    const data = withOriginalLink(raw);
    return { ok: true, data, linkForForm: data.link, originalLinkForForm: data.originalLink };
  }
  if (isWorkableJobPage()) {
    const raw = extractWorkableJobFromDom();
    const data = withOriginalLink(raw);
    return { ok: true, data, linkForForm: data.link, originalLinkForForm: data.originalLink };
  }
  return {
    ok: false,
    error:
      "Auto-fill works on JobRight, Indeed, a Dice job-detail page (dice.com/job-detail/…), SimplyHired (simplyhired.com/job/…), DiversityJobs (diversityjobs.com/career/…), or Workable (jobs.workable.com/…). Open one of those tabs.",
  };
}
