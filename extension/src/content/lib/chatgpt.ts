// ChatGPT page automation. Runs only inside chatgpt.com / chat.openai.com tabs.

const SELECTORS = {
  input: [
    "div#prompt-textarea.ProseMirror",
    "#prompt-textarea[contenteditable='true']",
    "#prompt-textarea[contenteditable='plaintext-only']",
    "#prompt-textarea",
    "div.ProseMirror[contenteditable='true']",
    ".ProseMirror[contenteditable='true'][role='textbox']",
    "[contenteditable='true'][role='textbox']",
    "[contenteditable='plaintext-only'][role='textbox']",
    "textarea#prompt-textarea",
    "textarea[data-id='root']",
    "[contenteditable='true'][data-placeholder]",
    "[contenteditable='plaintext-only'][data-placeholder]",
    "p[data-placeholder='Ask anything']",
    "p[data-placeholder='Work on anything.']",
    "p[data-placeholder='Work on anything']",
    "p[data-placeholder]",
    "[data-placeholder]",
  ],
  sendBtn: [
    "#composer-submit-button",
    "button[data-testid='send-button']",
    "button[data-testid='composer-send-button']",
    "button.composer-submit-btn",
    "button[aria-label='Send prompt']",
    "button[aria-label='Send message']",
    "button[aria-label='Send']",
  ],
  stopBtn: [
    "button[data-testid='stop-button']",
    "button[aria-label='Stop streaming']",
    "button[aria-label='Stop generating']",
    "button[aria-label='Stop']",
  ],
};

const MARKER_KEY = "__interviewlyFrameId";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function logChatGpt(stage: string, extra?: Record<string, unknown>): void {
  console.log(`[chatgpt] ${stage}`, { t: Date.now(), ...extra });
}

function getLogicalFrameId(): string {
  return String((window as unknown as Record<string, unknown>)[MARKER_KEY] || window.name || "");
}

function isVisible(el: HTMLElement): boolean {
  const style = getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function getFirstElement<T extends Element>(selectors: string[]): T | null {
  for (const selector of selectors) {
    const el = document.querySelector(selector);
    if (el instanceof HTMLElement && isVisible(el)) return el as unknown as T;
  }
  return null;
}

function isVisiblePromptInput(el: HTMLElement): boolean {
  if (el instanceof HTMLTextAreaElement && el.classList.contains("wcDTda_fallbackTextarea")) {
    return false;
  }
  return isVisible(el);
}

function isEditable(el: HTMLElement): boolean {
  if (el instanceof HTMLTextAreaElement) return true;
  const value = el.getAttribute("contenteditable");
  return el.isContentEditable || value === "true" || value === "plaintext-only";
}

function resolveEditable(el: HTMLElement): HTMLElement | null {
  if (isEditable(el) && isVisiblePromptInput(el)) return el;
  const root = el.closest<HTMLElement>(
    "[contenteditable='true'], [contenteditable='plaintext-only'], #prompt-textarea, .ProseMirror"
  );
  if (root && isVisiblePromptInput(root)) return root;
  return isVisiblePromptInput(el) ? el : null;
}

function getPromptInput(): HTMLElement | null {
  for (const selector of SELECTORS.input) {
    const el = document.querySelector(selector);
    if (!(el instanceof HTMLElement) || !isVisiblePromptInput(el)) continue;
    const resolved = resolveEditable(el);
    if (resolved) return resolved;
  }
  const form =
    document.querySelector("form[data-type='unified-composer']") ??
    document.querySelector("form");
  const fromForm = form?.querySelector<HTMLElement>(
    "[contenteditable='true'], [contenteditable='plaintext-only'], textarea"
  );
  if (fromForm && isVisiblePromptInput(fromForm)) return resolveEditable(fromForm) ?? fromForm;
  return null;
}

function getComposerHost(): HTMLElement | null {
  return (
    getPromptInput() ??
    document.querySelector<HTMLElement>("#prompt-textarea") ??
    document.querySelector<HTMLElement>("[data-placeholder]") ??
    document.querySelector<HTMLElement>(".ProseMirror")
  );
}

export type ComposerSnapshot = {
  hasFocus: boolean;
  isIframe: boolean;
  activeTag: string;
  promptFound: boolean;
  contentEditables: number;
  placeholders: string[];
  sendFound: boolean;
  sendEnabled: boolean;
  promptChars: number;
  pastedFile: boolean;
  uploading: boolean;
};

function getComposerForm(): HTMLElement | null {
  return document.querySelector('form[data-type="unified-composer"]');
}

function hasPastedFileAttachment(): boolean {
  const form = getComposerForm();
  if (!form) return false;
  if (form.querySelector('button[name="expand-file-tile"]')) return true;
  if (form.querySelector(".cursor-wait")) return true;
  const tiles = form.querySelectorAll<HTMLElement>('[role="group"]');
  for (const tile of tiles) {
    const label = `${tile.getAttribute("aria-label") ?? ""} ${tile.innerText ?? ""}`.toLowerCase();
    if (
      label.includes("pasted text") ||
      label.includes("too long to show") ||
      label.includes("show in text field") ||
      tile.className.includes("file-tile")
    ) {
      return true;
    }
  }
  return false;
}

function isPastedFileUploading(): boolean {
  const form = getComposerForm();
  if (!form) return false;
  if (form.querySelector(".cursor-wait")) return true;
  if (!hasPastedFileAttachment()) return false;
  const send = getFirstElement<HTMLButtonElement>(SELECTORS.sendBtn);
  return Boolean(send && !isSubmitEnabled(send));
}

export function getComposerSnapshot(): ComposerSnapshot {
  const input = getPromptInput();
  const send = getFirstElement<HTMLButtonElement>(SELECTORS.sendBtn);
  return {
    hasFocus: document.hasFocus(),
    isIframe: window !== window.top,
    activeTag: document.activeElement?.tagName ?? "",
    promptFound: Boolean(input),
    contentEditables: document.querySelectorAll("[contenteditable]").length,
    placeholders: [...document.querySelectorAll("[data-placeholder]")]
      .map((el) => el.getAttribute("data-placeholder") ?? "")
      .filter(Boolean)
      .slice(0, 6),
    sendFound: Boolean(send),
    sendEnabled: Boolean(send && isSubmitEnabled(send)),
    promptChars: (input?.innerText ?? input?.textContent ?? "").trim().length,
    pastedFile: hasPastedFileAttachment(),
    uploading: isPastedFileUploading(),
  };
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
  return isChatGptPage() && Boolean(getComposerHost());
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
  {
    timeoutMs = 60000,
    intervalMs = 250,
    label,
  }: { timeoutMs?: number; intervalMs?: number; label?: string } = {}
): Promise<boolean> {
  const start = Date.now();
  let lastLog = 0;
  while (Date.now() - start < timeoutMs) {
    if (condition()) {
      if (label) logChatGpt(`${label}:met`, { ms: Date.now() - start });
      return true;
    }
    if (label && Date.now() - lastLog > 5000) {
      logChatGpt(`${label}:waiting`, { ms: Date.now() - start, snapshot: getComposerSnapshot() });
      lastLog = Date.now();
    }
    await sleep(intervalMs);
  }
  if (label) logChatGpt(`${label}:timeout`, { ms: Date.now() - start, snapshot: getComposerSnapshot() });
  return false;
}

function dispatchInputEvents(el: HTMLElement): void {
  el.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "insertText" }));
  el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function getContentEditableRoot(el: HTMLElement): HTMLElement | null {
  if (el instanceof HTMLTextAreaElement) return null;
  const root = el.closest<HTMLElement>(
    "[contenteditable='true'], [contenteditable='plaintext-only']"
  );
  if (root) return root;
  return isEditable(el) ? el : null;
}

function clickLikeUser(el: HTMLElement): void {
  const rect = el.getBoundingClientRect();
  const clientX = rect.left + Math.min(rect.width / 2, 16);
  const clientY = rect.top + Math.min(rect.height / 2, 10);
  for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"] as const) {
    el.dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY, view: window })
    );
  }
  el.focus({ preventScroll: true });
}

function clearContentEditable(root: HTMLElement): void {
  clickLikeUser(root);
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

function composerText(): string {
  const input = getPromptInput();
  if (!input) return "";
  if (input instanceof HTMLTextAreaElement) return input.value;
  return (input.innerText ?? input.textContent ?? "").replace(/\u00a0/g, " ");
}

function promptLooksSet(prompt: string): boolean {
  const text = composerText().replace(/\s+/g, " ").trim();
  const head = prompt.replace(/\s+/g, " ").trim().slice(0, 32);
  if (!head) return text.length > 0;
  return text.includes(head.slice(0, Math.min(head.length, 20)));
}

function promptIsReady(prompt: string): boolean {
  return promptLooksSet(prompt) || hasPastedFileAttachment();
}

const LOCAL_INSERT_MAX_CHARS = 400;

function setPromptValueLocal(prompt: string): boolean {
  const inputEl = getPromptInput() ?? getComposerHost();
  if (!inputEl) return false;

  clickLikeUser(inputEl);

  if (inputEl instanceof HTMLTextAreaElement) {
    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      "value"
    )?.set;
    nativeInputValueSetter?.call(inputEl, prompt);
    dispatchInputEvents(inputEl);
    return promptLooksSet(prompt);
  }

  const editableRoot = getContentEditableRoot(inputEl) ?? inputEl;
  clearContentEditable(editableRoot);

  if (pastePlainText(editableRoot, prompt) && promptLooksSet(prompt)) {
    dispatchInputEvents(editableRoot);
    return true;
  }

  // insertText is O(n) and freezes ChatGPT on large prompts — only for tiny ones.
  if (prompt.length <= LOCAL_INSERT_MAX_CHARS) {
    clearContentEditable(editableRoot);
    if (document.execCommand("insertText", false, prompt) && promptLooksSet(prompt)) {
      dispatchInputEvents(editableRoot);
      return true;
    }
  }

  return promptLooksSet(prompt);
}

async function copyPromptToClipboard(prompt: string): Promise<boolean> {
  const ta = document.createElement("textarea");
  ta.value = prompt;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.left = "-9999px";
  ta.style.top = "0";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, prompt.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  ta.remove();
  if (ok) return true;
  try {
    await navigator.clipboard.writeText(prompt);
    return true;
  } catch {
    return false;
  }
}

async function cdpPastePrompt(prompt: string): Promise<boolean> {
  const logicalFrameId = getLogicalFrameId();
  const started = Date.now();
  const host = getPromptInput() ?? getComposerHost();
  if (host) clickLikeUser(host);
  const paste = await chrome.runtime
    .sendMessage({ action: "chatgptCdpPaste", logicalFrameId })
    .catch((error: unknown) => ({ ok: false, error: String(error) }));
  const landed = await waitUntil(() => promptIsReady(prompt), {
    timeoutMs: 8000,
    intervalMs: 150,
    label: "paste-landed",
  });
  logChatGpt("cdp-paste", {
    ms: Date.now() - started,
    paste,
    looksSet: landed,
    pastedFile: hasPastedFileAttachment(),
    uploading: isPastedFileUploading(),
    snapshot: getComposerSnapshot(),
  });
  return landed;
}

async function fillComposer(prompt: string): Promise<void> {
  const started = Date.now();
  if (promptIsReady(prompt)) {
    logChatGpt("fill:already-set", {
      ms: 0,
      pastedFile: hasPastedFileAttachment(),
      snapshot: getComposerSnapshot(),
    });
    return;
  }

  if (prompt.length <= LOCAL_INSERT_MAX_CHARS) {
    const local = setPromptValueLocal(prompt);
    logChatGpt("fill-local", { ms: Date.now() - started, ok: local, snapshot: getComposerSnapshot() });
    if (local || promptIsReady(prompt)) return;
  }

  const copyStarted = Date.now();
  const copied = await copyPromptToClipboard(prompt);
  logChatGpt("clipboard-copy", { ms: Date.now() - copyStarted, ok: copied, chars: prompt.length });
  const pasted = await cdpPastePrompt(prompt);
  if (pasted || promptIsReady(prompt)) return;

  // ChatGPT turned the paste into a file tile — do not paste again.
  if (hasPastedFileAttachment() || isPastedFileUploading()) {
    logChatGpt("fill:pasted-file", { ms: Date.now() - started, snapshot: getComposerSnapshot() });
    return;
  }

  const eventPaste = setPromptValueLocal(prompt);
  logChatGpt("fill-paste-event", {
    ms: Date.now() - started,
    ok: eventPaste,
    snapshot: getComposerSnapshot(),
  });
  if (eventPaste || promptIsReady(prompt)) return;

  throw new Error("Unable to set prompt text (composer not accepting input).");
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
  timeoutMs = 8000,
  minDelayMs = 200,
}: { timeoutMs?: number; minDelayMs?: number } = {}): Promise<boolean> {
  if (minDelayMs > 0) await sleep(minDelayMs);
  return waitUntil(() => isSendButtonAvailable(), {
    timeoutMs,
    intervalMs: 150,
    label: "send-button",
  });
}

function isStreaming(): boolean {
  const stopBtn = getFirstElement<HTMLButtonElement>(SELECTORS.stopBtn);
  return Boolean(stopBtn && !stopBtn.disabled && isVisible(stopBtn));
}

function assistantCount(): number {
  return document.querySelectorAll('[data-message-author-role="assistant"]').length;
}

const LANGUAGE_TAGS = new Set([
  "json",
  "javascript",
  "typescript",
  "ts",
  "js",
  "text",
  "txt",
  "code",
]);

function isLanguageTag(value: string): boolean {
  return LANGUAGE_TAGS.has(value.trim().toLowerCase());
}

function getLastAssistantRoot(): HTMLElement | null {
  const messages = document.querySelectorAll<HTMLElement>('[data-message-author-role="assistant"]');
  return messages[messages.length - 1] ?? null;
}

function getCodeMirrorText(root: ParentNode): string {
  const editors = [...root.querySelectorAll<HTMLElement>(".cm-content")];
  for (let i = editors.length - 1; i >= 0; i--) {
    const editor = editors[i]!;
    const lines = [...editor.querySelectorAll(".cm-line")];
    const text = (
      lines.length > 0
        ? lines.map((line) => line.textContent ?? "").join("\n")
        : (editor.innerText ?? editor.textContent ?? "")
    ).trim();
    if (text && !isLanguageTag(text)) return text;
  }
  return "";
}

function getLastArticleCode(): string {
  const root = getLastAssistantRoot();
  if (!root) return "";

  const fromCm = getCodeMirrorText(root);
  if (fromCm) return fromCm;

  const codeBlocks = root.querySelectorAll("code");
  for (let i = codeBlocks.length - 1; i >= 0; i--) {
    const text = (codeBlocks[i]?.textContent ?? "").trim();
    if (text && !isLanguageTag(text)) return text;
  }
  const viewer = root.querySelector("#code-block-viewer");
  const viewerText = (viewer?.textContent ?? "").trim();
  if (viewerText && !isLanguageTag(viewerText)) return viewerText;
  return "";
}

/** Plain-text of the most recent assistant message (SINGLE QUESTION MODE output). */
function getLastAssistantText(): string {
  const last = getLastAssistantRoot();
  if (last) {
    const fromCm = getCodeMirrorText(last);
    if (fromCm) return fromCm;
    return (last.innerText ?? "").trim();
  }

  const articles = document.querySelectorAll("article").length
    ? document.querySelectorAll("article")
    : document.querySelectorAll("section");
  const lastArticle = articles[articles.length - 1] as HTMLElement | undefined;
  return (lastArticle?.innerText ?? "").trim();
}

function jsonHasAnswers(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
    if (parsed.answers && typeof parsed.answers === "object" && !Array.isArray(parsed.answers)) {
      return Object.keys(parsed.answers as object).length > 0;
    }
    return Object.keys(parsed).length > 0;
  } catch {
    return false;
  }
}

function isStubAnswer(code: string, text: string): boolean {
  const raw = (code || text).trim();
  if (!raw) return true;
  if (isLanguageTag(raw)) return true;
  if (raw.length < 8) return true;
  if (raw === "{}" || raw === "{ }") return true;
  return false;
}

function isParseableJson(value: string): boolean {
  const raw = value.trim();
  if (!raw.startsWith("{") && !raw.startsWith("[")) return false;
  try {
    JSON.parse(raw);
    return true;
  } catch {
    return false;
  }
}

function looksLikeIncompleteJson(code: string, text: string): boolean {
  const raw = (code || text).trim();
  if (!raw) return false;
  if (!(raw.startsWith("{") || raw.startsWith("["))) return false;
  if (!isParseableJson(raw)) return true;
  return !jsonHasAnswers(raw);
}

async function waitForAnswerSettle(
  beforeText: string,
  timeoutMs: number
): Promise<{ code: string; text: string }> {
  let lastSig = "";
  let stableSince = Date.now();
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    const code = getLastArticleCode();
    const text = getLastAssistantText();
    const sig = `${code.length}:${text.length}:${code.slice(-48)}:${text.slice(-48)}`;

    if (sig !== lastSig) {
      lastSig = sig;
      stableSince = Date.now();
      logChatGpt("answer-change", {
        ms: Date.now() - start,
        codeChars: code.length,
        textChars: text.length,
        stub: isStubAnswer(code, text),
      });
    } else if (Date.now() - stableSince >= 1200) {
      const stub = isStubAnswer(code, text);
      const incomplete = looksLikeIncompleteJson(code, text);
      const moved = text !== beforeText;
      if (moved && !stub && !incomplete) {
        logChatGpt("answer-settled", {
          ms: Date.now() - start,
          codeChars: code.length,
          textChars: text.length,
        });
        return { code, text };
      }
      if (moved && !stub && Date.now() - stableSince >= 5000) {
        logChatGpt("answer-settle-timeout-stable", {
          ms: Date.now() - start,
          codeChars: code.length,
          textChars: text.length,
          incomplete,
        });
        return { code, text };
      }
    }
    await sleep(200);
  }

  const code = getLastArticleCode();
  const text = getLastAssistantText();
  logChatGpt("answer-settle-timeout", {
    ms: Date.now() - start,
    codeChars: code.length,
    textChars: text.length,
  });
  return { code, text };
}

async function sendFilledPrompt(timeoutMs: number): Promise<void> {
  const waitMs = 20_000;
  logChatGpt("wait-send", {
    pastedFile: hasPastedFileAttachment(),
    uploading: isPastedFileUploading(),
    timeoutMs: waitMs,
    snapshot: getComposerSnapshot(),
  });
  const sendReady = await waitForSendButton({
    timeoutMs: Math.min(timeoutMs, waitMs),
    minDelayMs: 200,
  });
  if (!sendReady) {
    logChatGpt("wait-send:timeout", { snapshot: getComposerSnapshot() });
    throw new Error("Send button not available after setting prompt.");
  }

  if (!clickSendPrompt()) throw new Error("Send button not available.");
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
  await waitUntil(() => Boolean(getComposerHost()), {
    timeoutMs,
    intervalMs: 250,
    label: "new-chat-input",
  });

  if (initialPrompt?.trim()) {
    await fillComposer(initialPrompt.trim());
    await sendFilledPrompt(timeoutMs);
    await waitUntil(() => isStreaming(), { timeoutMs: Math.min(timeoutMs, 10000), intervalMs: 250 });
    await waitUntil(() => !isStreaming(), { timeoutMs, intervalMs: 350, label: "new-chat-stream" });
  }
}

export async function submitPromptAndGetResult(
  prompt: string,
  timeoutMs = 180000,
  delayMsBeforePoll = 400,
  delayMsAfterDone = 400
): Promise<{ code: string; text: string }> {
  const started = Date.now();
  logChatGpt("submit:start", {
    chars: prompt.length,
    timeoutMs,
    snapshot: getComposerSnapshot(),
  });

  const hasInput = await waitUntil(() => Boolean(getComposerHost()), {
    timeoutMs: Math.min(timeoutMs, 15000),
    intervalMs: 200,
    label: "find-input",
  });
  if (!hasInput) {
    logChatGpt("submit:no-input", { ms: Date.now() - started, snapshot: getComposerSnapshot() });
    throw new Error("Prompt input not found.");
  }

  const beforeCount = assistantCount();
  const beforeText = getLastAssistantText();

  await fillComposer(prompt);
  logChatGpt("submit:filled", {
    ms: Date.now() - started,
    looksSet: promptLooksSet(prompt),
    pastedFile: hasPastedFileAttachment(),
    uploading: isPastedFileUploading(),
    snapshot: getComposerSnapshot(),
  });

  await sendFilledPrompt(timeoutMs);
  logChatGpt("submit:sent", { ms: Date.now() - started });

  await sleep(delayMsBeforePoll);
  const startedStreaming = await waitUntil(
    () => isStreaming() || assistantCount() > beforeCount || getLastAssistantText() !== beforeText,
    { timeoutMs: Math.min(timeoutMs, 15000), intervalMs: 250, label: "stream-start" }
  );
  if (!startedStreaming) {
    throw new Error("ChatGPT did not start responding after submit.");
  }

  const finished = await waitUntil(() => !isStreaming(), {
    timeoutMs,
    intervalMs: 400,
    label: "stream-end",
  });
  if (!finished) throw new Error("Timed out waiting for response to finish.");

  const result = await waitForAnswerSettle(beforeText, Math.min(timeoutMs, 45000));
  await sleep(delayMsAfterDone);
  logChatGpt("submit:done", {
    ms: Date.now() - started,
    codeChars: result.code.length,
    textChars: result.text.length,
  });
  return result;
}
