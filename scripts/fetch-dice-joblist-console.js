/**
 * Dice job list fetcher — run in browser console.
 *
 * Usage:
 * - Adjust CONFIG (pages + filters). Employment/workplace types are joined with "|".
 * - Paste into the browser console and run.
 */

(async () => {
  const CONFIG = {
    startPage: 1,
    endPage: 5,
    /** ONE | TWO | THREE | SEVEN | etc. (Dice postedDate filter) */
    postedDate: "THREE",
    /** e.g. FULLTIME, CONTRACTS, THIRD_PARTY */
    employmentTypes: ["FULLTIME", "CONTRACTS", "THIRD_PARTY"],
    /** e.g. Remote, On-Site, Hybrid */
    workplaceTypes: ["Remote"],
  };

  const { startPage, endPage, postedDate, employmentTypes, workplaceTypes } = CONFIG;

  function buildUrl(page) {
    const params = new URLSearchParams();
    if (postedDate) params.set("filters.postedDate", postedDate);
    if (employmentTypes?.length) {
      params.set("filters.employmentType", employmentTypes.join("|"));
    }
    if (workplaceTypes?.length) {
      params.set("filters.workplaceTypes", workplaceTypes.join("|"));
    }
    params.set("page", String(page));
    return `https://www.dice.com/jobs?${params.toString()}`;
  }

  const results = [];

  for (let page = startPage; page <= endPage; page++) {
    const url = buildUrl(page);
    console.log(`Fetching page ${page}...`);

    const res = await fetch(url);
    const text = await res.text();

    const parser = new DOMParser();
    const doc = parser.parseFromString(text, "text/html");

    const items = doc.querySelectorAll("div[role='listitem']");

    for (const item of items) {
      try {
        const links = item.querySelectorAll("a");
        const ps = item.querySelectorAll("p");

        results.push({
          company: (links[3]?.innerText || "").trim(),
          title: (links[2]?.innerText || "").trim(),
          link: links[0]?.href || "",
          location: ps[1]?.innerText.split("•")[0].trim(),
          type: item.querySelector("p[id='employmentType-label']")?.innerText || "",
          salary: item.querySelector("p[id='salary-label']")?.innerText || "",
        });
      } catch (e) {
        /* ignore parse errors per row */
      }
    }

    console.log(`Page ${page} done`);
  }

  console.log("FINAL RESULTS:", results);
})();
