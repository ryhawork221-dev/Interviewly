// careers-page.com (Manatal) DOM helpers.

import { buildProfileFormValues, isProfileFieldLabel, normalizeLabelKey } from "./profileMap";
import type { BotProfileDetail } from "../../types";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

export function getForm(): HTMLFormElement | null {
  const app = document.querySelector("#app");
  if (!app) return null;
  if (!isAppVisible(app)) return null;
  return app.querySelector<HTMLFormElement>("form");
}

function isAppVisible(app: Element): boolean {
  const el = app as HTMLElement;
  if (el.style.display === "none") return false;
  const computed = window.getComputedStyle(el);
  return computed.display !== "none" && computed.visibility !== "hidden";
}

export function hasApplyForm(): boolean {
  return getForm() != null && document.querySelector("#submit-id-submit") != null;
}

/** Job posting — Apply for Position before the /apply form. */
export function hasApplyForPositionButton(): boolean {
  return findApplyForPositionButton() != null;
}

function findApplyForPositionButton(): HTMLElement | null {
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>("button, a.btn, a[role='button'], input[type='button']")
  );
  return (
    candidates.find((el) => {
      const text = (el.textContent ?? (el as HTMLInputElement).value ?? "")
        .replace(/\s+/g, " ")
        .trim();
      return /^apply for position$/i.test(text);
    }) ?? null
  );
}

export function clickApplyForPosition(): boolean {
  const btn = findApplyForPositionButton();
  if (!btn) return false;
  btn.click();
  return true;
}

/**
 * Post-submit confirmation inside #app.
 * Must not fire while the apply form is still mounted (loading / SPA transition).
 */
export function hasApplySuccess(): boolean {
  // Form still present → never success (avoids false positive right after load).
  if (hasApplyForm()) return false;

  const app = document.querySelector("#app");
  if (!app || !isAppVisible(app)) return false;

  // Success UI: thank-you copy + large check icon (no <form>).
  if (app.querySelector("form")) return false;
  if (!app.querySelector(".fa.fa-check, .fa-check, i.fa-check")) return false;

  const text = (app.textContent ?? "").replace(/\s+/g, " ").trim();
  const thankYou = /thank you for your application/i.test(text);
  const submitted = /your application was successfully submitted/i.test(text);
  return thankYou && submitted;
}

export function isSuccessPage(): boolean {
  return hasApplySuccess();
}

export function isClosedPage(): boolean {
  const desc = document.getElementById("desc")?.textContent ?? "";
  if (/the page you requested was not found/i.test(desc)) return true;

  const text = bodyText();
  return (
    (/^404\b/.test(text.trim()) && /page you requested was not found/i.test(text)) ||
    /no longer accepting applications/i.test(text) ||
    /this (job|position|posting) (is )?(closed|no longer available)/i.test(text) ||
    /job (not found|no longer available)/i.test(text)
  );
}

function cleanLabelText(text: string): string {
  return text.replace(/\*/g, "").replace(/\s+/g, " ").trim().replace(/:$/, "");
}

function labelElement(group: Element): HTMLElement | null {
  // Standard fields: label is a direct child. Checkbox questions nest label beside the input.
  return (
    group.querySelector<HTMLElement>(":scope > label") ??
    group.querySelector<HTMLElement>("label")
  );
}

export function normalizedLabel(group: Element): string {
  const fromLabel = cleanLabelText(labelElement(group)?.textContent ?? "");
  if (fromLabel) return fromLabel;

  const checkbox = questionCheckbox(group);
  if (checkbox?.placeholder) return cleanLabelText(checkbox.placeholder);
  return "";
}

export function isRequiredGroup(group: Element): boolean {
  const label = labelElement(group);
  if (label && /\*/.test(label.textContent ?? "")) return true;

  const checkbox = questionCheckbox(group);
  if (checkbox) {
    const cbLabel = checkbox.closest("div")?.querySelector("label") ?? label;
    if (cbLabel && /\*/.test(cbLabel.textContent ?? "")) return true;
  }

  return false;
}

export type FieldControl =
  | "text"
  | "textarea"
  | "number"
  | "file"
  | "select"
  | "select2"
  | "select2-multi"
  | "radio"
  | "checkbox"
  | "checkbox-multi";

function questionRadioInputs(group: Element): HTMLInputElement[] {
  return Array.from(group.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
}

function questionCheckboxInputs(group: Element): HTMLInputElement[] {
  return Array.from(group.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).filter(
    (input) => input.name !== "terms_and_condition"
  );
}

export function isRadioGroup(group: Element): boolean {
  return questionRadioInputs(group).length > 0;
}

export function isCheckboxGroup(group: Element): boolean {
  return questionCheckboxInputs(group).length > 1;
}

/** Single question checkbox (not terms/privacy). Checked = Yes, unchecked = No. */
export function questionCheckbox(group: Element): HTMLInputElement | null {
  const inputs = questionCheckboxInputs(group);
  if (inputs.length !== 1) return null;
  return inputs[0] ?? null;
}

function primaryTextInput(group: Element): HTMLInputElement | HTMLTextAreaElement | null {
  return (
    group.querySelector<HTMLTextAreaElement>("textarea") ??
    group.querySelector<HTMLInputElement>(
      'input.form-control:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="search"])'
    ) ??
    group.querySelector<HTMLInputElement>(
      'input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="search"]):not(.select2-search__field)'
    )
  );
}

function select2NativeSelect(group: Element): HTMLSelectElement | null {
  return (
    group.querySelector<HTMLSelectElement>("select.select2-hidden-accessible") ??
    group.querySelector<HTMLSelectElement>("select.multiselect") ??
    null
  );
}

function nativePlainSelects(group: Element): HTMLSelectElement[] {
  return Array.from(group.querySelectorAll<HTMLSelectElement>("select")).filter(
    (select) =>
      !select.classList.contains("select2-hidden-accessible") &&
      !select.classList.contains("multiselect")
  );
}

/**
 * Companion selects in a compound form-group: share the primary input's `name`,
 * or sit beside a text/number input in the same group (Manatal multi-column rows).
 */
export function getCompoundCompanionSelects(group: Element): HTMLSelectElement[] {
  const primary = primaryTextInput(group);
  if (!primary) return [];

  const selects = nativePlainSelects(group);
  if (selects.length === 0) return [];

  if (primary.name) {
    const sameName = selects.filter((select) => select.name === primary.name);
    if (sameName.length > 0) return sameName;
  }

  return selects;
}

export function hasCompoundCompanions(group: Element): boolean {
  return getCompoundCompanionSelects(group).length > 0;
}

/** `Group Label::selectId` — primary keeps the plain group label as id. */
export const COMPOUND_SUB_SEP = "::";

export function compoundSubFieldId(groupLabel: string, select: HTMLSelectElement): string {
  const sub = (select.id || select.name || "companion").trim();
  return `${groupLabel}${COMPOUND_SUB_SEP}${sub}`;
}

export function parseCompoundSubFieldId(
  id: string
): { groupLabel: string; subId: string } | null {
  const idx = id.indexOf(COMPOUND_SUB_SEP);
  if (idx <= 0) return null;
  const groupLabel = id.slice(0, idx);
  const subId = id.slice(idx + COMPOUND_SUB_SEP.length);
  if (!groupLabel || !subId) return null;
  return { groupLabel, subId };
}

/** Humanize companion control id: current_currency → Currency */
export function companionSubLabel(select: HTMLSelectElement): string {
  const raw = (select.id || select.name || "option").trim();
  const leaf = raw.includes("_") ? (raw.split("_").pop() ?? raw) : raw;
  const cleaned = leaf.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[-_]+/g, " ").trim();
  if (!cleaned) return "Option";
  return cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function findCompanionSelect(group: Element, subId: string): HTMLSelectElement | null {
  const byId = group.querySelector(`#${CSS.escape(subId)}`);
  if (byId instanceof HTMLSelectElement) return byId;
  return (
    getCompoundCompanionSelects(group).find(
      (select) => select.id === subId || select.name === subId
    ) ?? null
  );
}

function plainSelects(group: Element): HTMLSelectElement[] {
  const companions = new Set(getCompoundCompanionSelects(group));
  return nativePlainSelects(group).filter((select) => !companions.has(select));
}

export function controlType(group: Element): FieldControl | null {
  if (group.querySelector('input[type="file"]')) return "file";
  if (isRadioGroup(group)) return "radio";
  if (isCheckboxGroup(group)) return "checkbox-multi";
  if (questionCheckbox(group)) return "checkbox";

  const select2 = select2NativeSelect(group);
  if (select2) {
    return select2.multiple || select2.classList.contains("multiselect")
      ? "select2-multi"
      : "select2";
  }

  // Compound: primary input drives the field type; companions are separate Q&A fields.
  const input = primaryTextInput(group);
  if (input && getCompoundCompanionSelects(group).length > 0) {
    if (input instanceof HTMLTextAreaElement) return "textarea";
    if (input instanceof HTMLInputElement && input.type === "number") return "number";
    return "text";
  }

  if (plainSelects(group).length > 0) return "select";

  if (!input) return null;
  if (input instanceof HTMLTextAreaElement) return "textarea";
  if (input.type === "number") return "number";
  return "text";
}

export function fieldGroups(form: HTMLFormElement): Element[] {
  return Array.from(form.querySelectorAll<HTMLElement>(".form-group")).filter((group) => {
    if (!group.querySelector("input, select, textarea")) return false;
    if (
      group.querySelector('input[name="terms_and_condition"]') &&
      !primaryTextInput(group) &&
      !questionCheckbox(group) &&
      !isRadioGroup(group) &&
      !isCheckboxGroup(group)
    ) {
      return false;
    }

    const label = normalizedLabel(group);
    if (label.length === 0) return false;

    // Resume is always required even when the label has no asterisk.
    if (controlType(group) === "file") return true;

    return isRequiredGroup(group);
  });
}

export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function isPlaceholderSelectOption(option: HTMLOptionElement): boolean {
  const text = (option.textContent ?? "").trim().toLowerCase();
  return option.value === "" || /^--\s*select/i.test(text) || /^select\b/i.test(text);
}

function selectableOptions(select: HTMLSelectElement): HTMLOptionElement[] {
  return Array.from(select.options).filter((option) => !isPlaceholderSelectOption(option));
}

export function extractSelectOptions(group: Element): string[] {
  const type = controlType(group);
  if (type === "radio") return extractRadioOptions(group);
  if (type === "checkbox-multi") return extractCheckboxGroupOptions(group);

  const select2 = select2NativeSelect(group);
  if (select2) {
    return selectableOptions(select2)
      .map((option) => (option.textContent ?? option.value).trim())
      .filter(Boolean);
  }

  const select = plainSelects(group)[0];
  if (!select) return [];
  return selectableOptions(select)
    .map((option) => (option.textContent ?? option.value).trim())
    .filter(Boolean);
}

/** Options come from the hidden native <select> — do not open the Select2 body menu. */
export async function extractSelect2Options(group: Element): Promise<string[]> {
  return extractSelectOptions(group);
}

function select2SearchInput(group: Element): HTMLInputElement | null {
  return group.querySelector<HTMLInputElement>("input.select2-search__field[type='search']");
}

function select2HasValue(group: Element): boolean {
  const native = select2NativeSelect(group);
  if (native) {
    const selected = Array.from(native.selectedOptions).filter(
      (option) => !isPlaceholderSelectOption(option)
    );
    if (selected.length > 0) return true;
  }

  return group.querySelector(".select2-selection__choice") != null;
}

function matchSelect2OptionLabel(group: Element, choice: string): string | null {
  const options = extractSelectOptions(group);
  const wanted = normalizeChoice(choice);
  const match =
    options.find((option) => normalizeChoice(option) === wanted) ??
    options.find((option) => normalizeChoice(option).includes(wanted)) ??
    options.find((option) => wanted.includes(normalizeChoice(option)));
  return match ?? null;
}

function pressEnter(el: HTMLElement): void {
  el.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true })
  );
  el.dispatchEvent(
    new KeyboardEvent("keyup", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true })
  );
  el.dispatchEvent(
    new KeyboardEvent("keypress", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true })
  );
}

/**
 * Select2 multiselect: type matched option text into the search input and press Enter
 * to add a choice chip — do not open/click the body dropdown menu.
 */
export async function fillSelect2(
  group: Element,
  value: string | string[]
): Promise<boolean> {
  if (select2HasValue(group)) return true;

  const wantedRaw = Array.isArray(value) ? value : [value];
  const wanted = wantedRaw
    .flatMap((entry) => String(entry).split(","))
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (wanted.length === 0) return false;

  const search = select2SearchInput(group);
  if (!search) return false;

  for (const choice of wanted) {
    const label = matchSelect2OptionLabel(group, choice);
    if (!label) continue;

    search.focus();
    search.click();
    setNativeValue(search, label);
    await sleep(100);
    pressEnter(search);
    await sleep(150);
  }

  return select2HasValue(group);
}

export function fillSelect(group: Element, value: string): boolean {
  const select = plainSelects(group)[0];
  if (!select) return false;
  if (selectHasValue(select)) return true;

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
  return selectHasValue(select);
}

function selectHasValue(select: HTMLSelectElement): boolean {
  const selected = select.selectedOptions[0];
  if (!selected) return false;
  return !isPlaceholderSelectOption(selected);
}

export function extractSelectElementOptions(select: HTMLSelectElement): string[] {
  return selectableOptions(select)
    .map((option) => (option.textContent ?? option.value).trim())
    .filter(Boolean);
}

export function selectElementHasValue(select: HTMLSelectElement): boolean {
  const group = select.closest(".form-group");
  const isCompanion =
    group != null && getCompoundCompanionSelects(group).some((s) => s === select);
  // Companion selects often pre-select the first option — only count after Q&A fill.
  if (isCompanion) {
    return select.getAttribute("data-bot-filled") === "1" && selectHasValue(select);
  }
  return selectHasValue(select);
}

export function fillSelectElement(select: HTMLSelectElement, value: string): boolean {
  const wanted = normalizeChoice(value);
  if (!wanted) return false;

  const options = selectableOptions(select);
  const match =
    options.find((option) => normalizeChoice(option.textContent ?? option.value) === wanted) ??
    options.find((option) => normalizeChoice(option.textContent ?? option.value).includes(wanted)) ??
    options.find((option) => wanted.includes(normalizeChoice(option.textContent ?? option.value)));

  if (!match) return false;
  select.value = match.value;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
  if (!selectHasValue(select)) return false;
  select.setAttribute("data-bot-filled", "1");
  return true;
}

function companionSelectsHaveValue(group: Element): boolean {
  const companions = getCompoundCompanionSelects(group);
  if (companions.length === 0) return true;
  return companions.every(selectElementHasValue);
}

export function fillTextInput(group: Element, value: string): boolean {
  const el = primaryTextInput(group);
  if (!el) return false;
  if ((el.value ?? "").trim().length > 0) return true;
  setNativeValue(el, value);
  return (el.value ?? "").trim().length > 0;
}

function isNoAnswer(value: string): boolean {
  return /^(no|n|false|0)$/i.test(value.trim());
}

export function extractRadioOptions(group: Element): string[] {
  return questionRadioInputs(group)
    .map((input) => input.value.trim())
    .filter(Boolean);
}

export function extractCheckboxGroupOptions(group: Element): string[] {
  return questionCheckboxInputs(group)
    .map((input) => input.value.trim())
    .filter(Boolean);
}

export function radioHasValue(group: Element): boolean {
  return questionRadioInputs(group).some((input) => input.checked);
}

export function fillRadio(group: Element, value: string): boolean {
  if (radioHasValue(group)) return true;

  const inputs = questionRadioInputs(group);
  if (inputs.length === 0) return false;

  const wanted = normalizeChoice(value);
  const match =
    inputs.find((input) => normalizeChoice(input.value) === wanted) ??
    inputs.find((input) => normalizeChoice(input.value).includes(wanted)) ??
    inputs.find((input) => wanted.includes(normalizeChoice(input.value))) ??
    inputs[0];

  if (!match) return false;
  if (!match.checked) match.click();
  return match.checked;
}

export function checkboxGroupHasValue(group: Element): boolean {
  return questionCheckboxInputs(group).some((input) => input.checked);
}

export function fillCheckboxGroup(group: Element, value: string | string[]): boolean {
  const inputs = questionCheckboxInputs(group);
  if (inputs.length === 0) return false;

  const wanted = (Array.isArray(value) ? value : [value])
    .flatMap((entry) => String(entry).split(","))
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (wanted.length === 0) return false;

  if (wanted.every((choice) => inputs.some((input) => checkboxChoiceMatches(input, choice) && input.checked))) {
    return true;
  }

  for (const choice of wanted) {
    const match =
      inputs.find((input) => normalizeChoice(input.value) === normalizeChoice(choice)) ??
      inputs.find((input) => {
        const val = normalizeChoice(input.value);
        const c = normalizeChoice(choice);
        return val.includes(c) || c.includes(val);
      });
    if (match && !match.checked) match.click();
  }

  return checkboxGroupHasValue(group);
}

function checkboxChoiceMatches(input: HTMLInputElement, choice: string): boolean {
  const val = normalizeChoice(input.value);
  const c = normalizeChoice(choice);
  return val === c || val.includes(c) || c.includes(val);
}

/** Yes → check, No → uncheck. Marks the group answered so "No" validates as filled. */
export function fillYesNoCheckbox(group: Element, value: string): boolean {
  const checkbox = questionCheckbox(group);
  if (!checkbox) return false;

  const raw = value.trim();
  if (!raw) return false;

  // Checked = Yes, unchecked = No. Ambiguous non-empty answers default to Yes.
  const wantChecked = !isNoAnswer(raw);
  if (wantChecked !== checkbox.checked) checkbox.click();
  group.setAttribute("data-bot-checkbox-answered", "1");
  return true;
}

export function checkboxIsFilled(group: Element): boolean {
  if (group.getAttribute("data-bot-checkbox-answered") === "1") return true;
  return questionCheckbox(group)?.checked === true;
}

export function nativeInputHasValue(group: Element): boolean {
  const el = primaryTextInput(group);
  return (el?.value ?? "").trim().length > 0;
}

export function resumeUploaded(group: Element): boolean {
  const input = group.querySelector<HTMLInputElement>('input[type="file"]');
  if (input && (input.files?.length ?? 0) > 0) return true;

  const label = group.querySelector(".custom-file-label");
  const text = (label?.textContent ?? "").replace(/\s+/g, " ").trim();
  return text.length > 0 && !/^choose file$/i.test(text);
}

export function attachResumeFile(dataBase64: string, filename: string): boolean {
  const form = getForm();
  if (!form) return false;

  const input = form.querySelector<HTMLInputElement>('input[type="file"]');
  if (!(input instanceof HTMLInputElement)) return false;

  try {
    const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
    const file = new File([bytes], filename || "resume.pdf", { type: "application/pdf" });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(new Event("input", { bubbles: true }));

    const label = input.closest(".custom-file")?.querySelector(".custom-file-label");
    if (label) label.textContent = filename || "resume.pdf";
    return true;
  } catch {
    return false;
  }
}

export function termsCheckbox(): HTMLInputElement | null {
  const form = getForm();
  return form?.querySelector<HTMLInputElement>('input[type="checkbox"][name="terms_and_condition"]') ?? null;
}

export function termsAccepted(): boolean {
  const checkbox = termsCheckbox();
  if (!checkbox) return true;
  return checkbox.checked;
}

export function acceptTermsIfPresent(): void {
  const checkbox = termsCheckbox();
  if (checkbox && !checkbox.checked) checkbox.click();
}

export function groupIsFilled(group: Element): boolean {
  const type = controlType(group);
  switch (type) {
    case "text":
    case "textarea":
    case "number":
      return nativeInputHasValue(group) && companionSelectsHaveValue(group);
    case "select": {
      const select = plainSelects(group)[0];
      return select ? selectHasValue(select) : false;
    }
    case "select2":
    case "select2-multi":
      return select2HasValue(group);
    case "radio":
      return radioHasValue(group);
    case "checkbox-multi":
      return checkboxGroupHasValue(group);
    case "file":
      return resumeUploaded(group);
    case "checkbox":
      return checkboxIsFilled(group);
    default:
      return false;
  }
}

export function isProfileGroup(group: Element): boolean {
  if (controlType(group) === "file") return true;
  return isProfileFieldLabel(normalizedLabel(group));
}

export function profileValueForGroup(
  group: Element,
  profile: BotProfileDetail
): string {
  const label = normalizedLabel(group);
  // Address + type=number → postal/zip code (Manatal reuses the Address label).
  if (
    normalizeLabelKey(label) === "address" &&
    controlType(group) === "number"
  ) {
    return profile.zipCode?.trim() ?? "";
  }

  const values = buildProfileFormValues(profile);
  if (values[label]) return values[label];

  const key = normalizeLabelKey(label);
  for (const [k, v] of Object.entries(values)) {
    if (normalizeLabelKey(k) === key) return v;
  }
  return "";
}

export function hasSubmitButton(): boolean {
  return document.querySelector("#submit-id-submit") != null;
}

export function clickSubmit(): boolean {
  const btn = document.querySelector<HTMLElement>("#submit-id-submit");
  if (!btn) return false;
  btn.click();
  return true;
}
