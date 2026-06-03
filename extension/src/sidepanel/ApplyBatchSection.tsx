import { useCallback, useState } from "react";
import { fetchWithAuth } from "../api";
import { jobDescriptionFromRecord } from "../relayPrompt";
import RelayListener from "./RelayListener";

export interface BatchJobItem {
  index: number;
  profileName: string;
  link: string;
  company: string;
  title: string;
  jobJsonFile: string;
  pdfOriginalName: string | null;
  pdfRenamedTo: string | null;
  pdfValidated: boolean;
  pdfRenameSkippedReason: string | null;
  job: Record<string, unknown>;
  disabled?: boolean;
}

interface BatchJobsResponse {
  success: boolean;
  batchKey: string;
  jobs: BatchJobItem[];
  error?: string;
}

function jobKey(job: Pick<BatchJobItem, "profileName" | "link">, batchKey: string) {
  return `${batchKey}|${job.profileName}|${job.link}`;
}

export default function ApplyBatchSection() {
  const [batchKey, setBatchKey] = useState("");
  const [jobs, setJobs] = useState<BatchJobItem[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [questions, setQuestions] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const selectFirstActive = useCallback((list: BatchJobItem[]) => {
    const first = list.find((j) => !j.disabled);
    setSelectedIndex(first?.index ?? null);
  }, []);

  const loadJobs = useCallback(
    async (renamePdfs: boolean, cleanupJobs?: BatchJobItem[]) => {
      setError("");
      setLoading(true);
      setStatus(renamePdfs ? "Preparing batch & validating PDFs…" : "Loading jobs…");
      try {
        const toCleanup =
          cleanupJobs
            ?.map((j) => ({
              batchKey,
              profileName: j.profileName,
              link: j.link,
              jobJsonFile: j.jobJsonFile || undefined,
              pdfRenamedTo: j.pdfRenamedTo,
            }))
            .filter(() => Boolean(batchKey)) ?? [];

        const res = await fetchWithAuth("/api/extension/batch-jobs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            count: 5,
            rename: renamePdfs,
            cleanupJobs: toCleanup.length > 0 ? toCleanup : undefined,
          }),
        });
        const data = (await res.json()) as BatchJobsResponse;
        if (!res.ok || !data.success) {
          throw new Error(data.error ?? "Failed to load batch jobs");
        }
        setBatchKey(data.batchKey);
        setJobs(data.jobs.map((j) => ({ ...j, disabled: false })));
        selectFirstActive(data.jobs);
        const renamed = data.jobs.filter((j) => j.pdfRenamedTo).length;
        const validated = data.jobs.filter((j) => j.pdfValidated).length;
        const cleaned = toCleanup.length;
        setStatus(
          `Batch ${data.batchKey} · ${data.jobs.length} job(s) · ${validated} PDF(s) validated · ${renamed} renamed` +
            (cleaned > 0 ? ` · cleaned ${cleaned} previous` : "")
        );
        return data;
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Failed";
        setError(msg);
        setStatus("");
        return null;
      } finally {
        setLoading(false);
      }
    },
    [batchKey, selectFirstActive]
  );

  const handleOpen = useCallback(async () => {
    const previousJobs = jobs.length > 0 ? jobs : undefined;
    const data = await loadJobs(true, previousJobs);
    if (!data?.jobs.length) return;

    setStatus("Opening job tabs…");
    for (const job of data.jobs) {
      await chrome.tabs.create({ url: job.link, active: false });
    }
    setStatus(
      `Opened ${data.jobs.length} tab(s) · batch ${data.batchKey} · PDFs renamed where validated`
    );
  }, [loadJobs, jobs]);

  const handleDelete = useCallback(
    async (job: BatchJobItem) => {
      if (job.disabled || !batchKey) return;
      const key = jobKey(job, batchKey);
      setDeletingKey(key);
      setError("");
      try {
        const res = await fetchWithAuth("/api/extension/batch-jobs", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            batchKey,
            profileName: job.profileName,
            link: job.link,
          }),
        });
        const data = (await res.json()) as {
          success?: boolean;
          error?: string;
          deletedApplicationId?: string | null;
        };
        if (!res.ok || !data.success) {
          throw new Error(data.error ?? "Delete failed");
        }

        setJobs((prev) => {
          const next = prev.map((j) =>
            j.index === job.index ? { ...j, disabled: true } : j
          );
          if (selectedIndex === job.index) {
            const first = next.find((j) => !j.disabled);
            setSelectedIndex(first?.index ?? null);
          }
          return next;
        });
        setStatus(
          data.deletedApplicationId
            ? `Removed ${job.company || "job"} from DB (link, PDF, job JSON kept)`
            : `No DB application found for ${job.company || "job"} (row disabled)`
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : "Delete failed");
      } finally {
        setDeletingKey(null);
      }
    },
    [batchKey, selectedIndex]
  );

  const handleSendQuestions = useCallback(async () => {
    const text = questions.trim();
    if (!text) {
      setError("Enter questions first.");
      return;
    }
    const selected = jobs.find((j) => j.index === selectedIndex && !j.disabled);
    if (!selected) {
      setError("Select an active job first.");
      return;
    }
    const jobRecord = selected.job ?? {};
    const description = jobDescriptionFromRecord(jobRecord);
    const title =
      selected.title ||
      (typeof jobRecord.title === "string" ? jobRecord.title.trim() : "");
    const company =
      selected.company ||
      (typeof jobRecord.company === "string" ? jobRecord.company.trim() : "");
    const profile = jobRecord.profile ?? null;

    setSending(true);
    setError("");
    setStatus("Sending to listening profile…");
    try {
      const res = await fetchWithAuth("/api/extension/relay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questions: text,
          jobIndex: selected.index,
          batchKey: batchKey || null,
          company,
          title,
          description,
          profile,
          link: selected.link,
        }),
      });
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        throw new Error(data.error ?? "Relay failed");
      }
      setQuestions("");
      setStatus(
        `Sent for ${company || "job"} — enable Listen in the ChatGPT profile to submit`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Send failed");
      setStatus("");
    } finally {
      setSending(false);
    }
  }, [questions, jobs, selectedIndex, batchKey]);

  return (
    <details open style={{ marginTop: "10px", borderTop: "1px solid #e4e4e7", paddingTop: "8px" }}>
      <summary style={{ margin: "0 0 6px", fontSize: "12px", fontWeight: 600, cursor: "pointer" }}>
        Apply batch (5 jobs)
      </summary>
      <p style={{ margin: "0 0 6px", fontSize: "11px", color: "#71717a" }}>
        Opens the next 5 links from the latest batch in data/links.json. Delete removes the DB application only
        and disables the row (link, PDF, and job JSON are kept). Opening again removes only 1.pdf–5.pdf and those
        links from links.json, then loads the next 5.
      </p>
      <div style={{ display: "flex", gap: "6px", marginBottom: "6px" }}>
        <button type="button" className="btn-primary" onClick={handleOpen} disabled={loading} style={{ flex: 1 }}>
          {loading ? "Working…" : "Open 5 jobs"}
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => void loadJobs(false)}
          disabled={loading}
          style={{ flex: 1 }}
        >
          Refresh list
        </button>
      </div>
      {batchKey && (
        <p style={{ margin: "4px 0 6px", fontSize: "11px", color: "#3f3f46" }}>
          Batch: <strong>{batchKey}</strong>
        </p>
      )}
      {jobs.length > 0 && (
        <ul style={{ margin: "0 0 8px", padding: 0, listStyle: "none" }}>
          {jobs.map((job) => {
            const isSelected = !job.disabled && selectedIndex === job.index;
            const pdfLabel = job.pdfOriginalName ?? "—";
            const pdfHint = job.disabled
              ? " (DB removed)"
              : job.pdfRenamedTo
                ? ` → ${job.pdfRenamedTo}`
                : job.pdfRenameSkippedReason
                  ? ` (${job.pdfRenameSkippedReason})`
                  : job.pdfValidated
                    ? ""
                    : " (not validated)";
            const rowKey = `${batchKey}-${job.index}-${job.link}`;
            const isDeleting = deletingKey === jobKey(job, batchKey);

            return (
              <li key={rowKey} style={{ marginBottom: "4px" }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "stretch",
                    gap: "4px",
                    opacity: job.disabled ? 0.45 : 1,
                  }}
                >
                  <label
                    style={{
                      flex: 1,
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "6px",
                      padding: "6px",
                      borderRadius: "4px",
                      border: isSelected ? "2px solid #2563eb" : "1px solid #e4e4e7",
                      background: job.disabled ? "#f4f4f5" : isSelected ? "#eff6ff" : "#fff",
                      cursor: job.disabled ? "not-allowed" : "pointer",
                      fontSize: "11px",
                    }}
                  >
                    <input
                      type="radio"
                      name="apply-batch-job"
                      checked={isSelected}
                      disabled={job.disabled}
                      onChange={() => !job.disabled && setSelectedIndex(job.index)}
                      style={{ marginTop: "2px", width: "auto" }}
                    />
                    <span style={{ textDecoration: job.disabled ? "line-through" : undefined }}>
                      <strong>{job.index}</strong> — {job.company || "Unknown company"} —{" "}
                      <span style={{ color: "#52525b" }}>{pdfLabel}</span>
                      {pdfHint && (
                        <span
                          style={{
                            color: job.disabled ? "#71717a" : job.pdfRenamedTo ? "#16a34a" : "#b45309",
                            fontSize: "10px",
                          }}
                        >
                          {pdfHint}
                        </span>
                      )}
                    </span>
                  </label>
                  <button
                    type="button"
                    className="btn-secondary"
                    title="Remove DB application; keeps link, PDF(s), and job JSON"
                    disabled={job.disabled || isDeleting || loading}
                    onClick={() => void handleDelete(job)}
                    style={{
                      padding: "4px 8px",
                      minWidth: "32px",
                      fontSize: "14px",
                      lineHeight: 1,
                    }}
                  >
                    {isDeleting ? "…" : "🗑"}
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
      <button
        type="button"
        className="btn-primary"
        onClick={handleSendQuestions}
        disabled={sending || !questions.trim() || jobs.every((j) => j.disabled)}
        style={{ marginTop: "6px" }}
      >
        {sending ? "Sending…" : "Send questions"}
      </button>
      {status && (
        <p style={{ margin: "6px 0 0", fontSize: "11px", color: "#3f3f46", wordBreak: "break-word" }}>{status}</p>
      )}
      {error && <p className="error">{error}</p>}
      <RelayListener />
    </details>
  );
}
