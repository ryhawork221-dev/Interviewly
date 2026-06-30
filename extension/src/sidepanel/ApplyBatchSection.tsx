import { useCallback, useEffect, useRef, useState } from "react";
import { fetchWithAuth } from "../api";
import {
  gqlApplyBatchApplications,
  gqlDeleteApplication,
  gqlListeningPaths,
  gqlMarkApplicationApplied,
  gqlSendApplicationQuestions,
  subscribeApplicationAnswer,
  type ApplyBatchApplication,
} from "../graphql";
import RelayListener from "./RelayListener";

export default function ApplyBatchSection() {
  const [jobs, setJobs] = useState<ApplyBatchApplication[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [questions, setQuestions] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [canStop, setCanStop] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);

  const [paths, setPaths] = useState<string[]>(["Select target"]);
  const [targetPath, setTargetPath] = useState("");
  const [answer, setAnswer] = useState("");
  const answerUnsubRef = useRef<null | (() => void)>(null);
  const stopTimerRef = useRef<number | null>(null);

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
      setPaths(["Select target", ...list]);
      setTargetPath((prev) => (prev && list.includes(prev) ? prev : list[0] ?? ""));
    } catch {
      setPaths([]);
    }
  }, []);

  useEffect(() => {
    void refreshPaths();
    return () => {
      answerUnsubRef.current?.();
      clearStopTimer();
    };
  }, [refreshPaths, clearStopTimer]);

  const selectFirst = useCallback((list: ApplyBatchApplication[]) => {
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
    setError("");
    setLoading(true);
    setStatus("Loading applications…");
    try {
      const list = await gqlApplyBatchApplications();
      setJobs(list);
      selectFirst(list);
      setStatus(list.length ? `Loaded ${list.length} job(s)` : "No applying jobs found");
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
  }, [selectFirst]);

  const handleOpen = useCallback(async () => {
    const list = await loadJobs();
    if (!list.length) return;

    setStatus("Opening job tabs…");
    for (const job of list) {
      const url = job.originalLink || job.link;
      if (url) await chrome.tabs.create({ url, active: false });
    }

    setStatus("Generating resumes…");
    try {
      const applicationIds = list.map((job) => job.applicationId);
      const filenames = list.map((_, i) => `${i + 1}.pdf`);
      const res = await fetchWithAuth("/api/file/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationIds, filenames, bot: false }),
      });
      const data = (await res.json()) as { success?: boolean; paths?: string[]; error?: string };
      if (!res.ok || !data.success) {
        throw new Error(data.error ?? "Resume export failed");
      }
      setStatus(`Opened ${list.length} tab(s) · exported ${data.paths?.length ?? 0} resume(s)`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Resume export failed");
      setStatus(`Opened ${list.length} tab(s) · resume export failed`);
    }
  }, [loadJobs]);

  const handleMarkApplied = useCallback(
    async (job: ApplyBatchApplication) => {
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
    async (job: ApplyBatchApplication) => {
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
    setStatus(`Sending to "${path}"…`);
    stopTimerRef.current = window.setTimeout(() => setCanStop(true), 3000);
    try {
      const trackId = await gqlSendApplicationQuestions({
        applicationId: selected.applicationId,
        path,
        questions: text,
      });

      setStatus(`Waiting for answer from "${path}"…`);
      answerUnsubRef.current = subscribeApplicationAnswer(trackId, {
        next: (received) => {
          setAnswer(received);
          setStatus(`Answer received for ${selected.company || "job"}`);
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
  }, [questions, jobs, selectedId, targetPath, clearStopTimer, resetSendState]);

  return (
    <details open style={{ marginTop: "10px", borderTop: "1px solid #e4e4e7", paddingTop: "8px" }}>
      <summary style={{ margin: "0 0 6px", fontSize: "12px", fontWeight: 600, cursor: "pointer" }}>
        Apply batch (5 jobs)
      </summary>
      <p style={{ margin: "0 0 6px", fontSize: "11px", color: "#71717a" }}>
        Loads the 5 earliest applications with status applying (non-bot), opens their original job
        links, and lets you mark applied or delete each row.
      </p>
      <button
        type="button"
        className="btn-primary"
        onClick={() => void handleOpen()}
        disabled={loading}
        style={{ width: "100%", marginBottom: "8px" }}
      >
        {loading ? "Working…" : "Open 5 jobs"}
      </button>
      {jobs.length > 0 && (
        <ul style={{ margin: "0 0 8px", padding: 0, listStyle: "none" }}>
          {jobs.map((job) => {
            const isSelected = selectedId === job.applicationId;
            const isActing = actingId === job.applicationId;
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
                        {jobUrl ? (
                          <a
                            href={jobUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            style={{ color: "#2563eb", textDecoration: "underline", wordBreak: "break-word" }}
                          >
                            {job.title || jobUrl}
                          </a>
                        ) : (
                          <span>{job.title || "No title"}</span>
                        )}
                      </div>
                    </div>
                  </label>
                  <button
                    type="button"
                    className="btn-secondary"
                    title="Mark applied"
                    disabled={isActing || loading}
                    onClick={() => void handleMarkApplied(job)}
                    style={{ padding: "4px 8px", minWidth: "32px", fontSize: "14px", lineHeight: 1 }}
                  >
                    {isActing ? "…" : "✓"}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    title="Delete application"
                    disabled={isActing || loading}
                    onClick={() => void handleDelete(job)}
                    style={{ padding: "4px 8px", minWidth: "32px", fontSize: "14px", lineHeight: 1 }}
                  >
                    {isActing ? "…" : "🗑"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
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
          disabled={sending || paths.length === 0}
        >
          {paths.map((p) => (
            <option key={p} value={p === "Select target" ? "" : p}>
              {p}
            </option>
          ))}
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
      <RelayListener />
    </details>
  );
}
