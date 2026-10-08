"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { CodeEditor } from "@/components/CodeEditor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { loadProfile, loadTemplateOptions, updateProfile } from "@/lib/graphql/api";

interface ProfileDoc {
  _id: string;
  profile: Record<string, unknown>;
  detail?: Record<string, unknown> | null;
  detailLink?: string | null;
  templateId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export default function EditProfilePage() {
  const params = useParams();
  const id = params.id as string;
  const [profile, setProfile] = useState<ProfileDoc | null>(null);
  const [editedJson, setEditedJson] = useState("");
  const [originalJson, setOriginalJson] = useState("");
  const [locked, setLocked] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [templateId, setTemplateId] = useState("");
  const [originalTemplateId, setOriginalTemplateId] = useState("");
  const [templates, setTemplates] = useState<{ _id: string; name: string }[]>([]);

  useEffect(() => {
    if (!id) return;
    Promise.all([loadProfile(id), loadTemplateOptions()])
      .then(([data, templateList]) => {
        setTemplates(templateList);
        if (data) {
          setProfile(data as unknown as ProfileDoc);
          const nextTemplateId = data.templateId ?? "";
          setTemplateId(nextTemplateId);
          setOriginalTemplateId(nextTemplateId);
          const str = JSON.stringify(
            {
              profile: data.profile ?? {},
              detail: data.detail ?? {},
              detailLink: data.detailLink ?? "",
            },
            null,
            2
          );
          setEditedJson(str);
          setOriginalJson(str);
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [id]);

  const hasChanges = editedJson !== originalJson || templateId !== originalTemplateId;

  const handleSave = async () => {
    if (!id || locked) return;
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
      const nextDetailLink =
        typeof parsed.detailLink === "string" ? parsed.detailLink.trim() : "";
      await updateProfile({
        id,
        profile: parsed.profile,
        detail: parsed.detail ?? {},
        detailLink: nextDetailLink,
        templateId: templateId || null,
      });
      setOriginalJson(editedJson);
      setOriginalTemplateId(templateId);
      setProfile((p) =>
        p
          ? {
              ...p,
              profile: parsed.profile as Record<string, unknown>,
              detail: (parsed.detail ?? {}) as Record<string, unknown>,
              detailLink: nextDetailLink,
            }
          : p
      );
      setSaving(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
      setSaving(false);
    }
  };

  if (loading || !profile) {
    return (
      <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 items-center px-4 py-4">
        <p className="text-muted-foreground">{loading ? "Loading..." : "Profile not found."}</p>
      </div>
    );
  }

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
              disabled={locked}
              onChange={(e) => setTemplateId(e.target.value)}
            >
              <NativeSelectOption value="">Default</NativeSelectOption>
              {templateId && !templates.some((template) => template._id === templateId) ? (
                <NativeSelectOption value={templateId}>Missing template</NativeSelectOption>
              ) : null}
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
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setLocked(!locked)}
              title={locked ? "Unlock to edit" : "Lock"}
            >
              {locked ? "🔒 Locked" : "🔓 Unlocked"}
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              disabled={locked || !hasChanges || saving}
            >
              {saving ? "Saving..." : "Save"}
            </Button>
          </div>
        </div>
        <div className="relative min-h-0 flex-1">
          <CodeEditor
            value={editedJson}
            onChange={setEditedJson}
            language="json"
            readOnly={locked}
            height="100%"
            className="absolute inset-0"
          />
        </div>
      </Card>
    </div>
  );
}
