/**
 * SimplyHired job list fetcher — run in browser console.
 *
 * Company duplicate / banned check: GET /api/applications/check?company=...
 * (see app/api/applications/check/route.ts). Skips when companyExists,
 * companyExistsInStore, or companyBanned.
 *
 * Usage:
 * - Run on your app’s origin with credentials, OR set CONFIG.checkCompanyApiBase to your app’s full URL
 *   (required if the console is on simplyhired.com).
 * - Optionally set existingCompanies as a Set or string[].
 *
 * Pagination: each response’s `pageProps.pageCursors` is only valid for the next step.
 * Follow `pageCursors[String(currentPageNumber + 1)]` after each fetch — do not prefetch
 * every cursor from the first page.
 */

(async () => {
	const BASE_URL =
		"https://www.simplyhired.com/_next/data/1nmouyDLWnwyELXtZq8EV/en-US/search.json?l=remote&t=1&s=d&jt=CF3CP";

	const CONFIG = {
		/**
		 * null = do not call the check API (only existingCompanies applies).
		 * "" = relative /api/... (same origin as this page).
		 * "http://localhost:3000" = full app base when the console is on simplyhired.com.
		 */
		checkCompanyApiBase: "http://localhost:3000",
		/** Optional Set or string[] of company names (trimmed, case-insensitive) to skip without calling the API. */
		existingCompanies: null,
		/** Pause between check API calls (ms). */
		checkDelayMs: 100,
		/** Pause between SimplyHired page fetches (ms). */
		pageFetchDelayMs: 500,
		/** Safety cap on how many SERP pages to walk (next-only chain). */
		maxPages: 500,
	};

	const results = [];
	const skipped = {
		existingSet: 0,
		companyApi: 0,
		companyBanned: 0,
	};

	const {
		checkCompanyApiBase,
		existingCompanies,
		checkDelayMs,
		pageFetchDelayMs,
		maxPages,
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

	async function appendJobsIfNew(jobs) {
		for (const row of jobs) {
			const company = (row.company || "").trim();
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

			results.push(row);
		}
	}

	// Helper to fetch JSON
	async function fetchPage(url) {
		const res = await fetch(url);
		if (!res.ok) throw new Error("Failed request: " + url);
		return res.json();
	}

	// Extract jobs
	function extractJobs(data) {
		const jobs = data.pageProps.jobs || [];

		return jobs.map((job) => ({
			company: job.company || "",
			title: job.title || "",
			link: job.botUrl ? `https://www.simplyhired.com${job.botUrl}` : "",
			snippet: job.snippet || "",
			salary: job.salaryInfo || "",
		}));
	}

	/** Cursor for the next SERP page, from this response only (SimplyHired rotates cursors per page). */
	function getNextPageCursor(data, pageFallback) {
		const pp = data?.pageProps;
		if (!pp) return null;
		const fromApi = Number(pp.currentPageNumber);
		const pageNum =
			Number.isFinite(fromApi) && fromApi >= 1
				? fromApi
				: pageFallback != null && pageFallback >= 1
					? pageFallback
					: 1;
		const cursors = pp.pageCursors || {};
		const next = cursors[String(pageNum + 1)];
		return typeof next === "string" && next.length > 0 ? next : null;
	}

	if (existingSet) console.log("existingCompanies set size=" + existingSet.size);
	if (skipCheckApi) console.log("Check API disabled (checkCompanyApiBase is null)");
	else if (!checkBaseForFetch)
		console.log("Check API: same-origin relative /api/applications/check");
	else console.log("Check API base: " + checkBaseForFetch);

	try {
		console.log("Fetching page 1...");
		let data = await fetchPage(BASE_URL);
		let pagesWalked = 0;

		while (data && pagesWalked < maxPages) {
			pagesWalked++;
			const cur = data.pageProps?.currentPageNumber ?? pagesWalked;
			await appendJobsIfNew(extractJobs(data));

			const nextCursor = getNextPageCursor(data, pagesWalked);
			if (!nextCursor) {
				console.log("No further pages (stopped after SERP page " + cur + ").");
				break;
			}

			if (pageFetchDelayMs > 0) await delayMs(pageFetchDelayMs);

			const nextPageNum = cur + 1;
			console.log("Fetching page " + nextPageNum + "...");
			try {
				const url = `${BASE_URL}&cursor=${encodeURIComponent(nextCursor)}`;
				data = await fetchPage(url);
			} catch (err) {
				console.warn("Failed fetching page " + nextPageNum, err);
				break;
			}
		}

		if (pagesWalked >= maxPages) {
			console.warn("Stopped: reached maxPages=" + maxPages);
		}

		console.log("Done. SERP pages walked:", pagesWalked, "jobs kept:", results.length);
		console.log("Skipped:", skipped);
		console.log(results);

		copy(results);

		return results;
	} catch (err) {
		console.error("Error:", err);
	}
})();
