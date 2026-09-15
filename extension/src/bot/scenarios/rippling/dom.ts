// Rippling ATS (ats.rippling.com) DOM helpers.

import type { BotProfileDetail } from "../../types";
import {
  buildProfileValuesByDataInput,
  formatRipplingLinkedIn,
  isHttpLinkedInUrl,
  RIPPLING_COVER_LETTER_FIELD,
  RIPPLING_PROFILE_FIELDS,
} from "./profileMap";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

export function getForm(): HTMLFormElement | null {
  return document.querySelector<HTMLFormElement>("form");
}

export function hasApplyForm(): boolean {
  if (hasApplySuccess()) return false;
  const form = getForm();
  if (!form) return false;
  return form.querySelector('[data-testid="input-resume"], [data-testid="Apply"]') != null;
}

/** Post-submit confirmation — "You have successfully applied to …" heading. */
export function hasApplySuccess(): boolean {
  for (const heading of document.querySelectorAll("h5")) {
    const text = (heading.textContent ?? "").replace(/\s+/g, " ").trim();
    if (/^you have successfully applied to\b/i.test(text)) return true;
  }

  const text = bodyText();
  return (
    /thank you for applying/i.test(text) ||
    /application (has been )?(submitted|received)/i.test(text) ||
    /you have successfully applied to/i.test(text)
  );
}

export function isClosedPage(): boolean {
  for (const snackbar of document.querySelectorAll('[data-testid="snackbar"]')) {
    const message = snackbar.querySelector('[role="status"]');
    const text = (message?.textContent ?? "").replace(/\s+/g, " ").trim();
    if (/this job post is no longer available/i.test(text)) return true;
  }

  const text = bodyText();
  return (
    /no longer accepting applications/i.test(text) ||
    /this job post is no longer available/i.test(text) ||
    /this (job|position|posting) (is )?(closed|no longer available)/i.test(text) ||
    /job (not found|no longer available)/i.test(text)
  );
}

function cleanLabelText(text: string): string {
  return text.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

export function inputByDataInput(dataInput: string): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>(`input[data-input="${CSS.escape(dataInput)}"]`);
}

export function resumeInput(): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>('input[data-testid="input-resume"]');
}

function resumeField(): Element | null {
  for (const field of document.querySelectorAll('[data-testid="field"]')) {
    const label = field.querySelector('[id$="-label"]');
    if (/résumé|resume/i.test(label?.textContent ?? "")) return field;
  }
  return document.querySelector('[data-testid="resume"]')?.closest('[data-testid="field"]') ?? null;
}

/**
 * True only in state 4: upload finished, success status shown, no progress bar.
 * Chip alone (states 2–3) or "Total 1 file selected" without success is not enough.
 */
export function resumeUploadComplete(): boolean {
  const field = resumeField();
  if (!field) return false;

  if (field.querySelector('[data-testid="progress-bar"]')) return false;

  const resumeLabel = field.querySelector('[data-testid="resume"]');
  if (resumeLabel?.getAttribute("aria-invalid") === "true") return false;

  const status = field.querySelector('[role="status"]');
  if (!/uploaded successfully/i.test(status?.textContent ?? "")) return false;

  return field.querySelector('[data-testid="chip"]') != null;
}

/** File selected or chip shown but Rippling has not reached the final success state yet. */
export function resumeUploadPending(): boolean {
  if (resumeUploadComplete()) return false;

  const field = resumeField();
  if (!field) return false;

  if (field.querySelector('[data-testid="progress-bar"]')) return true;
  if (field.querySelector('[data-testid="chip"]')) return true;

  for (const el of field.querySelectorAll('[data-testid="screen-reader-only"]')) {
    if (/total 1 file selected/i.test(el.textContent ?? "")) return true;
  }

  return false;
}

export function attachResumeFile(dataBase64: string, filename: string): boolean {
  if (resumeUploadComplete() || resumeUploadPending()) return true;

  const input = resumeInput();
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

export function coverLetterInput(): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>('input[data-testid="input-cover_letter"]');
}

function coverLetterField(): Element | null {
  return document.querySelector('[data-testid="cover_letter"]')?.closest('[data-testid="field"]') ?? null;
}

/**
 * True only when upload finished: success status shown, no progress bar.
 * Chip alone (uploading) or "Total 1 file selected" without success is not enough.
 */
export function coverLetterUploadComplete(): boolean {
  const field = coverLetterField();
  if (!field) return false;

  if (field.querySelector('[data-testid="progress-bar"]')) return false;

  const label = field.querySelector('[data-testid="cover_letter"]');
  if (label?.getAttribute("aria-invalid") === "true") return false;

  const status = field.querySelector('[role="status"]');
  if (!/uploaded successfully/i.test(status?.textContent ?? "")) return false;

  return field.querySelector('[data-testid="chip"]') != null;
}

/** File selected or chip shown but Rippling has not reached the final success state yet. */
export function coverLetterUploadPending(): boolean {
  if (coverLetterUploadComplete()) return false;

  const field = coverLetterField();
  if (!field) return false;

  if (field.querySelector('[data-testid="progress-bar"]')) return true;
  if (field.querySelector('[data-testid="chip"]')) return true;

  for (const el of field.querySelectorAll('[data-testid="screen-reader-only"]')) {
    if (/total 1 file selected/i.test(el.textContent ?? "")) return true;
  }

  return false;
}

export function isCoverLetterRequired(): boolean {
  const field = coverLetterField();
  return field?.querySelector(".css-1av554z") != null;
}

export function attachCoverLetterFile(dataBase64: string, filename: string): boolean {
  if (coverLetterUploadComplete() || coverLetterUploadPending()) return true;

  const input = coverLetterInput();
  if (!(input instanceof HTMLInputElement)) return false;

  try {
    const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
    const file = new File([bytes], filename || "cover letter.pdf", { type: "application/pdf" });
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

export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function locationInput(): HTMLInputElement | null {
  const container = document.querySelector('[data-testid="location"]');
  return container?.querySelector<HTMLInputElement>("input") ?? null;
}

function externalPlaceIdInput(): HTMLInputElement | null {
  return inputByDataInput("externalPlaceId");
}

export function nativeInputHasValue(dataInput: string): boolean {
  if (dataInput === RIPPLING_PROFILE_FIELDS.location) {
    const placeId = (externalPlaceIdInput()?.value ?? "").trim();
    if (placeId.length > 0) return true;
    const input = locationInput();
    return (input?.value ?? "").trim().length > 0;
  }

  const el = inputByDataInput(dataInput);
  return (el?.value ?? "").trim().length > 0;
}

/** Fill a text input already resolved to an element (ids may carry a suffix). */
export function fillTextInput(input: HTMLInputElement, value: string): boolean {
  const next = value.trim();
  if (!next) return false;

  const current = (input.value ?? "").trim();
  // The "Other" box is pre-seeded with the option token; overwrite it.
  if (current && !(isOtherSpecifyInput(input) && otherSpecifyNeedsAnswer(input))) return true;

  setNativeValue(input, next);
  return (input.value ?? "").trim().length > 0;
}

export function fillTextInputByDataInput(dataInput: string, value: string): boolean {
  if (!value.trim()) return false;
  if (nativeInputHasValue(dataInput)) return true;

  const el = inputByDataInput(dataInput);
  if (!el) return false;

  setNativeValue(el, value.trim());
  return nativeInputHasValue(dataInput);
}

function listboxForInput(input: HTMLInputElement): HTMLElement | null {
  const id = input.getAttribute("aria-controls");
  if (id) {
    const listbox = document.getElementById(id);
    if (listbox) return listbox;
  }
  return document.querySelector<HTMLElement>('[role="listbox"]');
}

async function typeIncrementally(
  input: HTMLInputElement,
  text: string,
  options: { skipClick?: boolean } = {}
): Promise<void> {
  const delay = 45;
  input.focus();
  if (!options.skipClick) input.click();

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

/** Type a location search string, wait for suggestions, pick the first option. */
export async function fillLocation(searchText: string): Promise<boolean> {
  if (nativeInputHasValue(RIPPLING_PROFILE_FIELDS.location)) return true;

  const input = locationInput();
  if (!input || !searchText.trim()) return false;

  input.focus();
  input.click();
  await typeIncrementally(input, searchText.trim());

  const deadline = Date.now() + 8000;
  let firstOption: HTMLElement | null = null;
  while (Date.now() < deadline) {
    const listbox = listboxForInput(input);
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

  if (!firstOption) return false;
  firstOption.click();
  await sleep(300);
  return nativeInputHasValue(RIPPLING_PROFILE_FIELDS.location);
}

export function smsOptInHasValue(): boolean {
  const group = document.querySelector('[data-testid="sms_opt_in"]');
  return group?.querySelector('[role="radio"][aria-checked="true"]') != null;
}

/** Default SMS consent to "No". */
export function fillSmsOptInNo(): boolean {
  if (smsOptInHasValue()) return true;

  const noOption = document.querySelector<HTMLElement>(
    '[data-testid="sms_opt_in"] [data-testid="radio-label-sms_opt_in"][data-value="false"]'
  );
  if (!noOption) return false;
  noOption.click();
  return smsOptInHasValue();
}

export function isSmsOptInRequired(): boolean {
  return document.querySelector('[data-testid="sms_opt_in"]') != null;
}

// --- custom radio group (role="radiogroup") --------------------------------

export function radioGroupHasValue(group: Element): boolean {
  return group.querySelector('[role="radio"][aria-checked="true"]') != null;
}

/**
 * Visible label of a choice option. `data-value` is an internal token
 * (e.g. `OTHER` for the option labelled "Other"), so it is only a fallback.
 */
function choiceOptionLabel(el: HTMLElement): string {
  const text = cleanLabelText(el.textContent ?? "");
  return text || (el.getAttribute("data-value") ?? "").trim();
}

/** Both the visible label and `data-value`, normalized for answer matching. */
function choiceOptionValues(el: HTMLElement): string[] {
  return [el.getAttribute("data-value") ?? "", el.textContent ?? ""]
    .map((v) => cleanLabelText(v).toLowerCase())
    .filter(Boolean);
}

function findChoiceOption(options: HTMLElement[], value: string): HTMLElement | null {
  const wanted = cleanLabelText(value).toLowerCase();
  if (!wanted) return null;

  return (
    options.find((el) => choiceOptionValues(el).some((v) => v === wanted)) ??
    options.find((el) =>
      choiceOptionValues(el).some((v) => v.includes(wanted) || wanted.includes(v))
    ) ??
    null
  );
}

export function radioGroupOptions(group: Element): string[] {
  return Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]'))
    .map(choiceOptionLabel)
    .filter(Boolean);
}

export function fillRadioGroup(group: Element, value: string): boolean {
  if (radioGroupHasValue(group)) return true;

  const options = Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]'));
  const match = findChoiceOption(options, value);
  if (!match) return false;

  match.click();
  return radioGroupHasValue(group);
}

// --- custom checkbox group (role="group" with role="checkbox" options) ------

export function checkboxGroupHasValue(group: Element): boolean {
  return group.querySelector('[role="checkbox"][aria-checked="true"]') != null;
}

export function checkboxGroupOptions(group: Element): string[] {
  return Array.from(group.querySelectorAll<HTMLElement>('[role="checkbox"]'))
    .map(choiceOptionLabel)
    .filter(Boolean);
}

export function fillCheckboxGroup(group: Element, value: string | string[]): boolean {
  const wanted = (Array.isArray(value) ? value : [value])
    .flatMap((entry) => String(entry).split(","))
    .map((v) => cleanLabelText(v).toLowerCase())
    .filter(Boolean);
  if (wanted.length === 0) return false;

  const options = Array.from(group.querySelectorAll<HTMLElement>('[role="checkbox"]'));
  if (options.length === 0) return false;

  const isChecked = (choice: string): boolean => {
    const match = findChoiceOption(options, choice);
    return match?.getAttribute("aria-checked") === "true";
  };

  if (wanted.every(isChecked)) return true;

  if (wanted.length === 1) {
    const match = findChoiceOption(options, wanted[0]);
    if (!match) return false;
    if (match.getAttribute("aria-checked") !== "true") match.click();
    return checkboxGroupHasValue(group);
  }

  for (const choice of wanted) {
    const match = findChoiceOption(options, choice);
    if (match && match.getAttribute("aria-checked") !== "true") match.click();
  }

  return wanted.every(isChecked);
}

// --- "Other, please specify" follow-up input -------------------------------

/**
 * Rippling gives the free-text input that appears after picking "Other" the
 * same `customQuestions.<form>.<question>` id as the choice group it belongs
 * to, so field ids get this suffix to keep the two apart.
 */
export const RIPPLING_OTHER_SPECIFY_SUFFIX = "::other";

/** The radio/checkbox group a free-text "Other" input belongs to, if any. */
function otherSpecifyGroup(input: HTMLInputElement): Element | null {
  const dataInput = input.getAttribute("data-input") ?? "";
  if (!dataInput.startsWith("customQuestions.")) return null;

  const form = getForm();
  if (!form) return null;

  for (const el of form.querySelectorAll(`[data-testid="${CSS.escape(dataInput)}"]`)) {
    if (el.contains(input)) continue;
    if (el.getAttribute("role") === "radiogroup") return el;
    if (el.getAttribute("role") === "group" && el.querySelector('[role="checkbox"]')) return el;
  }
  return null;
}

export function isOtherSpecifyInput(input: HTMLInputElement): boolean {
  return otherSpecifyGroup(input) != null;
}

/**
 * The box starts out holding the chosen option's token (e.g. `OTHER`), which
 * Rippling rejects as a missing answer — it still needs real text.
 */
function otherSpecifyNeedsAnswer(input: HTMLInputElement): boolean {
  const value = cleanLabelText(input.value ?? "").toLowerCase();
  if (!value) return true;
  if (/^other$/i.test(value)) return true;

  const group = otherSpecifyGroup(input);
  const selected = group?.querySelector<HTMLElement>(
    '[role="radio"][aria-checked="true"], [role="checkbox"][aria-checked="true"]'
  );
  return selected != null && choiceOptionValues(selected).some((v) => v === value);
}

// --- searchable combobox select (input[role="combobox"]) --------------------

function dispatchMouseClick(el: Element): void {
  ["mousedown", "mouseup", "click"].forEach((type) => {
    el.dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true, view: window })
    );
  });
}

function searchableSelectInput(container: Element): HTMLInputElement | null {
  return container.querySelector<HTMLInputElement>(
    'input[data-input="select-search-input"][role="combobox"]'
  );
}

function searchableSelectController(container: Element): HTMLElement | null {
  return container.querySelector<HTMLElement>('[data-testid="select-controller"]');
}

/** Caret / toggle that opens the searchable select menu. */
function searchableSelectToggle(container: Element): HTMLElement | null {
  const controller = searchableSelectController(container);
  if (!controller) return null;

  const caret = controller.querySelector<HTMLElement>('[data-icon="CARET_DOWN"]');
  return caret?.closest("div") ?? controller;
}

export function searchableSelectHasValue(container: Element): boolean {
  const input = searchableSelectInput(container);
  const value = (input?.value ?? "").trim();
  return value.length > 0 && !/^select$/i.test(value);
}

function searchableSelectListbox(input: HTMLInputElement): HTMLElement | null {
  const listId = input.getAttribute("aria-controls");
  if (listId) {
    const list = document.getElementById(listId);
    if (list) return list;
  }
  return document.querySelector<HTMLElement>('[data-testid="popper"] [role="listbox"]');
}

function isSearchableSelectOpen(input: HTMLInputElement): boolean {
  if (input.getAttribute("aria-expanded") === "true") return true;
  const listbox = searchableSelectListbox(input);
  return listbox?.querySelector('[role="option"]') != null;
}

/** Open the searchable select menu via its caret toggle. */
async function openSearchableSelectMenu(container: Element, input: HTMLInputElement): Promise<boolean> {
  if (isSearchableSelectOpen(input)) return true;

  input.focus();
  const toggle = searchableSelectToggle(container);
  if (toggle) {
    dispatchMouseClick(toggle);
  } else {
    dispatchMouseClick(input);
  }

  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    if (isSearchableSelectOpen(input)) return true;
    await sleep(100);
  }

  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true })
  );
  await sleep(200);
  return isSearchableSelectOpen(input);
}

export async function extractSearchableSelectOptions(container: Element): Promise<string[]> {
  const input = searchableSelectInput(container);
  if (!input) return [];

  if (!(await openSearchableSelectMenu(container, input))) return [];

  let options: string[] = [];
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const listbox = searchableSelectListbox(input);
    if (listbox) {
      options = Array.from(listbox.querySelectorAll<HTMLElement>('[role="option"]'))
        .map((o) => (o.textContent ?? "").trim())
        .filter(Boolean);
      if (options.length > 0) break;
    }
    await sleep(100);
  }

  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await sleep(100);
  return options;
}

/** Open the menu, type to filter, then pick the first visible option. */
export async function fillSearchableSelect(container: Element, filterText: string): Promise<boolean> {
  if (searchableSelectHasValue(container)) return true;

  const input = searchableSelectInput(container);
  if (!input) return false;

  if (!(await openSearchableSelectMenu(container, input))) return false;
  await sleep(150);

  if (filterText.trim()) {
    await typeIncrementally(input, filterText.trim(), { skipClick: true });
  }

  const deadline = Date.now() + 8000;
  let firstOption: HTMLElement | null = null;
  while (Date.now() < deadline) {
    const listbox = searchableSelectListbox(input);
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

  if (!firstOption) return false;
  dispatchMouseClick(firstOption);
  await sleep(300);
  return searchableSelectHasValue(container);
}

// --- custom select (div[role="combobox"] with popper listbox) --------------

/** The clickable combobox trigger inside a custom-select field. */
function selectComboboxTrigger(field: Element): HTMLElement | null {
  return field.querySelector<HTMLElement>('[role="combobox"]');
}

export function selectHasValue(field: Element): boolean {
  const trigger = selectComboboxTrigger(field);
  if (!trigger) return false;
  const text = (trigger.textContent ?? "").trim();
  return text.length > 0 && !/^select$/i.test(text);
}

function selectListbox(field: Element): HTMLElement | null {
  const trigger = selectComboboxTrigger(field);
  const listId = trigger?.getAttribute("aria-controls");
  if (listId) {
    const list = document.getElementById(listId);
    if (list) return list;
  }
  // Popper renders the listbox outside the field, in a portal.
  return document.querySelector<HTMLElement>('[data-testid="popper"] [role="listbox"]');
}

export async function extractSelectOptions(field: Element): Promise<string[]> {
  const trigger = selectComboboxTrigger(field);
  if (!trigger) return [];

  const wasOpen = trigger.getAttribute("aria-expanded") === "true";
  if (!wasOpen) {
    trigger.click();
    await sleep(200);
  }

  let options: string[] = [];
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const list = selectListbox(field);
    if (list) {
      options = Array.from(list.querySelectorAll<HTMLElement>('[role="option"]'))
        .map((o) => (o.textContent ?? "").trim())
        .filter(Boolean);
      if (options.length > 0) break;
    }
    await sleep(100);
  }

  if (!wasOpen) {
    trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    trigger.click();
    await sleep(100);
  }

  return options;
}

export async function fillSelect(field: Element, value: string): Promise<boolean> {
  if (selectHasValue(field)) return true;

  const trigger = selectComboboxTrigger(field);
  if (!trigger) return false;

  if (trigger.getAttribute("aria-expanded") !== "true") {
    trigger.click();
    await sleep(200);
  }

  const wanted = value.trim().toLowerCase();
  let match: HTMLElement | null = null;
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const list = selectListbox(field);
    if (list) {
      const options = Array.from(list.querySelectorAll<HTMLElement>('[role="option"]'));
      if (options.length > 0) {
        const optionText = (o: HTMLElement): string => (o.textContent ?? "").trim().toLowerCase();
        match =
          options.find((o) => optionText(o) === wanted) ??
          options.find((o) => optionText(o).includes(wanted) || wanted.includes(optionText(o))) ??
          null;
        if (match) break;
      }
    }
    await sleep(100);
  }

  if (!match) return false;
  match.click();
  await sleep(200);
  return selectHasValue(field);
}

function fieldContainerForInput(input: Element): Element | null {
  return input.closest('[data-testid="field"]');
}

function isRequiredInput(input: HTMLInputElement): boolean {
  if (input.getAttribute("aria-required") === "true") return true;

  const container = fieldContainerForInput(input);
  if (!container) return false;
  return container.querySelector(".css-1av554z") != null;
}

export function questionLabelForInput(input: HTMLInputElement): string {
  const section = input.closest(".marginY--36");
  const prompt = section?.querySelector("p");
  const container = fieldContainerForInput(input);
  const label = container?.querySelector("span[id$='-label']");

  const base = prompt
    ? cleanLabelText(prompt.textContent ?? "")
    : cleanLabelText(label?.textContent ?? "");

  if (!isOtherSpecifyInput(input)) return base;
  return base ? `${base} — "Other", please specify` : '"Other", please specify';
}

export function isResumeRequired(): boolean {
  const field = resumeField();
  return field?.querySelector(".css-1av554z") != null;
}

// --- custom question containers (radio group / custom select) --------------

export type CustomQuestionControl =
  | "select"
  | "searchable-select"
  | "radio"
  | "checkbox"
  | "textarea"
  | "date";

export interface CustomQuestion {
  id: string;
  label: string;
  control: CustomQuestionControl;
  element: Element;
}

function isCustomQuestionControl(control: Element): boolean {
  const testId = control.getAttribute("data-testid") ?? "";
  if (testId.startsWith("customQuestions.")) return true;
  return control.closest('[data-testid^="customQuestions."]') != null;
}

/** True when the custom-question control is marked required. */
function customControlRequired(control: Element): boolean {
  if (isCustomQuestionControl(control)) return true;
  if (control.getAttribute("aria-required") === "true") return true;
  const field = control.closest('[data-testid="field"]');
  return field?.querySelector(".css-1av554z") != null;
}

function questionLabelForElement(el: Element): string {
  const section = el.closest(".marginY--36");
  const prompt = section?.querySelector("p");
  if (prompt) return cleanLabelText(prompt.textContent ?? "");

  const field = el.closest('[data-testid="field"]');
  const label = field?.querySelector("span[id$='-label']");
  return cleanLabelText(label?.textContent ?? "");
}

// --- MM / DD / YYYY date widgets -------------------------------------------

function dateFieldRoot(container: Element): HTMLElement | null {
  return (
    container.querySelector<HTMLElement>('[data-title="Date"]') ??
    (container.matches('[data-title="Date"]') ? (container as HTMLElement) : null)
  );
}

function dateParts(container: Element): {
  month: HTMLInputElement;
  day: HTMLInputElement;
  year: HTMLInputElement;
} | null {
  const root = dateFieldRoot(container) ?? container;
  const month = root.querySelector<HTMLInputElement>('input[data-input="month"]');
  const day = root.querySelector<HTMLInputElement>('input[data-input="day"]');
  const year = root.querySelector<HTMLInputElement>('input[data-input="year"]');
  if (!month || !day || !year) return null;
  return { month, day, year };
}

function isDatePartInput(input: HTMLInputElement): boolean {
  const dataInput = input.getAttribute("data-input");
  return dataInput === "month" || dataInput === "day" || dataInput === "year";
}

function dateFieldRequired(container: Element): boolean {
  const parts = dateParts(container);
  if (!parts) return false;
  if (
    parts.month.getAttribute("aria-required") === "true" ||
    parts.day.getAttribute("aria-required") === "true" ||
    parts.year.getAttribute("aria-required") === "true"
  ) {
    return true;
  }
  // Custom-question required marker next to the prompt text.
  const section = container.closest(".marginY--36");
  if (section?.querySelector("p .css-18yxg8r")) return true;
  const field = container.closest('[data-testid="field"]');
  return field?.querySelector(".css-1av554z") != null;
}

function pad2(n: number | string): string {
  return String(n).padStart(2, "0");
}

/** Parse ChatGPT / free-text dates into MM/DD/YYYY parts. */
function parseRipplingDate(raw: string): { month: string; day: string; year: string } | null {
  const s = raw.trim();
  if (!s || /^(n\/?a|none|null|undefined|-)$/i.test(s)) return null;

  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return { year: m[1], month: pad2(m[2]), day: pad2(m[3]) };

  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  if (m) {
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    return { month: pad2(m[1]), day: pad2(m[2]), year };
  }

  // Month/year only (common for employment start) → day 01.
  m = s.match(/^(\d{1,2})[\/\-.](\d{4})$/);
  if (m) return { month: pad2(m[1]), day: "01", year: m[2] };

  m = s.match(/^(\d{4})-(\d{1,2})$/);
  if (m) return { year: m[1], month: pad2(m[2]), day: "01" };

  return null;
}

export function dateHasValue(container: Element): boolean {
  const parts = dateParts(container);
  if (!parts) return false;
  return (
    parts.month.value.trim().length > 0 &&
    parts.day.value.trim().length > 0 &&
    parts.year.value.trim().length >= 4
  );
}

export function fillDate(container: Element, value: string): boolean {
  if (dateHasValue(container)) return true;
  const parts = dateParts(container);
  const parsed = parseRipplingDate(value);
  if (!parts || !parsed) return false;

  setNativeValue(parts.month, parsed.month);
  setNativeValue(parts.day, parsed.day);
  setNativeValue(parts.year, parsed.year);
  return dateHasValue(container);
}

/**
 * Custom questions that are NOT native inputs: role="radiogroup" and the
 * div[role="combobox"] custom select. sms_opt_in is handled separately.
 */
export function customQuestions(form: HTMLFormElement): CustomQuestion[] {
  const questions: CustomQuestion[] = [];
  const seen = new Set<Element>();

  form.querySelectorAll<HTMLElement>('[role="radiogroup"]').forEach((group) => {
    const id = group.getAttribute("data-testid") ?? group.id;
    if (!id || id === "sms_opt_in") return;
    if (!customControlRequired(group)) return;
    if (seen.has(group)) return;
    seen.add(group);
    questions.push({
      id,
      label: questionLabelForElement(group),
      control: "radio",
      element: group,
    });
  });

  form
    .querySelectorAll<HTMLElement>('[data-testid^="customQuestions."]')
    .forEach((container) => {
      if (seen.has(container)) return;

      if (container.getAttribute("role") === "radiogroup") {
        seen.add(container);
        questions.push({
          id: container.getAttribute("data-testid") ?? container.id,
          label: questionLabelForElement(container),
          control: "radio",
          element: container,
        });
        return;
      }

      if (
        container.getAttribute("role") === "group" &&
        container.querySelector('[role="checkbox"]')
      ) {
        seen.add(container);
        questions.push({
          id: container.getAttribute("data-testid") ?? container.id,
          label: questionLabelForElement(container),
          control: "checkbox",
          element: container,
        });
        return;
      }

      const textarea = customTextarea(container);
      if (textarea && isRequiredTextarea(textarea)) {
        seen.add(container);
        questions.push({
          id: container.getAttribute("data-testid") ?? textarea.id,
          label: questionLabelForElement(container),
          control: "textarea",
          element: container,
        });
        return;
      }

      // MM/DD/YYYY date widgets — treat as one field (not month/day/year separately).
      if (dateFieldRoot(container) && dateParts(container)) {
        if (!dateFieldRequired(container)) return;
        seen.add(container);
        questions.push({
          id: container.getAttribute("data-testid") ?? container.id,
          label: questionLabelForElement(container),
          control: "date",
          element: container,
        });
        return;
      }

      const searchInput = searchableSelectInput(container);
      if (searchInput) {
        if (!customControlRequired(searchInput)) return;
        seen.add(container);
        questions.push({
          id: container.getAttribute("data-testid") ?? searchInput.id,
          label: questionLabelForElement(container),
          control: "searchable-select",
          element: container,
        });
        return;
      }

      const combobox = container.querySelector('[role="combobox"]');
      if (!combobox) return;
      if (seen.has(container)) return;
      const trigger = combobox as HTMLElement;
      if (!customControlRequired(trigger)) return;
      seen.add(container);
      questions.push({
        id: container.getAttribute("data-testid") ?? trigger.id,
        label: questionLabelForElement(container),
        control: "select",
        element: container,
      });
    });

  return questions;
}

export function customQuestionHasValue(question: CustomQuestion): boolean {
  switch (question.control) {
    case "radio":
      return radioGroupHasValue(question.element);
    case "checkbox":
      return checkboxGroupHasValue(question.element);
    case "textarea":
      return textareaHasValue(question.element);
    case "searchable-select":
      return searchableSelectHasValue(question.element);
    case "date":
      return dateHasValue(question.element);
    default:
      return selectHasValue(question.element);
  }
}

export async function customQuestionOptions(question: CustomQuestion): Promise<string[]> {
  switch (question.control) {
    case "radio":
      return radioGroupOptions(question.element);
    case "checkbox":
      return checkboxGroupOptions(question.element);
    case "searchable-select":
      return extractSearchableSelectOptions(question.element);
    case "date":
    case "textarea":
      return [];
    default:
      return extractSelectOptions(question.element);
  }
}

export async function fillCustomQuestion(
  question: CustomQuestion,
  value: string | string[]
): Promise<boolean> {
  switch (question.control) {
    case "radio":
      return fillRadioGroup(question.element, Array.isArray(value) ? (value[0] ?? "") : value);
    case "checkbox":
      return fillCheckboxGroup(question.element, value);
    case "textarea":
      return fillTextarea(
        question.element,
        Array.isArray(value) ? value.join("\n") : value
      );
    case "searchable-select":
      return fillSearchableSelect(
        question.element,
        Array.isArray(value) ? (value[0] ?? "") : value
      );
    case "date":
      return fillDate(question.element, Array.isArray(value) ? (value[0] ?? "") : value);
    default:
      return fillSelect(question.element, Array.isArray(value) ? (value[0] ?? "") : value);
  }
}

function isRequiredTextarea(textarea: HTMLTextAreaElement): boolean {
  if (textarea.required) return true;
  if (textarea.getAttribute("aria-required") === "true") return true;
  const field = textarea.closest('[data-testid="field"]');
  return field?.querySelector(".css-1av554z") != null;
}

function customTextarea(container: Element): HTMLTextAreaElement | null {
  return container.querySelector("textarea");
}

export function textareaHasValue(container: Element): boolean {
  const el = customTextarea(container);
  return (el?.value ?? "").trim().length > 0;
}

export function fillTextarea(container: Element, value: string): boolean {
  if (!value.trim()) return false;
  if (textareaHasValue(container)) return true;

  const el = customTextarea(container);
  if (!el) return false;

  setNativeValue(el, value.trim());
  return textareaHasValue(container);
}

/** Required profile field ids currently on the form. */
export function requiredProfileFieldIds(form: HTMLFormElement): Set<string> {
  const ids = new Set<string>();
  if (isResumeRequired()) ids.add(RIPPLING_PROFILE_FIELDS.resume);
  if (isCoverLetterRequired()) ids.add(RIPPLING_COVER_LETTER_FIELD);
  for (const input of requiredInputs(form)) {
    ids.add(fieldIdForInput(input));
  }
  return ids;
}

/** Required fillable controls in the application form. */
export function requiredInputs(form: HTMLFormElement): HTMLInputElement[] {
  const inputs: HTMLInputElement[] = [];

  if (isResumeRequired()) {
    const resume = resumeInput();
    if (resume) inputs.push(resume);
  }

  if (isCoverLetterRequired()) {
    const coverLetter = coverLetterInput();
    if (coverLetter) inputs.push(coverLetter);
  }

  const location = locationInput();
  if (location && isRequiredInput(location)) {
    inputs.push(location);
  }

  form.querySelectorAll<HTMLInputElement>("input[data-input]").forEach((input) => {
    if (input.type === "hidden") return;
    if (input.getAttribute("data-input") === "select-search-input") return;
    // Date widgets are extracted as a single custom "date" field.
    if (isDatePartInput(input) || input.closest('[data-title="Date"]')) return;
    if (!isRequiredInput(input)) return;
    if (input.getAttribute("data-input") === "externalPlaceId") return;
    if (input.closest('[data-testid="location"]')) return;
    inputs.push(input);
  });

  return inputs;
}

export function fieldIdForInput(input: HTMLInputElement): string {
  if (input.closest('[data-testid="location"]')) return RIPPLING_PROFILE_FIELDS.location;

  const dataInput = input.getAttribute("data-input");
  if (dataInput === "select-search-input") {
    const containerId = input.closest('[data-testid^="customQuestions."]')?.getAttribute("data-testid");
    if (containerId) return containerId;
  }
  if (dataInput?.startsWith("customQuestions.")) {
    return isOtherSpecifyInput(input) ? `${dataInput}${RIPPLING_OTHER_SPECIFY_SUFFIX}` : dataInput;
  }
  if (dataInput) return dataInput;
  if (input.getAttribute("data-testid") === "input-resume") return RIPPLING_PROFILE_FIELDS.resume;
  if (input.getAttribute("data-testid") === "input-cover_letter") return RIPPLING_COVER_LETTER_FIELD;
  return questionLabelForInput(input) || input.id;
}

export function fieldIsFilled(input: HTMLInputElement): boolean {
  if (input.getAttribute("data-testid") === "input-resume") {
    return resumeUploadComplete();
  }
  if (input.getAttribute("data-testid") === "input-cover_letter") {
    return coverLetterUploadComplete();
  }

  const dataInput = input.getAttribute("data-input") ?? "";
  if (dataInput === RIPPLING_PROFILE_FIELDS.location || input.closest('[data-testid="location"]')) {
    return nativeInputHasValue(RIPPLING_PROFILE_FIELDS.location);
  }

  if (dataInput === RIPPLING_PROFILE_FIELDS.linkedin_link) {
    return linkedInInputIsValid(input) && (input.value ?? "").trim().length > 0;
  }

  if (isOtherSpecifyInput(input)) return !otherSpecifyNeedsAnswer(input);

  return (input.value ?? "").trim().length > 0;
}

export function isApplyButtonEnabled(): boolean {
  const btn = document.querySelector<HTMLButtonElement>('button[data-testid="Apply"]');
  return btn?.getAttribute("data-disabled") === "false";
}

export function clickApply(): boolean {
  const btn = document.querySelector<HTMLButtonElement>('button[data-testid="Apply"]');
  if (!btn || btn.getAttribute("data-disabled") !== "false") return false;
  btn.click();
  return true;
}

function linkedInInputIsValid(input: HTMLInputElement): boolean {
  if (input.getAttribute("aria-invalid") === "true") return false;
  const field = input.closest('[data-testid="field"]');
  if (field?.querySelector('[aria-invalid="true"]')) return false;
  const value = (input.value ?? "").trim();
  if (!value) return true;
  return isHttpLinkedInUrl(value);
}

/**
 * Resume parse often fills LinkedIn with a non-URL. Leave a valid URL or an
 * optional empty field; replace invalid values with the profile LinkedIn, or
 * clear so Apply is not blocked.
 */
export function ensureLinkedInLink(profile: BotProfileDetail): void {
  const el = inputByDataInput(RIPPLING_PROFILE_FIELDS.linkedin_link);
  if (!el) return;

  const current = (el.value ?? "").trim();
  if (linkedInInputIsValid(el) && (current || !isRequiredInput(el))) return;

  const next = formatRipplingLinkedIn(profile.linkedin);
  if (next) {
    setNativeValue(el, next);
    return;
  }
  if (current) setNativeValue(el, "");
}

export function fillProfileFields(profile: BotProfileDetail): void {
  const form = getForm();
  if (!form) return;

  const required = requiredProfileFieldIds(form);
  const values = buildProfileValuesByDataInput(profile);

  for (const [dataInput, value] of Object.entries(values)) {
    if (!required.has(dataInput)) continue;
    if (dataInput === RIPPLING_PROFILE_FIELDS.location) continue;
    if (dataInput === RIPPLING_PROFILE_FIELDS.linkedin_link) continue;
    fillTextInputByDataInput(dataInput, value);
  }

  ensureLinkedInLink(profile);
}

export async function fillProfileLocation(profile: BotProfileDetail): Promise<void> {
  const form = getForm();
  if (!form) return;

  const required = requiredProfileFieldIds(form);
  if (!required.has(RIPPLING_PROFILE_FIELDS.location)) return;

  const values = buildProfileValuesByDataInput(profile);
  const location = values[RIPPLING_PROFILE_FIELDS.location];
  if (location) await fillLocation(location);
}

// --- Cloudflare Turnstile --------------------------------------------------

export function getTurnstileContainer(): HTMLElement | null {
  return document.getElementById("turnstile-container");
}

/** True when the Turnstile widget is rendered with non-zero dimensions. */
export function hasTurnstileCaptcha(): boolean {
  const container = getTurnstileContainer();
  if (!container) return false;
  if (container.childElementCount === 0) return false;

  const rect = container.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

/** Viewport click point: 30px right of the container's left edge, vertically centered. */
export function turnstileClickPoint(): { x: number; y: number } | null {
  const container = getTurnstileContainer();
  if (!container) return null;

  container.scrollIntoView({ block: "center", inline: "nearest" });
  if (!container.hasAttribute("tabindex")) {
    container.setAttribute("tabindex", "-1");
  }
  container.focus();

  const rect = container.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;

  const x = rect.left + 30;
  const y = rect.top + rect.height / 2;

  const hit = document.elementFromPoint(x, y);
  console.log("[bot] turnstile click target", {
    x,
    y,
    hit: hit ? `${hit.tagName}${hit.id ? `#${hit.id}` : ""}` : null,
  });

  return { x, y };
}
