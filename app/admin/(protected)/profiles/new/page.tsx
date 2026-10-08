"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CodeEditor } from "@/components/CodeEditor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { createProfile, loadTemplateOptions } from "@/lib/graphql/api";

const DEFAULT_PROFILE = {
  profile: {
    info: {
      name: "",
      title: "",
      location: "",
      email: "",
      phone: "",
      linkedin: "",
    },
    summary: "",
    skills: [],
    education: [],
    experience: [],
    certifications: [],
  },
  detailLink: "",
};

export default function NewProfilePage() {
  const router = useRouter();
  const [editedJson, setEditedJson] = useState(
    () => JSON.stringify(DEFAULT_PROFILE, null, 2)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [templates, setTemplates] = useState<{ _id: string; name: string }[]>([]);

  useEffect(() => {
    loadTemplateOptions()
      .then(setTemplates)
      .catch(() => {});
  }, []);

  const handleSave = async () => {
    setError("");
    let parsed: { profile?: unknown; detail?: unknown; detailLink?: unknown };
    try {
      parsed = JSON.parse(editedJson);
    } catch {
      setError("Invalid JSON");
      return;
    }
    if (!parsed.profile) {
      setError("JSON must have a 'profile' key");
      return;
    }
    setSaving(true);
    try {
      const detailLink =
        typeof parsed.detailLink === "string" ? parsed.detailLink.trim() : "";
      await createProfile({
        profile: parsed.profile,
        ...(parsed.detail !== undefined ? { detail: parsed.detail } : {}),
        ...(detailLink ? { detailLink } : {}),
        templateId: templateId || null,
      });
      router.push("/admin/profiles");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col overflow-hidden px-4 py-4">
      <div className="mb-3 shrink-0">
        <Button
          variant="link"
          className="h-auto p-0 text-muted-foreground"
          render={<Link href="/admin/profiles" />}
        >
          ← Profiles
        </Button>
      </div>

      <Card className="flex min-h-0 flex-1 flex-col gap-0 overflow-hidden py-0">
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border px-4 py-3">
          <CardTitle className="shrink-0 text-sm">Profile JSON</CardTitle>
          <div className="flex items-center gap-2">
            <Label htmlFor="profile-template" className="text-sm">
              Template
            </Label>
            <NativeSelect
              id="profile-template"
              size="sm"
              className="min-w-40"
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
            >
              <NativeSelectOption value="">Default</NativeSelectOption>
              {templates.map((template) => (
                <NativeSelectOption key={template._id} value={template._id}>
                  {template.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="min-w-0 flex-1">
            {error ? (
              <Alert variant="destructive" className="py-2">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
          </div>
          <Button type="button" onClick={handleSave} disabled={saving}>
            {saving ? "Creating..." : "Save"}
          </Button>
        </div>
        <div className="relative min-h-0 flex-1">
          <CodeEditor
            value={editedJson}
            onChange={setEditedJson}
            language="json"
            readOnly={false}
            height="100%"
            className="absolute inset-0"
          />
        </div>
      </Card>
    </div>
  );
}
