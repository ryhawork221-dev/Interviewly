import { useEffect, useState, useCallback, useRef } from "react";
import { getBaseUrl, setBaseUrl, fetchWithAuth, checkAuth } from "../api";
import { flattenJobLinksFromJson } from "../flattenJobLinks";
import ApplyBatchSection from "./ApplyBatchSection";
// import { downloadCoverLetterPdf } from "../coverLetterPdf";

interface Profile {
  _id: string;
  profile?: { info?: { name?: string } };
}

interface Template {
  _id: string;
  name?: string;
}

// interface LastResult {
//   applicationId: string;
//   company: string;
//   templateId: string;
// }

interface CheckResult {
  companyExists: boolean;
  linkExists: boolean;
  profileUsedForCompany: boolean;
  companyExistsInStore?: boolean;
  profileUsedForCompanyInStore?: boolean;
  companyBanned?: boolean;
}

interface AutoNextResponse {
  success: boolean;
  remaining: number;
  data: Record<string, unknown> | null;
  error?: string;
}

interface AutoUpdateResponse {
  success: boolean;
  error?: string;
}

type ExtractJobRes = {
  ok: boolean;
  company?: string;
  title?: string;
  description?: string;
  link?: string;
  error?: string;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function tabGet(tabId: number): Promise<chrome.tabs.Tab> {
  return new Promise((resolve, reject) => {
    chrome.tabs.get(tabId, (tab) => {
      const err = chrome.runtime.lastError;
      if (err) reject(new Error(err.message));
      else resolve(tab);
    });
  });
}

function removeTabSafe(tabId: number): Promise<void> {
  return new Promise((resolve) => {
    chrome.tabs.remove(tabId, () => resolve());
  });
}

/** Resolves when the tab's main document finishes loading (best-effort for SPAs). */
function waitForTabComplete(tabId: number, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      reject(new Error("Timed out waiting for page load"));
    }, timeoutMs);

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve();
    };

    const onUpdated = (id: number, info: chrome.tabs.TabChangeInfo, tab: chrome.tabs.Tab) => {
      if (id !== tabId) return;
      if (info.status === "complete" && tab.url && !tab.url.startsWith("chrome")) {
        finish();
      }
    };

    chrome.tabs.onUpdated.addListener(onUpdated);

    void tabGet(tabId)
      .then((t) => {
        if (t.status === "complete" && t.url && !t.url.startsWith("chrome")) {
          finish();
        }
      })
      .catch(() => {});
  });
}

async function extractAutoFillFromTab(tabId: number): Promise<ExtractJobRes> {
  let res: ExtractJobRes;
  try {
    res = (await chrome.tabs.sendMessage(tabId, {
      action: "extractAutoFillJob",
    })) as ExtractJobRes;
  } catch {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["content.js"],
    });
    res = (await chrome.tabs.sendMessage(tabId, {
      action: "extractAutoFillJob",
    })) as ExtractJobRes;
  }
  return res;
}

export default function App() {
  const [baseUrl, setBaseUrlState] = useState("");
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [profileId, setProfileId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [company, setCompany] = useState("");
  const [about, setAbout] = useState("");
  const [title, setTitle] = useState("");
  const [jd, setJd] = useState("");
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  // const [loading, setLoading] = useState(false);
  // const [lastResult, setLastResult] = useState<LastResult | null>(null);
  const [companyExists, setCompanyExists] = useState(false);
  const [companyExistsInStore, setCompanyExistsInStore] = useState(false);
  const [linkExists, setLinkExists] = useState(false);
  const [profileUsedForCompany, setProfileUsedForCompany] = useState(false);
  const [profileUsedForCompanyInStore, setProfileUsedForCompanyInStore] = useState(false);
  const [companyBanned, setCompanyBanned] = useState(false);
  // const [chatQuestions, setChatQuestions] = useState("");
  // const [chatQAList, setChatQAList] = useState<{ q: string; a: string }[]>([]);
  // const [chatLoading, setChatLoading] = useState(false);
  const [storeLoading, setStoreLoading] = useState(false);
  const [autoInitialPrompt, setAutoInitialPrompt] = useState("");
  const [autoNextPath, setAutoNextPath] = useState("/api/extension/job-json/next");
  const [autoUpdatePath, setAutoUpdatePath] = useState("/api/extension/job-json/update");
  const [autoBatchSize, setAutoBatchSize] = useState("10");
  const [autoDelayBeforePollMs, setAutoDelayBeforePollMs] = useState("2000");
  const [autoDelayAfterDoneMs, setAutoDelayAfterDoneMs] = useState("1200");
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoProcessed, setAutoProcessed] = useState(0);
  const [autoRemaining, setAutoRemaining] = useState<number | null>(null);
  const [autoStatus, setAutoStatus] = useState("Idle");
  const [autoLastError, setAutoLastError] = useState("");
  const [autoLastCodePreview, setAutoLastCodePreview] = useState("");
  const [autoCurrentJsonPreview, setAutoCurrentJsonPreview] = useState("");
  const [autoChatTabId, setAutoChatTabId] = useState<number | null>(null);
  const [jdNegativeCount, setJdNegativeCount] = useState(0);
  const [jdPositiveCount, setJdPositiveCount] = useState(0);
  const [storedNegativeKeywords, setStoredNegativeKeywords] = useState<string[]>([]);
  const [storedPositiveKeywords, setStoredPositiveKeywords] = useState<string[]>([]);
  const [highlightStatus, setHighlightStatus] = useState("");
  const [pageNegativeCount, setPageNegativeCount] = useState<number | null>(null);
  const [pagePositiveCount, setPagePositiveCount] = useState<number | null>(null);
  const [autoFillStatus, setAutoFillStatus] = useState("");
  const autoRunningRef = useRef(false);
  const handleStoreRef = useRef<(() => Promise<void>) | undefined>(undefined);

  const [linkQueueUrls, setLinkQueueUrls] = useState<string[]>([]);
  const [linkQueueRunning, setLinkQueueRunning] = useState(false);
  const [linkQueueStatus, setLinkQueueStatus] = useState("");
  const [linkQueueError, setLinkQueueError] = useState("");
  const [linkQueuePostLoadMs, setLinkQueuePostLoadMs] = useState("2500");
  const [linkQueueLoadTimeoutMs, setLinkQueueLoadTimeoutMs] = useState("90000");
  const linkQueueRunningRef = useRef(false);
  const jobLinksFileInputRef = useRef<HTMLInputElement>(null);

  const profileIdRef = useRef(profileId);
  const templateIdRef = useRef(templateId);
  useEffect(() => {
    profileIdRef.current = profileId;
  }, [profileId]);
  useEffect(() => {
    templateIdRef.current = templateId;
  }, [templateId]);

  const clearForm = useCallback(() => {
    setCompany("");
    setAbout("");
    setTitle("");
    setJd("");
    setLink("");
  }, []);

  const useCurrentLink = useCallback(async () => {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = tabs[0]?.url;
    if (url) setLink(url);
  }, []);

  const autoFillFromActiveTab = useCallback(async () => {
    clearForm();
    setAutoFillStatus("Reading…");
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) {
        setAutoFillStatus("No active tab");
        setTimeout(() => setAutoFillStatus(""), 3000);
        return;
      }
      const url = tab.url ?? "";

      type ExtractRes = {
        ok: boolean;
        company?: string;
        title?: string;
        description?: string;
        link?: string;
        error?: string;
      };

      let res: ExtractRes;
      try {
        res = (await chrome.tabs.sendMessage(tab.id, {
          action: "extractAutoFillJob",
        })) as ExtractRes;
      } catch {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["content.js"],
        });
        res = (await chrome.tabs.sendMessage(tab.id, {
          action: "extractAutoFillJob",
        })) as ExtractRes;
      }

      if (!res?.ok) {
        setAutoFillStatus(res?.error ?? "Could not read page");
        setTimeout(() => setAutoFillStatus(""), 4000);
        return;
      }

      if (res.company?.trim()) setCompany(res.company.trim());
      if (res.title?.trim()) setTitle(res.title.trim());
      if (res.description?.trim()) setJd(res.description.trim());
      const linkVal = res.link?.trim() ? res.link.trim() : url;
      if (linkVal) setLink(linkVal);

      setAutoFillStatus("Done");
      setTimeout(() => setAutoFillStatus(""), 2000);
    } catch (e) {
      setAutoFillStatus(e instanceof Error ? e.message : "Failed");
      setTimeout(() => setAutoFillStatus(""), 4000);
    }
  }, [clearForm]);

  const highlightKeywordsOnActiveTab = useCallback(async () => {
    setHighlightStatus("Highlighting...");
    setPageNegativeCount(null);
    setPagePositiveCount(null);
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) {
        setHighlightStatus("No active tab");
        return;
      }
      const res = await chrome.tabs.sendMessage(tab.id, {
        action: "highlightKeywords",
        positive: storedPositiveKeywords,
        negative: storedNegativeKeywords,
      });
      if (res?.ok && (typeof res.negativeCount === "number" || typeof res.positiveCount === "number")) {
        setPageNegativeCount(typeof res.negativeCount === "number" ? res.negativeCount : 0);
        setPagePositiveCount(typeof res.positiveCount === "number" ? res.positiveCount : 0);
      }
      setHighlightStatus("Done");
      setTimeout(() => setHighlightStatus(""), 2000);
    } catch (e) {
      setHighlightStatus(e instanceof Error ? e.message : "Failed");
      setTimeout(() => setHighlightStatus(""), 3000);
    }
  }, [storedPositiveKeywords, storedNegativeKeywords]);

  const loadBaseUrl = useCallback(() => {
    getBaseUrl().then(setBaseUrlState);
  }, []);

  const verifyAuth = useCallback(async () => {
    const ok = await checkAuth();
    setLoggedIn(ok);
    if (ok) {
      const [profRes, tplRes] = await Promise.all([
        fetchWithAuth("/api/profiles"),
        fetchWithAuth("/api/templates"),
      ]);
      if (profRes.ok) {
        const data = await profRes.json();
        setProfiles(data);
        if (data.length && !profileId) setProfileId(data[0]._id);
      }
      if (tplRes.ok) {
        const data = await tplRes.json();
        setTemplates(data);
        if (data.length && !templateId) setTemplateId(data[0]._id);
      }
    }
  }, [profileId, templateId]);

  useEffect(() => {
    loadBaseUrl();
  }, [loadBaseUrl]);

  useEffect(() => {
    if (baseUrl) verifyAuth();
    else setLoggedIn(false);
  }, [baseUrl, verifyAuth]);

  useEffect(() => {
    chrome.storage.local.get(
      [
        "autoInitialPrompt",
        "autoNextPath",
        "autoUpdatePath",
        "autoBatchSize",
        "autoDelayBeforePollMs",
        "autoDelayAfterDoneMs",
      ],
      (data) => {
        if (typeof data.autoInitialPrompt === "string") setAutoInitialPrompt(data.autoInitialPrompt);
        if (typeof data.autoNextPath === "string") setAutoNextPath(data.autoNextPath);
        if (typeof data.autoUpdatePath === "string") setAutoUpdatePath(data.autoUpdatePath);
        if (typeof data.autoBatchSize === "string") setAutoBatchSize(data.autoBatchSize);
        if (typeof data.autoDelayBeforePollMs === "string") setAutoDelayBeforePollMs(data.autoDelayBeforePollMs);
        if (typeof data.autoDelayAfterDoneMs === "string") setAutoDelayAfterDoneMs(data.autoDelayAfterDoneMs);
      }
    );
  }, []);

  useEffect(() => {
    chrome.storage.local.get(["highlightNegativeKeywords", "highlightPositiveKeywords"], (data) => {
      const negText = typeof data.highlightNegativeKeywords === "string" ? data.highlightNegativeKeywords : "";
      const posText = typeof data.highlightPositiveKeywords === "string" ? data.highlightPositiveKeywords : "";
      setStoredNegativeKeywords(negText.split(/[\n,]/g).map((s) => s.trim().toLowerCase()).filter(Boolean));
      setStoredPositiveKeywords(posText.split(/[\n,]/g).map((s) => s.trim().toLowerCase()).filter(Boolean));
    });
  }, []);

  useEffect(() => {
    const jdLower = jd.trim().toLowerCase();
    if (!jdLower) {
      setJdNegativeCount(0);
      setJdPositiveCount(0);
      return;
    }
    let neg = 0;
    let pos = 0;
    for (const kw of storedNegativeKeywords) {
      if (jdLower.includes(kw)) neg += 1;
    }
    for (const kw of storedPositiveKeywords) {
      if (jdLower.includes(kw)) pos += 1;
    }
    setJdNegativeCount(neg);
    setJdPositiveCount(pos);
  }, [jd, storedNegativeKeywords, storedPositiveKeywords]);

  useEffect(() => {
    chrome.storage.local.set({
      autoInitialPrompt,
      autoNextPath,
      autoUpdatePath,
      autoBatchSize,
      autoDelayBeforePollMs,
      autoDelayAfterDoneMs,
    });
  }, [
    autoInitialPrompt,
    autoNextPath,
    autoUpdatePath,
    autoBatchSize,
    autoDelayBeforePollMs,
    autoDelayAfterDoneMs,
  ]);

  useEffect(() => {
    autoRunningRef.current = autoRunning;
  }, [autoRunning]);

  useEffect(() => {
    const listener = (
      msg: { type: string; field?: string; value?: string },
      _sender: chrome.runtime.MessageSender
    ) => {
      if (msg.type === "PENDING_FIELD" && msg.field != null && msg.value != null) {
        if (msg.field === "company") setCompany(msg.value);
        else if (msg.field === "title") setTitle(msg.value);
        else if (msg.field === "description") setJd(msg.value);
        else if (msg.field === "link") setLink(msg.value);
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  useEffect(() => {
    chrome.storage.local.get(
      ["pendingCompany", "pendingTitle", "pendingDescription", "pendingLink"],
      (data) => {
        if (data.pendingCompany) {
          setCompany((c) => data.pendingCompany || c);
          chrome.storage.local.remove("pendingCompany");
        }
        if (data.pendingTitle) {
          setTitle((t) => data.pendingTitle || t);
          chrome.storage.local.remove("pendingTitle");
        }
        if (data.pendingDescription) {
          setJd((j) => data.pendingDescription || j);
          chrome.storage.local.remove("pendingDescription");
        }
        if (data.pendingLink) {
          setLink((l) => data.pendingLink || l);
          chrome.storage.local.remove("pendingLink");
        }
      }
    );
  }, [loggedIn]);

  const runCheck = useCallback(async () => {
    const companyTrim = company.trim();
    const linkTrim = link.trim();
    if (!companyTrim && !linkTrim && !profileId) {
      setCompanyExists(false);
      setCompanyExistsInStore(false);
      setLinkExists(false);
      setProfileUsedForCompany(false);
      setProfileUsedForCompanyInStore(false);
      setCompanyBanned(false);
      return;
    }
    try {
      const params = new URLSearchParams();
      if (companyTrim) params.set("company", companyTrim);
      if (linkTrim) params.set("link", linkTrim);
      if (profileId) params.set("profileId", profileId);
      const res = await fetchWithAuth(`/api/applications/check?${params.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as CheckResult;
        setCompanyExists(data.companyExists ?? false);
        setCompanyExistsInStore(data.companyExistsInStore ?? false);
        setLinkExists(data.linkExists ?? false);
        setProfileUsedForCompany(data.profileUsedForCompany ?? false);
        setProfileUsedForCompanyInStore(data.profileUsedForCompanyInStore ?? false);
        setCompanyBanned(data.companyBanned ?? false);
      } else {
        setCompanyExists(false);
        setCompanyExistsInStore(false);
        setLinkExists(false);
        setProfileUsedForCompany(false);
        setProfileUsedForCompanyInStore(false);
        setCompanyBanned(false);
      }
    } catch {
      setCompanyExists(false);
      setCompanyExistsInStore(false);
      setLinkExists(false);
      setProfileUsedForCompany(false);
      setProfileUsedForCompanyInStore(false);
      setCompanyBanned(false);
    } finally {
    }
  }, [company, link, profileId]);

  useEffect(() => {
    if (!loggedIn) return;
    const t = setTimeout(runCheck, 400);
    return () => clearTimeout(t);
  }, [loggedIn, company, link, profileId, runCheck]);

  const handleSaveBaseUrl = async () => {
    const url = baseUrl.trim().replace(/\/$/, "") || "http://localhost:3000";
    await setBaseUrl(url);
    setBaseUrlState(url);
    setLoggedIn(null);
    await verifyAuth();
  };

  const handleOpenLogin = () => {
    const url = baseUrl.trim() || "http://localhost:3000";
    chrome.tabs.create({ url: `${url.replace(/\/$/, "")}/auth` });
  };

  // const handleGenerate = async (e: React.FormEvent) => {
  //   e.preventDefault();
  //   setError("");
  //   if (!company.trim() || !title.trim() || !jd.trim()) {
  //     setError("Com, Title, and JD are required.");
  //     return;
  //   }
  //   if (!profileId) {
  //     setError("Please select a profile.");
  //     return;
  //   }
  //   setLoading(true);
  //   try {
  //     const res = await fetchWithAuth("/api/generate-resume", {
  //       method: "POST",
  //       headers: { "Content-Type": "application/json" },
  //       body: JSON.stringify({
  //         company: company.trim(),
  //         title: title.trim(),
  //         aboutCompany: about.trim(),
  //         description: jd.trim(),
  //         link: link.trim(),
  //         profileId,
  //       }),
  //     });
  //     const data = await res.json();
  //     if (!res.ok) {
  //       setError((data as { error?: string }).error ?? "Generation failed");
  //       setLoading(false);
  //       return;
  //     }
  //     const applicationId = (data as { id?: string }).id;
  //     if (!applicationId) {
  //       setError("No application ID returned");
  //       setLoading(false);
  //       return;
  //     }
  //     const selectedTemplateId = templateId || templates[0]?._id || "";
  //     const companyName = company.trim();
  //     setLastResult({ applicationId, company: companyName, templateId: selectedTemplateId });
  //     setChatQAList([]);

  //     const pdfRes = await fetchWithAuth(
  //       `/api/applications/${applicationId}/resume-pdf?templateId=${encodeURIComponent(selectedTemplateId)}`
  //     );
  //     if (pdfRes.ok) {
  //       const blob = await pdfRes.blob();
  //       const pdfUrl = URL.createObjectURL(blob);
  //       const a = document.createElement("a");
  //       a.href = pdfUrl;
  //       a.download = `resume-${companyName.replace(/[^a-zA-Z0-9-_]/g, "-")}.pdf`;
  //       a.click();
  //       URL.revokeObjectURL(pdfUrl);
  //     }

  //     setCompany("");
  //     setAbout("");
  //     setTitle("");
  //     setJd("");
  //     setLink("");
  //   } catch (err) {
  //     setError(err instanceof Error ? err.message : "Something went wrong.");
  //   }
  //   setLoading(false);
  // };

  // const handleDownloadResume = async () => {
  //   if (!lastResult) return;
  //   setError("");
  //   try {
  //     const res = await fetchWithAuth(
  //       `/api/applications/${lastResult.applicationId}/resume-pdf?templateId=${encodeURIComponent(lastResult.templateId)}`
  //     );
  //     if (!res.ok) throw new Error("Download failed");
  //     const blob = await res.blob();
  //     const url = URL.createObjectURL(blob);
  //     const a = document.createElement("a");
  //     a.href = url;
  //     a.download = `resume-${lastResult.company.replace(/[^a-zA-Z0-9-_]/g, "-")}.pdf`;
  //     a.click();
  //     URL.revokeObjectURL(url);
  //   } catch (e) {
  //     setError(e instanceof Error ? e.message : "Download failed");
  //   }
  // };

  // const handleDownloadCoverLetter = async () => {
  //   if (!lastResult) return;
  //   setError("");
  //   try {
  //     const res = await fetchWithAuth(`/api/applications/${lastResult.applicationId}`);
  //     if (!res.ok) throw new Error("Failed to load application");
  //     const app = await res.json();
  //     const coverLetter = (app as { coverLetter?: string }).coverLetter ?? "";
  //     downloadCoverLetterPdf(
  //       coverLetter,
  //       `cover-letter-${lastResult.company.replace(/[^a-zA-Z0-9-_]/g, "-")}.pdf`
  //     );
  //   } catch (e) {
  //     setError(e instanceof Error ? e.message : "Download failed");
  //   }
  // };

  const handleStore = async () => {
    setError("");
    if (!company.trim() || !title.trim() || !jd.trim() || !link.trim()) {
      setError("Com, Title, JD, and Link are required.");
      return;
    }
    setStoreLoading(true);
    try {
      const res = await fetchWithAuth("/api/extension/store", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company: company.trim(),
          title: title.trim(),
          jd: jd.trim(),
          link: link.trim(),
          about: about.trim(),
          profileId: profileId || undefined,
          templateId: templateId || undefined,
          skipGoogleSheet: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError((data as { error?: string }).error ?? "Store failed");
        return;
      }
      setCompany("");
      setAbout("");
      setTitle("");
      setJd("");
      setLink("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Store failed");
    } finally {
      setStoreLoading(false);
    }
  };

  handleStoreRef.current = handleStore;

  const stopLinkQueue = useCallback(() => {
    linkQueueRunningRef.current = false;
    setLinkQueueStatus("Stopping…");
  }, []);

  const onJobLinksFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result ?? "");
        const json: unknown = JSON.parse(text);
        const urls = flattenJobLinksFromJson(json);
        setLinkQueueUrls(urls);
        setLinkQueueStatus(`Loaded ${urls.length} link(s) from ${file.name}`);
        setLinkQueueError("");
      } catch (err) {
        setLinkQueueError(err instanceof Error ? err.message : "Invalid JSON");
      }
    };
    reader.readAsText(file);
  }, []);

  const runLinkQueue = useCallback(async () => {
    if (linkQueueRunningRef.current) return;
    if (linkQueueUrls.length === 0) {
      setLinkQueueError("Load links first (choose a JSON file).");
      return;
    }

    linkQueueRunningRef.current = true;
    setLinkQueueRunning(true);
    setLinkQueueError("");

    let success = 0;
    let skipped = 0;
    let stoppedByUser = false;

    const postLoad = Math.max(0, Number.parseInt(linkQueuePostLoadMs, 10) || 2500);
    const loadTimeout = Math.max(5000, Number.parseInt(linkQueueLoadTimeoutMs, 10) || 90000);

    for (let i = 0; i < linkQueueUrls.length; i++) {
      if (!linkQueueRunningRef.current) {
        stoppedByUser = true;
        setLinkQueueStatus(`Stopped · stored ${success}, skipped ${skipped}`);
        break;
      }

      const jobUrl = linkQueueUrls[i];
      let tabId: number | undefined;

      try {
        setLinkQueueStatus(`[${i + 1}/${linkQueueUrls.length}] Opening…`);

        const tab = await chrome.tabs.create({ url: jobUrl, active: true });
        tabId = tab?.id ?? undefined;
        if (tabId == null) throw new Error("Could not create tab");

        setLinkQueueStatus(`[${i + 1}/${linkQueueUrls.length}] Loading…`);
        await waitForTabComplete(tabId, loadTimeout);
        await sleep(postLoad);

        setLinkQueueStatus(`[${i + 1}/${linkQueueUrls.length}] Extracting…`);
        const res = await extractAutoFillFromTab(tabId);
        const loadedTab = await tabGet(tabId).catch(() => null);
        const pageUrl = loadedTab?.url ?? jobUrl;

        if (!res?.ok) {
          skipped += 1;
          setLinkQueueStatus(`[${i + 1}/${linkQueueUrls.length}] Skipped · ${res?.error ?? "unsupported page"}`);
          continue;
        }

        const company = (res.company ?? "").trim();
        const title = (res.title ?? "").trim();
        const jd = (res.description ?? "").trim();
        const linkVal = ((res.link?.trim() ? res.link.trim() : "") || pageUrl || jobUrl).trim();

        if (!company || !title || !jd || !linkVal) {
          skipped += 1;
          setLinkQueueStatus(`[${i + 1}/${linkQueueUrls.length}] Skipped · missing fields`);
          continue;
        }

        setLinkQueueStatus(`[${i + 1}/${linkQueueUrls.length}] Storing…`);
        const storeRes = await fetchWithAuth("/api/extension/store", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            company,
            title,
            jd,
            link: linkVal,
            about: "",
            profileId: profileIdRef.current || undefined,
            templateId: templateIdRef.current || undefined,
            skipGoogleSheet: true,
          }),
        });
        const storeData = (await storeRes.json()) as { error?: string };
        if (!storeRes.ok) {
          skipped += 1;
          const errMsg = storeData.error ?? "Store failed";
          setLinkQueueError(errMsg);
          setLinkQueueStatus(`[${i + 1}/${linkQueueUrls.length}] Skipped · ${errMsg}`);
          continue;
        }

        success += 1;
        setLinkQueueStatus(`[${i + 1}/${linkQueueUrls.length}] Stored · ok ${success}, skipped ${skipped}`);
      } catch (e) {
        skipped += 1;
        const msg = e instanceof Error ? e.message : "Error";
        setLinkQueueError(msg);
        setLinkQueueStatus(`[${i + 1}/${linkQueueUrls.length}] Error · ${msg}`);
      } finally {
        if (tabId != null) {
          try {
            await removeTabSafe(tabId);
          } catch {
            /* ignore */
          }
        }
      }
    }

    linkQueueRunningRef.current = false;
    setLinkQueueRunning(false);
    if (!stoppedByUser) {
      setLinkQueueStatus(`Finished · stored ${success}, skipped ${skipped}`);
    }
  }, [linkQueueUrls, linkQueuePostLoadMs, linkQueueLoadTimeoutMs]);

  useEffect(() => {
    const runPending = (value: string | undefined | null) => {
      if (value === "autofill") {
        void autoFillFromActiveTab();
        return true;
      }
      if (value === "store") {
        void handleStoreRef.current?.();
        return true;
      }
      if (value === "check-webpage") {
        void highlightKeywordsOnActiveTab();
        return true;
      }
      return false;
    };

    const onStorage = (
      changes: { [key: string]: chrome.storage.StorageChange },
      areaName: string
    ) => {
      if (areaName !== "local" || changes.pendingHotkey === undefined) return;
      const next = changes.pendingHotkey.newValue;
      if (typeof next === "string" && runPending(next)) {
        chrome.storage.local.remove("pendingHotkey");
      }
    };

    chrome.storage.onChanged.addListener(onStorage);
    chrome.storage.local.get("pendingHotkey", (data) => {
      const p = data.pendingHotkey;
      if (typeof p === "string" && runPending(p)) {
        chrome.storage.local.remove("pendingHotkey");
      }
    });

    return () => chrome.storage.onChanged.removeListener(onStorage);
  }, [autoFillFromActiveTab, highlightKeywordsOnActiveTab]);

  const sendMessageToTab = useCallback(async (tabId: number, message: unknown) => {
    const response = await chrome.tabs.sendMessage(tabId, message);
    return response as Record<string, unknown>;
  }, []);

  const getChatGptTab = useCallback(async (): Promise<chrome.tabs.Tab | null> => {
    const tabs = await chrome.tabs.query({});
    const match = tabs.find((t) => {
      const url = t.url ?? "";
      return /^https:\/\/(chatgpt\.com|chat\.openai\.com)\//i.test(url);
    });
    return match ?? null;
  }, []);

  const openChatGptTab = useCallback(async () => {
    const tab = await chrome.tabs.create({ url: "https://chatgpt.com/" });
    if (tab.id != null) setAutoChatTabId(tab.id);
  }, []);

  const stopAutoRun = useCallback(() => {
    autoRunningRef.current = false;
    setAutoRunning(false);
    setAutoStatus("Stopping...");
  }, []);

  const runAutomation = useCallback(async () => {
    autoRunningRef.current = true;
    setAutoRunning(true);
    setAutoLastError("");
    setAutoStatus("Finding chatgpt.com tab...");

    const nextPath = autoNextPath.trim();
    const updatePath = autoUpdatePath.trim();
    const batchSize = Math.max(1, Number.parseInt(autoBatchSize, 10) || 10);
    const delayBeforePoll = Math.max(0, Number.parseInt(autoDelayBeforePollMs, 10) || 2000);
    const delayAfterDone = Math.max(0, Number.parseInt(autoDelayAfterDoneMs, 10) || 1200);
    let processedInCurrentChat = 0;

    try {
      let tab = await getChatGptTab();
      if (!tab?.id) {
        setAutoStatus("Opening chatgpt.com...");
        tab = await chrome.tabs.create({ url: "https://chatgpt.com/" });
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
      if (!tab?.id) {
        throw new Error("Unable to open chatgpt.com tab.");
      }

      setAutoChatTabId(tab.id);
      setAutoStatus("Checking content script...");
      let ping: { ok: boolean; isChatGpt?: boolean; error?: string };
      try {
        ping = (await sendMessageToTab(tab.id, {
          action: "chatgptPing",
        })) as { ok: boolean; isChatGpt?: boolean; error?: string };
      } catch {
        setAutoStatus("Injecting content script...");
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["content.js"],
        });
        ping = (await sendMessageToTab(tab.id, {
          action: "chatgptPing",
        })) as { ok: boolean; isChatGpt?: boolean; error?: string };
      }
      if (!ping?.ok || !ping.isChatGpt) {
        throw new Error(ping?.error || "Content script is not available on chatgpt.com tab.");
      }

      while (true) {
        if (!autoRunningRef.current) {
          setAutoStatus("Stopped");
          break;
        }

        setAutoStatus("Fetching next JSON...");
        const nextRes = await fetchWithAuth(nextPath);
        const nextData = (await nextRes.json()) as AutoNextResponse;
        if (!nextRes.ok || !nextData.success) {
          throw new Error(nextData.error || "Failed to fetch next JSON data.");
        }

        setAutoRemaining(nextData.remaining ?? null);
        if (!nextData.data || nextData.remaining <= 0) {
          setAutoStatus("Completed");
          setAutoRunning(false);
          break;
        }

        if (processedInCurrentChat === 0 || processedInCurrentChat >= batchSize) {
          setAutoStatus("Creating new chat...");
          const newChatRes = (await sendMessageToTab(tab.id, {
            action: "chatgptNewChat",
            initialPrompt: autoInitialPrompt,
            delayMsAfterCreate: 1500,
            timeoutMs: 90000,
          })) as { ok: boolean; error?: string };
          if (!newChatRes.ok) throw new Error(newChatRes.error || "Failed to create new chat.");
          processedInCurrentChat = 0;
        }

        const jsonText = JSON.stringify(nextData.data);
        setAutoCurrentJsonPreview(jsonText.slice(0, 300));
        setAutoStatus("Sending JSON to ChatGPT...");

        const submitRes = (await sendMessageToTab(tab.id, {
          action: "chatgptSubmitPrompt",
          prompt: jsonText,
          delayMsBeforePoll: delayBeforePoll,
          delayMsAfterDone: delayAfterDone,
          timeoutMs: 240000,
        })) as { ok: boolean; code?: string; error?: string };

        if (!submitRes.ok) throw new Error(submitRes.error || "Failed to submit prompt.");

        const codeText = (submitRes.code || "").trim();
        setAutoLastCodePreview(codeText.slice(0, 300));
        if (!codeText) {
          setAutoStatus("No code returned, skipping update...");
          await new Promise((resolve) => setTimeout(resolve, 500));
          continue;
        }

        setAutoStatus("Updating server...");
        const updateRes = await fetchWithAuth(updatePath, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            json: jsonText,
            data: nextData.data,
            code: codeText,
          }),
        });
        const updateData = (await updateRes.json()) as AutoUpdateResponse;
        if (!updateRes.ok || !updateData.success) {
          throw new Error(updateData.error || "Failed to update processed JSON.");
        }

        processedInCurrentChat += 1;
        setAutoProcessed((value) => value + 1);
        setAutoStatus("Processed one JSON");
      }
    } catch (err) {
      setAutoLastError(err instanceof Error ? err.message : "Auto run failed");
      setAutoStatus("Failed");
    } finally {
      autoRunningRef.current = false;
      setAutoRunning(false);
    }
  }, [
    autoBatchSize,
    autoDelayAfterDoneMs,
    autoDelayBeforePollMs,
    autoInitialPrompt,
    autoNextPath,
    autoUpdatePath,
    getChatGptTab,
    sendMessageToTab,
  ]);

  // const handleChatSubmit = async (e: React.FormEvent) => {
  //   e.preventDefault();
  //   if (!lastResult || !chatQuestions.trim()) return;
  //   const promptText = chatQuestions.trim();
  //   setChatLoading(true);
  //   setError("");
  //   try {
  //     const res = await fetchWithAuth(`/api/applications/${lastResult.applicationId}/answer-questions`, {
  //       method: "POST",
  //       headers: { "Content-Type": "application/json" },
  //       body: JSON.stringify({ prompt: promptText }),
  //     });
  //     const data = await res.json();
  //     if (!res.ok) throw new Error((data as { error?: string }).error ?? "Failed to get answers");
  //     const answer = (data as { answer?: string }).answer ?? "";
  //     setChatQAList((prev) => [...prev, { q: promptText, a: answer }]);
  //     setChatQuestions("");
  //   } catch (err) {
  //     setError(err instanceof Error ? err.message : "Failed to get answers");
  //   } finally {
  //     setChatLoading(false);
  //   }
  // };

  if (loggedIn === null && baseUrl) {
    return (
      <div style={{ padding: "8px 0" }}>
        <p>Checking login…</p>
      </div>
    );
  }

  if (!baseUrl || !loggedIn) {
    return (
      <div>
        <h2 style={{ margin: "0 0 12px", fontSize: "16px" }}>Interviewly</h2>
        <label>App URL</label>
        <input
          type="url"
          value={baseUrl}
          onChange={(e) => setBaseUrlState(e.target.value)}
          placeholder="http://localhost:3000"
          style={{ marginBottom: "8px" }}
        />
        <button type="button" className="btn-primary" onClick={handleSaveBaseUrl} style={{ marginBottom: "8px" }}>
          Save URL
        </button>
        {baseUrl && !loggedIn && (
          <>
            <p style={{ margin: "8px 0", fontSize: "13px", color: "#71717a" }}>
              Log in to the app in a tab, then click below.
            </p>
            <button type="button" className="btn-secondary" onClick={handleOpenLogin}>
              Open login page
            </button>
            <button type="button" className="btn-secondary" onClick={verifyAuth} style={{ marginLeft: "8px" }}>
              I’ve logged in
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <div>
      <h2 style={{ margin: "0 0 6px", fontSize: "13px" }}>Interviewly</h2>
      <p style={{ margin: "0 0 8px", fontSize: "11px", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
        <button type="button" className="link-style" onClick={clearForm}>
          Clear form
        </button>
      </p>
      <form onSubmit={(e) => e.preventDefault()}>
        <div style={{ marginBottom: "6px" }}>
          <label>Profile</label>
          <select
            value={profileId}
            onChange={(e) => setProfileId(e.target.value)}
            style={{
              borderColor: profileUsedForCompany || profileUsedForCompanyInStore ? "#dc2626" : undefined,
              borderWidth: profileUsedForCompany || profileUsedForCompanyInStore ? 2 : undefined,
            }}
          >
            <option value="">Select profile</option>
            {profiles.map((p) => (
              <option key={p._id} value={p._id}>
                {p.profile?.info?.name ?? p._id}
              </option>
            ))}
          </select>
        </div>
        <div style={{ marginBottom: "6px" }}>
          <label>Resume theme</label>
          <select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
            <option value="">Select theme</option>
            {templates.map((t) => (
              <option key={t._id} value={t._id}>
                {t.name ?? t._id}
              </option>
            ))}
          </select>
        </div>
        <div style={{ marginBottom: "6px" }}>
          <label>Com *</label>
          <input
            type="text"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            required
            placeholder="Company name"
            style={{
              borderColor: companyExists || companyExistsInStore ? "#dc2626" : undefined,
              borderWidth: companyExists || companyExistsInStore ? 2 : undefined,
            }}
          />
          {companyBanned && (
            <p style={{ margin: "4px 0 0", fontSize: "11px", color: "#71717a" }}>
              Banned company — duplicate check skipped for this name.
            </p>
          )}
        </div>
        <div style={{ marginBottom: "6px", display: "none" }}>
          <label>about</label>
          <textarea
            value={about}
            onChange={(e) => setAbout(e.target.value)}
            placeholder="About company"
            rows={1}
          />
        </div>
        <div style={{ marginBottom: "6px" }}>
          <label>Title *</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            placeholder="Job title"
          />
        </div>
        <div style={{ marginBottom: "6px" }}>
          <label>
            JD *
            <button
              type="button"
              onClick={highlightKeywordsOnActiveTab}
              style={{ marginLeft: "6px", background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: "11px", color: "#2563eb", textDecoration: "underline" }}
              title="Scan active tab and highlight positive/negative keywords"
            >
              check
            </button>
            {(pageNegativeCount !== null || pagePositiveCount !== null) && (
              <span style={{ marginLeft: "6px", fontSize: "11px", fontWeight: "normal", color: "#71717a" }}>
                (negative: <span style={{ color: "#dc2626" }}>{pageNegativeCount ?? 0}</span>, positive: <span style={{ color: "#16a34a" }}>{pagePositiveCount ?? 0}</span>)
              </span>
            )}
            {highlightStatus && <span style={{ marginLeft: "6px", fontSize: "11px", color: "#71717a" }}>{highlightStatus}</span>}
          </label>
          <textarea
            value={jd}
            onChange={(e) => setJd(e.target.value)}
            required
            placeholder="Job description"
            rows={3}
            style={{
              borderColor: jdNegativeCount > 0 ? "#dc2626" : jdPositiveCount > 0 ? "#16a34a" : undefined,
              borderWidth: jdNegativeCount > 0 || jdPositiveCount > 0 ? 2 : undefined,
            }}
          />
        </div>
        <div style={{ marginBottom: "6px" }}>
          <label>
            Link *
            <button type="button" className="link-style" onClick={useCurrentLink} style={{ marginLeft: "6px" }}>
              use this link
            </button>
          </label>
          <input
            type="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            required
            placeholder="Job link"
            style={{
              borderColor: linkExists ? "#dc2626" : undefined,
              borderWidth: linkExists ? 2 : undefined,
            }}
          />
        </div>
        <div className="fill-by-row">
          <button
            type="button"
            className="link-style"
            onClick={autoFillFromActiveTab}
            title="Clears the form, then fills from the active tab (JobRight, Indeed, dice.com/job-detail/…, simplyhired.com/job/…, diversityjobs.com/career/…, jobs.workable.com/…, …)"
          >
            Auto-fill
          </button>
          {autoFillStatus && <span>{autoFillStatus}</span>}
        </div>
        {error && <p className="error">{error}</p>}
        {/* Generate Resume button hidden for now */}
        {/* <button type="submit" className="btn-primary" disabled={loading}>...</button> */}
        <button
          type="button"
          className="btn-primary"
          disabled={storeLoading || !company.trim() || !title.trim() || !jd.trim() || !link.trim()}
          onClick={handleStore}
        >
          {storeLoading ? "Storing…" : "Store to app"}
        </button>
      </form>
      <details style={{ marginTop: "10px", borderTop: "1px solid #e4e4e7", paddingTop: "8px" }}>
        <summary style={{ margin: "0 0 6px", fontSize: "12px", fontWeight: 600, cursor: "pointer" }}>
          Job links queue
        </summary>
        <p style={{ margin: "0 0 6px", fontSize: "11px", color: "#71717a" }}>
          Load a JSON file (batch → name → links). Opens each tab focused, auto-fills from supported job sites, stores to the
          app, then closes the tab. Select profile/theme above before starting.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "6px", alignItems: "center" }}>
          <button type="button" className="btn-secondary" onClick={() => jobLinksFileInputRef.current?.click()}>
            Choose JSON file
          </button>
          <input
            ref={jobLinksFileInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: "none" }}
            onChange={onJobLinksFileChange}
          />
          <span style={{ fontSize: "11px", color: "#3f3f46" }}>{linkQueueUrls.length} in queue</span>
        </div>
        <div style={{ marginBottom: "6px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
          <div>
            <label style={{ fontSize: "11px" }}>Wait after load (ms)</label>
            <input
              type="number"
              min={0}
              value={linkQueuePostLoadMs}
              onChange={(e) => setLinkQueuePostLoadMs(e.target.value)}
            />
          </div>
          <div>
            <label style={{ fontSize: "11px" }}>Page load timeout (ms)</label>
            <input
              type="number"
              min={5000}
              value={linkQueueLoadTimeoutMs}
              onChange={(e) => setLinkQueueLoadTimeoutMs(e.target.value)}
            />
          </div>
        </div>
        <div style={{ display: "flex", gap: "6px", marginBottom: "6px" }}>
          <button type="button" className="btn-primary" onClick={runLinkQueue} disabled={linkQueueRunning} style={{ flex: 1 }}>
            {linkQueueRunning ? "Running…" : "Start queue"}
          </button>
          <button type="button" className="btn-secondary" onClick={stopLinkQueue} disabled={!linkQueueRunning} style={{ flex: 1 }}>
            Stop
          </button>
        </div>
        {linkQueueStatus && (
          <p style={{ margin: "4px 0 0", fontSize: "11px", color: "#3f3f46", wordBreak: "break-word" }}>{linkQueueStatus}</p>
        )}
        {linkQueueError && <p className="error">{linkQueueError}</p>}
      </details>
      <ApplyBatchSection />
      {/*
      {lastResult && (
        <div className="success-row">
          <p style={{ margin: "0 0 4px", fontWeight: 600, fontSize: "12px" }}>{lastResult.company}</p>
          <button type="button" className="btn-secondary" onClick={handleDownloadResume} style={{ marginRight: "4px" }}>
            Resume
          </button>
          <button type="button" className="btn-secondary" onClick={handleDownloadCoverLetter}>
            Cover Letter
          </button>
        </div>
      )}
      */}
      {/* Chat module hidden for now */}
      {/* <div className="chat-section">...</div> */}
      <p style={{ marginTop: "6px", fontSize: "10px", color: "#71717a" }}>
        Ctrl+Delete Auto-fill · Ctrl+Insert Store · Ctrl+Q Check webpage
      </p>
      <details style={{ marginTop: "8px", borderTop: "1px solid #e4e4e7", paddingTop: "8px" }}>
        <summary style={{ margin: "0 0 6px", fontSize: "12px", fontWeight: 600, cursor: "pointer" }}>
          ChatGPT Auto Script
        </summary>
        <div style={{ marginBottom: "6px" }}>
          <label>Initial prompt for each new chat</label>
          <textarea
            value={autoInitialPrompt}
            onChange={(e) => setAutoInitialPrompt(e.target.value)}
            placeholder="Paste your initial prompt here"
            rows={3}
          />
        </div>
        <div style={{ marginBottom: "6px" }}>
          <label>Fetch next JSON API path</label>
          <input
            type="text"
            value={autoNextPath}
            onChange={(e) => setAutoNextPath(e.target.value)}
            placeholder="/api/extension/job-json/next"
          />
        </div>
        <div style={{ marginBottom: "6px" }}>
          <label>Update JSON API path</label>
          <input
            type="text"
            value={autoUpdatePath}
            onChange={(e) => setAutoUpdatePath(e.target.value)}
            placeholder="/api/extension/job-json/update"
          />
        </div>
        <div style={{ marginBottom: "6px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
          <div>
            <label>New chat every N items</label>
            <input type="number" min={1} value={autoBatchSize} onChange={(e) => setAutoBatchSize(e.target.value)} />
          </div>
          <div>
            <label>Delay before poll (ms)</label>
            <input
              type="number"
              min={0}
              value={autoDelayBeforePollMs}
              onChange={(e) => setAutoDelayBeforePollMs(e.target.value)}
            />
          </div>
        </div>
        <div style={{ marginBottom: "6px" }}>
          <label>Delay after complete (ms)</label>
          <input
            type="number"
            min={0}
            value={autoDelayAfterDoneMs}
            onChange={(e) => setAutoDelayAfterDoneMs(e.target.value)}
          />
        </div>
        <div style={{ display: "flex", gap: "6px", marginBottom: "6px" }}>
          <button type="button" className="btn-secondary" onClick={openChatGptTab} style={{ flex: 1 }}>
            Open chatgpt.com
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={runAutomation}
            disabled={autoRunning}
            style={{ flex: 1 }}
          >
            {autoRunning ? "Running..." : "Start auto"}
          </button>
        </div>
        <button type="button" className="btn-secondary" onClick={stopAutoRun} disabled={!autoRunning}>
          Stop auto
        </button>
        <p style={{ margin: "6px 0 0", fontSize: "11px", color: "#3f3f46" }}>
          Status: {autoStatus}
          {autoChatTabId != null ? ` · Tab ${autoChatTabId}` : ""}
        </p>
        <p style={{ margin: "2px 0 0", fontSize: "11px", color: "#3f3f46" }}>
          Processed: {autoProcessed} · Remaining: {autoRemaining ?? "-"}
        </p>
        {autoCurrentJsonPreview && (
          <p style={{ margin: "2px 0 0", fontSize: "10px", color: "#71717a" }}>
            Current JSON: {autoCurrentJsonPreview}
          </p>
        )}
        {autoLastCodePreview && (
          <p style={{ margin: "2px 0 0", fontSize: "10px", color: "#71717a" }}>
            Last code: {autoLastCodePreview}
          </p>
        )}
        {autoLastError && <p className="error">{autoLastError}</p>}
      </details>
    </div>
  );
}
