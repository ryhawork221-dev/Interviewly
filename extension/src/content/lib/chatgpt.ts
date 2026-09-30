// ChatGPT page automation. Runs only inside chatgpt.com / chat.openai.com tabs.
import { parseJsonFromChatGpt } from "../../parseResumeJson";

const SELECTORS = {
  input: [
    "form[data-chatgpt-composer] .ProseMirror[contenteditable='true']",
    "form[data-thread-find-composer] .ProseMirror[contenteditable='true']",
    "[data-composer-body] .ProseMirror[contenteditable='true']",
    ".ProseMirror[aria-label='Ask ChatGPT']",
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
    "p[data-placeholder='Ask ChatGPT']",
    "p[data-placeholder='Ask anything']",
    "p[data-placeholder='Work on anything.']",
    "p[data-placeholder='Work on anything']",
    "p[data-placeholder]",
    "[data-placeholder]",
  ],
  sendBtn: [
    "form[data-chatgpt-composer] button[type='submit'][aria-label='Send']",
    "form[data-chatgpt-composer] button[aria-label='Send']",
    "[data-composer-footer-responsive] button[type='submit']",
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
    for (const el of document.querySelectorAll(selector)) {
      if (el instanceof HTMLElement && isVisible(el)) return el as unknown as T;
    }
  }
  return null;
}

function isComposerShell(el: HTMLElement): HTMLElement | null {
  return el.closest<HTMLElement>(
    "form[data-chatgpt-composer], form[data-thread-find-composer], [data-composer-body], [data-composer-input-layout]"
  );
}

function isVisiblePromptInput(el: HTMLElement): boolean {
  if (el instanceof HTMLTextAreaElement && el.classList.contains("wcDTda_fallbackTextarea")) {
    return false;
  }
  if (isVisible(el)) return true;
  // An empty ProseMirror collapses to 0×0; the composer shell around it stays on screen.
  const shell = isComposerShell(el);
  return Boolean(shell && isVisible(shell));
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

function scoreComposerForm(form: HTMLElement): number {
  const placement = form.getAttribute("data-composer-placement") ?? "";
  const input = form.querySelector<HTMLElement>(".ProseMirror[contenteditable='true'], #prompt-textarea");
  const shell = input ? isComposerShell(input) : null;
  const visible =
    (input && isVisiblePromptInput(input)) ||
    Boolean(shell && isVisible(shell)) ||
    isVisible(form);
  let score = visible ? 10 : 0;
  if (placement === "thread") score += 3;
  else if (placement === "home") score -= 1;
  const textLen = (input?.innerText ?? input?.textContent ?? "").replace(/\s+/g, "").length;
  if (textLen > 0) score += 2;
  return score;
}

function getComposerForm(): HTMLElement | null {
  const forms: HTMLElement[] = [];
  for (const selector of [
    "form[data-chatgpt-composer]",
    "form[data-thread-find-composer]",
    'form[data-type="unified-composer"]',
  ]) {
    for (const el of document.querySelectorAll(selector)) {
      if (el instanceof HTMLElement && !forms.includes(el)) forms.push(el);
    }
  }
  if (forms.length > 0) {
    return forms.reduce((best, form) => (scoreComposerForm(form) > scoreComposerForm(best) ? form : best));
  }
  return (
    document.querySelector<HTMLElement>("[data-composer-body]")?.closest("form") ??
    document.querySelector<HTMLElement>(".ProseMirror[contenteditable='true']")?.closest("form") ??
    null
  );
}

function getPromptInput(): HTMLElement | null {
  const form = getComposerForm();
  const roots: ParentNode[] = form ? [form, document] : [document];
  for (const root of roots) {
    for (const selector of SELECTORS.input) {
      for (const el of root.querySelectorAll(selector)) {
        if (!(el instanceof HTMLElement) || !isVisiblePromptInput(el)) continue;
        const resolved = resolveEditable(el);
        if (resolved) return resolved;
      }
    }
  }
  const fromForm = form?.querySelector<HTMLElement>(
    "[contenteditable='true'], [contenteditable='plaintext-only'], textarea"
  );
  if (fromForm && isVisiblePromptInput(fromForm)) return resolveEditable(fromForm) ?? fromForm;
  return null;
}

function getComposerHost(): HTMLElement | null {
  const form = getComposerForm();
  return (
    getPromptInput() ??
    form?.querySelector<HTMLElement>(".ProseMirror[contenteditable='true'], #prompt-textarea, [data-placeholder]") ??
    document.querySelector<HTMLElement>("#prompt-textarea") ??
    document.querySelector<HTMLElement>(".ProseMirror[contenteditable='true']")
  );
}


const REMOVE_FILE_BTN_RE = /remove (file|attachment)|remove prompt|pasted text/i;

/** Match ChatGPT paste-as-file chips: prompt.txt, pasted.txt, prompt(…).txt, etc. */
function isPromptFileLabel(label: string): boolean {
  const value = label.toLowerCase();
  return (
    /prompt(?:\([^)]*\))?\.txt/i.test(label) ||
    value.includes("pasted text") ||
    value.includes("pasted.txt") ||
    (/\.txt\b/i.test(label) && /document/i.test(label))
  );
}

function attachmentLabel(el: HTMLElement): string {
  return `${el.getAttribute("aria-label") ?? ""} ${el.innerText ?? el.textContent ?? ""}`;
}

function promptFileTiles(): HTMLElement[] {
  const form = getComposerForm();
  if (!form) return [];
  const tiles: HTMLElement[] = [];
  const seen = new Set<HTMLElement>();
  const push = (node: HTMLElement) => {
    if (seen.has(node)) return;
    seen.add(node);
    tiles.push(node);
  };

  // Current composer: chips live under [data-composer-attachments], e.g. "Pasted text(…).txt".
  for (const chip of form.querySelectorAll<HTMLElement>(
    '[data-composer-attachments] [class*="composer-attachment"]'
  )) {
    if (chip.parentElement?.closest('[class*="composer-attachment"]')) continue;
    const label = attachmentLabel(chip);
    if (isPromptFileLabel(label) || /\.txt\b/i.test(label)) push(chip);
  }

  const nodes = form.querySelectorAll<HTMLElement>(
    '[role="group"], [class*="file-tile"], [data-testid*="file"]'
  );
  for (const node of nodes) {
    const label = attachmentLabel(node);
    if (isPromptFileLabel(label) || /\.txt\b/i.test(label)) push(node);
  }
  return tiles;
}

function hasPromptFileAttachment(): boolean {
  const form = getComposerForm();
  if (!form) return false;
  if (form.querySelector('button[name="expand-file-tile"]')) return true;
  if (promptFileTiles().length > 0) return true;
  if (form.querySelector('[data-testid="library-file-icon"], [data-library-file-icon-kind="document"]')) {
    return true;
  }
  const attachments = form.querySelector("[data-composer-attachments]");
  if (!attachments) return false;
  const label = attachments.textContent ?? "";
  if (isPromptFileLabel(label) || /\.txt\b/i.test(label)) return true;
  return [...attachments.querySelectorAll("button")].some((btn) =>
    REMOVE_FILE_BTN_RE.test(btn.getAttribute("aria-label") ?? "")
  );
}

function isVisibleIndicator(el: Element | null): boolean {
  return el instanceof HTMLElement && isVisible(el);
}

function isFileUploading(): boolean {
  const form = getComposerForm();
  if (!form) return false;
  const attachments = form.querySelector("[data-composer-attachments]");
  if (
    attachments?.querySelector("[role='progressbar'], [class*='animate-spin'], [aria-busy='true']")
  ) {
    return true;
  }
  if (isVisibleIndicator(form.querySelector(".cursor-wait"))) return true;
  if (isVisibleIndicator(form.querySelector('[aria-busy="true"]'))) return true;
  for (const tile of promptFileTiles()) {
    const spinners = tile.querySelectorAll(".cursor-wait, [aria-busy='true'], [class*='animate-spin']");
    for (const spinner of spinners) {
      if (isVisibleIndicator(spinner)) return true;
    }
  }
  return false;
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
  fileAttached: boolean;
  uploading: boolean;
};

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
    fileAttached: hasPromptFileAttachment(),
    uploading: isFileUploading(),
  };
}

function isSubmitEnabled(btn: HTMLButtonElement): boolean {
  if (btn.disabled) return false;
  if (btn.getAttribute("aria-disabled") === "true") return false;
  if (btn.getAttribute("data-disabled") === "true") return false;
  if (btn.classList.contains("disabled")) return false;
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
  return assistantMessageRoots().length > 0 || document.querySelectorAll("article, [data-turn-key]").length > 0;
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

function composerText(): string {
  const input = getPromptInput();
  if (!input) return "";
  if (input instanceof HTMLTextAreaElement) return input.value;
  const raw = (input.innerText ?? input.textContent ?? "").replace(/\u00a0/g, " ");
  // Placeholder paragraph ("Ask ChatGPT") is not entered text. Keep real text even if
  // the empty-paragraph attribute has not been cleared yet.
  const emptyOnly =
    Boolean(input.querySelector("[data-empty-paragraph]")) &&
    !input.querySelector("p:not([data-empty-paragraph])");
  if (emptyOnly && raw.replace(/\s+/g, "").length === 0) return "";
  return raw;
}

function promptHead(prompt: string): string {
  return prompt.replace(/\s+/g, " ").trim().slice(0, 20);
}

function literalPasteMatches(prompt: string): boolean {
  const form = getComposerForm();
  const span = form?.querySelector("[data-prompt-literal-paste]");
  if (!span) return false;
  const text = (span.textContent ?? "").replace(/\s+/g, " ").trim();
  const head = promptHead(prompt);
  return head ? text.includes(head) : text.length > 0;
}

function promptLooksSet(prompt: string): boolean {
  if (literalPasteMatches(prompt)) return true;
  const text = composerText().replace(/\s+/g, " ").trim();
  const head = prompt.replace(/\s+/g, " ").trim().slice(0, 32);
  if (!head) return text.length > 0;
  return text.includes(head.slice(0, Math.min(head.length, 20)));
}

const LOCAL_INSERT_MAX_CHARS = 400;
/** Longer than this is attached once as a file. Do not also type it into the editor. */
const FILE_PROMPT_MIN_CHARS = 1200;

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

function promptIsReady(prompt: string): boolean {
  // ChatGPT may keep text in the composer or convert a long paste into a file chip.
  return promptLooksSet(prompt) || hasPromptFileAttachment() || isFileUploading();
}

async function clearComposerAttachments(): Promise<void> {
  const form = getComposerForm();
  if (!form) return;
  for (let i = 0; i < 6; i++) {
    const btn = [...form.querySelectorAll("button")].find((el) =>
      REMOVE_FILE_BTN_RE.test(el.getAttribute("aria-label") ?? "")
    );
    if (!(btn instanceof HTMLElement) || !isVisible(btn)) break;
    clickLikeUser(btn);
    await sleep(150);
  }
}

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
  if (pastePlainText(editableRoot, prompt) && promptIsReady(prompt)) {
    dispatchInputEvents(editableRoot);
    return true;
  }
  if (prompt.length <= LOCAL_INSERT_MAX_CHARS) {
    clearContentEditable(editableRoot);
    if (document.execCommand("insertText", false, prompt) && promptLooksSet(prompt)) {
      dispatchInputEvents(editableRoot);
      return true;
    }
  }
  return promptIsReady(prompt);
}

async function insertPromptInPage(prompt: string): Promise<boolean> {
  const started = Date.now();
  const host = getPromptInput() ?? getComposerHost();
  if (host) clickLikeUser(host);
  const inserted = await chrome.runtime
    .sendMessage({ action: "chatgptInsertPromptText", text: prompt })
    .catch((error: unknown) => ({ ok: false, error: String(error) }));
  const landed = await waitUntil(() => promptLooksSet(prompt), {
    timeoutMs: 4000,
    intervalMs: 150,
    label: "page-insert-landed",
  });
  logChatGpt("page-insert", {
    ms: Date.now() - started,
    inserted,
    looksSet: landed,
    snapshot: getComposerSnapshot(),
  });
  return landed;
}

async function attachPromptFile(prompt: string): Promise<boolean> {
  const started = Date.now();
  const attached = await chrome.runtime
    .sendMessage({ action: "chatgptAttachPromptFile", text: prompt, fileName: "prompt.txt" })
    .catch((error: unknown) => ({ ok: false, error: String(error) }));
  const landed = await waitUntil(
    () =>
      (hasPromptFileAttachment() && !isFileUploading()) ||
      promptLooksSet(prompt) ||
      literalPasteMatches(prompt),
    { timeoutMs: 12000, intervalMs: 200, label: "attach-landed" }
  );
  if (!hasPromptFileAttachment() && promptLooksSet(prompt)) {
    await waitUntil(() => hasPromptFileAttachment(), {
      timeoutMs: 1500,
      intervalMs: 150,
      label: "paste-became-file",
    });
  }
  if (hasPromptFileAttachment()) {
    await waitUntil(() => hasPromptFileAttachment() && !isFileUploading(), {
      timeoutMs: 15000,
      intervalMs: 200,
      label: "file-upload-done",
    });
    await chrome.runtime.sendMessage({ action: "chatgptClearPromptText" }).catch(() => {});
  }
  logChatGpt("attach-file", {
    ms: Date.now() - started,
    attached,
    looksSet: landed,
    snapshot: getComposerSnapshot(),
  });
  return landed;
}

async function cdpInsertPrompt(prompt: string): Promise<boolean> {
  const logicalFrameId = getLogicalFrameId();
  const started = Date.now();
  const host = getPromptInput() ?? getComposerHost();
  if (host) clickLikeUser(host);
  const insert = await chrome.runtime
    .sendMessage({ action: "chatgptCdpInsertText", logicalFrameId, text: prompt })
    .catch((error: unknown) => ({ ok: false, error: String(error) }));
  const landed = await waitUntil(() => promptLooksSet(prompt), {
    timeoutMs: 4000,
    intervalMs: 150,
    label: "insert-landed",
  });
  logChatGpt("cdp-insertText", {
    ms: Date.now() - started,
    insert,
    looksSet: landed,
    snapshot: getComposerSnapshot(),
  });
  return landed;
}

async function fillComposer(prompt: string): Promise<void> {
  const started = Date.now();
  const inputEl = getPromptInput() ?? getComposerHost();
  if (!inputEl) throw new Error("Prompt input not found.");

  if (prompt.length >= FILE_PROMPT_MIN_CHARS) {
    if (hasPromptFileAttachment() && !isFileUploading()) {
      await chrome.runtime.sendMessage({ action: "chatgptClearPromptText" }).catch(() => {});
      logChatGpt("fill:file-already", { ms: Date.now() - started, snapshot: getComposerSnapshot() });
      return;
    }
    if (promptLooksSet(prompt)) {
      logChatGpt("fill:already-set", { ms: 0, snapshot: getComposerSnapshot() });
      return;
    }
    await clearComposerAttachments();
    const attached = await attachPromptFile(prompt);
    logChatGpt("fill-file", { ms: Date.now() - started, ok: attached, snapshot: getComposerSnapshot() });
    if (attached || hasPromptFileAttachment() || promptLooksSet(prompt)) return;
    clickLikeUser(inputEl);
    if (await insertPromptInPage(prompt)) {
      logChatGpt("fill-file-fallback-page", { ms: Date.now() - started, snapshot: getComposerSnapshot() });
      return;
    }
    if ((await cdpInsertPrompt(prompt)) || promptLooksSet(prompt)) {
      logChatGpt("fill-file-fallback-cdp", { ms: Date.now() - started, snapshot: getComposerSnapshot() });
      return;
    }
    throw new Error("Unable to attach prompt file.");
  }

  if (promptLooksSet(prompt)) {
    logChatGpt("fill:already-set", { ms: 0, snapshot: getComposerSnapshot() });
    return;
  }

  await clearComposerAttachments();
  clickLikeUser(inputEl);

  if (inputEl instanceof HTMLTextAreaElement) {
    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      "value"
    )?.set;
    nativeInputValueSetter?.call(inputEl, prompt);
    dispatchInputEvents(inputEl);
    if (await waitUntil(() => promptIsReady(prompt), { timeoutMs: 3000, intervalMs: 100, label: "textarea-set" })) {
      logChatGpt("fill-textarea", { ms: Date.now() - started, snapshot: getComposerSnapshot() });
      return;
    }
  } else {
    const editableRoot = getContentEditableRoot(inputEl) ?? inputEl;
    clickLikeUser(editableRoot);
    if (await insertPromptInPage(prompt)) {
      logChatGpt("fill-page", { ms: Date.now() - started, snapshot: getComposerSnapshot() });
      return;
    }
  }

  if (setPromptValueLocal(prompt) || promptLooksSet(prompt)) {
    logChatGpt("fill-local", { ms: Date.now() - started, snapshot: getComposerSnapshot() });
    return;
  }

  const inserted = await cdpInsertPrompt(prompt);
  logChatGpt("fill-cdp", { ms: Date.now() - started, ok: inserted, snapshot: getComposerSnapshot() });
  if (inserted || promptLooksSet(prompt)) return;

  throw new Error("Unable to set prompt text (composer not accepting input).");
}

function getSendButton(): HTMLButtonElement | null {
  const form = getComposerForm();
  const roots: ParentNode[] = form ? [form, document] : [document];
  const seen = new Set<HTMLButtonElement>();
  const candidates: HTMLButtonElement[] = [];
  for (const root of roots) {
    for (const selector of SELECTORS.sendBtn) {
      for (const el of root.querySelectorAll(selector)) {
        if (!(el instanceof HTMLButtonElement) || seen.has(el)) continue;
        seen.add(el);
        if (!isSubmitEnabled(el) || el.hidden) continue;
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") continue;
        candidates.push(el);
      }
    }
  }
  return candidates.find((el) => isVisible(el)) ?? candidates[0] ?? null;
}

function clickSendPrompt(): boolean {
  const btn = getSendButton();
  if (!btn) return false;
  // Synthetic click only. requestSubmit/HTMLElement.click() would submit the form
  // and reload the iframe when React does not cancel the default action.
  clickLikeUser(btn);
  return true;
}

function isSendButtonAvailable(): boolean {
  return Boolean(getSendButton());
}

function sendViaEnterKey(): boolean {
  const input = getPromptInput() ?? getComposerHost();
  if (!input) return false;
  clickLikeUser(input);
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      code: "Enter",
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true,
    })
  );
  input.dispatchEvent(
    new KeyboardEvent("keyup", {
      key: "Enter",
      code: "Enter",
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true,
    })
  );
  return true;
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
  return assistantMessageRoots().length;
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

/**
 * Latest ChatGPT UI puts `data-conversation-role="assistant"` on a screen-reader
 * heading, with the JSON in a sibling `[data-markdown-text-style="assistant-message"]`
 * `pre > code` block. Older threads still use `[data-message-author-role="assistant"]`.
 */
function assistantMessageRoots(): HTMLElement[] {
  const markdown = [
    ...document.querySelectorAll<HTMLElement>('[data-markdown-text-style="assistant-message"]'),
  ];
  if (markdown.length) return markdown;

  const legacy = [
    ...document.querySelectorAll<HTMLElement>('[data-message-author-role="assistant"]'),
  ];
  if (legacy.length) return legacy;

  const roots: HTMLElement[] = [];
  for (const turn of document.querySelectorAll<HTMLElement>("[data-turn-key]")) {
    if (!turn.querySelector('[data-conversation-role="assistant"]')) continue;
    roots.push(turn);
  }
  return roots;
}

function getLastAssistantRoot(): HTMLElement | null {
  const messages = assistantMessageRoots();
  return messages[messages.length - 1] ?? null;
}

type CmViewHost = {
  cmView?: { view?: { state?: { doc?: { toString(): string } } } };
};

function stripZwsp(value: string): string {
  return value.replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
}

/** Full CodeMirror 6 document, including lines not currently mounted in the DOM. */
function codeMirrorDocText(el: HTMLElement): string {
  let node: HTMLElement | null = el;
  for (let i = 0; i < 8 && node; i++) {
    try {
      const text = (node as HTMLElement & CmViewHost).cmView?.view?.state?.doc?.toString();
      if (text) return stripZwsp(text);
    } catch {
      /* ignore */
    }
    node = node.parentElement;
  }
  return "";
}

function lastAssistantHasCmGap(): boolean {
  return Boolean(getLastAssistantRoot()?.querySelector(".cm-gap"));
}

function requestAssistantCodeFromPageWorld(): Promise<string> {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage({ action: "chatgptReadAssistantCodeMain" }, (res) => {
        if (chrome.runtime.lastError) {
          resolve("");
          return;
        }
        resolve(typeof res?.text === "string" ? res.text : "");
      });
    } catch {
      resolve("");
    }
  });
}

function getCodeMirrorText(root: ParentNode): string {
  if (root.querySelector(".cm-gap")) return "";
  const editors = [
    ...root.querySelectorAll<HTMLElement>(".cm-content"),
    ...root.querySelectorAll<HTMLElement>(".cm-editor"),
  ];
  for (let i = editors.length - 1; i >= 0; i--) {
    const editor = editors[i]!;
    const fromView = codeMirrorDocText(editor);
    const fromDom = stripZwsp(editor.innerText ?? editor.textContent ?? "");
    const fromLines = stripZwsp(
      [...editor.querySelectorAll(".cm-line")].map((line) => line.textContent ?? "").join("\n")
    );
    const text = [fromView, fromDom, fromLines].sort((a, b) => b.length - a.length)[0] ?? "";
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
    const text = stripZwsp(codeBlocks[i]?.textContent ?? "");
    if (text && !isLanguageTag(text)) return text;
  }
  const viewer = root.querySelector("#code-block-viewer");
  const viewerText = stripZwsp(viewer?.textContent ?? "");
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

function jsonLooksComplete(raw: string): boolean {
  const parsed = parseJsonFromChatGpt(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
  const o = parsed as Record<string, unknown>;
  if (o.answers && typeof o.answers === "object" && !Array.isArray(o.answers)) {
    return Object.keys(o.answers as object).length > 0;
  }
  if (o.info && typeof o.info === "object" && !Array.isArray(o.info)) return true;
  const resume = o.resume;
  if (resume && typeof resume === "object" && !Array.isArray(resume)) {
    const info = (resume as Record<string, unknown>).info;
    return Boolean(info && typeof info === "object" && !Array.isArray(info));
  }
  return Object.keys(o).length > 0;
}

function isStubAnswer(code: string, text: string): boolean {
  const raw = (code || text).trim();
  if (!raw) return true;
  if (isLanguageTag(raw)) return true;
  if (raw.length < 8) return true;
  if (raw === "{}" || raw === "{ }") return true;
  return false;
}

/** ChatGPT soft-block / abuse banner (Retry button + error copy). */
function hasChatGptSystemBlockError(): boolean {
  if (document.querySelector('[data-testid="regenerate-thread-error-button"]')) return true;
  const text = getLastAssistantText();
  return /unusual activity coming from your system/i.test(text);
}

function assertNoChatGptSystemBlock(): void {
  if (!hasChatGptSystemBlockError()) return;
  throw new Error(
    "ChatGPT unusual activity detected. Please try again later."
  );
}

function looksLikeIncompleteJson(code: string, text: string): boolean {
  const raw = (code || text).trim();
  if (!raw) return false;
  if (parseJsonFromChatGpt(raw) !== undefined) return !jsonLooksComplete(raw);
  return raw.includes("{") || raw.includes("[");
}

async function waitForAnswerSettle(
  beforeText: string,
  timeoutMs: number
): Promise<{ code: string; text: string }> {
  let lastSig = "";
  let stableSince = Date.now();
  const start = Date.now();
  let pageWorldCode = "";
  let lastPageWorldAt = 0;

  const capture = async (): Promise<{ code: string; text: string; cmGap: boolean }> => {
    const cmGap = lastAssistantHasCmGap();
    const domCode = getLastArticleCode();
    const text = getLastAssistantText();
    const needsPageWorld = cmGap || looksLikeIncompleteJson(domCode, text) || !domCode;
    if (needsPageWorld && Date.now() - lastPageWorldAt >= 700) {
      lastPageWorldAt = Date.now();
      const fromPage = await requestAssistantCodeFromPageWorld();
      if (fromPage.length > pageWorldCode.length) {
        pageWorldCode = fromPage;
        logChatGpt("page-world-code", {
          ms: Date.now() - start,
          chars: fromPage.length,
          cmGap,
        });
      }
    }
    const code =
      pageWorldCode.length > domCode.length ? pageWorldCode : domCode;
    const mergedText = pageWorldCode.length > text.length ? pageWorldCode : text;
    return { code, text: mergedText, cmGap };
  };

  while (Date.now() - start < timeoutMs) {
    assertNoChatGptSystemBlock();
    const { code, text, cmGap } = await capture();
    const sig = `${code.length}:${text.length}:${code.slice(-48)}:${text.slice(-48)}`;

    if (sig !== lastSig) {
      lastSig = sig;
      stableSince = Date.now();
      logChatGpt("answer-change", {
        ms: Date.now() - start,
        codeChars: code.length,
        textChars: text.length,
        cmGap,
        stub: isStubAnswer(code, text),
      });
    } else if (Date.now() - stableSince >= 1200) {
      const stub = isStubAnswer(code, text);
      const incomplete = looksLikeIncompleteJson(code, text) || (cmGap && !pageWorldCode);
      const moved = text !== beforeText || code.length > 0;
      if (moved && !stub && !incomplete) {
        logChatGpt("answer-settled", {
          ms: Date.now() - start,
          codeChars: code.length,
          textChars: text.length,
        });
        return { code, text };
      }
      if (moved && !stub && Date.now() - stableSince >= 5000) {
        if (incomplete) continue;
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

  const last = await capture();
  logChatGpt("answer-settle-timeout", {
    ms: Date.now() - start,
    codeChars: last.code.length,
    textChars: last.text.length,
    cmGap: last.cmGap,
  });
  return { code: last.code, text: last.text };
}

async function sendFilledPrompt(timeoutMs: number): Promise<void> {
  const filePending = hasPromptFileAttachment() || isFileUploading();
  // Paste-as-file chips often keep Send disabled until upload finishes — allow longer.
  const waitMs = filePending ? Math.min(timeoutMs, 60_000) : Math.min(timeoutMs, 20_000);
  logChatGpt("wait-send", {
    timeoutMs: waitMs,
    filePending,
    snapshot: getComposerSnapshot(),
  });

  if (filePending) {
    await waitUntil(() => hasPromptFileAttachment() && !isFileUploading(), {
      timeoutMs: waitMs,
      intervalMs: 200,
      label: "file-upload-done",
    });
  }

  const sendReady = await waitForSendButton({
    timeoutMs: waitMs,
    minDelayMs: filePending ? 400 : 200,
  });
  if (!sendReady) {
    logChatGpt("wait-send:timeout", { snapshot: getComposerSnapshot() });
    throw new Error("Send button not available after setting prompt.");
  }

  if (hasPromptFileAttachment()) await sleep(500);

  if (clickSendPrompt()) return;

  // Fallback when the button is found but click is ignored.
  logChatGpt("wait-send:enter-fallback", { snapshot: getComposerSnapshot() });
  sendViaEnterKey();
  const started = await waitUntil(
    () => isStreaming() || !isSendButtonAvailable(),
    { timeoutMs: 3000, intervalMs: 150, label: "enter-sent" }
  );
  if (!started && !clickSendPrompt()) {
    throw new Error("Send button not available.");
  }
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
  delayMsAfterDone = 400,
  options?: { seedOnly?: boolean }
): Promise<{ code: string; text: string }> {
  const started = Date.now();
  const seedOnly = options?.seedOnly === true;
  logChatGpt("submit:start", {
    chars: prompt.length,
    timeoutMs,
    seedOnly,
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
    fileAttached: hasPromptFileAttachment(),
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

  assertNoChatGptSystemBlock();

  // Master/seed submits only need the chat primed — skip long answer settle.
  if (seedOnly) {
    await sleep(Math.min(delayMsAfterDone, 200));
    logChatGpt("submit:done-seed", { ms: Date.now() - started });
    return { code: "", text: "" };
  }

  const result = await waitForAnswerSettle(beforeText, Math.min(timeoutMs, 45000));
  assertNoChatGptSystemBlock();
  await sleep(delayMsAfterDone);
  logChatGpt("submit:done", {
    ms: Date.now() - started,
    codeChars: result.code.length,
    textChars: result.text.length,
  });
  return result;
}
