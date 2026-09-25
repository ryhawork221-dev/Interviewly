/**
 * ChatGPT CodeMirror virtualizes large JSON (`.cm-gap`); visible `.cm-line`
 * nodes are only a viewport slice. `cmView` lives in the page JS world, not
 * the isolated content-script world, so we read the full doc via MAIN-world
 * executeScript.
 */
export async function execReadAssistantCode(tabId: number, frameId: number): Promise<string> {
  const results = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId] },
    world: "MAIN",
    func: async () => {
      const zwsp = /[\u200B-\u200D\uFEFF]/g;
      const clean = (value: string) => value.replace(zwsp, "").trim();

      const markdown = document.querySelectorAll(
        '[data-markdown-text-style="assistant-message"]'
      );
      const legacy = document.querySelectorAll('[data-message-author-role="assistant"]');
      const turns = [...document.querySelectorAll("[data-turn-key]")].filter((turn) =>
        turn.querySelector('[data-conversation-role="assistant"]')
      );
      const assistants = markdown.length ? markdown : legacy.length ? legacy : turns;
      const root = assistants[assistants.length - 1];
      if (!root) return "";

      const codes = root.querySelectorAll("code");
      for (let i = codes.length - 1; i >= 0; i--) {
        const text = clean(codes[i]?.textContent ?? "");
        if (text && !/^(json|javascript|typescript|ts|js|text|txt|code)$/i.test(text)) {
          return text;
        }
      }

      const readCm = (start: Element | null): string => {
        let node: (Element & {
          cmView?: { view?: { state?: { doc?: { toString: () => string } } } };
        }) | null = start;
        for (let i = 0; i < 10 && node; i++) {
          const raw = node.cmView?.view?.state?.doc?.toString?.();
          if (raw) {
            const text = clean(raw);
            if (text) return text;
          }
          node = node.parentElement;
        }
        return "";
      };

      let best = "";
      const editors = root.querySelectorAll(".cm-content, .cm-editor");
      for (let i = editors.length - 1; i >= 0; i--) {
        const text = readCm(editors[i]!);
        if (text.length > best.length) best = text;
      }
      if (best) return best;

      const copyBtn = root.querySelector<HTMLButtonElement>('button[aria-label="Copy"]');
      if (!copyBtn) return "";

      let copied = "";
      const onCopy = (event: ClipboardEvent) => {
        const data = event.clipboardData?.getData("text/plain");
        if (data) copied = data;
      };
      document.addEventListener("copy", onCopy, true);

      const clipboard = navigator.clipboard;
      const origWriteText = clipboard?.writeText?.bind(clipboard);
      const origWrite = clipboard?.write?.bind(clipboard);
      if (clipboard && origWriteText) {
        clipboard.writeText = async (value: string) => {
          copied = String(value ?? "");
          return origWriteText(value);
        };
      }
      if (clipboard && origWrite) {
        clipboard.write = async (items) => {
          try {
            for (const item of items) {
              if (item.types.includes("text/plain")) {
                copied = await (await item.getType("text/plain")).text();
              }
            }
          } catch {
            /* ignore */
          }
          return origWrite(items);
        };
      }

      try {
        copyBtn.click();
        await new Promise((resolve) => setTimeout(resolve, 250));
      } finally {
        document.removeEventListener("copy", onCopy, true);
        if (clipboard && origWriteText) clipboard.writeText = origWriteText;
        if (clipboard && origWrite) clipboard.write = origWrite;
      }
      return clean(copied);
    },
  });
  return String(results?.[0]?.result ?? "").trim();
}
