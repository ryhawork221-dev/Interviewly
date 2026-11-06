import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { HelpTip, WithHelp } from "./HelpTip";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import {
  gqlExtensionCheckApplication,
  gqlExtensionStoreJob,
  gqlProfiles,
} from "../graphql";
import { flattenJobLinksFromJson } from "../flattenJobLinks";
import {
  filterJobrightListItem,
} from "../jobright/mapAndFilter";
import { sendToPageScript } from "../tabsMessage";

interface Profile {
  _id: string;
  profile?: { info?: { name?: string } };
}

type ProfileOption = {
  value: string;
  label: string;
};

type FetchStatusCounts = {
  stored: number;
  invalid: number;
  salary: number;
  banned: number;
  duplicated: number;
};

type ProfileFetchStatus = FetchStatusCounts & {
  profileId: string;
  name: string;
};

function emptyFetchCounts(): FetchStatusCounts {
  return { stored: 0, invalid: 0, salary: 0, banned: 0, duplicated: 0 };
}

function profileLabel(profile: Profile): string {
  return profile.profile?.info?.name?.trim() || profile._id;
}

function ProfileMultiSelect({
  profiles,
  profileIds,
  duplicatedProfileIds,
  anchor,
  onChange,
}: {
  profiles: Profile[];
  profileIds: string[];
  duplicatedProfileIds: Set<string>;
  anchor: ReturnType<typeof useComboboxAnchor>;
  onChange: (ids: string[]) => void;
}) {
  const items: ProfileOption[] = profiles.map((profile) => ({
    value: profile._id,
    label: profileLabel(profile),
  }));
  const selected = items.filter((item) => profileIds.includes(item.value));

  return (
    <Combobox
      multiple
      autoHighlight
      items={items}
      value={selected}
      onValueChange={(next) => onChange(next.map((item) => item.value))}
      isItemEqualToValue={(item, value) => item.value === value.value}
    >
      <ComboboxChips ref={anchor} className="w-full">
        <ComboboxValue>
          {(values: ProfileOption[]) => (
            <>
              {values.map((item) => {
                const duplicated = duplicatedProfileIds.has(item.value);
                return (
                  <ComboboxChip
                    key={item.value}
                    className={cn(duplicated && "border border-destructive")}
                    title={duplicated ? "Already used for this company" : undefined}
                  >
                    {item.label}
                  </ComboboxChip>
                );
              })}
              <ComboboxChipsInput placeholder={values.length === 0 ? "Select profiles" : ""} />
            </>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchor}>
        <ComboboxEmpty>No profiles found.</ComboboxEmpty>
        <ComboboxList>
          {(item: ProfileOption) => {
            const duplicated = duplicatedProfileIds.has(item.value);
            return (
              <ComboboxItem
                key={item.value}
                value={item}
                className={cn(duplicated && "border border-destructive")}
              >
                {item.label}
              </ComboboxItem>
            );
          }}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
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

type JobrightListPageRes = {
  ok?: boolean;
  jobList?: unknown[];
  position?: number;
  count?: number;
  error?: string;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isJobrightTabUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return /(^|\.)jobright\.ai$/i.test(u.hostname);
  } catch {
    return false;
  }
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
  const [profileIds, setProfileIds] = useState<string[]>([]);
  const [company, setCompany] = useState("");
  const [about, setAbout] = useState("");
  const [title, setTitle] = useState("");
  const [jd, setJd] = useState("");
  const [link, setLink] = useState("");
  const [originalLink, setOriginalLink] = useState("");
  const [duplicatedProfileIds, setDuplicatedProfileIds] = useState<Set<string>>(() => new Set());
  const [companyBanned, setCompanyBanned] = useState(false);
  const [storeLoading, setStoreLoading] = useState(false);
  const [jdNegativeCount, setJdNegativeCount] = useState(0);
  const [jdPositiveCount, setJdPositiveCount] = useState(0);
  const [storedNegativeKeywords, setStoredNegativeKeywords] = useState<string[]>([]);
  const [storedPositiveKeywords, setStoredPositiveKeywords] = useState<string[]>([]);
  const [highlightStatus, setHighlightStatus] = useState("");
  const [pageNegativeCount, setPageNegativeCount] = useState<number | null>(null);
  const [pagePositiveCount, setPagePositiveCount] = useState<number | null>(null);
  const [linkQueueUrls, setLinkQueueUrls] = useState<string[]>([]);
  const [linkQueueRunning, setLinkQueueRunning] = useState(false);
  const [linkQueueStatus, setLinkQueueStatus] = useState("");
  const [linkQueueError, setLinkQueueError] = useState("");
  const [linkQueuePostLoadMs, setLinkQueuePostLoadMs] = useState("2500");
  const [linkQueueLoadTimeoutMs, setLinkQueueLoadTimeoutMs] = useState("90000");

  const [jrRunning, setJrRunning] = useState(false);
  const [jrPercent, setJrPercent] = useState(0);
  const [jrError, setJrError] = useState("");
  const [jrStatuses, setJrStatuses] = useState<ProfileFetchStatus[] | null>(null);

  const profileAnchor = useComboboxAnchor();
  const profileIdsRef = useRef(profileIds);
  const profilesRef = useRef(profiles);
  const checkGenRef = useRef(0);
  const handleStoreRef = useRef<(() => Promise<void>) | undefined>(undefined);
  const linkQueueRunningRef = useRef(false);
  const jobLinksFileInputRef = useRef<HTMLInputElement>(null);
  const jrRunningRef = useRef(false);

  useEffect(() => {
    profileIdsRef.current = profileIds;
  }, [profileIds]);

  useEffect(() => {
    profilesRef.current = profiles;
  }, [profiles]);

  useEffect(() => {
    void gqlProfiles()
      .then((profileData) => {
        setProfiles(profileData);
        setProfileIds((current) => {
          const valid = current.filter((id) => profileData.some((p) => p._id === id));
          if (valid.length > 0) return valid;
          return profileData[0]?._id ? [profileData[0]._id] : [];
        });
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
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) {
        toast.error("No active tab");
        return;
      }

      const res = await extractAutoFillFromTab(tab.id);
      if (!res?.ok) {
        toast.error(res?.error ?? "Could not read page");
        return;
      }

      if (res.company?.trim()) setCompany(res.company.trim());
      if (res.title?.trim()) setTitle(res.title.trim());
      if (res.description?.trim()) setJd(res.description.trim());

      const linkVal = res.link?.trim() ? res.link.trim() : tab.url ?? "";
      if (linkVal) setLink(linkVal);
      const originalVal = res.originalLink?.trim() ? res.originalLink.trim() : linkVal;
      if (originalVal) setOriginalLink(originalVal);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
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
    const gen = ++checkGenRef.current;
    const companyTrim = company.trim();
    if (!companyTrim || profiles.length === 0 || jrRunningRef.current) {
      if (!jrRunningRef.current) {
        setDuplicatedProfileIds(new Set());
        setCompanyBanned(false);
      }
      return;
    }

    try {
      const results = await Promise.all(
        profiles.map(async (profile) => {
          const data = await gqlExtensionCheckApplication({
            company: companyTrim,
            profileId: profile._id,
          });
          return { id: profile._id, data };
        })
      );
      if (gen !== checkGenRef.current) return;

      const duplicated = new Set<string>();
      let banned = false;
      for (const { id, data } of results) {
        if (data.companyBanned) banned = true;
        if (data.profileUsedForCompany || data.profileUsedForCompanyInStore) duplicated.add(id);
      }
      setDuplicatedProfileIds(duplicated);
      setCompanyBanned(banned);
    } catch {
      if (gen !== checkGenRef.current) return;
      setDuplicatedProfileIds(new Set());
      setCompanyBanned(false);
    }
  }, [company, profiles]);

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
    const ids = profileIdsRef.current;
    if (ids.length === 0 || !company.trim() || !title.trim() || !jd.trim() || !link.trim()) {
      toast.error("Profile, Com, Title, JD, and Link are required.");
      return;
    }

    const payload = {
      company: company.trim(),
      title: title.trim(),
      jd: jd.trim(),
      link: link.trim(),
      originalLink: originalLink.trim() || link.trim(),
      about: about.trim(),
    };

    setStoreLoading(true);
    const failures: string[] = [];
    let stored = 0;
    try {
      for (const id of ids) {
        const name = profileLabel(
          profilesRef.current.find((profile) => profile._id === id) ?? { _id: id }
        );
        try {
          await gqlExtensionStoreJob({ ...payload, profileId: id });
          stored += 1;
        } catch (err) {
          failures.push(`${name}: ${err instanceof Error ? err.message : "Store failed"}`);
        }
      }
      if (stored === ids.length) clearForm();
      else void runCheck();
      if (failures.length > 0) toast.error(failures.join("\n"));
      else if (stored === 0) toast.error("Nothing stored");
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
    const selectedProfileIds = [...profileIdsRef.current];
    if (selectedProfileIds.length === 0) {
      setLinkQueueError("Profile is required.");
      return;
    }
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
        setLinkQueueStatus(`stored ${success}, skipped ${skipped}`);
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
        let storedForLink = 0;
        for (const id of selectedProfileIds) {
          const check = await gqlExtensionCheckApplication({ company, profileId: id });
          if (
            check.companyBanned ||
            check.profileUsedForCompany ||
            check.profileUsedForCompanyInStore
          ) {
            continue;
          }
          await gqlExtensionStoreJob({
            company,
            title,
            jd,
            link: linkVal,
            originalLink: originalLinkVal,
            about: "",
            profileId: id,
          });
          storedForLink += 1;
        }

        if (storedForLink === 0) {
          skipped += 1;
          setLinkQueueStatus(`[${i + 1}/${linkQueueUrls.length}] Skipped · no profile stored`);
          continue;
        }

        success += 1;
        setLinkQueueStatus(
          `[${i + 1}/${linkQueueUrls.length}] Stored · ${storedForLink} profile(s), ok ${success}, skipped ${skipped}`
        );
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
    if (!stoppedByUser) setLinkQueueStatus(`stored ${success}, skipped ${skipped}`);
  }, [linkQueueLoadTimeoutMs, linkQueuePostLoadMs, linkQueueUrls]);

  const stopJobrightFullFetch = useCallback(() => {
    jrRunningRef.current = false;
  }, []);

  const runJobrightFullFetch = useCallback(async () => {
    if (jrRunningRef.current) return;
    const selectedProfileIds = [...profileIdsRef.current];
    if (selectedProfileIds.length === 0) {
      setJrError("Profile is required.");
      return;
    }

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !isJobrightTabUrl(tab.url)) {
      setJrError("Open https://jobright.ai/jobs/recommend in the active tab first.");
      return;
    }

    const firstPosition = 0;
    const totalCount = 1000;
    const totalRequests = 100;
    const minRequestDelayMs = 10000;
    const maxRequestDelayMs = 20000;

    jrRunningRef.current = true;
    setJrRunning(true);
    setJrPercent(0);
    setJrError("");
    const statuses: ProfileFetchStatus[] = selectedProfileIds.map((id) => {
      const profile = profilesRef.current.find((row) => row._id === id);
      return {
        profileId: id,
        name: profile ? profileLabel(profile) : id,
        ...emptyFetchCounts(),
      };
    });
    const publishCounts = () => setJrStatuses(statuses.map((row) => ({ ...row })));
    publishCounts();

    let fetched = 0;
    let position = firstPosition;
    let requestIndex = 0;

    const bumpAll = (key: keyof FetchStatusCounts) => {
      for (const row of statuses) row[key] += 1;
      publishCounts();
    };

    const bump = (profileId: string, key: keyof FetchStatusCounts) => {
      const row = statuses.find((status) => status.profileId === profileId);
      if (!row) return;
      row[key] += 1;
      publishCounts();
    };

    try {
      while (fetched < totalCount && jrRunningRef.current) {
        requestIndex += 1;
        setJrPercent(Math.min(100, Math.round((requestIndex / totalRequests) * 100)));

        const page = await sendToPageScript<JobrightListPageRes>(tab.id, {
          action: "fetchJobrightJobListPage",
          position,
          rateLimitWaitMs: 60000,
          maxRateLimitRetries: 20,
        });

        if (!page?.ok || !Array.isArray(page.jobList)) {
          throw new Error(page?.error ?? "JobRight list fetch failed");
        }

        const list = page.jobList;
        if (list.length === 0) break;

        for (const item of list) {
          if (!jrRunningRef.current) break;

          const filtered = filterJobrightListItem(item);
          if ("skip" in filtered) {
            if (filtered.skip === "salary") bumpAll("salary");
            else bumpAll("invalid");
            continue;
          }

          const job = filtered.job;
          setCompany(job.company);
          setTitle(job.title);
          setJd(job.jd);
          setLink(job.link);
          setOriginalLink(job.originalLink);
          setAbout("");

          try {
            const checks = await Promise.all(
              statuses.map(async (status) => ({
                profileId: status.profileId,
                check: await gqlExtensionCheckApplication({
                  company: job.company,
                  profileId: status.profileId,
                }),
              }))
            );
            if (checks.some((row) => row.check.companyBanned)) {
              bumpAll("banned");
              continue;
            }

            await Promise.all(
              checks.map(async ({ profileId, check }) => {
                if (check.profileUsedForCompany || check.profileUsedForCompanyInStore) {
                  bump(profileId, "duplicated");
                  return;
                }
                try {
                  await gqlExtensionStoreJob({
                    company: job.company,
                    title: job.title,
                    jd: job.jd,
                    link: job.link,
                    originalLink: job.originalLink,
                    about: "",
                    profileId,
                  });
                  bump(profileId, "stored");
                } catch (e) {
                  bump(profileId, "invalid");
                  setJrError(e instanceof Error ? e.message : "Store failed");
                }
              })
            );
          } catch (e) {
            bumpAll("invalid");
            setJrError(e instanceof Error ? e.message : "Store failed");
          }
        }

        if (!jrRunningRef.current) break;

        fetched += list.length;
        position += list.length;
        if (list.length < 10) break;
        if (fetched >= totalCount) break;

        await sleep(minRequestDelayMs + Math.floor(Math.random() * (maxRequestDelayMs - minRequestDelayMs + 1)));
      }
    } catch (e) {
      setJrError(e instanceof Error ? e.message : "JobRight full fetch failed");
    } finally {
      jrRunningRef.current = false;
      setJrRunning(false);
      publishCounts();
      clearForm();
    }
  }, [clearForm]);

  return (
    <div className="space-y-3">
      <form onSubmit={(e) => e.preventDefault()} className="flex flex-col gap-2">
        <Field className="gap-1">
          <FieldLabel>Profile *</FieldLabel>
          <ProfileMultiSelect
            profiles={profiles}
            profileIds={profileIds}
            duplicatedProfileIds={duplicatedProfileIds}
            anchor={profileAnchor}
            onChange={setProfileIds}
          />
        </Field>

        <div className="grid grid-cols-2 gap-2">
          <Field className="gap-1">
            <FieldLabel>Com *</FieldLabel>
            <Input
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              required
              placeholder="Company"
              className="h-7 text-xs"
            />
            {companyBanned && (
              <FieldDescription className="text-[10px]">Banned — duplicate check skipped.</FieldDescription>
            )}
          </Field>
          <Field className="gap-1">
            <FieldLabel>Title *</FieldLabel>
            <Input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              placeholder="Job title"
              className="h-7 text-xs"
            />
          </Field>
        </div>

        <textarea className="hidden" value={about} onChange={(e) => setAbout(e.target.value)} rows={1} />

        <div className="grid grid-cols-2 gap-2">
          <Field className="gap-1">
            <FieldLabel className="items-center leading-none">
              Link *
              <Badge
                variant="secondary"
                className="h-4 cursor-pointer px-1.5 text-[10px] hover:bg-secondary/80"
                render={<button type="button" onClick={useCurrentLink} />}
              >
                use tab
              </Badge>
            </FieldLabel>
            <Input
              type="url"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              required
              placeholder="Job link"
              className="h-7 text-xs"
            />
          </Field>
          <Field className="gap-1">
            <FieldLabel>Original link</FieldLabel>
            <Input
              type="url"
              value={originalLink}
              onChange={(e) => setOriginalLink(e.target.value)}
              placeholder="ATS / employer link"
              className="h-7 text-xs"
            />
          </Field>
        </div>

        <Field className="gap-1">
          <FieldLabel className="items-center leading-none flex-wrap">
            JD *
            <Badge
              variant="secondary"
              className="h-4 cursor-pointer px-1.5 text-[10px] hover:bg-secondary/80"
              render={
                <button
                  type="button"
                  onClick={highlightKeywordsOnActiveTab}
                  title="Scan active tab and highlight keywords"
                />
              }
            >
              check
            </Badge>
            {(pageNegativeCount !== null || pagePositiveCount !== null) && (
              <span className="font-normal text-muted-foreground">
                (neg: <span className="text-destructive">{pageNegativeCount ?? 0}</span>, pos:{" "}
                <span className="text-success-foreground">{pagePositiveCount ?? 0}</span>)
              </span>
            )}
            {highlightStatus && (
              <span className="font-normal text-muted-foreground">{highlightStatus}</span>
            )}
          </FieldLabel>
          <Textarea
            value={jd}
            onChange={(e) => setJd(e.target.value)}
            required
            placeholder="Job description"
            rows={3}
            className={cn(
              "min-h-16 max-h-48 overflow-y-auto text-xs",
              jdNegativeCount === 0 && jdPositiveCount > 0 && "border-success"
            )}
            aria-invalid={jdNegativeCount > 0 || undefined}
          />
        </Field>

        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="w-full"
            onClick={autoFillFromActiveTab}
            title="Clears the form, then fills from the active tab"
          >
            Auto-fill
          </Button>
          <Button type="button" variant="outline" size="sm" className="w-full" onClick={clearForm}>
            Clear form
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            className="min-w-0 flex-1"
            disabled={
              storeLoading ||
              profileIds.length === 0 ||
              !company.trim() ||
              !title.trim() ||
              !jd.trim() ||
              !link.trim()
            }
            onClick={handleStore}
          >
            {storeLoading ? "Storing..." : "Store to app"}
          </Button>
          <HelpTip>Ctrl+Delete Auto-fill · Ctrl+Insert Store · Ctrl+Q Check webpage</HelpTip>
        </div>

        <Separator />

        <div className="space-y-2">
          <WithHelp help="Active tab must be jobright.ai (e.g. /jobs/recommend). Fetches the recommend list API in that tab, filters, and stores each job for every selected profile.">
            <p className="text-xs font-semibold">JobRight full fetch</p>
          </WithHelp>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => void runJobrightFullFetch()}
              disabled={jrRunning || linkQueueRunning || profileIds.length === 0}
              title="Fetch JobRight list on the active tab, filter, fill, and store"
            >
              {jrRunning ? `Fetching… ${jrPercent}%` : "Full fetch"}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={stopJobrightFullFetch} disabled={!jrRunning}>
              Stop
            </Button>
          </div>
          {jrStatuses && jrStatuses.length > 0 && (
            <div className="space-y-2">
              {jrStatuses.map((status) => (
                <div key={status.profileId} className="space-y-0.5">
                  <div className="text-[11px] font-medium text-foreground">{status.name}</div>
                  <div className="grid grid-cols-2 gap-x-3 text-[11px] text-muted-foreground">
                    <div>stored · {status.stored}</div>
                    <div>invalid · {status.invalid}</div>
                    <div>salary · {status.salary}</div>
                    <div>banned · {status.banned}</div>
                    <div>duplicated · {status.duplicated}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
          {jrError && <FieldError>{jrError}</FieldError>}
        </div>

        <Separator />

        <div className="space-y-2">
          <WithHelp help="Load a JSON file, then run auto-fill + store for each link.">
            <p className="text-xs font-semibold">Job links queue</p>
          </WithHelp>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => jobLinksFileInputRef.current?.click()}
            >
              Choose JSON file
            </Button>
            <input
              ref={jobLinksFileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={onJobLinksFileChange}
            />
            {linkQueueUrls.length > 0 && (
              <span className="text-[11px] text-muted-foreground">{linkQueueUrls.length} in queue</span>
            )}
          </div>

          {linkQueueUrls.length > 0 && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Field className="gap-1">
                  <FieldLabel>Wait after load (ms)</FieldLabel>
                  <Input
                    type="number"
                    min={0}
                    value={linkQueuePostLoadMs}
                    onChange={(e) => setLinkQueuePostLoadMs(e.target.value)}
                    className="h-7 text-xs"
                  />
                </Field>
                <Field className="gap-1">
                  <FieldLabel>Page load timeout (ms)</FieldLabel>
                  <Input
                    type="number"
                    min={5000}
                    value={linkQueueLoadTimeoutMs}
                    onChange={(e) => setLinkQueueLoadTimeoutMs(e.target.value)}
                    className="h-7 text-xs"
                  />
                </Field>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={runLinkQueue}
                  disabled={linkQueueRunning || profileIds.length === 0}
                >
                  {linkQueueRunning ? "Running..." : "Start queue"}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={stopLinkQueue} disabled={!linkQueueRunning}>
                  Stop
                </Button>
              </div>
            </>
          )}

          {linkQueueStatus && (
            <p className="wrap-break-word text-[11px] text-muted-foreground">{linkQueueStatus}</p>
          )}
          {linkQueueError && <FieldError>{linkQueueError}</FieldError>}
        </div>
      </form>
    </div>
  );
}
