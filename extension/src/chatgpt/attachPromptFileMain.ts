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
      const form =
        document.querySelector("form[data-type='unified-composer']") ??
        document.querySelector("form");
      const root: ParentNode = form ?? document;
      const already = [...root.querySelectorAll<HTMLElement>(
        '[role="group"], [class*="file-tile"], [data-testid*="file"], button[name="expand-file-tile"]'
      )].some((node) => {
        const label = `${node.getAttribute("aria-label") ?? ""} ${node.innerText ?? ""}`.toLowerCase();
        return (
          node.getAttribute("name") === "expand-file-tile" ||
          /prompt(?:\([^)]*\))?\.txt/i.test(label)
        );
      });
      if (already) return true;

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

      const inputs = [...root.querySelectorAll<HTMLInputElement>('input[type="file"]')];
      const targets = inputs.filter(acceptOk);
      const list = targets.length > 0 ? targets : inputs;
      const input = list[list.length - 1];
      if (!input) return false;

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
      input.dispatchEvent(new Event("change", { bubbles: true }));
      return (input.files?.length ?? 0) > 0;
    },
    args: [text, fileName],
  });
  return Boolean(results?.[0]?.result);
}
