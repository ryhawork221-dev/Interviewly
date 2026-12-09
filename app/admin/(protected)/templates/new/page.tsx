"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CodeEditor } from "@/components/CodeEditor";
import { ResumePreview } from "@/components/ResumePreview";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
    .experience-item.has-positions h3.company { margin-bottom: 2px; }
    .position-list { margin: 8px 0 0; padding: 0 0 0 14px; border-left: 2px solid #ddd; list-style: none; }
    .position-item { position: relative; margin: 0 0 12px; padding-left: 12px; }
    .position-item::before { content: ""; position: absolute; left: -18px; top: 6px; width: 8px; height: 8px; border-radius: 50%; background: #bbb; }
    .position-item h4 { margin: 0 0 2px; font-size: 14px; }
    .description-list { margin: 4px 0 0; padding-left: 18px; }
    .description-list li { margin-bottom: 2px; }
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
      <div class="experience-item{{#if hasPositions}} has-positions{{/if}}">
        {{#if hasPositions}}
        <h3 class="company">{{company}}</h3>
        <div class="meta">{{startDate}} – {{endDate}}{{#if location}} · {{location}}{{/if}}</div>
        <ul class="position-list">
          {{#each positions}}
          <li class="position-item">
            <h4>{{title}}</h4>
            <div class="meta">{{startDate}} – {{endDate}}</div>
            {{#if descriptionLines}}
            <ul class="description-list">{{#each descriptionLines}}<li>{{this}}</li>{{/each}}</ul>
            {{/if}}
          </li>
          {{/each}}
        </ul>
        {{else}}
        <h3>{{title}} — {{company}}</h3>
        <div class="meta">{{location}} | {{startDate}} – {{endDate}}</div>
        {{#if descriptionLines}}
        <ul class="description-list">{{#each descriptionLines}}<li>{{this}}</li>{{/each}}</ul>
        {{else}}
        <p class="experience-description">{{description}}</p>
        {{/if}}
        {{/if}}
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
    <div className="mx-auto flex min-h-0 w-full flex-1 flex-col overflow-hidden px-4 py-4">
      <div className="mb-3 shrink-0">
        <Button
          variant="link"
          className="h-auto p-0 text-muted-foreground"
          render={<Link href="/admin/templates" />}
        >
          ← Templates
        </Button>
      </div>

      <Card className="flex min-h-0 flex-1 flex-col gap-0 overflow-hidden py-0">
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          <div className="flex min-h-0 flex-col">
            <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border px-4 py-3">
              <CardTitle className="shrink-0 text-sm">HTML template</CardTitle>
              {error ? (
                <Alert variant="destructive" className="min-w-0 flex-1 py-2">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}
              <div className="ml-auto flex shrink-0 items-center gap-3">
                <Input
                  id="template-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Template name"
                  className="w-56"
                />
                <Button type="button" onClick={handleSave} disabled={saving}>
                  {saving ? "Creating..." : "Save"}
                </Button>
              </div>
            </div>
            <div className="relative min-h-0 flex-1">
              <CodeEditor
                value={templateContent}
                onChange={setTemplateContent}
                language="html"
                readOnly={false}
                height="100%"
                className="absolute inset-0"
              />
            </div>
          </div>

          <div className="flex min-h-0 flex-col">
            <div className="flex h-14 shrink-0 items-center border-b border-border px-4">
              <CardTitle className="text-sm">Preview</CardTitle>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden bg-white">
              <ResumePreview
                template={templateContent}
                resume={previewData}
                iframeId="admin-template-new-preview"
                className="h-full w-full"
              />
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
