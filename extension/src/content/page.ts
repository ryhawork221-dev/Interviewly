// Page content script: job auto-fill/extract, keyword highlight, selection, JobRight list fetch.
// Injected on demand into whichever page the user acts on.
import { extractJobForAutoFill } from "./lib/extract";
import { runOnce } from "./lib/guard";
import { highlightPage } from "./lib/highlight";
import { fetchJobrightJobListPage, isJobrightRecommendPage } from "./lib/jobrightList";

type PageMessage =
  | { action: "getSelection" }
  | { action: "extractAutoFillJob" }
  | { action: "highlightKeywords"; positive: string[]; negative: string[] }
  | {
      action: "fetchJobrightJobListPage";
      position?: number;
      rateLimitWaitMs?: number;
      maxRateLimitRetries?: number;
    };

const PAGE_ACTIONS = new Set([
  "getSelection",
  "extractAutoFillJob",
  "highlightKeywords",
  "fetchJobrightJobListPage",
]);

function isPageMessage(msg: unknown): msg is PageMessage {
  return (
    !!msg &&
    typeof msg === "object" &&
    typeof (msg as { action?: unknown }).action === "string" &&
    PAGE_ACTIONS.has((msg as { action: string }).action)
  );
}

runOnce("__interviewlyPageContent", () => {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!isPageMessage(msg)) return undefined;

    if (msg.action === "fetchJobrightJobListPage") {
      void (async () => {
        try {
          if (!isJobrightRecommendPage()) {
            sendResponse({
              ok: false,
              error: "Open a jobright.ai jobs tab (e.g. /jobs/recommend) first.",
            });
            return;
          }
          const position = typeof msg.position === "number" ? msg.position : 0;
          const jobList = await fetchJobrightJobListPage(position, {
            rateLimitWaitMs: msg.rateLimitWaitMs,
            maxRateLimitRetries: msg.maxRateLimitRetries,
          });
          sendResponse({ ok: true, jobList, position, count: jobList.length });
        } catch (err) {
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : "JobRight list fetch failed.",
          });
        }
      })();
      return true;
    }

    try {
      if (msg.action === "getSelection") {
        const selection = window.getSelection()?.toString()?.trim() ?? "";
        sendResponse({ ok: true, selection });
        return false;
      }

      if (msg.action === "highlightKeywords") {
        const positive = Array.isArray(msg.positive) ? msg.positive : [];
        const negative = Array.isArray(msg.negative) ? msg.negative : [];
        const { negativeCount, positiveCount } = highlightPage(negative, positive);
        sendResponse({ ok: true, negativeCount, positiveCount });
        return false;
      }

      if (msg.action === "extractAutoFillJob") {
        const result = extractJobForAutoFill();
        if (!result.ok) {
          sendResponse({ ok: false, error: result.error });
          return false;
        }
        const { company, title, description } = result.data;
        const hasContent = Boolean(company || title || description);
        if (!hasContent) {
          sendResponse({ ok: false, error: "Could not find job details on this page." });
          return false;
        }
        sendResponse({
          ok: true,
          company,
          title,
          description,
          link: result.linkForForm,
          originalLink: result.originalLinkForForm || result.data.originalLink,
        });
        return false;
      }
    } catch (err) {
      sendResponse({
        ok: false,
        error: err instanceof Error ? err.message : "Page content script error.",
      });
    }

    return false;
  });
});
