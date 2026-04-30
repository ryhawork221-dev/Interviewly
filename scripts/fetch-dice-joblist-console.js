/**
 * Dice job list fetcher — run in browser console.
 *
 * Company duplicate / banned check: GET /api/applications/check?company=...
 * (see app/api/applications/check/route.ts). Skips when companyExists,
 * companyExistsInStore, or companyBanned.
 *
 * Usage:
 * - Run on your app’s origin (e.g. localhost:3000) with credentials so the check API works,
 *   OR set CONFIG.checkCompanyApiBase to your app’s full URL (required if the console is on dice.com).
 * - Adjust CONFIG.startPage / endPage. Optionally pass existingCompanies as a Set or string[].
 */

(async () => {
  const CONFIG = {
    startPage: 1,
    endPage: 5,
    /**
     * null = do not call the check API (only existingCompanies applies).
     * "" = relative /api/... (same origin as this page — use when the console is on your app).
     * "http://localhost:3000" = full app base when the console is on dice.com or another site.
     */
    checkCompanyApiBase: "http://localhost:3000",
    /** Optional Set or string[] of company names (trimmed, case-insensitive) to skip without calling the API. */
    existingCompanies: null,
    /** Pause between check API calls (ms). */
    checkDelayMs: 100,
  };

  async function checkCompanyExistsApi(baseUrl, companyName) {
    const base = (baseUrl || "").replace(/\/$/, "");
    const url = base
      ? `${base}/api/applications/check?company=${encodeURIComponent(companyName)}`
      : `/api/applications/check?company=${encodeURIComponent(companyName)}`;
    try {
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) return { duplicate: false, banned: false };
      const data = await res.json();
      return {
        duplicate: !!(data.companyExists || data.companyExistsInStore),
        banned: !!data.companyBanned,
      };
    } catch {
      return { duplicate: false, banned: false };
    }
  }

  function delayMs(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  const {
    startPage,
    endPage,
    checkCompanyApiBase,
    existingCompanies,
    checkDelayMs,
  } = CONFIG;

  const existingSet =
    existingCompanies instanceof Set
      ? existingCompanies
      : Array.isArray(existingCompanies)
        ? new Set(existingCompanies.map((c) => String(c).trim().toLowerCase()))
        : null;

  const skipCheckApi = checkCompanyApiBase === null;
  const checkBaseForFetch =
    skipCheckApi || checkCompanyApiBase === undefined
      ? ""
      : String(checkCompanyApiBase).replace(/\/$/, "");

  const results = [];
  const skipped = {
    existingSet: 0,
    companyApi: 0,
    companyBanned: 0,
  };

  if (existingSet) console.log("existingCompanies set size=" + existingSet.size);
  if (skipCheckApi) console.log("Check API disabled (checkCompanyApiBase is null)");
  else if (!checkBaseForFetch) console.log("Check API: same-origin relative /api/applications/check");
  else console.log("Check API base: " + checkBaseForFetch);

  for (let page = startPage; page <= endPage; page++) {
    const url = `https://www.dice.com/jobs?filters.postedDate=THREE&filters.employmentType=FULLTIME%7CCONTRACTS%7CTHIRD_PARTY&filters.workplaceTypes=Remote&page=${page}`;

    console.log(`Fetching page ${page}...`);

    const res = await fetch(url);
    const text = await res.text();

    const parser = new DOMParser();
    const doc = parser.parseFromString(text, "text/html");

    const items = doc.querySelectorAll("div[role='listitem']");

    for (const item of items) {
      try {
        const links = item.querySelectorAll("a");
        const spans = item.querySelectorAll("div[role='main'] span");

        const company = (links[2]?.innerText || "").trim();
        const companyNorm = company.toLowerCase();

        if (existingSet && companyNorm && existingSet.has(companyNorm)) {
          skipped.existingSet++;
          continue;
        }

        if (!skipCheckApi && companyNorm) {
          if (checkDelayMs > 0) await delayMs(checkDelayMs);
          const flags = await checkCompanyExistsApi(checkBaseForFetch, company);
          if (flags.banned) {
            skipped.companyBanned++;
            continue;
          }
          if (flags.duplicate) {
            skipped.companyApi++;
            continue;
          }
        }

        results.push({
          company,
          title: links[4]?.innerText || "",
          link: links[0]?.href || "",
          location: spans[0]?.innerText || "",
          label: item.querySelector("div[aria-labelledby='employmentType-label']")?.innerText || "",
        });
      } catch (e) {
        /* ignore parse errors per row */
      }
    }

    console.log(`Page ${page} done`);
  }

  console.log("Skipped:", skipped);
  console.log("FINAL RESULTS:", results);
})();
