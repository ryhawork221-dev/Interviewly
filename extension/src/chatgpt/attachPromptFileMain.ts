/**
 * Attach a text prompt as a file to ChatGPT's composer from the page (MAIN) world.
 * Isolated-world DataTransfer assignment often never reaches React's onChange.
 * Long prompts may become a file chip or a literal paste span in ProseMirror — both are OK.
 */
export async function execAttachPromptFile(
  tabId: number,
  frameId: number,
  text: string,
  fileName: string
): Promise<{ ok: boolean; method?: string }> {
  const results = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId] },
    world: "MAIN",
    func: (prompt: string, name: string) => {
      const pickForm = (): HTMLFormElement | null => {
        const forms = [
          ...document.querySelectorAll<HTMLFormElement>(
            "form[data-chatgpt-composer], form[data-thread-find-composer], form[data-type='unified-composer']"
          ),
        ];
        let best: HTMLFormElement | null = null;
        let bestScore = -1;
        for (const f of forms) {
          const placement = f.getAttribute("data-composer-placement") ?? "";
          const editor = f.querySelector(".ProseMirror[contenteditable='true']");
          const rect = f.getBoundingClientRect();
          const visible = rect.width > 0 && rect.height > 0;
          let score = visible ? 10 : 0;
          if (placement === "thread") score += 3;
          else if (placement === "home") score -= 1;
          const textLen = (editor?.textContent ?? "").replace(/\s+/g, "").length;
          if (textLen > 0) score += 2;
          if (score > bestScore) {
            bestScore = score;
            best = f;
          }
        }
        return (
          best ??
          (document.querySelector("[data-composer-body]")?.closest("form") as HTMLFormElement | null) ??
          (document
            .querySelector(".ProseMirror[contenteditable='true']")
            ?.closest("form") as HTMLFormElement | null)
        );
      };

      const form = pickForm();
      const root: ParentNode = form ?? document;

      const alreadyAttached = () =>
        [...root.querySelectorAll<HTMLElement>(
          '[data-composer-attachments] [class*="composer-attachment"], [role="group"], [class*="file-tile"], [data-testid*="file"], button[name="expand-file-tile"]'
        )].some((node) => {
          if (node.getAttribute("name") === "expand-file-tile") return true;
          const label = `${node.getAttribute("aria-label") ?? ""} ${node.innerText ?? ""}`;
          return (
            /\.txt\b/i.test(label) ||
            /pasted text/i.test(label) ||
            /document/i.test(label)
          );
        }) ||
        [...root.querySelectorAll("button")].some((btn) =>
          /remove pasted text|remove prompt|remove file|remove attachment/i.test(
            btn.getAttribute("aria-label") ?? ""
          )
        );

      const editor =
        form?.querySelector<HTMLElement>(".ProseMirror[contenteditable='true']") ??
        document.querySelector<HTMLElement>("[data-composer-body] .ProseMirror[contenteditable='true']") ??
        document.querySelector<HTMLElement>(".ProseMirror[contenteditable='true']");

      const landedInEditor = (): boolean => {
        if (!editor) return false;
        if (editor.querySelector("[data-prompt-literal-paste]")) {
          const span = editor.querySelector("[data-prompt-literal-paste]");
          const text = (span?.textContent ?? "").replace(/\s+/g, " ").trim();
          const head = prompt.replace(/\s+/g, " ").trim().slice(0, 20);
          if (head ? text.includes(head) : text.length > 0) return true;
        }
        const current = (editor.innerText ?? editor.textContent ?? "")
          .replace(/\u00a0/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        const head = prompt.replace(/\s+/g, " ").trim().slice(0, 20);
        return head ? current.includes(head) : current.length > 0;
      };

      if (alreadyAttached() || landedInEditor()) return { ok: true, method: "already" };

      const file = new File([prompt], name, { type: "text/plain" });

      const focusEditor = () => {
        if (!editor) return;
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
        if (!editor) return null;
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

      focusEditor();
      const view = findView();
      if (view?.state && view.dispatch) {
        try {
          view.focus?.();
          const size = view.state.doc.content.size;
          const from = size > 1 ? 1 : 0;
          const to = Math.max(from, size > 1 ? size - 1 : size);
          view.dispatch(view.state.tr.insertText(prompt, from, to));
          if (landedInEditor() || alreadyAttached()) return { ok: true, method: "pm-insert" };
        } catch {
          /* execCommand / paste below */
        }
      }

      focusEditor();
      document.execCommand("insertText", false, prompt);
      if (landedInEditor() || alreadyAttached()) return { ok: true, method: "execCommand" };

      focusEditor();
      try {
        const dataTransfer = new DataTransfer();
        dataTransfer.setData("text/plain", prompt);
        editor?.dispatchEvent(
          new ClipboardEvent("paste", {
            bubbles: true,
            cancelable: true,
            clipboardData: dataTransfer,
          })
        );
        if (landedInEditor() || alreadyAttached()) return { ok: true, method: "paste" };
      } catch {
        /* file input below */
      }

      const acceptOk = (input: HTMLInputElement) => {
        if (input.disabled) return false;
        const accept = (input.accept ?? "").toLowerCase();
        if (!accept) return true;
        if (accept.includes("*") || accept.includes("text") || accept.includes(".txt")) return true;
        if (accept.includes("image/") && !accept.includes(".pdf") && !accept.includes("text")) {
          return false;
        }
        return true;
      };

      const setFiles = (input: HTMLInputElement): boolean => {
        const dt = new DataTransfer();
        dt.items.add(file);
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "files")?.set;
        try {
          setter?.call(input, dt.files);
        } catch {
          /* ignore */
        }
        if (!input.files?.length) {
          try {
            input.files = dt.files;
          } catch {
            return false;
          }
        }
        return (input.files?.length ?? 0) > 0;
      };

      const callReactOnChange = (input: HTMLInputElement): boolean => {
        const key = Object.keys(input).find((k) => k.startsWith("__reactProps$"));
        if (!key) return false;
        const props = (input as unknown as Record<string, { onChange?: (e: unknown) => void }>)[key];
        if (typeof props?.onChange !== "function") return false;
        try {
          props.onChange({
            target: input,
            currentTarget: input,
            bubbles: true,
            type: "change",
            nativeEvent: new Event("change", { bubbles: true }),
          });
          return true;
        } catch {
          return false;
        }
      };

      const dropOnto = (target: Element): boolean => {
        const dt = new DataTransfer();
        dt.items.add(file);
        for (const type of ["dragenter", "dragover", "drop"] as const) {
          let event: Event;
          try {
            event = new DragEvent(type, {
              bubbles: true,
              cancelable: true,
              dataTransfer: dt,
            });
          } catch {
            event = new Event(type, { bubbles: true, cancelable: true });
            try {
              Object.defineProperty(event, "dataTransfer", { value: dt });
            } catch {
              return false;
            }
          }
          target.dispatchEvent(event);
        }
        return true;
      };

      const inputs = [
        ...root.querySelectorAll<HTMLInputElement>('input[type="file"]'),
        ...document.querySelectorAll<HTMLInputElement>('input[type="file"]'),
      ].filter((input, index, all) => all.indexOf(input) === index && acceptOk(input));

      const unrestricted = inputs.filter((input) => !(input.accept ?? "").trim());
      const ordered = [...unrestricted, ...inputs.filter((input) => !unrestricted.includes(input))];
      for (let i = ordered.length - 1; i >= 0; i--) {
        const input = ordered[i]!;
        if (!setFiles(input)) continue;
        if (callReactOnChange(input)) return { ok: true, method: "react-onchange" };
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        if (alreadyAttached()) return { ok: true, method: "input-change" };
      }

      if (form && dropOnto(form) && alreadyAttached()) {
        return { ok: true, method: "drop" };
      }

      if (landedInEditor()) return { ok: true, method: "editor-text" };

      return { ok: false };
    },
    args: [text, fileName],
  });
  const result = results?.[0]?.result as { ok?: boolean; method?: string } | undefined;
  return { ok: Boolean(result?.ok), method: result?.method };
}
