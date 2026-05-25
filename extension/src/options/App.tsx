import { useEffect, useMemo, useState } from "react";

type RelayRole = "apply" | "chatgpt";

export default function App() {
  const [negativeKeywordsText, setNegativeKeywordsText] = useState("");
  const [positiveKeywordsText, setPositiveKeywordsText] = useState("");
  const [relayRole, setRelayRole] = useState<RelayRole>("apply");
  const [status, setStatus] = useState("Loading...");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    chrome.storage.local.get(
      ["highlightNegativeKeywords", "highlightPositiveKeywords", "extensionRelayRole"],
      (data) => {
        const negativeValue =
          typeof data.highlightNegativeKeywords === "string" ? data.highlightNegativeKeywords : "";
        const positiveValue =
          typeof data.highlightPositiveKeywords === "string" ? data.highlightPositiveKeywords : "";
        setNegativeKeywordsText(negativeValue);
        setPositiveKeywordsText(positiveValue);
        if (data.extensionRelayRole === "chatgpt" || data.extensionRelayRole === "apply") {
          setRelayRole(data.extensionRelayRole);
        }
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
        extensionRelayRole: relayRole,
      });
      setStatus("Saved");
    } catch {
      setStatus("Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: "680px", margin: "12px auto" }}>
      <h2 style={{ margin: "0 0 8px", fontSize: "18px" }}>Keyword Options</h2>
      <p style={{ margin: "0 0 10px", fontSize: "12px", color: "#52525b" }}>
        Define keywords for the side panel highlight action.
      </p>
      <label>Negative keywords (comma or new line)</label>
      <textarea
        value={negativeKeywordsText}
        onChange={(e) => setNegativeKeywordsText(e.target.value)}
        placeholder={"no sponsorship\non-site only, unpaid"}
        rows={8}
      />
      <p style={{ margin: "6px 0 10px", fontSize: "12px", color: "#52525b" }}>Negative count: {negativeCount}</p>
      <label>Positive keywords (comma or new line)</label>
      <textarea
        value={positiveKeywordsText}
        onChange={(e) => setPositiveKeywordsText(e.target.value)}
        placeholder={"remote\nvisa support, full-time"}
        rows={8}
      />
      <p style={{ margin: "6px 0", fontSize: "12px", color: "#52525b" }}>Positive count: {positiveCount}</p>
      <label>Extension role (for two Chrome profiles)</label>
      <select value={relayRole} onChange={(e) => setRelayRole(e.target.value as RelayRole)} style={{ marginBottom: "10px" }}>
        <option value="apply">Apply profile — send questions from side panel</option>
        <option value="chatgpt">ChatGPT profile — auto-submit relayed prompts</option>
      </select>
      <p style={{ margin: "0 0 10px", fontSize: "11px", color: "#71717a" }}>
        Install the extension in both Chrome profiles. In the ChatGPT profile, open the side panel and click{" "}
        <strong>Listen</strong> before sending questions from the apply profile.
      </p>
      <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
        <button type="button" className="btn-primary" onClick={saveKeywords} disabled={saving}>
          {saving ? "Saving..." : "Save keywords"}
        </button>
        <span style={{ fontSize: "12px", color: "#52525b" }}>Status: {status}</span>
      </div>
    </div>
  );
}
