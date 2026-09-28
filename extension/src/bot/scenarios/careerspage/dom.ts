// careers-page.com (Manatal) DOM helpers.

import { isProfileFieldLabel, normalizeLabelKey, profileValueForLabel } from "./profileMap";
import type { BotProfileDetail } from "../../types";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function bodyText(): string {
  return document.body?.innerText ?? "";
}

function isDisplayed(el: Element | null | undefined): boolean {
  if (!el) return false;
  const html = el as HTMLElement;
  if (html.hidden) return false;
  if (html.style.display === "none") return false;
  const computed = window.getComputedStyle(html);
  return computed.display !== "none" && computed.visibility !== "hidden";
}

function classicForm(): HTMLFormElement | null {
  const app = document.querySelector("#app");
  if (!app || !isDisplayed(app)) return null;
  return app.querySelector<HTMLFormElement>("form");
}

/**
 * Tenant careers-page UI mounts the apply form in `#application-root`
 * (open shadow). Classic Manatal uses a light-DOM `#app form`.
 */
function manatalShadowForm(): HTMLFormElement | null {
  const host = document.querySelector("#application-root");
  if (!host) return null;
  const page = document.getElementById("application-form-page");
  if (page && !isDisplayed(page)) return null;
  return (
    host.shadowRoot?.querySelector<HTMLFormElement>("form") ??
    host.querySelector<HTMLFormElement>("form") ??
    null
  );
}

export function getForm(): HTMLFormElement | null {
  return classicForm() ?? manatalShadowForm();
}

function isShadowManatalForm(form: HTMLFormElement): boolean {
  return form.getRootNode() instanceof ShadowRoot;
}

export function hasApplyForm(): boolean {
  const form = getForm();
  if (!form) return false;
  if (form.querySelector("#submit-id-submit") || document.querySelector("#submit-id-submit")) {
    return true;
  }
  if (form.querySelector('button[data-testid="mnkt-button"][data-type="primary"]')) return true;
  return Array.from(form.querySelectorAll("button")).some((button) =>
    /^apply now$/i.test((button.textContent ?? "").replace(/\s+/g, " ").trim())
  );
}

/** Job posting — Apply for Position before the /apply form. */
export function hasApplyForPositionButton(): boolean {
  return findApplyForPositionButton() != null;
}

function findApplyForPositionButton(): HTMLElement | null {
  if (getForm()) return null;
  try {
    if (/\/apply\/?$/i.test(location.pathname)) return null;
  } catch {
    /* ignore */
  }
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>("button, a, input[type='button']")
  );
  return (
    candidates.find((el) => {
      const text = (el.textContent ?? (el as HTMLInputElement).value ?? "")
        .replace(/\s+/g, " ")
        .trim();
      return /^(apply for position|apply now)$/i.test(text);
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
function looksLikeSuccessText(text: string): boolean {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (/thank you for your application/i.test(normalized) && /successfully submitted/i.test(normalized)) {
    return true;
  }
  return (
    /thank you/i.test(normalized) &&
    /application/i.test(normalized) &&
    /(submitted|received|successfully)/i.test(normalized)
  );
}

export function hasApplySuccess(): boolean {
  // Form still present → never success (avoids false positive right after load).
  if (hasApplyForm()) return false;

  const app = document.querySelector("#app");
  if (app && isDisplayed(app)) {
    // Success UI: thank-you copy + large check icon (no <form>).
    if (app.querySelector("form")) return false;
    if (app.querySelector(".fa.fa-check, .fa-check, i.fa-check")) {
      const text = (app.textContent ?? "").replace(/\s+/g, " ").trim();
      const thankYou = /thank you for your application/i.test(text);
      const submitted = /your application was successfully submitted/i.test(text);
      if (thankYou && submitted) return true;
    }
  }

  const shadow = document.querySelector("#application-root")?.shadowRoot;
  if (shadow && !shadow.querySelector("form") && looksLikeSuccessText(shadow.textContent ?? "")) {
    return true;
  }

  return false;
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
  | "menu-multi"
  | "radio"
  | "checkbox"
  | "checkbox-multi";

function questionRadioInputs(group: Element): HTMLInputElement[] {
  return Array.from(group.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
}

function isTermsCheckboxInput(input: HTMLInputElement): boolean {
  if (input.name === "terms_and_condition") return true;
  const row = input.closest("div");
  if (!row) return false;
  if (!row.querySelector('button[role="checkbox"][data-testid="m-checkbox"]')) return false;
  const text = row.textContent ?? "";
  return /terms and conditions/i.test(text) || /privacy policy/i.test(text);
}

function questionCheckboxInputs(group: Element): HTMLInputElement[] {
  return Array.from(group.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).filter(
    (input) => !isTermsCheckboxInput(input)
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
  const textarea = group.querySelector<HTMLTextAreaElement>("textarea");
  if (textarea) return textarea;

  const candidates = Array.from(
    group.querySelectorAll<HTMLInputElement>(
      'input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="search"]):not(.select2-search__field)'
    )
  ).filter((input) => !input.readOnly);

  return (
    candidates.find((input) => input.classList.contains("form-control")) ??
    candidates[0] ??
    null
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

/**
 * Stable id for a companion select. Shadow Manatal salary rows omit id/name on the
 * hidden `<select>` and put the visible name on the column label (Currency, Frequency).
 */
function companionKey(select: HTMLSelectElement): string {
  if (select.id) return select.id;
  if (select.name) return select.name;
  const labeled = cleanLabelText(select.parentElement?.querySelector("label")?.textContent ?? "");
  if (labeled) return labeled.toLowerCase();
  const combo = comboboxForSelect(select);
  if (combo?.id) return combo.id;
  return "companion";
}

export function compoundSubFieldId(groupLabel: string, select: HTMLSelectElement): string {
  return `${groupLabel}${COMPOUND_SUB_SEP}${companionKey(select)}`;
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
  if (!select.id && !select.name) {
    const labeled = cleanLabelText(select.parentElement?.querySelector("label")?.textContent ?? "");
    if (labeled) return labeled;
  }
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
    getCompoundCompanionSelects(group).find((select) => companionKey(select) === subId) ?? null
  );
}

function plainSelects(group: Element): HTMLSelectElement[] {
  const companions = new Set(getCompoundCompanionSelects(group));
  return nativePlainSelects(group).filter((select) => !companions.has(select));
}

export function controlType(group: Element): FieldControl | null {
  if (group.querySelector('input[type="file"]')) return "file";
  if (group.querySelector('[data-testid="m-multi-select-trigger"]')) return "menu-multi";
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

function formFieldGroupElements(form: HTMLFormElement): HTMLElement[] {
  if (isShadowManatalForm(form)) {
    return Array.from(form.querySelectorAll<HTMLElement>(":scope > div"));
  }
  const classic = Array.from(form.querySelectorAll<HTMLElement>(".form-group"));
  if (classic.length > 0) return classic;
  return Array.from(form.querySelectorAll<HTMLElement>(":scope > div"));
}

function isTermsOnlyGroup(group: Element): boolean {
  const hasTerms =
    group.querySelector('input[name="terms_and_condition"]') != null ||
    group.querySelector('button[role="checkbox"][data-testid="m-checkbox"]') != null;
  if (!hasTerms) return false;
  return (
    !primaryTextInput(group) &&
    !questionCheckbox(group) &&
    !isRadioGroup(group) &&
    !isCheckboxGroup(group) &&
    group.querySelector('input[type="file"]') == null
  );
}

export function fieldGroups(form: HTMLFormElement): Element[] {
  return formFieldGroupElements(form).filter((group) => {
    if (
      !group.querySelector(
        "input, select, textarea, button[role='checkbox'], button[data-testid='m-multi-select-trigger']"
      )
    ) {
      return false;
    }
    if (isTermsOnlyGroup(group)) return false;

    const label = normalizedLabel(group);
    if (label.length === 0) return false;

    // Exact label "Resume" is required even when the label has no asterisk.
    if (isProfileFieldLabel(label) && controlType(group) === "file") return true;

    return isRequiredGroup(group);
  });
}

export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  el.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
}

function normalizeChoice(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Radix combobox sitting immediately before its visually hidden `<select>`. */
function comboboxForSelect(select: HTMLSelectElement): HTMLButtonElement | null {
  const prev = select.previousElementSibling;
  if (prev instanceof HTMLButtonElement && prev.getAttribute("role") === "combobox") return prev;
  const parent = select.parentElement;
  const btn = parent?.querySelector<HTMLButtonElement>('button[role="combobox"]');
  if (btn && btn.parentElement === parent) return btn;
  return null;
}

/** Visible combobox text. "-" is the empty placeholder on Manatal selects. */
function comboboxHasValue(combo: HTMLElement): boolean {
  const text = (combo.textContent ?? "").replace(/\s+/g, " ").trim();
  if (!text) return false;
  if (text === "-" || text === "—" || text === "–") return false;
  if (/^(select|choose)\b/i.test(text)) return false;
  return true;
}

/**
 * Currency options render as `USDUS Dollar` (code glued to the name).
 * Keep frequency labels like `Monthly` (value `month`) intact.
 */
function optionDisplayLabel(option: HTMLOptionElement): string {
  const value = option.value.trim();
  const text = (option.textContent ?? "").replace(/\s+/g, " ").trim();
  if (/^[A-Z]{3}$/.test(value) && text.startsWith(value) && text.length > value.length) {
    const rest = text.slice(value.length).trim();
    if (rest) return rest;
  }
  return text || value;
}

function choiceMatch(candidate: string, wanted: string): boolean {
  const c = normalizeChoice(candidate);
  const w = normalizeChoice(wanted);
  if (!c || !w) return false;
  if (c === w) return true;
  if (c.length >= 3 && w.length >= 3 && (c.includes(w) || w.includes(c))) return true;
  return false;
}

function optionMatchesChoice(option: HTMLOptionElement, wanted: string): boolean {
  return (
    choiceMatch(option.value, wanted) ||
    choiceMatch(option.textContent ?? "", wanted) ||
    choiceMatch(optionDisplayLabel(option), wanted)
  );
}

function popupHosts(): ParentNode[] {
  const hosts: ParentNode[] = [document];
  const shadow = document.querySelector("#application-root")?.shadowRoot;
  if (shadow) hosts.push(shadow);
  return hosts;
}

function openPopupContainers(): HTMLElement[] {
  const sel = '[role="listbox"], [role="menu"], [data-radix-popper-content-wrapper]';
  const found: HTMLElement[] = [];
  for (const host of popupHosts()) {
    found.push(...Array.from(host.querySelectorAll<HTMLElement>(sel)).filter((el) => isDisplayed(el)));
  }
  return found;
}

function openListOptions(): HTMLElement[] {
  const sel =
    '[role="option"], [role="menuitemcheckbox"], [role="menuitem"], [role="menuitemradio"], [data-radix-collection-item]';
  const visible = (el: HTMLElement) =>
    isDisplayed(el) && (el.textContent ?? "").replace(/\s+/g, " ").trim().length > 0;

  const fromPopups: HTMLElement[] = [];
  for (const popup of openPopupContainers()) {
    fromPopups.push(...Array.from(popup.querySelectorAll<HTMLElement>(sel)).filter(visible));
  }
  if (fromPopups.length > 0) return fromPopups;

  const anywhere: HTMLElement[] = [];
  for (const host of popupHosts()) {
    anywhere.push(...Array.from(host.querySelectorAll<HTMLElement>(sel)).filter(visible));
  }
  return anywhere;
}

function dispatchPointerClick(el: HTMLElement): void {
  const opts: MouseEventInit = { bubbles: true, composed: true, cancelable: true };
  el.dispatchEvent(new PointerEvent("pointerdown", opts));
  el.dispatchEvent(new MouseEvent("mousedown", opts));
  el.dispatchEvent(new PointerEvent("pointerup", opts));
  el.dispatchEvent(new MouseEvent("mouseup", opts));
  el.click();
}

async function closePopup(trigger: HTMLElement): Promise<void> {
  if (trigger.getAttribute("aria-expanded") !== "true") return;
  trigger.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      code: "Escape",
      keyCode: 27,
      bubbles: true,
      composed: true,
    })
  );
  await sleep(80);
  if (trigger.getAttribute("aria-expanded") === "true") {
    dispatchPointerClick(trigger);
    await sleep(80);
  }
}

function popupSearchInput(): HTMLInputElement | null {
  for (const popup of openPopupContainers()) {
    const input = Array.from(popup.querySelectorAll<HTMLInputElement>("input")).find(
      (el) => el.type !== "checkbox" && el.type !== "hidden" && el.type !== "radio" && !el.readOnly
    );
    if (input) return input;
  }
  return null;
}

async function waitForListOptions(): Promise<HTMLElement[]> {
  const deadline = Date.now() + 3000;
  let options: HTMLElement[] = [];
  while (Date.now() < deadline) {
    options = openListOptions();
    if (options.length > 0) return options;
    await sleep(100);
  }
  return options;
}

function optionIsChosen(el: HTMLElement): boolean {
  if (el.getAttribute("aria-selected") === "true") return true;
  if (el.getAttribute("aria-checked") === "true") return true;
  if (el.getAttribute("data-state") === "checked") return true;
  const input = el.querySelector<HTMLInputElement>('input[type="checkbox"]');
  return input?.checked === true;
}

function findListedOption(options: HTMLElement[], wanted: string): HTMLElement | null {
  const textOf = (el: HTMLElement) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
  return (
    options.find((el) => choiceMatch(textOf(el), wanted)) ??
    options.find((el) => choiceMatch(el.getAttribute("data-value") ?? "", wanted)) ??
    null
  );
}

async function chooseComboboxOption(
  combo: HTMLButtonElement,
  select: HTMLSelectElement,
  value: string
): Promise<boolean> {
  if (comboboxHasValue(combo)) return true;
  if (!value.trim()) return false;

  if (combo.getAttribute("aria-expanded") !== "true") {
    dispatchPointerClick(combo);
    await sleep(200);
  }

  let options = await waitForListOptions();
  let match = findListedOption(options, value);
  if (!match) {
    const search = popupSearchInput();
    if (search) {
      search.focus();
      setNativeValue(search, value.trim());
      await sleep(250);
      options = await waitForListOptions();
      match = findListedOption(options, value);
    }
  }

  if (!match) {
    const nativeOptions = selectableOptions(select);
    const index = nativeOptions.findIndex((option) => optionMatchesChoice(option, value));
    if (index >= 0 && options[index]) match = options[index] ?? null;
  }

  if (!match) {
    await closePopup(combo);
    return false;
  }

  if (!optionIsChosen(match)) dispatchPointerClick(match);
  await sleep(200);
  return comboboxHasValue(combo);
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
      .map((option) => optionDisplayLabel(option))
      .filter(Boolean);
  }

  const select = plainSelects(group)[0];
  if (!select) return [];
  return selectableOptions(select)
    .map((option) => optionDisplayLabel(option))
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

export async function fillSelect(group: Element, value: string): Promise<boolean> {
  const select = plainSelects(group)[0];
  if (!select) return false;

  const combo = comboboxForSelect(select);
  if (combo) {
    if (comboboxHasValue(combo)) return true;
    return chooseComboboxOption(combo, select, value);
  }

  if (selectHasValue(select)) return true;

  const wanted = normalizeChoice(value);
  const options = selectableOptions(select);
  const match =
    options.find((option) => optionMatchesChoice(option, wanted)) ??
    options[0];

  if (!match) return false;
  select.value = match.value;
  select.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  select.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  return selectHasValue(select);
}

function selectHasValue(select: HTMLSelectElement): boolean {
  const selected = select.selectedOptions[0];
  if (!selected) return false;
  return !isPlaceholderSelectOption(selected);
}

export function extractSelectElementOptions(select: HTMLSelectElement): string[] {
  return selectableOptions(select)
    .map((option) => optionDisplayLabel(option))
    .filter(Boolean);
}

export function selectElementHasValue(select: HTMLSelectElement): boolean {
  const combo = comboboxForSelect(select);
  if (combo) return comboboxHasValue(combo);

  const group = select.closest(".form-group");
  const isCompanion =
    group != null && getCompoundCompanionSelects(group).some((s) => s === select);
  // Companion selects often pre-select the first option — only count after Q&A fill.
  if (isCompanion) {
    return select.getAttribute("data-bot-filled") === "1" && selectHasValue(select);
  }
  return selectHasValue(select);
}

export async function fillSelectElement(select: HTMLSelectElement, value: string): Promise<boolean> {
  const combo = comboboxForSelect(select);
  if (combo) {
    if (comboboxHasValue(combo)) return true;
    const ok = await chooseComboboxOption(combo, select, value);
    if (!ok) return false;
    select.setAttribute("data-bot-filled", "1");
    return true;
  }

  const wanted = normalizeChoice(value);
  if (!wanted) return false;

  const options = selectableOptions(select);
  const match = options.find((option) => optionMatchesChoice(option, value));

  if (!match) return false;
  select.value = match.value;
  select.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  select.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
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
  if (text.length > 0 && !/^choose file$/i.test(text)) return true;

  const display =
    group.querySelector<HTMLInputElement>('[data-testid="m-attachment-input"] input') ??
    group.querySelector<HTMLInputElement>('input[readonly][placeholder*="attachment" i]');
  return Boolean(display && (display.value ?? "").trim().length > 0);
}

function fileInputIn(root: ParentNode): HTMLInputElement | null {
  return (
    root.querySelector<HTMLInputElement>('input[data-testid="m-attachment-file-input"]') ??
    root.querySelector<HTMLInputElement>('input[type="file"]')
  );
}

export function attachResumeFile(
  dataBase64: string,
  filename: string,
  group?: Element
): boolean {
  const root: ParentNode | null = group ?? getForm();
  if (!root) return false;

  const input = fileInputIn(root);
  if (!(input instanceof HTMLInputElement)) return false;

  try {
    const bytes = Uint8Array.from(atob(dataBase64), (c) => c.charCodeAt(0));
    const file = new File([bytes], filename || "resume.pdf", { type: "application/pdf" });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));

    const label = input.closest(".custom-file")?.querySelector(".custom-file-label");
    if (label) label.textContent = filename || "resume.pdf";
    return true;
  } catch {
    return false;
  }
}

function termsToggle(): HTMLElement | null {
  const form = getForm();
  if (!form) return null;
  return (
    form.querySelector<HTMLElement>('button[role="checkbox"][data-testid="m-checkbox"]') ??
    form.querySelector<HTMLElement>('input[type="checkbox"][name="terms_and_condition"]')
  );
}

export function termsCheckbox(): HTMLInputElement | null {
  const form = getForm();
  if (!form) return null;
  const classic = form.querySelector<HTMLInputElement>(
    'input[type="checkbox"][name="terms_and_condition"]'
  );
  if (classic) return classic;
  const btn = form.querySelector<HTMLElement>('button[role="checkbox"][data-testid="m-checkbox"]');
  return btn?.parentElement?.querySelector<HTMLInputElement>('input[type="checkbox"]') ?? null;
}

export function termsAccepted(): boolean {
  const form = getForm();
  if (!form) return true;

  const btn = form.querySelector<HTMLElement>('button[role="checkbox"][data-testid="m-checkbox"]');
  if (btn) {
    return (
      btn.getAttribute("aria-checked") === "true" || btn.getAttribute("data-state") === "checked"
    );
  }

  const checkbox = termsCheckbox();
  if (!checkbox) return true;
  return checkbox.checked;
}

export function acceptTermsIfPresent(): void {
  if (termsAccepted()) return;
  const toggle = termsToggle();
  if (toggle) toggle.click();
}

function menuMultiTrigger(group: Element): HTMLButtonElement | null {
  return group.querySelector<HTMLButtonElement>('[data-testid="m-multi-select-trigger"]');
}

function menuMultiHasValue(group: Element): boolean {
  const trigger = menuMultiTrigger(group);
  if (!trigger) return false;
  if (trigger.querySelector('[data-testid*="chip"], [data-testid*="tag"], [data-testid*="badge"]')) {
    return true;
  }
  const text = (trigger.textContent ?? "").replace(/\s+/g, " ").trim();
  if (!text || text === "-" || /^(select|choose)\b/i.test(text)) return false;
  const placeholder = trigger.querySelector('[data-testid="m-multi-select-placeholder"]');
  if (placeholder && !(placeholder.textContent ?? "").trim() && text === (placeholder.textContent ?? "").trim()) {
    return false;
  }
  return true;
}

function nationalityAliases(choice: string): string[] {
  const trimmed = choice.trim();
  if (/^united states( of america)?$/i.test(trimmed) || /^u\.?s\.?a?\.?$/i.test(trimmed)) {
    return ["United States", "United States of America", "USA", "U.S.A.", "American"];
  }
  return [trimmed];
}

export async function extractMenuMultiOptions(group: Element): Promise<string[]> {
  const trigger = menuMultiTrigger(group);
  if (!trigger) return [];
  if (trigger.getAttribute("aria-expanded") !== "true") {
    dispatchPointerClick(trigger);
    await sleep(200);
  }
  try {
    const options = await waitForListOptions();
    return options
      .map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim())
      .filter(Boolean);
  } finally {
    await closePopup(trigger);
  }
}

export async function fillMenuMulti(group: Element, value: string | string[]): Promise<boolean> {
  if (menuMultiHasValue(group)) return true;
  const trigger = menuMultiTrigger(group);
  if (!trigger) return false;

  const wanted = (Array.isArray(value) ? value : [value])
    .flatMap((entry) => String(entry).split(","))
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (wanted.length === 0) return false;

  if (trigger.getAttribute("aria-expanded") !== "true") {
    dispatchPointerClick(trigger);
    await sleep(200);
  }

  try {
    for (const choice of wanted) {
      const aliases = nationalityAliases(choice);
      let match: HTMLElement | null = null;
      for (const alias of aliases) {
        let options = await waitForListOptions();
        match = findListedOption(options, alias);
        if (match) break;
        const search = popupSearchInput();
        if (!search) continue;
        search.focus();
        setNativeValue(search, alias);
        await sleep(250);
        options = await waitForListOptions();
        match = findListedOption(options, alias);
        if (match) break;
      }
      if (!match) return false;
      if (!optionIsChosen(match)) dispatchPointerClick(match);
      await sleep(150);
    }
  } finally {
    await closePopup(trigger);
  }

  return menuMultiHasValue(group);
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
      if (!select) return false;
      const combo = comboboxForSelect(select);
      if (combo) return comboboxHasValue(combo);
      return selectHasValue(select);
    }
    case "select2":
    case "select2-multi":
      return select2HasValue(group);
    case "menu-multi":
      return menuMultiHasValue(group);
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
  return isProfileFieldLabel(normalizedLabel(group));
}

export function profileValueForGroup(
  group: Element,
  profile: BotProfileDetail
): string {
  const label = normalizedLabel(group);
  // Classic Manatal reuses the exact label "Address" for postal/zip when type=number.
  if (normalizeLabelKey(label) === "address" && controlType(group) === "number") {
    return profile.zipCode?.trim() ?? "";
  }

  return profileValueForLabel(label, profile);
}

function controlIsDisabled(el: HTMLElement): boolean {
  if (el instanceof HTMLButtonElement || el instanceof HTMLInputElement) {
    if (el.disabled) return true;
  }
  if (el.getAttribute("disabled") != null) return true;
  if (el.getAttribute("aria-disabled") === "true") return true;
  return false;
}

export function submitButton(): HTMLElement | null {
  const form = getForm();
  const classic =
    form?.querySelector<HTMLElement>("#submit-id-submit") ??
    document.querySelector<HTMLElement>("#submit-id-submit");
  if (classic) return classic;
  if (!form) return null;

  const buttons = Array.from(
    form.querySelectorAll<HTMLButtonElement>('button[data-testid="mnkt-button"]')
  );
  return (
    buttons.find((button) => button.getAttribute("data-type") === "primary") ??
    buttons.find((button) =>
      /^apply now$/i.test((button.textContent ?? "").replace(/\s+/g, " ").trim())
    ) ??
    Array.from(form.querySelectorAll("button")).find((button) =>
      /^apply now$/i.test((button.textContent ?? "").replace(/\s+/g, " ").trim())
    ) ??
    null
  );
}

export function hasSubmitButton(): boolean {
  return submitButton() != null;
}

export function submitButtonReady(): boolean {
  const btn = submitButton();
  if (!btn) return false;
  return !controlIsDisabled(btn);
}

export function clickSubmit(): boolean {
  const btn = submitButton();
  if (!btn || controlIsDisabled(btn)) return false;
  btn.click();
  return true;
}
