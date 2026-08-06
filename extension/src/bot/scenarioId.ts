/** DOM-free URL → ATS scenario id (mirrors scenarios/registry order). */
const SCENARIO_URL_MATCHERS: { id: string; test: (url: string) => boolean }[] = [
  {
    id: "adp",
    test: (url) => {
      try {
        const parsed = new URL(url);
        if (!/workforcenow\.adp\.com$/i.test(parsed.hostname)) return false;
        return /\/mascsr\/(default|applicant)\/mdf\/recruitment/i.test(parsed.pathname);
      } catch {
        return false;
      }
    },
  },
  {
    id: "applytojob",
    test: (url) =>
      /^https:\/\/[^/]+\.applytojob\.com\/apply\/(?:confirm\/[^/?#]+|[^/]+\/[^/?#]+)/i.test(url),
  },
  { id: "ashby", test: (url) => /jobs\.ashbyhq\.com\/[^/]+\/[^/?#]+/i.test(url) },
  { id: "bamboohr", test: (url) => /^https:\/\/[^/]+\.bamboohr\.com\/careers\/[^/?#]+/i.test(url) },
  {
    id: "breezy",
    test: (url) => {
      try {
        const parsed = new URL(url);
        if (!/^[^.]+\.breezy\.hr$/i.test(parsed.hostname)) return false;
        return /^\/p\/[^/]+(?:\/apply(?:\/submitted)?)?\/?$/i.test(parsed.pathname);
      } catch {
        return /[^/]+\.breezy\.hr\/p\/[^/?#]+(?:\/apply(?:\/submitted)?)?/i.test(url);
      }
    },
  },
  {
    id: "careerspage",
    test: (url) => {
      try {
        const parsed = new URL(url);
        if (!/^(?:www\.)?careers-page\.com$/i.test(parsed.hostname)) return false;
        return /^\/[^/]+\/job\/[^/]+(?:\/apply)?\/?$/i.test(parsed.pathname);
      } catch {
        return /careers-page\.com\/[^/]+\/job\/[^/?#]+(?:\/apply)?/i.test(url);
      }
    },
  },
  {
    id: "dayforce",
    test: (url) => {
      try {
        const parsed = new URL(url);
        if (!/^jobs\.dayforcehcm\.com$/i.test(parsed.hostname)) return false;
        const parts = parsed.pathname.replace(/\/$/, "").split("/").filter(Boolean);
        let i = 0;
        if (parts[0] && /^[a-z]{2}-[A-Za-z]{2}$/i.test(parts[0])) i = 1;
        return parts[i + 2]?.toLowerCase() === "jobs" && Boolean(parts[i + 3]);
      } catch {
        return /jobs\.dayforcehcm\.com\/(?:[a-z]{2}-[A-Za-z]{2}\/)?[^/]+\/[^/]+\/jobs\/[^/?#]+/i.test(
          url
        );
      }
    },
  },
  {
    id: "dover",
    test: (url) => {
      try {
        const parsed = new URL(url);
        if (!/^app\.dover\.com$/i.test(parsed.hostname)) return false;
        return /^\/apply\/[^/]+\/[^/?#]+/i.test(parsed.pathname);
      } catch {
        return /app\.dover\.com\/apply\/[^/]+\/[^/?#]+/i.test(url);
      }
    },
  },
  { id: "freshteam", test: (url) => /^https:\/\/[^/]+\.freshteam\.com\/jobs\/[^/]+\/[^/?#]+/i.test(url) },
  { id: "gem", test: (url) => /jobs\.gem\.com\/[^/]+\/[^/?#]+/i.test(url) },
  {
    id: "greenhouse",
    test: (url) =>
      /(^|\.)greenhouse\.io|boards\.greenhouse\.io|job-boards\.greenhouse\.io/i.test(url),
  },
  {
    id: "gusto",
    test: (url) => {
      try {
        const parsed = new URL(url);
        if (!/^jobs\.gusto\.com$/i.test(parsed.hostname)) return false;
        return /^\/postings\/[^/]+(?:\/applicants(?:\/new)?)?\/?$/i.test(parsed.pathname);
      } catch {
        return /jobs\.gusto\.com\/postings\/[^/?#]+(?:\/applicants(?:\/new)?)?/i.test(url);
      }
    },
  },
  { id: "jobdiva", test: (url) => /jobdiva\.com\/portal/i.test(url) },
  {
    id: "jobvite",
    test: (url) => {
      try {
        const parsed = new URL(url);
        if (!/jobs\.jobvite\.com$/i.test(parsed.hostname)) return false;
        // Closed jobs redirect to /careers/[org]/jobs?error=404
        if (parsed.searchParams.get("error") === "404") return true;
        return /^\/[^/]+\/job\/[^/]+(?:\/(?:apply|applyConfirmation|duplicateApplication))?\/?$/i.test(
          parsed.pathname
        );
      } catch {
        return (
          /jobs\.jobvite\.com\/[^/]+\/job\/[^/?#]+(?:\/(?:apply|applyConfirmation|duplicateApplication))?/i.test(
            url
          ) || /jobs\.jobvite\.com\/.*[?&]error=404(?:&|$|#)/i.test(url)
        );
      }
    },
  },
  { id: "lever", test: (url) => /jobs\.lever\.co\/[^/]+\/[^/?#]+/i.test(url) },
  {
    id: "paycom",
    test: (url) => {
      try {
        const parsed = new URL(url);
        if (!/^(?:www\.)?paycomonline\.net$/i.test(parsed.hostname)) return false;
        return /^\/v4\/ats\/web\.php\/portal\/[^/]+\/(?:jobs\/[^/]+|applications|password-reset\/[^/]+)\/?$/i.test(
          parsed.pathname
        );
      } catch {
        return /paycomonline\.net\/v4\/ats\/web\.php\/portal\/[^/]+\/(?:jobs\/[^/?#]+|applications|password-reset\/[^/?#]+)/i.test(
          url
        );
      }
    },
  },
  {
    id: "recruitee",
    test: (url) => {
      try {
        const parsed = new URL(url);
        return /^\/o\/[^/]+(?:\/c\/new)?\/?$/i.test(parsed.pathname);
      } catch {
        return /\/o\/[^/?#]+(?:\/c\/new)?/i.test(url);
      }
    },
  },
  {
    id: "recruiterflow",
    test: (url) => {
      try {
        const parsed = new URL(url);
        if (!/^(?:www\.)?recruiterflow\.com$/i.test(parsed.hostname)) return false;
        return /^\/[^/]+\/jobs\/[^/]+\/?$/i.test(parsed.pathname);
      } catch {
        return /recruiterflow\.com\/[^/]+\/jobs\/[^/?#]+/i.test(url);
      }
    },
  },
  { id: "rippling", test: (url) => /ats\.rippling\.com\/[^/]+\/jobs(\/|\?|$)/i.test(url) },
  {
    id: "smartrecruiters",
    test: (url) => {
      try {
        const parsed = new URL(url);
        if (!/jobs\.smartrecruiters\.com$/i.test(parsed.hostname)) return false;
        return /^\/[^/]+\/[^/?#]+/.test(parsed.pathname);
      } catch {
        return /jobs\.smartrecruiters\.com\/[^/]+\/[^/?#]+/i.test(url);
      }
    },
  },
  {
    id: "trinethire",
    test: (url) => {
      try {
        const parsed = new URL(url);
        if (!/^app\.trinethire\.com$/i.test(parsed.hostname)) return false;
        return /^\/companies\/[^/]+\/jobs\/[^/]+(?:\/thank_you)?\/?$/i.test(parsed.pathname);
      } catch {
        return /app\.trinethire\.com\/companies\/[^/]+\/jobs\/[^/?#]+(?:\/thank_you)?/i.test(url);
      }
    },
  },
  {
    id: "ultipro",
    test: (url) => {
      try {
        const parsed = new URL(url);
        // Legacy UKG host + Auth0 regional hosts (signin-us.ultipro.com, …).
        if (/^signin(?:-[a-z]+)?\.ultipro\.com$/i.test(parsed.hostname)) return true;
        if (!/^recruiting2?\.ultipro\.com$/i.test(parsed.hostname)) return false;
        return /\/JobBoard\/[^/]+/i.test(parsed.pathname) || /\/AuthCode\//i.test(parsed.pathname);
      } catch {
        return (
          /signin(?:-[a-z]+)?\.ultipro\.com/i.test(url) ||
          /recruiting2?\.ultipro\.com\/[^/]+\/(?:JobBoard\/[^/]+|AuthCode\/)/i.test(url)
        );
      }
    },
  },
  { id: "workday", test: (url) => /\.wd\d+\.myworkdayjobs\.com/i.test(url) },
  {
    id: "workable",
    test: (url) => {
      try {
        const parsed = new URL(url);
        if (!/apply\.workable\.com|jobs\.workable\.com$/i.test(parsed.hostname)) return false;
        return /^\/[^/]+(\/|$)/.test(parsed.pathname) || parsed.pathname === "/";
      } catch {
        return /(?:apply|jobs)\.workable\.com\/[^/?#]+/i.test(url);
      }
    },
  },
];

export function detectScenarioId(url: string): string | null {
  return SCENARIO_URL_MATCHERS.find((entry) => entry.test(url))?.id ?? null;
}
