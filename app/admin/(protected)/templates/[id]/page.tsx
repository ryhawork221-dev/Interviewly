"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { CodeEditor } from "@/components/CodeEditor";
import { ResumePreview } from "@/components/ResumePreview";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
      <div className="mx-auto max-w-full px-4 py-8">
        <p className="text-muted-foreground">{loading ? "Loading..." : "Template not found."}</p>
      </div>
    );
  }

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
          {saving ? "Saving..." : "Save"}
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
              iframeId="admin-template-preview"
              className="min-h-[70vh] w-full"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
