"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CodeEditor } from "@/components/CodeEditor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
          {saving ? "Creating..." : "Save"}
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
