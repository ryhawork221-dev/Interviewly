import { useCallback, useEffect, useRef, useState } from "react";
import {
  gqlExtensionCheckApplication,
  gqlExtensionStoreJob,
  gqlProfiles,
  gqlTemplates,
} from "../graphql";
import { flattenJobLinksFromJson } from "../flattenJobLinks";
import { sendToPageScript } from "../tabsMessage";

interface Profile {
  _id: string;
  profile?: { info?: { name?: string } };
}

interface Template {
  _id: string;
  name?: string;
}

type ExtractJobRes = {
  ok: boolean;
  company?: string;
  title?: string;
  description?: string;
  link?: string;
  originalLink?: string;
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
      if (info.status === "complete" && tab.url && !tab.url.startsWith("chrome")) finish();
    };

    chrome.tabs.onUpdated.addListener(onUpdated);
    void tabGet(tabId)
      .then((tab) => {
        if (tab.status === "complete" && tab.url && !tab.url.startsWith("chrome")) finish();
      })
      .catch(() => {});
  });
}

async function extractAutoFillFromTab(tabId: number): Promise<ExtractJobRes> {
  return sendToPageScript<ExtractJobRes>(tabId, {
    action: "extractAutoFillJob",
  });
}

export default function AutoFillTab() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [profileId, setProfileId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [company, setCompany] = useState("");
  const [about, setAbout] = useState("");
  const [title, setTitle] = useState("");
  const [jd, setJd] = useState("");
  const [link, setLink] = useState("");
  const [originalLink, setOriginalLink] = useState("");
  const [error, setError] = useState("");
  const [profileUsedForCompany, setProfileUsedForCompany] = useState(false);
  const [profileUsedForCompanyInStore, setProfileUsedForCompanyInStore] = useState(false);
  const [companyBanned, setCompanyBanned] = useState(false);
  const [storeLoading, setStoreLoading] = useState(false);
  const [jdNegativeCount, setJdNegativeCount] = useState(0);
  const [jdPositiveCount, setJdPositiveCount] = useState(0);
  const [storedNegativeKeywords, setStoredNegativeKeywords] = useState<string[]>([]);
  const [storedPositiveKeywords, setStoredPositiveKeywords] = useState<string[]>([]);
  const [highlightStatus, setHighlightStatus] = useState("");
  const [pageNegativeCount, setPageNegativeCount] = useState<number | null>(null);
  const [pagePositiveCount, setPagePositiveCount] = useState<number | null>(null);
  const [autoFillStatus, setAutoFillStatus] = useState("");
  const [linkQueueUrls, setLinkQueueUrls] = useState<string[]>([]);
  const [linkQueueRunning, setLinkQueueRunning] = useState(false);
  const [linkQueueStatus, setLinkQueueStatus] = useState("");
  const [linkQueueError, setLinkQueueError] = useState("");
  const [linkQueuePostLoadMs, setLinkQueuePostLoadMs] = useState("2500");
  const [linkQueueLoadTimeoutMs, setLinkQueueLoadTimeoutMs] = useState("90000");

  const profileIdRef = useRef(profileId);
  const templateIdRef = useRef(templateId);
  const handleStoreRef = useRef<(() => Promise<void>) | undefined>(undefined);
  const linkQueueRunningRef = useRef(false);
  const jobLinksFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    profileIdRef.current = profileId;
  }, [profileId]);

  useEffect(() => {
    templateIdRef.current = templateId;
  }, [templateId]);

  useEffect(() => {
    void Promise.all([gqlProfiles(), gqlTemplates()])
      .then(([profileData, templateData]) => {
        setProfiles(profileData);
        setTemplates(templateData);
        setProfileId((current) => current || profileData[0]?._id || "");
        setTemplateId((current) => current || templateData[0]?._id || "");
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    chrome.storage.local.get(["highlightNegativeKeywords", "highlightPositiveKeywords"], (data) => {
      const negText = typeof data.highlightNegativeKeywords === "string" ? data.highlightNegativeKeywords : "";
      const posText = typeof data.highlightPositiveKeywords === "string" ? data.highlightPositiveKeywords : "";
      setStoredNegativeKeywords(
        negText
          .split(/[\n,]/g)
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      );
      setStoredPositiveKeywords(
        posText
          .split(/[\n,]/g)
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean)
      );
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
    for (const kw of storedNegativeKeywords) if (jdLower.includes(kw)) neg += 1;
    for (const kw of storedPositiveKeywords) if (jdLower.includes(kw)) pos += 1;
    setJdNegativeCount(neg);
    setJdPositiveCount(pos);
  }, [jd, storedNegativeKeywords, storedPositiveKeywords]);

  const clearForm = useCallback(() => {
    setCompany("");
    setAbout("");
    setTitle("");
    setJd("");
    setLink("");
    setOriginalLink("");
  }, []);

  const useCurrentLink = useCallback(async () => {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = tabs[0]?.url;
    if (url) {
      setLink(url);
      setOriginalLink(url);
    }
  }, []);

  const autoFillFromActiveTab = useCallback(async () => {
    clearForm();
    setAutoFillStatus("Reading...");
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) {
        setAutoFillStatus("No active tab");
        window.setTimeout(() => setAutoFillStatus(""), 3000);
        return;
      }

      const res = await extractAutoFillFromTab(tab.id);
      if (!res?.ok) {
        setAutoFillStatus(res?.error ?? "Could not read page");
        window.setTimeout(() => setAutoFillStatus(""), 4000);
        return;
      }

      if (res.company?.trim()) setCompany(res.company.trim());
      if (res.title?.trim()) setTitle(res.title.trim());
      if (res.description?.trim()) setJd(res.description.trim());

      const linkVal = res.link?.trim() ? res.link.trim() : tab.url ?? "";
      if (linkVal) setLink(linkVal);
      const originalVal = res.originalLink?.trim() ? res.originalLink.trim() : linkVal;
      if (originalVal) setOriginalLink(originalVal);

      setAutoFillStatus("Done");
      window.setTimeout(() => setAutoFillStatus(""), 2000);
    } catch (e) {
      setAutoFillStatus(e instanceof Error ? e.message : "Failed");
      window.setTimeout(() => setAutoFillStatus(""), 4000);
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

      const res = await sendToPageScript<{
        ok?: boolean;
        negativeCount?: number;
        positiveCount?: number;
      }>(tab.id, {
        action: "highlightKeywords",
        positive: storedPositiveKeywords,
        negative: storedNegativeKeywords,
      });

      if (res?.ok && (typeof res.negativeCount === "number" || typeof res.positiveCount === "number")) {
        setPageNegativeCount(typeof res.negativeCount === "number" ? res.negativeCount : 0);
        setPagePositiveCount(typeof res.positiveCount === "number" ? res.positiveCount : 0);
      }
      setHighlightStatus("Done");
      window.setTimeout(() => setHighlightStatus(""), 2000);
    } catch (e) {
      setHighlightStatus(e instanceof Error ? e.message : "Failed");
      window.setTimeout(() => setHighlightStatus(""), 3000);
    }
  }, [storedPositiveKeywords, storedNegativeKeywords]);

  const runCheck = useCallback(async () => {
    const companyTrim = company.trim();
    if (!companyTrim) {
      setProfileUsedForCompany(false);
      setProfileUsedForCompanyInStore(false);
      setCompanyBanned(false);
      return;
    }

    try {
      const data = await gqlExtensionCheckApplication({
        company: companyTrim,
        profileId: profileId || undefined,
      });
      setProfileUsedForCompany(data.profileUsedForCompany ?? false);
      setProfileUsedForCompanyInStore(data.profileUsedForCompanyInStore ?? false);
      setCompanyBanned(data.companyBanned ?? false);
    } catch {
      setProfileUsedForCompany(false);
      setProfileUsedForCompanyInStore(false);
      setCompanyBanned(false);
    }
  }, [company, profileId]);

  useEffect(() => {
    const timer = window.setTimeout(runCheck, 400);
    return () => window.clearTimeout(timer);
  }, [runCheck]);

  useEffect(() => {
    const listener = (
      msg: { type: string; field?: string; value?: string },
      _sender: chrome.runtime.MessageSender
    ) => {
      if (msg.type !== "PENDING_FIELD" || msg.field == null || msg.value == null) return;
      if (msg.field === "company") setCompany(msg.value);
      else if (msg.field === "title") setTitle(msg.value);
      else if (msg.field === "description") setJd(msg.value);
      else if (msg.field === "link") setLink(msg.value);
    };

    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  useEffect(() => {
    chrome.storage.local.get(
      ["pendingCompany", "pendingTitle", "pendingDescription", "pendingLink"],
      (data) => {
        if (data.pendingCompany) {
          setCompany((current) => data.pendingCompany || current);
          chrome.storage.local.remove("pendingCompany");
        }
        if (data.pendingTitle) {
          setTitle((current) => data.pendingTitle || current);
          chrome.storage.local.remove("pendingTitle");
        }
        if (data.pendingDescription) {
          setJd((current) => data.pendingDescription || current);
          chrome.storage.local.remove("pendingDescription");
        }
        if (data.pendingLink) {
          setLink((current) => data.pendingLink || current);
          chrome.storage.local.remove("pendingLink");
        }
      }
    );
  }, []);

  const handleStore = async () => {
    setError("");
    if (!company.trim() || !title.trim() || !jd.trim() || !link.trim()) {
      setError("Com, Title, JD, and Link are required.");
      return;
    }

    setStoreLoading(true);
    try {
      await gqlExtensionStoreJob({
        company: company.trim(),
        title: title.trim(),
        jd: jd.trim(),
        link: link.trim(),
        originalLink: originalLink.trim() || link.trim(),
        about: about.trim(),
        profileId: profileId || undefined,
        templateId: templateId || undefined,
      });
      clearForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Store failed");
    } finally {
      setStoreLoading(false);
    }
  };

  handleStoreRef.current = handleStore;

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
      if (typeof next === "string" && runPending(next)) chrome.storage.local.remove("pendingHotkey");
    };

    chrome.storage.onChanged.addListener(onStorage);
    chrome.storage.local.get("pendingHotkey", (data) => {
      const pending = data.pendingHotkey;
      if (typeof pending === "string" && runPending(pending)) chrome.storage.local.remove("pendingHotkey");
    });

    return () => chrome.storage.onChanged.removeListener(onStorage);
  }, [autoFillFromActiveTab, highlightKeywordsOnActiveTab]);

  const stopLinkQueue = useCallback(() => {
    linkQueueRunningRef.current = false;
    setLinkQueueStatus("Stopping...");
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
        setLinkQueueStatus(`[${i + 1}/${linkQueueUrls.length}] Opening...`);
        const tab = await chrome.tabs.create({ url: jobUrl, active: true });
        tabId = tab?.id ?? undefined;
        if (tabId == null) throw new Error("Could not create tab");

        setLinkQueueStatus(`[${i + 1}/${linkQueueUrls.length}] Loading...`);
        await waitForTabComplete(tabId, loadTimeout);
        await sleep(postLoad);

        setLinkQueueStatus(`[${i + 1}/${linkQueueUrls.length}] Extracting...`);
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
        const originalLinkVal = (
          (res.originalLink?.trim() ? res.originalLink.trim() : "") || linkVal
        ).trim();

        if (!company || !title || !jd || !linkVal) {
          skipped += 1;
          setLinkQueueStatus(`[${i + 1}/${linkQueueUrls.length}] Skipped · missing fields`);
          continue;
        }

        setLinkQueueStatus(`[${i + 1}/${linkQueueUrls.length}] Storing...`);
        await gqlExtensionStoreJob({
          company,
          title,
          jd,
          link: linkVal,
          originalLink: originalLinkVal,
          about: "",
          profileId: profileIdRef.current || undefined,
          templateId: templateIdRef.current || undefined,
        });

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
    if (!stoppedByUser) setLinkQueueStatus(`Finished · stored ${success}, skipped ${skipped}`);
  }, [linkQueueLoadTimeoutMs, linkQueuePostLoadMs, linkQueueUrls]);

  return (
    <div className="panel-section-content">
      <form onSubmit={(e) => e.preventDefault()}>
        <div className="compact-row">
          <div>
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
          <div>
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
        </div>

        <div className="compact-row">
          <div>
            <label>Com *</label>
            <input
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              required
              placeholder="Company"
              style={{
                borderColor: profileUsedForCompany || profileUsedForCompanyInStore ? "#dc2626" : undefined,
                borderWidth: profileUsedForCompany || profileUsedForCompanyInStore ? 2 : undefined,
              }}
            />
            {companyBanned && (
              <p style={{ margin: "2px 0 0", fontSize: "10px", color: "#71717a" }}>
                Banned - duplicate check skipped.
              </p>
            )}
          </div>
          <div>
            <label>Title *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              placeholder="Job title"
            />
          </div>
        </div>

        <div style={{ display: "none" }}>
          <textarea value={about} onChange={(e) => setAbout(e.target.value)} rows={1} />
        </div>

        <div className="compact-row">
          <div>
            <label>
              Link *
              <button type="button" className="link-style" onClick={useCurrentLink} style={{ marginLeft: "4px" }}>
                use tab
              </button>
            </label>
            <input
              type="url"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              required
              placeholder="Job link"
            />
          </div>
          <div>
            <label>Original link</label>
            <input
              type="url"
              value={originalLink}
              onChange={(e) => setOriginalLink(e.target.value)}
              placeholder="ATS / employer link"
            />
          </div>
        </div>

        <div style={{ marginBottom: "6px" }}>
          <label>
            JD *
            <button
              type="button"
              onClick={highlightKeywordsOnActiveTab}
              style={{
                marginLeft: "6px",
                background: "none",
                border: "none",
                padding: 0,
                cursor: "pointer",
                fontSize: "11px",
                color: "#2563eb",
                textDecoration: "underline",
              }}
              title="Scan active tab and highlight keywords"
            >
              check
            </button>
            {(pageNegativeCount !== null || pagePositiveCount !== null) && (
              <span style={{ marginLeft: "6px", fontSize: "11px", fontWeight: "normal", color: "#71717a" }}>
                (neg: <span style={{ color: "#dc2626" }}>{pageNegativeCount ?? 0}</span>, pos:{" "}
                <span style={{ color: "#16a34a" }}>{pagePositiveCount ?? 0}</span>)
              </span>
            )}
            {highlightStatus && (
              <span style={{ marginLeft: "6px", fontSize: "11px", color: "#71717a" }}>{highlightStatus}</span>
            )}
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

        <div className="compact-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={autoFillFromActiveTab}
            title="Clears the form, then fills from the active tab"
          >
            Auto-fill
          </button>
          <button type="button" className="btn-secondary" onClick={clearForm}>
            Clear form
          </button>
          {autoFillStatus && <span style={{ fontSize: "11px", color: "#71717a" }}>{autoFillStatus}</span>}
        </div>

        {error && <p className="error">{error}</p>}

        <button
          type="button"
          className="btn-primary"
          disabled={storeLoading || !company.trim() || !title.trim() || !jd.trim() || !link.trim()}
          onClick={handleStore}
          style={{ marginBottom: "8px" }}
        >
          {storeLoading ? "Storing..." : "Store to app"}
        </button>

        <p style={{ margin: "6px 0 8px", fontSize: "10px", color: "#71717a" }}>
          Ctrl+Delete Auto-fill · Ctrl+Insert Store · Ctrl+Q Check webpage
        </p>

        <div style={{ borderTop: "1px solid #e4e4e7", paddingTop: "8px" }}>
          <p style={{ margin: "0 0 6px", fontSize: "11px", color: "#71717a" }}>
            Job links queue - load a JSON file, then run auto-fill + store for each link.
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
            {linkQueueUrls.length > 0 && (
              <span style={{ fontSize: "11px", color: "#3f3f46" }}>{linkQueueUrls.length} in queue</span>
            )}
          </div>

          {linkQueueUrls.length > 0 && (
            <>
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
              <div className="compact-actions">
                <button type="button" className="btn-primary" onClick={runLinkQueue} disabled={linkQueueRunning}>
                  {linkQueueRunning ? "Running..." : "Start queue"}
                </button>
                <button type="button" className="btn-secondary" onClick={stopLinkQueue} disabled={!linkQueueRunning}>
                  Stop
                </button>
              </div>
            </>
          )}

          {linkQueueStatus && (
            <p style={{ margin: "4px 0 0", fontSize: "11px", color: "#3f3f46", wordBreak: "break-word" }}>
              {linkQueueStatus}
            </p>
          )}
          {linkQueueError && <p className="error">{linkQueueError}</p>}
        </div>
      </form>
    </div>
  );
}
