"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { deleteInterviewer, loadInterviewers } from "@/lib/graphql/api";

interface InterviewerRow {
  _id: string;
  name: string;
  email: string;
  location: string;
  linkedin: string;
  phone: string;
  createdAt: string;
  updatedAt: string;
}

export default function InterviewerManagementPage() {
  const router = useRouter();
  const [rows, setRows] = useState<InterviewerRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadInterviewers()
      .then((data) => {
        setRows(Array.isArray(data) ? data : []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    if (!confirm("Delete this interviewer?")) return;
    try {
      await deleteInterviewer(id);
      setRows((prev) => prev.filter((p) => p._id !== id));
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <p className="text-zinc-500">Loading...</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">
          Interviewer management
        </h1>
        <button
          type="button"
          onClick={() => router.push("/admin/interviewer/new")}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          Add interviewer
        </button>
      </div>
      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800">
            <tr>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Name</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Email</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Location</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">LinkedIn</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Phone</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Created</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Updated</th>
              <th className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row._id}
                className="cursor-pointer border-b border-zinc-100 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50"
                onClick={() => router.push(`/admin/interviewer/${row._id}`)}
              >
                <td className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                  {row.name || "—"}
                </td>
                <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">{row.email || "—"}</td>
                <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">{row.location || "—"}</td>
                <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                  {row.linkedin ? (
                    <a
                      href={row.linkedin}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      Link
                    </a>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">{row.phone || "—"}</td>
                <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                  {row.createdAt ? format(new Date(row.createdAt), "MMM d, yyyy") : "—"}
                </td>
                <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                  {row.updatedAt ? format(new Date(row.updatedAt), "MMM d, yyyy") : "—"}
                </td>
                <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={(e) => handleDelete(row._id, e)}
                    className="rounded bg-red-100 px-2 py-1 text-sm text-red-700 hover:bg-red-200 dark:bg-red-900/30 dark:text-red-400 dark:hover:bg-red-900/50"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p className="p-8 text-center text-zinc-500">No interviewers yet.</p>
        )}
      </div>
    </div>
  );
}
