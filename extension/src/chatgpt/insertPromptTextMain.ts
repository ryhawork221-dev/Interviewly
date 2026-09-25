/**
 * Insert prompt text into ChatGPT's ProseMirror composer from the page (MAIN) world.
 * Isolated-world paste/input events do not reach ProseMirror: clipboardData and
 * InputEvent.data are not visible across worlds, so the editor stays empty.
 */
export async function execInsertPromptText(
  tabId: number,
  frameId: number,
  text: string
): Promise<{ ok: boolean; method?: string }> {
  const results = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId] },
    world: "MAIN",
    func: (prompt: string) => {
      const editor =
        document.querySelector<HTMLElement>(
          "form[data-chatgpt-composer] .ProseMirror[contenteditable='true']"
        ) ??
        document.querySelector<HTMLElement>(
          "form[data-thread-find-composer] .ProseMirror[contenteditable='true']"
        ) ??
        document.querySelector<HTMLElement>("[data-composer-body] .ProseMirror[contenteditable='true']") ??
        document.querySelector<HTMLElement>(".ProseMirror[contenteditable='true']");
      if (!editor) return { ok: false as const };

      const landed = () => {
        const current = (editor.innerText ?? editor.textContent ?? "")
          .replace(/\u00a0/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        const head = prompt.replace(/\s+/g, " ").trim().slice(0, 20);
        return head ? current.includes(head) : current.length > 0;
      };

      const focus = () => {
        editor.focus();
        const selection = window.getSelection();
        if (!selection) return;
        const paragraph = editor.querySelector("p") ?? editor;
        const range = document.createRange();
        range.selectNodeContents(paragraph);
        range.collapse(false);
        selection.removeAllRanges();
        selection.addRange(range);
      };

      type View = {
        focus?: () => void;
        dispatch?: (tr: unknown) => void;
        state?: {
          doc: { content: { size: number } };
          tr: { insertText: (text: string, from?: number, to?: number) => unknown };
        };
      };

      const viewOf = (node: Node): View | null => {
        const view = (node as Node & { pmViewDesc?: { view?: View } }).pmViewDesc?.view;
        return view?.state?.tr && typeof view.dispatch === "function" ? view : null;
      };

      const findView = (): View | null => {
        const walk = (node: Node): View | null => {
          const direct = viewOf(node);
          if (direct) return direct;
          if (!(node instanceof Element)) return null;
          for (const child of node.childNodes) {
            const found = walk(child);
            if (found) return found;
          }
          return null;
        };
        const inEditor = walk(editor);
        if (inEditor) return inEditor;
        let parent = editor.parentNode;
        while (parent) {
          const view = viewOf(parent);
          if (view) return view;
          parent = parent.parentNode;
        }
        return null;
      };

      focus();
      const view = findView();
      if (view?.state && view.dispatch) {
        try {
          view.focus?.();
          const size = view.state.doc.content.size;
          const from = size > 1 ? 1 : 0;
          const to = Math.max(from, size > 1 ? size - 1 : size);
          view.dispatch(view.state.tr.insertText(prompt, from, to));
          if (landed()) return { ok: true as const, method: "pm-view" };
        } catch {
          /* one execCommand below */
        }
      }

      focus();
      document.execCommand("insertText", false, prompt);
      if (landed()) return { ok: true as const, method: "execCommand" };
      return { ok: false as const };
    },
    args: [text],
  });
  const result = results?.[0]?.result as { ok?: boolean; method?: string } | undefined;
  return { ok: Boolean(result?.ok), method: result?.method };
}

/** Remove typed composer text after a file attach so the prompt is not sent twice. */
export async function execClearPromptText(tabId: number, frameId: number): Promise<void> {
  await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId] },
    world: "MAIN",
    func: () => {
      const editor =
        document.querySelector<HTMLElement>(
          "form[data-chatgpt-composer] .ProseMirror[contenteditable='true']"
        ) ?? document.querySelector<HTMLElement>(".ProseMirror[contenteditable='true']");
      if (!editor) return;

      type View = {
        dispatch?: (tr: unknown) => void;
        state?: {
          doc: { content: { size: number } };
          tr: { delete: (from: number, to: number) => unknown };
        };
      };

      const viewOf = (node: Node): View | null => {
        const view = (node as Node & { pmViewDesc?: { view?: View } }).pmViewDesc?.view;
        return view?.state?.tr && typeof view.dispatch === "function" ? view : null;
      };

      let view = viewOf(editor);
      if (!view && editor instanceof Element) {
        for (const child of editor.querySelectorAll("*")) {
          view = viewOf(child);
          if (view) break;
        }
      }
      if (view?.state && view.dispatch) {
        const size = view.state.doc.content.size;
        if (size > 2) {
          try {
            view.dispatch(view.state.tr.delete(1, size - 1));
            return;
          } catch {
            /* select-all fallback */
          }
        }
      }

      editor.focus();
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(editor);
      selection?.removeAllRanges();
      selection?.addRange(range);
      document.execCommand("selectAll", false);
      document.execCommand("delete", false);
    },
  });
}
