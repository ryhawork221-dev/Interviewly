"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { CodeEditor } from "@/components/CodeEditor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loadPrompt, updatePrompt } from "@/lib/graphql/api";

interface PromptDoc {
  _id: string;
  name: string;
  prompt: string;
  createdAt: string;
  updatedAt: string;
}

export default function EditPromptPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const [doc, setDoc] = useState<PromptDoc | null>(null);
  const [name, setName] = useState("");
  const [promptContent, setPromptContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    loadPrompt(id)
      .then((data) => {
        if (data) {
          setDoc(data as unknown as PromptDoc);
          setName(data.name ?? "");
          setPromptContent(data.prompt ?? "");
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
      await updatePrompt({ id, name, prompt: promptContent });
      setSaving(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
      setSaving(false);
    }
  };

  if (loading || !doc) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <p className="text-muted-foreground">{loading ? "Loading..." : "Prompt not found."}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-4 flex items-center gap-2">
        <Button
          variant="link"
          className="h-auto p-0 text-muted-foreground"
          render={<Link href="/admin/prompts" />}
        >
          ← Prompts
        </Button>
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div className="grid gap-2">
          <Label htmlFor="prompt-name">Name</Label>
          <Input
            id="prompt-name"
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
      <div className="mb-2">
        <Label>Prompt content</Label>
      </div>
      <CodeEditor
        value={promptContent}
        onChange={setPromptContent}
        language="plaintext"
        readOnly={false}
        height="50vh"
      />
    </div>
  );
}
