// Gem ATS (jobs.gem.com) DOM helpers.

import type { BotProfileDetail } from "../../types";
import { buildProfileFormValues, isProfileFieldLabel } from "./profileMap";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

/** Outer apply form wrapper (fields + submit). */
export function getFormRoot(): Element | null {
  const submit = document.querySelector('button[type="submit"]');
  if (submit) {
    const container = submit.closest('[class*="formContainer"]');
    if (container) return container;
  }

  const heading = Array.from(document.querySelectorAll('[class*="h2"], h2')).find((el) =>
    /ready to apply/i.test(el.textContent ?? "")
  );
  return heading?.closest('[class*="formContainer"]') ?? null;
}

/** Direct field rows live inside this inner form block. */
export function getFieldsContainer(root: Element): Element | null {
  return root.querySelector(
    '[class*="form-"]:not([class*="formLayout"]):not([class*="formContainer"]):not([class*="formField"])'
  );
}

export function hasApplyForm(): boolean {
  if (hasApplySuccess()) return false;
  const root = getFormRoot();
  if (!root) return false;
  return getFieldsContainer(root) != null;
}

/** Post-submit confirmation inside formContainer. */
export function hasApplySuccess(): boolean {
  if (document.querySelector('[class*="appSuccessContainer"]')) return true;

  const heading = Array.from(document.querySelectorAll('[class*="h2"], h2')).find((el) =>
    /^congratulations!?$/i.test((el.textContent ?? "").trim())
  );
  if (!heading) return false;

  const container = heading.closest('[class*="formContainer"]') ?? heading.parentElement;
  return /application.*has been received/i.test(container?.textContent ?? "");
}

function fieldRows(root: Element): Element[] {
  const fields = getFieldsContainer(root);
  if (!fields) return [];
  return Array.from(fields.children).filter((el) => el.querySelector('[class*="bodyImportant"]'));
}

export function normalizedLabel(row: Element): string {
  const span = row.querySelector('[class*="bodyImportant"]');
  return (span?.textContent ?? "").replace(/\*/g, "").trim();
}

export function isRequiredRow(row: Element): boolean {
  return row.querySelector('[class*="requiredAsterisk"]') != null;
}

type RowControl = "text" | "textarea" | "file" | "select" | "checkbox" | "radio";

export function controlType(row: Element): RowControl | null {
  if (row.querySelector("textarea")) return "textarea";
  if (row.querySelector('input[type="file"]')) return "file";
  if (row.querySelector('button[type="button"] [class*="buttonContentContainer"]')) return "select";
  if (row.querySelector('input[type="radio"]')) return "radio";
  if (row.querySelector('input[type="checkbox"]')) return "checkbox";
  if (row.querySelector('input[type="text"]')) return "text";
  return null;
}

function textInput(row: Element): HTMLInputElement | HTMLTextAreaElement | null {
  return (
    row.querySelector<HTMLTextAreaElement>("textarea") ??
    row.querySelector<HTMLInputElement>('input[type="text"]')
  );
}

export function fillTextInput(row: Element, value: string): boolean {
  const el = textInput(row);
  if (!el) return false;
  setNativeValue(el, value);
  return true;
}

function selectButton(row: Element): HTMLButtonElement | null {
  return row.querySelector<HTMLButtonElement>('button[type="button"]');
}

export function selectButtonText(row: Element): string {
  const btn = selectButton(row);
  const content = btn?.querySelector('[class*="buttonContentContainer"]');
  return (content?.textContent ?? "").trim();
}

export function selectHasValue(row: Element): boolean {
  const text = selectButtonText(row);
  return text.length > 0 && !/^select an option$/i.test(text);
}

export function hasFieldError(row: Element): boolean {
  const help = row.querySelector('[class*="helpText"][class*="error"]');
  if (help) return true;
  return Boolean(
    row.querySelector(
      'input[class*="error"], textarea[class*="error"], [class*="containerErrorState"]'
    )
  );
}

function optionLabelEl(input: HTMLInputElement, row: Element): HTMLLabelElement | null {
  const id = input.id;
  if (!id) return null;
  return row.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(id)}"]`);
}

function optionLabelForInput(input: HTMLInputElement, row: Element): string {
  const label = optionLabelEl(input, row);
  const textEl = label?.querySelector('[class*="body-"]');
  return (textEl?.textContent ?? label?.textContent ?? "").replace(/\s+/g, " ").trim();
}

function hasCssModuleClass(el: Element, base: string): boolean {
  return Array.from(el.classList).some((c) => c === base || c.startsWith(`${base}-`));
}

/** Native `checked` is often unset on Gem's custom radios; the selected circle is the source of truth. */
function radioInputSelected(input: HTMLInputElement, row: Element): boolean {
  if (input.checked) return true;
  const outer = optionLabelEl(input, row)?.querySelector('[class*="outerCircle"]');
  return outer != null && hasCssModuleClass(outer, "selected");
}

export function extractRadioOptions(row: Element): string[] {
  return Array.from(row.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
    .map((input) => optionLabelForInput(input, row))
    .filter(Boolean);
}

export function extractCheckboxOptions(row: Element): string[] {
  return Array.from(row.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
    .map((input) => optionLabelForInput(input, row))
    .filter(Boolean);
}

/** Single required "Yes" consent checkbox — auto-check without Q&A. */
export function isAutoCheckCheckbox(row: Element): boolean {
  if (controlType(row) !== "checkbox") return false;
  const options = extractCheckboxOptions(row);
  return options.length === 1 && /^yes$/i.test(options[0] ?? "");
}

/** Multiple checkboxes in one row — Q&A may return an array of option labels. */
export function isMultiCheckboxRow(row: Element): boolean {
  if (controlType(row) !== "checkbox") return false;
  return extractCheckboxOptions(row).length > 1;
}

function normalizeChoice(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\s*\/\s*/g, "/");
}

function wantedCheckboxValues(value: string | string[]): string[] {
  const raw = Array.isArray(value) ? value : [value];
  return raw
    .flatMap((entry) => String(entry).split(","))
    .map(normalizeChoice)
    .filter(Boolean);
}

function findCheckboxInput(
  inputs: HTMLInputElement[],
  row: Element,
  choice: string
): HTMLInputElement | undefined {
  return (
    inputs.find((input) => normalizeChoice(optionLabelForInput(input, row)) === choice) ??
    inputs.find((input) => {
      const label = normalizeChoice(optionLabelForInput(input, row));
      return label.includes(choice) || choice.includes(label);
    })
  );
}

export function radioHasValue(row: Element): boolean {
  return Array.from(row.querySelectorAll<HTMLInputElement>('input[type="radio"]')).some((input) =>
    radioInputSelected(input, row)
  );
}

export function checkboxHasValue(row: Element): boolean {
  return Array.from(row.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).some(
    (input) => input.checked
  );
}

export function fillRadio(row: Element, value: string): boolean {
  const wanted = normalizeChoice(value);
  const inputs = Array.from(row.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  const match =
    inputs.find((input) => normalizeChoice(optionLabelForInput(input, row)) === wanted) ??
    inputs.find((input) => {
      const label = normalizeChoice(optionLabelForInput(input, row));
      return label.includes(wanted) || wanted.includes(label);
    }) ??
    (inputs.length === 1 ? inputs[0] : undefined);

  if (!match) return false;
  if (radioInputSelected(match, row) && !hasFieldError(row)) return true;

  const label = optionLabelEl(match, row);
  (label ?? match).click();
  // Gem radios are React-controlled; the selected class may update after this stack.
  return true;
}

export function fillCheckbox(row: Element, value?: string): boolean {
  const inputs = Array.from(row.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
  if (inputs.length === 0) return false;

  if (checkboxHasValue(row) && inputs.length === 1) return true;

  if (!value?.trim()) {
    const first = inputs[0];
    if (!first) return false;
    if (!first.checked) first.click();
    return first.checked;
  }

  const wanted = normalizeChoice(value);
  const match = findCheckboxInput(inputs, row, wanted);

  if (!match) return false;
  if (!match.checked) match.click();
  return match.checked;
}

/** Check every option listed in a multi-select checkbox answer. */
export function fillCheckboxGroup(row: Element, value: string | string[]): boolean {
  const wanted = wantedCheckboxValues(value);
  if (wanted.length === 0) return false;

  const inputs = Array.from(row.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
  for (const choice of wanted) {
    const match = findCheckboxInput(inputs, row, choice);
    if (match && !match.checked) match.click();
  }

  return wanted.every((choice) => findCheckboxInput(inputs, row, choice)?.checked ?? false);
}

export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

export function nativeInputHasValue(row: Element): boolean {
  const el = textInput(row);
  return (el?.value ?? "").trim().length > 0;
}

export function fileInputHasValue(row: Element): boolean {
  const input = row.querySelector<HTMLInputElement>('input[type="file"]');
  if (input instanceof HTMLInputElement && (input.files?.length ?? 0) > 0) return true;
  const prompt = row.querySelector('[class*="promptText"]');
  const promptText = (prompt?.textContent ?? "").trim();
  return promptText.length > 0 && !/click to upload/i.test(promptText);
}

function readFloatingMenuOptions(): string[] {
  const menu = document.querySelector('#floating-ui-portal menu[role="listbox"]');
  if (!menu) return [];
  return Array.from(menu.querySelectorAll('[role="option"]'))
    .map((o) => (o.textContent ?? "").trim())
    .filter(Boolean);
}

export async function closeFloatingMenu(): Promise<void> {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await sleep(100);
}

export async function extractSelectOptions(row: Element): Promise<string[]> {
  const btn = selectButton(row);
  if (!btn) return [];
  btn.click();
  await sleep(200);

  const deadline = Date.now() + 3000;
  let options: string[] = [];
  while (Date.now() < deadline) {
    options = readFloatingMenuOptions();
    if (options.length > 0) break;
    await sleep(100);
  }

  await closeFloatingMenu();
  return options;
}

export async function fillSelect(row: Element, value: string): Promise<boolean> {
  if (selectHasValue(row)) return true;

  const btn = selectButton(row);
  if (!btn) return false;
  btn.click();
  await sleep(200);

  const wanted = value.trim().toLowerCase();
  const deadline = Date.now() + 3000;
  let options: HTMLElement[] = [];
  while (Date.now() < deadline) {
    const menu = document.querySelector('#floating-ui-portal menu[role="listbox"]');
    if (menu) {
      options = Array.from(menu.querySelectorAll<HTMLElement>('[role="option"]'));
      if (options.length > 0) break;
    }
    await sleep(100);
  }

  if (options.length === 0) {
    await closeFloatingMenu();
    return false;
  }

  const match =
    options.find((o) => (o.textContent ?? "").trim().toLowerCase() === wanted) ??
    options.find((o) => (o.textContent ?? "").trim().toLowerCase().includes(wanted)) ??
    options[0];

  match?.click();
  await sleep(200);
  return selectHasValue(row);
}

export function attachResumeFile(row: Element, dataBase64: string, filename: string): boolean {
  const input = row.querySelector<HTMLInputElement>('input[type="file"]');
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

export function clickApply(): boolean {
  const btn = document.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!btn) return false;
  btn.click();
  return true;
}

export function rowIsFilled(row: Element): boolean {
  const type = controlType(row);
  switch (type) {
    case "textarea":
    case "text":
      return nativeInputHasValue(row) && !hasFieldError(row);
    case "select":
      return selectHasValue(row) && !hasFieldError(row);
    case "file":
      return fileInputHasValue(row) && !hasFieldError(row);
    case "radio":
      return radioHasValue(row) && !hasFieldError(row);
    case "checkbox":
      return checkboxHasValue(row) && !hasFieldError(row);
    default:
      return false;
  }
}

/** Required custom questions in the apply form (label used as answer key). */
export function extractQuestionRows(root: Element): Element[] {
  return fieldRows(root).filter((row) => {
    const label = normalizedLabel(row);
    if (!label || isProfileFieldLabel(label)) return false;
    if (!isRequiredRow(row)) return false;
    if (isAutoCheckCheckbox(row)) return false;
    const type = controlType(row);
    return (
      type === "text" ||
      type === "textarea" ||
      type === "select" ||
      type === "radio" ||
      type === "checkbox"
    );
  });
}

export function fillProfileFields(root: Element, profile: BotProfileDetail): void {
  const values = buildProfileFormValues(profile);

  for (const row of fieldRows(root)) {
    const label = normalizedLabel(row);
    if (isAutoCheckCheckbox(row)) {
      fillCheckbox(row, "Yes");
      continue;
    }

    if (!isProfileFieldLabel(label) || label.toLowerCase().startsWith("resume")) continue;

    const value = values[label.startsWith("LinkedIn") ? "LinkedIn URL" : label] ?? "";
    if (!value) continue;

    const type = controlType(row);
    if (type === "text" || type === "textarea") {
      const el = textInput(row);
      if (el && !(el.value ?? "").trim()) setNativeValue(el, value);
    }
  }
}
