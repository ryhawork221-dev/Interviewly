// ADP Workforce Now recruitment DOM helpers.

import { ADP_WIZARD_STEPS } from "./scenes/constants";

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

type InputWithTracker = HTMLInputElement & {
  _valueTracker?: { setValue(value: string): void };
};

function syncReactInputTracker(input: HTMLInputElement | HTMLTextAreaElement): void {
  const tracker = (input as InputWithTracker)._valueTracker;
  if (tracker) tracker.setValue(input.value);
}

function callInputValueSetter(
  input: HTMLInputElement | HTMLTextAreaElement,
  value: string,
): void {
  const proto =
    input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const protoSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  const ownSetter = Object.getOwnPropertyDescriptor(input, "value")?.set;
  if (ownSetter && ownSetter !== protoSetter) {
    ownSetter.call(input, value);
  } else if (protoSetter) {
    protoSetter.call(input, value);
  } else {
    input.value = value;
  }
}

function commitReactInputValue(
  input: HTMLInputElement | HTMLTextAreaElement,
  value: string,
): void {
  syncReactInputTracker(input);
  callInputValueSetter(input, value);
}

export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  commitReactInputValue(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

const TYPE_CHAR_DELAY_MS = 45;
const TYPE_CLEAR_DELAY_MS = 80;

export function dispatchInputEvents(el: HTMLElement): void {
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

export async function typeTextIncrementally(
  input: HTMLInputElement,
  text: string,
): Promise<void> {
  input.click();
  input.focus();
  input.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));

  let built = "";
  commitReactInputValue(input, "");
  input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
  await sleep(TYPE_CLEAR_DELAY_MS);

  for (const char of text) {
    built += char;
    commitReactInputValue(input, built);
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
    await sleep(TYPE_CHAR_DELAY_MS);
  }

  input.dispatchEvent(new Event("change", { bubbles: true }));
  input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  input.blur();
}

export function clearAndTypeInput(id: string, value: string): boolean {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return false;
  setNativeValue(el, "");
  setNativeValue(el, value);
  return (el.value ?? "").trim().length > 0;
}

export function inputHasValue(id: string): boolean {
  const el = document.getElementById(id);
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    return (el.value ?? "").trim().length > 0;
  }
  return false;
}

export function matchesAdpRecruitmentUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (!/workforcenow\.adp\.com$/i.test(parsed.hostname)) return false;
    return /\/mascsr\/(default|applicant)\/mdf\/recruitment/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

export function urlMissingJobParams(): boolean {
  try {
    const params = new URL(location.href).searchParams;
    const cid = params.get("cid")?.trim();
    const jobId = params.get("jobId")?.trim();
    return !cid || !jobId;
  } catch {
    return true;
  }
}

export function hasClosedAlert(): boolean {
  return Boolean(document.querySelector("sdf-alert[status='warning']:not([hidden]), sdf-alert[status='error']:not([hidden])"));
}

export function hasApplyButton(): boolean {
  return document.getElementById("recruitment_jobDescription_apply") != null;
}

export function hasCompleteApplicationButton(): boolean {
  return document.getElementById("recruitment_jobDescription_complete") != null;
}

export function completeApplicationButtonEnabled(): boolean {
  const btn = document.getElementById("recruitment_jobDescription_complete");
  if (!(btn instanceof HTMLButtonElement)) return false;
  if (btn.disabled) return false;
  return btn.getAttribute("aria-disabled") !== "true";
}

export function clickCompleteApplicationButton(): boolean {
  const btn = document.getElementById("recruitment_jobDescription_complete");
  if (!(btn instanceof HTMLButtonElement)) return false;
  if (!completeApplicationButtonEnabled()) return false;
  btn.click();
  return true;
}

export function clickApplyButton(): boolean {
  const btn = document.getElementById("recruitment_jobDescription_apply");
  if (!btn) return false;
  btn.click();
  return true;
}

export function hasPrivacyDialog(): boolean {
  return document.getElementById("jdv_privacy_dailog") != null;
}

export function clickPrivacyConsent(): boolean {
  const pane = document.getElementById("jdv_privacy_dailog");
  if (!pane) return false;
  const btn = pane.querySelector<HTMLElement>(
    'sdf-button[aria-label="Consent & Continue"]'
  );
  if (!btn) return false;
  btn.click();
  return true;
}

export function hasLoginForm(): boolean {
  return (
    document.getElementById("guestFirstName") != null &&
    document.querySelector(".login-form-container") != null &&
    document.querySelector("#login-view-busy-ind") == null
  );
}

export function loginFormValid(): boolean {
  return (
    inputHasValue("guestFirstName") &&
    inputHasValue("guestLastName") &&
    inputHasValue("guestEmail") &&
    phoneInputHasValue("login_view_phone")
  );
}

function phoneInputHasValue(id: string): boolean {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLInputElement)) return false;
  const digits = el.value.replace(/\D/g, "");
  return digits.length >= 10;
}

export function clickLoginContinue(): boolean {
  const btn = document.getElementById("recruitment_login_recaptcha");
  if (!btn) return false;
  btn.click();
  return true;
}

export function hasChoose2faDialog(): boolean {
  return document.getElementById("login_view_identifier_dialog") != null;
}

function email2faRadioButton(): HTMLElement | null {
  const host = document.getElementById("emailIdentifierId");
  return host?.shadowRoot?.querySelector<HTMLElement>("sdf-radio-button") ?? null;
}

export function selectEmail2fa(): boolean {
  const inner = email2faRadioButton();
  if (!inner) return false;
  if (inner.getAttribute("aria-checked") === "true") return true;
  inner.click();
  return email2faSelected();
}

export function email2faSelected(): boolean {
  const inner = email2faRadioButton();
  return inner?.getAttribute("aria-checked") === "true";
}

export function click2faSend(): boolean {
  const btn = document.getElementById("recruitment_login_guestLogin");
  if (!btn) return false;
  btn.click();
  return true;
}

export function hasVerifyOtpDialog(): boolean {
  return document.getElementById("login_view_show_opt_dialog") != null;
}

export function fillOtpCode(code: string): boolean {
  const input = document.getElementById("oneTimePassWord");
  if (!(input instanceof HTMLInputElement)) return false;
  setNativeValue(input, code);
  return input.value === code;
}

export function otpValid(): boolean {
  const input = document.getElementById("oneTimePassWord");
  if (!(input instanceof HTMLInputElement)) return false;
  return /^\d{6}$/.test(input.value.trim());
}

export function verifyOtpButtonEnabled(): boolean {
  const btn = document.getElementById("recruitment_login_verifyOTP");
  if (!(btn instanceof HTMLButtonElement)) return false;
  return !btn.disabled && btn.getAttribute("aria-disabled") !== "true";
}

export function clickVerifyOtp(): boolean {
  const btn = document.getElementById("recruitment_login_verifyOTP");
  if (!(btn instanceof HTMLButtonElement) || btn.disabled) return false;
  btn.click();
  return true;
}

export function hasApplyWizard(): boolean {
  return document.getElementById("jobApplicationSubmit") != null;
}

export function getActiveWizardStep(): string | null {
  const current = document.querySelector(
    ".mdf-segmented-wizard-header-current-item .mdf-segmented-wizard-header-item-text"
  );
  const text = (current?.textContent ?? "").trim();
  return text || null;
}

export function isWizardStep(stepName: string): boolean {
  const active = getActiveWizardStep();
  return normalizeText(active ?? "") === normalizeText(stepName);
}

export {
  ADP_WIZARD_STEPS,
};

export function clickWizardNext(): boolean {
  const nextBtn = document.getElementById("ja_sv_cw_next_footer_btn");
  if (nextBtn instanceof HTMLButtonElement) {
    nextBtn.click();
    return true;
  }
  const submitBtn = document.getElementById("submitApplication");
  if (submitBtn instanceof HTMLButtonElement) {
    submitBtn.click();
    return true;
  }
  return false;
}

// --- React-select (MDFSelectBox) and VDL dropdown ---------------------------

type AdpSelectKind = "mdf" | "vdl" | "wfn";

const EMPTY_SELECT_LABEL =
  /^(choose an option|select currency type|select one\.{0,3}|--\s*select one\s*--)$/i;

function adpSelectKind(id: string): AdpSelectKind | null {
  const el = document.getElementById(id);
  if (!el) return null;
  if (el instanceof HTMLInputElement) return "mdf";
  if (el.getAttribute("role") === "combobox" && el.querySelector(".vdl-dropdown-list")) return "vdl";
  if (el.tagName.toLowerCase() === "wfn-dropdown-list") return "wfn";
  return null;
}

function mdfSelectInput(id: string): HTMLInputElement | null {
  const el = document.getElementById(id);
  return el instanceof HTMLInputElement ? el : null;
}

function vdlDropdownCombobox(id: string): HTMLElement | null {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLElement)) return null;
  if (el.getAttribute("role") !== "combobox") return null;
  if (!el.querySelector(".vdl-dropdown-list")) return null;
  return el;
}

function mdfSelectedLabel(inputId: string): string {
  const input = mdfSelectInput(inputId);
  if (!input) return "";
  const container = input.closest(".css-b62m3t-container, .vsid-item");
  const single = container?.querySelector(".MDFSelectBox__single-value");
  if (single) return (single.textContent ?? "").trim();
  const multi = container?.querySelectorAll(".MDFSelectBox__multi-value__label");
  if (multi && multi.length > 0) {
    return Array.from(multi)
      .map((el) => (el.textContent ?? "").trim())
      .filter(Boolean)
      .join(", ");
  }
  return "";
}

function vdlDropdownSelectedLabel(inputId: string): string {
  const combobox = vdlDropdownCombobox(inputId);
  if (!combobox) return "";
  const value = combobox.querySelector(".vdl-dropdown-list__input");
  return (value?.textContent ?? "").replace(/\s+/g, " ").trim();
}

function adpSelectSelectedLabel(inputId: string): string {
  const kind = adpSelectKind(inputId);
  if (kind === "vdl") return vdlDropdownSelectedLabel(inputId);
  if (kind === "wfn") return sdfSelectSelectedText(inputId) || wfnDropdownValue(inputId);
  return mdfSelectedLabel(inputId);
}

export function mdfSelectHasValue(inputId: string): boolean {
  const label = adpSelectSelectedLabel(inputId);
  if (!label) return false;
  if (EMPTY_SELECT_LABEL.test(label)) return false;
  return true;
}

function openMdfSelectMenu(input: HTMLInputElement): void {
  input.focus();
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      code: "ArrowDown",
      keyCode: 40,
      which: 40,
      bubbles: true,
      cancelable: true,
    })
  );
}

async function openVdlDropdown(id: string): Promise<boolean> {
  const combobox = vdlDropdownCombobox(id);
  if (!combobox) return false;
  combobox.focus();
  combobox.click();
  combobox.querySelector<HTMLElement>(".vdl-dropdown-list__picker")?.click();
  combobox.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      code: "ArrowDown",
      keyCode: 40,
      which: 40,
      bubbles: true,
      cancelable: true,
    })
  );
  await sleep(200);
  return combobox.getAttribute("aria-expanded") === "true" || vdlDropdownListbox(id) != null;
}

function vdlDropdownListbox(id: string): HTMLElement | null {
  const combobox = vdlDropdownCombobox(id);
  if (!combobox) return null;
  const listboxId = combobox.getAttribute("aria-controls");
  if (listboxId) {
    const listbox = document.getElementById(listboxId);
    if (listbox) return listbox;
  }
  return document.getElementById(`${id}__listbox`);
}

async function waitForMdfMenu(timeoutMs = 5000): Promise<Element | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const menu = document.querySelector(".MDFSelectBox__menu-portal .MDFSelectBox__menu-list");
    if (menu) return menu;
    await sleep(100);
  }
  return null;
}

async function waitForVdlListbox(id: string, timeoutMs = 5000): Promise<Element | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const listbox = vdlDropdownListbox(id);
    if (listbox?.querySelector('[role="option"]')) return listbox;
    await sleep(100);
  }
  return vdlDropdownListbox(id);
}

function pickMdfOption(menu: Element, matcher: (text: string) => boolean): boolean {
  const options = menu.querySelectorAll<HTMLElement>(".MDFSelectBox__option");
  for (const option of options) {
    const text = (option.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (matcher(text)) {
      option.click();
      return true;
    }
  }
  return false;
}

function pickVdlOption(menu: Element, matcher: (text: string) => boolean): boolean {
  const options = menu.querySelectorAll<HTMLElement>('[role="option"]');
  for (const option of options) {
    const text = (option.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (matcher(text)) {
      option.click();
      return true;
    }
  }
  return false;
}

async function clearMdfSelect(inputId: string): Promise<boolean> {
  if (!mdfSelectHasValue(inputId)) return true;

  const input = mdfSelectInput(inputId);
  if (!input) return false;

  const container = input.closest(".css-b62m3t-container, .vsid-item");
  const clearBtn = container?.querySelector<HTMLElement>(".MDFSelectBox__clear-indicator");
  if (clearBtn) {
    clearBtn.click();
    await sleep(200);
    return !mdfSelectHasValue(inputId);
  }

  openMdfSelectMenu(input);
  await sleep(200);
  const menu = await waitForMdfMenu();
  if (!menu) return false;

  const ok = pickMdfOption(menu, (text) => /^--select one--$/i.test(text));
  await sleep(200);
  return ok || !mdfSelectHasValue(inputId);
}

async function clearVdlDropdown(inputId: string): Promise<boolean> {
  if (!mdfSelectHasValue(inputId)) return true;
  if (!(await openVdlDropdown(inputId))) return false;

  const menu = await waitForVdlListbox(inputId);
  if (!menu) return false;

  const ok = pickVdlOption(menu, (text) => /^--select one--$/i.test(text));
  await sleep(200);
  return ok || !mdfSelectHasValue(inputId);
}

async function clearSelect(inputId: string): Promise<boolean> {
  const kind = adpSelectKind(inputId);
  if (kind === "vdl") return clearVdlDropdown(inputId);
  if (kind === "mdf") return clearMdfSelect(inputId);
  if (kind === "wfn") return clearWfnDropdown(inputId);
  return false;
}

async function fillMdfSelect(
  inputId: string,
  picker: (options: string[]) => string
): Promise<boolean> {
  const input = mdfSelectInput(inputId);
  if (!input) return false;

  openMdfSelectMenu(input);
  await sleep(200);
  const menu = await waitForMdfMenu();
  if (!menu) return false;

  const options = Array.from(menu.querySelectorAll(".MDFSelectBox__option"))
    .map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const choice = picker(options);
  if (!choice) return false;

  const normalized = normalizeText(choice);
  const ok = pickMdfOption(menu, (text) => normalizeText(text) === normalized);
  await sleep(200);
  return ok && mdfSelectHasValue(inputId);
}

async function fillVdlDropdownSelect(
  inputId: string,
  picker: (options: string[]) => string
): Promise<boolean> {
  if (!(await openVdlDropdown(inputId))) return false;

  const menu = await waitForVdlListbox(inputId);
  if (!menu) return false;

  const options = Array.from(menu.querySelectorAll('[role="option"]'))
    .map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const choice = picker(options);
  if (!choice) return false;

  const normalized = normalizeText(choice);
  const ok = pickVdlOption(menu, (text) => normalizeText(text) === normalized);
  await sleep(200);
  return ok && mdfSelectHasValue(inputId);
}

async function clearWfnDropdown(inputId: string): Promise<boolean> {
  if (!mdfSelectHasValue(inputId)) return true;
  const host = wfnDropdownHost(inputId);
  if (!host) return false;
  try {
    (host as HTMLElement & { value?: string }).value = "";
  } catch {
    /* ignore */
  }
  host.setAttribute("value", "");
  host.dispatchEvent(new Event("input", { bubbles: true }));
  host.dispatchEvent(new Event("change", { bubbles: true }));
  await sleep(100);
  return !mdfSelectHasValue(inputId);
}

/** State / territory uses wfn-dropdown-list → sdf-select-simple, options in a portal. */
async function fillWfnDropdownSelect(
  inputId: string,
  picker: (options: string[]) => string
): Promise<boolean> {
  if (!(await openSdfSelect(inputId))) return false;
  clearSdfSelectFilter(inputId);
  await sleep(50);

  const items = await waitForSdfSelectItems(inputId);
  const options = items
    .map((item) => (item.textContent ?? "").replace(/\s+/g, " ").trim())
    .filter((text) => text.length > 0 && !EMPTY_SELECT_LABEL.test(text));
  const choice = picker(options);
  if (!choice) {
    closeSdfSelect(inputId);
    return false;
  }

  const match = findSdfSelectItem(items, choice);
  if (match) {
    clickSdfSelectItem(match);
    await sleep(250);
  }

  if (!sdfSelectHasValue(inputId) && match) {
    const optionValue = (match.getAttribute("value") ?? "").trim();
    if (optionValue) applyWfnDropdownValue(inputId, optionValue);
    await sleep(150);
  }

  const ok = sdfSelectHasValue(inputId) || mdfSelectHasValue(inputId);
  if (ok) closeSdfSelect(inputId);
  return ok;
}

function applyWfnDropdownValue(selectId: string, value: string): void {
  const outer = wfnDropdownHost(selectId);
  const inner = sdfSelectHost(selectId);
  for (const host of [outer, inner]) {
    if (!host) continue;
    try {
      (host as HTMLElement & { value?: string }).value = value;
    } catch {
      /* ignore */
    }
    host.setAttribute("value", value);
    host.dispatchEvent(new Event("input", { bubbles: true }));
    host.dispatchEvent(new Event("change", { bubbles: true }));
    host.dispatchEvent(new CustomEvent("sdfChange", { bubbles: true, detail: { value } }));
  }
}

export async function fillSelect(
  inputId: string,
  picker: (options: string[]) => string,
  options: { force?: boolean } = {}
): Promise<boolean> {
  if (options.force && mdfSelectHasValue(inputId)) {
    await clearSelect(inputId);
  } else if (mdfSelectHasValue(inputId)) {
    return true;
  }

  const kind = adpSelectKind(inputId);
  if (kind === "vdl") return fillVdlDropdownSelect(inputId, picker);
  if (kind === "mdf") return fillMdfSelect(inputId, picker);
  if (kind === "wfn") return fillWfnDropdownSelect(inputId, picker);

  const el = document.getElementById(inputId);
  console.warn("[bot] fillSelect unsupported element", {
    inputId,
    elementExists: el != null,
    tagName: el?.tagName ?? null,
    role: el?.getAttribute("role") ?? null,
  });
  return false;
}

function closeMdfSelectMenu(input: HTMLInputElement): void {
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      code: "Escape",
      keyCode: 27,
      which: 27,
      bubbles: true,
      cancelable: true,
    })
  );
}

/** Open an MDF react-select, read portal options, then close. */
export async function loadMdfSelectOptions(inputId: string): Promise<string[]> {
  const input = mdfSelectInput(inputId);
  if (!input) return [];

  openMdfSelectMenu(input);
  await sleep(200);
  const menu = await waitForMdfMenu();
  if (!menu) return [];

  const options = Array.from(menu.querySelectorAll(".MDFSelectBox__option"))
    .map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  closeMdfSelectMenu(input);
  await sleep(100);
  return Array.from(new Set(options));
}

/** Match en/em dashes so ChatGPT "5-7 years" maps to "5–7 years". */
function normalizeSelectOptionText(value: string): string {
  return normalizeText(value).replace(/[–—−]/g, "-");
}

/** Fill MDF/VDL react-select or sdf-select-simple by exact (dash-normalized) option text. */
export async function fillSelectByValue(inputId: string, value: string): Promise<boolean> {
  const kind = adpSelectKind(inputId);
  if (kind === "mdf" || kind === "vdl") {
    const target = normalizeSelectOptionText(value);
    return fillSelect(inputId, (options) => {
      const exact = options.find((o) => normalizeSelectOptionText(o) === target);
      if (exact) return exact;
      return (
        options.find(
          (o) =>
            normalizeSelectOptionText(o).includes(target) ||
            target.includes(normalizeSelectOptionText(o))
        ) ?? ""
      );
    });
  }
  return fillSdfSelectByValue(inputId, value);
}

export function pickUnitedStates(options: string[]): string {
  const exact = options.find((o) => /united states$/i.test(o.trim()));
  if (exact) return exact;
  return options.find((o) => /united states/i.test(o)) ?? options[1] ?? "";
}

/** Prefer USD for ADP currency MDF selects; fall back to the first option. */
export function pickUnitedStatesDollar(options: string[]): string {
  const usd = options.find((o) => /united states dollar/i.test(o));
  if (usd) return usd;
  const short = options.find((o) => /\bUSD\b/i.test(o) || /US Dollar/i.test(o));
  if (short) return short;
  return options[0] ?? "";
}

/** Match "Texas" or "TX" to ADP options like "TX - Texas". */
export function pickProfileState(options: string[], state: string): string {
  const target = state.trim().toLowerCase();
  if (!target) return "";

  const exact = options.find((o) => o.trim().toLowerCase() === target);
  if (exact) return exact;

  const dashed = options.find((o) => {
    const parts = o.split(/\s[-–—]\s/).map((part) => part.trim().toLowerCase());
    if (parts.length !== 2) return false;
    const [code, name] = parts;
    return code === target || name === target;
  });
  if (dashed) return dashed;

  const wordStart = options.find((o) => {
    const ol = o.trim().toLowerCase();
    return ol.startsWith(`${target} `) || ol.startsWith(`${target}(`);
  });
  return wordStart ?? "";
}

export function pickMaleGender(options: string[]): string {
  const found = options.find((o) => /^(male|man)$/i.test(o.trim()));
  if (found) return found;
  return options.find((o) => /\bmale\b/i.test(o)) ?? options[0] ?? "";
}

export function pickNotHispanicEthnicity(options: string[]): string {
  const found = options.find((o) => /not hispanic or latino/i.test(o));
  return found ?? options[0] ?? "";
}

// --- sdf-select-simple ------------------------------------------------------

function wfnDropdownHost(selectId: string): HTMLElement | null {
  const el = document.getElementById(selectId);
  if (!(el instanceof HTMLElement)) return null;
  if (el.tagName.toLowerCase() !== "wfn-dropdown-list") return null;
  return el;
}

function wfnDropdownValue(selectId: string): string {
  const host = wfnDropdownHost(selectId);
  if (!host) return "";
  const prop = (host as HTMLElement & { value?: unknown }).value;
  const fromProp = typeof prop === "string" ? prop.trim() : "";
  return fromProp || (host.getAttribute("value") ?? "").trim();
}

/** sdf-select-simple, or the one nested in a wfn-dropdown-list shadow root. */
function sdfSelectHost(selectId: string): (HTMLElement & { value?: string }) | null {
  const el = document.getElementById(selectId);
  if (!(el instanceof HTMLElement)) return null;
  if (el.tagName.toLowerCase() === "wfn-dropdown-list") {
    const inner =
      el.shadowRoot?.querySelector("sdf-select-simple") ?? el.querySelector("sdf-select-simple");
    if (inner instanceof HTMLElement) return inner as HTMLElement & { value?: string };
  }
  return el as HTMLElement & { value?: string };
}

function sdfSelectRoot(selectId: string): ParentNode | null {
  const host = sdfSelectHost(selectId);
  if (!host) return null;
  return host.shadowRoot ?? host;
}

function sdfSelectSelectedText(selectId: string): string {
  const root = sdfSelectRoot(selectId);
  if (!root) return "";
  const trigger = root.querySelector(".trigger-button");
  const selected = trigger?.querySelector("#selected-label, .selected-label");
  if (selected) {
    const text = (selected.textContent ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
    if (text && !EMPTY_SELECT_LABEL.test(text)) return text;
  }
  const placeholder = trigger?.querySelector("#select-placeholder");
  const text = (placeholder?.textContent ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  if (text && !EMPTY_SELECT_LABEL.test(text)) return text;
  return "";
}

export function sdfSelectHasValue(selectId: string): boolean {
  const text = sdfSelectSelectedText(selectId);
  if (text.length > 0 && !EMPTY_SELECT_LABEL.test(text)) return true;
  return wfnDropdownValue(selectId).length > 0;
}

function sdfSelectIsOpen(selectId: string): boolean {
  const host = sdfSelectHost(selectId);
  if (!host) return false;
  if (host.classList.contains("open")) return true;
  const root = sdfSelectRoot(selectId);
  const trigger = root?.querySelector(".trigger-button");
  return trigger?.getAttribute("aria-expanded") === "true";
}

async function openSdfSelect(selectId: string): Promise<boolean> {
  const root = sdfSelectRoot(selectId);
  if (!root) return false;
  const trigger = root.querySelector<HTMLElement>(".trigger-button");
  if (!trigger) return false;
  if (!sdfSelectIsOpen(selectId)) {
    trigger.click();
    await sleep(200);
  }
  if (!sdfSelectIsOpen(selectId)) {
    trigger.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        code: "ArrowDown",
        keyCode: 40,
        which: 40,
        bubbles: true,
        cancelable: true,
      })
    );
    await sleep(200);
  }
  return sdfSelectIsOpen(selectId) || (await waitForSdfSelectItems(selectId, 1500)).length > 0;
}

function sdfSelectItems(selectId: string): HTMLElement[] {
  // Prefer the active portal pane (filterable selects use portal-enabled).
  const portals = Array.from(document.querySelectorAll("sdf-floating-pane-portal"));
  for (const portal of portals) {
    const pane = portal.querySelector("sdf-floating-pane:not(.floating-pane-hidden)");
    const items = Array.from(
      (pane ?? portal).querySelectorAll<HTMLElement>("sdf-select-item")
    );
    if (items.length > 0) return items;
  }

  const root = sdfSelectRoot(selectId);
  if (!root) return [];
  const localPane = root.querySelector("sdf-floating-pane:not(.floating-pane-hidden)");
  if (localPane) {
    const items = Array.from(localPane.querySelectorAll<HTMLElement>("sdf-select-item"));
    if (items.length > 0) return items;
  }
  return Array.from(root.querySelectorAll<HTMLElement>("sdf-select-item"));
}

async function waitForSdfSelectItems(selectId: string, timeoutMs = 5000): Promise<HTMLElement[]> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const items = sdfSelectItems(selectId);
    if (items.length > 0) return items;
    await sleep(100);
  }
  return sdfSelectItems(selectId);
}

function closeSdfSelect(selectId: string): void {
  const root = sdfSelectRoot(selectId);
  const trigger = root?.querySelector<HTMLElement>(".trigger-button");
  trigger?.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      code: "Escape",
      keyCode: 27,
      which: 27,
      bubbles: true,
      cancelable: true,
    })
  );
}

function clearSdfSelectFilter(selectId: string): void {
  const filter =
    document.querySelector<HTMLInputElement>(
      "sdf-floating-pane-portal input.filter, sdf-floating-pane-portal input[part='filter-input']"
    ) ??
    sdfSelectRoot(selectId)?.querySelector<HTMLInputElement>("input.filter, input[part='filter-input']");
  if (!filter || !filter.value) return;
  filter.focus();
  filter.value = "";
  filter.dispatchEvent(new Event("input", { bubbles: true }));
  filter.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Reset desynced sdf-select (value attr set but label empty / "undefined selected"). */
async function resetSdfSelectValue(selectId: string): Promise<void> {
  const host = sdfSelectHost(selectId);
  if (!host) return;
  if (sdfSelectHasValue(selectId)) return;

  const attr = (host.getAttribute("value") ?? "").trim();
  const prop = typeof host.value === "string" ? host.value.trim() : "";
  if (!attr && !prop) return;

  try {
    host.value = "";
  } catch {
    /* ignore */
  }
  host.removeAttribute("value");
  host.dispatchEvent(new Event("input", { bubbles: true }));
  host.dispatchEvent(new Event("change", { bubbles: true }));
  await sleep(100);
}

function clickSdfSelectItem(el: HTMLElement): void {
  const inner = el.shadowRoot?.querySelector<HTMLElement>("#content");
  const target = inner ?? el;
  target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, composed: true }));
  target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, composed: true }));
  target.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, composed: true }));
  target.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, composed: true }));
  target.click();
  if (target !== el) el.click();
}

function findSdfSelectItem(items: HTMLElement[], value: string): HTMLElement | null {
  const target = normalizeSelectOptionText(value);
  if (!target) return null;

  const scored = items.map((el) => {
    const optionValue = normalizeSelectOptionText(el.getAttribute("value") ?? "");
    const optionText = normalizeSelectOptionText(el.textContent ?? "");
    let score = 0;
    if (optionValue === target || optionText === target) score = 3;
    else if (optionValue.includes(target) || optionText.includes(target)) score = 2;
    else if (target.includes(optionValue) || target.includes(optionText)) score = 1;
    return { el, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.score > 0 ? scored[0].el : null;
}

/** Fallback when option click does not update the visible label. */
function applySdfSelectValue(selectId: string, value: string): boolean {
  const host = sdfSelectHost(selectId);
  if (!host) return false;
  try {
    host.value = value;
  } catch {
    /* ignore */
  }
  host.setAttribute("value", value);
  host.dispatchEvent(new Event("input", { bubbles: true }));
  host.dispatchEvent(new Event("change", { bubbles: true }));
  host.dispatchEvent(new CustomEvent("sdfChange", { bubbles: true, detail: { value } }));
  return sdfSelectHasValue(selectId);
}

export async function loadSdfSelectOptions(selectId: string): Promise<string[]> {
  if (!(await openSdfSelect(selectId))) return [];
  clearSdfSelectFilter(selectId);
  await sleep(50);
  const items = await waitForSdfSelectItems(selectId);
  const options = items
    .map((item) => (item.getAttribute("value") || item.textContent || "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  closeSdfSelect(selectId);
  await sleep(100);
  return Array.from(new Set(options));
}

export async function fillSdfSelectByValue(selectId: string, value: string): Promise<boolean> {
  if (sdfSelectHasValue(selectId)) return true;

  // value attr can be set while label is empty ("undefined selected") — clear first.
  await resetSdfSelectValue(selectId);
  if (sdfSelectIsOpen(selectId)) closeSdfSelect(selectId);
  await sleep(100);

  if (!(await openSdfSelect(selectId))) return false;
  clearSdfSelectFilter(selectId);
  await sleep(50);

  const items = await waitForSdfSelectItems(selectId);
  const match = findSdfSelectItem(items, value);
  if (match) {
    clickSdfSelectItem(match);
    await sleep(250);
    if (sdfSelectHasValue(selectId)) return true;
  }

  if (applySdfSelectValue(selectId, value)) {
    closeSdfSelect(selectId);
    return true;
  }

  closeSdfSelect(selectId);
  return false;
}

export async function fillSdfSelectFirstOption(selectId: string): Promise<boolean> {
  if (sdfSelectHasValue(selectId)) return true;
  await resetSdfSelectValue(selectId);
  if (!(await openSdfSelect(selectId))) return false;
  clearSdfSelectFilter(selectId);
  await sleep(50);
  const items = await waitForSdfSelectItems(selectId);
  const item = items[0];
  if (item) {
    clickSdfSelectItem(item);
    await sleep(250);
  }
  if (sdfSelectHasValue(selectId)) return true;
  const firstValue = (item?.getAttribute("value") || item?.textContent || "").replace(/\s+/g, " ").trim();
  if (firstValue && applySdfSelectValue(selectId, firstValue)) {
    closeSdfSelect(selectId);
    return true;
  }
  closeSdfSelect(selectId);
  return false;
}

// --- Radio buttons ----------------------------------------------------------

export function sdfRadioChecked(radioId: string): boolean {
  const el = document.getElementById(radioId);
  if (!el) return false;
  if (el instanceof HTMLInputElement) return el.checked;
  return el.getAttribute("aria-checked") === "true";
}

export function clickSdfRadio(radioId: string): boolean {
  const el = document.getElementById(radioId);
  if (!el) return false;
  el.click();
  return sdfRadioChecked(radioId);
}

/** Inner sdf-radio-button — ADP puts it in wfn-radio-button's shadow root. */
function wfnInnerSdfRadio(host: Element): HTMLElement | null {
  const light = host.querySelector("sdf-radio-button");
  if (light instanceof HTMLElement) return light;
  const shadow = host.shadowRoot?.querySelector("sdf-radio-button");
  return shadow instanceof HTMLElement ? shadow : null;
}

export function wfnRadioChecked(host: Element): boolean {
  const inner = wfnInnerSdfRadio(host);
  if (inner?.getAttribute("aria-checked") === "true") return true;
  return host.getAttribute("aria-checked") === "true";
}

export function clickWfnRadio(radioIdOrEl: string | Element): boolean {
  const el = typeof radioIdOrEl === "string" ? document.getElementById(radioIdOrEl) : radioIdOrEl;
  if (!el) return false;
  if (wfnRadioChecked(el)) return true;

  const inner = wfnInnerSdfRadio(el);
  if (inner) inner.click();
  if (wfnRadioChecked(el)) return true;

  if (el instanceof HTMLElement) el.click();
  return wfnRadioChecked(el);
}

// --- Checkboxes -------------------------------------------------------------

export function checkboxCheckedByName(name: string): boolean {
  const input = document.querySelector<HTMLInputElement>(`input[name="${CSS.escape(name)}"]`);
  return input?.checked === true;
}

export function checkByName(name: string): boolean {
  const input = document.querySelector<HTMLInputElement>(`input[name="${CSS.escape(name)}"]`);
  if (!(input instanceof HTMLInputElement)) return false;
  if (!input.checked) input.click();
  return input.checked;
}

// --- Resume upload ----------------------------------------------------------

export function resumeUploadComplete(): boolean {
  const container = document.getElementById("resumeUploadContainer");
  if (!container) return false;
  if (container.querySelector("sdf-alert[status='success']")) return true;
  if (container.querySelector(".fileName")) return true;
  return container.querySelector(".file-docs .fileName") != null;
}

export function attachResume(dataBase64: string, filename: string): boolean {
  const container = document.getElementById("resumeUploadContainer");
  const input = container?.querySelector<HTMLInputElement>('input[type="file"][name="file"]');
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

// --- Self-attest ------------------------------------------------------------

function selfAttestView(): Element | null {
  return (
    document.getElementById("selfReviewView") ??
    document.querySelector(".self-attestation-view")
  );
}

/** Required attestation checkboxes in the self-attest step (e.g. e-sign agree, lie detector). */
function selfAttestRequiredCheckboxes(): HTMLInputElement[] {
  const view = selfAttestView();
  if (!view) return [];
  return Array.from(view.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).filter(
    (input) => {
      if (!input.name) return false;
      if (input.disabled || input.getAttribute("aria-disabled") === "true") return false;
      return input.required || input.getAttribute("aria-required") === "true";
    }
  );
}

function selfAttestSignatureInput(): HTMLInputElement | null {
  const el = document.getElementById("electronicSignature");
  return el instanceof HTMLInputElement ? el : null;
}

export function selfAttestValid(fullName: string): boolean {
  const checkboxes = selfAttestRequiredCheckboxes();
  if (checkboxes.length > 0 && !checkboxes.every((cb) => cb.checked)) return false;

  const sig = selfAttestSignatureInput();
  if (!sig) return checkboxes.length > 0;

  const sigValue = sig.value;
  return (
    inputHasValue("electronicSignature") && normalizeText(sigValue) === normalizeText(fullName)
  );
}

export async function fillSelfAttest(fullName: string): Promise<boolean> {
  for (const checkbox of selfAttestRequiredCheckboxes()) {
    checkByName(checkbox.name);
  }

  const sig = selfAttestSignatureInput();
  if (sig) {
    await typeTextIncrementally(sig, fullName);
    return inputHasValue("electronicSignature");
  }

  return selfAttestRequiredCheckboxes().every((cb) => cb.checked);
}

// --- Success detection ------------------------------------------------------

function textOfSelector(selector: string): string {
  return document.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim() ?? "";
}

function elementSays(el: Element | null, pattern: RegExp): boolean {
  if (!el) return false;
  const label = `${el.getAttribute("aria-label") ?? ""} ${el.textContent ?? ""}`;
  return pattern.test(label);
}

/** BrightJump slide-in after submit (`sdf-alert#app-submitted`). */
function hasApplicationSubmittedAlert(): boolean {
  return elementSays(document.getElementById("app-submitted"), /application\s+submitted/i);
}

function successCardText(): { header: string; message: string } {
  const header =
    textOfSelector(".success-card .success-message-container .message-header") ||
    textOfSelector(".success-card .message-header");
  const message =
    textOfSelector(".success-card .success-message-container .message") ||
    textOfSelector(".success-card .message");
  return { header, message };
}

/**
 * Post-submit Work Opportunity Tax Credit card ("Almost there!").
 * ADP swaps the wizard for this prompt; the survey itself is not part of apply.
 */
function hasPostSubmitWotcCard(): boolean {
  if (document.getElementById("jobApplicationSubmit")) return false;
  const card = document.querySelector(
    ".complete-wotc-surver-container, #complete_wotc_survey_continue_btn"
  );
  if (!card) return false;
  const { header, message } = successCardText();
  const blob = `${header} ${message} ${card.textContent ?? ""}`;
  return /almost there|one more step|work opportunity tax credit/i.test(blob);
}

/** ADP application submit success (postLogin thank-you card or in-flow confirmation). */
export function isAdpSubmitSuccess(): boolean {
  if (hasApplicationSubmittedAlert()) return true;

  if (document.querySelector("#postLogin_root")) {
    if (document.querySelector("#recruitment_success_viewCareerCenter")) return true;
    const { header, message } = successCardText();
    if (/thank\s*you/i.test(header) && /received your application/i.test(message)) return true;
    if (hasPostSubmitWotcCard()) return true;
  }

  // Job description page after a prior apply — status chip "Application Submitted".
  const statusChip = document.querySelector(
    ".job-description-application-status.success, .job-list-application-status .job-description-application-status.success"
  );
  if (statusChip && /application\s+submitted/i.test(statusChip.textContent ?? "")) return true;

  const text = document.body?.textContent ?? "";
  if (/you['']ve applied|you have applied/i.test(text)) return true;

  const wizard = document.querySelector("#jobApplicationSubmit");
  return !wizard && /application complete|submitted successfully/i.test(text);
}
