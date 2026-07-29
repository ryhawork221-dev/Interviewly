// ChatGPT page automation. Runs only inside chatgpt.com / chat.openai.com tabs.

const SELECTORS = {
  input: [
    "div#prompt-textarea.ProseMirror",
    "#prompt-textarea[contenteditable='true']",
    ".ProseMirror[contenteditable='true'][role='textbox']",
    "[contenteditable='true'][role='textbox'][aria-label*='ChatGPT']",
    "textarea#prompt-textarea",
    "textarea[data-id='root']",
    "[contenteditable='true'][data-placeholder]",
    "p[data-placeholder='Ask anything']",
  ],
  sendBtn: [
    "#composer-submit-button",
    "button[data-testid='send-button']",
    "button.composer-submit-btn",
    "button[aria-label='Send prompt']",
    "button[aria-label='Send message']",
  ],
  stopBtn: [
    "button[data-testid='stop-button']",
    "button[aria-label='Stop streaming']",
    "button[aria-label='Stop generating']",
  ],
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getFirstElement<T extends Element>(selectors: string[]): T | null {
  for (const selector of selectors) {
    const el = document.querySelector(selector);
    if (el) return el as T;
  }
  return null;
}

function isVisiblePromptInput(el: HTMLElement): boolean {
  if (el instanceof HTMLTextAreaElement && el.classList.contains("wcDTda_fallbackTextarea")) {
    return false;
  }
  const style = getComputedStyle(el);
  return style.display !== "none" && style.visibility !== "hidden";
}

function getPromptInput(): HTMLElement | null {
  for (const selector of SELECTORS.input) {
    const el = document.querySelector(selector);
    if (el instanceof HTMLElement && isVisiblePromptInput(el)) return el;
  }
  return null;
}

function isSubmitEnabled(btn: HTMLButtonElement): boolean {
  if (btn.disabled) return false;
  if (btn.getAttribute("aria-disabled") === "true") return false;
  return true;
}

export function isChatGptPage(): boolean {
  return (
    /(^|\.)chatgpt\.com$/i.test(location.hostname) ||
    /(^|\.)chat\.openai\.com$/i.test(location.hostname)
  );
}

/** True when the main chat composer is present (not a nested chatgpt.com frame). */
export function isChatGptComposerReady(): boolean {
  return isChatGptPage() && Boolean(getPromptInput());
}

/** True when this chat already has at least one message (skip re-seed if still alive). */
export function hasChatGptConversation(): boolean {
  if (
    document.querySelectorAll('[data-message-author-role="assistant"]').length > 0 ||
    document.querySelectorAll('[data-message-author-role="user"]').length > 0
  ) {
    return true;
  }
  return document.querySelectorAll("article").length > 0;
}

async function waitUntil(
  condition: () => boolean,
  { timeoutMs = 60000, intervalMs = 250 }: { timeoutMs?: number; intervalMs?: number } = {}
): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (condition()) return true;
    await sleep(intervalMs);
  }
  return false;
}

function dispatchInputEvents(el: HTMLElement): void {
  el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function getContentEditableRoot(el: HTMLElement): HTMLElement | null {
  if (el instanceof HTMLTextAreaElement) return null;
  const root = el.closest<HTMLElement>("[contenteditable='true']");
  if (root) return root;
  return el.isContentEditable ? el : null;
}

function clearContentEditable(root: HTMLElement): void {
  root.focus();
  document.execCommand("selectAll", false);
  document.execCommand("delete", false);
}

function pastePlainText(target: HTMLElement, text: string): boolean {
  try {
    const dataTransfer = new DataTransfer();
    dataTransfer.setData("text/plain", text);
    return target.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: dataTransfer,
      })
    );
  } catch {
    return false;
  }
}

/** ChatGPT uses a ProseMirror contenteditable; plain textContent collapses newlines. */
function setContentEditablePrompt(root: HTMLElement, prompt: string): void {
  clearContentEditable(root);

  if (document.execCommand("insertText", false, prompt)) {
    dispatchInputEvents(root);
    return;
  }

  clearContentEditable(root);
  if (pastePlainText(root, prompt)) {
    dispatchInputEvents(root);
    return;
  }

  clearContentEditable(root);
  root.innerHTML = prompt
    .split("\n")
    .map((line) => `<p>${line ? escapeHtml(line) : "<br>"}</p>`)
    .join("");
  dispatchInputEvents(root);
}

function setPromptValue(prompt: string): boolean {
  const inputEl = getPromptInput();
  if (!inputEl) return false;

  if (inputEl instanceof HTMLTextAreaElement) {
    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      "value"
    )?.set;
    nativeInputValueSetter?.call(inputEl, prompt);
    inputEl.focus();
    dispatchInputEvents(inputEl);
    return true;
  }

  const editableRoot = getContentEditableRoot(inputEl);
  if (editableRoot) {
    setContentEditablePrompt(editableRoot, prompt);
    return (editableRoot.textContent ?? "").trim().length > 0;
  }

  inputEl.textContent = prompt;
  inputEl.focus();
  dispatchInputEvents(inputEl);
  return true;
}

function clickSendPrompt(): boolean {
  const btn = getFirstElement<HTMLButtonElement>(SELECTORS.sendBtn);
  if (!btn || !isSubmitEnabled(btn)) return false;
  btn.click();
  return true;
}

function isSendButtonAvailable(): boolean {
  const btn = getFirstElement<HTMLButtonElement>(SELECTORS.sendBtn);
  return Boolean(btn && isSubmitEnabled(btn));
}

async function waitForSendButton({
  timeoutMs = 15000,
  minDelayMs = 1200,
}: { timeoutMs?: number; minDelayMs?: number } = {}): Promise<boolean> {
  if (minDelayMs > 0) {
    await sleep(minDelayMs);
  }
  return waitUntil(() => isSendButtonAvailable(), { timeoutMs, intervalMs: 200 });
}

function isStreaming(): boolean {
  const stopBtn = getFirstElement<HTMLButtonElement>(SELECTORS.stopBtn);
  return Boolean(stopBtn && !stopBtn.disabled);
}

function getLastArticleCode(): string {
  const articles = document.querySelectorAll("article").length
    ? document.querySelectorAll("article")
    : document.querySelectorAll("section");
  const lastArticle = articles[articles.length - 1];
  if (!lastArticle) return "";

  const codeBlocks = lastArticle.querySelectorAll("code");
  const lastCodeBlock =
    codeBlocks.length === 0
      ? lastArticle.querySelector("#code-block-viewer")
      : codeBlocks[codeBlocks.length - 1];

  return (lastCodeBlock?.textContent ?? "").trim();
}

/** Plain-text of the most recent assistant message (SINGLE QUESTION MODE output). */
function getLastAssistantText(): string {
  const messages = document.querySelectorAll('[data-message-author-role="assistant"]');
  const last = messages[messages.length - 1] as HTMLElement | undefined;
  if (last) return (last.innerText ?? "").trim();

  const articles = document.querySelectorAll("article").length
    ? document.querySelectorAll("article")
    : document.querySelectorAll("section");
  const lastArticle = articles[articles.length - 1] as HTMLElement | undefined;
  return (lastArticle?.innerText ?? "").trim();
}

export async function createNewChat(
  initialPrompt?: string,
  timeoutMs = 60000,
  delayMsAfterCreate = 1500
): Promise<void> {
  document.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "O",
      code: "KeyO",
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
    })
  );

  await sleep(delayMsAfterCreate);
  await waitUntil(() => Boolean(getPromptInput()), { timeoutMs, intervalMs: 250 });

  if (initialPrompt?.trim()) {
    const promptSet = setPromptValue(initialPrompt.trim());
    if (!promptSet) throw new Error("Cannot find prompt input to send initial prompt.");

    const sendReady = await waitForSendButton({
      timeoutMs: Math.min(timeoutMs, 15000),
      minDelayMs: 1500,
    });
    if (!sendReady) throw new Error("Send button did not become available for initial prompt.");

    const sent = clickSendPrompt();
    if (!sent) throw new Error("Cannot find send button for initial prompt.");

    await waitUntil(() => isStreaming(), { timeoutMs: Math.min(timeoutMs, 10000), intervalMs: 250 });
    await waitUntil(() => !isStreaming(), { timeoutMs, intervalMs: 350 });
  }
}

export async function submitPromptAndGetResult(
  prompt: string,
  timeoutMs = 180000,
  delayMsBeforePoll = 2000,
  delayMsAfterDone = 1200
): Promise<{ code: string; text: string }> {
  const hasInput = await waitUntil(() => Boolean(getPromptInput()), {
    timeoutMs,
    intervalMs: 250,
  });
  if (!hasInput) throw new Error("Prompt input not found.");

  const promptSet = setPromptValue(prompt);
  if (!promptSet) throw new Error("Unable to set prompt text.");

  const sendReady = await waitForSendButton({
    timeoutMs: Math.min(timeoutMs, 20000),
    minDelayMs: 1200,
  });
  if (!sendReady) throw new Error("Send button not available after setting prompt.");

  const sent = clickSendPrompt();
  if (!sent) throw new Error("Send button not available.");

  await sleep(delayMsBeforePoll);
  await waitUntil(() => isStreaming(), { timeoutMs: Math.min(timeoutMs, 10000), intervalMs: 250 });
  const finished = await waitUntil(() => !isStreaming(), { timeoutMs, intervalMs: 400 });
  if (!finished) throw new Error("Timed out waiting for response to finish.");

  await sleep(delayMsAfterDone);
  return { code: getLastArticleCode(), text: getLastAssistantText() };
}
