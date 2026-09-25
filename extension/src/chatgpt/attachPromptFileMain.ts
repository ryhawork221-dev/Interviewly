/**
 * Attach a text prompt as a file to ChatGPT's composer from the page (MAIN) world.
 * Isolated-world DataTransfer assignment often never reaches React's onChange —
 * we open no UI ourselves; the caller should click the plus button first.
 * Tries: React onChange → native change → drop onto the composer.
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
      const form =
        document.querySelector("form[data-chatgpt-composer]") ??
        document.querySelector("form[data-thread-find-composer]") ??
        document.querySelector("form[data-type='unified-composer']") ??
        document.querySelector("[data-composer-body]")?.closest("form") ??
        document.querySelector(".ProseMirror[contenteditable='true']")?.closest("form") ??
        null;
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
      if (alreadyAttached()) return { ok: true, method: "already" };

      const file = new File([prompt], name, { type: "text/plain" });

      const acceptOk = (input: HTMLInputElement) => {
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

      // Prefer drop — ChatGPT's composer is a drop target and does not need a wired file input.
      const dropTargets: Element[] = [];
      const composerBody = document.querySelector("[data-composer-body]");
      const promptEl =
        document.querySelector("form[data-chatgpt-composer] .ProseMirror[contenteditable='true']") ??
        document.querySelector("#prompt-textarea") ??
        document.querySelector(".ProseMirror[contenteditable='true']");
      if (composerBody) dropTargets.push(composerBody);
      if (promptEl && promptEl !== composerBody) dropTargets.push(promptEl);
      if (form && !dropTargets.includes(form)) dropTargets.push(form);
      for (const target of dropTargets) {
        if (dropOnto(target)) {
          if (alreadyAttached()) return { ok: true, method: "drop" };
          // Drop may be async — still report attempted so caller waits for chip.
          return { ok: true, method: "drop" };
        }
      }

      // Search form + document for file inputs (menu portals may live outside the form).
      const inputs = [
        ...root.querySelectorAll<HTMLInputElement>('input[type="file"]'),
        ...document.querySelectorAll<HTMLInputElement>('input[type="file"]'),
      ].filter((input, index, all) => all.indexOf(input) === index && acceptOk(input));

      for (let i = inputs.length - 1; i >= 0; i--) {
        const input = inputs[i]!;
        if (!setFiles(input)) continue;
        if (callReactOnChange(input)) return { ok: true, method: "react-onchange" };
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        return { ok: true, method: "input-change" };
      }

      return { ok: false };
    },
    args: [text, fileName],
  });
  const result = results?.[0]?.result as { ok?: boolean; method?: string } | undefined;
  return { ok: Boolean(result?.ok), method: result?.method };
}
