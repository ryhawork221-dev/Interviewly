"use client";

import Editor from "@monaco-editor/react";
import { cn } from "@/lib/utils";

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  language?: string;
  readOnly?: boolean;
  height?: string;
  className?: string;
}

export function CodeEditor({
  value,
  onChange,
  language = "plaintext",
  readOnly = false,
  height = "400px",
  className,
}: CodeEditorProps) {
  const isJson = language === "json";

  return (
    <div className={cn("h-full min-h-0 overflow-hidden", className)}>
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
    </div>
  );
}
