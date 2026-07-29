"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Loader2 } from "lucide-react";
import { ResumePreview } from "@/components/ResumePreview";
import { CodeEditor } from "@/components/CodeEditor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { downloadResumeAsDocx } from "@/lib/docx";
import type { ResumeTemplateData } from "@/types";
import { createApplication, loadProfileOptions, loadTemplatesWithContent } from "@/lib/graphql/api";

type DownloadKind = "pdf" | "docx";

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
  const [aboutCompany, setAboutCompany] = useState("");
  const [profileId, setProfileId] = useState("");
  const [resumeJson, setResumeJson] = useState(DEFAULT_RESUME_JSON);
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
        if (profs.length && !profileId) setProfileId(profs[0]._id);
        if (tmpls.length && !selectedTemplateId) setSelectedTemplateId(tmpls[0]._id);
      })
      .catch(() => {});
  }, [profileId, selectedTemplateId]);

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
      a.download = company.trim() ? `resume-${company.trim().replace(/[^a-zA-Z0-9-_]/g, "-")}.pdf` : "resume.pdf";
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
        aboutCompany: aboutCompany.trim(),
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
    <div className="flex h-full max-h-full min-h-0 w-full max-w-full overflow-hidden">
      {/* Left section: form and fields */}
      <section className="flex min-w-0 flex-1 flex-col overflow-y-auto border-r border-border bg-muted/30 px-4 py-6">
        <div className="mb-4">
          <Button variant="link" size="sm" className="h-auto p-0" render={<Link href="/applications" />}>
            ← Applications
          </Button>
        </div>

        <form onSubmit={handleCreateSubmit} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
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
          </div>
          <div className="space-y-2">
            <Label htmlFor="jd">Job Description (JD)</Label>
            <Textarea
              id="jd"
              value={jd}
              onChange={(e) => setJd(e.target.value)}
              rows={2}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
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
          <div className="space-y-2">
            <Label htmlFor="aboutCompany">About company</Label>
            <Textarea
              id="aboutCompany"
              value={aboutCompany}
              onChange={(e) => setAboutCompany(e.target.value)}
              rows={2}
            />
          </div>
          <div className="space-y-2">
            <Label>Resume (JSON) *</Label>
            <CodeEditor
              value={resumeJson}
              onChange={setResumeJson}
              language="json"
              height="320px"
            />
            {resumeJson.trim() && !parsedResume ? (
              <p className="text-sm text-destructive">Invalid JSON</p>
            ) : null}
          </div>
          {createError ? (
            <Alert variant="destructive">
              <AlertDescription>{createError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="flex justify-end gap-3">
            <Button variant="outline" render={<Link href="/applications" />}>
              Cancel
            </Button>
            <Button type="submit" disabled={createLoading || !parsedResume}>
              {createLoading ? "Creating…" : "Create"}
            </Button>
          </div>
        </form>
      </section>

      <section className="flex min-w-0 flex-1 flex-col overflow-hidden bg-card">
        <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2">
          <h2 className="text-sm font-medium text-foreground">Resume preview</h2>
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
          <p className="border-b border-border px-4 py-1.5 text-sm text-destructive">{downloadError}</p>
        ) : null}
        <div className="flex-1 overflow-hidden">
          {parsedResume && selectedTemplate ? (
            <ResumePreview
              template={selectedTemplate.template}
              resume={parsedResume}
              iframeId="create-app-resume-preview"
              className="h-full min-h-0 w-full"
            />
          ) : parsedResume ? (
            <div className="flex h-full min-h-50 items-center justify-center p-4 text-muted-foreground">
              No template available for preview. Add a resume template in admin.
            </div>
          ) : (
            <div className="flex h-full min-h-50 items-center justify-center p-4 text-muted-foreground">
              Enter valid resume JSON to see preview.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
