"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { CodeEditor } from "@/components/CodeEditor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
      <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 items-center px-4 py-4">
        <p className="text-muted-foreground">{loading ? "Loading..." : "Prompt not found."}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col overflow-hidden px-4 py-4">
      <div className="mb-3 shrink-0">
        <Button
          variant="link"
          className="h-auto p-0 text-muted-foreground"
          render={<Link href="/admin/prompts" />}
        >
          ← Prompts
        </Button>
      </div>

      <Card className="flex min-h-0 flex-1 flex-col gap-0 overflow-hidden py-0">
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border px-4 py-3">
          <CardTitle className="shrink-0 text-sm">Prompt content</CardTitle>
          {error ? (
            <Alert variant="destructive" className="min-w-0 flex-1 py-2">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <div className="ml-auto flex shrink-0 items-center gap-3">
            <Input
              id="prompt-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Prompt name"
              className="w-56"
            />
            <Button type="button" onClick={handleSave} disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </div>
        </div>
        <div className="relative min-h-0 flex-1">
          <CodeEditor
            value={promptContent}
            onChange={setPromptContent}
            language="plaintext"
            readOnly={false}
            height="100%"
            className="absolute inset-0"
          />
        </div>
      </Card>
    </div>
  );
}
