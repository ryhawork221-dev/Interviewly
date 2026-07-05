// ApplyToJob / Resumator DOM helpers.

import type { BotProfileDetail } from "../../types";
import { buildProfileFormValues, isProfileFieldLabel } from "./profileMap";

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

/** Closed posting page — "This position is no longer available." in .job-header. */
export function isClosedPage(): boolean {
  const header = document.querySelector(".job-header");
  if (header && /this position is no longer available/i.test(header.textContent ?? "")) {
    return true;
  }
  return /this position is no longer available/i.test(bodyText());
}

export function fieldRows(form: HTMLFormElement): Element[] {
  return Array.from(form.querySelectorAll(".job-form-fields > .form-group"));
}

function cleanLabelText(text: string): string {
  return text.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

export function normalizedLabel(row: Element): string {
  const label =
    row.querySelector<HTMLElement>("label.control-label") ??
    row.querySelector<HTMLElement>(".resumator-label") ??
    row.querySelector<HTMLElement>("label");
  return cleanLabelText(label?.textContent ?? "");
}

export function isRequiredRow(row: Element): boolean {
  if (row.querySelector(".asterisk")) return true;
  return Array.from(
    row.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      "input, textarea, select"
    )
  ).some((el) => el.required);
}

type RowControl = "text" | "textarea" | "file" | "select" | "checkbox" | "radio";

function questionnaireCheckboxInputs(row: Element): HTMLInputElement[] {
  return Array.from(row.querySelectorAll<HTMLInputElement>("input.resumator-questionnaire-checkbox"));
}

/** ApplyToJob questionnaire single-choice answers rendered as Yes/No checkboxes. */
export function isQuestionnaireCheckboxRow(row: Element): boolean {
  return questionnaireCheckboxInputs(row).length > 0;
}

export function controlType(row: Element): RowControl | null {
  if (row.querySelector('input[type="file"]')) return "file";
  if (row.querySelector("textarea")) return "textarea";
  if (row.querySelector("select")) return "select";
  if (row.querySelector('input[type="radio"]') || isQuestionnaireCheckboxRow(row)) return "radio";
  if (row.querySelector('input[type="checkbox"]')) return "checkbox";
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

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function extractSelectOptions(row: Element): string[] {
  const select = row.querySelector<HTMLSelectElement>("select");
  if (!select) return [];
  return Array.from(select.options)
    .filter((option) => option.value !== "resumator_no_selection")
    .map((option) => (option.textContent ?? option.value).trim())
    .filter(Boolean);
}

export function fillSelect(row: Element, value: string): boolean {
  const select = row.querySelector<HTMLSelectElement>("select");
  if (!select) return false;
  if (selectHasValue(row)) return true;

  const wanted = normalizeChoice(value);
  const options = Array.from(select.options).filter((option) => option.value !== "resumator_no_selection");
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
  return questionnaireCheckboxInputs(row);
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
  return select.value.trim().length > 0 && select.value !== "resumator_no_selection";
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

export function rowIsFilled(row: Element): boolean {
  const type = controlType(row);
  switch (type) {
    case "textarea":
    case "text":
      return nativeInputHasValue(row);
    case "select":
      return selectHasValue(row);
    case "file":
      return fileInputHasValue();
    case "radio":
      return radioHasValue(row);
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

export function fillProfileFields(profile: BotProfileDetail): void {
  const values = buildProfileFormValues(profile);
  fillInputById("resumator-firstname-value", values["First Name"] ?? "");
  fillInputById("resumator-lastname-value", values["Last Name"] ?? "");
  fillInputById("resumator-email-value", values["Email Address"] ?? "");
  fillInputById("resumator-phone-value", values.Phone ?? "");
  fillInputById("resumator-address-value", values.Address ?? "");
  fillInputById("resumator-city-value", values.City ?? "");
  fillInputById("resumator-state-value", values["State/Province"] ?? "");
  fillInputById("resumator-postal-value", values.Postal ?? "");
}

export function isProfileRow(row: Element): boolean {
  return isProfileFieldLabel(normalizedLabel(row));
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
