import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { WithHelp } from "../sidepanel/HelpTip";

export default function App() {
  const [negativeKeywordsText, setNegativeKeywordsText] = useState("");
  const [positiveKeywordsText, setPositiveKeywordsText] = useState("");
  const [status, setStatus] = useState("Loading...");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    chrome.storage.local.get(
      ["highlightNegativeKeywords", "highlightPositiveKeywords"],
      (data) => {
        const negativeValue =
          typeof data.highlightNegativeKeywords === "string" ? data.highlightNegativeKeywords : "";
        const positiveValue =
          typeof data.highlightPositiveKeywords === "string" ? data.highlightPositiveKeywords : "";
        setNegativeKeywordsText(negativeValue);
        setPositiveKeywordsText(positiveValue);
        setStatus("Ready");
      }
    );
  }, []);

  const negativeCount = useMemo(() => {
    return negativeKeywordsText
      .split(/[\n,]/g)
      .map((item) => item.trim())
      .filter(Boolean).length;
  }, [negativeKeywordsText]);

  const positiveCount = useMemo(() => {
    return positiveKeywordsText
      .split(/[\n,]/g)
      .map((item) => item.trim())
      .filter(Boolean).length;
  }, [positiveKeywordsText]);

  const saveKeywords = async () => {
    setSaving(true);
    setStatus("Saving...");
    try {
      await chrome.storage.local.set({
        highlightNegativeKeywords: negativeKeywordsText,
        highlightPositiveKeywords: positiveKeywordsText,
      });
      setStatus("Saved");
    } catch {
      setStatus("Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl p-4">
      <Card size="sm">
        <CardHeader>
          <WithHelp help="Define keywords for the side panel highlight action.">
            <CardTitle>Keyword Options</CardTitle>
          </WithHelp>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field className="gap-1.5">
            <FieldLabel>Negative keywords (comma or new line)</FieldLabel>
            <Textarea
              value={negativeKeywordsText}
              onChange={(e) => setNegativeKeywordsText(e.target.value)}
              placeholder={"no sponsorship\non-site only, unpaid"}
              rows={8}
              className="min-h-32 text-sm"
            />
            <FieldDescription>Negative count: {negativeCount}</FieldDescription>
          </Field>
          <Field className="gap-1.5">
            <FieldLabel>Positive keywords (comma or new line)</FieldLabel>
            <Textarea
              value={positiveKeywordsText}
              onChange={(e) => setPositiveKeywordsText(e.target.value)}
              placeholder={"remote\nvisa support, full-time"}
              rows={8}
              className="min-h-32 text-sm"
            />
            <FieldDescription>Positive count: {positiveCount}</FieldDescription>
          </Field>
          <div className="flex items-center gap-3">
            <Button type="button" size="sm" onClick={saveKeywords} disabled={saving}>
              {saving ? "Saving..." : "Save keywords"}
            </Button>
            <span className="text-xs text-muted-foreground">Status: {status}</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
