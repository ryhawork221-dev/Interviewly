"use client";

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
              <Button type="button" size="sm" onClick={handleDownloadResumePdf}>
                Download PDF
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={handleDownloadResumeDocx}>
                Download DOCX
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={handleDownloadResumeTxt}>
                Download TXT
              </Button>
            </div>
            <ScrollArea className="h-150 min-h-100 rounded-lg border border-border bg-muted/40">
              {selectedTemplate ? (
                <ResumePreview
                  template={selectedTemplate.template}
                  resume={resumeData}
                  iframeId={`resume-preview-iframe-${applicationId}`}
                  className="min-h-150 w-full"
                />
              ) : (
                <p className="p-4 text-muted-foreground">No template selected.</p>
              )}
            </ScrollArea>
          </TabsContent>
          <TabsContent value="jd" className="mt-0">
            <div className="mb-2">
              <Button type="button" size="sm" onClick={handleDownloadJdTxt}>
                Download JD as TXT
              </Button>
            </div>
            <ScrollArea className="max-h-[70vh] rounded-lg border border-border bg-muted/40 p-4">
              <p className="whitespace-pre-wrap font-sans text-sm text-foreground">
                {jobDescriptionPlainText || "No job description saved."}
              </p>
            </ScrollArea>
          </TabsContent>
          <TabsContent value="questions" className="mt-0">
            {hasQuestions ? (
              <ScrollArea className="max-h-[70vh]">
                <div className="space-y-4">
                  {(application.questions ?? []).map((item, index) => (
                    <Card key={`${item.question}-${index}`} size="sm" className="bg-muted/40">
                      <CardContent className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-foreground">{item.question}</p>
                          <Badge variant="secondary">{item.type}</Badge>
                          {item.required ? <Badge variant="outline">Required</Badge> : null}
                        </div>
                        <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                          {formatAnswer(item.answer) || "—"}
                        </p>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </ScrollArea>
            ) : null}
          </TabsContent>
          <TabsContent value="coverLetter" className="mt-0">
            {hasCoverLetter ? (
              <>
                <div className="mb-2">
                  <Button type="button" size="sm" onClick={handleDownloadCoverLetterTxt}>
                    Download as TXT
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
