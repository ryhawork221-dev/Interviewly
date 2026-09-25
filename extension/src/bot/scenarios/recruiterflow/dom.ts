// Recruiterflow ATS (recruiterflow.com) DOM helpers.

import type { BotApplicationResume, BotProfileDetail } from "../../types";
import {
  RECRUITERFLOW_PROFILE_COUNTRY,
  RECRUITERFLOW_PROFILE_FIELDS,
  buildProfileValuesByName,
  formatEducationDegree,
  isCurrentRole,
  isProfileInputName,
  primaryEducation,
  primaryExperience,
  toPickerDate,
} from "./profileMap";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

type InputWithTracker = (HTMLInputElement | HTMLTextAreaElement) & {
  _valueTracker?: { setValue(value: string): void };
};

type IntlTelInputInstance = {
  setNumber: (number: string) => void;
  getNumber: () => string;
  isValidNumber?: () => boolean | null;
};

export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const protoSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  const ownSetter = Object.getOwnPropertyDescriptor(el, "value")?.set;

  // Force React's value tracker to see a change (intl-tel-input + Recruiterflow state).
  const tracker = (el as InputWithTracker)._valueTracker;
  tracker?.setValue(el.value === value ? `${value}\u200b` : el.value);

  if (ownSetter && ownSetter !== protoSetter) ownSetter.call(el, value);
  else if (protoSetter) protoSetter.call(el, value);
  else el.value = value;

  el.dispatchEvent(
    new InputEvent("input", {
      bubbles: true,
      cancelable: true,
      inputType: "insertText",
      data: value,
    })
  );
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

export function dispatchMouseClick(el: Element): void {
  ["mousedown", "mouseup", "click"].forEach((type) => {
    el.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        view: window,
        buttons: 1,
      })
    );
  });
}

// --- Form ------------------------------------------------------------------

export function getForm(): HTMLFormElement | null {
  return document.querySelector<HTMLFormElement>("form");
}

export function hasApplyForm(): boolean {
  if (isSuccessPage()) return false;
  if (isClosedPage()) return false;
  const form = getForm();
  if (!form) return false;
  return (
    form.querySelector("#submit-application-button") != null ||
    form.querySelector("#rf-application-form-first-name") != null ||
    form.querySelector("#fileInput") != null
  );
}

/**
 * Success confirmation after submit:
 * `.rf-careers-application-form-success-wrapper` with
 * "Thank you for applying. We will contact you shortly."
 */
export function hasApplySuccess(): boolean {
  const wrapper = document.querySelector(".rf-careers-application-form-success-wrapper");
  if (!wrapper) return false;

  const title = wrapper.querySelector(".application-form-success-title");
  const text = (title?.textContent ?? wrapper.textContent ?? "").replace(/\s+/g, " ").trim();
  return /thank you for applying/i.test(text);
}

/** Toast can auto-hide, so remember once it has been seen on this page. */
let alreadyAppliedSeen = false;

/**
 * Status toast after submit:
 * `.rf-careers-status-success-text` "You have already applied to this job."
 */
export function hasAlreadyAppliedToast(): boolean {
  if (alreadyAppliedSeen) return true;
  const nodes = document.querySelectorAll(
    ".rf-careers-status-success-text, .rf-careers-status-message-container"
  );
  for (const node of Array.from(nodes)) {
    const text = (node.textContent ?? "").replace(/\s+/g, " ").trim();
    if (/already applied/i.test(text)) {
      alreadyAppliedSeen = true;
      return true;
    }
  }
  return false;
}

export async function waitForAlreadyAppliedToast(timeoutMs = 5000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (hasAlreadyAppliedToast() || hasApplySuccess()) return hasAlreadyAppliedToast();
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return hasAlreadyAppliedToast();
}

export function isSuccessPage(): boolean {
  return hasApplySuccess() || hasAlreadyAppliedToast();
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

function labelLooksRequired(label: Element | null): boolean {
  if (!label) return false;
  if (label.querySelector("span.required, .required")) return true;
  return /\*/.test(label.textContent ?? "");
}

function formLabelNear(el: Element): Element | null {
  let node: Element | null = el;
  while (node && node !== document.body) {
    const local = node.querySelector(":scope > .form-label, :scope > p.form-label");
    if (local) return local;

    // Full-name / location wrappers nest labels above the input wrappers.
    if (
      node.matches(
        ".full-name-input-wrapper, .email-input-wrapper, .phone-number-input-wrapper, .location-input-wrapper, .text-input-wrapper, .experience-input-wrapper, .form-dnd-container, .currency-range-select-number-input-wrapper"
      )
    ) {
      const label = node.querySelector(".form-label, p.form-label");
      if (label) return label;
    }

    node = node.parentElement;
  }
  return null;
}

function inputIsRequired(input: HTMLInputElement | HTMLTextAreaElement): boolean {
  if (input.required || input.getAttribute("required") != null) return true;
  return labelLooksRequired(formLabelNear(input));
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

function phoneDigits(value: string): string {
  return value.replace(/\D/g, "");
}

function isPhoneField(input: HTMLInputElement | HTMLTextAreaElement): input is HTMLInputElement {
  if (!(input instanceof HTMLInputElement)) return false;
  return (
    input.name === RECRUITERFLOW_PROFILE_FIELDS.phone ||
    input.id === "user-phone" ||
    input.classList.contains("phone-number-input") ||
    input.closest(".iti, .phone-number-input-wrapper") != null
  );
}

function intlTelInstance(input: HTMLInputElement): IntlTelInputInstance | null {
  const win = window as Window & {
    intlTelInput?: { getInstance?: (el: Element) => IntlTelInputInstance | null | undefined };
    intlTelInputGlobals?: {
      getInstance?: (el: Element) => IntlTelInputInstance | null | undefined;
    };
  };
  return (
    win.intlTelInput?.getInstance?.(input) ??
    win.intlTelInputGlobals?.getInstance?.(input) ??
    (input as HTMLInputElement & { iti?: IntlTelInputInstance }).iti ??
    null
  );
}

function toE164(nationalOrE164: string): string {
  const trimmed = nationalOrE164.trim();
  const digits = phoneDigits(trimmed);
  if (!digits) return "";
  if (trimmed.startsWith("+")) return `+${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (digits.length === 10) return `+1${digits}`;
  return `+${digits}`;
}

/**
 * Recruiterflow submit reads intl-tel-input.getNumber() / React state.
 * A visible `#user-phone` value is not enough — the plugin can still report empty
 * ("Phone number is required").
 */
function phoneHasCommittedValue(input: HTMLInputElement): boolean {
  const iti = intlTelInstance(input);
  const fromIti = phoneDigits(iti?.getNumber() ?? "");
  if (fromIti.length >= 10) return true;
  if (iti?.isValidNumber?.() === true) return true;

  // Plugin present but not committed — Recruiterflow will still reject on submit.
  if (iti) return false;

  return phoneDigits(input.value).length >= 10;
}

function fillPhoneInput(input: HTMLInputElement, raw: string): boolean {
  const national = phoneDigits(raw);
  if (!national) return false;

  const e164 = toE164(raw);
  const iti = intlTelInstance(input);

  input.focus();
  input.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));

  // Always re-commit. A leftover DOM value can still leave getNumber() empty.
  try {
    iti?.setNumber(e164);
  } catch {
    /* instance may reject an incomplete utils script */
  }

  if (phoneDigits(input.value).length < 10) {
    setNativeValue(input, national);
  } else {
    // setNumber already formatted the field — still notify React.
    const tracker = (input as InputWithTracker)._valueTracker;
    tracker?.setValue("");
    input.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        cancelable: true,
        inputType: "insertText",
        data: input.value,
      })
    );
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  const hidden = input
    .closest(".iti, .phone-number-input-wrapper")
    ?.querySelector<HTMLInputElement>('input[type="hidden"]');
  if (hidden && e164) setNativeValue(hidden, e164);

  input.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "0" }));
  input.dispatchEvent(new Event("countrychange", { bubbles: true }));
  input.blur();
  input.dispatchEvent(new FocusEvent("blur", { bubbles: true }));
  input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));

  if (phoneHasCommittedValue(input)) return true;
  return phoneDigits(input.value).length >= 10;
}

export function fillTextInputByName(name: string, value: string): boolean {
  if (!value.trim()) return false;

  const input = inputByName(name);
  if (!input) return false;

  if (isPhoneField(input)) return fillPhoneInput(input, value);

  if (nativeInputHasValue(name)) return true;
  setNativeValue(input, value.trim());
  return nativeInputHasValue(name);
}

export function fieldIsFilledByName(name: string): boolean {
  const input = inputByName(name);
  if (input && isPhoneField(input)) return phoneHasCommittedValue(input);
  return nativeInputHasValue(name);
}

// --- Resume ----------------------------------------------------------------

function resumeDndWrapper(): Element | null {
  const form = getForm();
  if (!form) return null;
  return (
    form.querySelector(".rf-careers-dnd-file-container-handler-wrapper") ??
    form.querySelector(".form-dnd-container")
  );
}

export function resumeInput(): HTMLInputElement | null {
  const form = getForm();
  if (!form) return null;
  return (
    form.querySelector<HTMLInputElement>(
      `input[type="file"][name="${CSS.escape(RECRUITERFLOW_PROFILE_FIELDS.resume)}"]`
    ) ??
    form.querySelector<HTMLInputElement>('input[type="file"]#fileInput') ??
    form.querySelector<HTMLInputElement>('input[type="file"]')
  );
}

export function isResumeRequired(): boolean {
  const input = resumeInput();
  if (!input) return false;
  const dnd = resumeDndWrapper();
  if (dnd && labelLooksRequired(dnd.closest(".form-dnd-container")?.querySelector(".form-label") ?? null)) {
    return true;
  }
  return inputIsRequired(input);
}

function resumeUploading(): boolean {
  const wrapper = resumeDndWrapper();
  if (!wrapper) return false;
  return (
    wrapper.classList.contains("loading") ||
    wrapper.querySelector(".spinner-icon, .fa-spinner, .fa-spin") != null
  );
}

/** Resume attached — file list shows a filename (not still uploading). */
export function resumeUploadComplete(): boolean {
  if (resumeUploading()) return false;

  const wrapper = resumeDndWrapper();
  if (wrapper?.querySelector(".file-list-item")) return true;

  const input = resumeInput();
  return input instanceof HTMLInputElement && (input.files?.length ?? 0) > 0;
}

export function resumeIsSatisfied(): boolean {
  if (!isResumeRequired()) return true;
  return resumeUploadComplete();
}

export function attachResumeFile(dataBase64: string, filename: string): boolean {
  if (resumeUploadComplete() || resumeUploading()) return true;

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

// --- Required profile fields -----------------------------------------------

const PROFILE_NAMES_IN_ORDER = [
  RECRUITERFLOW_PROFILE_FIELDS.firstName,
  RECRUITERFLOW_PROFILE_FIELDS.lastName,
  RECRUITERFLOW_PROFILE_FIELDS.email,
  RECRUITERFLOW_PROFILE_FIELDS.phone,
  RECRUITERFLOW_PROFILE_FIELDS.city,
  RECRUITERFLOW_PROFILE_FIELDS.state,
  RECRUITERFLOW_PROFILE_FIELDS.postalCode,
  RECRUITERFLOW_PROFILE_FIELDS.linkedin,
] as const;

/** Required named profile inputs present on the form. */
export function requiredProfileFieldNames(form: HTMLFormElement): string[] {
  const names: string[] = [];

  for (const name of PROFILE_NAMES_IN_ORDER) {
    const input = form.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      `input[name="${CSS.escape(name)}"], textarea[name="${CSS.escape(name)}"]`
    );
    if (!input) continue;
    if (!inputIsRequired(input)) continue;
    if (!names.includes(name)) names.push(name);
  }

  return names;
}

// --- Country (react-select) ------------------------------------------------

function countrySelectRoot(): Element | null {
  const form = getForm();
  if (!form) return null;
  const hidden = form.querySelector<HTMLInputElement>('input[type="hidden"][name="country"]');
  if (hidden) {
    return (
      hidden.closest(".css-fyq6mk-container") ??
      hidden.closest("[class*='css-'][class*='-container']") ??
      hidden.parentElement
    );
  }
  return form.querySelector(".location-group.two > div");
}

function countryToggleSvg(): Element | null {
  const root = countrySelectRoot();
  if (!root) return null;
  // Prefer the dropdown indicator, not the Clear control.
  const indicators = root.querySelector(".css-1wy0on6");
  if (indicators) {
    const dropdown = Array.from(indicators.querySelectorAll("svg")).find(
      (svg) => !svg.closest(".custom-clear-indicator")
    );
    if (dropdown) return dropdown;
  }
  return root.querySelector("[class*='indicatorContainer'] svg:not(.custom-clear-indicator svg)");
}

function countryComboboxInput(): HTMLInputElement | null {
  const root = countrySelectRoot();
  if (!root) return null;
  return root.querySelector<HTMLInputElement>('input[role="combobox"], input[id^="react-select-"]');
}

function countryCurrentValue(): string {
  const form = getForm();
  if (!form) return "";
  const hidden = form.querySelector<HTMLInputElement>('input[type="hidden"][name="country"]');
  const hiddenVal = (hidden?.value ?? "").trim();
  if (hiddenVal) return hiddenVal;

  const root = countrySelectRoot();
  if (!root) return "";
  return (root.querySelector("[class*='singleValue']")?.textContent ?? "").replace(/\s+/g, " ").trim();
}

export function countryHasValue(): boolean {
  return countryCurrentValue().length > 0;
}

function countryValueMatches(wanted: string): boolean {
  const current = normalizeChoice(countryCurrentValue());
  const target = normalizeChoice(wanted);
  if (!current || !target) return false;
  return current === target;
}

function clearCountrySelect(): void {
  const root = countrySelectRoot();
  if (!root) return;
  const clear =
    root.querySelector<HTMLElement>(".custom-clear-indicator") ??
    root.querySelector<HTMLElement>("[class*='clearIndicator']") ??
    root.querySelector<HTMLElement>("[aria-label='Clear']");
  if (clear) {
    dispatchMouseClick(clear);
    return;
  }

  // Fallback: clear via the combobox + backspace / Escape.
  const input = countryComboboxInput();
  if (!input) return;
  input.focus();
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }));
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
}

function countryMenuListbox(): HTMLElement | null {
  const input = countryComboboxInput();
  const controls = input?.getAttribute("aria-controls");
  if (controls) {
    const byId = document.getElementById(controls);
    if (byId) return byId;
  }
  // Fall back to listboxes, but never the phone intl-tel listbox.
  const boxes = Array.from(
    document.querySelectorAll<HTMLElement>("[id^='react-select-'][id$='-listbox'][role='listbox']")
  );
  return boxes[0] ?? null;
}

function isCountryMenuOpen(): boolean {
  const input = countryComboboxInput();
  if (input?.getAttribute("aria-expanded") === "true") return true;
  return countryMenuListbox() != null;
}

async function openCountryMenu(): Promise<boolean> {
  if (isCountryMenuOpen()) return true;

  const input = countryComboboxInput();
  const svg = countryToggleSvg();
  if (!input && !svg) return false;

  for (let attempt = 0; attempt < 3; attempt++) {
    if (input) {
      input.focus();
      dispatchMouseClick(input);
    } else if (svg) {
      dispatchMouseClick(svg);
    }

    for (let i = 0; i < 12; i++) {
      await sleep(80);
      if (isCountryMenuOpen()) return true;
    }
    // Toggle may have closed an already-open menu — retry.
    if (svg) dispatchMouseClick(svg);
    await sleep(80);
  }
  return isCountryMenuOpen();
}

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function countryOptionLabel(option: Element): string {
  return (
    option.querySelector(".custom-single-select-option")?.textContent ??
    option.textContent ??
    ""
  )
    .replace(/\s+/g, " ")
    .trim();
}

/** Exact / tight match only — loose includes matched the wrong country before. */
function findCountryOption(options: HTMLElement[], wanted: string): HTMLElement | null {
  const target = normalizeChoice(wanted);
  if (!target) return null;

  const labels = options.map((o) => ({ el: o, label: countryOptionLabel(o) }));
  const exact = labels.find((o) => normalizeChoice(o.label) === target);
  if (exact) return exact.el;

  // Allow "United States of America" when wanting "United States".
  const prefixed = labels.find((o) => {
    const n = normalizeChoice(o.label);
    return n === target || n.startsWith(`${target} `) || n.startsWith(`${target},`);
  });
  return prefixed?.el ?? null;
}

async function typeIntoCountryCombobox(text: string): Promise<void> {
  const input = countryComboboxInput();
  if (!input) return;

  input.focus();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;

  if (setter) setter.call(input, "");
  else input.value = "";
  input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
  await sleep(50);

  let built = "";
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
    await sleep(30);
  }
}

/** Open country react-select and pick United States (or given label). */
export async function fillCountrySelect(
  wanted: string = RECRUITERFLOW_PROFILE_COUNTRY
): Promise<boolean> {
  if (!countrySelectRoot()) return true;
  if (countryValueMatches(wanted)) return true;

  // Wrong country already selected (e.g. Belarus) — clear before retrying.
  if (countryHasValue()) {
    clearCountrySelect();
    await sleep(150);
  }

  const opened = await openCountryMenu();
  if (!opened) return false;

  // Filter the long list so United States is on-screen / unambiguous.
  await typeIntoCountryCombobox(wanted);
  await sleep(200);

  let match: HTMLElement | null = null;
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const listbox = countryMenuListbox();
    if (listbox) {
      const options = Array.from(listbox.querySelectorAll<HTMLElement>("[role='option']"));
      match = findCountryOption(options, wanted);
      if (match) break;
    }
    await sleep(100);
  }

  if (!match) {
    // Close menu; leave unfilled for the next retry.
    countryComboboxInput()?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    return false;
  }

  match.scrollIntoView({ block: "nearest" });
  dispatchMouseClick(match);
  await sleep(200);

  if (countryValueMatches(wanted)) return true;

  // Still wrong — clear and report failure so the scene retries.
  if (countryHasValue() && !countryValueMatches(wanted)) {
    clearCountrySelect();
  }
  return countryValueMatches(wanted);
}

export function isCountryRequired(): boolean {
  const form = getForm();
  if (!form) return false;
  const locationWrapper = form.querySelector(".location-input-wrapper");
  if (!locationWrapper) return false;
  return labelLooksRequired(locationWrapper.querySelector(".form-label"));
}

// --- Experience ------------------------------------------------------------

function experienceSection(): Element | null {
  const form = getForm();
  if (!form) return null;
  return form.querySelector(".experience-input-wrapper, .experience-inputs-container");
}

export function isExperienceRequired(): boolean {
  const section = experienceSection();
  if (!section) return false;
  const label =
    section.querySelector(".form-label") ??
    section.closest(".experience-inputs-container")?.querySelector(".form-label") ??
    null;
  return labelLooksRequired(label);
}

export function experienceIsFilled(): boolean {
  const company = inputByName(RECRUITERFLOW_PROFILE_FIELDS.company);
  const title = inputByName(RECRUITERFLOW_PROFILE_FIELDS.title);
  const hasCompany = (company?.value ?? "").trim().length > 0;
  const hasTitle = (title?.value ?? "").trim().length > 0;
  if (!hasCompany && !hasTitle) return false;

  const section = experienceSection();
  const start = section?.querySelector<HTMLInputElement>("input.start-date-picker");
  if (start && !(start.value ?? "").trim()) return false;

  const currentChecked = section?.querySelector<HTMLInputElement>(
    ".is-current-custom-checkbox-container input[type='checkbox']"
  )?.checked;
  if (currentChecked) return true;

  const end = section?.querySelector<HTMLInputElement>("input.end-date-picker");
  if (end && !(end.value ?? "").trim()) return false;

  return true;
}

function fillDatePicker(input: HTMLInputElement | null, value: string): boolean {
  if (!input || !value.trim()) return false;
  if ((input.value ?? "").trim()) return true;
  setNativeValue(input, value.trim());
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  input.dispatchEvent(new Event("blur", { bubbles: true }));
  return (input.value ?? "").trim().length > 0;
}

function setCurrentRoleCheckbox(checked: boolean): boolean {
  const section = experienceSection();
  if (!section) return false;
  const container = section.querySelector(".is-current-custom-checkbox-container");
  const input = container?.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (!input) return !checked;

  if (input.checked === checked) return true;

  const label = container?.querySelector("label.current-checkbox-label");
  if (label) dispatchMouseClick(label);
  else dispatchMouseClick(container ?? input);

  if (input.checked !== checked) {
    try {
      input.click();
    } catch {
      /* readonly checkbox may reject */
    }
  }
  return input.checked === checked;
}

/** Fill the first experience row from the tailored resume. */
export function fillExperienceFromResume(resume: BotApplicationResume | null | undefined): boolean {
  if (!isExperienceRequired()) return true;
  if (experienceIsFilled()) return true;

  const exp = resume ? primaryExperience(resume) : null;
  if (!exp) return false;

  let ok = true;
  if (exp.company?.trim()) {
    ok = fillTextInputByName(RECRUITERFLOW_PROFILE_FIELDS.company, exp.company.trim()) && ok;
  }
  if (exp.title?.trim()) {
    ok = fillTextInputByName(RECRUITERFLOW_PROFILE_FIELDS.title, exp.title.trim()) && ok;
  }

  const section = experienceSection();
  const startInput = section?.querySelector<HTMLInputElement>("input.start-date-picker") ?? null;
  const endInput = section?.querySelector<HTMLInputElement>("input.end-date-picker") ?? null;

  const start = toPickerDate(exp.startDate);
  if (start) fillDatePicker(startInput, start);

  const current = isCurrentRole(exp.endDate);
  if (current) {
    setCurrentRoleCheckbox(true);
  } else {
    setCurrentRoleCheckbox(false);
    const end = toPickerDate(exp.endDate);
    if (end) fillDatePicker(endInput, end);
  }

  return experienceIsFilled();
}

// --- Education -------------------------------------------------------------

function educationSection(): Element | null {
  const form = getForm();
  if (!form) return null;
  return form.querySelector(".education-input-wrapper, .education-inputs-container");
}

export function isEducationRequired(): boolean {
  const section = educationSection();
  if (!section) return false;
  const label =
    section.querySelector(".form-label") ??
    section.closest(".education-inputs-container")?.querySelector(".form-label") ??
    null;
  return labelLooksRequired(label);
}

export function educationIsFilled(): boolean {
  const school = inputByName(RECRUITERFLOW_PROFILE_FIELDS.school);
  const degree = inputByName(RECRUITERFLOW_PROFILE_FIELDS.degree);
  const hasSchool = (school?.value ?? "").trim().length > 0;
  const hasDegree = (degree?.value ?? "").trim().length > 0;
  if (!hasSchool && !hasDegree) return false;

  const section = educationSection();
  const start = section?.querySelector<HTMLInputElement>("input.start-date-picker");
  if (start && !(start.value ?? "").trim()) return false;

  const end = section?.querySelector<HTMLInputElement>("input.end-date-picker");
  if (end && !(end.value ?? "").trim()) return false;

  return true;
}

/** Fill the first education row from the tailored resume. */
export function fillEducationFromResume(resume: BotApplicationResume | null | undefined): boolean {
  if (!isEducationRequired()) return true;
  if (educationIsFilled()) return true;

  const edu = resume ? primaryEducation(resume) : null;
  if (!edu) return false;

  if (edu.school?.trim()) {
    fillTextInputByName(RECRUITERFLOW_PROFILE_FIELDS.school, edu.school.trim());
  }

  const degree = formatEducationDegree(edu);
  if (degree) {
    fillTextInputByName(RECRUITERFLOW_PROFILE_FIELDS.degree, degree);
  }

  const section = educationSection();
  const startInput = section?.querySelector<HTMLInputElement>("input.start-date-picker") ?? null;
  const endInput = section?.querySelector<HTMLInputElement>("input.end-date-picker") ?? null;

  const start = toPickerDate(edu.startDate);
  if (start) fillDatePicker(startInput, start);

  // Education has no "currently enrolled" checkbox — end date is required when the picker exists.
  const endRaw = (edu.endDate ?? "").trim();
  if (endRaw && !/present|current|now/i.test(endRaw)) {
    const end = toPickerDate(edu.endDate);
    if (end) fillDatePicker(endInput, end);
  } else if (/present|current|now/i.test(endRaw) && endInput && !(endInput.value ?? "").trim()) {
    const now = new Date();
    const end = `${String(now.getMonth() + 1).padStart(2, "0")}/01/${now.getFullYear()}`;
    fillDatePicker(endInput, end);
  }

  return educationIsFilled();
}

// --- Custom questions ------------------------------------------------------

export type CustomQuestionControl =
  | "radio"
  | "checkbox"
  | "yesno"
  | "textarea"
  | "text"
  | "select"
  | "react-select"
  | "react-multiselect"
  | "currency-range"
  | "file";

export interface CustomQuestion {
  id: string;
  label: string;
  control: CustomQuestionControl;
  element: Element;
  name?: string;
}

const VISIBLE_TEXT_INPUT_SELECTOR =
  'input:not([type="hidden"]):not([type="file"]):not([type="radio"]):not([type="checkbox"]):not([type="submit"]):not([type="button"]):not([role="combobox"]):not([id^="react-select-"])';

function isVisibleElement(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.hidden || el.getAttribute("aria-hidden") === "true") return false;
  const style = getComputedStyle(el);
  return style.display !== "none" && style.visibility !== "hidden";
}

/**
 * Recruiterflow "currency range" widget: currency react-select + Min/Max number inputs.
 * The currency dropdown must not classify the whole question as react-select.
 */
function isCurrencyRangeContainer(container: Element): boolean {
  if (
    container.matches(
      ".currency-range-select-number-input-wrapper, .currency-range-select-number-input"
    )
  ) {
    return true;
  }
  if (container.querySelector(".currency-range-select-number-input, .range-inputs")) return true;
  const start = container.querySelector(
    'input[name^="money-start-input"], input[id^="money-start-input"]'
  );
  const end = container.querySelector(
    'input[name^="money-end-input"], input[id^="money-end-input"]'
  );
  return start != null && end != null;
}

function detectControl(container: Element): CustomQuestionControl | null {
  // Currency + min/max range — must win over react-select (the currency dropdown).
  if (isCurrencyRangeContainer(container)) return "currency-range";
  if (
    container.matches(".yes-no-input-wrapper") ||
    container.querySelector(".yes-no-inputs, button.yes-input, button.no-input")
  ) {
    return "yesno";
  }
  if (
    container.matches(".multi-select-input-wrapper") ||
    container.querySelector(".multi-select-input-wrapper")
  ) {
    return "react-multiselect";
  }
  if (
    container.matches(".single-select-input-wrapper") ||
    container.querySelector('input[role="combobox"][id^="react-select-"]') ||
    container.querySelector("[class*='-control'] input[role='combobox']")
  ) {
    // Prefer native select when present.
    if (!container.querySelector("select") && container.querySelector("input[role='combobox']")) {
      return "react-select";
    }
  }
  if (container.querySelector('input[type="radio"]')) return "radio";
  if (container.querySelector('input[type="checkbox"]')) return "checkbox";
  if (container.querySelector("select")) return "select";
  if (container.querySelector("textarea")) return "textarea";
  if (container.querySelector(VISIBLE_TEXT_INPUT_SELECTOR)) return "text";
  if (container.querySelector("input[role='combobox']")) return "react-select";
  if (
    container.matches(".form-dnd-container") ||
    container.querySelector(
      'input[type="file"], .rf-careers-dnd-file-container-handler-wrapper, .dnd-file-input-container'
    )
  ) {
    return "file";
  }
  return null;
}

function primaryControlName(container: Element): string | null {
  const el =
    container.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      'textarea[name], select[name], input[type="radio"][name], input[type="checkbox"][name], input[name]:not([type="hidden"]):not([type="file"]):not([role="combobox"])'
    ) ?? null;
  return el?.name || null;
}

function questionLabelEl(container: Element): Element | null {
  return container.querySelector(":scope > .form-label, :scope > p.form-label, .form-label, p.form-label");
}

/**
 * Direct question blocks under Additional Questions.
 * e.g. `.multi-select-input-wrapper`, `.text-input-wrapper`
 */
function additionalInfoContainers(form: HTMLFormElement): HTMLElement[] {
  const root = form.querySelector(".additional-info-inputs-container");
  if (!root || !isVisibleElement(root)) return [];

  const questionWrapperSelector =
    ".yes-no-input-wrapper, .multi-select-input-wrapper, .single-select-input-wrapper, .text-input-wrapper, .radio-input-wrapper, .checkbox-input-wrapper, .select-input-wrapper, .textarea-input-wrapper, .text-area-input-wrapper, .rich-text-input-wrapper, .form-dnd-container, .currency-range-select-number-input-wrapper, .common-input-wrapper";

  const direct = Array.from(root.children).filter(
    (el): el is HTMLElement =>
      el instanceof HTMLElement &&
      isVisibleElement(el) &&
      (el.matches(questionWrapperSelector) ||
        Boolean(el.querySelector(".form-label, p.form-label")))
  );

  if (direct.length > 0) return direct;

  return Array.from(root.querySelectorAll<HTMLElement>(questionWrapperSelector)).filter(
    isVisibleElement
  );
}

/** Required custom/posting questions (not profile, resume, or experience). */
export function customQuestions(form: HTMLFormElement): CustomQuestion[] {
  const questions: CustomQuestion[] = [];
  const seenLabels = new Set<string>();
  const seenIds = new Set<string>();

  for (const container of additionalInfoContainers(form)) {
    const labelEl = questionLabelEl(container);
    if (!labelLooksRequired(labelEl)) continue;

    const label = cleanLabelText(labelEl?.textContent ?? "");
    if (!label) continue;

    const name = primaryControlName(container);
    if (name && isProfileInputName(name)) continue;
    if (
      name &&
      (name === RECRUITERFLOW_PROFILE_FIELDS.company ||
        name === RECRUITERFLOW_PROFILE_FIELDS.title ||
        name.startsWith("candidate_profile.") ||
        name.startsWith("personal_info."))
    ) {
      continue;
    }

    const control = detectControl(container);
    if (!control) continue;
    if (seenLabels.has(label)) continue;
    seenLabels.add(label);

    // Recruiterflow sometimes reuses the same name/id for multiple questions.
    const baseId = name || label;
    let id = baseId;
    if (seenIds.has(id)) {
      let n = 2;
      while (seenIds.has(`${baseId}__${n}`)) n += 1;
      id = `${baseId}__${n}`;
    }
    seenIds.add(id);

    questions.push({
      id,
      label,
      control,
      element: container,
      name: name ?? undefined,
    });
  }

  return questions;
}

const NUMERIC_PLACEHOLDER_RE = /\bnumber\b|\bdigits?\b/i;
const NUMERIC_LABEL_RE = /\bhow many\b|\bnumber of\b|\byears? of experience\b/i;

/** Free-text question expecting a number (e.g. placeholder "Enter number here", "How many years…"). */
export function isNumericTextQuestion(container: Element, label: string): boolean {
  const input = container.querySelector<HTMLInputElement>(VISIBLE_TEXT_INPUT_SELECTOR);
  if (!input) return false;
  if (input.type === "number") return true;
  const mode = (input.getAttribute("inputmode") ?? "").toLowerCase();
  if (mode === "numeric" || mode === "decimal") return true;
  if (NUMERIC_PLACEHOLDER_RE.test(input.placeholder ?? "")) return true;
  return NUMERIC_LABEL_RE.test(label);
}

export function questionPlaceholder(container: Element): string {
  const input =
    container.querySelector<HTMLInputElement>(VISIBLE_TEXT_INPUT_SELECTOR) ??
    container.querySelector<HTMLTextAreaElement>("textarea");
  return (input?.placeholder ?? "").replace(/\s+/g, " ").trim();
}

/** Strip words/symbols so numeric answers like "3 years" or "5+" become "3" / "5". */
export function numericFillValue(value: string): string {
  const match = value.replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  return match ? match[0] : "";
}

function reactSelectRoot(container: Element): Element | null {
  return (
    container.querySelector(".css-dktw4y-container, .css-fyq6mk-container") ??
    container.querySelector("[class*='css-'][class*='-container']") ??
    container
  );
}

function reactSelectHasValue(container: Element, multi: boolean): boolean {
  const root = reactSelectRoot(container);
  if (!root) return false;

  // Selected chips expose remove buttons: aria-label="Remove US citizen"
  if (root.querySelector('[aria-label^="Remove "]')) return true;

  // Clear / Clear All appears once at least one value is selected.
  const clear = root.querySelector(".custom-clear-indicator");
  if (clear && /clear/i.test(clear.textContent ?? "")) return true;

  if (multi) {
    const multiValues = root.querySelectorAll(
      "[class*='multiValue'], [class*='MultiValue'], .custom-multi-select-option"
    );
    if (multiValues.length > 0) return true;
  } else {
    const single = root.querySelector("[class*='singleValue']");
    if ((single?.textContent ?? "").trim()) return true;
  }

  // Hashed emotion classes: value container with chip(s) and no placeholder.
  if (root.querySelector("[class*='placeholder']")) return false;
  const control = root.querySelector("[class*='-control']");
  if (!control) return false;
  const input = control.querySelector("input[role='combobox']");
  const chipCandidates = Array.from(control.querySelectorAll("div")).filter((el) => {
    if (el === input || el.contains(input)) return false;
    if (el.closest(".css-1wy0on6, [class*='indicatorContainer'], .custom-clear-indicator")) {
      return false;
    }
    if (el.getAttribute("role") === "button") return false;
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    return text.length > 0 && el.children.length === 0;
  });
  return chipCandidates.length > 0;
}

function yesNoButtons(container: Element): HTMLButtonElement[] {
  const group = container.querySelector(".yes-no-inputs") ?? container;
  return Array.from(
    group.querySelectorAll<HTMLButtonElement>("button.yes-input, button.no-input, button")
  ).filter((b) => /^(yes|no)$/i.test((b.textContent ?? "").trim()));
}

/**
 * Recruiterflow Yes/No:
 *   className includes `selected` when value is set;
 *   Clear control appears as `.yes-no-clear-indicator`.
 */
export function yesNoHasValue(container: Element): boolean {
  if (container.querySelector(".yes-no-clear-indicator")) return true;
  return (
    container.querySelector("button.yes-input.selected, button.no-input.selected, button.selected") !=
    null
  );
}

export function extractYesNoOptions(container: Element): string[] {
  const labels = yesNoButtons(container)
    .map((b) => (b.textContent ?? "").trim())
    .filter(Boolean);
  return labels.length > 0 ? labels : ["Yes", "No"];
}

/** Call the page React onClick prop when present (content-script .click() can miss it). */
function invokeReactOnClick(el: Element): boolean {
  const propsKey = Object.keys(el).find(
    (k) => k.startsWith("__reactProps$") || k.startsWith("__reactEventHandlers$")
  );
  if (!propsKey) return false;
  const props = (el as unknown as Record<string, { onClick?: (e: unknown) => void }>)[propsKey];
  if (typeof props?.onClick !== "function") return false;

  props.onClick({
    preventDefault() {},
    stopPropagation() {},
    nativeEvent: new MouseEvent("click", { bubbles: true, cancelable: true, view: window }),
    target: el,
    currentTarget: el,
    type: "click",
    bubbles: true,
    cancelable: true,
    defaultPrevented: false,
    isTrusted: false,
  });
  return true;
}

export async function fillYesNo(container: Element, value: string): Promise<boolean> {
  if (yesNoHasValue(container)) return true;

  const wanted = normalizeChoice(value);
  const buttons = yesNoButtons(container);
  const match =
    buttons.find((b) => normalizeChoice(b.textContent ?? "") === wanted) ??
    buttons.find((b) => {
      const text = normalizeChoice(b.textContent ?? "");
      return text.includes(wanted) || wanted.includes(text);
    });
  if (!match) return false;

  // RF omits type — default is submit inside <form>. Avoid native submit.
  if (!match.getAttribute("type")) match.setAttribute("type", "button");
  // Drop stale bot markers from earlier broken fills.
  for (const button of buttons) {
    delete button.dataset.rfBotSelected;
  }

  if (!invokeReactOnClick(match)) {
    dispatchMouseClick(match);
  }

  if (!yesNoHasValue(container)) {
    dispatchMouseClick(match);
    await sleep(50);
  }

  return yesNoHasValue(container);
}

function questionFileInput(container: Element): HTMLInputElement | null {
  return container.querySelector<HTMLInputElement>('input[type="file"]');
}

export function questionFileUploadHasValue(container: Element): boolean {
  if (container.querySelector(".file-list-item")) return true;
  const input = questionFileInput(container);
  return input instanceof HTMLInputElement && (input.files?.length ?? 0) > 0;
}

/** Attach a PDF to a custom Additional Questions file/dnd field (not the resume input). */
export function attachFileToQuestion(
  container: Element,
  dataBase64: string,
  filename: string
): boolean {
  if (questionFileUploadHasValue(container)) return true;

  const input = questionFileInput(container);
  if (!(input instanceof HTMLInputElement)) return false;

  try {
    const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
    const file = new File([bytes], filename || "document.pdf", { type: "application/pdf" });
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

export function customQuestionHasValue(question: CustomQuestion): boolean {
  switch (question.control) {
    case "radio":
      return Array.from(question.element.querySelectorAll<HTMLInputElement>('input[type="radio"]')).some(
        (i) => i.checked
      );
    case "checkbox":
      return Array.from(
        question.element.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')
      ).some((i) => i.checked);
    case "yesno":
      return yesNoHasValue(question.element);
    case "textarea":
      if (isTinyMceContainer(question.element)) return tinyMceHasContent(question.element);
      return (
        (question.element.querySelector<HTMLTextAreaElement>("textarea")?.value ?? "").trim().length > 0
      );
    case "select": {
      const el = question.element.querySelector<HTMLSelectElement>("select");
      return Boolean(el && el.value && el.selectedIndex > 0);
    }
    case "react-select":
      return reactSelectHasValue(question.element, false);
    case "react-multiselect":
      return reactSelectHasValue(question.element, true);
    case "file":
      return questionFileUploadHasValue(question.element);
    case "currency-range":
      return currencyRangeHasValue(question.element);
    default: {
      const el = question.element.querySelector<HTMLInputElement>(VISIBLE_TEXT_INPUT_SELECTOR);
      return (el?.value ?? "").trim().length > 0;
    }
  }
}

function radioOptionLabel(input: HTMLInputElement): string {
  const id = input.id;
  if (id) {
    const byFor = document.querySelector(`label[for="${CSS.escape(id)}"]`);
    if (byFor) return cleanLabelText(byFor.textContent ?? "");
  }
  const parentLabel = input.closest("label");
  if (parentLabel) return cleanLabelText(parentLabel.textContent ?? "");
  return (input.value ?? "").trim();
}

export function extractRadioOptions(container: Element): string[] {
  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]'))
    .map((i) => radioOptionLabel(i) || i.value)
    .filter(Boolean);
}

export function extractCheckboxOptions(container: Element): string[] {
  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
    .map((i) => radioOptionLabel(i) || i.value)
    .filter(Boolean);
}

export function extractSelectOptions(container: Element): string[] {
  const el = container.querySelector<HTMLSelectElement>("select");
  if (!el) return [];
  return Array.from(el.options)
    .map((o) => (o.textContent ?? "").trim())
    .filter((t) => t && !/^select/i.test(t));
}

function reactSelectToggle(container: Element): Element | null {
  const root = reactSelectRoot(container);
  if (!root) return null;
  return (
    root.querySelector(".css-1wy0on6 svg") ??
    root.querySelector("[class*='indicatorContainer'] svg") ??
    root.querySelector("input[role='combobox']") ??
    root.querySelector("[class*='-control']")
  );
}

function reactSelectCombobox(container: Element): HTMLInputElement | null {
  const root = reactSelectRoot(container);
  if (!root) return null;
  return root.querySelector<HTMLInputElement>('input[role="combobox"], input[id^="react-select-"]');
}

/** True for intl-tel-input phone country lists — never treat as react-select. */
function isPhoneCountryListbox(el: Element | null): boolean {
  if (!el) return false;
  if (el.id?.startsWith("iti-") || el.classList.contains("iti__country-list")) return true;
  return el.closest(".iti, .iti__dropdown-content, .phone-number-input-wrapper") != null;
}

function isReactSelectListbox(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (isPhoneCountryListbox(el)) return false;
  if (/^react-select-\d+-listbox$/i.test(el.id)) return true;
  if (el.getAttribute("role") !== "listbox") return false;
  // Portal menus from RF careers react-select.
  return el.closest("[class*='-menu']") != null && !isPhoneCountryListbox(el);
}

/** Listbox owned by this question's combobox (via aria-controls), not the phone iti list. */
function reactSelectListboxFor(container: Element): HTMLElement | null {
  const input = reactSelectCombobox(container);
  const controls = input?.getAttribute("aria-controls");
  if (controls) {
    const byId = document.getElementById(controls);
    if (isReactSelectListbox(byId)) return byId;
  }

  // Only react-select-* listboxes — never bare [role=listbox] (matches hidden phone iti).
  const boxes = Array.from(
    document.querySelectorAll<HTMLElement>("[id^='react-select-'][id$='-listbox'][role='listbox']")
  ).filter((el) => isReactSelectListbox(el));

  if (boxes.length === 0) return null;
  if (boxes.length === 1) return boxes[0];

  // Prefer the listbox whose id matches this combobox (react-select-N-input → react-select-N-listbox).
  const inputId = input?.id ?? "";
  const prefix = inputId.replace(/-input$/i, "");
  if (prefix) {
    const scoped = boxes.find((el) => el.id === `${prefix}-listbox` || el.id.startsWith(`${prefix}-`));
    if (scoped) return scoped;
  }

  return null;
}

function optionLabel(option: Element): string {
  const custom = option.querySelector(".custom-single-select-option, .custom-multi-select-option");
  if (custom) {
    // Multi-select options embed a checkbox — take text nodes / skip the checkbox UI.
    const clone = custom.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("input, .custom-checkbox").forEach((el) => el.remove());
    return (clone.textContent ?? "").replace(/\s+/g, " ").trim();
  }
  return (option.textContent ?? "").replace(/\s+/g, " ").trim();
}

async function openReactSelectMenu(container: Element): Promise<HTMLElement | null> {
  const existing = reactSelectListboxFor(container);
  const input = reactSelectCombobox(container);
  if (existing && input?.getAttribute("aria-expanded") === "true") return existing;

  const toggle = reactSelectToggle(container);
  if (!toggle && !input) return null;

  for (let attempt = 0; attempt < 3; attempt++) {
    if (input) {
      input.focus();
      dispatchMouseClick(input);
    } else if (toggle) {
      dispatchMouseClick(toggle);
    }

    for (let i = 0; i < 15; i++) {
      await sleep(80);
      const listbox = reactSelectListboxFor(container);
      if (listbox) return listbox;
    }
    // Toggle may have closed a transiently-open menu.
    if (toggle) dispatchMouseClick(toggle);
    await sleep(80);
  }
  return reactSelectListboxFor(container);
}

async function closeReactSelectMenu(container: Element): Promise<void> {
  const input = reactSelectCombobox(container);
  input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await sleep(100);
  if (reactSelectListboxFor(container)) {
    const toggle = reactSelectToggle(container);
    if (toggle) dispatchMouseClick(toggle);
    await sleep(100);
  }
}

/** Open react-select and return option labels (closes menu after). */
export async function extractReactSelectOptions(container: Element): Promise<string[]> {
  const listbox = await openReactSelectMenu(container);
  if (!listbox) return [];

  const waitMs = 3000;
  const pollMs = 100;
  const deadline = Date.now() + waitMs;
  let options: string[] = [];
  while (Date.now() < deadline) {
    options = Array.from(listbox.querySelectorAll<HTMLElement>("[role='option']"))
      .map(optionLabel)
      .filter(Boolean);
    // Reject phone-country shaped options if we somehow still got the wrong list.
    if (options.length > 0 && !options.every((o) => /\+\d+$/.test(o.replace(/\s+/g, "")))) {
      break;
    }
    if (options.length > 0 && options.every((o) => /\+\d+$/.test(o.replace(/\s+/g, "")))) {
      // Wrong listbox (phone iti) — keep waiting / fail.
      options = [];
    }
    await sleep(pollMs);
  }

  await closeReactSelectMenu(container);
  return options;
}

function choiceMatches(label: string, wanted: string): boolean {
  const a = normalizeChoice(label);
  const b = normalizeChoice(wanted);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.includes(b) || b.includes(a)) return true;
  return false;
}

/** Fill a react-select (single or multi) by clicking matching options. */
export async function fillReactSelect(
  container: Element,
  value: string | string[],
  multi: boolean
): Promise<boolean> {
  if (multi ? reactSelectHasValue(container, true) : reactSelectHasValue(container, false)) {
    return true;
  }

  const wanted = (Array.isArray(value) ? value : [value])
    .flatMap((entry) => String(entry).split(","))
    .map((s) => s.trim())
    .filter(Boolean);
  if (wanted.length === 0) return false;

  const listbox = await openReactSelectMenu(container);
  if (!listbox) return false;

  let selected = 0;

  for (const choice of wanted) {
    // Re-query options each time — multi-select may re-render.
    const options = Array.from(listbox.querySelectorAll<HTMLElement>("[role='option']"));
    const match =
      options.find((o) => choiceMatches(optionLabel(o), choice)) ??
      options.find((o) => normalizeChoice(optionLabel(o)).includes(normalizeChoice(choice)));
    if (!match) continue;
    // Click the option row (not the readonly checkbox).
    dispatchMouseClick(match);
    selected++;
    await sleep(150);
    if (!multi) break;
  }

  if (multi) {
    await closeReactSelectMenu(container);
  } else {
    await sleep(100);
  }

  return selected > 0 && reactSelectHasValue(container, multi);
}

export function fillRadio(container: Element, value: string): boolean {
  const wanted = normalizeChoice(value);
  const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  const match =
    inputs.find((input) => normalizeChoice(input.value) === wanted) ??
    inputs.find((input) => {
      const label = normalizeChoice(radioOptionLabel(input));
      return label === wanted || label.includes(wanted) || wanted.includes(label);
    });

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

type TinyMceEditor = {
  setContent: (html: string) => void;
  getContent: (args?: { format?: string }) => string;
  fire?: (name: string) => void;
};

function tinymceEditorFor(id: string): TinyMceEditor | null {
  const api = (window as unknown as { tinymce?: { get?: (editorId: string) => TinyMceEditor | null } })
    .tinymce;
  return api?.get?.(id) ?? null;
}

function isTinyMceContainer(container: Element): boolean {
  return Boolean(
    container.matches(".rich-text-input-wrapper") ||
      container.querySelector(
        ".tox-tinymce, .tinymce-wrapper, .default-tinymce-container, textarea[id^='question-editor-']"
      )
  );
}

function tinyMceTextarea(container: Element): HTMLTextAreaElement | null {
  return (
    container.querySelector<HTMLTextAreaElement>("textarea[id^='question-editor-']") ??
    container.querySelector<HTMLTextAreaElement>(
      ".tinymce-wrapper textarea, .default-tinymce-container textarea"
    ) ??
    container.querySelector<HTMLTextAreaElement>("textarea")
  );
}

function plainTextToTinyMceHtml(text: string): string {
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return escaped
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${paragraph.replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function htmlToPlainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\u00a0/g, " ")
    .trim();
}

function tinyMceHasContent(container: Element): boolean {
  const textarea = tinyMceTextarea(container);
  if (textarea?.id) {
    const editor = tinymceEditorFor(textarea.id);
    if (editor) {
      const text = (editor.getContent({ format: "text" }) ?? "").trim();
      if (text) return true;
    }
  }

  if (textarea && htmlToPlainText(textarea.value ?? "").length > 0) return true;

  const iframe = container.querySelector<HTMLIFrameElement>(
    "iframe.tox-edit-area__iframe, iframe[id$='_ifr']"
  );
  const bodyText = (iframe?.contentDocument?.body?.textContent ?? "")
    .replace(/\u00a0/g, " ")
    .trim();
  return bodyText.length > 0;
}

function fillTinyMceInContainer(container: Element, value: string): boolean {
  if (!value.trim()) return false;
  if (tinyMceHasContent(container)) return true;

  const textarea = tinyMceTextarea(container);
  const html = plainTextToTinyMceHtml(value.trim());

  if (textarea?.id) {
    const editor = tinymceEditorFor(textarea.id);
    if (editor) {
      editor.setContent(html);
      editor.fire?.("change");
      editor.fire?.("input");
      setNativeValue(textarea, html);
      return tinyMceHasContent(container);
    }
  }

  const iframe = container.querySelector<HTMLIFrameElement>(
    "iframe.tox-edit-area__iframe, iframe[id$='_ifr']"
  );
  const body = iframe?.contentDocument?.body;
  if (body) {
    body.innerHTML = html;
    body.dispatchEvent(new Event("input", { bubbles: true }));
    body.dispatchEvent(new Event("change", { bubbles: true }));
    if (textarea) setNativeValue(textarea, html);
    return tinyMceHasContent(container);
  }

  if (!textarea) return false;
  setNativeValue(textarea, html);
  return htmlToPlainText(textarea.value ?? "").length > 0;
}

export function fillTextareaInContainer(container: Element, value: string): boolean {
  if (!value.trim()) return false;
  if (isTinyMceContainer(container)) return fillTinyMceInContainer(container, value);

  const el = container.querySelector<HTMLTextAreaElement>("textarea");
  if (!el) return false;
  if ((el.value ?? "").trim()) return true;
  setNativeValue(el, value.trim());
  return (el.value ?? "").trim().length > 0;
}

export function fillTextInContainer(container: Element, value: string): boolean {
  if (!value.trim()) return false;
  const el = container.querySelector<HTMLInputElement>(VISIBLE_TEXT_INPUT_SELECTOR);
  if (!el) return false;
  if ((el.value ?? "").trim()) return true;
  setNativeValue(el, value.trim());
  return (el.value ?? "").trim().length > 0;
}

function rangeNumberInputs(container: Element): {
  min: HTMLInputElement | null;
  max: HTMLInputElement | null;
} {
  const start =
    container.querySelector<HTMLInputElement>(
      'input[name^="money-start-input"], input[id^="money-start-input"]'
    ) ??
    container.querySelector<HTMLInputElement>(
      '.range-inputs input.number-input[placeholder="Min"], .range-inputs input[placeholder="Min"]'
    );
  const end =
    container.querySelector<HTMLInputElement>(
      'input[name^="money-end-input"], input[id^="money-end-input"]'
    ) ??
    container.querySelector<HTMLInputElement>(
      '.range-inputs input.number-input[placeholder="Max"], .range-inputs input[placeholder="Max"]'
    );
  if (start && end) return { min: start, max: end };

  const inputs = Array.from(
    container.querySelectorAll<HTMLInputElement>(".range-inputs input.number-input, .range-inputs input")
  ).filter(
    (el) =>
      el.type !== "hidden" &&
      el.getAttribute("role") !== "combobox" &&
      !el.id.startsWith("react-select-")
  );
  return { min: inputs[0] ?? null, max: inputs[1] ?? null };
}

function parseMoneyAmount(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const million = trimmed.match(/([\d,.]+)\s*m(?:illion)?\b/i);
  if (million) {
    const n = Number(million[1].replace(/,/g, ""));
    if (Number.isFinite(n) && n > 0) return Math.round(n * 1_000_000);
  }
  const thousand = trimmed.match(/([\d,.]+)\s*k\b/i);
  if (thousand) {
    const n = Number(thousand[1].replace(/,/g, ""));
    if (Number.isFinite(n) && n > 0) return Math.round(n * 1000);
  }

  const matches = [...trimmed.matchAll(/(\d[\d,]*(?:\.\d+)?)/g)]
    .map((m) => Number(m[1].replace(/,/g, "")))
    .filter((n) => Number.isFinite(n) && n > 0);
  return matches[0] ?? null;
}

/** Parse "120000-160000", "$120,000 – $160,000", or ["120000", "160000"] into min/max digits. */
function parseCompensationRange(value: string | string[]): { min: string; max: string } | null {
  const chunks = (Array.isArray(value) ? value : [value])
    .flatMap((entry) => String(entry).split(/\s*(?:-|–|—|to)\s*/i))
    .map((s) => s.trim())
    .filter(Boolean);

  const amounts: number[] = [];
  for (const chunk of chunks) {
    const n = parseMoneyAmount(chunk);
    if (n != null) amounts.push(n);
  }
  if (amounts.length === 0) return null;

  let min = amounts[0];
  let max = amounts.length >= 2 ? amounts[1] : amounts[0];
  if (max < min) {
    const swap = min;
    min = max;
    max = swap;
  }
  return { min: String(Math.round(min)), max: String(Math.round(max)) };
}

export function currencyRangeHasValue(container: Element): boolean {
  const { min, max } = rangeNumberInputs(container);
  if (!min || !max) return false;
  return (min.value ?? "").trim().length > 0 && (max.value ?? "").trim().length > 0;
}

/** Fill Min/Max on a currency-range question. Leave a selected currency (e.g. USD) alone. */
export async function fillCurrencyRange(
  container: Element,
  value: string | string[]
): Promise<boolean> {
  if (currencyRangeHasValue(container)) return true;

  const parsed = parseCompensationRange(value);
  if (!parsed) return false;

  const { min, max } = rangeNumberInputs(container);
  if (!min || !max) return false;

  min.focus();
  setNativeValue(min, parsed.min);
  min.blur();
  min.dispatchEvent(new FocusEvent("blur", { bubbles: true }));

  max.focus();
  setNativeValue(max, parsed.max);
  max.blur();
  max.dispatchEvent(new FocusEvent("blur", { bubbles: true }));

  const currencyRoot = container.querySelector(".flag-currency-select");
  if (currencyRoot && !reactSelectHasValue(currencyRoot, false)) {
    await fillReactSelect(currencyRoot, "USD", false);
  }

  return currencyRangeHasValue(container);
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
  return Boolean(el.value);
}

// --- Profile fill / submit -------------------------------------------------

/** Bottom-of-form policy / acknowledgment checkbox (not the experience "current role" box). */
function dataPolicyContainer(): HTMLElement | null {
  const form = getForm();
  if (!form) return null;
  return form.querySelector<HTMLElement>(".data-policy-checkbox");
}

export function isDataPolicyPresent(): boolean {
  return dataPolicyContainer() != null;
}

export function dataPolicyIsChecked(): boolean {
  const root = dataPolicyContainer();
  if (!root) return true;
  const input = root.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (input?.checked) return true;
  return (
    root.querySelector(".custom-checkbox-container.checked, .custom-checkbox-container.active") !=
    null
  );
}

/** Check the policy agreement — input is often readonly, so click the container. */
export function checkDataPolicy(): boolean {
  const root = dataPolicyContainer();
  if (!root) return true;
  if (dataPolicyIsChecked()) return true;

  const input = root.querySelector<HTMLInputElement>('input[type="checkbox"].policy-checkbox, input[type="checkbox"]');
  const clickTarget =
    root.querySelector(".custom-checkbox-container") ?? input ?? root;

  dispatchMouseClick(clickTarget);
  if (dataPolicyIsChecked()) return true;

  if (input && !input.checked) {
    try {
      input.click();
    } catch {
      /* readonly */
    }
  }
  return dataPolicyIsChecked();
}

export async function fillProfileFields(profile: BotProfileDetail): Promise<void> {
  const values = buildProfileValuesByName(profile);
  const form = getForm();
  if (!form) return;

  for (const name of requiredProfileFieldNames(form)) {
    const value = values[name];
    if (!value) continue;
    fillTextInputByName(name, value);
  }

  // Country is often unmarked but still expected; fill US when the select exists.
  if (countrySelectRoot() && (isCountryRequired() || !countryHasValue())) {
    await fillCountrySelect(RECRUITERFLOW_PROFILE_COUNTRY);
  }

  checkDataPolicy();
}

function findSubmitButton(): HTMLButtonElement | null {
  const form = getForm();
  if (!form) return null;
  return (
    form.querySelector<HTMLButtonElement>("#submit-application-button") ??
    Array.from(form.querySelectorAll<HTMLButtonElement>("button")).find((btn) =>
      /submit application/i.test(btn.textContent ?? "")
    ) ??
    null
  );
}

export function clickSubmit(): boolean {
  const btn = findSubmitButton();
  if (!btn || btn.disabled) return false;
  btn.click();
  return true;
}

export function isSubmitButtonEnabled(): boolean {
  const btn = findSubmitButton();
  return btn != null && !btn.disabled;
}
