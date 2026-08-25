/**
 * ChatGPT's React file-input onChange lives in the page world. Isolated-world
 * DataTransfer assignment often does not start an upload, so we set the file
 * from MAIN via executeScript.
 */
export async function execAttachPromptFile(
  tabId: number,
  frameId: number,
  text: string,
  fileName: string
): Promise<boolean> {
  const results = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId] },
    world: "MAIN",
    func: (prompt: string, name: string) => {
      const file = new File([prompt], name, { type: "text/plain" });
      const form =
        document.querySelector("form[data-type='unified-composer']") ??
        document.querySelector("form");
      const root: ParentNode = form ?? document;

      const acceptOk = (input: HTMLInputElement) => {
        const accept = (input.accept ?? "").toLowerCase();
        if (!accept) return true;
        if (accept.includes("*") || accept.includes("text") || accept.includes(".txt")) return true;
        if (accept.includes("image/") && !accept.includes(".pdf") && !accept.includes("text")) {
          return false;
        }
        return true;
      };

      const inputs = [...root.querySelectorAll<HTMLInputElement>('input[type="file"]')];
      const targets = inputs.filter(acceptOk);
      const list = targets.length > 0 ? targets : inputs;

      const assign = (input: HTMLInputElement) => {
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
            /* ignore */
          }
        }
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        return (input.files?.length ?? 0) > 0;
      };

      for (const input of list) {
        if (assign(input)) return true;
      }
      return false;
    },
    args: [text, fileName],
  });
  return Boolean(results?.[0]?.result);
}
