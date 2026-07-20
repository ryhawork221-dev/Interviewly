"use client";

import { useMemo } from "react";
import Handlebars from "handlebars";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { ResumeTemplateData } from "@/types";

function buildResumeTemplateData(resume: ResumeTemplateData): ResumeTemplateData {
  const out: ResumeTemplateData = { info: resume.info };
  if (resume.summary?.trim()) out.summary = resume.summary;
  if (resume.skills?.length) out.skills = resume.skills;
  if (resume.education?.length) out.education = resume.education;
  if (resume.experience?.length) out.experience = resume.experience;
  if (resume.projects?.length) out.projects = resume.projects;
  if (resume.certifications?.length) out.certifications = resume.certifications;
  return out;
}

interface ResumePreviewProps {
  template: string;
  resume: ResumeTemplateData;
  iframeId?: string;
  className?: string;
}

export function ResumePreview({ template, resume, iframeId = "resume-preview-iframe", className }: ResumePreviewProps) {
  const data = useMemo(() => buildResumeTemplateData(resume), [resume]);
  const html = useMemo(() => {
    try {
      const compiled = Handlebars.compile(template);
      let out = compiled(data);
      const noMarginStyle =
        "<style>html,body{margin:0!important;padding:0!important;background:#fff!important;}</style>";
      if (out.includes("</head>")) {
        out = out.replace("</head>", `${noMarginStyle}</head>`);
      } else {
        out = noMarginStyle + out;
      }
      return out;
    } catch {
      return "<p>Invalid template or data.</p>";
    }
  }, [template, data]);

  return (
    <Card className="overflow-hidden py-0">
      <CardContent className="p-0">
        <iframe
          id={iframeId}
          title="Resume preview"
          className={cn("resume-preview w-full border-0", className)}
          srcDoc={html}
          sandbox="allow-same-origin"
        />
      </CardContent>
    </Card>
  );
}
