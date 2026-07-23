// Gusto ATS (jobs.gusto.com) DOM helpers.

import type { BotProfileDetail } from "../../types";
import {
  buildProfileValuesByName,
  GUSTO_PROFILE_FIELDS,
} from "./profileMap";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

// --- Description (job posting) ---------------------------------------------

/** Job posting page (`/postings/[slug]` without `/applicants/new`). */
export function isJobDescriptionPage(url: string = location.href): boolean {
  try {
    const parsed = new URL(url);
    if (!/^jobs\.gusto\.com$/i.test(parsed.hostname)) return false;
    return /^\/postings\/[^/]+\/?$/i.test(parsed.pathname);
  } catch {
    return (
      /jobs\.gusto\.com\/postings\/[^/?#]+\/?(?:[?#]|$)/i.test(url) &&
      !/\/applicants\/new/i.test(url)
    );
  }
}

/** Build `.../postings/[slug]/applicants/new` (preserves query). */
export function buildApplyUrl(url: string = location.href): string | null {
  try {
    const u = new URL(url);
    const match = u.pathname.match(/^(\/postings\/[^/]+)(?:\/applicants(?:\/new)?)?\/?$/i);
    if (!match) return null;
    u.pathname = `${match[1]}/applicants/new`;
    return u.href;
  } catch {
    return null;
  }
}

/** Navigate to `/applicants/new` when missing. */
export function goToApplyFromDescription(): boolean {
  const applyUrl = buildApplyUrl();
  if (!applyUrl || applyUrl === location.href) return false;
  location.assign(applyUrl);
  return true;
}

/** Post-submit confirmation URL: `/postings/[slug]/applicants` (not `/new`). */
export function isApplicantsSuccessUrl(url: string = location.href): boolean {
  try {
    const parsed = new URL(url);
    return /^\/postings\/[^/]+\/applicants\/?$/i.test(parsed.pathname);
  } catch {
    return /\/postings\/[^/?#]+\/applicants\/?(?:[?#]|$)/i.test(url);
  }
}

// --- Form ------------------------------------------------------------------

export function getForm(): HTMLFormElement | null {
  return document.querySelector<HTMLFormElement>("form#job-applicant-form");
}

export function hasApplyForm(): boolean {
  if (hasApplySuccess()) return false;
  if (isClosedPage()) return false;
  return getForm() != null;
}

/**
 * Success confirmation:
 * `<p>Success!</p><p>Your application was submitted</p>`
 * URL: `/postings/[slug]/applicants`
 */
export function hasApplySuccess(): boolean {
  if (isApplicantsSuccessUrl()) return true;
  if (getForm()) return false;

  const text = bodyText();
  return (
    (/success!?/i.test(text) && /your application was submitted/i.test(text)) ||
    /thanks for applying/i.test(text) ||
    /thank you for (your )?application/i.test(text)
  );
}

export function isSuccessPage(): boolean {
  return hasApplySuccess();
}

/**
 * Closed / unavailable posting:
 * - 410 error-page: "This job posting is no longer available."
 * - Finish Setup: account still being set up (jobs not posted yet).
 */
export function isClosedPage(): boolean {
  if (document.body?.classList.contains("error-page")) {
    const text = bodyText();
    if (/410\s*error/i.test(text) || /job posting is no longer available/i.test(text)) {
      return true;
    }
  }

  if (document.querySelector(".finishSetup")) {
    const text = bodyText();
    if (
      /just a few more steps to go/i.test(text) ||
      /account is still being set[- ]?up/i.test(text) ||
      /jobs will be automatically posted/i.test(text)
    ) {
      return true;
    }
  }

  const text = bodyText();
  return (
    /job posting is no longer available/i.test(text) ||
    /account is still being set[- ]?up/i.test(text) ||
    /no longer accepting applications/i.test(text) ||
    /this (job|posting|position) (is )?(closed|no longer available)/i.test(text) ||
    /job (not found|no longer available)/i.test(text) ||
    /position has been filled/i.test(text)
  );
}

function cleanLabelText(text: string): string {
  return text.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

function controlIsRequired(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): boolean {
  if (el.required) return true;
  return el.getAttribute("required") != null;
}

function inputByName(name: string): HTMLInputElement | HTMLTextAreaElement | null {
  const form = getForm();
  if (!form) return null;
  return (
    form.querySelector<HTMLTextAreaElement>(`textarea[name="${CSS.escape(name)}"]`) ??
    form.querySelector<HTMLInputElement>(`input[name="${CSS.escape(name)}"]`)
  );
}

export function nativeInputHasValue(name: string): boolean {
  const input = inputByName(name);
  return (input?.value ?? "").trim().length > 0;
}

export function fillTextInputByName(name: string, value: string): boolean {
  if (!value.trim()) return false;
  if (nativeInputHasValue(name)) return true;

  const input = inputByName(name);
  if (!input) return false;

  setNativeValue(input, value.trim());
  return nativeInputHasValue(name);
}

// --- Resume / cover letter -------------------------------------------------

function fileInputByName(name: string): HTMLInputElement | null {
  const form = getForm();
  if (!form) return null;
  return form.querySelector<HTMLInputElement>(
    `input[type="file"][name="${CSS.escape(name)}"]`
  );
}

function fileUploadRoot(input: HTMLInputElement | null): Element | null {
  if (!input) return null;
  return input.closest('[data-controller="file-upload"]') ?? input.parentElement;
}

/**
 * Stimulus file-upload complete — fileLabelContainer shown with a filename.
 */
function fileUploadComplete(input: HTMLInputElement | null): boolean {
  const root = fileUploadRoot(input);
  if (!root) return false;

  const labelContainer = root.querySelector<HTMLElement>(
    '[data-file-upload-target="fileLabelContainer"]'
  );
  if (labelContainer && !labelContainer.classList.contains("hidden")) {
    const label = root.querySelector<HTMLElement>('[data-file-upload-target="fileLabel"]');
    if ((label?.textContent ?? "").trim().length > 0) return true;
  }

  return input instanceof HTMLInputElement && (input.files?.length ?? 0) > 0;
}

function attachFileToInput(
  input: HTMLInputElement | null,
  dataBase64: string,
  filename: string,
  fallbackName: string
): boolean {
  if (!input) return false;
  if (fileUploadComplete(input)) return true;

  try {
    const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
    const file = new File([bytes], filename || fallbackName, { type: "application/pdf" });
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

export function isResumeRequired(): boolean {
  const input = resumeInput();
  if (!input) return false;
  return controlIsRequired(input);
}

export function resumeInput(): HTMLInputElement | null {
  return fileInputByName(GUSTO_PROFILE_FIELDS.resume);
}

export function resumeUploadComplete(): boolean {
  return fileUploadComplete(resumeInput());
}

export function resumeIsSatisfied(): boolean {
  if (!isResumeRequired()) return true;
  return resumeUploadComplete();
}

export function attachResumeFile(dataBase64: string, filename: string): boolean {
  return attachFileToInput(resumeInput(), dataBase64, filename, "resume.pdf");
}

export function isCoverLetterRequired(): boolean {
  const input = coverLetterInput();
  if (!input) return false;
  return controlIsRequired(input);
}

export function coverLetterInput(): HTMLInputElement | null {
  return fileInputByName(GUSTO_PROFILE_FIELDS.coverLetter);
}

export function coverLetterUploadComplete(): boolean {
  return fileUploadComplete(coverLetterInput());
}

export function coverLetterIsSatisfied(): boolean {
  if (!isCoverLetterRequired()) return true;
  return coverLetterUploadComplete();
}

export function attachCoverLetterFile(dataBase64: string, filename: string): boolean {
  return attachFileToInput(coverLetterInput(), dataBase64, filename, "cover letter.pdf");
}

const PROFILE_NAMES_IN_ORDER = [
  GUSTO_PROFILE_FIELDS.firstName,
  GUSTO_PROFILE_FIELDS.lastName,
  GUSTO_PROFILE_FIELDS.email,
  GUSTO_PROFILE_FIELDS.phone,
  GUSTO_PROFILE_FIELDS.middleName,
] as const;

/** Required named profile inputs present on the form. */
export function requiredProfileFieldNames(form: HTMLFormElement): string[] {
  const names: string[] = [];

  for (const name of PROFILE_NAMES_IN_ORDER) {
    const input = form.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      `input[name="${CSS.escape(name)}"], textarea[name="${CSS.escape(name)}"]`
    );
    if (!input) continue;
    if (!controlIsRequired(input)) continue;
    if (!names.includes(name)) names.push(name);
  }

  return names;
}

export type CustomQuestionControl = "radio" | "checkbox" | "textarea" | "text" | "select";

export interface CustomQuestion {
  id: string;
  label: string;
  control: CustomQuestionControl;
  element: Element;
  name?: string;
}

const VISIBLE_TEXT_INPUT_SELECTOR =
  'input:not([type="hidden"]):not([type="file"]):not([type="radio"]):not([type="checkbox"]):not([type="submit"]):not([type="button"])';

function detectControl(container: Element): CustomQuestionControl | null {
  if (container.querySelector('input[type="radio"]')) return "radio";
  if (container.querySelector('input[type="checkbox"]')) return "checkbox";
  if (container.querySelector("select")) return "select";
  if (container.querySelector("textarea")) return "textarea";
  if (container.querySelector(VISIBLE_TEXT_INPUT_SELECTOR)) return "text";
  return null;
}

function answerBlocks(form: HTMLFormElement): HTMLElement[] {
  return Array.from(
    form.querySelectorAll<HTMLInputElement>(
      'input[type="hidden"][name*="[answers_attributes]"][name$="[question_uuid]"]'
    )
  )
    .map((el) => el.parentElement)
    .filter((el): el is HTMLElement => el instanceof HTMLElement);
}

function answerQuestionUuid(block: Element): string {
  const input = block.querySelector<HTMLInputElement>(
    'input[type="hidden"][name$="[question_uuid]"]'
  );
  return (input?.value ?? "").trim();
}

function answerQuestionLabel(block: Element): string {
  const label = block.querySelector("label");
  return cleanLabelText(label?.textContent ?? "");
}

function answerQuestionIsRequired(block: Element): boolean {
  for (const el of Array.from(
    block.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      "input:not([type='hidden']), textarea, select"
    )
  )) {
    if (controlIsRequired(el)) return true;
  }
  return false;
}

function answerPrimaryName(block: Element): string | undefined {
  const el =
    block.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      'textarea[name], select[name], input[type="radio"][name], input[type="checkbox"][name], input[name]:not([type="hidden"]):not([type="file"])'
    ) ?? null;
  return el?.name || undefined;
}

/** Required companion note/text on a single_choice (or similar) answer block. */
function requiredAnswerNoteInput(
  block: Element
): HTMLInputElement | HTMLTextAreaElement | null {
  const candidates = Array.from(
    block.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      'input[name$="[text]"]:not([type="hidden"]), textarea[name$="[text]"]'
    )
  );
  return candidates.find((el) => controlIsRequired(el)) ?? null;
}

function answerNoteFieldLabel(
  noteInput: HTMLInputElement | HTMLTextAreaElement,
  questionLabel: string
): string {
  if (questionLabel) return `${questionLabel} (written response)`;
  const placeholder = (noteInput.getAttribute("placeholder") ?? "").replace(/\s+/g, " ").trim();
  return placeholder || "Written response";
}

function isChoiceControl(control: CustomQuestionControl): boolean {
  return control === "radio" || control === "checkbox" || control === "select";
}

/** Required custom/employer questions (not profile or resume). */
export function customQuestions(form: HTMLFormElement): CustomQuestion[] {
  const questions: CustomQuestion[] = [];
  const seen = new Set<string>();

  for (const block of answerBlocks(form)) {
    if (!answerQuestionIsRequired(block)) continue;

    const uuid = answerQuestionUuid(block);
    const label = answerQuestionLabel(block);
    const id = uuid || label;
    if (!id || seen.has(id)) continue;

    const control = detectControl(block);
    if (!control) continue;

    // single_choice (etc.) can require both an option and a written note — emit two fields.
    const noteInput = isChoiceControl(control) ? requiredAnswerNoteInput(block) : null;

    seen.add(id);
    questions.push({
      id,
      label: label || id,
      control,
      element: block,
      name: answerPrimaryName(block),
    });

    if (!noteInput) continue;

    const noteId = `${id}:note`;
    if (seen.has(noteId)) continue;
    seen.add(noteId);
    questions.push({
      id: noteId,
      label: answerNoteFieldLabel(noteInput, label || id),
      control: noteInput instanceof HTMLTextAreaElement ? "textarea" : "text",
      element: block,
      name: noteInput.name || undefined,
    });
  }

  return questions;
}

export function radioHasValue(container: Element): boolean {
  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]')).some(
    (input) => input.checked
  );
}

export function checkboxGroupHasValue(container: Element): boolean {
  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).some(
    (input) => input.checked
  );
}

export function textareaHasValue(container: Element): boolean {
  const el = container.querySelector<HTMLTextAreaElement>("textarea");
  return (el?.value ?? "").trim().length > 0;
}

export function textInputHasValue(container: Element): boolean {
  // Answer note / free-text (`[text]`) — including required notes on single_choice.
  const answerText =
    container.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      'input[name$="[text]"]:not([type="hidden"]), textarea[name$="[text]"]'
    ) ?? null;
  if (answerText) {
    return (answerText.value ?? "").trim().length > 0;
  }

  const el = container.querySelector<HTMLInputElement>(VISIBLE_TEXT_INPUT_SELECTOR);
  return (el?.value ?? "").trim().length > 0;
}

export function selectHasValue(container: Element): boolean {
  const el = container.querySelector<HTMLSelectElement>("select");
  if (!el) return false;
  const opt = el.selectedOptions[0];
  if (!opt) return false;
  const text = (opt.textContent ?? "").replace(/\s+/g, " ").trim();
  const value = (opt.value ?? "").trim();
  if (!value && !text) return true;
  if (/^select(\b|$)/i.test(text)) return false;
  return Boolean(value || text);
}

export function customQuestionHasValue(question: CustomQuestion): boolean {
  switch (question.control) {
    case "radio":
      return radioHasValue(question.element);
    case "checkbox":
      return checkboxGroupHasValue(question.element);
    case "textarea":
      return textareaHasValue(question.element);
    case "select":
      return selectHasValue(question.element);
    default:
      return textInputHasValue(question.element);
  }
}

export function fieldIsFilledByName(name: string): boolean {
  if (name === GUSTO_PROFILE_FIELDS.resume) return resumeUploadComplete();
  if (name === GUSTO_PROFILE_FIELDS.coverLetter) return coverLetterUploadComplete();
  return nativeInputHasValue(name);
}

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function radioOptionLabel(input: HTMLInputElement): string {
  const parentLabel = input.closest("label");
  if (parentLabel) {
    const clone = parentLabel.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("input").forEach((n) => n.remove());
    const text = (clone.textContent ?? "").replace(/\s+/g, " ").trim();
    if (text) return text;
  }

  if (input.id) {
    const forLabel = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
    if (forLabel) {
      const text = (forLabel.textContent ?? "").replace(/\s+/g, " ").trim();
      if (text) return text;
    }
  }

  return (input.value ?? "").trim();
}

export function extractRadioOptions(container: Element): string[] {
  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
    .map((input) => radioOptionLabel(input) || input.value)
    .filter(Boolean);
}

export function extractCheckboxOptions(container: Element): string[] {
  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
    .map((input) => radioOptionLabel(input) || input.value)
    .filter(Boolean);
}

export function extractSelectOptions(container: Element): string[] {
  const el = container.querySelector<HTMLSelectElement>("select");
  if (!el) return [];
  return Array.from(el.options)
    .map((o) => (o.textContent ?? o.value).replace(/\s+/g, " ").trim())
    .filter((t) => t && !/^select(\b|$)/i.test(t));
}

export function fillRadio(container: Element, value: string): boolean {
  if (radioHasValue(container)) return true;

  const wanted = normalizeChoice(value);
  const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  const match =
    inputs.find((input) => normalizeChoice(input.value) === wanted) ??
    inputs.find((input) => {
      const label = normalizeChoice(radioOptionLabel(input));
      return label === wanted || label.includes(wanted) || wanted.includes(label);
    }) ??
    inputs[0];

  if (!match) return false;
  if (!match.checked) match.click();
  return match.checked;
}

export function fillCheckboxGroup(container: Element, value: string | string[]): boolean {
  const wanted = (Array.isArray(value) ? value : [value])
    .flatMap((entry) => String(entry).split(","))
    .map(normalizeChoice)
    .filter(Boolean);
  if (wanted.length === 0) return false;

  const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
  for (const choice of wanted) {
    const match =
      inputs.find((input) => normalizeChoice(input.value) === choice) ??
      inputs.find((input) => {
        const label = normalizeChoice(radioOptionLabel(input));
        return label === choice || label.includes(choice) || choice.includes(label);
      });
    if (match && !match.checked) match.click();
  }

  return wanted.every((choice) =>
    inputs.some(
      (input) =>
        input.checked &&
        (normalizeChoice(input.value) === choice ||
          normalizeChoice(radioOptionLabel(input)).includes(choice))
    )
  );
}

export function fillTextareaInContainer(container: Element, value: string): boolean {
  if (!value.trim()) return false;
  if (textareaHasValue(container)) return true;

  const el = container.querySelector<HTMLTextAreaElement>("textarea");
  if (!el) return false;

  setNativeValue(el, value.trim());
  return textareaHasValue(container);
}

export function fillTextInContainer(container: Element, value: string): boolean {
  if (!value.trim()) return false;
  if (textInputHasValue(container)) return true;

  const el =
    container.querySelector<HTMLInputElement>('input[name$="[text]"]:not([type="hidden"])') ??
    container.querySelector<HTMLInputElement>(VISIBLE_TEXT_INPUT_SELECTOR);
  if (!el) return false;

  setNativeValue(el, value.trim());
  return textInputHasValue(container);
}

export function fillSelectInContainer(container: Element, value: string): boolean {
  if (!value.trim()) return false;

  const el = container.querySelector<HTMLSelectElement>("select");
  if (!el) return false;

  const wanted = normalizeChoice(value);
  const options = Array.from(el.options);
  const match =
    options.find((o) => normalizeChoice(o.value) === wanted) ??
    options.find((o) => {
      const text = normalizeChoice(o.textContent ?? "");
      return text === wanted || text.includes(wanted) || wanted.includes(text);
    });
  if (!match) return false;

  el.value = match.value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return selectHasValue(container);
}

export function fillProfileFields(profile: BotProfileDetail): void {
  const values = buildProfileValuesByName(profile);
  const form = getForm();
  if (!form) return;

  for (const name of requiredProfileFieldNames(form)) {
    const value = values[name];
    if (!value) continue;
    fillTextInputByName(name, value);
  }
}

function findSubmitButton(): HTMLInputElement | HTMLButtonElement | null {
  const form = getForm();
  if (!form) return null;
  return (
    form.querySelector<HTMLInputElement>('input[type="submit"][name="commit"]') ??
    form.querySelector<HTMLInputElement>('input[type="submit"]') ??
    form.querySelector<HTMLButtonElement>('button[type="submit"]')
  );
}

export function clickSubmit(): boolean {
  const btn = findSubmitButton();
  if (!btn) return false;
  if (btn instanceof HTMLInputElement && btn.disabled) return false;
  if (btn instanceof HTMLButtonElement && btn.disabled) return false;
  btn.click();
  return true;
}

export function isSubmitButtonEnabled(): boolean {
  const btn = findSubmitButton();
  if (!btn) return false;
  if (btn instanceof HTMLInputElement) return !btn.disabled;
  if (btn instanceof HTMLButtonElement) return !btn.disabled;
  return true;
}
