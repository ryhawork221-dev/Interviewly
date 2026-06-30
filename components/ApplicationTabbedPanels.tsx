"use client";

import { useMemo, useState } from "react";
import { ResumePreview } from "@/components/ResumePreview";
import { downloadTextAsPdf } from "@/lib/pdf";
import { downloadResumeAsDocx } from "@/lib/docx";
import { buildCluelyApplicationPrompt } from "@/lib/cluelyPrompt";
import { resumeDataToPlainText } from "@/lib/resumePlainText";
import { downloadTextFile, sanitizeFilenamePart } from "@/lib/downloadTextFile";
import type { ResumeTemplateData } from "@/types";
import type { ApplicationDetailModel, ResumeTemplateOption } from "@/components/applicationDetailTypes";

export type ApplicationContentTab =
  | "resume"
  | "jd"
  | "coverLetter"
  | "interest"
  | "prompt"
  | "response";

interface ApplicationTabbedPanelsProps {
  application: ApplicationDetailModel;
  applicationId: string;
  templates: ResumeTemplateOption[];
  selectedTemplateId: string;
  onTemplateIdChange: (id: string) => void;
  activeTab: ApplicationContentTab;
  onActiveTabChange: (tab: ApplicationContentTab) => void;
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
  const [cluelyCopyState, setCluelyCopyState] = useState<"idle" | "copied" | "error">("idle");
  const [genCopyState, setGenCopyState] = useState<"idle" | "copied" | "error">("idle");

  const selectedTemplate = templates.find((t) => t._id === selectedTemplateId);
  const cluelyPromptText = useMemo(() => {
    return buildCluelyApplicationPrompt(application.associatedJob?.description ?? "", application.resume);
  }, [application]);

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

  const handleCopyCluelyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(cluelyPromptText);
      setCluelyCopyState("copied");
      setTimeout(() => setCluelyCopyState("idle"), 2000);
    } catch {
      setCluelyCopyState("error");
      setTimeout(() => setCluelyCopyState("idle"), 2500);
    }
  };

  const handleCopyGenerationPrompt = async () => {
    if (!application.generationPrompt) return;
    try {
      await navigator.clipboard.writeText(application.generationPrompt);
      setGenCopyState("copied");
      setTimeout(() => setGenCopyState("idle"), 2000);
    } catch {
      setGenCopyState("error");
      setTimeout(() => setGenCopyState("idle"), 2500);
    }
  };

  const handleDownloadCoverLetterPdf = async () => {
    setDownloadError("");
    try {
      await downloadTextAsPdf(
        application.coverLetter,
        `cover-letter-${application.associatedJob?.company ?? "cover"}.pdf`
      );
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : "PDF download failed");
    }
  };

  const tabs = (["resume", "jd", "coverLetter", "interest", "prompt", "response"] as const).map((tab) => ({
    id: tab,
    label:
      tab === "resume"
        ? "Resume"
        : tab === "jd"
          ? "JD"
          : tab === "coverLetter"
            ? "Cover Letter"
            : tab === "interest"
              ? "Interest Statement"
              : tab === "prompt"
                ? "Prompt"
                : "Response",
  }));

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
        {activeTab === "coverLetter" && (
          <>
            <div className="mb-2">
              <button
                type="button"
                onClick={handleDownloadCoverLetterPdf}
                className="rounded bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                Download PDF
              </button>
            </div>
            <div className="whitespace-pre-wrap rounded border border-zinc-200 bg-zinc-50 p-4 font-sans text-sm dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100">
              {application.coverLetter || "No cover letter."}
            </div>
          </>
        )}
        {activeTab === "interest" && (
          <div className="whitespace-pre-wrap rounded border border-zinc-200 bg-zinc-50 p-4 font-sans text-sm dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100">
            {application.interestStatement || "No interest statement."}
          </div>
        )}
        {activeTab === "prompt" && (
          <div className="space-y-6">
            <div className="rounded border border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-zinc-200 px-3 py-2 dark:border-zinc-700">
                <div>
                  <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Cluely interview prompt</p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Master prompt through job description header, this job&apos;s JD, resume header, then plain-text
                    resume (same structure as{" "}
                    <code className="rounded bg-zinc-200 px-1 dark:bg-zinc-700">data/cluely.md</code>)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyCluelyPrompt}
                  className="shrink-0 rounded bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                >
                  {cluelyCopyState === "copied" ? "Copied" : cluelyCopyState === "error" ? "Copy failed" : "Copy"}
                </button>
              </div>
              <pre className="max-h-[50vh] overflow-auto whitespace-pre-wrap p-4 font-mono text-xs text-zinc-800 dark:text-zinc-200">
                {cluelyPromptText}
              </pre>
            </div>
            <div className="rounded border border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-zinc-200 px-3 py-2 dark:border-zinc-700">
                <div>
                  <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Resume generation prompt</p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Full prompt stored when this application was generated (system + user)
                  </p>
                </div>
                {application.generationPrompt ? (
                  <button
                    type="button"
                    onClick={handleCopyGenerationPrompt}
                    className="shrink-0 rounded border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-800"
                  >
                    {genCopyState === "copied" ? "Copied" : genCopyState === "error" ? "Copy failed" : "Copy"}
                  </button>
                ) : null}
              </div>
              <pre className="max-h-[40vh] overflow-auto whitespace-pre-wrap p-4 font-mono text-xs text-zinc-800 dark:text-zinc-200">
                {application.generationPrompt ?? "Not available (application was created before this feature)."}
              </pre>
            </div>
          </div>
        )}
        {activeTab === "response" && (
          <div className="rounded border border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800">
            <p className="border-b border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
              Raw AI response (JSON)
            </p>
            <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap p-4 font-mono text-xs text-zinc-800 dark:text-zinc-200">
              {application.generationResponse
                ? (() => {
                    try {
                      return JSON.stringify(JSON.parse(application.generationResponse), null, 2);
                    } catch {
                      return application.generationResponse;
                    }
                  })()
                : "Not available (application was created before this feature)."}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
