"use client";

import { useEffect, useMemo, useState } from "react";
import { ResumePreview } from "@/components/ResumePreview";
import { downloadResumeAsDocx } from "@/lib/docx";
import { resumeDataToPlainText } from "@/lib/resumePlainText";
import { downloadTextFile, sanitizeFilenamePart } from "@/lib/downloadTextFile";
import type { ResumeTemplateData } from "@/types";
import type {
  ApplicationDetailModel,
  ApplicationQuestionDetail,
  ResumeTemplateOption,
} from "@/components/applicationDetailTypes";

export type ApplicationContentTab = "resume" | "jd" | "questions" | "coverLetter";

interface ApplicationTabbedPanelsProps {
  application: ApplicationDetailModel;
  applicationId: string;
  templates: ResumeTemplateOption[];
  selectedTemplateId: string;
  onTemplateIdChange: (id: string) => void;
  activeTab: ApplicationContentTab;
  onActiveTabChange: (tab: ApplicationContentTab) => void;
}

function formatAnswer(answer: ApplicationQuestionDetail["answer"]): string {
  if (answer == null) return "";
  if (Array.isArray(answer)) return answer.join(", ");
  if (typeof answer === "object") return JSON.stringify(answer, null, 2);
  return String(answer);
}

export function ApplicationTabbedPanels({
  application,
  applicationId,
  templates,
  selectedTemplateId,
  onTemplateIdChange,
  activeTab,
  onActiveTabChange,
}: ApplicationTabbedPanelsProps) {
  const [downloadError, setDownloadError] = useState("");

  const hasQuestions = (application.questions?.length ?? 0) > 0;
  const hasCoverLetter = Boolean(application.coverLetter?.trim());

  const tabs = useMemo(() => {
    const list: { id: ApplicationContentTab; label: string }[] = [
      { id: "resume", label: "Resume" },
      { id: "jd", label: "JD" },
    ];
    if (hasQuestions) list.push({ id: "questions", label: "Questions" });
    if (hasCoverLetter) list.push({ id: "coverLetter", label: "Cover Letter" });
    return list;
  }, [hasQuestions, hasCoverLetter]);

  useEffect(() => {
    if (!tabs.some((tab) => tab.id === activeTab)) {
      onActiveTabChange("resume");
    }
  }, [tabs, activeTab, onActiveTabChange]);

  const selectedTemplate = templates.find((t) => t._id === selectedTemplateId);

  const jobDescriptionPlainText = useMemo(() => {
    const job = application.associatedJob;
    const lines: string[] = [];
    if (job?.company?.trim()) lines.push(`Company: ${job.company.trim()}`);
    if (job?.title?.trim()) lines.push(`Title: ${job.title.trim()}`);
    if (job?.link?.trim()) lines.push(`Link: ${job.link.trim()}`);
    if (job?.aboutCompany?.trim()) {
      lines.push("");
      lines.push("About company:");
      lines.push(job.aboutCompany.trim());
    }
    if (job?.description?.trim()) {
      lines.push("");
      lines.push("Job description:");
      lines.push(job.description.trim());
    }
    return lines.join("\n").trim();
  }, [application]);

  const resumeData: ResumeTemplateData = application.resume
    ? {
        info: application.resume.info,
        summary: application.resume.summary,
        skills: application.resume.skills,
        education: application.resume.education,
        experience: application.resume.experience,
        certifications: application.resume.certifications,
      }
    : { info: { name: "", title: "", location: "", email: "", phone: "", linkedin: "" } };

  const handleDownloadResumePdf = async () => {
    setDownloadError("");
    if (!selectedTemplateId) {
      setDownloadError("Select a template first.");
      return;
    }
    try {
      const params = new URLSearchParams({ applicationId, templateId: selectedTemplateId });
      const res = await fetch(`/api/file/download?${params.toString()}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string }).error || "PDF download failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `resume-${application.associatedJob?.company ?? "resume"}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : "PDF download failed");
    }
  };

  const handleDownloadResumeDocx = async () => {
    setDownloadError("");
    try {
      await downloadResumeAsDocx(
        application.resume,
        `resume-${application.associatedJob?.company ?? "resume"}.docx`
      );
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : "DOCX download failed");
    }
  };

  const handleDownloadResumeTxt = () => {
    setDownloadError("");
    try {
      const text = resumeDataToPlainText(application.resume);
      const company = sanitizeFilenamePart(application.associatedJob?.company ?? "", "Company");
      downloadTextFile(text, `${company} - CV.txt`);
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : "TXT download failed");
    }
  };

  const handleDownloadJdTxt = () => {
    setDownloadError("");
    try {
      const company = sanitizeFilenamePart(application.associatedJob?.company ?? "", "Company");
      downloadTextFile(jobDescriptionPlainText || "(No job description saved.)", `${company} - JD.txt`);
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : "TXT download failed");
    }
  };

  const handleDownloadCoverLetterTxt = () => {
    setDownloadError("");
    try {
      const company = sanitizeFilenamePart(application.associatedJob?.company ?? "", "Company");
      downloadTextFile(application.coverLetter?.trim() ?? "", `${company} - Cover Letter.txt`);
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : "TXT download failed");
    }
  };

  return (
    <div className="rounded-lg border border-zinc-200 bg-white shadow dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap border-b border-zinc-200 dark:border-zinc-700">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onActiveTabChange(tab.id)}
            className={`px-4 py-3 text-sm font-medium ${
              activeTab === tab.id
                ? "border-b-2 border-zinc-900 text-zinc-900 dark:border-zinc-100 dark:text-zinc-100"
                : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="p-4">
        {downloadError && <p className="mb-2 text-sm text-red-600 dark:text-red-400">{downloadError}</p>}
        {activeTab === "resume" && (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Template:</label>
              <select
                value={selectedTemplateId}
                onChange={(e) => onTemplateIdChange(e.target.value)}
                className="rounded border border-zinc-300 px-2 py-1.5 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
              >
                {templates.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleDownloadResumePdf}
                className="rounded bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                Download PDF
              </button>
              <button
                type="button"
                onClick={handleDownloadResumeDocx}
                className="rounded border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-800"
              >
                Download DOCX
              </button>
              <button
                type="button"
                onClick={handleDownloadResumeTxt}
                className="rounded border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-800"
              >
                Download TXT
              </button>
            </div>
            <div className="h-[600px] min-h-[400px] overflow-auto rounded border border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800">
              {selectedTemplate ? (
                <ResumePreview
                  template={selectedTemplate.template}
                  resume={resumeData}
                  iframeId={`resume-preview-iframe-${applicationId}`}
                  className="min-h-[600px] w-full"
                />
              ) : (
                <p className="p-4 text-zinc-500">No template selected.</p>
              )}
            </div>
          </>
        )}
        {activeTab === "jd" && (
          <>
            <div className="mb-2">
              <button
                type="button"
                onClick={handleDownloadJdTxt}
                className="rounded bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                Download JD as TXT
              </button>
            </div>
            <div className="max-h-[70vh] overflow-auto whitespace-pre-wrap rounded border border-zinc-200 bg-zinc-50 p-4 font-sans text-sm dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100">
              {jobDescriptionPlainText || "No job description saved."}
            </div>
          </>
        )}
        {activeTab === "questions" && hasQuestions && (
          <div className="max-h-[70vh] space-y-4 overflow-auto">
            {(application.questions ?? []).map((item, index) => (
              <div
                key={`${item.question}-${index}`}
                className="rounded border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-700 dark:bg-zinc-800"
              >
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{item.question}</p>
                  <span className="rounded bg-zinc-200 px-2 py-0.5 text-xs text-zinc-700 dark:bg-zinc-700 dark:text-zinc-300">
                    {item.type}
                  </span>
                  {item.required && (
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                      Required
                    </span>
                  )}
                </div>
                <p className="whitespace-pre-wrap text-sm text-zinc-700 dark:text-zinc-300">
                  {formatAnswer(item.answer) || "—"}
                </p>
              </div>
            ))}
          </div>
        )}
        {activeTab === "coverLetter" && hasCoverLetter && (
          <>
            <div className="mb-2">
              <button
                type="button"
                onClick={handleDownloadCoverLetterTxt}
                className="rounded bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                Download as TXT
              </button>
            </div>
            <div className="max-h-[70vh] overflow-auto whitespace-pre-wrap rounded border border-zinc-200 bg-zinc-50 p-4 font-sans text-sm dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100">
              {application.coverLetter}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
