"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { CodeEditor } from "@/components/CodeEditor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { loadProfile, updateProfile } from "@/lib/graphql/api";

interface ProfileDoc {
  _id: string;
  profile: Record<string, unknown>;
  detail?: Record<string, unknown> | null;
  detailLink?: string | null;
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

  useEffect(() => {
    if (!id) return;
    loadProfile(id)
      .then((data) => {
        if (data) {
          setProfile(data as unknown as ProfileDoc);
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

  const hasChanges = editedJson !== originalJson;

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
      });
      setOriginalJson(editedJson);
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
      <div className="mx-auto max-w-4xl px-4 py-8">
        <p className="text-muted-foreground">{loading ? "Loading..." : "Profile not found."}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-4 flex items-center gap-2">
        <Button
          variant="link"
          className="h-auto p-0 text-muted-foreground"
          render={<Link href="/admin/profiles" />}
        >
          ← Profiles
        </Button>
      </div>
      <div className="mb-4 flex items-center justify-end">
        <div className="flex items-center gap-2">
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
      {error ? (
        <Alert variant="destructive" className="mb-2">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <CodeEditor
        value={editedJson}
        onChange={setEditedJson}
        language="json"
        readOnly={locked}
        height="70vh"
      />
    </div>
  );
}
