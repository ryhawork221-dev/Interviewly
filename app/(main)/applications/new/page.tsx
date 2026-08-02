"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Loader2 } from "lucide-react";
import { ResumePreview } from "@/components/ResumePreview";
import { CodeEditor } from "@/components/CodeEditor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { downloadResumeAsDocx } from "@/lib/docx";
import type { ResumeTemplateData } from "@/types";
import { createApplication, loadProfileOptions, loadTemplatesWithContent } from "@/lib/graphql/api";

type DownloadKind = "pdf" | "docx";
type NewTab = "job" | "resume";

function DownloadButtonIcon({ loading }: { loading: boolean }) {
  return loading ? <Loader2 className="animate-spin" /> : <Download />;
}

const DEFAULT_RESUME_JSON = `{
  "info": {
    "name": "",
    "title": "",
    "location": "",
    "email": "",
    "phone": "",
    "linkedin": ""
  },
  "summary": "",
  "skills": [],
  "education": [],
  "experience": [],
  "projects": [],
  "certifications": []
}`;

interface Template {
  _id: string;
  name: string;
  template: string;
}

export default function NewApplicationPage() {
  const router = useRouter();
  const [profiles, setProfiles] = useState<{ _id: string; profileName: string }[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [company, setCompany] = useState("");
  const [title, setTitle] = useState("");
  const [jd, setJd] = useState("");
  const [link, setLink] = useState("");
  const [originalLink, setOriginalLink] = useState("");
  const [profileId, setProfileId] = useState("");
  const [resumeJson, setResumeJson] = useState(DEFAULT_RESUME_JSON);
  const [activeTab, setActiveTab] = useState<NewTab>("job");
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [downloading, setDownloading] = useState<DownloadKind | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");

  useEffect(() => {
    Promise.all([loadProfileOptions(), loadTemplatesWithContent()])
      .then(([profs, tmpls]) => {
        setProfiles(profs);
        setTemplates(tmpls);
        if (profs.length) setProfileId(profs[0]._id);
        if (tmpls.length) setSelectedTemplateId(tmpls[0]._id);
      })
      .catch(() => {});
  }, []);

  const parsedResume = useMemo((): ResumeTemplateData | null => {
    try {
      const raw = JSON.parse(resumeJson);
      if (!raw || typeof raw !== "object") return null;
      const info =
        raw.info && typeof raw.info === "object"
          ? {
              name: String(raw.info.name ?? ""),
              title: String(raw.info.title ?? ""),
              location: String(raw.info.location ?? ""),
              email: String(raw.info.email ?? ""),
              phone: String(raw.info.phone ?? ""),
              linkedin: String(raw.info.linkedin ?? ""),
            }
          : { name: "", title: "", location: "", email: "", phone: "", linkedin: "" };
      return {
        info,
        summary: raw.summary != null ? String(raw.summary) : undefined,
        skills: Array.isArray(raw.skills) ? raw.skills : undefined,
        education: Array.isArray(raw.education) ? raw.education : undefined,
        experience: Array.isArray(raw.experience) ? raw.experience : undefined,
        projects: Array.isArray(raw.projects) ? raw.projects : undefined,
        certifications: Array.isArray(raw.certifications) ? raw.certifications : undefined,
      };
    } catch {
      return null;
    }
  }, [resumeJson]);

  const selectedTemplate = templates.find((t) => t._id === selectedTemplateId);

  const resumeDataForExport = useMemo(() => {
    if (!parsedResume) return null;
    return {
      info: parsedResume.info,
      summary: parsedResume.summary ?? "",
      skills: parsedResume.skills ?? [],
      education: parsedResume.education ?? [],
      experience: parsedResume.experience ?? [],
      projects: parsedResume.projects ?? [],
      certifications: parsedResume.certifications ?? [],
    };
  }, [parsedResume]);

  const handleDownloadPdf = async () => {
    if (!resumeDataForExport || !selectedTemplateId) return;
    setDownloadError("");
    setDownloading("pdf");
    try {
      const res = await fetch("/api/file/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resume: resumeDataForExport,
          templateId: selectedTemplateId,
          filename: company.trim() ? `resume-${company.trim()}.pdf` : "resume.pdf",
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string }).error || "PDF download failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = company.trim()
        ? `resume-${company.trim().replace(/[^a-zA-Z0-9-_]/g, "-")}.pdf`
        : "resume.pdf";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : "PDF download failed");
    } finally {
      setDownloading(null);
    }
  };

  const handleDownloadDocx = async () => {
    if (!resumeDataForExport) return;
    setDownloadError("");
    setDownloading("docx");
    try {
      await downloadResumeAsDocx(
        resumeDataForExport,
        company.trim() ? `resume-${company.trim()}.docx` : "resume.docx"
      );
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : "DOCX download failed");
    } finally {
      setDownloading(null);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError("");
    if (!company.trim() || !title.trim()) {
      setCreateError("Company and title are required.");
      return;
    }
    if (!profileId) {
      setCreateError("Please select a profile.");
      return;
    }
    if (!parsedResume) {
      setCreateError("Resume must be valid JSON.");
      return;
    }
    setCreateLoading(true);
    try {
      const data = await createApplication({
        company: company.trim(),
        title: title.trim(),
        description: jd.trim(),
        link: link.trim(),
        originalLink: originalLink.trim() || link.trim(),
        aboutCompany: "",
        profileId,
        resume: {
          info: parsedResume.info,
          summary: parsedResume.summary ?? "",
          skills: parsedResume.skills ?? [],
          education: parsedResume.education ?? [],
          experience: parsedResume.experience ?? [],
          projects: parsedResume.projects ?? [],
          certifications: parsedResume.certifications ?? [],
        },
      });
      router.push(`/applications/${data.id}`);
      router.refresh();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to create application");
    }
    setCreateLoading(false);
  };

  return (
    <div className="flex h-full max-h-full min-h-0 w-full flex-col overflow-hidden px-4 py-4">
      <div className="mb-3 shrink-0">
        <Button variant="link" size="sm" className="h-auto p-0" render={<Link href="/applications" />}>
          ← Applications
        </Button>
      </div>

      <form onSubmit={handleCreateSubmit} className="flex min-h-0 flex-1 flex-col">
        <Card className="flex min-h-0 flex-1 flex-col gap-0 overflow-hidden py-0">
          <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
            <div className="flex min-h-0 flex-col">
              <Tabs
                value={activeTab}
                onValueChange={(value) => setActiveTab(value as NewTab)}
                className="flex min-h-0 flex-1 flex-col gap-0"
              >
                <div className="flex h-14 shrink-0 items-center gap-4 border-b border-border px-4">
                  <CardTitle className="shrink-0">New application</CardTitle>
                  <TabsList variant="line" className="h-8">
                    <TabsTrigger value="job">Job detail</TabsTrigger>
                    <TabsTrigger value="resume">Resume</TabsTrigger>
                  </TabsList>
                </div>

                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  <TabsContent
                    value="job"
                    className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden p-4 data-hidden:hidden"
                  >
                    <div className="flex min-h-0 flex-1 flex-col gap-4">
                      <div className="grid shrink-0 gap-4 sm:grid-cols-3">
                        <div className="space-y-2">
                          <Label htmlFor="company">Company *</Label>
                          <Input
                            id="company"
                            type="text"
                            value={company}
                            onChange={(e) => setCompany(e.target.value)}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="title">Title *</Label>
                          <Input
                            id="title"
                            type="text"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="profile">Profile *</Label>
                          <NativeSelect
                            id="profile"
                            className="w-full"
                            value={profileId || ""}
                            onChange={(e) => setProfileId(e.target.value)}
                          >
                            <NativeSelectOption value="" disabled={profileId !== ""}>
                              Select profile
                            </NativeSelectOption>
                            {profiles.map((p) => (
                              <NativeSelectOption key={p._id} value={p._id}>
                                {p.profileName || p._id}
                              </NativeSelectOption>
                            ))}
                          </NativeSelect>
                        </div>
                      </div>

                      <div className="grid shrink-0 gap-4 sm:grid-cols-2">
                        <div className="space-y-2">
                          <Label htmlFor="link">Link</Label>
                          <Input
                            id="link"
                            type="url"
                            value={link}
                            onChange={(e) => setLink(e.target.value)}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="originalLink">Original link</Label>
                          <Input
                            id="originalLink"
                            type="url"
                            value={originalLink}
                            onChange={(e) => setOriginalLink(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="flex min-h-32 flex-1 flex-col gap-2">
                        <Label htmlFor="jd" className="shrink-0">
                          Job description
                        </Label>
                        <Textarea
                          id="jd"
                          value={jd}
                          onChange={(e) => setJd(e.target.value)}
                          className="min-h-32 flex-1 resize-none overflow-y-auto field-sizing-fixed"
                        />
                      </div>
                    </div>
                  </TabsContent>

                  <TabsContent
                    value="resume"
                    className="relative min-h-0 min-w-0 flex-1 data-hidden:hidden"
                  >
                    <CodeEditor
                      value={resumeJson}
                      onChange={setResumeJson}
                      language="json"
                      height="100%"
                      className="absolute inset-0"
                    />
                    {resumeJson.trim() && !parsedResume ? (
                      <p className="absolute bottom-2 left-2 z-10 rounded bg-destructive/90 px-2 py-1 text-sm text-destructive-foreground">
                        Invalid JSON
                      </p>
                    ) : null}
                  </TabsContent>
                </div>
              </Tabs>

              <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-muted/50 px-4 py-3">
                {createError ? (
                  <Alert variant="destructive" className="flex-1">
                    <AlertDescription>{createError}</AlertDescription>
                  </Alert>
                ) : (
                  <span />
                )}
                <div className="flex shrink-0 gap-3">
                  <Button variant="outline" render={<Link href="/applications" />}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={createLoading || !parsedResume}>
                    {createLoading ? "Creating…" : "Create"}
                  </Button>
                </div>
              </div>
            </div>

            <div className="flex min-h-0 flex-col">
              <div className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4">
                <CardTitle className="shrink-0">Resume preview</CardTitle>
                {templates.length > 0 ? (
                  <NativeSelect
                    size="sm"
                    className="min-w-36"
                    value={selectedTemplateId}
                    onChange={(e) => setSelectedTemplateId(e.target.value)}
                  >
                    {templates.map((t) => (
                      <NativeSelectOption key={t._id} value={t._id}>
                        {t.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                ) : null}
                {resumeDataForExport ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void handleDownloadPdf()}
                      disabled={!selectedTemplateId || downloading !== null}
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
                      onClick={() => void handleDownloadDocx()}
                      disabled={downloading !== null}
                      title="Download DOCX"
                      aria-label="Download DOCX"
                    >
                      <DownloadButtonIcon loading={downloading === "docx"} />
                      DOCX
                    </Button>
                  </>
                ) : null}
              </div>

              {downloadError ? (
                <p className="shrink-0 border-b border-border px-4 py-1.5 text-sm text-destructive">
                  {downloadError}
                </p>
              ) : null}

              <div className="min-h-0 flex-1 overflow-hidden bg-white">
                {parsedResume && selectedTemplate ? (
                  <ResumePreview
                    template={selectedTemplate.template}
                    resume={parsedResume}
                    iframeId="create-app-resume-preview"
                    className="h-full w-full"
                  />
                ) : parsedResume ? (
                  <div className="flex h-full items-center justify-center bg-card text-muted-foreground">
                    No template available for preview. Add a resume template in admin.
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center bg-card text-muted-foreground">
                    Enter valid resume JSON to see preview.
                  </div>
                )}
              </div>
            </div>
          </div>
        </Card>
      </form>
    </div>
  );
}
