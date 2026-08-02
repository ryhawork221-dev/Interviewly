"use client";

import { Download, Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ResumePreview } from "@/components/ResumePreview";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

type DownloadKind = "pdf" | "docx" | "txt" | "jd" | "cover";

function DownloadButtonIcon({ loading }: { loading: boolean }) {
  return loading ? <Loader2 className="animate-spin" /> : <Download />;
}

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
  const [downloading, setDownloading] = useState<DownloadKind | null>(null);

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
    setDownloading("pdf");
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
    } finally {
      setDownloading(null);
    }
  };

  const handleDownloadResumeDocx = async () => {
    setDownloadError("");
    setDownloading("docx");
    try {
      await downloadResumeAsDocx(
        application.resume,
        `resume-${application.associatedJob?.company ?? "resume"}.docx`
      );
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : "DOCX download failed");
    } finally {
      setDownloading(null);
    }
  };

  const handleDownloadResumeTxt = async () => {
    setDownloadError("");
    setDownloading("txt");
    try {
      const text = resumeDataToPlainText(application.resume);
      const company = sanitizeFilenamePart(application.associatedJob?.company ?? "", "Company");
      downloadTextFile(text, `${company} - CV.txt`);
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : "TXT download failed");
    } finally {
      setDownloading(null);
    }
  };

  const handleDownloadJdTxt = async () => {
    setDownloadError("");
    setDownloading("jd");
    try {
      const company = sanitizeFilenamePart(application.associatedJob?.company ?? "", "Company");
      downloadTextFile(jobDescriptionPlainText || "(No job description saved.)", `${company} - JD.txt`);
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : "TXT download failed");
    } finally {
      setDownloading(null);
    }
  };

  const handleDownloadCoverLetterTxt = async () => {
    setDownloadError("");
    setDownloading("cover");
    try {
      const company = sanitizeFilenamePart(application.associatedJob?.company ?? "", "Company");
      downloadTextFile(application.coverLetter?.trim() ?? "", `${company} - Cover Letter.txt`);
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : "TXT download failed");
    } finally {
      setDownloading(null);
    }
  };

  return (
    <Card className="py-0">
      <Tabs
        value={activeTab}
        onValueChange={(value) => onActiveTabChange(value as ApplicationContentTab)}
        className="gap-0"
      >
        <div className="border-b border-border px-2 pt-2">
          <TabsList variant="line" className="h-auto w-full justify-start rounded-none bg-transparent p-0">
            {tabs.map((tab) => (
              <TabsTrigger key={tab.id} value={tab.id} className="px-4 py-3">
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <CardContent className="p-4">
          {downloadError ? (
            <Alert variant="destructive" className="mb-2">
              <AlertDescription>{downloadError}</AlertDescription>
            </Alert>
          ) : null}
          <TabsContent value="resume" className="mt-0">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Label className="text-sm">Template:</Label>
              <NativeSelect
                size="sm"
                className="min-w-40"
                value={selectedTemplateId}
                onChange={(e) => onTemplateIdChange(e.target.value)}
              >
                {templates.map((t) => (
                  <NativeSelectOption key={t._id} value={t._id}>
                    {t.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <Button
                type="button"
                size="sm"
                onClick={() => void handleDownloadResumePdf()}
                disabled={downloading !== null}
                title="Download PDF"
                aria-label="Download PDF"
              >
                <DownloadButtonIcon loading={downloading === "pdf"} />
                PDF
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleDownloadResumeDocx()}
                disabled={downloading !== null}
                title="Download DOCX"
                aria-label="Download DOCX"
              >
                <DownloadButtonIcon loading={downloading === "docx"} />
                DOCX
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleDownloadResumeTxt()}
                disabled={downloading !== null}
                title="Download TXT"
                aria-label="Download TXT"
              >
                <DownloadButtonIcon loading={downloading === "txt"} />
                TXT
              </Button>
            </div>
            {selectedTemplate ? (
              <Card className="flex min-h-0 flex-col overflow-hidden py-0">
                <CardContent className="min-h-0 flex-1 p-0">
                  <ResumePreview
                    template={selectedTemplate.template}
                    resume={resumeData}
                    iframeId={`resume-preview-iframe-${applicationId}`}
                    className="min-h-150 w-full"
                  />
                </CardContent>
              </Card>
            ) : (
              <p className="p-4 text-muted-foreground">No template selected.</p>
            )}
          </TabsContent>
          <TabsContent value="jd" className="mt-0">
            <div className="mb-2">
              <Button
                type="button"
                size="sm"
                onClick={() => void handleDownloadJdTxt()}
                disabled={downloading !== null}
                title="Download JD as TXT"
                aria-label="Download JD as TXT"
              >
                <DownloadButtonIcon loading={downloading === "jd"} />
                TXT
              </Button>
            </div>
            <ScrollArea className="h-150">
              <p className="whitespace-pre-wrap font-sans text-sm text-foreground">
                {jobDescriptionPlainText || "No job description saved."}
              </p>
            </ScrollArea>
          </TabsContent>
          <TabsContent value="questions" className="mt-0">
            {hasQuestions ? (
              <ScrollArea className="h-150">
                <ol className="divide-y divide-border">
                  {(application.questions ?? []).map((item, index) => (
                    <li key={`${item.question}-${index}`} className="space-y-1 py-3 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 text-sm font-medium text-foreground">
                          {index + 1}. {item.question}
                        </p>
                        {item.type ? (
                          <Badge variant="secondary" className="shrink-0">
                            {item.type}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                        {formatAnswer(item.answer) || "—"}
                      </p>
                    </li>
                  ))}
                </ol>
              </ScrollArea>
            ) : null}
          </TabsContent>
          <TabsContent value="coverLetter" className="mt-0">
            {hasCoverLetter ? (
              <>
                <div className="mb-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void handleDownloadCoverLetterTxt()}
                    disabled={downloading !== null}
                    title="Download as TXT"
                    aria-label="Download as TXT"
                  >
                    <DownloadButtonIcon loading={downloading === "cover"} />
                    TXT
                  </Button>
                </div>
                <ScrollArea className="max-h-[70vh] rounded-lg border border-border bg-muted/40 p-4">
                  <p className="whitespace-pre-wrap font-sans text-sm text-foreground">
                    {application.coverLetter}
                  </p>
                </ScrollArea>
              </>
            ) : null}
          </TabsContent>
        </CardContent>
      </Tabs>
    </Card>
  );
}
