/**
 * Backfill associatedJob.originalLink for JobRight applications — browser console.
 *
 * CORS: JobRight pages and Interviewly GraphQL are different origins, so this is
 * a two-step flow.
 *
 * Usage:
 * 1. List targets:
 *      npx tsx scripts/list-accepted-jobright-missing-original.ts
 *    Copy the JSON array.
 *
 * 2. On https://jobright.ai (logged in), paste this whole script, then:
 *      window.JR_ORIGINAL_CONFIG.items = <paste JSON>;
 *      await window.scrapeJobrightOriginalLinks();
 *    This fetches each job page, extracts "Original Job Post" (fallback:
 *    a[class^="index_origin"]), and copies the enriched JSON to the clipboard.
 *
 * 3. On your Interviewly app (logged in, same origin as /api/graphql), paste
 *    this script again (or keep it if already loaded), then:
 *      window.JR_ORIGINAL_CONFIG.items = <paste scraped JSON>;
 *      await window.applyOriginalLinksToDb();
 *    Each item with a non-jobright originalLink is saved via updateApplication.
 *
 * Optional CONFIG:
 *   requestDelayMs — delay between JobRight page fetches (default 800)
 *   appBase        — GraphQL origin when apply runs off-app (usually leave "")
 */

(function () {
  const DEFAULT_CONFIG = {
    items: /** @type {{ id: string, link: string, originalLink?: string, error?: string }[]} */ ([]),
    requestDelayMs: 800,
    appBase: "", // e.g. "https://your-app.example" — leave "" when on the app
  };

  const UPDATE_MUTATION = `
    mutation UpdateApplicationOriginalLink($id: ID!, $originalLink: String!) {
      updateApplication(id: $id, input: { originalLink: $originalLink }) {
        ok
      }
    }
  `;

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function isJobrightHost(hostname) {
    if (!hostname) return false;
    const h = String(hostname).toLowerCase();
    return h === "jobright.ai" || h.endsWith(".jobright.ai");
  }

  function hostnameOf(url) {
    if (!url || typeof url !== "string") return null;
    try {
      return new URL(url.trim()).hostname.toLowerCase() || null;
    } catch {
      return null;
    }
  }

  function isRealOriginalLink(url) {
    const host = hostnameOf(url);
    return Boolean(host && !isJobrightHost(host));
  }

  /**
   * Same selectors as extension/src/content/lib/extract.ts extractJobrightJobFromDom.
   */
  function extractOriginalLinkFromHtml(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");

    const xpath = doc.evaluate(
      "//a[normalize-space(.)='Original Job Post']",
      doc,
      null,
      XPathResult.FIRST_ORDERED_NODE_TYPE,
      null
    );
    const originalPostEl = xpath.singleNodeValue;
    if (originalPostEl && originalPostEl.href) {
      const href = String(originalPostEl.href).trim();
      if (href) return href;
    }

    const originEl = doc.querySelector('a[class^="index_origin"]');
    if (originEl && originEl.href) {
      const href = String(originEl.href).trim();
      if (href) return href;
    }

    return "";
  }

  async function scrapeOne(link) {
    const res = await fetch(link, { credentials: "include" });
    if (!res.ok) {
      throw new Error("HTTP " + res.status + " fetching " + link);
    }
    const html = await res.text();
    const originalLink = extractOriginalLinkFromHtml(html);
    if (!originalLink) {
      throw new Error("Original Job Post link not found in page HTML");
    }
    return originalLink;
  }

  async function graphqlUpdate(appBase, id, originalLink) {
    const base = (appBase || "").replace(/\/$/, "");
    const graphqlUrl = base ? base + "/api/graphql" : "/api/graphql";
    const res = await fetch(graphqlUrl, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: UPDATE_MUTATION,
        variables: { id, originalLink },
      }),
    });
    if (!res.ok) {
      throw new Error("GraphQL HTTP " + res.status);
    }
    const json = await res.json();
    if (Array.isArray(json.errors) && json.errors.length) {
      throw new Error(json.errors[0]?.message || JSON.stringify(json.errors));
    }
    if (!json.data?.updateApplication?.ok) {
      throw new Error("updateApplication did not return ok");
    }
  }

  async function copyJson(value) {
    const text = JSON.stringify(value, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      console.log("Copied JSON to clipboard (" + value.length + " items)");
    } catch (err) {
      console.warn("Clipboard write failed; copy from console output instead", err);
      console.log(text);
    }
    return text;
  }

  /**
   * Step 2 — run on jobright.ai with CONFIG.items = [{ id, link }, ...]
   */
  async function scrapeJobrightOriginalLinks(config) {
    const cfg = { ...DEFAULT_CONFIG, ...(config || window.JR_ORIGINAL_CONFIG || {}) };
    const items = Array.isArray(cfg.items) ? cfg.items : [];
    if (!items.length) {
      throw new Error("CONFIG.items is empty — paste output from list-accepted-jobright-missing-original.ts");
    }
    if (!isJobrightHost(location.hostname)) {
      console.warn(
        "You are not on jobright.ai — same-origin page fetches may fail. Prefer running scrape on https://jobright.ai"
      );
    }

    const out = [];
    let ok = 0;
    let failed = 0;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const id = String(item.id || "").trim();
      const link = String(item.link || "").trim();
      const row = { id, link, originalLink: "", error: undefined };
      console.log("[" + (i + 1) + "/" + items.length + "] scrape " + link);

      try {
        if (!id || !link) throw new Error("Missing id or link");
        const originalLink = await scrapeOne(link);
        row.originalLink = originalLink;
        if (!isRealOriginalLink(originalLink)) {
          row.error = "Extracted URL is still jobright.ai (or invalid): " + originalLink;
          failed++;
          console.warn("  skip:", row.error);
        } else {
          ok++;
          console.log("  originalLink:", originalLink);
        }
      } catch (err) {
        row.error = err instanceof Error ? err.message : String(err);
        failed++;
        console.warn("  fail:", row.error);
      }

      out.push(row);
      window.JR_ORIGINAL_CONFIG = { ...cfg, items: out };

      if (cfg.requestDelayMs > 0 && i < items.length - 1) {
        await delay(cfg.requestDelayMs);
      }
    }

    console.log("Scrape done. ok=" + ok + " failed=" + failed);
    await copyJson(out);
    return out;
  }

  /**
   * Step 3 — run on Interviewly app with CONFIG.items including originalLink
   */
  async function applyOriginalLinksToDb(config) {
    const cfg = { ...DEFAULT_CONFIG, ...(config || window.JR_ORIGINAL_CONFIG || {}) };
    const items = Array.isArray(cfg.items) ? cfg.items : [];
    if (!items.length) {
      throw new Error("CONFIG.items is empty — paste scraped JSON from scrapeJobrightOriginalLinks()");
    }

    let updated = 0;
    let skipped = 0;
    let failed = 0;
    const results = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const id = String(item.id || "").trim();
      const originalLink = String(item.originalLink || "").trim();
      console.log("[" + (i + 1) + "/" + items.length + "] update " + id);

      if (!id || !isRealOriginalLink(originalLink)) {
        skipped++;
        console.warn("  skip: missing id or real originalLink", item.error || "");
        results.push({ id, ok: false, skipped: true, error: item.error || "no originalLink" });
        continue;
      }

      try {
        await graphqlUpdate(cfg.appBase, id, originalLink);
        updated++;
        console.log("  saved:", originalLink);
        results.push({ id, ok: true, originalLink });
      } catch (err) {
        failed++;
        const message = err instanceof Error ? err.message : String(err);
        console.warn("  fail:", message);
        results.push({ id, ok: false, error: message });
      }

      if (cfg.requestDelayMs > 0 && i < items.length - 1) {
        await delay(Math.min(cfg.requestDelayMs, 300));
      }
    }

    console.log("Apply done. updated=" + updated + " skipped=" + skipped + " failed=" + failed);
    return results;
  }

  window.JR_ORIGINAL_CONFIG = window.JR_ORIGINAL_CONFIG || { ...DEFAULT_CONFIG };
  window.scrapeJobrightOriginalLinks = scrapeJobrightOriginalLinks;
  window.applyOriginalLinksToDb = applyOriginalLinksToDb;

  console.log(
    "JobRight originalLink backfill ready.\n" +
      "1) On jobright.ai: JR_ORIGINAL_CONFIG.items = <list JSON>; await scrapeJobrightOriginalLinks()\n" +
      "2) On app: JR_ORIGINAL_CONFIG.items = <scraped JSON>; await applyOriginalLinksToDb()"
  );
})();
