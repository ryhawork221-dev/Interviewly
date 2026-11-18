/**
 * JobRight job list fetcher — run in browser console.
 *
 * Company-exists check uses GraphQL: POST {appBase}/api/graphql
 *   query extensionCheckApplication(company, profileId)
 * (see lib/graphql/resolvers/extension.ts). Response companyBanned always skips.
 * With profileId (valid Mongo ObjectId): skip when profileUsedForCompany or
 * profileUsedForCompanyInStore (same company + profile in applications or pending_jobs).
 * Without profileId: GraphQL only returns companyBanned (no duplicate check) — set profileId
 * or use existingCompanies for company-level filtering.
 *
 * Filters:
 * - Company not already in DB (via GraphQL check above, or optional existingCompanies Set)
 * - originalUrl is not linkedin.com, ceipal.com, ziprecruiter.com, or *.jobs.personio.com
 * - maxSalary between 80k–300k
 * - jobResult.recommendationTags does not include any tag containing "Security Clearance"
 *
 * Usage:
 * 1. Run this script on your app's page (same origin) so GraphQL is called with your session cookie.
 * 2. Set CONFIG: firstPosition, totalCount. Optionally set checkCompanyApiBase, profileId (Mongo ObjectId string).
 * 3. Run: await runJobListFetch(window.JOBLIST_CONFIG);
 *
 * If you run on jobright.ai you cannot call your app (CORS); use existingCompanies Set instead.
 *
 * On HTTP 403 / 429 / 503 (or transient network errors), the script waits rateLimitWaitMs and
 * retries up to maxRateLimitRetries times per page request instead of stopping with no output.
 */

(function () {
  const JOBLIST_URL =
    "https://jobright.ai/swan/recommend/list/jobs?refresh=false&sortCondition=0&position={position}&count=10&syncRerank=false";
  const JOB_LINK_PREFIX = "https://jobright.ai/jobs/info/";
  const SALARY_MIN = 80000;
  const SALARY_MAX = 300000;

  const EXTENSION_CHECK_APPLICATION_QUERY = `
    query ExtensionCheckApplication($company: String, $profileId: ID) {
      extensionCheckApplication(company: $company, profileId: $profileId) {
        profileUsedForCompany
        profileUsedForCompanyInStore
        companyBanned
      }
    }
  `;

  function isInvalidUrl(url) {
    if (!url || typeof url !== "string") return false;
    try {
      const host = new URL(url.trim()).hostname.toLowerCase();
      if (host.includes("linkedin.com")) return true;
      if (host.includes("ceipal.com")) return true;
      if (host.includes("ziprecruiter.com")) return true;
      if (host === "jobs.personio.com" || host.endsWith(".jobs.personio.com")) return true;
      return false;
    } catch {
      return false;
    }
  }

  function salaryInRange(maxSalary) {
    if (maxSalary == null || typeof maxSalary !== "number" || Number.isNaN(maxSalary))
      return true; // undefined/missing salary → include job, don't skip
    return maxSalary >= SALARY_MIN && maxSalary <= SALARY_MAX;
  }

  function hasSecurityClearanceTag(recommendationTags) {
    if (!Array.isArray(recommendationTags)) return false;
    const needle = "Security Clearance";
    return recommendationTags.some(
      (t) => t != null && String(t).includes(needle)
    );
  }

  /** Valid MongoDB ObjectId hex string (24 chars) — matches server ObjectId.isValid for query param. */
  function isValidProfileId(profileId) {
    if (profileId == null) return false;
    const s = String(profileId).trim();
    return /^[a-fA-F0-9]{24}$/.test(s);
  }

  /** GraphQL extensionCheckApplication — companyBanned always skips; duplicate when profileId is set. */
  async function checkCompanyExistsApi(baseUrl, companyName, profileId) {
    const base = (baseUrl || "").replace(/\/$/, "");
    const graphqlUrl = base ? `${base}/api/graphql` : `/api/graphql`;
    const useProfile = isValidProfileId(profileId);
    try {
      const res = await fetch(graphqlUrl, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: EXTENSION_CHECK_APPLICATION_QUERY,
          variables: {
            company: companyName || null,
            profileId: useProfile ? String(profileId).trim() : null,
          },
        }),
      });
      if (!res.ok) return { duplicate: false, banned: false };
      const json = await res.json();
      if (Array.isArray(json.errors) && json.errors.length) {
        console.warn("GraphQL check error:", json.errors[0]?.message || json.errors);
        return { duplicate: false, banned: false };
      }
      const data = json.data?.extensionCheckApplication;
      if (!data) return { duplicate: false, banned: false };
      const duplicate = !!(data.profileUsedForCompany || data.profileUsedForCompanyInStore);
      return {
        duplicate,
        banned: !!data.companyBanned,
      };
    } catch {
      return { duplicate: false, banned: false };
    }
  }

  function delayMs(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  const RATE_LIMIT_HTTP = new Set([403, 429, 503]);

  async function fetchJobList(position, fetchOptions) {
    const {
      rateLimitWaitMs = 60000,
      maxRateLimitRetries = 20,
    } = fetchOptions || {};
    const maxAttempts = Math.max(1, 1 + maxRateLimitRetries);
    const url = JOBLIST_URL.replace("{position}", String(position));

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      let res;
      try {
        res = await fetch(url, { credentials: "include" });
      } catch (netErr) {
        const canRetry = attempt < maxAttempts;
        if (canRetry) {
          console.warn(
            "Job list fetch network error: " +
              (netErr && netErr.message ? netErr.message : String(netErr)) +
              " (" +
              attempt +
              "/" +
              maxAttempts +
              "). Waiting " +
              rateLimitWaitMs +
              "ms before retry..."
          );
          await delayMs(rateLimitWaitMs);
          continue;
        }
        throw netErr;
      }

      if (!res.ok) {
        const canRetry = RATE_LIMIT_HTTP.has(res.status) && attempt < maxAttempts;
        if (canRetry) {
          console.warn(
            "Job list request returned HTTP " +
              res.status +
              " (" +
              attempt +
              "/" +
              maxAttempts +
              "). Waiting " +
              rateLimitWaitMs +
              "ms before retry..."
          );
          await delayMs(rateLimitWaitMs);
          continue;
        }
        throw new Error("Job list request failed: " + res.status);
      }

      const json = await res.json();
      if (!json.success || !json.result || !Array.isArray(json.result.jobList)) {
        throw new Error("Unexpected response: " + JSON.stringify(json).slice(0, 200));
      }
      return json.result.jobList;
    }
  }

  async function runJobListFetch(config) {
    const defaultBase = "http://localhost:3000";
    const {
      firstPosition = 0,
      totalCount = 1000,
      requestDelayMs = 2000,
      rateLimitWaitMs = 60000,
      maxRateLimitRetries = 20,
      existingCompanies = null,
      checkCompanyApiBase = defaultBase,
      profileId = null,
    } = config;

    const existingSet =
      existingCompanies instanceof Set
        ? existingCompanies
        : Array.isArray(existingCompanies)
          ? new Set(existingCompanies.map((c) => String(c).trim().toLowerCase()))
          : null;

    const useCheckApi =
      checkCompanyApiBase !== undefined && checkCompanyApiBase !== null && String(checkCompanyApiBase).trim() !== "";

    const collected = [];
    const skipped = {
      company: 0,
      invalid: 0,
      salary: 0,
      companyApi: 0,
      companyBanned: 0,
      securityClearance: 0,
    };
    let position = firstPosition;
    const totalToFetch = Math.max(0, totalCount);
    let fetched = 0;
    let requestIndex = 0;

    console.log(
      "Starting fetch: firstPosition=" +
        firstPosition +
        ", totalCount=" +
        totalCount +
        ", requestDelayMs=" +
        requestDelayMs +
        ", rateLimitWaitMs=" +
        rateLimitWaitMs +
        ", maxRateLimitRetries=" +
        maxRateLimitRetries
    );
    if (existingSet) console.log("Using existingCompanies set, size=" + existingSet.size);
    if (useCheckApi) {
      const profileNote = isValidProfileId(profileId)
        ? " (GraphQL company+profile duplicate check, profileId set)"
        : profileId != null && String(profileId).trim() !== ""
          ? " (invalid profileId — GraphQL banned-only check)"
          : " (GraphQL banned-only; set profileId for duplicate check)";
      console.log("Using GraphQL at " + checkCompanyApiBase + "/api/graphql" + profileNote);
    }

    while (fetched < totalToFetch) {
      const list = await fetchJobList(position, { rateLimitWaitMs, maxRateLimitRetries });
      if (!list.length) break;

      const skippedThisBatch = {
        company: 0,
        invalid: 0,
        salary: 0,
        companyApi: 0,
        companyBanned: 0,
        securityClearance: 0,
      };
      let collectedThisBatch = 0;

      for (const item of list) {
        const companyName = item.companyResult?.companyName;
        const job = item.jobResult;
        if (!job?.jobId) continue;

        if (isInvalidUrl(job.originalUrl)) {
          skipped.invalid++;
          skippedThisBatch.invalid++;
          continue;
        }
        if (hasSecurityClearanceTag(job.recommendationTags)) {
          skipped.securityClearance++;
          skippedThisBatch.securityClearance++;
          continue;
        }
        if (!salaryInRange(job.maxSalary)) {
          skipped.salary++;
          skippedThisBatch.salary++;
          continue;
        }

        const companyNorm = (companyName || "").trim().toLowerCase();
        if (existingSet && companyNorm && existingSet.has(companyNorm)) {
          skipped.company++;
          skippedThisBatch.company++;
          continue;
        }
        if (useCheckApi && companyNorm) {
          const flags = await checkCompanyExistsApi(
            checkCompanyApiBase,
            companyName,
            profileId
          );
          if (flags.banned) {
            skipped.companyBanned++;
            skippedThisBatch.companyBanned++;
            continue;
          }
          if (flags.duplicate) {
            skipped.companyApi++;
            skippedThisBatch.companyApi++;
            continue;
          }
        }

        collected.push({ jobId: job.jobId, companyName: companyName || "", title: job.jobTitle });
        collectedThisBatch++;
      }

      fetched += list.length;
      requestIndex++;
      console.log(
        "Request " + requestIndex + " done: position " + position + "-" + (position + list.length - 1) +
        ", jobs in batch=" + list.length +
        ", collected this batch=" + collectedThisBatch +
        ", total collected=" + collected.length +
        " | skipped: company=" + skippedThisBatch.company + ", companyApi=" + skippedThisBatch.companyApi + ", companyBanned=" + skippedThisBatch.companyBanned + ", invalid=" + skippedThisBatch.invalid + ", salary=" + skippedThisBatch.salary + ", securityClearance=" + skippedThisBatch.securityClearance
      );
      position += list.length;

      if (list.length < 10) break;
      if (fetched >= totalToFetch) break;

      if (requestDelayMs > 0) {
        console.log("Waiting " + requestDelayMs + "ms before next request...");
        await delayMs(requestDelayMs);
      }
    }

    const links = collected.map((o) => JOB_LINK_PREFIX + o.jobId);
    console.log(
      "Done. Collected " +
        collected.length +
        " jobs. Skipped: company=" +
        skipped.company +
        ", companyApi=" +
        skipped.companyApi +
        ", companyBanned=" +
        skipped.companyBanned +
        ", invalid=" +
        skipped.invalid +
        ", salary=" +
        skipped.salary +
        ", securityClearance=" +
        skipped.securityClearance
    );
    console.log("Job links:", links);
    return { jobs: collected, links };
  }

  // --- CONFIG: firstPosition, totalCount; delay between joblist requests; app base for GraphQL ---
  const CONFIG = {
    firstPosition: 0,
    totalCount: 1000,
    requestDelayMs: 2000, // delay (ms) between each joblist request to jobright.ai (0 = no delay)
    rateLimitWaitMs: 60000, // wait between retries after HTTP 403/429/503 or network error
    maxRateLimitRetries: 20, // retries per page (first attempt + this many = max attempts for that page)
    checkCompanyApiBase: "http://localhost:3000", // app origin; GraphQL POST goes to {base}/api/graphql
    existingCompanies: null, // e.g. new Set(["Company A", "Company B"])
    // Mongo ObjectId (24 hex). Required for GraphQL duplicate check (applications + pending_jobs for that profile).
    profileId: null,
  };

  window.runJobListFetch = runJobListFetch;
  window.JOBLIST_CONFIG = CONFIG;

  console.log(
    "Usage: runJobListFetch(CONFIG). Current CONFIG: firstPosition=" +
      CONFIG.firstPosition +
      ", totalCount=" +
      CONFIG.totalCount +
      ", profileId=" +
      (CONFIG.profileId || "(none — set for GraphQL duplicate check)") +
      ". Set CONFIG then runJobListFetch(window.JOBLIST_CONFIG);"
  );
})();
