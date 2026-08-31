// ChatGPT page automation. Runs only inside chatgpt.com / chat.openai.com tabs.
import { parseJsonFromChatGpt } from "../../parseResumeJson";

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

function getComposerForm(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('form[data-type="unified-composer"]') ??
    document.querySelector("form")
  );
}

const PROMPT_FILE_NAME = "prompt.txt";
const FILE_PROMPT_HINT = "Read and follow the attached prompt.txt.";
const ADD_FILE_BTN_RE = /add (photos|files)|attach files|upload files|files and more/i;
const REMOVE_FILE_BTN_RE = /remove (file|attachment)|remove prompt/i;

function isTextCapableFileInput(input: HTMLInputElement): boolean {
  const accept = (input.accept ?? "").toLowerCase();
  if (!accept) return true;
  if (accept.includes("*") || accept.includes("text") || accept.includes(".txt")) return true;
  if (accept.includes("image/") && !accept.includes(".pdf") && !accept.includes("text")) {
    return false;
  }
  return true;
}

function getComposerFileInputs(): HTMLInputElement[] {
  const root: ParentNode = getComposerForm() ?? document;
  const all = [...root.querySelectorAll<HTMLInputElement>('input[type="file"]')];
  const capable = all.filter(isTextCapableFileInput);
  return capable.length > 0 ? capable : all;
}

function getAddFileButton(): HTMLElement | null {
  const byTestId = document.querySelector<HTMLElement>(
    '[data-testid="composer-plus-btn"], #composer-plus-btn'
  );
  if (byTestId && isVisible(byTestId)) return byTestId;

  const root: ParentNode = getComposerForm() ?? document;
  for (const btn of root.querySelectorAll("button")) {
    if (!(btn instanceof HTMLElement) || !isVisible(btn)) continue;
    const label = `${btn.getAttribute("aria-label") ?? ""} ${btn.textContent ?? ""}`;
    if (ADD_FILE_BTN_RE.test(label)) return btn;
  }
  return null;
}

/** Match ChatGPT's renamed chips: prompt.txt, prompt(20260825-203846).txt, etc. */
function isPromptFileLabel(label: string): boolean {
  return /prompt(?:\([^)]*\))?\.txt/i.test(label) || (/\.txt\b/i.test(label) && /document/i.test(label));
}

function promptFileTiles(): HTMLElement[] {
  const form = getComposerForm();
  if (!form) return [];
  const nodes = form.querySelectorAll<HTMLElement>(
    '[role="group"], [class*="file-tile"], [data-testid*="file"]'
  );
  const tiles: HTMLElement[] = [];
  for (const node of nodes) {
    const label = `${node.getAttribute("aria-label") ?? ""} ${node.innerText ?? ""}`;
    if (isPromptFileLabel(label) || /\.txt\b/i.test(label)) tiles.push(node);
  }
  return tiles;
}

function hasPromptFileAttachment(): boolean {
  const form = getComposerForm();
  if (!form) return false;
  if (form.querySelector('button[name="expand-file-tile"]')) return true;
  if (promptFileTiles().length > 0) return true;
  // Any composer file chip with a document icon (ChatGPT may rename the file).
  return Boolean(
    form.querySelector('[data-testid="library-file-icon"], [data-library-file-icon-kind="document"]')
  );
}

function isVisibleIndicator(el: Element | null): boolean {
  return el instanceof HTMLElement && isVisible(el);
}

function isFileUploading(): boolean {
  const form = getComposerForm();
  if (!form) return false;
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

function hasPromptFilePending(): boolean {
  return hasPromptFileAttachment() || isFileUploading();
}

function hasPromptFileReady(): boolean {
  if (!hasPromptFileAttachment()) return false;
  if (isSendButtonAvailable()) return true;
  return !isFileUploading();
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

const LOCAL_INSERT_MAX_CHARS = 400;

function assignFileToInput(input: HTMLInputElement, file: File): boolean {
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
  input.dispatchEvent(new Event("change", { bubbles: true }));
  return [...(input.files ?? [])].some((entry) => entry.name === file.name);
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

function pickComposerFileInput(): HTMLInputElement | null {
  const inputs = getComposerFileInputs();
  return inputs[inputs.length - 1] ?? null;
}

/** Click "+" so ChatGPT mounts a live file input. Do not open the OS file dialog. */
async function openComposerFilePicker(): Promise<HTMLInputElement | null> {
  const before = new Set(getComposerFileInputs());
  const addBtn = getAddFileButton();
  if (addBtn) {
    clickLikeUser(addBtn);
    await sleep(400);
  }

  const after = getComposerFileInputs();
  const fresh = after.find((el) => !before.has(el));
  return fresh ?? pickComposerFileInput();
}

async function attachPromptFileInPageWorld(
  prompt: string
): Promise<{ ok: boolean; method?: string }> {
  try {
    const res = (await chrome.runtime.sendMessage({
      action: "chatgptAttachPromptFile",
      text: prompt,
      fileName: PROMPT_FILE_NAME,
    })) as { ok?: boolean; method?: string } | undefined;
    return { ok: res?.ok === true, method: res?.method };
  } catch {
    return { ok: false };
  }
}

async function removeExtraPromptFiles(): Promise<void> {
  for (let i = 0; i < 4 && promptFileTiles().length > 1; i++) {
    const tiles = promptFileTiles();
    const extra = tiles[tiles.length - 1];
    const btn = extra
      ? [...extra.querySelectorAll("button")].find((el) =>
          REMOVE_FILE_BTN_RE.test(el.getAttribute("aria-label") ?? "")
        )
      : undefined;
    if (!(btn instanceof HTMLElement)) break;
    clickLikeUser(btn);
    await sleep(200);
  }
}

async function finishPromptFileFill(): Promise<void> {
  await removeExtraPromptFiles();
  if (isSendButtonAvailable()) return;
  if (!composerText().trim()) setPromptValueLocal(FILE_PROMPT_HINT);
}

async function waitForAttachedPromptFile(timeoutMs: number): Promise<boolean> {
  const pending = await waitUntil(() => hasPromptFilePending(), {
    timeoutMs: Math.min(timeoutMs, 6000),
    intervalMs: 100,
    label: "file-pending",
  });
  if (!pending) return false;
  return waitUntil(() => hasPromptFileReady(), {
    timeoutMs,
    intervalMs: 150,
    label: "file-ready",
  });
}

async function attachPromptAsFile(prompt: string): Promise<boolean> {
  const started = Date.now();
  await clearComposerAttachments();

  const tryPageWorld = async (via: string): Promise<boolean> => {
    const page = await attachPromptFileInPageWorld(prompt);
    logChatGpt("fill-file:page-world", {
      ms: Date.now() - started,
      via,
      ok: page.ok,
      method: page.method,
      snapshot: getComposerSnapshot(),
    });
    if (await waitForAttachedPromptFile(15000)) {
      await finishPromptFileFill();
      logChatGpt("fill-file", { ms: Date.now() - started, ready: true, via });
      return true;
    }
    return false;
  };

  // 1) Drop / React attach without opening the OS picker menu.
  if (await tryPageWorld("page-world")) return true;

  // 2) Open "+" so ChatGPT mounts a wired file input, then retry MAIN attach.
  const input = await openComposerFilePicker();
  logChatGpt("fill-file:picker", {
    ms: Date.now() - started,
    hasInput: Boolean(input),
    inputCount: getComposerFileInputs().length,
    snapshot: getComposerSnapshot(),
  });
  if (await tryPageWorld("page-world-after-plus")) return true;

  // 3) Isolated-world FileList assign as last file attempt.
  if (!hasPromptFilePending() && input) {
    const file = new File([prompt], PROMPT_FILE_NAME, { type: "text/plain" });
    const isolated = assignFileToInput(input, file);
    logChatGpt("fill-file:isolated", {
      ms: Date.now() - started,
      ok: isolated,
      snapshot: getComposerSnapshot(),
    });
    if (await waitForAttachedPromptFile(12000)) {
      await finishPromptFileFill();
      logChatGpt("fill-file", { ms: Date.now() - started, ready: true, via: "isolated" });
      return true;
    }
  }

  if (hasPromptFilePending() || hasPromptFileAttachment()) {
    await waitUntil(() => hasPromptFileReady(), {
      timeoutMs: 20000,
      intervalMs: 150,
      label: "file-ready-hold",
    });
    await finishPromptFileFill();
    const ready = hasPromptFileAttachment();
    logChatGpt("fill-file", { ms: Date.now() - started, ready, via: "pending-hold" });
    return ready;
  }

  logChatGpt("fill-file", {
    ms: Date.now() - started,
    ready: false,
    snapshot: getComposerSnapshot(),
  });
  return false;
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
  if (document.execCommand("insertText", false, prompt) && promptLooksSet(prompt)) {
    dispatchInputEvents(editableRoot);
    return true;
  }

  return promptLooksSet(prompt);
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
    timeoutMs: 8000,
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
  if (prompt.length <= LOCAL_INSERT_MAX_CHARS && promptLooksSet(prompt)) {
    logChatGpt("fill:already-set", { ms: 0, snapshot: getComposerSnapshot() });
    return;
  }

  if (prompt.length <= LOCAL_INSERT_MAX_CHARS) {
    const local = setPromptValueLocal(prompt);
    logChatGpt("fill-local", { ms: Date.now() - started, ok: local, snapshot: getComposerSnapshot() });
    if (local || promptLooksSet(prompt)) return;
    const inserted = await cdpInsertPrompt(prompt);
    if (inserted || promptLooksSet(prompt)) return;
    throw new Error("Unable to set prompt text (composer not accepting input).");
  }

  const attached = await attachPromptAsFile(prompt);
  if (attached || hasPromptFileReady()) return;

  // Last resort: CDP insert (can freeze ProseMirror on huge prompts, but better than stuck).
  logChatGpt("fill-file:fallback-cdp", { ms: Date.now() - started, chars: prompt.length });
  const inserted = await cdpInsertPrompt(prompt);
  if (inserted || promptLooksSet(prompt)) return;

  throw new Error("Unable to attach prompt file (composer not accepting input).");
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
  const waitMs = 10_000;
  logChatGpt("wait-send", {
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

  if (hasPromptFileAttachment()) await sleep(1000);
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
