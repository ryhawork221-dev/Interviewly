"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CodeEditor } from "@/components/CodeEditor";
import { ResumePreview } from "@/components/ResumePreview";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DUMMY_RESUME } from "@/lib/dummyResume";
import type { ResumeTemplateData } from "@/types";
import { createTemplate } from "@/lib/graphql/api";

const DEFAULT_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>{{info.name}} - Resume</title>
  <style>
    body { font-family: Arial, sans-serif; color: #222; line-height: 1.6; padding: 40px; }
    .resume { max-width: 900px; margin: auto; background: #fff; padding: 40px; }
    h1 { font-size: 32px; margin-bottom: 4px; }
    h2 { font-size: 18px; color: #555; margin-bottom: 12px; }
    .contact { font-size: 14px; color: #444; margin-bottom: 24px; }
    section { margin-top: 32px; }
    .section-title { font-size: 16px; font-weight: bold; border-bottom: 1px solid #ddd; padding-bottom: 4px; margin-bottom: 12px; text-transform: uppercase; }
    .summary, .experience-description, .education-summary, .certification-summary { white-space: pre-line; font-size: 14px; }
    .skill-category { font-weight: bold; }
    ul { margin: 6px 0 0 18px; }
    .meta { font-size: 13px; color: #666; }
  </style>
</head>
<body>
  <main class="resume">
    <header>
      <h1>{{info.name}}</h1>
      <h2>{{info.title}}</h2>
      <div class="contact">{{info.location}} | {{info.email}} | {{info.phone}} | {{info.linkedin}}</div>
    </header>
    {{#if summary}}
    <section>
      <div class="section-title">Summary</div>
      <p class="summary">{{summary}}</p>
    </section>
    {{/if}}
    {{#if skills}}
    <section>
      <div class="section-title">Skills</div>
      {{#each skills}}
      <div class="skill-item">
        <span class="skill-category">{{category}}</span>
        <ul>{{#each skills}}<li>{{this}}</li>{{/each}}</ul>
      </div>
      {{/each}}
    </section>
    {{/if}}
    {{#if experience}}
    <section>
      <div class="section-title">Experience</div>
      {{#each experience}}
      <div class="experience-item">
        <h3>{{title}} — {{company}}</h3>
        <div class="meta">{{location}} | {{startDate}} – {{endDate}}</div>
        <p class="experience-description">{{description}}</p>
      </div>
      {{/each}}
    </section>
    {{/if}}
    {{#if education}}
    <section>
      <div class="section-title">Education</div>
      {{#each education}}
      <div class="education-item">
        <h3>{{degree}}</h3>
        <div class="meta">{{school}} | {{startDate}} – {{endDate}}</div>
        <p class="education-summary">{{summary}}</p>
      </div>
      {{/each}}
    </section>
    {{/if}}
    {{#if certifications}}
    <section>
      <div class="section-title">Certifications</div>
      {{#each certifications}}
      <div class="certification-item">
        <h3>{{name}}</h3>
        <div class="meta">{{issuer}} | {{date}}</div>
        <p class="certification-summary">{{summary}}</p>
      </div>
      {{/each}}
    </section>
    {{/if}}
  </main>
</body>
</html>
`;

export default function NewResumeTemplatePage() {
  const router = useRouter();
  const [name, setName] = useState("New Template");
  const [templateContent, setTemplateContent] = useState(DEFAULT_HTML);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSave = async () => {
    setError("");
    setSaving(true);
    try {
      await createTemplate({ name, template: templateContent });
      router.push("/admin/templates");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
      setSaving(false);
    }
  };

  const previewData: ResumeTemplateData = DUMMY_RESUME;

  return (
    <div className="mx-auto w-full max-w-full px-4 py-8">
      <div className="mb-4 flex items-center gap-2">
        <Button
          variant="link"
          className="h-auto p-0 text-muted-foreground"
          render={<Link href="/admin/templates" />}
        >
          ← Templates
        </Button>
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div className="grid gap-2">
          <Label htmlFor="template-name">Name</Label>
          <Input
            id="template-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <Button type="button" onClick={handleSave} disabled={saving}>
          {saving ? "Creating..." : "Save"}
        </Button>
      </div>
      {error ? (
        <Alert variant="destructive" className="mb-2">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div>
          <Label className="mb-2 block">HTML template</Label>
          <CodeEditor
            value={templateContent}
            onChange={setTemplateContent}
            language="html"
            readOnly={false}
            height="70vh"
          />
        </div>
        <div>
          <Label className="mb-2 block">Preview (dummy data)</Label>
          <div className="h-[70vh] min-h-100 overflow-auto rounded-lg border border-border bg-muted">
            <ResumePreview
              template={templateContent}
              resume={previewData}
              iframeId="admin-template-new-preview"
              className="min-h-[70vh] w-full"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
