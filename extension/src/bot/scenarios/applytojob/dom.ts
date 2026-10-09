// ApplyToJob / Resumator DOM helpers.

import type { BotProfileDetail } from "../../types";
import { buildProfileFormValues, isProfileFieldId } from "./profileMap";

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

export function getForm(): HTMLFormElement | null {
  return (
    document.querySelector<HTMLFormElement>('form[data-test="form_submit_new_resume"]') ??
    document.querySelector<HTMLFormElement>("form#form_submit_new_resume") ??
    document.querySelector<HTMLFormElement>('form[action*=".applytojob.com/apply/"]')
  );
}

export function hasApplyForm(): boolean {
  return getForm() != null && document.querySelector("#resumator-submit-resume") != null;
}

/** Post-submit confirmation — /apply/confirm/[job id]. */
export function isConfirmationUrl(url = location.href): boolean {
  try {
    return /^\/apply\/confirm\/[^/?#]+/i.test(new URL(url).pathname);
  } catch {
    return /\/apply\/confirm\/[^/?#]+/i.test(url);
  }
}

/** Post-submit confirmation copy on the career page. */
export function isSuccessPage(): boolean {
  if (isConfirmationUrl()) return true;
  const text = bodyText();
  return (
    /your application has been received/i.test(text) ||
    /thank you for your interest in this position/i.test(text)
  );
}

/** Closed or inactive posting — position removed, on hold, or employer account deactivated. */
export function isClosedPage(): boolean {
  const text = bodyText();
  if (/this account is no longer active/i.test(text)) return true;
  if (/hiring for this position has been put on hold/i.test(text)) return true;

  const header = document.querySelector(".job-header");
  const headerText = header?.textContent ?? "";
  if (header && /this position is no longer available/i.test(headerText)) return true;
  if (header && /hiring for this position has been put on hold/i.test(headerText)) return true;

  return /this position is no longer available|position is no longer available/i.test(text);
}

const SKIP_FIELD_ROW_IDS = new Set([
  "resumator-message-required",
  "resumator-submit",
  "resumator-recaptcha",
  "resumator-resumes-title",
]);

function isFieldRow(row: Element): boolean {
  const id = row.id ?? "";
  if (SKIP_FIELD_ROW_IDS.has(id)) return false;
  return row.querySelector('input:not([type="hidden"]), textarea, select') != null;
}

export function fieldRows(form: HTMLFormElement): Element[] {
  const classic = Array.from(form.querySelectorAll(".form-group")).filter(isFieldRow);
  if (classic.length > 0) return classic;

  return Array.from(form.querySelectorAll(".resumator-field-wrapper")).filter((row) => {
    const id = row.id ?? "";
    if (!id || SKIP_FIELD_ROW_IDS.has(id)) return false;
    return row.querySelector("input, textarea, select") != null;
  });
}

function labelElement(row: Element): HTMLElement | null {
  return (
    row.querySelector<HTMLElement>("label.control-label") ??
    row.querySelector<HTMLElement>(".resumator-label") ??
    row.querySelector<HTMLElement>("label")
  );
}

function cleanLabelText(text: string): string {
  return text.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

export function normalizedLabel(row: Element): string {
  if (row.id === "resumator-linkedin") return "LinkedIn profile URL";

  const label = labelElement(row);
  return cleanLabelText(label?.textContent ?? "");
}

export function isRequiredRow(row: Element): boolean {
  if (row.querySelector(".asterisk")) return true;

  const labelText = labelElement(row)?.textContent ?? "";
  if (/\*/.test(labelText)) return true;

  return Array.from(
    row.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      "input, textarea, select"
    )
  ).some((el) => el.required);
}

type RowControl = "text" | "textarea" | "file" | "select" | "checkbox" | "radio" | "date";

function questionnaireCheckboxInputs(row: Element): HTMLInputElement[] {
  return Array.from(row.querySelectorAll<HTMLInputElement>("input.resumator-questionnaire-checkbox"));
}

/** ApplyToJob questionnaire single-choice answers rendered as Yes/No checkboxes. */
export function isQuestionnaireCheckboxRow(row: Element): boolean {
  return questionnaireCheckboxInputs(row).length > 0;
}

export function isMultiQuestionnaireCheckboxRow(row: Element): boolean {
  return questionnaireCheckboxInputs(row).length > 2;
}

export function isSingleChoiceQuestionnaireCheckboxRow(row: Element): boolean {
  const count = questionnaireCheckboxInputs(row).length;
  return count > 0 && count <= 2;
}

/** JazzHR / Resumator jQuery UI datepicker (e.g. #resumator-start-value). */
export function isDatePickerRow(row: Element): boolean {
  return (
    row.querySelector<HTMLInputElement>(
      "input.resumator-datepicker, input.hasDatepicker, #resumator-start-value"
    ) != null
  );
}

export function controlType(row: Element): RowControl | null {
  if (row.querySelector('input[type="file"]')) return "file";
  if (isDatePickerRow(row)) return "date";
  if (row.querySelector("textarea") && !row.querySelector('input[type="file"]')) return "textarea";
  if (row.querySelector("select")) return "select";
  if (row.querySelector('input[type="radio"]') || isSingleChoiceQuestionnaireCheckboxRow(row)) {
    return "radio";
  }
  if (isMultiQuestionnaireCheckboxRow(row) || row.querySelector('input[type="checkbox"]')) {
    return "checkbox";
  }
  if (textInput(row)) return "text";
  return null;
}

function visibleTextInputSelector(): string {
  return 'input:not([type="hidden"]):not([type="file"]):not([type="radio"]):not([type="checkbox"]):not([type="submit"])';
}

function textInput(row: Element): HTMLInputElement | HTMLTextAreaElement | null {
  return (
    row.querySelector<HTMLTextAreaElement>("textarea") ??
    row.querySelector<HTMLInputElement>(visibleTextInputSelector())
  );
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
  setNativeValue(el, value);
  return true;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** JazzHR datepicker dateFormat `yy-mm-dd` (e.g. 2026-10-08). */
export function formatIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function isWordDate(value: string): boolean {
  return /^(immediately|asap|now|today|n\/?a)$/i.test(value.trim());
}

function isCalendarDate(value: string): boolean {
  const v = value.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(v) || /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(v);
}

/** Turn a ChatGPT answer into yyyy-mm-dd. Words like "Immediately" become today. */
export function toIsoDate(value: string): string {
  const v = value.trim();
  const iso = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return formatIsoDate(new Date(year, month - 1, day));
    }
  }

  const slash = v.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (slash) {
    const month = Number(slash[1]);
    const day = Number(slash[2]);
    let year = Number(slash[3]);
    if (slash[3].length === 2) year += 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && year >= 1900) {
      return formatIsoDate(new Date(year, month - 1, day));
    }
  }

  return formatIsoDate(new Date());
}

type DatepickerJQuery = (el: Element) => {
  datepicker?: (method: "setDate", date: Date | null) => void;
};

function datepickerJQuery(): DatepickerJQuery | null {
  const jq = (window as Window & { jQuery?: DatepickerJQuery }).jQuery;
  return typeof jq === "function" ? jq : null;
}

function applyDatepickerValue(el: HTMLInputElement, formatted: string): void {
  const jq = datepickerJQuery();
  const parsed = formatted.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (jq && parsed) {
    try {
      const widget = jq(el);
      if (typeof widget.datepicker === "function") {
        widget.datepicker(
          "setDate",
          new Date(Number(parsed[1]), Number(parsed[2]) - 1, Number(parsed[3]))
        );
        const current = (el.value ?? "").trim();
        if (current && !isWordDate(current)) return;
      }
    } catch {
      /* native fallback */
    }
  }
  setNativeValue(el, formatted);
}

/** Fill a Resumator datepicker with yyyy-mm-dd. Non-dates become today's date. */
export function fillDateInput(row: Element, value: string): boolean {
  const el = textInput(row);
  if (!(el instanceof HTMLInputElement)) return false;
  applyDatepickerValue(el, toIsoDate(value));
  return dateInputHasValue(row);
}

export function dateInputHasValue(row: Element): boolean {
  const el = textInput(row);
  const value = (el?.value ?? "").trim();
  return Boolean(value) && !isWordDate(value) && isCalendarDate(value);
}

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function isPlaceholderSelectOption(option: HTMLOptionElement): boolean {
  if (option.value === "resumator_no_selection") return true;
  const text = (option.textContent ?? "").trim().toLowerCase();
  if (/^--\s*no answer/i.test(text) || text === "no answer") return true;
  return option.value === "0" && text === "no answer";
}

function selectableOptions(select: HTMLSelectElement): HTMLOptionElement[] {
  return Array.from(select.options).filter((option) => !isPlaceholderSelectOption(option));
}

export function extractSelectOptions(row: Element): string[] {
  const select = row.querySelector<HTMLSelectElement>("select");
  if (!select) return [];
  return selectableOptions(select)
    .map((option) => (option.textContent ?? option.value).trim())
    .filter(Boolean);
}

export function fillSelect(row: Element, value: string): boolean {
  const select = row.querySelector<HTMLSelectElement>("select");
  if (!select) return false;
  if (selectHasValue(row)) return true;

  const wanted = normalizeChoice(value);
  const options = selectableOptions(select);
  const match =
    options.find((option) => normalizeChoice(option.textContent ?? option.value) === wanted) ??
    options.find((option) => normalizeChoice(option.textContent ?? option.value).includes(wanted)) ??
    options.find((option) => wanted.includes(normalizeChoice(option.textContent ?? option.value))) ??
    options[0];

  if (!match) return false;
  select.value = match.value;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
  return selectHasValue(row);
}

function choiceInputs(row: Element): HTMLInputElement[] {
  const radios = Array.from(row.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  if (radios.length > 0) return radios;
  return isSingleChoiceQuestionnaireCheckboxRow(row) ? questionnaireCheckboxInputs(row) : [];
}

export function extractCheckboxOptions(row: Element): string[] {
  return questionnaireCheckboxInputs(row)
    .map((input) => optionLabelForInput(input, row))
    .filter(Boolean);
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
    inputs.find((input) => normalizeChoice(input.value || optionLabelForInput(input, row)) === choice) ??
    inputs.find((input) => normalizeChoice(optionLabelForInput(input, row)) === choice) ??
    inputs.find((input) => {
      const label = normalizeChoice(optionLabelForInput(input, row));
      return label.includes(choice) || choice.includes(label);
    })
  );
}

export function fillCheckboxGroup(row: Element, value: string | string[]): boolean {
  const wanted = wantedCheckboxValues(value);
  if (wanted.length === 0) return false;

  const inputs = questionnaireCheckboxInputs(row);
  for (const choice of wanted) {
    const match = findCheckboxInput(inputs, row, choice);
    if (match && !match.checked) match.click();
  }

  return wanted.every((choice) => findCheckboxInput(inputs, row, choice)?.checked ?? false);
}

export function checkboxGroupHasValue(row: Element): boolean {
  if (questionnaireCheckboxInputs(row).some((input) => input.checked)) return true;

  const hidden = row.querySelector<HTMLInputElement>("input.resumator-questionnaire-checkbox-answer");
  return (hidden?.value ?? "").trim().length > 0;
}

function optionLabelForInput(input: HTMLInputElement, row: Element): string {
  const id = input.id;
  const label = id ? row.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(id)}"]`) : null;
  const fromLabel = cleanLabelText(label?.textContent ?? input.closest("label")?.textContent ?? "");
  return fromLabel || (input.value ?? "").trim();
}

export function extractRadioOptions(row: Element): string[] {
  return choiceInputs(row)
    .map((input) => optionLabelForInput(input, row))
    .filter(Boolean);
}

export function fillRadio(row: Element, value: string): boolean {
  if (radioHasValue(row)) return true;

  const wanted = normalizeChoice(value);
  const inputs = choiceInputs(row);
  const match =
    inputs.find((input) => normalizeChoice(input.value || optionLabelForInput(input, row)) === wanted) ??
    inputs.find((input) => normalizeChoice(optionLabelForInput(input, row)) === wanted) ??
    inputs.find((input) => normalizeChoice(optionLabelForInput(input, row)).includes(wanted)) ??
    inputs.find((input) => wanted.includes(normalizeChoice(optionLabelForInput(input, row)))) ??
    inputs[0];

  if (!match) return false;
  if (!match.checked) match.click();
  return match.checked;
}

export function attachResumeFile(dataBase64: string, filename: string): boolean {
  const input = document.querySelector<HTMLInputElement>("#resumator-resume-value");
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

export function nativeInputHasValue(row: Element): boolean {
  const el = textInput(row);
  return (el?.value ?? "").trim().length > 0;
}

export function selectHasValue(row: Element): boolean {
  const select = row.querySelector<HTMLSelectElement>("select");
  if (!select) return false;
  const selected = select.selectedOptions[0];
  if (!selected) return false;
  return !isPlaceholderSelectOption(selected);
}

export function radioHasValue(row: Element): boolean {
  if (choiceInputs(row).some((input) => input.checked)) return true;

  const hidden = row.querySelector<HTMLInputElement>("input.resumator-questionnaire-checkbox-answer");
  return (hidden?.value ?? "").trim().length > 0;
}

export function fileInputHasValue(): boolean {
  const input = document.querySelector<HTMLInputElement>("#resumator-resume-value");
  return input instanceof HTMLInputElement && (input.files?.length ?? 0) > 0;
}

export function rowFieldError(row: Element): string {
  const error = row.querySelector(".dv_error, .resumator-error");
  return (error?.textContent ?? "").replace(/\s+/g, " ").trim();
}

export function rowHasError(row: Element): boolean {
  return rowFieldError(row).length > 0;
}

export function extractFieldErrors(): Record<string, string> {
  const form = getForm();
  if (!form) return {};

  const errors: Record<string, string> = {};
  for (const row of fieldRows(form)) {
    const message = rowFieldError(row);
    if (!message) continue;
    const label = normalizedLabel(row);
    if (label) errors[label] = message;
  }
  return errors;
}

export function clearRowValue(row: Element): void {
  const type = controlType(row);
  switch (type) {
    case "textarea":
    case "text":
    case "date": {
      const el = textInput(row);
      if (el) setNativeValue(el, "");
      break;
    }
    case "select": {
      const select = row.querySelector<HTMLSelectElement>("select");
      if (!select) break;
      const placeholder = Array.from(select.options).find(isPlaceholderSelectOption);
      select.value = placeholder?.value ?? select.options[0]?.value ?? "";
      select.dispatchEvent(new Event("input", { bubbles: true }));
      select.dispatchEvent(new Event("change", { bubbles: true }));
      break;
    }
    case "radio": {
      for (const input of choiceInputs(row)) {
        if (input.checked) input.click();
      }
      break;
    }
    case "checkbox": {
      for (const input of questionnaireCheckboxInputs(row)) {
        if (input.checked) input.click();
      }
      break;
    }
    default:
      break;
  }
}

/** Clear values for fields showing validation errors; returns label → error message. */
export function clearFieldsWithErrors(): Record<string, string> {
  const errors = extractFieldErrors();
  const form = getForm();
  if (!form || Object.keys(errors).length === 0) return errors;

  for (const row of fieldRows(form)) {
    if (rowHasError(row)) clearRowValue(row);
  }
  return errors;
}

export function removeFieldErrorNodes(): void {
  const form = getForm();
  if (!form) return;
  form.querySelectorAll(".dv_error, .resumator-error").forEach((el) => el.remove());
}

export function rowIsFilled(row: Element): boolean {
  const type = controlType(row);
  switch (type) {
    case "textarea":
    case "text":
      return nativeInputHasValue(row);
    case "date":
      return dateInputHasValue(row);
    case "select":
      return selectHasValue(row);
    case "file":
      return fileInputHasValue();
    case "radio":
      return radioHasValue(row);
    case "checkbox":
      return checkboxGroupHasValue(row);
    default:
      return false;
  }
}

function fillInputById(id: string, value: string): void {
  if (!value) return;
  const el = document.getElementById(id);
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    if (!(el.value ?? "").trim()) setNativeValue(el, value);
  }
}

/** Primary input id for a form row (file input preferred over paste-resume textarea). */
export function rowPrimaryInputId(row: Element): string | null {
  const file = row.querySelector<HTMLInputElement>('input[type="file"]');
  if (file?.id) return file.id;

  const select = row.querySelector<HTMLSelectElement>("select");
  if (select?.id) return select.id;

  const textarea = row.querySelector<HTMLTextAreaElement>("textarea");
  if (textarea?.id && textarea.id !== "resumator-resumetext-value") return textarea.id;

  const input = row.querySelector<HTMLInputElement>(visibleTextInputSelector());
  return input?.id ?? null;
}

export function fillProfileFields(profile: BotProfileDetail): void {
  const values = buildProfileFormValues(profile);
  for (const [id, value] of Object.entries(values)) {
    fillInputById(id, value);
  }
}

export function isProfileRow(row: Element): boolean {
  const inputId = rowPrimaryInputId(row);
  return inputId != null && isProfileFieldId(inputId);
}

export function hasRecaptcha(): boolean {
  const form = getForm();
  if (!form) return false;
  return (
    form.querySelector("#resumator-recaptcha") != null ||
    form.querySelector(".g-recaptcha") != null
  );
}

export function recaptchaTokenPresent(): boolean {
  const token =
    document.querySelector<HTMLInputElement>("#recaptcha-token")?.value ??
    document.querySelector<HTMLTextAreaElement>("#g-recaptcha-response")?.value ??
    "";
  return token.trim().length > 0;
}

export function clickChooseUpload(): void {
  const upload = document.querySelector<HTMLElement>("#resumator-choose-upload");
  if (upload && !document.querySelector("#resumator-resume-upload-wrapper:not(.none)")) {
    upload.click();
  }
}

export function clickSubmitApplication(): boolean {
  const btn = document.querySelector<HTMLElement>("#resumator-submit-resume");
  if (!btn) return false;
  btn.click();
  return true;
}
