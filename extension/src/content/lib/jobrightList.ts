/** JobRight recommend-list API fetch (runs in jobright.ai page context for cookies). */

const JOBLIST_URL =
  "https://jobright.ai/swan/recommend/list/jobs?refresh=false&sortCondition=0&position={position}&count=10&syncRerank=false";

const RATE_LIMIT_HTTP = new Set([403, 429, 503]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isJobrightRecommendPage(): boolean {
  if (!/(^|\.)jobright\.ai$/i.test(location.hostname)) return false;
  return location.pathname.startsWith("/jobs/recommend") || location.pathname.startsWith("/jobs/");
}

export async function fetchJobrightJobListPage(
  position: number,
  options?: { rateLimitWaitMs?: number; maxRateLimitRetries?: number }
): Promise<unknown[]> {
  const rateLimitWaitMs = options?.rateLimitWaitMs ?? 60000;
  const maxRateLimitRetries = options?.maxRateLimitRetries ?? 20;
  const maxAttempts = Math.max(1, 1 + maxRateLimitRetries);
  const url = JOBLIST_URL.replace("{position}", String(position));

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, { credentials: "include" });
    } catch (netErr) {
      if (attempt < maxAttempts) {
        await sleep(rateLimitWaitMs);
        continue;
      }
      throw netErr instanceof Error ? netErr : new Error(String(netErr));
    }

    if (!res.ok) {
      if (RATE_LIMIT_HTTP.has(res.status) && attempt < maxAttempts) {
        await sleep(rateLimitWaitMs);
        continue;
      }
      throw new Error(`Job list request failed: HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      success?: boolean;
      result?: { jobList?: unknown[] };
    };
    if (!json.success || !json.result || !Array.isArray(json.result.jobList)) {
      throw new Error("Unexpected JobRight list response");
    }
    return json.result.jobList;
  }

  return [];
}
