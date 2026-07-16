// Freshteam careers site DOM helpers.

import {
  buildProfileValuesById,
  FRESHTEAM_COVER_LETTER_FIELD,
  isPhoneFieldId,
  isProfileFieldId,
  normalizePhoneNumber,
} from "./profileMap";
import type { BotProfileDetail } from "../../types";

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

export function getForm(): HTMLFormElement | null {
  return document.querySelector<HTMLFormElement>('form[name="applicant_form"]');
}

export function hasApplyForm(): boolean {
  if (hasApplySuccess() || hasApplyFailed()) return false;
  return getForm() != null;
}

function isAlertVisible(id: string): boolean {
  const el = document.getElementById(id);
  return el != null && !el.classList.contains("hide");
}

/** Post-submit success — #applicant-success loses its hide class. */
export function hasApplySuccess(): boolean {
  return isAlertVisible("applicant-success");
}

/** Post-submit failure — #applicant-error loses its hide class. */
export function hasApplyFailed(): boolean {
  return isAlertVisible("applicant-error");
}

/** Submission reload attempt count from `?retry=` (0 when absent). */
export function getFreshteamRetryCount(): number {
  const raw = new URLSearchParams(location.search).get("retry");
  if (!raw) return 0;
  const n = parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/** Navigate to the same page with an updated `retry` query param. */
export function reloadWithFreshteamRetry(nextRetry: number): void {
  const url = new URL(location.href);
  url.searchParams.set("retry", String(nextRetry));
  location.href = url.toString();
}

export function isSuccessPage(): boolean {
  return hasApplySuccess();
}

export function isClosedPage(): boolean {
  const text = bodyText();
  return (
    /no longer accepting applications/i.test(text) ||
    /this (job|position|posting) (is )?(closed|no longer available)/i.test(text) ||
    /job (not found|no longer available)/i.test(text)
  );
}

function cleanLabelText(text: string): string {
  return text.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

function labelElement(group: Element): HTMLElement | null {
  return group.querySelector<HTMLElement>("label");
}

export function normalizedLabel(group: Element): string {
  if (isCoverLetterGroup(group)) return "Cover Letter";
  if (group.classList.contains("resume-upload")) return "Resume";

  const sectionTitle = group
    .closest(".section-group")
    ?.querySelector<HTMLElement>(".link-label-title");
  if (sectionTitle) return cleanLabelText(sectionTitle.textContent ?? "");

  const label = labelElement(group);
  return cleanLabelText(label?.textContent ?? "");
}

export function isRequiredGroup(group: Element): boolean {
  if (group.classList.contains("resume-upload")) {
    return group.querySelector("label .required, label span.required") != null;
  }

  if (isCoverLetterGroup(group)) {
    return group.querySelector(".required") != null;
  }

  const label = labelElement(group);
  if (!label) return false;
  return label.querySelector(".required") != null;
}

type GroupControl = "text" | "select" | "file" | "cover-letter";

function textInput(group: Element): HTMLInputElement | null {
  return group.querySelector<HTMLInputElement>(
    'input[type="text"]:not([type="hidden"]), input:not([type="hidden"]):not([type="file"]):not([type="submit"])'
  );
}

/** id attribute of the group's fillable control (input or select). */
export function groupControlId(group: Element): string {
  if (isCoverLetterGroup(group)) return FRESHTEAM_COVER_LETTER_FIELD;
  if (group.classList.contains("resume-upload") || group.querySelector('input[type="file"]#uploadFile')) {
    return "resume";
  }
  const control = group.querySelector<HTMLElement>("select") ?? textInput(group);
  return control?.id ?? "";
}

export function isCoverLetterGroup(group: Element): boolean {
  return (
    group.classList.contains("file-field") &&
    group.querySelector('input[type="file"]#uploadCoverLetter') != null
  );
}

export function coverLetterField(form: HTMLFormElement): Element | null {
  const input = form.querySelector<HTMLInputElement>("#uploadCoverLetter");
  return input?.closest(".file-field") ?? null;
}

/** Required cover letter file upload is present on the form. */
export function coverLetterFieldInForm(form: HTMLFormElement): boolean {
  const field = coverLetterField(form);
  return field != null && isRequiredGroup(field);
}

export function controlType(group: Element): GroupControl | null {
  if (isCoverLetterGroup(group)) return "cover-letter";
  if (group.classList.contains("resume-upload") || group.querySelector('input[type="file"]#uploadFile')) {
    return "file";
  }
  if (group.querySelector("select")) return "select";
  if (textInput(group)) return "text";
  return null;
}

export function fieldGroups(form: HTMLFormElement): Element[] {
  const groups: Element[] = [];

  const resumeUpload = form.querySelector(".resume-upload");
  if (resumeUpload && isRequiredGroup(resumeUpload)) {
    groups.push(resumeUpload);
  }

  const coverLetter = coverLetterField(form);
  if (coverLetter && isRequiredGroup(coverLetter)) {
    groups.push(coverLetter);
  }

  form.querySelectorAll<HTMLElement>(".form-group").forEach((group) => {
    if (!group.querySelector("input, select, textarea")) return;
    if (!isRequiredGroup(group)) return;
    groups.push(group);
  });

  return groups;
}

export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

export function fillTextInput(group: Element, value: string): boolean {
  const el = textInput(group);
  if (!el) return false;
  if ((el.value ?? "").trim().length > 0) return true;
  const normalized = isPhoneFieldId(el.id) ? normalizePhoneNumber(value) : value;
  setNativeValue(el, normalized);
  return (el.value ?? "").trim().length > 0;
}

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function isPlaceholderSelectOption(option: HTMLOptionElement): boolean {
  const text = (option.textContent ?? "").trim().toLowerCase();
  return option.value === "" || /^--\s*choose/i.test(text);
}

function selectableOptions(select: HTMLSelectElement): HTMLOptionElement[] {
  return Array.from(select.options).filter((option) => !isPlaceholderSelectOption(option));
}

export function extractSelectOptions(group: Element): string[] {
  const select = group.querySelector<HTMLSelectElement>("select");
  if (!select) return [];
  return selectableOptions(select)
    .map((option) => (option.textContent ?? option.value).trim())
    .filter(Boolean);
}

export function fillSelect(group: Element, value: string): boolean {
  const select = group.querySelector<HTMLSelectElement>("select");
  if (!select) return false;
  if (selectHasValue(group)) return true;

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
  return selectHasValue(group);
}

export function selectHasValue(group: Element): boolean {
  const select = group.querySelector<HTMLSelectElement>("select");
  if (!select) return false;
  const selected = select.selectedOptions[0];
  if (!selected) return false;
  return !isPlaceholderSelectOption(selected);
}

export function nativeInputHasValue(group: Element): boolean {
  const el = textInput(group);
  return (el?.value ?? "").trim().length > 0;
}

export function resumeUploaded(form: HTMLFormElement): boolean {
  const resumeId = form.querySelector<HTMLInputElement>("#resume_id");
  if ((resumeId?.value ?? "").trim().length > 0) return true;

  const input = form.querySelector<HTMLInputElement>("#uploadFile");
  return input instanceof HTMLInputElement && (input.files?.length ?? 0) > 0;
}

export function coverLetterUploaded(form: HTMLFormElement): boolean {
  const input = form.querySelector<HTMLInputElement>("#uploadCoverLetter");
  if (input instanceof HTMLInputElement && (input.files?.length ?? 0) > 0) return true;

  const nameEl = form.querySelector("#sanitizedCoverLetterName");
  if (nameEl && (nameEl.textContent ?? "").trim().length > 0) return true;

  const del = form.querySelector("#cover-letter-delete");
  return del != null && !del.classList.contains("hide");
}

export function attachResumeFile(dataBase64: string, filename: string): boolean {
  const form = getForm();
  if (!form) return false;

  const input = form.querySelector<HTMLInputElement>("#uploadFile");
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

export function attachCoverLetterFile(dataBase64: string, filename: string): boolean {
  const form = getForm();
  if (!form) return false;
  if (coverLetterUploaded(form)) return true;

  const input = form.querySelector<HTMLInputElement>("#uploadCoverLetter");
  if (!(input instanceof HTMLInputElement)) return false;

  try {
    const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
    const file = new File([bytes], filename || "cover letter.pdf", { type: "application/pdf" });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return coverLetterUploaded(form);
  } catch {
    return false;
  }
}

export function groupIsFilled(group: Element, form: HTMLFormElement): boolean {
  const type = controlType(group);
  switch (type) {
    case "text":
      return nativeInputHasValue(group);
    case "select":
      return selectHasValue(group);
    case "file":
      return resumeUploaded(form);
    case "cover-letter":
      return coverLetterUploaded(form);
    default:
      return false;
  }
}

export function isProfileGroup(group: Element): boolean {
  const type = controlType(group);
  if (type === "cover-letter") return false;
  if (type === "file") return true;
  return isProfileFieldId(groupControlId(group));
}

export function hasRecaptcha(): boolean {
  const form = getForm();
  if (!form) return false;
  return form.querySelector("#g-recaptcha-response, .g-recaptcha") != null;
}

export function recaptchaTokenPresent(): boolean {
  const token = document.querySelector<HTMLTextAreaElement>("#g-recaptcha-response")?.value ?? "";
  return token.trim().length > 0;
}

export function hasSubmitApplicationButton(): boolean {
  return document.querySelector<HTMLElement>("#submit-button") != null;
}

export function clickSubmitApplication(): boolean {
  const btn = document.querySelector<HTMLElement>("#submit-button");
  if (!btn) return false;
  btn.click();
  return true;
}

function fillInputById(id: string, value: string): void {
  if (!value) return;
  const el = document.getElementById(id);
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    if (!(el.value ?? "").trim()) setNativeValue(el, value);
  }
}

export function fillProfileFields(profile: BotProfileDetail): void {
  const values = buildProfileValuesById(profile);
  for (const [id, value] of Object.entries(values)) {
    fillInputById(id, value);
  }
}
