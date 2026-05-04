#!/usr/bin/env node
/**
 * DiversityJobs job list fetcher — run with Node (system console).
 *
 *   node scripts/fetch-diversityjobs-joblist-console.js [startPage] [endPage] [day] [--out path]
 *
 * Defaults: startPage=0 endPage=9 day=1d
 * Output: JSON file (default: scripts/diversityjobs_{start}_{end}_{day}.json next to this file)
 *
 * Company check: GET {base}/api/applications/check?company=... (see app/api/applications/check/route.ts).
 * Skips companyExists, companyExistsInStore, companyBanned.
 *
 * Defaults: edit DEFAULT_CONFIG below (checkCompanyApiBase null disables API checks).
 */

const fs = require("fs");
const path = require("path");

const { load } = require("cheerio");

/** Defaults for company check and filtering; adjust in this file as needed. */
const DEFAULT_CONFIG = {
	checkCompanyApiBase: "http://localhost:3000",
	checkApiCookie: null,
	checkDelayMs: 100,
	existingCompanies: null,
};

async function checkCompanyExistsApi(baseUrl, companyName, cookie) {
	const base = (baseUrl || "").replace(/\/$/, "");
	const url = base
		? `${base}/api/applications/check?company=${encodeURIComponent(companyName)}`
		: `/api/applications/check?company=${encodeURIComponent(companyName)}`;
	const headers = { Accept: "application/json" };
	if (cookie) {
		headers.Cookie = cookie;
	}
	try {
		const res = await fetch(url, { headers });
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

async function shouldIncludeJob(companyRaw, ctx, skipped) {
	const company = (companyRaw || "").trim();
	const companyNorm = company.toLowerCase();

	if (ctx.existingSet && companyNorm && ctx.existingSet.has(companyNorm)) {
		skipped.existingSet++;
		return false;
	}

	if (!ctx.skipCheckApi && companyNorm) {
		if (ctx.checkDelayMs > 0) await delayMs(ctx.checkDelayMs);
		const flags = await checkCompanyExistsApi(ctx.checkBaseForFetch, company, ctx.checkApiCookie);
		if (flags.banned) {
			skipped.companyBanned++;
			return false;
		}
		if (flags.duplicate) {
			skipped.companyApi++;
			return false;
		}
	}

	return true;
}

async function extractDiversityJobs(startPage, endPage, day, config) {
	const jobs = [];

	const { checkCompanyApiBase, existingCompanies, checkDelayMs, checkApiCookie } = config;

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

	const ctx = { existingSet, skipCheckApi, checkBaseForFetch, checkDelayMs, checkApiCookie };
	const skipped = { existingSet: 0, companyApi: 0, companyBanned: 0 };

	if (existingSet) console.log("existingCompanies set size=" + existingSet.size);
	if (skipCheckApi) console.log("Check API disabled (checkCompanyApiBase is null)");
	else if (!checkBaseForFetch) console.log("Check API: empty base (set checkCompanyApiBase in DEFAULT_CONFIG)");
	else console.log("Check API base: " + checkBaseForFetch);

	const baseOrigin = "https://diversityjobs.com";

	for (let page = startPage; page <= endPage; page++) {
		const url = `${baseOrigin}/candidate/job_search/quick/results/${page}?location=remote&f642=8qzstzs5yv&f28=1481&f70=${encodeURIComponent(day)}`;

		console.log(`Fetching page ${page}: ${url}`);

		const response = await fetch(url, { method: "GET" });

		if (!response.ok) {
			console.warn(`Failed to fetch page ${page}: ${response.status}`);
			continue;
		}

		const html = await response.text();
		const $ = load(html);
		const jobNodes = $("#s-res");
		console.log(`Page ${page}: ${jobNodes.length} job node(s)`);

		for (let i = 0; i < jobNodes.length; i++) {
			const $node = $(jobNodes[i]);
			const $titleBlock = $node.find("p.job-title").first();
			const $company = $node.find("p.companyName").first();
			const $a = $node.find("p.job-title a").first();

			if (!$titleBlock.length || !$company.length || !$a.length) continue;

			const company = $company.text().trim();
			const title = $titleBlock.text().trim();
			const href = $a.attr("href");
			const link = href ? new URL(href, baseOrigin).href : "";

			if (!(await shouldIncludeJob(company, ctx, skipped))) continue;

			jobs.push({ company, title, link });
		}

		await delayMs(500);
	}

	console.log("Skipped:", skipped);
	console.log("Total jobs kept:", jobs.length);
	return jobs;
}

function parseArgs(argv) {
	let outPath = null;
	const positional = [];
	for (let i = 0; i < argv.length; i++) {
		if (argv[i] === "--out" && argv[i + 1]) {
			outPath = argv[++i];
		} else if (!argv[i].startsWith("-")) {
			positional.push(argv[i]);
		}
	}
	const startPage = positional[0] !== undefined ? parseInt(positional[0], 10) : 0;
	const endPage = positional[1] !== undefined ? parseInt(positional[1], 10) : 9;
	const day = positional[2] !== undefined ? positional[2] : "1d";
	if (Number.isNaN(startPage) || Number.isNaN(endPage)) {
		throw new Error("startPage and endPage must be integers");
	}
	return { startPage, endPage, day, outPath };
}

async function runCli() {
	const { startPage, endPage, day, outPath } = parseArgs(process.argv.slice(2));
	let lo = startPage;
	let hi = endPage;
	if (hi < lo) {
		[lo, hi] = [hi, lo];
		console.warn(`Swapped range to ${lo}..${hi}`);
	}

	const jobs = await extractDiversityJobs(lo, hi, day, DEFAULT_CONFIG);

	const fileName = `diversityjobs_${lo}_${hi}_${day}.json`.replace(/[/\\?%*:|"<>]/g, "_");
	const defaultOut = path.join(__dirname, fileName);
	const out = outPath
		? path.isAbsolute(outPath)
			? outPath
			: path.resolve(process.cwd(), outPath)
		: defaultOut;

	fs.writeFileSync(out, JSON.stringify(jobs, null, 2), "utf8");
	console.log("Wrote:", out);
	return jobs;
}

if (require.main === module) {
	runCli().catch((err) => {
		console.error(err);
		process.exit(1);
	});
}

module.exports = { extractDiversityJobs, DEFAULT_CONFIG, parseArgs, runCli };