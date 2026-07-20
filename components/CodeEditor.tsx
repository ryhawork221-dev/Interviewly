"use client";

import Editor from "@monaco-editor/react";
import { Card, CardContent } from "@/components/ui/card";

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  language?: string;
  readOnly?: boolean;
  height?: string;
}

export function CodeEditor({
  value,
  onChange,
  language = "plaintext",
  readOnly = false,
  height = "400px",
}: CodeEditorProps) {
  const isJson = language === "json";

  return (
    <Card className="overflow-hidden py-0">
      <CardContent className="p-0">
        <Editor
          height={height}
          defaultLanguage={language}
          value={value}
          onChange={(v) => onChange(v ?? "")}
          options={{
            readOnly,
            minimap: { enabled: false },
            fontSize: 13,
            lineNumbers: "on",
            scrollBeyondLastLine: false,
            wordWrap: "on",
            formatOnPaste: isJson,
            formatOnType: isJson,
          }}
          theme="vs-dark"
        />
      </CardContent>
    </Card>
  );
}
