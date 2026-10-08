// Jobvite ATS (jobs.jobvite.com) DOM helpers.

import {
  isProfileAutocomplete,
  JOBVITE_RESUME_FIELD_ID,
  formatFullName,
  pickDisabilityOption,
  pickGenderOption,
  pickHispanicOption,
  pickRaceOption,
  pickVeteranOption,
  profileValueForAutocomplete,
} from "./profileMap";
import type { BotProfileDetail } from "../../types";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

export function isNgHidden(el: Element | null): boolean {
  if (!el) return true;
  if (el.classList.contains("ng-hide")) return true;
  if (el.closest(".ng-hide")) return true;
  return false;
}

export function isVisible(el: Element | null): boolean {
  if (!el || isNgHidden(el)) return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
    return false;
  }
  const rect = (el as HTMLElement).getBoundingClientRect?.();
  if (rect && rect.width === 0 && rect.height === 0) return false;
  return true;
}

function triggerAngular(el: HTMLElement): void {
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  const angular = (window as unknown as { angular?: { element: (el: Element) => { triggerHandler: (e: string) => void } } }).angular;
  if (!angular?.element) return;
  try {
    const jq = angular.element(el);
    jq.triggerHandler("input");
    jq.triggerHandler("change");
  } catch {
    /* ignore */
  }
}

export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  triggerAngular(el);
}

export function getApplyForm(): HTMLFormElement | null {
  return (
    document.querySelector<HTMLFormElement>("form[name='scopeData.applyForm']") ??
    document.querySelector<HTMLFormElement>(".jv-apply-form form")
  );
}

/** Job description — Apply / Apply now link. */
export function findJobDescriptionApply(): HTMLAnchorElement | null {
  const candidates = Array.from(
    document.querySelectorAll<HTMLAnchorElement>("a.jv-button-apply, .jv-button-apply")
  );
  return (
    candidates.find((el) => {
      if (!isVisible(el)) return false;
      const text = (el.textContent ?? "").replace(/\s+/g, " ").trim().toLowerCase();
      return text === "apply" || text === "apply now";
    }) ?? null
  );
}

export function hasJobDescriptionApply(): boolean {
  return findJobDescriptionApply() != null;
}

export function clickJobDescriptionApply(): boolean {
  const link = findJobDescriptionApply();
  if (!link) return false;
  link.click();
  return true;
}

/** Data Consent page (JVConsentForm) — before the multi-step apply form. */
export function hasConsentForm(): boolean {
  if (hasApplyForm()) return false;
  return (
    document.querySelector('form[name="consentForm"]') != null ||
    document.querySelector("#jv-country-select") != null ||
    document.querySelector('[ng-controller="JVConsentForm"]') != null
  );
}

export function consentPolicySelect(): HTMLSelectElement | null {
  return document.querySelector<HTMLSelectElement>("#jv-country-select");
}

function isPlaceholderConsentOption(option: HTMLOptionElement): boolean {
  const text = (option.textContent ?? "").trim().toLowerCase();
  return option.value === "" || /^select/.test(text);
}

export function consentPolicySelected(): boolean {
  const select = consentPolicySelect();
  if (!select) return false;
  const selected = select.selectedOptions[0];
  return selected != null && !isPlaceholderConsentOption(selected);
}

/** Prefer United States; otherwise the first real consent policy option. */
export function selectConsentPolicy(): boolean {
  const select = consentPolicySelect();
  if (!select) return false;
  if (consentPolicySelected()) return true;

  const options = Array.from(select.options).filter((o) => !isPlaceholderConsentOption(o));
  const option =
    options.find((o) => /united states/i.test((o.textContent ?? "").trim())) ?? options[0];
  if (!option) return false;

  select.value = option.value;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  triggerAngular(select);
  return consentPolicySelected();
}

export function findConsentAcceptButton(): HTMLButtonElement | null {
  const form =
    document.querySelector<HTMLFormElement>('form[name="consentForm"]') ??
    document.querySelector<HTMLFormElement>('[ng-controller="JVConsentForm"] form');
  const root = form ?? document;

  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button[type="submit"]'));
  return (
    buttons.find((btn) => {
      if (!isVisible(btn)) return false;
      const text = (btn.textContent ?? "").replace(/\s+/g, " ").trim();
      return /^i accept$/i.test(text) || text.length > 0;
    }) ?? null
  );
}

export function hasConsentAcceptButton(): boolean {
  return findConsentAcceptButton() != null;
}

export function clickConsentAccept(): boolean {
  const btn = findConsentAcceptButton();
  if (!btn) return false;
  btn.click();
  return true;
}

export function hasApplyForm(): boolean {
  return getApplyForm() != null && document.querySelector(".jv-apply-step") != null;
}

export function hasPersonalInfoStep(): boolean {
  if (!hasApplyForm()) return false;
  if (hasQuestionsStep() || hasEeoStep()) return false;
  return (
    document.querySelector("#attachResume") != null ||
    Array.from(document.querySelectorAll(".jv-step-header")).some(
      (h) => /personal information/i.test(h.textContent ?? "")
    )
  );
}

export function hasEeoStep(): boolean {
  if (!hasApplyForm()) return false;
  if (document.querySelector(".jv-ofccp-section")) return true;
  if (
    Array.from(document.querySelectorAll(".jv-step-header")).some((h) =>
      /voluntary self identification/i.test(h.textContent ?? "")
    )
  ) {
    return true;
  }
  if (document.querySelector('input[name="gender"][type="radio"]')) return true;
  if (document.querySelector("#jv-field-race, #jv-field-veteranStatus")) return true;
  const text = bodyText();
  return (
    /equal employment opportunity\/affirmative action information/i.test(text) ||
    (/affirmative action information/i.test(text) &&
      document.querySelector(".jv-form-field-radio, #jv-field-race") != null)
  );
}

export function hasQuestionsStep(): boolean {
  if (!hasApplyForm()) return false;
  // OFCCP / voluntary self-ID reuses .jv-prescreen-element — treat as EEO, not questions.
  if (hasEeoStep()) return false;
  return (
    document.querySelector(".jv-prescreen-section") != null ||
    document.querySelector(".jv-prescreen-element") != null ||
    Array.from(document.querySelectorAll(".jv-step-header")).some((h) =>
      /confidentiality|disclosure|prescreen|additional questions/i.test(h.textContent ?? "")
    )
  );
}

export function hasApplySuccess(): boolean {
  // Still on an apply step → not success (must not call into hasApplySuccess from hasApplyForm).
  if (hasApplyForm()) return false;

  // Success / already-applied confirmation URLs
  try {
    const path = new URL(location.href).pathname;
    if (/\/(?:applyConfirmation|duplicateApplication)\/?$/i.test(path)) return true;
  } catch {
    if (/\/(?:applyConfirmation|duplicateApplication)\/?/i.test(location.href)) return true;
  }

  const message = document.querySelector(".jv-page-message");
  if (message) {
    const header = (message.querySelector(".jv-page-message-header")?.textContent ?? "").trim();
    if (/application sent/i.test(header)) return true;
    if (message.querySelector(".jv-icon-success, .icon-check")) return true;
  }

  const text = bodyText();
  return (
    /application sent/i.test(text) ||
    /you'?ve already applied/i.test(text) ||
    /already applied for this job/i.test(text) ||
    /thank you for (your |applying|submitting)/i.test(text) ||
    /application (has been )?(submitted|received|sent)/i.test(text) ||
    /successfully applied/i.test(text) ||
    /we (have )?received your application/i.test(text)
  );
}

export function isClosedPage(): boolean {
  try {
    if (new URL(location.href).searchParams.get("error") === "404") return true;
  } catch {
    if (/[?&]error=404(?:&|$)/i.test(location.href)) return true;
  }

  const pageError = document.querySelector(".jv-page-error");
  if (pageError) {
    const header = (
      pageError.querySelector(".jv-page-error-header")?.textContent ??
      pageError.textContent ??
      ""
    ).trim();
    if (/no longer exists|no longer available|not found|closed/i.test(header)) return true;
  }

  const text = bodyText();
  return (
    /no longer accepting applications/i.test(text) ||
    /the job listing no longer exists/i.test(text) ||
    /this (job|posting|position) (is )?(closed|no longer available)/i.test(text) ||
    /job (not found|no longer available)/i.test(text) ||
    /position has been filled/i.test(text)
  );
}

/** Visible Next or Send Application in the apply footer (skip ng-hide). */
export function findVisiblePrimaryAction(): HTMLButtonElement | null {
  const form = getApplyForm() ?? document;
  // Prefer footer buttons — there can be nested .jv-apply-form-actions (e.g. LinkedIn sync).
  const buttons = Array.from(
    form.querySelectorAll<HTMLButtonElement>(
      ".jv-apply-form-actions > button.jv-button-primary, .jv-apply-form-actions > button.jv-button-large, button.jv-button-primary.jv-button-large"
    )
  );

  return (
    buttons.find((btn) => {
      if (!isVisible(btn)) return false;
      if (btn.disabled) return false;
      if (btn.closest("#socialProfile")) return false;
      const label = (btn.getAttribute("aria-label") ?? btn.textContent ?? "").replace(/\s+/g, " ").trim();
      return /^(next|send application)\b/i.test(label) || /next\s*→/i.test(label);
    }) ?? null
  );
}

export function clickVisiblePrimaryAction(): boolean {
  const btn = findVisiblePrimaryAction();
  if (!btn) return false;
  btn.click();
  return true;
}

function cleanLabelText(text: string): string {
  return text.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

export function fieldLabel(fieldRoot: Element): string {
  const label =
    fieldRoot.querySelector(".jv-form-field-label") ??
    fieldRoot.querySelector("legend.jv-form-field-legend") ??
    fieldRoot.querySelector("p.jv-form-field-control span, .jv-form-field-p span");
  const fromLabel = cleanLabelText(label?.textContent ?? "");
  if (fromLabel) return fromLabel;

  // Agree checkboxes often put the prompt on the row, not the legend.
  const row = fieldRoot.querySelector("label.jv-input-group-row");
  return cleanLabelText(row?.textContent ?? "");
}

export function fieldIsRequired(fieldRoot: Element): boolean {
  if (fieldRoot.querySelector(".jv-required-label")) return true;
  const control = fieldControl(fieldRoot);
  if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement) {
    if (control.required || control.getAttribute("aria-required") === "true") return true;
  }
  const radios = fieldRoot.querySelectorAll<HTMLInputElement>('input[type="radio"]');
  if ([...radios].some((r) => r.required || r.getAttribute("aria-required") === "true")) return true;
  const checkboxes = fieldRoot.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
  if ([...checkboxes].some((c) => c.required || c.getAttribute("aria-required") === "true")) return true;
  // Check all label candidates — iAgree fields often have an empty <legend> before the row text with "*".
  const labelEls = fieldRoot.querySelectorAll(
    ".jv-form-field-label, legend, label.jv-input-group-row"
  );
  for (const labelEl of labelEls) {
    if (/\*/.test(labelEl.textContent ?? "")) return true;
  }
  return false;
}

/** Single-option checkbox (certify / I agree) — always check rather than ask ChatGPT. */
export function isSingleCheckboxField(fieldRoot: Element): boolean {
  return fieldRoot.querySelectorAll('input[type="checkbox"]').length === 1;
}

function fieldControl(
  fieldRoot: Element
): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null {
  return (
    fieldRoot.querySelector<HTMLSelectElement>("select") ??
    fieldRoot.querySelector<HTMLTextAreaElement>("textarea") ??
    fieldRoot.querySelector<HTMLInputElement>(
      'input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]):not([type="file"])'
    )
  );
}

export type JvFieldKind = "text" | "textarea" | "select" | "radio" | "checkbox" | "static";

export function fieldKind(fieldRoot: Element): JvFieldKind {
  if (fieldRoot.querySelector('input[type="radio"]')) return "radio";
  if (fieldRoot.querySelector('input[type="checkbox"]')) return "checkbox";
  if (fieldRoot.querySelector("select")) return "select";
  if (fieldRoot.querySelector("textarea")) return "textarea";
  if (fieldRoot.querySelector("input")) return "text";
  return "static";
}

export function visibleFormFields(scope?: Element | null): Element[] {
  const root = scope ?? getApplyForm() ?? document;
  return Array.from(root.querySelectorAll<HTMLElement>(".jv-form-field")).filter((field) => {
    const inner = field.querySelector("[ng-form='inputForm'], .jv-form-field-input, .jv-form-field-select, .jv-form-field-radio, .jv-form-field-checkbox, .jv-form-field-p, .jv-form-field-textarea");
    if (inner && isNgHidden(inner)) return false;
    return isVisible(field) || (inner != null && isVisible(inner));
  });
}

export function fieldId(fieldRoot: Element): string {
  const control = fieldControl(fieldRoot);
  if (control?.id) return control.id;

  const radio = fieldRoot.querySelector<HTMLInputElement>('input[type="radio"]');
  if (radio?.name) return `radio:${radio.name}`;

  const checkbox = fieldRoot.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (checkbox?.name) return `checkbox:${checkbox.name}`;
  if (checkbox?.id) return checkbox.id;

  const label = fieldLabel(fieldRoot);
  return label ? `label:${label}` : `field:${visibleFormFields().indexOf(fieldRoot)}`;
}

export function fieldAutocomplete(fieldRoot: Element): string {
  const control = fieldControl(fieldRoot);
  return (control?.getAttribute("autocomplete") ?? "").trim();
}

function isPlaceholderSelectOption(option: HTMLOptionElement): boolean {
  const text = (option.textContent ?? "").trim().toLowerCase();
  return option.value === "" || /^select/.test(text);
}

function selectableOptions(select: HTMLSelectElement): HTMLOptionElement[] {
  return Array.from(select.options).filter((option) => !isPlaceholderSelectOption(option));
}

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function extractSelectOptions(fieldRoot: Element): string[] {
  const select = fieldRoot.querySelector<HTMLSelectElement>("select");
  if (!select) return [];
  return selectableOptions(select)
    .map((option) => (option.textContent ?? option.value).trim())
    .filter(Boolean);
}

export function extractRadioOptions(fieldRoot: Element): string[] {
  return Array.from(fieldRoot.querySelectorAll("label.jv-input-group-row"))
    .map((label) => cleanLabelText(label.textContent ?? ""))
    .filter(Boolean);
}

export function extractCheckboxOptions(fieldRoot: Element): string[] {
  return extractRadioOptions(fieldRoot);
}

export function textFieldHasValue(fieldRoot: Element): boolean {
  const control = fieldControl(fieldRoot);
  if (!control) return false;
  if (control instanceof HTMLSelectElement) {
    const selected = control.selectedOptions[0];
    return selected != null && !isPlaceholderSelectOption(selected);
  }
  return (control.value ?? "").trim().length > 0;
}

export function radioHasValue(fieldRoot: Element): boolean {
  return fieldRoot.querySelector<HTMLInputElement>('input[type="radio"]:checked') != null;
}

export function checkboxHasValue(fieldRoot: Element): boolean {
  return fieldRoot.querySelector<HTMLInputElement>('input[type="checkbox"]:checked') != null;
}

export function fieldIsFilled(fieldRoot: Element): boolean {
  const kind = fieldKind(fieldRoot);
  if (kind === "static") return true;
  if (kind === "radio") return radioHasValue(fieldRoot);
  if (kind === "checkbox") return checkboxHasValue(fieldRoot);
  return textFieldHasValue(fieldRoot);
}

/**
 * Normalize date answers to yyyy-mm-dd for input[type=date].
 * Accepts ISO, mm/dd/yyyy, and m/d/yyyy (ChatGPT often returns US slash dates).
 */
export function toIsoDateValue(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;

  const slash = v.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (!slash) return null;

  const month = Number(slash[1]);
  const day = Number(slash[2]);
  let year = Number(slash[3]);
  if (slash[3].length === 2) year += 2000;
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1000) return null;

  const iso = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const parsed = new Date(`${iso}T12:00:00`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() + 1 !== month ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return iso;
}

/** Number / numeric inputs reject "$130,000" and similar ChatGPT currency strings. */
export function isNumberField(fieldRoot: Element): boolean {
  const control = fieldControl(fieldRoot);
  if (!(control instanceof HTMLInputElement)) return false;
  if (control.type === "number") return true;
  const mode = (control.getAttribute("inputmode") ?? "").toLowerCase();
  return mode === "numeric" || mode === "decimal";
}

/** Keep digits so type=number accepts answers like "$130,000" or "11 years". */
export function numericFillValue(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, "");
  if (!/\d/.test(cleaned)) return "";
  const [whole = "", ...rest] = cleaned.split(".");
  if (rest.length === 0) return whole;
  return `${whole || "0"}.${rest.join("")}`;
}

export function fillTextField(fieldRoot: Element, value: string): boolean {
  if (!value.trim()) return false;
  if (textFieldHasValue(fieldRoot)) return true;
  const control = fieldControl(fieldRoot);
  if (!(control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement)) return false;

  let toSet = value.trim();
  if (control instanceof HTMLInputElement && control.type === "date") {
    toSet = toIsoDateValue(toSet) ?? toSet;
  } else if (control instanceof HTMLInputElement && isNumberField(fieldRoot)) {
    toSet = numericFillValue(toSet);
    if (!toSet) return false;
  }

  setNativeValue(control, toSet);
  return textFieldHasValue(fieldRoot);
}

export function fillSelectField(fieldRoot: Element, value: string): boolean {
  if (!value.trim()) return false;
  if (textFieldHasValue(fieldRoot)) return true;

  const select = fieldRoot.querySelector<HTMLSelectElement>("select");
  if (!select) return false;

  const wanted = normalizeChoice(value);
  const options = selectableOptions(select);
  const match =
    options.find((option) => normalizeChoice(option.textContent ?? "") === wanted) ??
    options.find((option) => normalizeChoice(option.value) === wanted) ??
    options.find((option) => {
      const label = normalizeChoice(option.textContent ?? "");
      const val = normalizeChoice(option.value.replace(/^string:/i, ""));
      return label.includes(wanted) || wanted.includes(label) || val === wanted || label.startsWith(wanted);
    });

  if (!match) return false;
  select.value = match.value;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  triggerAngular(select);
  return textFieldHasValue(fieldRoot);
}

export function fillRadioField(fieldRoot: Element, value: string): boolean {
  if (!value.trim()) return false;
  if (radioHasValue(fieldRoot) && radioMatches(fieldRoot, value)) return true;

  const wanted = normalizeChoice(value);
  const rows = Array.from(fieldRoot.querySelectorAll<HTMLLabelElement>("label.jv-input-group-row"));
  const match =
    rows.find((row) => normalizeChoice(row.textContent ?? "") === wanted) ??
    rows.find((row) => {
      const label = normalizeChoice(row.textContent ?? "");
      return label.includes(wanted) || wanted.includes(label);
    });

  if (!match) return false;
  const input = match.querySelector<HTMLInputElement>('input[type="radio"]');
  if (input && !input.checked) {
    match.click();
    if (!input.checked) input.click();
  } else {
    match.click();
  }
  return radioHasValue(fieldRoot);
}

function radioMatches(fieldRoot: Element, value: string): boolean {
  const checked = fieldRoot.querySelector<HTMLInputElement>('input[type="radio"]:checked');
  if (!checked) return false;
  const label = checked.closest("label")?.textContent ?? "";
  const wanted = normalizeChoice(value);
  const got = normalizeChoice(label);
  return got === wanted || got.includes(wanted) || wanted.includes(got);
}

function checkCheckboxRow(row: Element): void {
  const input = row.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (!input || input.checked) return;
  const icon = row.querySelector<HTMLElement>("i[role='checkbox'], i.icon-checkbox-blank, i.icon");
  if (icon) icon.click();
  if (!input.checked) row.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  if (!input.checked) input.click();
  if (!input.checked) {
    input.checked = true;
    triggerAngular(input);
  }
}

export function fillCheckboxField(fieldRoot: Element, value: string | string[]): boolean {
  const wantedList = (Array.isArray(value) ? value : [value])
    .map((v) => normalizeChoice(String(v)))
    .filter(Boolean);

  const rows = Array.from(fieldRoot.querySelectorAll<HTMLLabelElement>("label.jv-input-group-row"));
  const inputs = Array.from(fieldRoot.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
  if (rows.length === 0 && inputs.length === 0) return false;

  // Single-option checkbox (e.g. "I certify...") — always check.
  if (rows.length <= 1 && inputs.length === 1) {
    const row = rows[0] ?? inputs[0]?.closest("label") ?? inputs[0];
    if (row) checkCheckboxRow(row);
    else {
      const input = inputs[0];
      if (input && !input.checked) {
        input.click();
        if (!input.checked) {
          input.checked = true;
          triggerAngular(input);
        }
      }
    }
    return checkboxHasValue(fieldRoot);
  }

  if (wantedList.length === 0 || wantedList.some((w) => /^(yes|true|agree|i agree|i certify)/.test(w))) {
    const row = rows[0];
    if (row) checkCheckboxRow(row);
    return checkboxHasValue(fieldRoot);
  }

  for (const row of rows) {
    const label = normalizeChoice(row.textContent ?? "");
    const shouldCheck = wantedList.some((w) => label.includes(w) || w.includes(label));
    if (shouldCheck) checkCheckboxRow(row);
  }
  return checkboxHasValue(fieldRoot);
}

export function fillProfileField(fieldRoot: Element, profile: BotProfileDetail): boolean {
  const autocomplete = fieldAutocomplete(fieldRoot);
  if (!isProfileAutocomplete(autocomplete)) return false;
  const value = profileValueForAutocomplete(autocomplete, profile);
  if (!value) return false;

  const kind = fieldKind(fieldRoot);
  if (kind === "select") return fillSelectField(fieldRoot, value);
  return fillTextField(fieldRoot, value);
}

export function findFieldById(id: string, scope?: Element | null): Element | null {
  if (id === JOBVITE_RESUME_FIELD_ID) return document.querySelector("#attachResume");
  return visibleFormFields(scope).find((field) => fieldId(field) === id) ?? null;
}

// --- Resume -----------------------------------------------------------------

export function hasResumeSection(): boolean {
  const section = document.querySelector("#attachResume");
  return section != null && !isNgHidden(section);
}

function resumeListItem(): Element | null {
  const item = document.querySelector("#attachResume .jv-file-list li");
  if (!item) return null;
  // Resume error panel becomes ng-hide after upload; the file row can still be in the DOM.
  if (item.classList.contains("ng-hide")) return null;
  return item;
}

function resumeSpinnerVisible(item: Element): boolean {
  const spinner = item.querySelector(".jv-spinner");
  if (!spinner) return false;
  // Jobvite toggles loading with ng-hide on the spinner.
  if (spinner.classList.contains("ng-hide")) return false;
  return isVisible(spinner);
}

/** Filename span inside .jv-file — never the .jv-spinner. */
function resumeFileName(item: Element): string {
  const spans = Array.from(item.querySelectorAll<HTMLElement>(".jv-file span"));
  for (const span of spans) {
    if (span.classList.contains("jv-spinner")) continue;
    const text = (span.textContent ?? "").trim();
    if (text) return text;
  }
  return "";
}

export function resumeUploadComplete(): boolean {
  const item = resumeListItem();
  if (!item) return false;
  if (resumeSpinnerVisible(item)) return false;
  return resumeFileName(item).length > 0;
}

export function resumeUploadPending(): boolean {
  if (resumeUploadComplete()) return false;
  const item = resumeListItem();
  if (!item) return false;
  return resumeSpinnerVisible(item);
}

function findResumeFileInput(): HTMLInputElement | null {
  const scoped =
    document.querySelector<HTMLInputElement>("#attachResume input[type='file']") ??
    document.querySelector<HTMLInputElement>("#attachmentDropdown input[type='file']") ??
    document.querySelector<HTMLInputElement>(".jv-add-attachment input[type='file']") ??
    document.querySelector<HTMLInputElement>("[jv-file-input] input[type='file']");
  if (scoped) return scoped;

  // jv-file-input may place the input as a sibling / body-level hidden input.
  const inputs = Array.from(document.querySelectorAll<HTMLInputElement>("input[type='file']"));
  return inputs.find((input) => !input.disabled) ?? null;
}

async function openResumeAttachmentMenu(): Promise<HTMLInputElement | null> {
  let input = findResumeFileInput();
  if (input) return input;

  const selectBtn =
    document.querySelector<HTMLButtonElement>(
      '#attachResume button.jv-button[jv-add-attachment], #attachResume button.jv-button[aria-labelledby="jv-resume-header"]'
    ) ?? document.querySelector<HTMLButtonElement>("#attachResume button.jv-button");

  if (selectBtn && isVisible(selectBtn)) {
    selectBtn.click();
    await sleep(400);
  }

  input = findResumeFileInput();
  if (input) return input;

  // Ensure the File row's jv-file-input has mounted its hidden <input type="file">.
  const fileHost = document.querySelector<HTMLElement>(
    "#attachmentDropdown [jv-file-input], .jv-add-attachment [jv-file-input], .jv-add-attachment-item [jv-file-input]"
  );
  if (fileHost) {
    fileHost.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    await sleep(200);
    input =
      fileHost.querySelector<HTMLInputElement>("input[type='file']") ??
      fileHost.parentElement?.querySelector<HTMLInputElement>("input[type='file']") ??
      findResumeFileInput();
  }

  return input;
}

export async function attachResumeFile(dataBase64: string, filename: string): Promise<boolean> {
  if (resumeUploadComplete() || resumeUploadPending()) return true;
  if (!hasResumeSection()) return false;

  const input = await openResumeAttachmentMenu();
  if (!input) {
    console.warn("[jobvite] resume file input not found");
    return false;
  }

  try {
    const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
    const file = new File([bytes], filename || "resume.pdf", { type: "application/pdf" });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(new Event("input", { bubbles: true }));
    triggerAngular(input);
    return true;
  } catch (e) {
    console.warn("[jobvite] resume attach failed", e);
    return false;
  }
}

// --- EEO / OFCCP voluntary self-identification ------------------------------

function todayMmDdYyyy(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${mm}/${dd}/${d.getFullYear()}`;
}

function todayIsoDate(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** Type text character-by-character (Angular date fields respond to this). */
export async function typeTextIntoInput(input: HTMLInputElement, text: string): Promise<void> {
  input.focus();
  input.click();
  setNativeValue(input, "");
  await sleep(50);

  let built = "";
  for (const char of text) {
    built += char;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, built);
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
    input.dispatchEvent(
      new KeyboardEvent("keyup", { key: char, bubbles: true, cancelable: true })
    );
    await sleep(40);
  }

  triggerAngular(input);
  input.dispatchEvent(new FocusEvent("blur", { bubbles: true }));
  input.blur();
}

async function fillDateFieldByTyping(fieldRoot: Element): Promise<boolean> {
  const control = fieldControl(fieldRoot);
  if (!(control instanceof HTMLInputElement)) return false;
  if ((control.value ?? "").trim()) return true;

  const display = todayMmDdYyyy();
  await typeTextIntoInput(control, display);

  // native type=date often keeps ISO — set if typing did not stick
  if (!(control.value ?? "").trim() && control.type === "date") {
    setNativeValue(control, todayIsoDate());
  }
  return (control.value ?? "").trim().length > 0;
}

function isEeoNameLabel(label: string): boolean {
  return /^(your\s+)?name$/i.test(label.trim());
}

function isEeoDateLabel(label: string): boolean {
  return /^(today'?s\s+)?date$/i.test(label.trim());
}

function isEeoGenderField(field: Element, label: string): boolean {
  return /^gender\b/i.test(label) || field.querySelector('input[name="gender"]') != null;
}

function isEeoEthnicityCheckbox(field: Element, label: string): boolean {
  return (
    (/^ethnicity\b/i.test(label) || field.querySelector('input[name="Ethnicities"]') != null) &&
    fieldKind(field) === "checkbox"
  );
}

/** OFCCP: "Are you Hispanic or Latino...?" as required Yes/No(/Decline) radios. */
function isEeoHispanicLatinoField(field: Element, label: string): boolean {
  if (isEeoEthnicityCheckbox(field, label)) return false;
  return /hispanic|latino/i.test(label);
}

function isEeoRaceField(field: Element, label: string): boolean {
  if (isEeoHispanicLatinoField(field, label)) return false;
  if (field.querySelector("#jv-field-race")) return true;
  if (/what race or ethnicity/i.test(label)) return true;
  if (/what race do you/i.test(label)) return true;
  if (/race do you most closely/i.test(label)) return true;
  if (/^race\b/i.test(label)) return true;
  return false;
}

function isEeoVeteranField(field: Element, label: string): boolean {
  if (field.querySelector("#jv-field-veteranStatus")) return true;
  if (/veteran/i.test(label)) return true;
  // OFCCP veteran block uses legend "Choose One"
  if (/^choose one$/i.test(label) && fieldKind(field) === "radio") {
    const options = extractRadioOptions(field).join(" ");
    return /veteran/i.test(options);
  }
  return false;
}

function isEeoDisabilityField(field: Element, label: string): boolean {
  if (/disability/i.test(label)) return true;
  if (/please check one of the boxes below/i.test(label)) return true;
  if (fieldKind(field) === "radio") {
    const options = extractRadioOptions(field).join(" ");
    return /disability/i.test(options);
  }
  return false;
}

function eeoInteractiveFields(): Element[] {
  return visibleFormFields().filter((field) => {
    const kind = fieldKind(field);
    if (kind === "static") return false;
    const label = fieldLabel(field);
    return (
      isEeoGenderField(field, label) ||
      isEeoEthnicityCheckbox(field, label) ||
      isEeoHispanicLatinoField(field, label) ||
      isEeoRaceField(field, label) ||
      isEeoVeteranField(field, label) ||
      isEeoDisabilityField(field, label) ||
      isEeoNameLabel(label) ||
      isEeoDateLabel(label)
    );
  });
}

export async function fillEeoFields(profile?: BotProfileDetail): Promise<void> {
  for (const field of eeoInteractiveFields()) {
    const label = fieldLabel(field);
    const kind = fieldKind(field);

    if (isEeoEthnicityCheckbox(field, label)) {
      // Not Hispanic — leave unchecked.
      continue;
    }

    if (isEeoHispanicLatinoField(field, label)) {
      const pick = pickHispanicOption(
        kind === "select" ? extractSelectOptions(field) : extractRadioOptions(field)
      );
      if (kind === "select") fillSelectField(field, pick);
      else fillRadioField(field, pick);
      continue;
    }

    if (isEeoGenderField(field, label)) {
      const pick = pickGenderOption(
        kind === "select" ? extractSelectOptions(field) : extractRadioOptions(field)
      );
      if (kind === "select") fillSelectField(field, pick);
      else fillRadioField(field, pick);
      continue;
    }

    if (isEeoRaceField(field, label)) {
      const pick = pickRaceOption(
        kind === "select" ? extractSelectOptions(field) : extractRadioOptions(field)
      );
      if (kind === "select") fillSelectField(field, pick);
      else fillRadioField(field, pick);
      continue;
    }

    if (isEeoVeteranField(field, label)) {
      const pick = pickVeteranOption(
        kind === "select" ? extractSelectOptions(field) : extractRadioOptions(field)
      );
      if (kind === "select") fillSelectField(field, pick);
      else fillRadioField(field, pick);
      continue;
    }

    if (isEeoDisabilityField(field, label)) {
      const pick = pickDisabilityOption(extractRadioOptions(field));
      fillRadioField(field, pick);
      continue;
    }

    if (isEeoNameLabel(label) && profile) {
      const fullName = formatFullName(profile);
      if (fullName) fillTextField(field, fullName);
      continue;
    }

    if (isEeoDateLabel(label)) {
      await fillDateFieldByTyping(field);
    }
  }
}

export function eeoFieldsValid(): boolean {
  for (const field of eeoInteractiveFields()) {
    const label = fieldLabel(field);
    if (isEeoEthnicityCheckbox(field, label)) continue;

    if (
      isEeoGenderField(field, label) ||
      isEeoHispanicLatinoField(field, label) ||
      isEeoRaceField(field, label) ||
      isEeoVeteranField(field, label) ||
      isEeoDisabilityField(field, label) ||
      isEeoNameLabel(label) ||
      isEeoDateLabel(label) ||
      fieldIsRequired(field)
    ) {
      if (!fieldIsFilled(field)) return false;
    }
  }
  return true;
}

/** Prescreen question text for unlabeled from/to inputs in the same element. */
export function prescreenElementLabel(fieldRoot: Element): string {
  const element = fieldRoot.closest(".jv-prescreen-element");
  if (!element) return fieldLabel(fieldRoot);

  const staticText = Array.from(element.querySelectorAll(".jv-form-field-p span, p.ng-scope span"))
    .map((el) => cleanLabelText(el.textContent ?? ""))
    .find(Boolean);

  const own = fieldLabel(fieldRoot);
  if (own) return own;

  const control = fieldControl(fieldRoot);
  const name = control?.getAttribute("name") ?? control?.id ?? "";
  if (/from/i.test(name) && staticText) return `${staticText} (from)`;
  if (/to/i.test(name) && staticText) return `${staticText} (to)`;
  return staticText || name || fieldId(fieldRoot);
}
