// Ashby ATS (jobs.ashbyhq.com) DOM helpers. Scoped to Ashby's application-form
// markup so other scenarios stay independent.

import type { BotEducationItem } from "../../types";
import { isCurrentEducation, parseYearMonth } from "./profileMap";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

/** The application form container (fields + submit button). */
export function getFormRoot(): Element | null {
  return (
    document.querySelector("#form") ??
    document.querySelector("[aria-labelledby='form']")
  );
}

export function hasApplyForm(): boolean {
  if (hasApplySuccess()) return false;
  const root = getFormRoot();
  if (!root) return false;
  return fieldRows(root).length > 0 || getSubmitButton() != null;
}

/** Post-submit confirmation — Ashby shows a success status container after submit. */
export function hasApplySuccess(): boolean {
  const container = document.querySelector("#form .ashby-application-form-success-container");
  if (!container) return false;
  const heading = container.querySelector("h2");
  return /^success$/i.test((heading?.textContent ?? "").trim());
}

/** Job removed, posting closed, or invalid job id (Ashby "Job not found" / "Page not found"). */
export function isClosedPage(): boolean {
  const title = document.querySelector("h1");
  const titleText = (title?.textContent ?? "").trim();
  if (/^job not found$/i.test(titleText) || /^page not found$/i.test(titleText)) return true;

  const text = bodyText();
  return (
    /no longer accepting applications|this (job|posting) is (closed|no longer)|position (has been )?closed/i.test(
      text
    ) ||
    /job (not found|no longer available|posting not found)/i.test(text) ||
    /the (job|page) you requested was not found/i.test(text)
  );
}

/** Field rows: direct entries and fieldset-based radio/checkbox groups. */
export function fieldRows(root: Element): Element[] {
  const rows = new Set<Element>();

  for (const el of root.querySelectorAll<HTMLElement>(".ashby-application-form-field-entry")) {
    rows.add(el);
  }

  for (const fieldset of root.querySelectorAll<HTMLElement>('fieldset[class*="fieldEntry"]')) {
    rows.add(fieldset.closest<HTMLElement>("[data-field-path]") ?? fieldset);
  }

  return Array.from(rows);
}

/** Stable identifier for a row (data-field-path is a system key or question uuid). */
export function fieldPath(row: Element): string {
  if (row.hasAttribute("data-field-path")) {
    return row.getAttribute("data-field-path") ?? "";
  }
  return row.closest("[data-field-path]")?.getAttribute("data-field-path") ?? "";
}

export function labelEl(row: Element): HTMLLabelElement | null {
  return row.querySelector<HTMLLabelElement>(".ashby-application-form-question-title");
}

function normalizeFieldText(text: string): string {
  return text
    .replace(/\*/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Question title text. Ashby consent checkboxes often leave the title empty and
 * put the full consent copy on the option label — fall back to that.
 */
export function normalizedLabel(row: Element): string {
  const fromTitle = normalizeFieldText(labelEl(row)?.textContent ?? "");
  if (fromTitle) return fromTitle;

  const checkboxOptions = extractCheckboxOptions(row);
  if (checkboxOptions.length === 1) return checkboxOptions[0];

  const radioOptions = extractRadioOptions(row);
  if (radioOptions.length === 1) return radioOptions[0];

  return "";
}

export function normalizedDescription(row: Element): string {
  const description = row.querySelector(".ashby-application-form-question-description");
  return (description?.textContent ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isRequiredRow(row: Element): boolean {
  const label = labelEl(row);
  if (label?.classList.contains("_required_f7cvd_91")) return true;
  if (label && /_required_/.test(label.className)) return true;
  return row.querySelector("input[required], textarea[required], select[required]") != null;
}

/** Main question input linked from the field label's `for` attribute. */
function primaryFieldInput(row: Element): HTMLInputElement | HTMLTextAreaElement | null {
  const label = labelEl(row);
  const forId = label?.getAttribute("for");
  if (forId) {
    const el = row.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${CSS.escape(forId)}`);
    if (el) return el;
  }
  // Ashby location combobox: label `for` may not match the input id.
  return row.querySelector<HTMLInputElement>('input[role="combobox"]');
}

function autocompleteInput(row: Element): HTMLInputElement | null {
  const primary = primaryFieldInput(row);
  if (primary instanceof HTMLInputElement && primary.getAttribute("role") === "combobox") {
    return primary;
  }
  return row.querySelector<HTMLInputElement>('input[role="combobox"]');
}

type RowControl =
  | "text"
  | "textarea"
  | "file"
  | "select"
  | "yesno"
  | "checkbox"
  | "radio"
  | "autocomplete"
  | "combobox"
  | "date"
  | "education";

function isLocationAutocomplete(row: Element): boolean {
  if (fieldPath(row) === "_systemfield_location") return true;
  return normalizedLabel(row).toLowerCase() === "location";
}

/** Ashby Education History repeatable block (nested school / degree / dates). */
export function isEducationHistoryRow(row: Element): boolean {
  if (fieldPath(row) === "_systemfield_education_history") return true;
  return /^education history$/i.test(normalizedLabel(row));
}

/** Ashby react-datepicker (availability / start date questions). */
export function isDatePickerRow(row: Element): boolean {
  return (
    row.querySelector(".react-datepicker-wrapper, .react-datepicker__input-container") != null
  );
}

export function controlType(row: Element): RowControl | null {
  const primary = primaryFieldInput(row);

  // Before select: education rows nest month/year <select>s.
  if (isEducationHistoryRow(row)) return "education";
  if (row.querySelector("textarea")) return "textarea";
  if (row.querySelector('input[type="file"]')) return "file";
  if (row.querySelector("select")) return "select";
  if (isDatePickerRow(row)) return "date";
  if (autocompleteInput(row)) {
    return isLocationAutocomplete(row) ? "autocomplete" : "combobox";
  }
  // Phone fields may nest SMS-consent radios; the labeled tel/text input is primary.
  if (
    primary instanceof HTMLInputElement &&
    (["text", "email", "tel", "url", "number"].includes(primary.type) || !primary.type)
  ) {
    return "text";
  }
  // Ashby yes/no: two buttons backed by a hidden checkbox input.
  if (row.querySelector('[class*="yesno"]')) return "yesno";
  if (row.querySelector('input[type="radio"]')) return "radio";
  if (row.querySelector('input[type="checkbox"]')) return "checkbox";
  if (
    row.querySelector(
      'input[type="text"], input[type="email"], input[type="tel"], input[type="url"], input[type="number"], input:not([role="combobox"]):not([type])'
    )
  ) {
    return "text";
  }
  return null;
}

function formatValueForInput(el: HTMLInputElement | HTMLTextAreaElement, value: string): string {
  if (el instanceof HTMLInputElement && el.type === "number") {
    return value.replace(/\D/g, "");
  }
  return value;
}

function isPlaceholderAnswer(value: string): boolean {
  return /^(n\/?a|none|null|undefined|-)$/i.test(value.trim());
}

/** Ashby DatePicker expects a real calendar date (typically mm/dd/yyyy). */
function isDateLikeValue(value: string): boolean {
  const v = value.trim();
  if (!v || isPlaceholderAnswer(v)) return false;
  if (/^(immediately|asap|soon|now|tbd|flexible)$/i.test(v)) return false;
  // mm/dd/yyyy or m/d/yyyy
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(v)) return true;
  // yyyy-mm-dd
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return true;
  return false;
}

/** True when a typed answer is usable for this input (rejects N/A for url/email/…). */
function isAcceptableTextValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  value: string,
  row?: Element
): boolean {
  const v = value.trim();
  if (!v || v === "NaN") return false;
  if (row && isDatePickerRow(row)) return isDateLikeValue(v);
  if (!(el instanceof HTMLInputElement)) return true;
  if (["url", "email", "tel", "number"].includes(el.type) && isPlaceholderAnswer(v)) {
    return false;
  }
  if (el.type === "url") {
    try {
      const parsed = new URL(v);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }
  if (el.type === "email") {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  }
  return true;
}

function textInput(row: Element): HTMLInputElement | HTMLTextAreaElement | null {
  return (
    primaryFieldInput(row) ??
    row.querySelector<HTMLInputElement>(
      ".react-datepicker__input-container input, .react-datepicker-wrapper input"
    ) ??
    row.querySelector<HTMLTextAreaElement>("textarea") ??
    row.querySelector<HTMLInputElement>(
      'input[type="text"], input[type="email"], input[type="tel"], input[type="url"], input[type="number"], input:not([type]):not([role="combobox"])'
    )
  );
}

/** HTML `input.type` for text-like Ashby fields (`url`, `email`, `tel`, `number`, `text`). */
export function htmlTextInputType(row: Element): string {
  const el = textInput(row);
  if (el instanceof HTMLInputElement) return el.type || "text";
  return "text";
}

export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

export function fillTextInput(row: Element, value: string): boolean {
  const el = textInput(row);
  if (!el) return false;
  const formatted = formatValueForInput(el, value);
  if (!isAcceptableTextValue(el, formatted, row)) return false;
  el.focus();
  setNativeValue(el, formatted);
  el.blur();
  return true;
}

export function nativeInputHasValue(row: Element): boolean {
  const el = textInput(row);
  const v = (el?.value ?? "").trim();
  if (!el || !v || v === "NaN") return false;
  return isAcceptableTextValue(el, v, row);
}

// --- yes/no button group ---------------------------------------------------

function yesnoButtons(row: Element): HTMLButtonElement[] {
  const group = row.querySelector('[class*="yesno"]') ?? row;
  return Array.from(group.querySelectorAll<HTMLButtonElement>('button[class*="option"], button'));
}

export function extractYesNoOptions(row: Element): string[] {
  return yesnoButtons(row)
    .map((b) => (b.textContent ?? "").trim())
    .filter(Boolean);
}

function yesnoCheckbox(row: Element): HTMLInputElement | null {
  return row.querySelector<HTMLInputElement>('input[type="checkbox"]');
}

/** A yes/no option is selected when its button is marked active/selected. */
export function yesnoHasValue(row: Element): boolean {
  const active = yesnoButtons(row).some(
    (b) =>
      b.getAttribute("aria-pressed") === "true" ||
      b.getAttribute("aria-checked") === "true" ||
      b.getAttribute("data-state") === "checked" ||
      /_selected_|_active_|_checked_/.test(b.className)
  );
  if (active) return true;
  const cb = yesnoCheckbox(row);
  return cb ? cb.checked : false;
}

export function fillYesNo(row: Element, value: string): boolean {
  if (yesnoHasValue(row)) return true;
  const wanted = value.trim().toLowerCase();
  const buttons = yesnoButtons(row);
  const match =
    buttons.find((b) => (b.textContent ?? "").trim().toLowerCase() === wanted) ??
    buttons.find((b) => (b.textContent ?? "").trim().toLowerCase().includes(wanted)) ??
    buttons[0];
  if (!match) return false;
  match.click();
  return true;
}

// --- radio (fieldset) ------------------------------------------------------

function optionLabelForInput(input: HTMLInputElement, row: Element): string {
  const id = input.id;
  const label = id ? row.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(id)}"]`) : null;
  return (label?.textContent ?? input.name ?? "").replace(/\s+/g, " ").trim();
}

export function extractRadioOptions(row: Element): string[] {
  return Array.from(row.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
    .map((input) => optionLabelForInput(input, row))
    .filter(Boolean);
}

export function radioHasValue(row: Element): boolean {
  return Array.from(row.querySelectorAll<HTMLInputElement>('input[type="radio"]')).some(
    (input) => input.checked
  );
}

export function fillRadio(row: Element, value: string): boolean {
  if (radioHasValue(row)) return true;

  const wanted = value.trim().toLowerCase();
  const inputs = Array.from(row.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  const match =
    inputs.find((input) => optionLabelForInput(input, row).toLowerCase() === wanted) ??
    inputs.find((input) => {
      const label = optionLabelForInput(input, row).toLowerCase();
      return label.includes(wanted) || wanted.includes(label);
    }) ??
    inputs[0];

  if (!match) return false;
  if (!match.checked) {
    const label = match.id
      ? row.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(match.id)}"]`)
      : null;
    (label ?? match).click();
  }
  return match.checked;
}

// --- checkbox (single / group) ---------------------------------------------

export function extractCheckboxOptions(row: Element): string[] {
  return Array.from(row.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
    .map((input) => optionLabelForInput(input, row))
    .filter(Boolean);
}

/**
 * Single acknowledgment / consent checkbox that should be checked without Q&A.
 * Ashby often renders these with an empty question title and the consent text
 * only on the option label (e.g. "By checking this box, you consent…").
 */
export function isAutoCheckCheckbox(row: Element): boolean {
  if (controlType(row) !== "checkbox") return false;
  if (isMultiCheckboxRow(row)) return false;
  const options = extractCheckboxOptions(row);
  if (options.length !== 1) return false;

  const title = normalizeFieldText(labelEl(row)?.textContent ?? "");
  if (!title) return true;

  const text = `${title} ${options[0]}`.toLowerCase();
  return /consent|agree|acknowledge|by checking|terms (of|and)|privacy|policy|authorize|permission/.test(
    text
  );
}

/** Multiple checkboxes where several options may be selected. */
export function isMultiCheckboxRow(row: Element): boolean {
  const count = row.querySelectorAll('input[type="checkbox"]').length;
  if (count <= 1) return false;
  // Use the question title only — avoiding option-label fallback which can be long.
  const label = normalizeFieldText(labelEl(row)?.textContent ?? "").toLowerCase();
  if (/check only one|select only one|choose only one/i.test(label)) return false;
  return true;
}

export function checkboxHasValue(row: Element): boolean {
  return Array.from(row.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).some(
    (input) => checkboxInputIsChecked(input)
  );
}

function checkboxInputIsChecked(input: HTMLInputElement): boolean {
  if (input.checked) return true;
  const container = input.closest<HTMLElement>("[data-disabled], [data-state], [aria-checked]");
  if (!container) return false;
  return (
    container.getAttribute("aria-checked") === "true" ||
    container.getAttribute("data-state") === "checked" ||
    container.getAttribute("data-checked") === "true"
  );
}

function clickCheckboxInput(input: HTMLInputElement, row: Element): void {
  if (checkboxInputIsChecked(input)) return;

  const label = input.id
    ? row.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(input.id)}"]`)
    : null;
  if (label) {
    label.click();
    if (checkboxInputIsChecked(input)) return;
  }

  // Ashby custom checkbox: the clickable surface is the wrapper around the input.
  const container = input.closest<HTMLElement>("[data-disabled]");
  if (container) {
    container.click();
    if (checkboxInputIsChecked(input)) return;
  }

  input.click();
}

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function fillCheckbox(row: Element, value: string): boolean {
  const inputs = Array.from(row.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
  if (inputs.length === 0) return false;
  if (checkboxHasValue(row) && inputs.length === 1) return true;

  const wanted = normalizeChoice(value);
  const match =
    inputs.find((input) => normalizeChoice(optionLabelForInput(input, row)) === wanted) ??
    inputs.find((input) => {
      const label = normalizeChoice(optionLabelForInput(input, row));
      return label.includes(wanted) || wanted.includes(label);
    }) ??
    inputs[0];

  if (!match) return false;
  if (!checkboxInputIsChecked(match)) clickCheckboxInput(match, row);
  return checkboxInputIsChecked(match);
}

export function fillCheckboxGroup(row: Element, value: string | string[]): boolean {
  const wanted = (Array.isArray(value) ? value : [value])
    .flatMap((entry) => String(entry).split(","))
    .map(normalizeChoice)
    .filter(Boolean);
  if (wanted.length === 0) return false;

  const inputs = Array.from(row.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
  for (const choice of wanted) {
    const match =
      inputs.find((input) => normalizeChoice(optionLabelForInput(input, row)) === choice) ??
      inputs.find((input) => {
        const label = normalizeChoice(optionLabelForInput(input, row));
        return label.includes(choice) || choice.includes(label);
      });
    if (match && !checkboxInputIsChecked(match)) clickCheckboxInput(match, row);
  }

  return wanted.every((choice) => {
    const match = inputs.find(
      (input) => normalizeChoice(optionLabelForInput(input, row)) === choice
    );
    return match ? checkboxInputIsChecked(match) : false;
  });
}

// --- select ----------------------------------------------------------------

function nativeSelect(row: Element): HTMLSelectElement | null {
  return row.querySelector<HTMLSelectElement>("select");
}

export function extractSelectOptions(row: Element): string[] {
  const select = nativeSelect(row);
  if (!select) return [];
  return Array.from(select.options)
    .map((o) => o.textContent?.trim() ?? "")
    .filter((t) => t.length > 0 && !/^select\.\.\.$|^select an option$/i.test(t));
}

export function selectHasValue(row: Element): boolean {
  const select = nativeSelect(row);
  if (!select) return false;
  return select.value.trim().length > 0 && !/^select/i.test(select.selectedOptions[0]?.text ?? "");
}

export function fillSelect(row: Element, value: string): boolean {
  const select = nativeSelect(row);
  if (!select) return false;
  const wanted = value.trim().toLowerCase();
  const option =
    Array.from(select.options).find((o) => (o.textContent ?? "").trim().toLowerCase() === wanted) ??
    Array.from(select.options).find((o) =>
      (o.textContent ?? "").trim().toLowerCase().includes(wanted)
    );
  if (!option) return false;
  select.value = option.value;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

// --- file ------------------------------------------------------------------

/** The resume file input (not the "autofill from resume" pane input). */
function resumeFileInput(row: Element): HTMLInputElement | null {
  return row.querySelector<HTMLInputElement>('input[type="file"]');
}

/**
 * True when Ashby's upload widget shows the attached filename AND the upload
 * spinner is gone. While uploading, the name row renders a `loadingSvg`
 * spinner; once done it renders a static file icon and a "Delete file" button.
 */
export function fileUploadComplete(row: Element): boolean {
  const fileBlock = row.querySelector('[class*="_file_"]');
  if (!fileBlock) return false;

  const nameEl = fileBlock.querySelector('[class*="_name_"]');
  const filename = (nameEl?.querySelector("span")?.textContent ?? "").trim();
  if (!filename) return false;

  if (nameEl?.querySelector('.loadingSvg, [class*="loadingIcon"]')) return false;
  return true;
}

/** File selected but Ashby hasn't finished uploading / rendering the filename yet. */
export function fileUploadPending(row: Element): boolean {
  if (fileUploadComplete(row)) return false;
  const input = resumeFileInput(row);
  if (input instanceof HTMLInputElement && (input.files?.length ?? 0) > 0) return true;
  const pendingLayer = row.querySelector(
    '[class*="_pending_"]:not([data-state="hidden"]), [class*="pending"][data-state="visible"]'
  );
  return pendingLayer != null;
}

export function fileInputHasValue(row: Element): boolean {
  return fileUploadComplete(row);
}

export function attachResumeFile(row: Element, dataBase64: string, filename: string): boolean {
  if (fileUploadComplete(row)) return true;
  if (fileUploadPending(row)) return true;

  const input = resumeFileInput(row);
  if (!(input instanceof HTMLInputElement)) return false;
  try {
    const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
    const file = new File([bytes], filename || "resume.pdf", { type: "application/pdf" });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  } catch {
    return false;
  }
}

// --- combobox / location autocomplete ----------------------------------------

function listboxForCombobox(input: HTMLInputElement): HTMLElement | null {
  const id = input.getAttribute("aria-controls");
  if (id) {
    const listbox = document.getElementById(id);
    if (listbox) return listbox;
  }
  return document.querySelector<HTMLElement>('[role="listbox"]');
}

function comboboxOptionText(option: HTMLElement): string {
  return (option.querySelector("span")?.textContent ?? option.textContent ?? "").trim();
}

async function openComboboxMenu(row: Element): Promise<HTMLInputElement | null> {
  const input = autocompleteInput(row);
  if (!input) return null;
  input.focus();
  input.click();
  row.querySelector<HTMLButtonElement>('button[class*="toggleButton"]')?.click();
  await sleep(200);
  return input;
}

async function closeComboboxMenu(input: HTMLInputElement): Promise<void> {
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await sleep(100);
}

export function comboboxHasValue(row: Element): boolean {
  const input = autocompleteInput(row);
  const v = (input?.value ?? "").trim();
  return v.length > 0 && v !== "NaN";
}

export async function extractComboboxOptions(row: Element): Promise<string[]> {
  const input = await openComboboxMenu(row);
  if (!input) return [];

  const deadline = Date.now() + 5000;
  let options: string[] = [];
  while (Date.now() < deadline) {
    const listbox = listboxForCombobox(input);
    if (listbox) {
      options = Array.from(listbox.querySelectorAll<HTMLElement>('[role="option"]'))
        .map(comboboxOptionText)
        .filter(Boolean);
      if (options.length > 0) break;
    }
    await sleep(200);
  }

  await closeComboboxMenu(input);
  return options;
}

/** Open a static-option combobox and pick the best matching list item. */
export async function fillCombobox(row: Element, value: string): Promise<boolean> {
  if (comboboxHasValue(row)) return true;

  const input = await openComboboxMenu(row);
  if (!input) return false;

  const wanted = value.trim().toLowerCase();
  const deadline = Date.now() + 5000;
  let match: HTMLElement | null = null;
  let sawOptions = false;
  while (Date.now() < deadline) {
    const listbox = listboxForCombobox(input);
    if (listbox) {
      const options = Array.from(listbox.querySelectorAll<HTMLElement>('[role="option"]'));
      if (options.length > 0) sawOptions = true;
      match =
        options.find((o) => comboboxOptionText(o).toLowerCase() === wanted) ??
        options.find((o) => comboboxOptionText(o).toLowerCase().includes(wanted)) ??
        options.find((o) => wanted.includes(comboboxOptionText(o).toLowerCase())) ??
        options[0] ??
        null;
      if (match) break;
    }
    await sleep(200);
  }

  if (!match) {
    // Menu opened but no options were available; type to search, then pick first result.
    if (!sawOptions) {
      await typeIncrementally(input, value);
      const typedDeadline = Date.now() + 8000;
      while (Date.now() < typedDeadline) {
        const listbox = listboxForCombobox(input);
        if (listbox) {
          const options = Array.from(listbox.querySelectorAll<HTMLElement>('[role="option"]')).filter(
            (o) => comboboxOptionText(o).length > 0
          );
          if (options.length > 0) {
            match = options[0];
            break;
          }
        }
        await sleep(200);
      }
    }
    if (!match) {
      await closeComboboxMenu(input);
      return false;
    }
  }

  match.click();
  await sleep(300);
  return comboboxHasValue(row);
}

export function autocompleteHasValue(row: Element): boolean {
  return comboboxHasValue(row);
}

async function typeIncrementally(input: HTMLInputElement, text: string): Promise<void> {
  const delay = 45;
  input.focus();
  input.click();

  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  let built = "";
  if (setter) setter.call(input, "");
  else input.value = "";
  input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
  await sleep(80);

  for (const char of text) {
    built += char;
    if (setter) setter.call(input, built);
    else input.value = built;
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: char, bubbles: true, cancelable: true })
    );
    input.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        cancelable: true,
        inputType: "insertText",
        data: char,
      })
    );
    input.dispatchEvent(new KeyboardEvent("keyup", { key: char, bubbles: true, cancelable: true }));
    await sleep(delay);
  }

  input.dispatchEvent(new Event("change", { bubbles: true }));
}

async function clearAutocompleteInput(input: HTMLInputElement): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (setter) setter.call(input, "");
  else input.value = "";
  input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await closeComboboxMenu(input);
}

/** Type a search string, wait for the listbox, then pick the first option. */
async function tryAutocompleteSearch(row: Element, searchText: string): Promise<boolean> {
  const input = autocompleteInput(row);
  if (!input) return false;

  input.focus();
  input.click();
  row.querySelector<HTMLButtonElement>('button[class*="toggleButton"]')?.click();
  await sleep(150);

  await typeIncrementally(input, searchText);

  const deadline = Date.now() + 8000;
  let firstOption: HTMLElement | null = null;
  while (Date.now() < deadline) {
    const listbox = listboxForCombobox(input);
    if (listbox) {
      const options = Array.from(listbox.querySelectorAll<HTMLElement>('[role="option"]')).filter(
        (o) => (o.textContent ?? "").trim().length > 0
      );
      if (options.length > 0) {
        firstOption = options[0];
        break;
      }
    }
    await sleep(200);
  }

  if (!firstOption) {
    // Clear typed text so the field isn't treated as filled without a selection.
    await clearAutocompleteInput(input);
    return false;
  }

  firstOption.click();
  await sleep(300);
  return autocompleteHasValue(row);
}

/**
 * Type a search string, wait for the listbox, then pick the first option.
 * Location: if city/state yields no options, retry with "United States".
 */
export async function fillAutocomplete(row: Element, searchText: string): Promise<boolean> {
  if (autocompleteHasValue(row)) return true;

  if (await tryAutocompleteSearch(row, searchText)) return true;

  if (
    isLocationAutocomplete(row) &&
    searchText.trim().toLowerCase() !== "united states"
  ) {
    return tryAutocompleteSearch(row, "United States");
  }

  return false;
}

// --- overview tab ----------------------------------------------------------

export function isOverviewScene(): boolean {
  const panel =
    document.querySelector("#overview") ??
    document.querySelector('[aria-labelledby="job-overview"]');
  if (!panel) return false;
  const formTab = document.querySelector("#job-application-form");
  return formTab?.getAttribute("aria-selected") !== "true";
}

export function clickApplicationFormTab(): boolean {
  const tab = document.querySelector<HTMLElement>("#job-application-form");
  if (!tab) return false;
  tab.click();
  return true;
}

// --- form correction alert -----------------------------------------------

/** Post-submit failure (e.g. spam flag) — "We couldn't submit your application". */
export function hasApplicationSubmissionFailure(): boolean {
  for (const alert of document.querySelectorAll(
    '.ashby-application-form-failure-container[role="alert"]'
  )) {
    const heading = alert.querySelector("h2");
    if (/couldn't submit your application/i.test(heading?.textContent ?? "")) return true;
    const text = (alert.textContent ?? "").replace(/\s+/g, " ");
    if (/flagged as possible spam/i.test(text)) return true;
  }
  return false;
}

/** Submission reload attempt count from `?retry=` (0 when absent). */
export function getAshbyRetryCount(): number {
  const raw = new URLSearchParams(location.search).get("retry");
  if (!raw) return 0;
  const n = parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/** Navigate to the same page with an updated `retry` query param. */
export function reloadWithAshbyRetry(nextRetry: number): void {
  const url = new URL(location.href);
  url.searchParams.set("retry", String(nextRetry));
  location.href = url.toString();
}

/** Ashby validation banner shown when required fields are missing. */
export function hasFormCorrectionAlert(): boolean {
  for (const alert of document.querySelectorAll('#form [role="alert"]')) {
    if (alert.querySelector('button[class*="errorFieldLink"]')) return true;
    const heading = alert.querySelector("h2");
    if (/form needs corrections/i.test(heading?.textContent ?? "")) return true;
  }
  return false;
}

// --- errors / submit -------------------------------------------------------

export function hasFieldError(row: Element): boolean {
  return Boolean(
    row.querySelector(
      '[class*="error"]:not([class*="errorContainer"]), [aria-invalid="true"], [role="alert"]'
    )
  );
}

export function getSubmitButton(): HTMLButtonElement | null {
  return (
    document.querySelector<HTMLButtonElement>(".ashby-application-form-submit-button") ??
    document.querySelector<HTMLButtonElement>('button[class*="submitButton"]')
  );
}

export function clickSubmit(): boolean {
  const btn = getSubmitButton();
  if (!btn) return false;
  btn.click();
  return true;
}

// --- education history -----------------------------------------------------

function labelIsRequired(label: Element | null): boolean {
  if (!label) return false;
  if (label.classList.contains("_required_f7cvd_91")) return true;
  return /(?:^|\s)_required_/.test(label.className);
}

function educationEntry(row: Element): Element {
  return row.querySelector('[class*="repeatableEducationEntry"]') ?? row;
}

function educationLabelText(label: Element): string {
  return normalizeFieldText(label.textContent ?? "").toLowerCase();
}

/** Labeled sub-block inside the first education entry (School, Degree, dates, …). */
function findEducationSubfield(
  entry: Element,
  match: RegExp
): { label: HTMLLabelElement; block: Element } | null {
  for (const label of entry.querySelectorAll("label")) {
    const text = educationLabelText(label);
    // Skip the top-level "Education History" title if scoped to the whole row.
    if (/^education history$/.test(text)) continue;
    if (!match.test(text)) continue;
    const block =
      label.closest<HTMLElement>('[class*="stack"]') ??
      label.parentElement ??
      label;
    return { label: label as HTMLLabelElement, block };
  }
  return null;
}

function fillSelectElement(select: HTMLSelectElement, value: string): boolean {
  const raw = value.trim();
  if (!raw) return false;
  const wanted = raw.toLowerCase();
  const option =
    Array.from(select.options).find((o) => o.value === raw) ??
    Array.from(select.options).find((o) => (o.textContent ?? "").trim().toLowerCase() === wanted) ??
    Array.from(select.options).find((o) =>
      (o.textContent ?? "").trim().toLowerCase().includes(wanted)
    );
  if (!option || option.disabled || !option.value) return false;
  select.value = option.value;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

function educationMonthYearFilled(block: Element): boolean {
  const selects = Array.from(block.querySelectorAll("select"));
  if (selects.length < 2) return false;
  return selects.every((s) => s.value.trim().length > 0 && !s.options[s.selectedIndex]?.disabled);
}

function fillEducationMonthYear(
  block: Element,
  parsed: { month?: number; year?: number } | null
): boolean {
  if (!parsed) return false;
  const selects = Array.from(block.querySelectorAll("select"));
  if (selects.length < 2) return false;
  let ok = true;
  if (parsed.month != null) {
    ok = fillSelectElement(selects[0], String(parsed.month)) && ok;
  }
  if (parsed.year != null) {
    ok = fillSelectElement(selects[1], String(parsed.year)) && ok;
  }
  return ok;
}

function stillStudentChecked(block: Element): boolean {
  return block.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked === true;
}

function setStillStudent(block: Element, checked: boolean): void {
  const input = block.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (!input || input.checked === checked) return;
  input.click();
}

/** True when every *required* education subfield has a value. */
export function educationHistoryIsFilled(row: Element): boolean {
  const entry = educationEntry(row);

  const school = findEducationSubfield(entry, /^school$/);
  const degree = findEducationSubfield(entry, /^degree$/);
  const major = findEducationSubfield(entry, /^(field of study|major|discipline)$/);
  const start = findEducationSubfield(entry, /^start date$/);
  const end = findEducationSubfield(entry, /^end date$/);
  const stillStudent = findEducationSubfield(entry, /still student/);

  const requiredChecks: Array<() => boolean> = [];

  if (school && labelIsRequired(school.label)) {
    requiredChecks.push(() => comboboxHasValue(school.block));
  }
  if (degree && labelIsRequired(degree.label)) {
    requiredChecks.push(() => nativeInputHasValue(degree.block));
  }
  if (major && labelIsRequired(major.label)) {
    requiredChecks.push(() => nativeInputHasValue(major.block));
  }
  if (start && labelIsRequired(start.label)) {
    requiredChecks.push(() => educationMonthYearFilled(start.block));
  }
  if (end && labelIsRequired(end.label)) {
    requiredChecks.push(
      () =>
        educationMonthYearFilled(end.block) ||
        (stillStudent != null && stillStudentChecked(stillStudent.block))
    );
  }

  // Fallback: required Education History with unmarked School still needs a school.
  if (requiredChecks.length === 0 && school) {
    return comboboxHasValue(school.block);
  }
  if (requiredChecks.length === 0) return false;
  return requiredChecks.every((check) => check());
}

/**
 * Fill only required nested education fields from the tailored resume.
 * Optional degree / major / dates are left alone.
 */
export async function fillEducationHistory(
  row: Element,
  edu: BotEducationItem | null | undefined
): Promise<boolean> {
  if (!isEducationHistoryRow(row)) return false;
  if (educationHistoryIsFilled(row)) return true;
  if (!edu) return false;

  const entry = educationEntry(row);

  const school = findEducationSubfield(entry, /^school$/);
  const degree = findEducationSubfield(entry, /^degree$/);
  const major = findEducationSubfield(entry, /^(field of study|major|discipline)$/);
  const start = findEducationSubfield(entry, /^start date$/);
  const end = findEducationSubfield(entry, /^end date$/);
  const stillStudent = findEducationSubfield(entry, /still student/);

  const anyRequired = [school, degree, major, start, end].some(
    (f) => f && labelIsRequired(f.label)
  );

  const schoolRequired = (school && labelIsRequired(school.label)) || !anyRequired;
  if (schoolRequired && school && !comboboxHasValue(school.block)) {
    const name = edu.school?.trim();
    if (name) await fillAutocomplete(school.block, name);
  }

  if (degree && labelIsRequired(degree.label) && !nativeInputHasValue(degree.block)) {
    const value = edu.degree?.trim();
    if (value) fillTextInput(degree.block, value);
  }

  if (major && labelIsRequired(major.label) && !nativeInputHasValue(major.block)) {
    const value = edu.major?.trim();
    if (value) fillTextInput(major.block, value);
  }

  if (start && labelIsRequired(start.label) && !educationMonthYearFilled(start.block)) {
    fillEducationMonthYear(start.block, parseYearMonth(edu.startDate));
  }

  if (end && labelIsRequired(end.label)) {
    if (isCurrentEducation(edu.endDate) && stillStudent) {
      setStillStudent(stillStudent.block, true);
    } else if (!educationMonthYearFilled(end.block)) {
      fillEducationMonthYear(end.block, parseYearMonth(edu.endDate));
    }
  }

  return educationHistoryIsFilled(row);
}

export function rowIsFilled(row: Element): boolean {
  const type = controlType(row);
  switch (type) {
    case "text":
    case "textarea":
    case "date":
      return nativeInputHasValue(row) && !hasFieldError(row);
    case "select":
      return selectHasValue(row) && !hasFieldError(row);
    case "autocomplete":
    case "combobox":
      return comboboxHasValue(row) && !hasFieldError(row);
    case "file":
      return fileInputHasValue(row) && !hasFieldError(row);
    case "yesno":
      return yesnoHasValue(row) && !hasFieldError(row);
    case "radio":
      return radioHasValue(row) && !hasFieldError(row);
    case "checkbox":
      return checkboxHasValue(row) && !hasFieldError(row);
    case "education":
      return educationHistoryIsFilled(row) && !hasFieldError(row);
    default:
      return false;
  }
}
