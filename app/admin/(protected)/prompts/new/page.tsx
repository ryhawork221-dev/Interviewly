"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CodeEditor } from "@/components/CodeEditor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { createPrompt } from "@/lib/graphql/api";

export default function NewPromptPage() {
  const router = useRouter();
  const [name, setName] = useState("New Prompt");
  const [promptContent, setPromptContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSave = async () => {
    setError("");
    setSaving(true);
    try {
      await createPrompt({ name, prompt: promptContent });
      router.push("/admin/prompts");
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
              {saving ? "Creating..." : "Save"}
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
