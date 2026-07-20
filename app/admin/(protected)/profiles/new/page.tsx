"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CodeEditor } from "@/components/CodeEditor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
};

export default function NewProfilePage() {
  const router = useRouter();
  const [editedJson, setEditedJson] = useState(
    () => JSON.stringify(DEFAULT_PROFILE, null, 2)
  );
  const [detailLink, setDetailLink] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSave = async () => {
    setError("");
    let parsed: { profile?: unknown };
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
      await createProfile({
        profile: parsed.profile,
        ...(detailLink.trim() ? { detail: { link: detailLink.trim() } } : {}),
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
      <Card className="mb-4">
        <CardContent>
          <div className="grid gap-2">
            <Label htmlFor="detail-link">Detail link (optional)</Label>
            <Input
              id="detail-link"
              type="url"
              value={detailLink}
              onChange={(e) => setDetailLink(e.target.value)}
              placeholder="https://…"
              className="max-w-xl"
            />
          </div>
        </CardContent>
      </Card>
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
