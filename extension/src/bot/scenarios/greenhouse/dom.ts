// Greenhouse-specific DOM helpers. Everything here is scoped to the Greenhouse
// application form markup so other scenarios stay independent.

export const GREENHOUSE_FORM_SELECTOR = "form#application-form";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getForm(): HTMLFormElement | null {
  return document.querySelector<HTMLFormElement>(GREENHOUSE_FORM_SELECTOR);
}

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

/** Label text for a control, read from Greenhouse's `${id}-label` element. */
export function labelFor(id: string): string {
  const el = document.getElementById(`${id}-label`);
  const text = el?.textContent ?? "";
  return text.replace(/\*/g, "").trim();
}

export function isRequired(el: Element, id: string): boolean {
  if (el.getAttribute("aria-required") === "true") return true;
  if (el instanceof HTMLInputElement && el.required) return true;
  const label = document.getElementById(`${id}-label`);
  if (label?.querySelector("span[aria-hidden='true']")) return true;
  return false;
}

/** Set a native input/textarea value so React's onChange fires. */
export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

export function fillNativeInput(id: string, value: string): boolean {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement)) return false;
  el.focus();
  setNativeValue(el, value);
  el.blur();
  return true;
}

export function checkBox(id: string): boolean {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLInputElement)) return false;
  if (!el.checked) el.click();
  return el.checked;
}

function comboboxShell(id: string): HTMLElement | null {
  const input = document.getElementById(id);
  return input?.closest(".select-shell") ?? input?.closest(".select") ?? null;
}

function toggleButtonFor(id: string): HTMLElement | null {
  const shell = comboboxShell(id);
  return shell?.querySelector<HTMLElement>(".select__indicators button[aria-label='Toggle flyout']") ?? null;
}

/** Dispatch mousedown/mouseup/click — opens Greenhouse react-select flyout. */
export function dispatchMouseClick(el: Element): void {
  ["mousedown", "mouseup", "click"].forEach((type) => {
    el.dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true, view: window, button: 0 })
    );
  });
}

/** True when the react-select flyout is currently open. */
export function isReactSelectOpen(id: string): boolean {
  const input = document.getElementById(id);
  if (!input) return false;
  if (input.getAttribute("aria-expanded") === "true") return true;
  return listboxFor(id) != null;
}

const OPEN_ATTEMPTS = 3;
const OPEN_POLLS = 10;
const OPEN_POLL_MS = 80;

/**
 * Open a react-select flyout. The toggle *toggles*, so a blind click can close
 * an already-open menu. We therefore: (1) no-op if it's already open, and
 * (2) click then verify, retrying the toggle a few times in case a click landed
 * mid-transition and closed it.
 */
export async function openReactSelectMenu(id: string): Promise<boolean> {
  const input = document.getElementById(id);
  if (!(input instanceof HTMLInputElement)) return false;
  if (isReactSelectOpen(id)) return true;

  for (let attempt = 0; attempt < OPEN_ATTEMPTS; attempt++) {
    const toggle = toggleButtonFor(id);
    if (toggle) {
      dispatchMouseClick(toggle);
    } else {
      input.focus();
      dispatchMouseClick(input);
    }

    for (let i = 0; i < OPEN_POLLS; i++) {
      await sleep(OPEN_POLL_MS);
      if (isReactSelectOpen(id)) return true;
    }
    // Still closed — the click may have toggled a transiently-open menu shut.
    // Wait a beat and try the toggle again.
    await sleep(OPEN_POLL_MS);
  }
  return isReactSelectOpen(id);
}

/** Close the flyout (Escape on the input), falling back to the toggle. */
export async function closeReactSelectMenu(id: string): Promise<void> {
  if (!isReactSelectOpen(id)) return;
  const input = document.getElementById(id);

  input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  for (let i = 0; i < OPEN_POLLS; i++) {
    await sleep(OPEN_POLL_MS);
    if (!isReactSelectOpen(id)) return;
  }

  // Escape didn't take — toggle it shut.
  const toggle = toggleButtonFor(id);
  if (toggle && isReactSelectOpen(id)) {
    dispatchMouseClick(toggle);
    for (let i = 0; i < OPEN_POLLS; i++) {
      await sleep(OPEN_POLL_MS);
      if (!isReactSelectOpen(id)) return;
    }
  }
}

function listboxFor(id: string): HTMLElement | null {
  const input = document.getElementById(id);
  if (!input) return null;
  const listboxId = input.getAttribute("aria-controls");
  if (listboxId) {
    const lb = document.getElementById(listboxId);
    if (lb) return lb;
  }
  return comboboxShell(id)?.querySelector<HTMLElement>("[role='listbox']") ?? null;
}

/** Read option labels from an open react-select listbox. */
export function readReactSelectOptions(id: string): string[] {
  const listbox = listboxFor(id);
  const options = listbox
    ? Array.from(listbox.querySelectorAll<HTMLElement>("[role='option']"))
    : Array.from(document.querySelectorAll<HTMLElement>(".select__menu .select__option"));
  return options.map((o) => (o.textContent ?? "").trim()).filter(Boolean);
}

/** Open the flyout and return available option labels. */
export async function extractReactSelectOptions(id: string): Promise<string[]> {
  const opened = await openReactSelectMenu(id);
  if (!opened) return [];
  await sleep(200);
  const options = readReactSelectOptions(id);
  await closeReactSelectMenu(id);
  return options;
}

/**
 * Greenhouse react-select: open flyout, click the best matching option, and
 * confirm the flyout closed with a value applied.
 */
export async function fillReactSelect(id: string, value: string): Promise<boolean> {
  const opened = await openReactSelectMenu(id);
  if (!opened) return false;
  await sleep(200);

  const wanted = value.trim().toLowerCase();
  const listbox = listboxFor(id);
  const options = listbox
    ? Array.from(listbox.querySelectorAll<HTMLElement>("[role='option']"))
    : Array.from(document.querySelectorAll<HTMLElement>(".select__menu [role='option']"));

  const match =
    options.find((o) => (o.textContent ?? "").trim().toLowerCase() === wanted) ??
    options.find((o) => (o.textContent ?? "").trim().toLowerCase().includes(wanted)) ??
    options[0];
  if (!match) {
    await closeReactSelectMenu(id);
    return false;
  }

  dispatchMouseClick(match);
  await sleep(200);
  // Selecting normally closes the flyout; make sure it isn't left open.
  await closeReactSelectMenu(id);
  return reactSelectHasValue(id);
}

/** Attach a resume File (bytes supplied by the side panel) to the file input. */
export function attachResumeFile(dataBase64: string, filename: string): boolean {
  const input = document.getElementById("resume");
  if (!(input instanceof HTMLInputElement)) return false;
  try {
    const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
    const file = new File([bytes], filename || "resume.pdf", { type: "application/pdf" });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  } catch {
    return false;
  }
}

export function clickSubmit(): boolean {
  const form = getForm();
  const btn = form?.querySelector<HTMLButtonElement>("button[type='submit'], input[type='submit']");
  if (!btn) return false;
  btn.click();
  return true;
}

// --- value inspection (for validation; read-only, no filling) --------------

export function nativeInputHasValue(id: string): boolean {
  const el = document.getElementById(id);
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    return el.value.trim().length > 0;
  }
  return false;
}

export function checkboxChecked(id: string): boolean {
  const el = document.getElementById(id);
  return el instanceof HTMLInputElement ? el.checked : false;
}

export function fileInputHasValue(id: string): boolean {
  const el = document.getElementById(id);
  return el instanceof HTMLInputElement ? (el.files?.length ?? 0) > 0 : false;
}

/** True when a react-select has a chosen value (single or multi). */
export function reactSelectHasValue(id: string): boolean {
  const shell = comboboxShell(id);
  if (!shell) return false;
  const single = shell.querySelector<HTMLElement>(".select__single-value");
  if (single && (single.textContent ?? "").trim().length > 0) return true;
  return shell.querySelector(".select__multi-value") != null;
}

// --- email verification (post-submit security code) -----------------------

export function hasEmailVerification(): boolean {
  return Boolean(document.querySelector("#email-verification, .email-verification #email-verification"));
}

const SECURITY_INPUT_COUNT = 8;

export function fillSecurityCode(code: string): boolean {
  const chars = code.trim().slice(0, SECURITY_INPUT_COUNT).split("");
  if (chars.length !== SECURITY_INPUT_COUNT) return false;

  for (let i = 0; i < SECURITY_INPUT_COUNT; i++) {
    const el = document.getElementById(`security-input-${i}`);
    if (!(el instanceof HTMLInputElement)) return false;
    el.focus();
    setNativeValue(el, chars[i] ?? "");
    el.blur();
  }
  return true;
}

export function securityCodeValid(): boolean {
  for (let i = 0; i < SECURITY_INPUT_COUNT; i++) {
    const el = document.getElementById(`security-input-${i}`);
    if (!(el instanceof HTMLInputElement) || el.value.trim().length !== 1) return false;
  }
  return true;
}
