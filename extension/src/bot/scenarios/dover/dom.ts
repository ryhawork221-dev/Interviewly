// Dover ATS (app.dover.com) DOM helpers.

import type { BotProfileDetail } from "../../types";
import {
  buildProfileValuesByName,
  DOVER_PROFILE_FIELDS,
  isProfileInputName,
} from "./profileMap";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

export function getForm(): HTMLFormElement | null {
  return document.querySelector<HTMLFormElement>("#root form");
}

export function hasApplyForm(): boolean {
  if (hasApplySuccess()) return false;
  const form = getForm();
  if (!form) return false;
  return form.querySelector('button[type="submit"]') != null;
}

/** Post-submit confirmation — "Thanks for applying!" inside FormWrapper. */
export function hasApplySuccess(): boolean {
  const wrapper = document.querySelector(
    '[class*="InboundApplication__FormWrapper"], [class*="FormWrapper"]'
  );
  const scope = wrapper ?? document.body;
  const header = scope.querySelector('[class*="SectionHeader"]');
  const text = (header?.textContent ?? scope.textContent ?? "").replace(/\s+/g, " ").trim();
  return /thanks for applying!?/i.test(text);
}

export function isClosedPage(): boolean {
  const text = bodyText();
  return (
    /no longer accepting applications/i.test(text) ||
    /this (job|posting|position) (is )?(closed|no longer available)/i.test(text) ||
    /job (not found|no longer available)/i.test(text) ||
    /position has been filled/i.test(text)
  );
}

function cleanLabelText(text: string): string {
  return text.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

function formLabels(form: HTMLFormElement): HTMLElement[] {
  return Array.from(form.querySelectorAll<HTMLElement>('[class*="FormLabel"]'));
}

function fieldContainerForLabel(label: HTMLElement): Element | null {
  return label.parentElement;
}

function labelText(label: HTMLElement): string {
  return cleanLabelText(label.textContent ?? "");
}

function isResumeLabel(text: string): boolean {
  return /^resume\b/i.test(text) && !/autofill/i.test(text);
}

/** Resume field section (FormLabel "Resume *"). */
export function resumeFieldContainer(): Element | null {
  const form = getForm();
  if (!form) return null;

  for (const label of formLabels(form)) {
    if (!isResumeLabel(labelText(label))) continue;
    return fieldContainerForLabel(label);
  }
  return null;
}

export function resumeInput(): HTMLInputElement | null {
  const container = resumeFieldContainer();
  return container?.querySelector<HTMLInputElement>('input[type="file"]') ?? null;
}

/** Resume chip shown after upload (file input replaced). */
export function resumeUploadComplete(): boolean {
  const container = resumeFieldContainer();
  if (!container) return false;

  if (container.querySelector('button[aria-label="Remove"]')) return true;
  if (/Resume:\s*\S+/i.test(container.textContent ?? "")) return true;

  const input = resumeInput();
  return input instanceof HTMLInputElement && (input.files?.length ?? 0) > 0;
}

export function attachResumeFile(dataBase64: string, filename: string): boolean {
  if (resumeUploadComplete()) return true;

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

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function isRequiredLabel(label: HTMLElement): boolean {
  return /\*/.test(label.textContent ?? "");
}

function controlHasRequired(container: Element): boolean {
  return Array.from(
    container.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      "input, textarea, select"
    )
  ).some((el) => el.required);
}

export type CustomQuestionControl = "radio" | "checkbox" | "textarea" | "text" | "file";

export interface CustomQuestion {
  id: string;
  label: string;
  control: CustomQuestionControl;
  element: Element;
  name?: string;
}

function detectControl(container: Element): CustomQuestionControl | null {
  if (container.querySelector('input[type="file"]')) return "file";
  if (container.querySelector('input[type="radio"]')) return "radio";
  if (container.querySelector('input[type="checkbox"]')) return "checkbox";
  if (container.querySelector("textarea")) return "textarea";
  if (
    container.querySelector(
      'input:not([type="hidden"]):not([type="file"]):not([type="radio"]):not([type="checkbox"]):not([type="submit"])'
    )
  ) {
    return "text";
  }
  return null;
}

function primaryControlName(container: Element): string | null {
  const el =
    container.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      'textarea[name], input[type="radio"][name], input[type="checkbox"][name], input[name]:not([type="hidden"]):not([type="file"])'
    ) ?? null;
  return el?.name || null;
}

function isRequiredContainer(label: HTMLElement, container: Element, labelClean: string): boolean {
  if (isResumeLabel(labelClean)) return true;
  if (isRequiredLabel(label)) return true;
  return controlHasRequired(container);
}

/** Required named profile inputs present on the form. */
export function requiredProfileFieldNames(form: HTMLFormElement): string[] {
  const names: string[] = [];

  for (const label of formLabels(form)) {
    const clean = labelText(label);
    if (isResumeLabel(clean)) continue;

    const container = fieldContainerForLabel(label);
    if (!container) continue;
    if (!isRequiredContainer(label, container, clean)) continue;

    const name = primaryControlName(container);
    if (!name || !isProfileInputName(name)) continue;
    if (!names.includes(name)) names.push(name);
  }

  return names;
}

/** Required custom/posting questions (not profile or resume). */
export function customQuestions(form: HTMLFormElement): CustomQuestion[] {
  const questions: CustomQuestion[] = [];

  for (const label of formLabels(form)) {
    const clean = labelText(label);
    if (!clean) continue;
    if (isResumeLabel(clean)) continue;

    const container = fieldContainerForLabel(label);
    if (!container) continue;
    if (!isRequiredContainer(label, container, clean)) continue;

    const name = primaryControlName(container);
    if (name && isProfileInputName(name)) continue;

    const control = detectControl(container);
    if (!control || control === "file") continue;

    questions.push({
      id: clean,
      label: clean,
      control,
      element: container,
      name: name ?? undefined,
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
  const el = container.querySelector<HTMLInputElement>(
    'input:not([type="hidden"]):not([type="file"]):not([type="radio"]):not([type="checkbox"]):not([type="submit"])'
  );
  return (el?.value ?? "").trim().length > 0;
}

export function customQuestionHasValue(question: CustomQuestion): boolean {
  switch (question.control) {
    case "radio":
      return radioHasValue(question.element);
    case "checkbox":
      return checkboxGroupHasValue(question.element);
    case "textarea":
      return textareaHasValue(question.element);
    case "file":
      return resumeUploadComplete();
    default:
      return textInputHasValue(question.element);
  }
}

export function fieldIsFilledByName(name: string): boolean {
  if (name === DOVER_PROFILE_FIELDS.resume) return resumeUploadComplete();
  return nativeInputHasValue(name);
}

function radioOptionLabel(input: HTMLInputElement): string {
  const fromLabel = input.closest("label")?.querySelector(".MuiFormControlLabel-label");
  if (fromLabel) return (fromLabel.textContent ?? "").trim();
  return (input.closest("label")?.textContent ?? input.value ?? "").replace(/\s+/g, " ").trim();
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

  const el = container.querySelector<HTMLInputElement>(
    'input:not([type="hidden"]):not([type="file"]):not([type="radio"]):not([type="checkbox"]):not([type="submit"])'
  );
  if (!el) return false;

  setNativeValue(el, value.trim());
  return textInputHasValue(container);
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

export function clickSubmit(): boolean {
  const form = getForm();
  const btn =
    form?.querySelector<HTMLButtonElement>('button[type="submit"]') ??
    document.querySelector<HTMLButtonElement>('#root form button[type="submit"]');
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

export function isSubmitButtonEnabled(): boolean {
  const form = getForm();
  const btn = form?.querySelector<HTMLButtonElement>('button[type="submit"]');
  return btn != null && !btn.disabled;
}

// --- Cloudflare Turnstile --------------------------------------------------

function turnstileResponseInput(): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>('input[name="cf-turnstile-response"]');
}

/** Parent of the hidden `cf-turnstile-response` input (widget host). */
export function getTurnstileContainer(): HTMLElement | null {
  const input = turnstileResponseInput();
  if (!input) return null;
  return input.parentElement;
}

/** True once Cloudflare has written a token. The widget stays visible after that. */
export function isTurnstileSolved(): boolean {
  return (turnstileResponseInput()?.value ?? "").trim().length > 0;
}

/** True when an unsolved Turnstile widget is on screen. A filled token is not a captcha. */
export function hasTurnstileCaptcha(): boolean {
  if (isTurnstileSolved()) return false;

  const container = getTurnstileContainer();
  if (!container) return false;

  const rect = container.getBoundingClientRect();
  return rect.height > 0;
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
  if (rect.height <= 0) return null;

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
