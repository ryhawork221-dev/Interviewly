import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { fetchWithAuth } from "../api";
import {
  gqlApplyBatchApplications,
  gqlProfileApplicationCounts,
  gqlAddBannedCompanies,
  gqlDeleteApplication,
  gqlListeningPaths,
  gqlMarkApplicationApplied,
  gqlProfiles,
  gqlSendApplicationQuestions,
  subscribeApplicationAnswer,
  type ApplyBatchApplication,
  type ExtensionProfile,
} from "../graphql";
import {
  FRAMES_STORAGE_KEY,
  formatQaPathLabel,
  getQaPathOptions,
  type QaPathOption,
} from "../chatgpt/frames";

const APPLY_BATCH_STORAGE_KEY = "applyBatchState";

interface ApplyBatchPersistedState {
  profileId: string;
  jobs: ApplyBatchJob[];
  selectedId: string | null;
  questions: string;
  targetPath: string;
  answer: string;
}

type ApplyBatchJob = ApplyBatchApplication & { pdfName: string };

function withPdfNames(list: ApplyBatchApplication[]): ApplyBatchJob[] {
  return list.map((job, i) => ({ ...job, pdfName: `${i + 1}.pdf` }));
}

function isApplyBatchApplication(value: unknown): value is ApplyBatchApplication {
  if (!value || typeof value !== "object") return false;
  const row = value as ApplyBatchApplication;
  return typeof row.applicationId === "string";
}

function readPersistedApplyBatchState(raw: unknown): ApplyBatchPersistedState | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Partial<ApplyBatchPersistedState>;
  const jobs = Array.isArray(data.jobs)
    ? data.jobs.filter(isApplyBatchApplication).map((job, i) => {
      const stored = job as ApplyBatchJob;
      return {
        ...job,
        pdfName: typeof stored.pdfName === "string" && stored.pdfName ? stored.pdfName : `${i + 1}.pdf`,
      };
    })
    : [];
  return {
    profileId: typeof data.profileId === "string" ? data.profileId : "",
    jobs,
    selectedId: typeof data.selectedId === "string" ? data.selectedId : null,
    questions: typeof data.questions === "string" ? data.questions : "",
    targetPath: typeof data.targetPath === "string" ? data.targetPath : "",
    answer: typeof data.answer === "string" ? data.answer : "",
  };
}

function MenuIcon({ children }: { children: ReactNode }) {
  return (
    <span className="apply-batch-menu-item-icon" aria-hidden>
      {children}
    </span>
  );
}

function DownloadIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 3v12" strokeLinecap="round" />
      <path d="m7 10 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 21h14" strokeLinecap="round" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M5 12l4 4L19 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 7h16" strokeLinecap="round" />
      <path d="M10 11v6M14 11v6" strokeLinecap="round" />
      <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" strokeLinecap="round" />
      <path d="M7 7l1 12a1 1 0 0 0 1 .9h6a1 1 0 0 0 1-.9l1-12" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function BanIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="9" />
      <path d="M6.5 6.5l11 11" strokeLinecap="round" />
    </svg>
  );
}

function JobMenuItem({
  label,
  icon,
  onClick,
  variant = "default",
}: {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  variant?: "default" | "danger";
}) {
  return (
    <button
      type="button"
      role="menuitem"
      className={`apply-batch-menu-item${variant === "danger" ? " apply-batch-menu-item-danger" : ""}`}
      onClick={onClick}
    >
      <MenuIcon>{icon}</MenuIcon>
      <span>{label}</span>
    </button>
  );
}

export default function ApplyBatchSection() {
  const [profiles, setProfiles] = useState<ExtensionProfile[]>([]);
  const [profileId, setProfileId] = useState("");
  const [jobs, setJobs] = useState<ApplyBatchJob[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [questions, setQuestions] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [canStop, setCanStop] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [remainingCounts, setRemainingCounts] = useState<Record<string, number>>({});

  const [pathOptions, setPathOptions] = useState<QaPathOption[]>([]);
  const [targetPath, setTargetPath] = useState("");
  const [answer, setAnswer] = useState("");
  const answerUnsubRef = useRef<null | (() => void)>(null);
  const stopTimerRef = useRef<number | null>(null);
  const hydratedRef = useRef(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const clearStopTimer = useCallback(() => {
    if (stopTimerRef.current != null) {
      clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
  }, []);

  const resetSendState = useCallback(() => {
    clearStopTimer();
    setSending(false);
    setCanStop(false);
  }, [clearStopTimer]);

  const handleStopSend = useCallback(() => {
    answerUnsubRef.current?.();
    answerUnsubRef.current = null;
    resetSendState();
    setStatus("Cancelled");
  }, [resetSendState]);

  const refreshPaths = useCallback(async () => {
    try {
      const list = await gqlListeningPaths();
      const options = await getQaPathOptions(list);
      setPathOptions(options);
      setTargetPath((prev) => {
        if (prev && options.some((o) => o.path === prev)) return prev;
        return options[0]?.path ?? "";
      });
    } catch {
      const options = await getQaPathOptions([]).catch(() => [] as QaPathOption[]);
      setPathOptions(options);
      setTargetPath((prev) => {
        if (prev && options.some((o) => o.path === prev)) return prev;
        return options[0]?.path ?? "";
      });
    }
  }, []);

  const refreshRemainingCounts = useCallback(async (profileIds: string[]) => {
    const ids = profileIds.filter(Boolean);
    if (!ids.length) {
      setRemainingCounts({});
      return;
    }
    try {
      const rows = await gqlProfileApplicationCounts(ids, {
        bot: "human",
        statuses: ["applying"],
      });
      const next: Record<string, number> = {};
      for (const row of rows) {
        const remaining = row.human?.applying ?? 0;
        if (remaining > 0) next[row.profileId] = remaining;
      }
      setRemainingCounts(next);
    } catch {
      // ignore count refresh failures
    }
  }, []);

  useEffect(() => {
    void refreshPaths();
    const onStorage = (
      changes: { [key: string]: chrome.storage.StorageChange },
      area: string
    ) => {
      if (area === "local" && changes[FRAMES_STORAGE_KEY]) void refreshPaths();
    };
    chrome.storage.onChanged.addListener(onStorage);

    const loadStored = (): Promise<ApplyBatchPersistedState | null> =>
      new Promise((resolve) => {
        chrome.storage.local.get(APPLY_BATCH_STORAGE_KEY, (data) => {
          resolve(readPersistedApplyBatchState(data[APPLY_BATCH_STORAGE_KEY]));
        });
      });

    void Promise.all([loadStored(), gqlProfiles().catch(() => [] as ExtensionProfile[])])
      .then(([stored, list]) => {
        setProfiles(list);
        void refreshRemainingCounts(list.map((p) => p._id));
        if (stored) {
          if (stored.profileId) setProfileId(stored.profileId);
          else if (list.length) setProfileId(list[0]!._id);
          setJobs(stored.jobs);
          setSelectedId(
            stored.selectedId && stored.jobs.some((j) => j.applicationId === stored.selectedId)
              ? stored.selectedId
              : stored.jobs[0]?.applicationId ?? null
          );
          setQuestions(stored.questions);
          if (stored.targetPath) setTargetPath(stored.targetPath);
          setAnswer(stored.answer);
        } else if (list.length) {
          setProfileId(list[0]!._id);
        }
        hydratedRef.current = true;
      })
      .catch(() => {
        hydratedRef.current = true;
      });

    return () => {
      chrome.storage.onChanged.removeListener(onStorage);
      answerUnsubRef.current?.();
      clearStopTimer();
    };
  }, [refreshPaths, clearStopTimer, refreshRemainingCounts]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    const state: ApplyBatchPersistedState = {
      profileId,
      jobs,
      selectedId,
      questions,
      targetPath,
      answer,
    };
    void chrome.storage.local.set({ [APPLY_BATCH_STORAGE_KEY]: state });
  }, [profileId, jobs, selectedId, questions, targetPath, answer]);

  useEffect(() => {
    if (!openMenuId) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target)) return;
      setOpenMenuId(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [openMenuId]);

  const selectFirst = useCallback((list: ApplyBatchJob[]) => {
    setSelectedId(list[0]?.applicationId ?? null);
  }, []);

  const removeJob = useCallback(
    (applicationId: string) => {
      setJobs((prev) => {
        const next = prev.filter((j) => j.applicationId !== applicationId);
        if (selectedId === applicationId) {
          setSelectedId(next[0]?.applicationId ?? null);
        }
        return next;
      });
    },
    [selectedId]
  );

  const loadJobs = useCallback(async () => {
    if (!profileId) {
      setError("Select a profile first.");
      setStatus("");
      return [];
    }
    setError("");
    setLoading(true);
    setStatus("Loading applications…");
    try {
      const list = withPdfNames(await gqlApplyBatchApplications(profileId));
      setJobs(list);
      selectFirst(list);
      setStatus(list.length ? `Loaded ${list.length} job(s)` : "No applying jobs found for this profile");
      return list;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to load";
      setError(msg);
      setStatus("");
      setJobs([]);
      setSelectedId(null);
      return [];
    } finally {
      setLoading(false);
    }
  }, [selectFirst, profileId]);

  const downloadResumeAs = useCallback(async (applicationId: string, filename: string) => {
    const params = new URLSearchParams({ applicationId });
    const res = await fetchWithAuth(`/api/file/download?${params}`);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error ?? "Download failed");
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const handleOpen = useCallback(async () => {
    const list = await loadJobs();
    void refreshRemainingCounts(profiles.map((p) => p._id));
    if (!list.length) return;

    setStatus("Opening job tabs…");
    for (const job of list) {
      const url = job.originalLink || job.link;
      if (url) await chrome.tabs.create({ url, active: false });
    }

    setStatus("Downloading resumes…");
    try {
      for (let i = 0; i < list.length; i++) {
        const job = list[i]!;
        setStatus(`Downloading ${job.pdfName}…`);
        await downloadResumeAs(job.applicationId, job.pdfName);
        // Brief gap so the browser does not coalesce/block successive downloads.
        if (i < list.length - 1) await new Promise((r) => setTimeout(r, 250));
      }
      setStatus(
        `Opened ${list.length} tab(s) · downloaded ${list.length} resume(s) (${list[0]?.pdfName}–${list[list.length - 1]?.pdfName})`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Resume download failed");
      setStatus(`Opened ${list.length} tab(s) · resume download failed`);
    }
  }, [loadJobs, profiles, refreshRemainingCounts, downloadResumeAs]);

  const handleMarkApplied = useCallback(
    async (job: ApplyBatchJob) => {
      setOpenMenuId(null);
      setActingId(job.applicationId);
      setError("");
      try {
        await gqlMarkApplicationApplied(job.applicationId);
        removeJob(job.applicationId);
        setStatus(`Marked applied · ${job.company}`);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Mark applied failed");
      } finally {
        setActingId(null);
      }
    },
    [removeJob]
  );

  const handleDelete = useCallback(
    async (job: ApplyBatchJob) => {
      setOpenMenuId(null);
      setActingId(job.applicationId);
      setError("");
      try {
        await gqlDeleteApplication(job.applicationId);
        removeJob(job.applicationId);
        setStatus(`Deleted · ${job.company}`);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Delete failed");
      } finally {
        setActingId(null);
      }
    },
    [removeJob]
  );

  const handleBanCompany = useCallback(
    async (job: ApplyBatchJob) => {
      const company = job.company.trim();
      if (!company) {
        setOpenMenuId(null);
        setError("No company name to ban.");
        return;
      }
      setOpenMenuId(null);
      setActingId(job.applicationId);
      setError("");
      try {
        const added = await gqlAddBannedCompanies([company]);
        const key = company.toLowerCase();
        setJobs((prev) => {
          const next = prev.filter((j) => j.company.trim().toLowerCase() !== key);
          if (selectedId && !next.some((j) => j.applicationId === selectedId)) {
            setSelectedId(next[0]?.applicationId ?? null);
          }
          return next;
        });
        setStatus(
          added.length > 0 ? `Banned · ${added.join(", ")}` : `Already banned · ${company}`
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : "Ban company failed");
      } finally {
        setActingId(null);
      }
    },
    [selectedId]
  );

  const handleDownloadResume = useCallback(
    async (job: ApplyBatchJob) => {
      setOpenMenuId(null);
      setActingId(job.applicationId);
      setError("");
      try {
        await downloadResumeAs(job.applicationId, job.pdfName);
        setStatus(`Downloaded ${job.pdfName} · ${job.company || "job"}`);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Download failed");
      } finally {
        setActingId(null);
      }
    },
    [downloadResumeAs]
  );

  const handleSendQuestions = useCallback(async () => {
    const text = questions.trim();
    if (!text) {
      setError("Enter questions first.");
      return;
    }
    const selected = jobs.find((j) => j.applicationId === selectedId);
    if (!selected) {
      setError("Select a job first.");
      return;
    }
    const path = targetPath.trim();
    if (!path) {
      setError("Select a target listening path.");
      return;
    }

    answerUnsubRef.current?.();
    answerUnsubRef.current = null;
    clearStopTimer();
    setSending(true);
    setCanStop(false);
    setError("");
    setAnswer("");
    stopTimerRef.current = window.setTimeout(() => setCanStop(true), 3000);

    try {
      const local = pathOptions.find((o) => o.path === path)?.local === true;
      setStatus(`Sending to "${path}"${local ? " (local)" : ""}…`);
      const trackId = await gqlSendApplicationQuestions({
        applicationId: selected.applicationId,
        path,
        questions: text,
      });

      setStatus(`Waiting for answer from "${path}"${local ? " (local)" : ""}…`);
      answerUnsubRef.current = subscribeApplicationAnswer(trackId, {
        next: (received) => {
          setAnswer(received);
          setStatus(
            `Answer received for ${selected.company || "job"}${local ? " (local)" : ""}`
          );
          resetSendState();
          answerUnsubRef.current?.();
          answerUnsubRef.current = null;
        },
        error: (e) => {
          setError(e instanceof Error ? e.message : "Subscription error");
          setStatus("");
          resetSendState();
          answerUnsubRef.current?.();
          answerUnsubRef.current = null;
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Send failed");
      setStatus("");
      resetSendState();
    }
  }, [questions, jobs, selectedId, targetPath, pathOptions, clearStopTimer, resetSendState]);

  return (
    <div className="panel-section-content">
      <p style={{ margin: "0 0 6px", fontSize: "11px", color: "#71717a" }}>
        Loads the 5 earliest applying (non-bot) applications for the selected profile, opens their
        job tabs, downloads resumes as 1.pdf–5.pdf (same order), and use the menu on each row to
        download again, mark applied, or delete.
      </p>
      <div style={{ display: "flex", gap: "6px", marginBottom: "8px", alignItems: "stretch" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <label style={{ fontSize: "11px" }}>Profile</label>
          <select
            value={profileId}
            onChange={(e) => {
              const nextProfileId = e.target.value;
              setProfileId(nextProfileId);
              setJobs([]);
              setSelectedId(null);
              setQuestions("");
              setAnswer("");
              setStatus("");
              setError("");
            }}
            disabled={loading || profiles.length === 0}
            style={{ width: "100%" }}
          >
            <option value="">Select profile</option>
            {profiles.map((p) => (
              <option key={p._id} value={p._id}>
                {p.profile?.info?.name || p._id}
              </option>
            ))}
          </select>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end" }}>
          <button
            type="button"
            className="btn-primary"
            onClick={() => void handleOpen()}
            disabled={loading || !profileId}
            style={{ whiteSpace: "nowrap" }}
          >
            {loading ? "Working…" : "Open 5 jobs"}
          </button>
        </div>
      </div>
      {jobs.length > 0 && (
        <ul style={{ margin: "0 0 8px", padding: 0, listStyle: "none" }}>
          {jobs.map((job) => {
            const isSelected = selectedId === job.applicationId;
            const isActing = actingId === job.applicationId;
            const isMenuOpen = openMenuId === job.applicationId;
            const jobUrl = job.originalLink || job.link;

            return (
              <li key={job.applicationId} style={{ marginBottom: "6px" }}>
                <div style={{ display: "flex", alignItems: "stretch", gap: "4px" }}>
                  <label
                    style={{
                      flex: 1,
                      display: "block",
                      padding: "6px 8px",
                      borderRadius: "4px",
                      border: isSelected ? "2px solid #2563eb" : "1px solid #e4e4e7",
                      background: isSelected ? "#eff6ff" : "#fff",
                      cursor: "pointer",
                      fontSize: "11px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "flex-start", gap: "6px" }}>
                      <input
                        type="radio"
                        name="apply-batch-job"
                        checked={isSelected}
                        onChange={() => setSelectedId(job.applicationId)}
                        style={{ marginTop: "3px", width: "auto", flexShrink: 0 }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, marginBottom: "2px" }}>
                          {job.company || "Unknown company"} — {job.profileName}
                        </div>
                        <div style={{ wordBreak: "break-word" }}>
                          {jobUrl ? (
                            <a
                              href={jobUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              style={{ color: "#2563eb", textDecoration: "underline" }}
                            >
                              {job.title || jobUrl}
                            </a>
                          ) : (
                            <span>{job.title || "No title"}</span>
                          )}
                          {" · "}
                          <span style={{ color: "#71717a", fontWeight: 500, marginRight: "4px" }}>
                            {job.pdfName}
                          </span>
                        </div>
                      </div>
                    </div>
                  </label>
                  <div
                    ref={isMenuOpen ? menuRef : undefined}
                    style={{ position: "relative", flexShrink: 0 }}
                  >
                    <button
                      type="button"
                      className="btn-secondary"
                      title="Actions"
                      disabled={isActing || loading}
                      onClick={() =>
                        setOpenMenuId((prev) => (prev === job.applicationId ? null : job.applicationId))
                      }
                      style={{
                        padding: "4px 8px",
                        minWidth: "32px",
                        fontSize: "16px",
                        lineHeight: 1,
                        fontWeight: 700,
                        letterSpacing: "0.02em",
                        height: "100%",
                      }}
                      aria-expanded={isMenuOpen}
                      aria-haspopup="menu"
                    >
                      {isActing ? "…" : "⋮"}
                    </button>
                    {isMenuOpen ? (
                      <div role="menu" className="apply-batch-menu">
                        <JobMenuItem
                          label="Download resume"
                          icon={<DownloadIcon />}
                          onClick={() => void handleDownloadResume(job)}
                        />
                        <JobMenuItem
                          label="Mark applied"
                          icon={<CheckIcon />}
                          onClick={() => void handleMarkApplied(job)}
                        />
                        <JobMenuItem
                          label="Ban company"
                          icon={<BanIcon />}
                          variant="danger"
                          onClick={() => void handleBanCompany(job)}
                        />
                        <JobMenuItem
                          label="Delete"
                          icon={<TrashIcon />}
                          variant="danger"
                          onClick={() => void handleDelete(job)}
                        />
                      </div>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {Object.keys(remainingCounts).length > 0 && (() => {
        const profilesWithRemaining = profiles.filter((p) => (remainingCounts[p._id] ?? 0) > 0);
        const totalRemaining = profilesWithRemaining.reduce(
          (sum, p) => sum + (remainingCounts[p._id] ?? 0),
          0
        );
        const sortedProfiles = [...profilesWithRemaining].sort((a, b) => {
          if (a._id === profileId) return -1;
          if (b._id === profileId) return 1;
          return 0;
        });
        return (
          <div style={{ margin: "0 0 8px", fontSize: "11px", color: "#3f3f46" }}>
            <div style={{ fontWeight: 600, marginBottom: "2px" }}>
              Remaining job applications ({totalRemaining})
            </div>
            {sortedProfiles.map((p) => {
              const isSelected = p._id === profileId;
              const name = p.profile?.info?.name || p._id;
              const count = remainingCounts[p._id];
              return (
                <div
                  key={p._id}
                  style={isSelected ? { color: "#16a34a", fontWeight: 600 } : undefined}
                >
                  {name}: {count}
                </div>
              );
            })}
          </div>
        );
      })()}
      <label>Application questions</label>
      <textarea
        value={questions}
        onChange={(e) => setQuestions(e.target.value)}
        placeholder="Paste application questions here…"
        rows={4}
      />
      <div className="inline-row">
        <select
          value={targetPath}
          onChange={(e) => setTargetPath(e.target.value)}
          disabled={sending || pathOptions.length === 0}
        >
          {pathOptions.length === 0 ? (
            <option value="">No listening paths</option>
          ) : (
            pathOptions.map((o) => (
              <option key={o.path} value={o.path}>
                {formatQaPathLabel(o)}
              </option>
            ))
          )}
        </select>
        <button
          type="button"
          className="btn-secondary btn-icon"
          title="Refresh listening paths"
          onClick={() => void refreshPaths()}
          disabled={sending}
        >
          ↻
        </button>
        <button
          type="button"
          className={sending && canStop ? "btn-secondary" : "btn-primary"}
          onClick={() => (sending && canStop ? handleStopSend() : void handleSendQuestions())}
          disabled={
            sending
              ? !canStop
              : !questions.trim() || jobs.length === 0 || !targetPath
          }
        >
          {sending ? (canStop ? "Stop" : "Sending…") : "Send questions"}
        </button>
      </div>
      {status && (
        <p style={{ margin: "6px 0 0", fontSize: "11px", color: "#3f3f46", wordBreak: "break-word" }}>
          {status}
        </p>
      )}
      {error && <p className="error">{error}</p>}
      {answer && (
        <div style={{ marginTop: "8px" }}>
          <label>Answer</label>
          <textarea readOnly value={answer} rows={6} style={{ width: "100%", fontSize: "11px" }} />
        </div>
      )}
    </div>
  );
}
