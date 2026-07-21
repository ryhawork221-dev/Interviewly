"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CodeEditor } from "@/components/CodeEditor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { createProfile } from "@/lib/graphql/api";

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
      });
      router.push("/admin/profiles");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
      setSaving(false);
    }
  };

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
        <Button type="button" onClick={handleSave} disabled={saving}>
          {saving ? "Creating..." : "Save"}
        </Button>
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
        readOnly={false}
        height="70vh"
      />
    </div>
  );
}
