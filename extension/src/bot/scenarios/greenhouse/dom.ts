// Greenhouse-specific DOM helpers. Everything here is scoped to the Greenhouse
// application form markup so other scenarios stay independent.

import {
  degreeLevelSearchTerm,
  SCHOOL_MATCH_MIN_SCORE,
  schoolCatalogName,
  schoolOptionScore,
  schoolSearchTerms,
} from "./profileMap";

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

function checkboxOptionLabel(input: HTMLInputElement): string {
  const wrapperLabel = input.closest(".checkbox__wrapper")?.querySelector("label");
  return (wrapperLabel?.textContent ?? "").trim();
}

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Check one or more boxes inside a Greenhouse checkbox fieldset by visible option label. */
export function checkCheckboxGroup(id: string, value: string | string[]): boolean {
  const group = document.getElementById(id);
  if (!group) return false;

  const wanted = (Array.isArray(value) ? value : [value]).map(normalizeChoice).filter(Boolean);
  if (wanted.length === 0) return false;

  const inputs = Array.from(group.querySelectorAll<HTMLInputElement>("input[type='checkbox']:not([disabled])"));
  for (const input of inputs) {
    const label = normalizeChoice(checkboxOptionLabel(input));
    const matched = wanted.some((choice) => label === choice || label.includes(choice) || choice.includes(label));
    if (matched && !input.checked) input.click();
  }

  return inputs.some((input) => input.checked);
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

/** Open the flyout and return available option labels (waits up to 5s for lazy-loaded menus). */
export async function extractReactSelectOptions(id: string): Promise<string[]> {
  const opened = await openReactSelectMenu(id);
  if (!opened) return [];

  const waitMs = 5000;
  const pollMs = 200;
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    const options = readReactSelectOptions(id);
    if (options.length > 0) {
      await closeReactSelectMenu(id);
      return options;
    }
    await sleep(pollMs);
  }

  const options = readReactSelectOptions(id);
  await closeReactSelectMenu(id);
  return options;
}

/** Focus a searchable react-select and clear any stale menu/error state. */
function prepareSearchableReactSelect(input: HTMLInputElement): boolean {
  const shell = input.closest(".select-shell");
  if (!shell) return false;
  input.focus();
  document.activeElement?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true })
  );
  input.focus();
  return true;
}

const SEARCH_CHAR_DELAY_MS = 80;
const SEARCH_MENU_WAIT_MS = 5000;
const SEARCH_MENU_POLL_MS = 200;

/** Type into a combobox using keyboard/input events only (no direct value assignment). */
export function dispatchInputEvents(el: HTMLElement): void {
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

export async function typeTextIncrementally(
  input: HTMLInputElement,
  text: string,
): Promise<void> {
  const delay = 45;
  input.focus();
  input.click();

  const proto = window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;

  let built = "";
  if (setter) setter.call(input, "");
  else input.value = "";
  input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
  await sleep(SEARCH_CHAR_DELAY_MS);

  for (const char of text) {
    built += char;
    if (setter) setter.call(input, built);
    else input.value = built;
    input.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        cancelable: true,
        inputType: "insertText",
        data: char,
      })
    );
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: char, bubbles: true, cancelable: true })
    );
    input.dispatchEvent(
      new KeyboardEvent("keyup", { key: char, bubbles: true, cancelable: true })
    );
    await sleep(delay);
  }

  dispatchInputEvents(input);
}

/** React-selects that need typed search (async / lazy-loaded option lists). */
export function isSearchableReactSelect(id: string): boolean {
  return (
    id === "candidate-location" ||
    /^(school|degree|discipline)--\d+$/.test(id)
  );
}

/**
 * Check Greenhouse employment "Current role" (fieldset or single checkbox).
 * End-date controls disable once this is checked.
 */
export function checkCurrentRole(index: number): boolean {
  const id = `current-role-${index}`;
  if (checkboxChecked(id)) return true;

  const group = document.getElementById(id);
  if (group) {
    const input =
      group instanceof HTMLInputElement && group.type === "checkbox"
        ? group
        : group.querySelector<HTMLInputElement>("input[type='checkbox']:not([disabled])");
    if (input) {
      if (!input.checked) input.click();
      return input.checked;
    }
  }

  return checkCheckboxGroup(id, "Current role") || checkCheckboxGroup(id, "current");
}

/** Fill a react-select using search or static option matching as appropriate. */
export async function fillReactSelectField(id: string, value: string): Promise<boolean> {
  if (!isSearchableReactSelect(id)) {
    return fillReactSelect(id, value);
  }

  // School catalogs use punctuation that resume names often omit (" - ").
  if (/^school--\d+$/.test(id)) {
    // Score against the catalog name so "Penn State" can match "Pennsylvania State University".
    const wanted = schoolCatalogName(value);
    for (const term of schoolSearchTerms(value)) {
      if (await fillReactSelectBySearch(id, term, { wanted })) return true;
    }
    return false;
  }

  const ok = await fillReactSelectBySearch(id, value);
  if (ok) return true;

  // Discipline option lists are sparse for many majors — retry with a broad term.
  if (/^discipline--\d+$/.test(id) && value.trim().toLowerCase() !== "computer") {
    return fillReactSelectBySearch(id, "Computer");
  }

  // Degree lists often lack exact resume strings — retry by Master/Bachelor level.
  if (/^degree--\d+$/.test(id)) {
    const level = degreeLevelSearchTerm(value);
    if (level) {
      return fillReactSelectBySearch(id, level, {
        skipOption: (text) => /business administration/i.test(text),
      });
    }
  }

  return false;
}

function optionLabel(el: HTMLElement): string {
  return (el.textContent ?? "").trim();
}

function reactSelectNoResults(id: string): boolean {
  const listbox = listboxFor(id);
  const root = listbox ?? comboboxShell(id);
  if (!root) return false;
  if (root.querySelector(".select__menu-notice--no-options, .select__no-options")) return true;
  const notice = root.querySelector(".select__menu-notice");
  const text = (notice?.textContent ?? "").trim().toLowerCase();
  return /no options|no results/.test(text);
}

const SEARCH_MATCH_SETTLE_MS = 400;

/**
 * Async react-select (e.g. candidate-location, school--0, degree--0): focus, type a
 * search string, wait for options to load, then pick the first result — or the
 * closest match when `wanted` is provided (school names).
 */
export async function fillReactSelectBySearch(
  id: string,
  searchText: string,
  options?: { skipOption?: (text: string) => boolean; wanted?: string }
): Promise<boolean> {
  if (reactSelectHasValue(id)) return true;

  const input = document.getElementById(id);
  if (!(input instanceof HTMLInputElement)) return false;

  if (!prepareSearchableReactSelect(input)) return false;
  await sleep(150);

  await typeTextIncrementally(input, searchText);

  const skipOption = options?.skipOption;
  const wanted = options?.wanted?.trim();
  const deadline = Date.now() + SEARCH_MENU_WAIT_MS;
  let chosen: HTMLElement | null = null;
  let bestScore = 0;
  let foundAt: number | null = null;

  while (Date.now() < deadline) {
    const listbox = listboxFor(id);
    if (listbox) {
      const menuOptions = Array.from(listbox.querySelectorAll<HTMLElement>("[role='option']")).filter(
        (o) => {
          const text = optionLabel(o);
          if (!text) return false;
          if (skipOption?.(text)) return false;
          return true;
        }
      );

      if (wanted) {
        for (const option of menuOptions) {
          const score = schoolOptionScore(optionLabel(option), wanted);
          if (score > bestScore) {
            bestScore = score;
            chosen = option;
            foundAt = foundAt ?? Date.now();
          }
        }
        if (bestScore >= 0.999) break;
        if (
          bestScore >= SCHOOL_MATCH_MIN_SCORE &&
          foundAt != null &&
          Date.now() - foundAt >= SEARCH_MATCH_SETTLE_MS
        ) {
          break;
        }
      } else if (menuOptions.length > 0) {
        chosen = menuOptions[0];
        break;
      }
    }

    if (reactSelectNoResults(id)) break;
    await sleep(SEARCH_MENU_POLL_MS);
  }

  if (wanted && bestScore < SCHOOL_MATCH_MIN_SCORE) chosen = null;

  if (!chosen) {
    await closeReactSelectMenu(id);
    return false;
  }

  dispatchMouseClick(chosen);
  await sleep(200);
  return reactSelectHasValue(id);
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

/** Attach a File (bytes supplied by the side panel) to a Greenhouse file input. */
function attachFileToInput(fieldId: string, dataBase64: string, filename: string): boolean {
  const input = document.getElementById(fieldId);
  if (!(input instanceof HTMLInputElement) || input.type !== "file") return false;
  try {
    const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
    const file = new File([bytes], filename, { type: "application/pdf" });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  } catch {
    return false;
  }
}

/** Attach a resume File (bytes supplied by the side panel) to a file input. */
export function attachResumeFile(
  dataBase64: string,
  filename: string,
  fieldId = "resume"
): boolean {
  if (fileInputHasValue(fieldId)) return true;
  return attachFileToInput(fieldId, dataBase64, filename || "resume.pdf");
}

/** Attach a generated cover-letter PDF to input#cover_letter. */
export function attachCoverLetterFile(dataBase64: string, filename: string): boolean {
  if (fileInputHasValue("cover_letter")) return true;
  return attachFileToInput("cover_letter", dataBase64, filename || "cover letter.pdf");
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
  if (el instanceof HTMLInputElement) return el.checked;
  return Boolean(
    el?.querySelector<HTMLInputElement>("input[type='checkbox']:checked")
  );
}

/** True when Greenhouse's file-upload widget shows an attached filename. */
function greenhouseFileUploadShowsFilename(fieldId: string): boolean {
  const upload = resumeUploadWidget(fieldId);
  if (!upload) return false;
  const filename = upload.querySelector(".file-upload__filename p");
  return (filename?.textContent ?? "").trim().length > 0;
}

/** Greenhouse resume upload container (persists while input#resume is temporarily removed). */
export function resumeUploadWidget(fieldId = "resume"): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[aria-labelledby="upload-label-${fieldId}"].file-upload`);
}

/** Resume is required when the file input or upload widget is present in the form. */
export function resumeFieldInForm(form: HTMLFormElement): boolean {
  return (
    form.querySelector("input#resume[type='file']") != null ||
    form.querySelector('[aria-labelledby="upload-label-resume"].file-upload') != null
  );
}

function fileUploadFieldId(upload: HTMLElement): string {
  const input = upload.querySelector<HTMLInputElement>('input[type="file"]');
  if (input?.id) return input.id;
  const labelledBy = upload.getAttribute("aria-labelledby") ?? "";
  return labelledBy.replace(/^upload-label-/, "").trim();
}

function fileUploadLabel(upload: HTMLElement): string {
  const labelEl =
    upload.querySelector(".upload-label") ??
    document.getElementById(upload.getAttribute("aria-labelledby") ?? "");
  return (labelEl?.textContent ?? "").replace(/\*/g, "").trim();
}

function isRequiredFileUpload(upload: HTMLElement): boolean {
  if (upload.getAttribute("aria-required") === "true") return true;
  if (upload.querySelector(".required")) return true;
  const input = upload.querySelector<HTMLInputElement>('input[type="file"]');
  return input?.required === true;
}

/**
 * Required custom question file uploads (not the standard `#resume` /
 * `#cover_letter` widgets). Includes transcripts and other document asks,
 * plus resume-labeled extras.
 */
export function questionFileFieldsInForm(
  form: HTMLFormElement
): { id: string; label: string }[] {
  const results: { id: string; label: string }[] = [];
  for (const upload of form.querySelectorAll<HTMLElement>(".file-upload")) {
    if (!isRequiredFileUpload(upload)) continue;
    const id = fileUploadFieldId(upload);
    if (!id || id === "resume" || id === "cover_letter") continue;
    const label = fileUploadLabel(upload);
    results.push({ id, label: label || "File upload" });
  }
  return results;
}

/** Required cover letter upload widget (aria-required / required marker). */
export function coverLetterFieldInForm(form: HTMLFormElement): boolean {
  const upload = form.querySelector<HTMLElement>(
    '[aria-labelledby="upload-label-cover_letter"].file-upload'
  );
  if (!upload) return false;
  if (upload.getAttribute("aria-required") === "true") return true;
  if (upload.querySelector(".required")) return true;
  const input = form.querySelector<HTMLInputElement>("input#cover_letter[type='file']");
  return input?.required === true;
}

export function fileInputHasValue(id: string): boolean {
  // Greenhouse removes the file input during upload; filename UI means done.
  if (id === "resume" || id === "cover_letter") {
    return greenhouseFileUploadShowsFilename(id);
  }
  const el = document.getElementById(id);
  if (el instanceof HTMLInputElement && (el.files?.length ?? 0) > 0) return true;
  return greenhouseFileUploadShowsFilename(id);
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
