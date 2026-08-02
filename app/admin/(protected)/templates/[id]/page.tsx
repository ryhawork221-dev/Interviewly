"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { CodeEditor } from "@/components/CodeEditor";
import { ResumePreview } from "@/components/ResumePreview";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DUMMY_RESUME } from "@/lib/dummyResume";
import type { ResumeTemplateData } from "@/types";
import { loadTemplate, updateTemplate } from "@/lib/graphql/api";

interface TemplateDoc {
  _id: string;
  name: string;
  template: string;
  createdAt: string;
  updatedAt: string;
}

export default function EditResumeTemplatePage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const [doc, setDoc] = useState<TemplateDoc | null>(null);
  const [name, setName] = useState("");
  const [templateContent, setTemplateContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    loadTemplate(id)
      .then((data) => {
        if (data) {
          setDoc(data);
          setName(data.name ?? "");
          setTemplateContent(data.template ?? "");
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [id]);

  const handleSave = async () => {
    if (!id) return;
    setError("");
    setSaving(true);
    try {
      await updateTemplate({ id, name, template: templateContent });
      router.push("/admin/templates");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
      setSaving(false);
    }
  };

  if (loading || !doc) {
    return (
      <div className="mx-auto flex min-h-0 w-full flex-1 items-center px-4 py-4">
        <p className="text-muted-foreground">{loading ? "Loading..." : "Template not found."}</p>
      </div>
    );
  }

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
                  {saving ? "Saving..." : "Save"}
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
                iframeId="admin-template-preview"
                className="h-full w-full"
              />
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
