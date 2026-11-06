// Lever ATS (jobs.lever.co) DOM helpers.

import { loadPageApplicationResume } from "../../pageSession";
import type { BotProfileDetail } from "../../types";
import { isLeverExternalSuccessUrl } from "./leverUrls";
import {
  buildProfileValuesByName,
  isEeoInputName,
  isProfileInputName,
  isUrlProfileField,
  LEVER_PROFILE_FIELDS,
  profileUrlValueFor,
  urlFieldKind,
} from "./profileMap";

export { isLeverExternalSuccessUrl } from "./leverUrls";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

export function getForm(): HTMLFormElement | null {
  return (
    document.querySelector<HTMLFormElement>("form#application-form") ??
    document.querySelector<HTMLFormElement>('form[enctype="multipart/form-data"]')
  );
}

export function hasApplyForm(): boolean {
  if (hasApplySuccess()) return false;
  const form = getForm();
  if (!form) return false;
  return submitButton(form) != null || form.querySelector("#resume-upload-input") != null;
}

/** Post-submit confirmation — /[org]/[jobId]/thanks, /already-received, or external LeverAppId redirect. */
export function isSuccessUrl(url = location.href): boolean {
  if (isLeverExternalSuccessUrl(url)) return true;

  try {
    return /^\/[^/]+\/[^/]+\/(thanks|already-received)\/?$/i.test(new URL(url).pathname);
  } catch {
    return /jobs\.lever\.co\/[^/]+\/[^/]+\/(thanks|already-received)\/?/i.test(url);
  }
}

export function hasApplySuccess(): boolean {
  if (isSuccessUrl()) return true;

  const text = bodyText();
  return (
    /your application was already submitted/i.test(text) ||
    /thank you for applying/i.test(text) ||
    /thank you for submitting your application/i.test(text) ||
    /application (has been )?(submitted|received)/i.test(text) ||
    /successfully applied/i.test(text) ||
    /application submitted/i.test(text)
  );
}

export function isClosedPage(): boolean {
  if (document.body?.classList.contains("404")) return true;

  const text = bodyText();
  return (
    /sorry, we couldn't find anything here/i.test(text) ||
    /might have closed, or it has been removed/i.test(text) ||
    /no longer accepting applications/i.test(text) ||
    /this (job|posting|position) (is )?(closed|no longer available)/i.test(text) ||
    /job (not found|no longer available)/i.test(text)
  );
}

function cleanLabelText(text: string): string {
  return text.replace(/✱/g, "").replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

function isVisible(el: Element | null): boolean {
  if (!el) return false;
  const style = window.getComputedStyle(el);
  return style.display !== "none" && style.visibility !== "hidden";
}

export function resumeInput(): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>("#resume-upload-input, input[name='resume']");
}

function resumeQuestion(): Element | null {
  return document.querySelector(".application-question.resume");
}

/** Resume selected and Lever finished parsing (success indicator visible). */
export function resumeUploadComplete(): boolean {
  const question = resumeQuestion();
  if (!question) return false;

  const success = question.querySelector(".resume-upload-success");
  if (!isVisible(success)) return false;

  const uploadLink = question.querySelector(".visible-resume-upload");
  return uploadLink?.classList.contains("has-file") ?? false;
}

/** Resume file chosen but Lever is still analyzing. */
export function resumeUploadPending(): boolean {
  if (resumeUploadComplete()) return false;

  const question = resumeQuestion();
  if (!question) return false;

  const working = question.querySelector(".resume-upload-working");
  if (isVisible(working)) return true;

  const uploadLink = question.querySelector(".visible-resume-upload");
  return uploadLink?.classList.contains("has-file") ?? false;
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

export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function urlProfileInputs(form: HTMLFormElement): HTMLInputElement[] {
  return Array.from(form.querySelectorAll<HTMLInputElement>("input[name]")).filter((input) =>
    isUrlProfileField(input.name)
  );
}

function inputByName(name: string): HTMLInputElement | null {
  const form = getForm();
  if (!form) return null;
  const exact = form.querySelector<HTMLInputElement>(`input[name="${CSS.escape(name)}"]`);
  if (exact) return exact;

  const kind = urlFieldKind(name);
  if (!kind) return null;
  return urlProfileInputs(form).find((input) => urlFieldKind(input.name) === kind) ?? null;
}

function selectByName(name: string): HTMLSelectElement | null {
  const form = getForm();
  if (!form) return null;
  return form.querySelector<HTMLSelectElement>(`select[name="${CSS.escape(name)}"]`);
}

export function nativeInputHasValue(name: string): boolean {
  if (name === LEVER_PROFILE_FIELDS.location) {
    const input = inputByName(name);
    const selected = document.querySelector<HTMLInputElement>("#selected-location");
    return (
      (input?.value ?? "").trim().length > 0 || (selected?.value ?? "").trim().length > 0
    );
  }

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

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function isPlaceholderSelectOption(option: HTMLOptionElement): boolean {
  const text = (option.textContent ?? "").trim().toLowerCase();
  return option.value === "" || /^select/.test(text);
}

function selectableOptions(select: HTMLSelectElement): HTMLOptionElement[] {
  return Array.from(select.options).filter((option) => !isPlaceholderSelectOption(option));
}

export function selectHasValue(name: string): boolean {
  const select = selectByName(name);
  if (!select) return false;
  const selected = select.selectedOptions[0];
  if (!selected) return false;
  return !isPlaceholderSelectOption(selected);
}

export function extractSelectOptions(name: string): string[] {
  const select = selectByName(name);
  if (!select) return [];
  return selectableOptions(select)
    .map((option) => (option.textContent ?? option.value).trim())
    .filter(Boolean);
}

export function fillSelectByName(name: string, value: string): boolean {
  const select = selectByName(name);
  if (!select) return false;
  return fillSelectElement(select, value);
}

function selectInQuestion(question: Element): HTMLSelectElement | null {
  return (
    question.querySelector<HTMLSelectElement>(".application-dropdown select") ??
    question.querySelector<HTMLSelectElement>("select")
  );
}

function selectElementHasValue(select: HTMLSelectElement): boolean {
  const selected = select.selectedOptions[0];
  if (!selected) return false;
  return !isPlaceholderSelectOption(selected);
}

function fillSelectElement(select: HTMLSelectElement, value: string): boolean {
  if (selectElementHasValue(select)) return true;

  const wanted = normalizeChoice(value);
  const options = selectableOptions(select);
  const match =
    options.find((option) => normalizeChoice(option.textContent ?? option.value) === wanted) ??
    options.find((option) => {
      const label = normalizeChoice(option.textContent ?? option.value);
      return label.includes(wanted) || wanted.includes(label);
    }) ??
    options[0];

  if (!match) return false;
  select.value = match.value;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
  return selectElementHasValue(select);
}

export function questionSelectHasValue(question: Element): boolean {
  const select = selectInQuestion(question);
  return select != null && selectElementHasValue(select);
}

export function extractQuestionSelectOptions(question: Element): string[] {
  const select = selectInQuestion(question);
  if (!select) return [];
  return selectableOptions(select)
    .map((option) => (option.textContent ?? option.value).trim())
    .filter(Boolean);
}

export function fillQuestionSelect(question: Element, value: string): boolean {
  const select = selectInQuestion(question);
  if (!select) return false;
  return fillSelectElement(select, value);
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
      new InputEvent("input", {
        bubbles: true,
        cancelable: true,
        inputType: "insertText",
        data: char,
      })
    );
    await sleep(delay);
  }

  input.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Type a location search string, wait for suggestions, pick the first option. */
export async function fillLocation(searchText: string): Promise<boolean> {
  if (nativeInputHasValue(LEVER_PROFILE_FIELDS.location)) return true;

  const input = inputByName(LEVER_PROFILE_FIELDS.location);
  if (!input || !searchText.trim()) return false;

  await typeIncrementally(input, searchText.trim());

  const deadline = Date.now() + 8000;
  let firstOption: HTMLElement | null = null;
  while (Date.now() < deadline) {
    const results = document.querySelector(".dropdown-results");
    if (results) {
      const options = Array.from(results.querySelectorAll<HTMLElement>(".dropdown-result, div"))
        .filter((o) => (o.textContent ?? "").trim().length > 0);
      if (options.length > 0) {
        firstOption = options[0];
        break;
      }
    }
    await sleep(200);
  }

  if (!firstOption) {
    setNativeValue(input, searchText.trim());
    return nativeInputHasValue(LEVER_PROFILE_FIELDS.location);
  }

  firstOption.click();
  await sleep(300);
  return nativeInputHasValue(LEVER_PROFILE_FIELDS.location);
}

export function isRequiredQuestion(question: Element): boolean {
  if (question.querySelector(".application-label .required, .application-label .required-field")) {
    return true;
  }
  return Array.from(
    question.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      "input, textarea, select"
    )
  ).some((el) => el.required);
}

function questionLabel(question: Element): string {
  const textEl = question.querySelector(".application-label .text");
  if (textEl) return cleanLabelText(textEl.textContent ?? "");

  const label = question.querySelector(".application-label");
  return cleanLabelText(label?.textContent ?? "");
}

export type CustomQuestionControl = "radio" | "checkbox" | "select" | "textarea" | "text" | "file";
export type CustomQuestionFileKind = "resume" | "cover-letter";

export interface CustomQuestion {
  id: string;
  label: string;
  control: CustomQuestionControl;
  element: Element;
  fileKind?: CustomQuestionFileKind;
}

function isSkippableQuestion(question: Element): boolean {
  if (question.classList.contains("awli-application-row")) return true;
  if (question.classList.contains("resume")) return true;
  if (question.closest("#eeo-section, [data-qa='eeo-section'], .eeo-section")) return true;
  if (question.closest('[id^="countrySurvey"]')) return true;
  if (question.querySelector(".candidate-location")) return true;
  if (question.getAttribute("data-qa") === "structured-contact-location-question") return true;
  if (question.getAttribute("data-qa") === "opportunity-location-question") return true;
  if (question.querySelector("select[name='opportunityLocationId'], select.opportunity-location")) {
    return true;
  }
  if (question.querySelector(".location-input")) return true;

  const named = question.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    "input[name], textarea[name], select[name]"
  );
  if (named?.name && isProfileInputName(named.name)) return true;

  return false;
}

function detectControl(question: Element): CustomQuestionControl | null {
  if (question.querySelector('ul[data-qa="multiple-choice"] input[type="radio"]')) return "radio";
  if (question.querySelector('ul[data-qa="checkboxes"] input[type="checkbox"]')) return "checkbox";
  if (
    question.querySelector(
      'input.application-file-input[type="file"], input[data-qa="application-file-upload"]'
    )
  ) {
    return "file";
  }
  if (question.querySelector(".application-dropdown select, select")) return "select";
  if (question.querySelector("textarea.card-field-input")) return "textarea";
  if (question.querySelector("input.card-field-input")) return "text";
  return null;
}

function fileKindForQuestion(question: Element, label: string): CustomQuestionFileKind {
  const cardName =
    question.closest('[data-qa="additional-cards"]')?.querySelector('[data-qa="card-name"]')
      ?.textContent ?? "";
  const combined = `${cardName} ${label}`.toLowerCase();
  if (/cover\s*letter/.test(combined)) return "cover-letter";
  return "resume";
}

function questionFileInput(question: Element): HTMLInputElement | null {
  return question.querySelector<HTMLInputElement>(
    'input.application-file-input[type="file"], input[data-qa="application-file-upload"]'
  );
}

export function questionFileUploadHasValue(question: Element): boolean {
  const input = questionFileInput(question);
  if (input instanceof HTMLInputElement && (input.files?.length ?? 0) > 0) return true;

  const filename = question.querySelector('[data-qa="filename"]');
  const text = (filename?.textContent ?? "").trim();
  return text.length > 0 && !/^upload file$/i.test(text);
}

export function attachFileToQuestion(
  question: Element,
  dataBase64: string,
  filename: string
): boolean {
  if (questionFileUploadHasValue(question)) return true;

  const input = questionFileInput(question);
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

/** Stable control name for a custom question (unique across repeated labels). */
function questionControlName(
  question: Element,
  control: CustomQuestionControl
): string | null {
  switch (control) {
    case "radio":
      return question.querySelector<HTMLInputElement>('input[type="radio"]')?.name || null;
    case "checkbox":
      return question.querySelector<HTMLInputElement>('input[type="checkbox"]')?.name || null;
    case "select":
      return (
        question.querySelector<HTMLSelectElement>(".application-dropdown select, select")?.name ||
        null
      );
    case "textarea":
      return question.querySelector<HTMLTextAreaElement>("textarea.card-field-input")?.name || null;
    case "text":
      return question.querySelector<HTMLInputElement>("input.card-field-input")?.name || null;
    case "file":
      return questionFileInput(question)?.name || null;
    default:
      return null;
  }
}

/** Required custom/posting questions (not profile, EEO, resume, or location). */
export function customQuestions(form: HTMLFormElement): CustomQuestion[] {
  const questions: CustomQuestion[] = [];
  const seenIds = new Set<string>();

  form.querySelectorAll(".application-question").forEach((question) => {
    if (isSkippableQuestion(question)) return;
    if (!isRequiredQuestion(question)) return;

    const control = detectControl(question);
    if (!control) return;

    const label = questionLabel(question);
    if (!label) return;

    // Prefer the input name (cards[…][fieldN]) — labels repeat in employment history.
    const baseId = questionControlName(question, control) || label;
    let id = baseId;
    if (seenIds.has(id)) {
      let n = 2;
      while (seenIds.has(`${baseId}__${n}`)) n += 1;
      id = `${baseId}__${n}`;
    }
    seenIds.add(id);

    const entry: CustomQuestion = {
      id,
      label,
      control,
      element: question,
    };
    if (control === "file") entry.fileKind = fileKindForQuestion(question, label);

    questions.push(entry);
  });

  return questions;
}

export function radioHasValue(question: Element): boolean {
  return Array.from(question.querySelectorAll<HTMLInputElement>('input[type="radio"]')).some(
    (input) => input.checked
  );
}

export function checkboxGroupHasValue(question: Element): boolean {
  return Array.from(question.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).some(
    (input) => input.checked
  );
}

export function textareaHasValue(question: Element): boolean {
  const el = question.querySelector<HTMLTextAreaElement>("textarea.card-field-input");
  return (el?.value ?? "").trim().length > 0;
}

export function textInputHasValue(question: Element): boolean {
  const el = question.querySelector<HTMLInputElement>("input.card-field-input");
  return (el?.value ?? "").trim().length > 0;
}

export function customQuestionHasValue(question: CustomQuestion): boolean {
  switch (question.control) {
    case "radio":
      return radioHasValue(question.element);
    case "checkbox":
      return checkboxGroupHasValue(question.element);
    case "select":
      return questionSelectHasValue(question.element);
    case "file":
      return questionFileUploadHasValue(question.element);
    case "textarea":
      return textareaHasValue(question.element);
    default:
      return textInputHasValue(question.element);
  }
}

export function extractRadioOptions(question: Element): string[] {
  return Array.from(question.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
    .map((input) => (input.value || input.closest("label")?.textContent || "").trim())
    .filter(Boolean);
}

export function extractCheckboxOptions(question: Element): string[] {
  return Array.from(question.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
    .map((input) => (input.value || input.closest("label")?.textContent || "").trim())
    .filter(Boolean);
}

export function fillRadio(question: Element, value: string): boolean {
  if (radioHasValue(question)) return true;

  const wanted = normalizeChoice(value);
  const inputs = Array.from(question.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  const match =
    inputs.find((input) => normalizeChoice(input.value) === wanted) ??
    inputs.find((input) => {
      const label = normalizeChoice(input.closest("label")?.textContent ?? input.value);
      return label.includes(wanted) || wanted.includes(label);
    }) ??
    inputs[0];

  if (!match) return false;
  if (!match.checked) match.click();
  return match.checked;
}

export function fillCheckboxGroup(question: Element, value: string | string[]): boolean {
  const wanted = (Array.isArray(value) ? value : [value])
    .flatMap((entry) => String(entry).split(","))
    .map(normalizeChoice)
    .filter(Boolean);
  if (wanted.length === 0) return false;

  const inputs = Array.from(question.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
  for (const choice of wanted) {
    const match =
      inputs.find((input) => normalizeChoice(input.value) === choice) ??
      inputs.find((input) => {
        const label = normalizeChoice(input.closest("label")?.textContent ?? input.value);
        return label.includes(choice) || choice.includes(label);
      });
    if (match && !match.checked) match.click();
  }

  return wanted.every((choice) =>
    inputs.some(
      (input) =>
        input.checked &&
        (normalizeChoice(input.value) === choice ||
          normalizeChoice(input.closest("label")?.textContent ?? input.value).includes(choice))
    )
  );
}

export function fillTextarea(question: Element, value: string): boolean {
  if (!value.trim()) return false;
  if (textareaHasValue(question)) return true;

  const el = question.querySelector<HTMLTextAreaElement>("textarea.card-field-input");
  if (!el) return false;

  setNativeValue(el, value.trim());
  return textareaHasValue(question);
}

export function fillCardTextInput(question: Element, value: string): boolean {
  if (!value.trim()) return false;
  if (textInputHasValue(question)) return true;

  const el = question.querySelector<HTMLInputElement>("input.card-field-input");
  if (!el) return false;

  setNativeValue(el, value.trim());
  return textInputHasValue(question);
}

export function isResumeRequired(): boolean {
  return resumeQuestion()?.querySelector(".required") != null;
}

function isRequiredProfileInput(name: string): boolean {
  const input = inputByName(name);
  if (!input) return false;
  return input.required || input.closest(".application-question")?.querySelector(".required") != null;
}

function isRequiredOpportunityLocation(): boolean {
  const select = selectByName(LEVER_PROFILE_FIELDS.opportunityLocation);
  if (!select) return false;
  return (
    select.required ||
    select.closest(".application-question")?.querySelector(".required") != null
  );
}

export function requiredProfileFieldNames(_form: HTMLFormElement): string[] {
  const names: string[] = [];
  if (isResumeRequired()) names.push(LEVER_PROFILE_FIELDS.resume);
  if (isRequiredOpportunityLocation()) names.push(LEVER_PROFILE_FIELDS.opportunityLocation);

  for (const name of [
    LEVER_PROFILE_FIELDS.name,
    LEVER_PROFILE_FIELDS.email,
    LEVER_PROFILE_FIELDS.phone,
    LEVER_PROFILE_FIELDS.location,
    LEVER_PROFILE_FIELDS.org,
  ]) {
    if (isRequiredProfileInput(name)) names.push(name);
  }

  const form = getForm();
  if (form) {
    for (const input of urlProfileInputs(form)) {
      if (isRequiredProfileInput(input.name) && !names.includes(input.name)) {
        names.push(input.name);
      }
    }
  }

  return names;
}

export function fieldIsFilledByName(name: string): boolean {
  if (name === LEVER_PROFILE_FIELDS.resume) return resumeUploadComplete();
  if (name === LEVER_PROFILE_FIELDS.location) return nativeInputHasValue(name);
  if (name === LEVER_PROFILE_FIELDS.opportunityLocation) return selectHasValue(name);
  if (isEeoInputName(name)) return selectHasValue(name);

  const input = inputByName(name);
  return (input?.value ?? "").trim().length > 0;
}

/** Visible Lever submit control. Avoid the hidden `#hcaptchaSubmitBtn`. */
function submitButton(root: ParentNode = document): HTMLButtonElement | null {
  const candidates = root.querySelectorAll<HTMLButtonElement>(
    '[data-qa="btn-submit"], #btn-submit, button.template-btn-submit, button.postings-btn[type="submit"]'
  );
  for (const btn of candidates) {
    if (btn.id === "hcaptchaSubmitBtn") continue;
    if (btn.classList.contains("hidden")) continue;
    if (!isVisible(btn)) continue;
    return btn;
  }
  return null;
}

export function isSubmitButtonEnabled(): boolean {
  const form = getForm();
  const btn = submitButton(form ?? document);
  return btn != null && !btn.disabled;
}

export function clickSubmit(): boolean {
  const form = getForm();
  const btn = submitButton(form ?? document);
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

/** Pick a posting location: profile city/state match, else Remote, else first option. */
export function fillOpportunityLocation(profile: BotProfileDetail): boolean {
  const select = selectByName(LEVER_PROFILE_FIELDS.opportunityLocation);
  if (!select) return true;
  if (selectElementHasValue(select)) return true;

  const options = selectableOptions(select);
  if (options.length === 0) return false;

  const city = (profile.city ?? "").trim();
  const state = (profile.state ?? "").trim();
  const wanted = [city && state ? `${city}, ${state}` : "", city, state]
    .filter(Boolean)
    .map(normalizeChoice);

  const locationMatch = wanted.length
    ? options.find((option) => {
        const label = normalizeChoice(option.textContent ?? option.value);
        return wanted.some((value) => value.length >= 2 && (label.includes(value) || value.includes(label)));
      })
    : undefined;
  const remote = options.find(
    (option) => /remote/i.test(option.textContent ?? "") || /remote/i.test(option.value)
  );
  const match = locationMatch ?? remote ?? options[0];

  select.value = match.value;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
  return selectElementHasValue(select);
}

export function fillProfileFields(profile: BotProfileDetail): void {
  const form = getForm();
  const values = buildProfileValuesByName(profile, loadPageApplicationResume());

  fillOpportunityLocation(profile);

  for (const [name, value] of Object.entries(values)) {
    if (name === LEVER_PROFILE_FIELDS.location) continue;
    if (name === LEVER_PROFILE_FIELDS.resume) continue;
    if (isUrlProfileField(name)) continue;
    if (isEeoInputName(name)) {
      fillSelectByName(name, value);
      continue;
    }
    if (isProfileInputName(name)) fillTextInputByName(name, value);
  }

  // LinkedIn / Portfolio / GitHub — fill only when required; fall back across profile links.
  // Match live `urls[...]` names; employers often add trailing spaces or suffixes.
  if (form) {
    for (const input of urlProfileInputs(form)) {
      const name = input.name;
      if (!isRequiredProfileInput(name) || fieldIsFilledByName(name)) continue;
      const url = profileUrlValueFor(name, profile);
      if (url) fillTextInputByName(name, url);
    }
  }

  if (form) fillRequiredConsents(form);
}

export async function fillProfileLocation(profile: BotProfileDetail): Promise<void> {
  const values = buildProfileValuesByName(profile);
  const location = values[LEVER_PROFILE_FIELDS.location];
  if (location) await fillLocation(location);
}

function consentSection(form: HTMLFormElement): Element | null {
  return form.querySelector('[data-qa="consent-section"]');
}

function isRequiredConsentCheckbox(input: HTMLInputElement): boolean {
  if (input.type !== "checkbox" || !input.name?.startsWith("consent[")) return false;
  if (input.required) return true;
  return input.closest("label")?.querySelector(".consent-required") != null;
}

/** Required privacy/data consent checkboxes in the consent section. */
export function requiredConsentCheckboxes(form: HTMLFormElement): HTMLInputElement[] {
  const section = consentSection(form);
  if (!section) return [];
  return Array.from(section.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).filter(
    isRequiredConsentCheckbox
  );
}

export function consentLabel(input: HTMLInputElement): string {
  const label = input.closest("label");
  const text =
    label?.querySelector(".consent-required")?.textContent ??
    label?.querySelector("span")?.textContent ??
    "";
  return cleanLabelText(text) || input.name;
}

export function consentFieldIsFilled(name: string): boolean {
  const form = getForm();
  if (!form) return false;
  const input = form.querySelector<HTMLInputElement>(
    `input[type="checkbox"][name="${CSS.escape(name)}"]`
  );
  return input?.checked ?? false;
}

/** Auto-check required consent boxes (e.g. privacy policy). Skips optional marketing consent. */
export function fillRequiredConsents(form: HTMLFormElement): void {
  for (const input of requiredConsentCheckboxes(form)) {
    if (!input.checked) input.click();
  }
}
